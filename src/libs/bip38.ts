/**
 * BIP38 decryption of passphrase-protected private keys (`6P...`), in the browser.
 *
 * Supports both modes of the spec (https://github.com/bitcoin/bips/blob/master/bip-0038.mediawiki):
 *   - non-EC-multiply (prefix 0x0142): a key encrypted directly with the passphrase
 *   - EC-multiply (prefix 0x0143): a key made from an "intermediate code", with or without lot/sequence
 *
 * The decrypted key is checked against the address hash stored in the encrypted key, which
 * is how a wrong passphrase is detected. The address is the P2PKH address of the chosen
 * cryptocurrency, so other coins than Bitcoin decrypt correctly when their prefixes are passed.
 */

import { ecb } from '@noble/ciphers/aes';
import { scryptAsync } from '@noble/hashes/scrypt';
import { sha256 } from '@noble/hashes/sha2';
import { secp256k1 } from '@noble/curves/secp256k1';
import { P2PKHAddress } from '@hdwallet/core/addresses';
import { checkDecode } from '@hdwallet/core/libs/base58';
import { privateKeyToWIF } from '@hdwallet/core/wif';

export interface BIP38Options {
  /** P2PKH address version byte; 0x00 for Bitcoin mainnet. */
  addressPrefix?: number;
  /** WIF version byte; 0x80 for Bitcoin mainnet. */
  wifPrefix?: number;
}

export interface BIP38Result {
  privateKey: string;
  wif: string;
  compressed: boolean;
}

const NON_EC_PREFIX = 0x42;
const EC_PREFIX = 0x43;
const COMPRESSED_FLAG = 0x20;
const LOT_SEQUENCE_FLAG = 0x04;

const sha256d = (data: Uint8Array): Uint8Array => sha256(sha256(data));

const concat = (...parts: Uint8Array[]): Uint8Array => {
  const result = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
};

const xor = (a: Uint8Array, b: Uint8Array): Uint8Array => a.map((byte, index) => byte ^ b[index]);

const toHex = (bytes: Uint8Array): string => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

const toBigInt = (bytes: Uint8Array): bigint => BigInt('0x' + toHex(bytes));

const fromBigInt = (value: bigint): Uint8Array => {
  const hex = value.toString(16).padStart(64, '0');
  return Uint8Array.from(hex.match(/../g)!, (byte) => parseInt(byte, 16));
};

/** One AES-256 block, no padding: BIP38 always decrypts exactly 16 bytes at a time. */
const aesDecryptBlock = (block: Uint8Array, key: Uint8Array): Uint8Array =>
  ecb(key, { disablePadding: true }).decrypt(block);

/** BIP38 requires the passphrase in Unicode NFC form. */
const encodePassphrase = (passphrase: string): Uint8Array => new TextEncoder().encode(passphrase.normalize('NFC'));

export function isBIP38(value: string): boolean {
  return /^6P[1-9A-HJ-NP-Za-km-z]{56}$/.test(value.trim());
}

export async function decryptBIP38(encrypted: string, passphrase: string, options: BIP38Options = {}): Promise<BIP38Result> {
  const addressPrefix = options.addressPrefix ?? 0x00;
  const wifPrefix = options.wifPrefix ?? 0x80;

  let payload: Uint8Array;
  try {
    payload = checkDecode(encrypted.trim());
  } catch {
    throw new Error('Invalid BIP38 encrypted key (bad Base58 or checksum)');
  }
  if (payload.length !== 39 || payload[0] !== 0x01 || ![NON_EC_PREFIX, EC_PREFIX].includes(payload[1])) {
    throw new Error('Invalid BIP38 encrypted key');
  }

  const flag = payload[2];
  const compressed = (flag & COMPRESSED_FLAG) !== 0;
  const addressHash = payload.slice(3, 7);

  const privateKey = payload[1] === NON_EC_PREFIX
    ? await decryptNonEC(payload, encodePassphrase(passphrase), addressHash)
    : await decryptEC(payload, encodePassphrase(passphrase), addressHash, flag);

  const publicKey = secp256k1.getPublicKey(privateKey, compressed);
  const address = P2PKHAddress.encode(toHex(publicKey), {
    publicKeyAddressPrefix: addressPrefix,
    publicKeyType: compressed ? 'compressed' : 'uncompressed'
  });
  if (toHex(sha256d(new TextEncoder().encode(address)).slice(0, 4)) !== toHex(addressHash)) {
    throw new Error('Incorrect BIP38 passphrase');
  }

  const privateKeyHex = toHex(privateKey);
  return {
    privateKey: privateKeyHex,
    wif: privateKeyToWIF(privateKeyHex, compressed ? 'wif-compressed' : 'wif', wifPrefix),
    compressed
  };
}

/** Key encrypted directly: scrypt(passphrase, addresshash) unlocks two AES blocks. */
async function decryptNonEC(payload: Uint8Array, passphrase: Uint8Array, addressHash: Uint8Array): Promise<Uint8Array> {
  const derived = await scryptAsync(passphrase, addressHash, { N: 16384, r: 8, p: 8, dkLen: 64 });
  const [half1, half2] = [derived.slice(0, 32), derived.slice(32, 64)];
  const part1 = xor(aesDecryptBlock(payload.slice(7, 23), half2), half1.slice(0, 16));
  const part2 = xor(aesDecryptBlock(payload.slice(23, 39), half2), half1.slice(16, 32));
  return concat(part1, part2);
}

/** Key made from an intermediate code: rebuild passfactor and seedb, then multiply. */
async function decryptEC(payload: Uint8Array, passphrase: Uint8Array, addressHash: Uint8Array, flag: number): Promise<Uint8Array> {
  const ownerEntropy = payload.slice(7, 15);
  const hasLotSequence = (flag & LOT_SEQUENCE_FLAG) !== 0;
  const ownerSalt = hasLotSequence ? ownerEntropy.slice(0, 4) : ownerEntropy;

  const preFactor = await scryptAsync(passphrase, ownerSalt, { N: 16384, r: 8, p: 8, dkLen: 32 });
  const passFactor = hasLotSequence ? sha256d(concat(preFactor, ownerEntropy)) : preFactor;
  const passPoint = secp256k1.getPublicKey(passFactor, true);

  const derived = await scryptAsync(passPoint, concat(addressHash, ownerEntropy), { N: 1024, r: 1, p: 1, dkLen: 64 });
  const [half1, half2] = [derived.slice(0, 32), derived.slice(32, 64)];

  // encryptedpart2 holds the end of encryptedpart1 and the end of seedb
  const decrypted2 = xor(aesDecryptBlock(payload.slice(23, 39), half2), half1.slice(16, 32));
  const encryptedPart1 = concat(payload.slice(15, 23), decrypted2.slice(0, 8));
  const decrypted1 = xor(aesDecryptBlock(encryptedPart1, half2), half1.slice(0, 16));
  const seedB = concat(decrypted1, decrypted2.slice(8, 16));

  const factorB = sha256d(seedB);
  const n = secp256k1.CURVE.n;
  return fromBigInt((toBigInt(passFactor) * toBigInt(factorB)) % n);
}
