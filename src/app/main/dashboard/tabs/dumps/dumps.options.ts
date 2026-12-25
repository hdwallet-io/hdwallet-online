/**
 * The choices offered by every select of the Dumps form, and their defaults.
 *
 * Everything here is a plain function of the current form state, so the same
 * rules drive the dropdowns, the defaults after a change, and the validation of
 * values coming from a shared URL.
 */

import { Cryptocurrency, CRYPTOCURRENCIES, getCryptocurrency, Algorand } from '@hdwallet/core/cryptocurrencies';
import { Mnemonic, MNEMONICS } from '@hdwallet/core/mnemonics';
import { ECCS, EllipticCurveCryptography } from '@hdwallet/core/eccs';

import { ComboboxInterface, DumpsInterface, KeyValuePairInterface } from '../../../../../interfaces';
import { toTitleCase, toUpperCase } from '../../../../../utils';
import {
  addressTypes, cardanoTypes, changes, customClients, derivations, formats, mnemonicTypes, modes,
  publicKeyTypes, roles, semantics
} from '../../../../../consts';
import { FieldKey } from './dumps.fields';

/** The form value, as read by the rules below. */
export type DumpsState = DumpsInterface;

export type HDFamily = 'bip' | 'cardano' | 'electrum-v1' | 'electrum-v2' | 'monero';

const HD_FAMILIES: Record<string, HDFamily> = {
  'Algorand': 'bip', 'BIP32': 'bip', 'BIP44': 'bip', 'BIP49': 'bip', 'BIP84': 'bip', 'BIP86': 'bip', 'BIP141': 'bip',
  'Cardano': 'cardano',
  'Electrum-V1': 'electrum-v1',
  'Electrum-V2': 'electrum-v2',
  'Monero': 'monero'
};

export function familyOf(hd: string): HDFamily {
  return HD_FAMILIES[hd] ?? 'bip';
}

/** EVM chains always use uncompressed public keys. */
const EVM_SYMBOLS: string[] = ['ARB', 'BASE', 'ETH', 'FTM', 'METIS', 'OP', 'MATIC', 'XDC'];
/** Chains whose address format fixes the public key type. */
const FIXED_KEY_TYPE_SYMBOLS: string[] = [...EVM_SYMBOLS, 'AKT', 'ATOM', 'AXL', 'HUA', 'FET', 'CTK'];
const ED25519_ECCS: string[] = ['Kholaw-Ed25519', 'SLIP10-Ed25519', 'SLIP10-Ed25519-Blake2b', 'SLIP10-Ed25519-Monero'];

/** First cryptocurrency picked when the user switches curve. */
const DEFAULT_SYMBOLS: Record<string, string> = {
  'Kholaw-Ed25519': 'ALGO',
  'SLIP10-Ed25519': 'SOL',
  'SLIP10-Ed25519-Blake2b': 'XNO',
  'SLIP10-Ed25519-Monero': 'XMR',
  'SLIP10-Nist256p1': 'NEO',
  'SLIP10-Secp256k1': 'BTC'
};

export function hasFixedPublicKeyType(state: DumpsState): boolean {
  return ED25519_ECCS.includes(state.ecc) || FIXED_KEY_TYPE_SYMBOLS.includes(state.symbol);
}

export function isShelley(state: DumpsState): boolean {
  return ['shelley-icarus', 'shelley-ledger'].includes(state.cardanoType);
}

const option = (value: string, name: string = value): ComboboxInterface => ({ name, value });
const titled = (value: string): ComboboxInterface => option(value, toTitleCase(value));
const pair = (item: KeyValuePairInterface): ComboboxInterface => ({ name: item.key, value: item.value });

// Scope

export function eccOptions(): ComboboxInterface[] {
  return ECCS.getClasses().map((ecc: typeof EllipticCurveCryptography) => option(ecc.NAME));
}

export function isKnownEcc(ecc: string): boolean {
  return ecc in DEFAULT_SYMBOLS;
}

export function defaultSymbolFor(ecc: string): string {
  return DEFAULT_SYMBOLS[ecc] ?? 'BTC';
}

/** Algorand lives on Kholaw-Ed25519 but is also offered under SLIP10-Ed25519 (BIP32/BIP44). */
export function symbolOptions(ecc: string): ComboboxInterface[] {
  const symbols = CRYPTOCURRENCIES.getClasses()
    .filter((cryptocurrency: typeof Cryptocurrency) => cryptocurrency.ECC.NAME === ecc)
    .map((cryptocurrency: typeof Cryptocurrency) => option(cryptocurrency.SYMBOL, cryptocurrency.NAME));
  if (ecc === 'SLIP10-Ed25519') {
    symbols.push(option(Algorand.SYMBOL, Algorand.NAME));
  }
  return symbols.sort((a, b) => a.name.localeCompare(b.name));
}

