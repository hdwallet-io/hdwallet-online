/**
 * Turns a submitted Dumps form into key/address dumps using @hdwallet/core.
 *
 * Generation happens in three steps, each of which can fail on its own so the
 * UI can point at the card that caused the problem:
 *
 *   1. createHDWallet()   builds the wallet from the selected source   (Source card)
 *   2. applyDerivation()  attaches the derivation path, with ranges     (Derivation card)
 *   3. streamDumps()      walks every path in the ranges, one at a time (Output card)
 *
 * Nothing here touches Angular, so it can be read and tested on its own.
 */

import { HDWallet } from '@hdwallet/core';
import { Cryptocurrency, getCryptocurrency } from '@hdwallet/core/cryptocurrencies';
import { DERIVATIONS, Derivation, LNURLAuthDerivation } from '@hdwallet/core/derivations';
import { ECCS } from '@hdwallet/core/eccs';
import { ENTROPIES } from '@hdwallet/core/entropies';
import { HDS } from '@hdwallet/core/hds';
import { MNEMONICS } from '@hdwallet/core/mnemonics';
import { BIP39Seed, SEEDS } from '@hdwallet/core/seeds';

import { DictionaryInterface, DumpsInterface } from '../../../../../interfaces';
import { isIncorrectPassphrase, runBIP38 } from '../../../../services/bip38/bip38.client';
import { isShelley } from './dumps.options';
import { findSource } from './dumps.sources';

/** One level of a derivation path: `[index, hardened]`, or `[start, end, hardened]` for a range. */
export type PathLevel = [number, boolean] | [number, number, boolean];

/** A fixed seed (BIP32 test vector 1), so the example keys never change. */
const EXAMPLE_SEED: string = '000102030405060708090a0b0c0d0e0f';

/**
 * The start of a real extended key for the coin, network and semantic chosen, as an example
 * (xprv for P2PKH, yprv for P2WPKH-in-P2SH, zprv for P2WPKH, dgpv for Dogecoin, ...).
 * Null where it cannot be made, so the field keeps its default example.
 */
export function exampleXKey(data: DumpsInterface, kind: 'private' | 'public'): string | null {
  try {
    const hdwallet = new HDWallet(getCryptocurrency(data.symbol), {
      ecc: ECCS.getECCClass(data.ecc),
      hd: HDS.getHDClass(data.hd),
      network: data.network,
      semantic: data.semantic ?? undefined
    }).fromSeed(new BIP39Seed(EXAMPLE_SEED));
    const semantic = data.semantic ?? undefined;
    const key = kind === 'private' ? hdwallet.getRootXPrivateKey(semantic) : hdwallet.getRootXPublicKey(semantic);
    return key ? `e.g. ${key.slice(0, 16)}…` : null;
  } catch {
    return null;
  }
}

/**
 * Replaces a BIP38-encrypted WIF with the plain WIF it protects, using the
 * chosen network's prefixes. Throws on a wrong passphrase.
 */
export async function decryptWIF(data: DumpsInterface): Promise<DumpsInterface> {
  // A ticked BIP38 left over from a coin without BIP38 is ignored, as the option is hidden there
  if (data.from !== 'wif' || !data.bip38 || !getCryptocurrency(data.symbol).SUPPORT_BIP38) return data;
  if (!data.passphrase) throw new Error('Passphrase is required to decrypt a BIP38 key');
  let wif: string;
  try {
    // Checked against the address hash in the key, for the chosen cryptocurrency and network
    wif = await runBIP38('decrypt', data.symbol, data.network, { encryptedWIF: data.wif, passphrase: data.passphrase });
  } catch (error) {
    if (isIncorrectPassphrase(error)) {
      throw new Error('Incorrect BIP38 passphrase');
    }
    throw error;
  }
  // The BIP38 passphrase only unlocks the key; it is not a wallet passphrase
  return { ...data, wif, passphrase: '' };
}

export function createHDWallet(data: DumpsInterface): HDWallet {
  // Only Shelley addresses take an address type and staking key; Byron rejects them
  const shelley = data.hd === 'Cardano' && isShelley(data);
  const hdwallet = new HDWallet(getCryptocurrency(data.symbol), {
    ecc: ECCS.getECCClass(data.ecc),
    hd: HDS.getHDClass(data.hd),
    network: data.network,
    language: data.language,
    publicKeyType: data.publicKeyType,
    passphrase: data.passphrase,
    cardanoType: data.cardanoType,
    addressType: shelley ? data.addressType : undefined,
    stakingPublicKey: shelley ? data.stakingPublicKey : undefined,
    mode: data.mode,
    mnemonicType: data.mnemonicType,
    legacy: data.hd === 'Electrum-V2' ? !!data.legacy : undefined,
    checksum: data.checksum,
    paymentID: data.paymentID,
    semantic: data.semantic || defaultSemanticForHD(data.hd)
  });

  switch (data.from) {
    case 'entropy':
      hdwallet.fromEntropy(new (ENTROPIES.getEntropyClass(data.client))(data.entropy));
      break;
    case 'mnemonic':
      hdwallet.fromMnemonic(new (MNEMONICS.getMnemonicClass(data.client))(data.mnemonic, {
        mnemonicType: data.mnemonicType, legacy: data.hd === 'Electrum-V2' ? !!data.legacy : undefined
      }));
      break;
    case 'seed':
      hdwallet.fromSeed(new (SEEDS.getSeedClass(data.client))(data.seed));
      break;
    case 'xprivate-key':
      hdwallet.fromXPrivateKey(data.xprivateKey, true, data.strict);
      break;
    case 'xpublic-key':
      hdwallet.fromXPublicKey(data.xpublicKey, true, data.strict);
      break;
    case 'private-key':
      hdwallet.fromPrivateKey(data.privateKey);
      break;
    case 'public-key':
      hdwallet.fromPublicKey(data.publicKey);
      break;
    case 'wif':
      hdwallet.fromWIF(data.wif);
      break;
    case 'spend-private-key':
      hdwallet.fromSpendPrivateKey(data.spendPrivateKey);
      break;
    case 'watch-only':
      hdwallet.fromWatchOnly(data.viewPrivateKey, data.spendPublicKey);
      break;
  }
  // Fail here, on the Source card, rather than later while dumping
  hdwallet.getDump();
  return hdwallet;
}

