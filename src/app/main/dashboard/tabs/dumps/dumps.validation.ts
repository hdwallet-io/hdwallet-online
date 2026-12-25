/**
 * What is wrong with a typed value, checked against the coin, curve and client of the form.
 *
 * Two depths: while the field is being typed in only characters that can never fit are
 * flagged (a `z` in a hex key), as the value is still incomplete; once the field is left,
 * or on Generate, the whole value is checked, with @hdwallet/core where it knows best
 * (mnemonic checksums and words, keys on their curve, Base58 checksums).
 */

import { ECCS } from '@hdwallet/core/eccs';
import { ENTROPIES } from '@hdwallet/core/entropies';
import { checkDecode } from '@hdwallet/core/libs/base58';
import { MNEMONICS } from '@hdwallet/core/mnemonics';

import { FieldKey, FIELDS } from './dumps.fields';
import { DumpsState } from './dumps.options';

const HEX_CHARS = /^[0-9a-fA-F]*$/;
const BASE58_CHARS = /^[1-9A-HJ-NP-Za-km-z]*$/;
const INDEX_CHARS = /^[0-9-]*$/;
const PATH_CHARS = /^[m0-9/'-]*$/;
const KEYS_CHARS = /^[a-zA-Z0-9_,:-]*$/;

const INDEX = /^\d+(-\d+)?$/;
const PATH = /^m(\/\d+(-\d+)?'?)+$/;
/** An XPublic Key cannot derive hardened children, so its path has no ' at any level. */
const UNHARDENED_PATH = /^m(\/\d+(-\d+)?)+$/;
const HARDENED_FROM_XPUBLIC = "An XPublic Key cannot derive hardened levels; remove the ' from the path";
const KEYS = /^([a-zA-Z0-9_-]+(:[a-zA-Z0-9_-]+)?)(,[a-zA-Z0-9_-]+(:[a-zA-Z0-9_-]+)?)*$/;
/** The largest index of one level, below the hardened offset 2^31. */
const MAX_INDEX = 2 ** 31 - 1;

const HEX_KEYS: FieldKey[] = ['entropy', 'seed', 'privateKey', 'publicKey', 'spendPrivateKey', 'viewPrivateKey', 'spendPublicKey', 'paymentID', 'stakingPublicKey'];
const BASE58_KEYS: FieldKey[] = ['xprivateKey', 'xpublicKey', 'wif'];
const INDEX_KEYS: FieldKey[] = ['account', 'address', 'minor', 'major', 'change'];

const hexToBytes = (hex: string): Uint8Array => Uint8Array.from(hex.match(/../g) ?? [], (byte: string) => parseInt(byte, 16));

/** Whether a typed value can still become valid: only its characters are checked. */
function partialIssue(key: FieldKey, value: string): string | null {
  const label = FIELDS[key].label;
  if (HEX_KEYS.includes(key) && !HEX_CHARS.test(value)) return `${label} must be hexadecimal (0-9, a-f)`;
  if (BASE58_KEYS.includes(key) && !BASE58_CHARS.test(value)) return `${label} has a character that is not Base58`;
  if (INDEX_KEYS.includes(key) && !INDEX_CHARS.test(value)) return `${label} must be an index, such as 0 or 0-10`;
  if (key === 'path' && !PATH_CHARS.test(value)) return `${label} must look like m/44'/0'/0'/0/0`;
  if ((key === 'exclude' || key === 'include') && !KEYS_CHARS.test(value)) return `${label} must be names separated by commas`;
  return null;
}

/** Each number of an index or path fits one level, and ranges go up. */
function indexesIssue(label: string, value: string): string | null {
  for (const [, first, second] of value.matchAll(/(\d+)-(\d+)/g)) {
    if (Number(first) >= Number(second)) return `${label}: the range ${first}-${second} must go from the smaller to the larger number`;
  }
  if (value.match(/\d+/g)?.some((number: string) => Number(number) > MAX_INDEX)) return `${label}: each index must be from 0 to ${MAX_INDEX}`;
  return null;
}

/** Hexadecimal of an even length, as bytes. */
function hexIssue(label: string, value: string): string | null {
  if (!HEX_CHARS.test(value)) return `${label} must be hexadecimal (0-9, a-f)`;
  if (value.length % 2) return `${label} must have an even number of hex characters`;
  return null;
}

function base58Issue(label: string, value: string): string | null {
  try {
    checkDecode(value);
    return null;
  } catch {
    return `${label} is not valid: wrong characters or checksum`;
  }
}

/** The whole value: format, length, checksum and fit for the coin. */
function fullIssue(key: FieldKey, value: string, state: DumpsState): string | null {
  const label = FIELDS[key].label;
  const curve = (): any => ECCS.getECCClass(state.ecc);
  switch (key) {
    case 'entropy': {
      const issue = hexIssue(label, value);
      if (issue) return issue;
      const Entropy = ENTROPIES.getEntropyClass(state.client);
      return Entropy && !Entropy.isValid(value) ? `${label} is not a valid ${state.client} entropy (wrong length)` : null;
    }
    case 'mnemonic': {
      const Mnemonic = MNEMONICS.getMnemonicClass(state.client);
      if (!Mnemonic) return null;
      if (state.client === 'SLIP39') {
        // One share per line: each share is checked on its own, then whether they are enough together
        const shares: string[] = Mnemonic.normalize(value);
        const broken: number = shares.findIndex((share: string) => !Mnemonic.isValidShare(share));
        if (broken >= 0) return `Share ${broken + 1} is not a valid SLIP39 share (words or checksum)`;
        return Mnemonic.isValid(shares) ? null : `${label} needs more SLIP39 shares, or shares of the same backup`;
      }
      const options = state.client === 'Electrum-V2' ? { mnemonicType: state.mnemonicType, legacy: !!state.legacy } : {};
      return Mnemonic.isValid(value.trim().split(/\s+/), options as any) ? null : `${label} is not a valid ${state.client} mnemonic (words or checksum)`;
    }
    case 'seed':
    case 'paymentID':
    case 'stakingPublicKey': {
      const issue = hexIssue(label, value);
      if (issue) return issue;
      if (key === 'paymentID' && value.length !== 16) return `${label} must be 16 hex characters`;
      if (key === 'stakingPublicKey' && value.length !== 64) return `${label} must be 64 hex characters`;
      return null;
    }
    case 'privateKey':
    case 'spendPrivateKey':
    case 'viewPrivateKey': {
      const issue = hexIssue(label, value);
      if (issue) return issue;
      return curve().PRIVATE_KEY.isValidBytes(hexToBytes(value)) ? null : `${label} is not a valid ${state.ecc} private key`;
    }
    case 'publicKey':
    case 'spendPublicKey': {
      const issue = hexIssue(label, value);
      if (issue) return issue;
      return curve().PUBLIC_KEY.isValidBytes(hexToBytes(value)) ? null : `${label} is not a valid ${state.ecc} public key`;
    }
    case 'xprivateKey':
    case 'xpublicKey':
      return base58Issue(label, value);
    case 'wif': {
      const issue = base58Issue(state.bip38 ? 'Encrypted Wallet Import Format' : label, value);
      if (issue) return issue;
      // BIP38 keys are 6P... and decode to 39 bytes
      if (state.bip38 && (!value.startsWith('6P') || checkDecode(value).length !== 39)) return 'Encrypted Wallet Import Format must be a BIP38 key (6P...)';
      return null;
    }
    case 'account':
    case 'address':
    case 'minor':
    case 'major':
    case 'change':
      return INDEX.test(value) ? indexesIssue(label, value) : `${label} must be an index, such as 0 or 0-10`;
    case 'path':
      if (state.from === 'xpublic-key') {
        return UNHARDENED_PATH.test(value) ? indexesIssue(label, value) : `${label} must look like m/0/0 (no hardened levels from an XPublic Key)`;
      }
      return PATH.test(value) ? indexesIssue(label, value) : `${label} must look like m/44'/0'/0'/0/0`;
    case 'exclude':
    case 'include':
      return KEYS.test(value) ? null : `${label} must be names separated by commas, such as root,indexes`;
  }
  return null;
}

/**
 * What is wrong with a field's value, or null; empty values are left to the required check.
 * `typing` checks only the characters, for a value still being typed.
 */
export function fieldIssue(key: FieldKey, state: DumpsState, typing: boolean = false): string | null {
  const raw = (state as any)[key];
  if (typeof raw !== 'string' || !raw.trim()) return null;
  // Electrum's change is an index; elsewhere it is a chain name from a select
  if (key === 'change' && !/^[0-9-]/.test(raw)) return null;
  // Flagged at once, even while typing: no path with a ' can work from an XPublic Key
  if (key === 'path' && state.from === 'xpublic-key' && raw.includes("'")) return HARDENED_FROM_XPUBLIC;
  try {
    return typing ? partialIssue(key, raw) : fullIssue(key, raw, state);
  } catch {
    return `${FIELDS[key].label} is not valid`;
  }
}