export function isSymbolOnEcc(symbol: string, ecc: string): boolean {
  return symbolOptions(ecc).some((item: ComboboxInterface) => item.value === symbol);
}

export function networkOptions(symbol: string): ComboboxInterface[] {
  return getCryptocurrency(symbol).NETWORKS.getNetworks().map(titled);
}

export function hdOptions(symbol: string, ecc: string): ComboboxInterface[] {
  let hds: string[] = getCryptocurrency(symbol).HDS.getHDS();
  if (symbol === 'ALGO') {
    hds = ecc === 'Kholaw-Ed25519' ? ['Algorand'] : hds.filter((hd: string) => hd !== 'Algorand');
  }
  return hds.map((hd: string) => option(hd));
}

export function defaultHDFor(symbol: string, ecc: string): string {
  if (symbol === 'ALGO' && ecc === 'SLIP10-Ed25519') return 'BIP44';
  return getCryptocurrency(symbol).DEFAULT_HD;
}

// Source

/** Whether the coin offers SLIP39 (Shamir) shares: every BIP32 cryptocurrency does. */
export function supportsSLIP39(symbol: string): boolean {
  try {
    return getCryptocurrency(symbol).MNEMONICS.getMnemonics().includes('SLIP39');
  } catch {
    return false;
  }
}

export function clientOptions(hd: string, symbol: string, from: string): ComboboxInterface[] {
  switch (familyOf(hd)) {
    case 'bip': {
      const clients: string[] = symbol === 'ALGO' ? ['Algorand', 'BIP39'] : ['BIP39'];
      // SLIP39 shares are recovered into a BIP32 seed, so they fit the BIP32 HD standards only
      if (supportsSLIP39(symbol) && hd !== 'Algorand') clients.push('SLIP39');
      return clients.map((client: string) => option(client));
    }
    case 'cardano': return [option(from === 'seed' ? 'Cardano' : 'BIP39')];
    case 'electrum-v1': return [option('Electrum-V1')];
    case 'electrum-v2': return [option('Electrum-V2')];
    case 'monero': return [option('Monero')];
  }
}

export function languageOptions(client: string): ComboboxInterface[] {
  const mnemonic = MNEMONICS.getClasses().find((item: typeof Mnemonic) => item.getName() === client);
  return (mnemonic?.languages ?? []).map(titled);
}

/** Electrum lists uncompressed first because that is its default. */
export function publicKeyTypeOptions(hd: string): ComboboxInterface[] {
  const types = publicKeyTypes.map(titled);
  return familyOf(hd).startsWith('electrum') ? types.reverse() : types;
}

export function defaultPublicKeyType(hd: string, symbol: string): string {
  return familyOf(hd).startsWith('electrum') || EVM_SYMBOLS.includes(symbol) ? 'uncompressed' : 'compressed';
}

/** Byron addresses cannot be built from a single private or public key. */
export function cardanoTypeOptions(from: string): ComboboxInterface[] {
  const types = cardanoTypes.map(titled);
  return ['private-key', 'public-key'].includes(from)
    ? types.filter((type: ComboboxInterface) => type.value.startsWith('shelley'))
    : types;
}

export function semanticOptions(hd: string, symbol: string): ComboboxInterface[] {
  if (hd === 'BIP141') return semantics.map(pair);
  if (familyOf(hd) === 'bip' || hd === 'Cardano') {
    return (getCryptocurrency(symbol).SEMANTICS ?? []).map(titled);
  }
  return [];
}

/** Null for coins without script types, such as Monero. */
export function defaultSemantic(hd: string, symbol: string): string | null {
  return hd === 'BIP141' ? 'p2wpkh' : getCryptocurrency(symbol).DEFAULT_SEMANTIC ?? null;
}

// Derivation

export const DERIVATIONS: string[] = derivations;