/** Older links may omit the semantic; fall back to the one the HD standard implies. */
function defaultSemanticForHD(hd: string): string {
  if (hd === 'BIP49') return 'p2wpkh-in-p2sh';
  if (['BIP84', 'BIP141'].includes(hd)) return 'p2wpkh';
  return 'p2pkh';
}

/** How many concrete paths a derivation walks: the product of its range sizes. */
export function countPaths(levels: PathLevel[]): number {
  return levels.reduce((total: number, level: PathLevel) => level.length === 3 ? total * (level[1] - level[0] + 1) : total, 1);
}

export function isDerivable(data: DumpsInterface): boolean {
  return findSource(data.hd, data.from)?.derivable ?? false;
}

/** Builds a derivation from the form. Index fields may hold ranges such as `0-10`. */
export function createDerivation(data: DumpsInterface): Derivation {
  // The linking key path needs the wallet's hashing key, so this is the hashing key path (see applyDerivation)
  if (data.derivation === 'LNURL-Auth') return new LNURLAuthDerivation();
  const cryptocurrency: typeof Cryptocurrency = getCryptocurrency(data.symbol);
  return new (DERIVATIONS.getDerivationClass(data.derivation))({
    coinType: cryptocurrency.COIN_TYPE,
    account: data.account,
    change: data.change,
    role: data.role,
    address: data.address,
    path: data.path,
    minor: data.minor,
    major: data.major,
    ecc: cryptocurrency.ECC.NAME
  });
}

/** The private key of the LNURL-Auth hashing key (m/138'/0) of the form's source, which the linking key paths come from. */
export function lnurlHashingKey(data: DumpsInterface): string {
  const hdwallet = createHDWallet(data);
  hdwallet.fromDerivation(new LNURLAuthDerivation());
  const hashingKey = hdwallet.getPrivateKey();
  if (!hashingKey) throw new Error('LNURL-Auth needs a private key, from a mnemonic, seed or XPrivate Key');
  return hashingKey;
}

export function applyDerivation(hdwallet: HDWallet, data: DumpsInterface): void {
  if (isDerivable(data)) {
    hdwallet.fromDerivation(createDerivation(data));
    if (data.derivation === 'LNURL-Auth' && data.domain) {
      // LUD-05: the linking key path of a domain comes from the private key of the hashing key (m/138'/0)
      const hashingKey = hdwallet.getPrivateKey();
      if (!hashingKey) throw new Error('LNURL-Auth needs a private key, from a mnemonic, seed or XPrivate Key');
      hdwallet.updateDerivation(new LNURLAuthDerivation({ hashingKey, domain: data.domain }));
    }
  }
}

/** Builds the derivation for one concrete path picked out of the ranges. */
function derivationAt(data: DumpsInterface, levels: Array<[number, boolean]>): Derivation {
  const cryptocurrency: typeof Cryptocurrency = getCryptocurrency(data.symbol);
  const DerivationClass = DERIVATIONS.getDerivationClass(data.derivation);
  const at = (position: number): number => levels[position][0];
  switch (data.derivation) {
    case 'BIP44':
    case 'BIP49':
    case 'BIP84':
    case 'BIP86':
    case 'CIP1852':
      // m / purpose' / coin' / account' / change|role / address
      return new DerivationClass({ coinType: cryptocurrency.COIN_TYPE, account: at(2), change: at(3), role: at(3), address: at(4) });
    case 'Electrum':
      return new DerivationClass({ change: at(0), address: at(1) });
    case 'Monero':
      return new DerivationClass({ minor: at(0), major: at(1) });
    case 'HDW':
      return new DerivationClass({ account: at(0), ecc: at(1), address: at(2) });
    default:
      return new DerivationClass({
        path: 'm/' + levels.map(([index, hardened]) => hardened ? `${index}'` : `${index}`).join('/')
      });
  }
}