export function derivationOptions(hd: string, from: string, ecc: string = 'SLIP10-Secp256k1'): string[] {
  switch (familyOf(hd)) {
    case 'bip':
      if (['BIP44', 'BIP49', 'BIP84', 'BIP86'].includes(hd)) return [hd];
      // CIP1852 is Cardano's own derivation, offered only by the Cardano HD below
      if (from === 'xpublic-key') return ['Custom'];
      // LNURL-Auth (LUD-05) signs in with secp256k1 linking keys of a BIP32 wallet
      return hd === 'BIP32' && ecc === 'SLIP10-Secp256k1'
        ? ['Custom', 'BIP44', 'BIP49', 'BIP84', 'BIP86', 'LNURL-Auth', 'HDW']
        : ['Custom', 'BIP44', 'BIP49', 'BIP84', 'BIP86', 'HDW'];
    case 'cardano':
      return from === 'xpublic-key' ? ['Custom'] : ['Custom', 'BIP44', 'CIP1852'];
    case 'electrum-v1':
    case 'electrum-v2':
      return ['Electrum'];
    case 'monero':
      return ['Monero'];
  }
}

export function defaultDerivation(symbol: string, allowed: string[]): string {
  return symbol === 'ADA' && allowed.includes('CIP1852') ? 'CIP1852' : allowed[0];
}

// Output

/** Default CSV columns: the useful address, key and path for each standard. */
export function defaultInclude(hd: string, symbol: string): string {
  if (EVM_SYMBOLS.includes(symbol)) return 'at:path,address,public-key,private-key';
  if (symbol === 'BCH') return 'at:path,addresses:std-bitcoincash,addresses:token-bitcoincash,public-key,wif';
  if (['SLP', 'XEC'].includes(symbol)) return 'at:path,addresses:std-bitcoincash,public-key,wif';
  if (symbol === 'TON') return 'at:path,addresses:v4r2,addresses:v5r1,public-key,private-key';
  if (symbol === 'AVAX') return 'at:path,addresses:p-chain,public-key,wif';
  if (symbol === 'BNB') return 'at:path,addresses:chain,public-key,private-key';
  if (symbol === 'ICP') return 'at:path,addresses:account-id,addresses:principal,public-key,wif';
  if (symbol === 'DOT') return 'at:path,address,public-key,private-key';
  switch (hd) {
    case 'BIP32': return 'at:path,addresses:p2pkh,public-key,wif';
    case 'BIP141': return 'at:path,addresses:p2wpkh,public-key,wif';
    case 'Algorand':
    case 'Cardano': return 'at:path,address,public-key,private-key';
    case 'Electrum-V1':
    case 'Electrum-V2': return 'at:change,at:address,address,public-key,wif';
    case 'Monero': return 'at:minor,at:major,sub-address';
    default: return 'at:path,address,public-key,wif';
  }
}

/** Options of any select field, used both to render it and to validate URL values. */
/**
 * Presets of the Custom path, with "Default" first after Custom: the coin's own path,
 * e.g. m/44'/0'/0'/0/0 for Bitcoin or m/44'/501'/0'/0' for Solana.
 */
export function customClientOptions(symbol: string): ComboboxInterface[] {
  const options = customClients.map(pair);
  try {
    // Every coin has DEFAULT_PATH, but core's base class does not declare it
    const path = (getCryptocurrency(symbol) as { DEFAULT_PATH?: string }).DEFAULT_PATH;
    if (path) options.splice(1, 0, { name: 'Default', value: path });
  } catch { /* an unknown coin keeps the fixed presets */ }
  return options;
}

export function selectOptions(key: FieldKey, state: DumpsState): ComboboxInterface[] {
  switch (key) {
    case 'ecc': return eccOptions();
    case 'symbol': return symbolOptions(state.ecc);
    case 'network': return networkOptions(state.symbol);
    case 'hd': return hdOptions(state.symbol, state.ecc);
    case 'client': return clientOptions(state.hd, state.symbol, state.from);
    case 'language': return languageOptions(state.client);
    case 'publicKeyType': return publicKeyTypeOptions(state.hd);
    case 'semantic': return semanticOptions(state.hd, state.symbol);
    case 'cardanoType': return cardanoTypeOptions(state.from);
    case 'addressType': return addressTypes.map(titled);
    case 'mnemonicType': return mnemonicTypes.map(titled);
    case 'mode': return modes.map(titled);
    case 'derivation': return derivationOptions(state.hd, state.from, state.ecc).map((item: string) => option(item));
    case 'change': return changes.map(pair);
    case 'role': return roles.map(pair);
    case 'customClient': return customClientOptions(state.symbol);
    case 'format': return formats.map((item: string) => option(item, toUpperCase(item)));
    default: return [];
  }
}