/** The library dumps non-bounceable TON addresses (UQ...); swap in the bounceable form (EQ...) when asked. */
function withTONAddresses(hdwallet: HDWallet, dump: DictionaryInterface, data: DumpsInterface): DictionaryInterface {
  if (data.symbol !== 'TON' || !data.bounceable || !dump['addresses']) return dump;
  const addresses: DictionaryInterface = {};
  for (const walletVersion of Object.keys(dump['addresses'])) {
    addresses[walletVersion] = hdwallet.getAddress({ walletVersion, bounceable: true });
  }
  return { ...dump, addresses };
}

/** Dump keys use hyphens; the Python CLI writes them with underscores (public_key), so accept both. */
const dumpKey = (key: string): string => key.replace(/_/g, '-');

/** Picks the requested columns (CSV) or drops the excluded keys (JSON) from a dump. */
function shapeDump(hdwallet: HDWallet, data: DumpsInterface): DictionaryInterface {
  if (data.format === 'csv') {
    const dump = withTONAddresses(hdwallet, hdwallet.getDump(['root']), data);
    const row: DictionaryInterface = {};
    for (const column of data.include.split(',')) {
      const [group, key] = column.split(':').map(dumpKey);
      row[key ? `${group}:${key}` : group] = key ? dump[group]?.[key] : dump[group];
    }
    return row;
  }
  return withTONAddresses(hdwallet, hdwallet.getDump(['root', ...(data.exclude ?? '').split(',').map(dumpKey)]), data);
}

/**
 * A single path (no ranges) in JSON, with the root kept, comes out as one getDump() result, the wallet
 * and the path together, when `combineSinglePath` is on; otherwise as the root and the path apart.
 */
function isCombined(hdwallet: HDWallet, data: DumpsInterface, combineSinglePath: boolean): boolean {
  return combineSinglePath && data.format === 'json' && !!hdwallet.derivation
    && !(data.exclude ?? '').split(',').map(dumpKey).includes('root')
    && countPaths(hdwallet.derivation.getDerivations() as PathLevel[]) === 1;
}

/** How many dumps streamDumps() will emit: the root dump (JSON, unless excluded) plus one per path. */
export function expectedDumps(hdwallet: HDWallet, data: DumpsInterface, combineSinglePath: boolean = false): number {
  if (!hdwallet.derivation) return 1;
  if (isCombined(hdwallet, data, combineSinglePath)) return 1;
  const root = data.format === 'json' && !(data.exclude ?? '').split(',').map(dumpKey).includes('root') ? 1 : 0;
  return root + countPaths(hdwallet.derivation.getDerivations() as PathLevel[]);
}

export interface StreamOptions {
  /** Called for every dump as soon as it is ready. */
  onDump: (dump: DictionaryInterface) => void;
  /** Checked before each path; return true to stop early. */
  isStopped: () => boolean;
  /** One result for a single path in JSON (getDump) instead of the root and the path apart. */
  combineSinglePath?: boolean;
}

/**
 * Emits the root dump (JSON only, unless `root` is excluded) and then one dump
 * per path in the derivation ranges, yielding to the browser between paths so
 * the output streams in and Stop stays responsive; this is getDumps() of the
 * library, but streamed. A single path in JSON can come out as one getDump()
 * result instead (combineSinglePath). Returns every dump emitted.
 */
export async function streamDumps(hdwallet: HDWallet, data: DumpsInterface, options: StreamOptions): Promise<DictionaryInterface[]> {
  const dumps: DictionaryInterface[] = [];
  const emit = (dump: DictionaryInterface): void => {
    dumps.push(dump);
    options.onDump(dump);
  };

  if (!hdwallet.derivation) {
    emit(withTONAddresses(hdwallet, hdwallet.getDump((data.exclude ?? '').split(',').map(dumpKey)), data));
    return dumps;
  }

  if (isCombined(hdwallet, data, options.combineSinglePath ?? false)) {
    const dump = hdwallet.getDump((data.exclude ?? '').split(',').map(dumpKey));
    if (dump['derivation']) dump['derivation'] = withTONAddresses(hdwallet, dump['derivation'], data);
    emit(dump);
    return dumps;
  }

  if (data.format === 'json' && !(data.exclude ?? '').split(',').map(dumpKey).includes('root')) {
    emit(hdwallet.getDump(['derivation', ...(data.exclude ?? '').split(',').map(dumpKey)]));
  }

  const walk = async (remaining: PathLevel[], picked: Array<[number, boolean]>): Promise<void> => {
    if (options.isStopped()) return;
    if (remaining.length === 0) {
      hdwallet.updateDerivation(derivationAt(data, picked));
      const dump = shapeDump(hdwallet, data);
      await new Promise((resolve) => setTimeout(resolve, 0));
      emit(dump);
      return;
    }
    const [level, ...rest] = remaining;
    if (level.length === 3) {
      const [start, end, hardened] = level;
      for (let index = start; index <= end; index++) {
        await walk(rest, [...picked, [index, hardened]]);
      }
    } else {
      await walk(rest, [...picked, level]);
    }
  };

  await walk(hdwallet.derivation.getDerivations() as PathLevel[], []);
  return dumps;
}
