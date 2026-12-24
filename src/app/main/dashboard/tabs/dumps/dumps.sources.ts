/**
 * What the user can derive from, and which fields each source needs.
 *
 * Every HD standard belongs to one family (BIP-style, Cardano, Electrum V1/V2,
 * Monero). A family lists its sources (entropy, mnemonic, seed, ...) and each
 * source lists its fields. The Source card renders exactly these fields, the
 * form validates exactly these fields and Share puts exactly these fields in
 * the URL, so the three can never disagree.
 */

import { getCryptocurrency } from '@hdwallet/core/cryptocurrencies';

import { FieldKey } from './dumps.fields';
import { DumpsState, HDFamily, familyOf, hasFixedPublicKeyType, isShelley } from './dumps.options';

export type SourceKey =
  | 'entropy' | 'mnemonic' | 'seed' | 'private-key' | 'public-key' | 'wif'
  | 'xprivate-key' | 'xpublic-key' | 'spend-private-key' | 'watch-only';

/** A field of a source, optionally shown or locked depending on the current form state. */
export interface SourceField {
  key: FieldKey;
  /** Shown only when this returns true. */
  when?: (state: DumpsState) => boolean;
  /** Shown but not editable when this returns true. */
  locked?: (state: DumpsState) => boolean;
}

export interface SourceDef {
  key: SourceKey;
  label: string;
  fields: SourceField[];
  /** Whether the derivation step applies. Single keys (WIF, private/public key) of BIP and Cardano cannot derive children. */
  derivable: boolean;
  /** HD standards of the family that do not offer this source. */
  excludeHDs?: string[];
  /** HD standards of the family that are the only ones offering this source. */
  onlyHDs?: string[];
}

// Reusable field rules

/** Hidden where the curve or the coin fixes the key type (Ed25519, EVM, Cosmos), since there is nothing to choose. */
const publicKeyType: SourceField = { key: 'publicKeyType', when: (state: DumpsState) => !hasFixedPublicKeyType(state) };
const semantic: SourceField = { key: 'semantic' };
/** Single keys only carry a semantic on BIP141, where it picks the script type; elsewhere it is hidden. */
const semanticForKeys: SourceField = { key: 'semantic', when: (state: DumpsState) => state.hd === 'BIP141' };
const passphrase: SourceField = { key: 'passphrase' };
/** Whether the coin can encrypt its keys with BIP38 (Bitcoin, Litecoin, ...; not Ethereum, Solana, ...). */
export function supportsBIP38(state: DumpsState): boolean {
  try {
    return getCryptocurrency(state.symbol).SUPPORT_BIP38 === true;
  } catch {
    return false;
  }
}
/** Offered only for coins that support BIP38. */
const bip38: SourceField = { key: 'bip38', when: supportsBIP38 };
/** With BIP38 ticked the WIF field takes an encrypted `6P...` key, unlocked with this passphrase. */
const bip38Passphrase: SourceField = { key: 'passphrase', when: (state: DumpsState) => state.bip38 && supportsBIP38(state) };
const wif: SourceField = { key: 'wif' };
const shelley: SourceField[] = [
  { key: 'addressType', when: isShelley },
  { key: 'stakingPublicKey', when: (state: DumpsState) => isShelley(state) && state.addressType === 'payment' }
];
const paymentID: SourceField = { key: 'paymentID' };
/** TON wallets can show bounceable (EQ...) instead of non-bounceable (UQ...) addresses. */
const bounceable: SourceField = { key: 'bounceable', when: (state: DumpsState) => state.symbol === 'TON' };
const k = (key: FieldKey): SourceField => ({ key });

export const SOURCES: Record<HDFamily, SourceDef[]> = {
  bip: [
    { key: 'entropy', label: 'Entropy', derivable: true, fields: [k('client'), k('entropy'), k('language'), passphrase, publicKeyType, semantic, bounceable] },
    { key: 'mnemonic', label: 'Mnemonic', derivable: true, fields: [k('client'), k('mnemonic'), passphrase, publicKeyType, semantic, bounceable] },
    { key: 'private-key', label: 'Private Key', derivable: false, fields: [k('privateKey'), publicKeyType, semanticForKeys, bounceable] },
    { key: 'public-key', label: 'Public Key', derivable: false, fields: [k('publicKey'), publicKeyType, semanticForKeys, bounceable] },
    { key: 'seed', label: 'Seed', derivable: true, fields: [k('client'), k('seed'), publicKeyType, semantic, bounceable] },
    { key: 'wif', label: 'WIF', derivable: false, excludeHDs: ['Algorand'], fields: [wif, bip38, bip38Passphrase, publicKeyType, semanticForKeys, bounceable] },
    { key: 'xprivate-key', label: 'XPrivate Key', derivable: true, fields: [k('xprivateKey'), k('strict'), publicKeyType, semantic, bounceable] },
    { key: 'xpublic-key', label: 'XPublic Key', derivable: true, onlyHDs: ['Algorand', 'BIP32', 'BIP141'], fields: [k('xpublicKey'), k('strict'), publicKeyType, semantic, bounceable] }
  ],
  cardano: [
    { key: 'entropy', label: 'Entropy', derivable: true, fields: [k('client'), k('entropy'), k('cardanoType'), k('language'), passphrase, ...shelley] },
    { key: 'mnemonic', label: 'Mnemonic', derivable: true, fields: [k('client'), k('mnemonic'), k('cardanoType'), passphrase, ...shelley] },
    { key: 'private-key', label: 'Private Key', derivable: false, fields: [k('privateKey'), k('cardanoType'), ...shelley] },
    { key: 'public-key', label: 'Public Key', derivable: false, fields: [k('publicKey'), k('cardanoType'), ...shelley] },
    { key: 'seed', label: 'Seed', derivable: true, fields: [k('client'), k('seed'), k('cardanoType'), passphrase, ...shelley] },
    { key: 'xprivate-key', label: 'XPrivate Key', derivable: true, fields: [k('xprivateKey'), k('strict'), k('cardanoType'), ...shelley] },
    { key: 'xpublic-key', label: 'XPublic Key', derivable: true, fields: [k('xpublicKey'), k('strict'), k('cardanoType'), ...shelley] }
  ],
  'electrum-v1': [
    { key: 'entropy', label: 'Entropy', derivable: true, fields: [k('client'), k('entropy'), k('language'), k('publicKeyType')] },
    { key: 'mnemonic', label: 'Mnemonic', derivable: true, fields: [k('client'), k('mnemonic'), k('publicKeyType')] },
    { key: 'private-key', label: 'Private Key', derivable: true, fields: [k('privateKey'), k('publicKeyType')] },
    { key: 'public-key', label: 'Public Key', derivable: true, fields: [k('publicKey'), k('publicKeyType')] },
    { key: 'seed', label: 'Seed', derivable: true, fields: [k('client'), k('seed'), k('publicKeyType')] },
    { key: 'wif', label: 'WIF', derivable: true, fields: [wif, bip38, bip38Passphrase, k('publicKeyType')] }
  ],
  'electrum-v2': [
    { key: 'entropy', label: 'Entropy', derivable: true, fields: [k('client'), k('entropy'), k('legacy'), k('mode'), k('language'), k('mnemonicType'), k('publicKeyType')] },
    { key: 'mnemonic', label: 'Mnemonic', derivable: true, fields: [k('client'), k('mnemonic'), k('legacy'), k('mode'), k('mnemonicType'), k('publicKeyType')] },
    { key: 'seed', label: 'Seed', derivable: true, fields: [k('client'), k('seed'), k('mode'), k('publicKeyType')] }
  ],
  monero: [
    { key: 'entropy', label: 'Entropy', derivable: true, fields: [k('client'), k('entropy'), k('language'), paymentID] },
    { key: 'mnemonic', label: 'Mnemonic', derivable: true, fields: [k('client'), k('mnemonic'), paymentID] },
    { key: 'private-key', label: 'Private Key', derivable: true, fields: [k('privateKey'), paymentID] },
    { key: 'seed', label: 'Seed', derivable: true, fields: [k('client'), k('seed'), paymentID] },
    { key: 'spend-private-key', label: 'Spend Private Key', derivable: true, fields: [k('spendPrivateKey'), paymentID] },
    { key: 'watch-only', label: 'Watch Only', derivable: true, fields: [k('viewPrivateKey'), k('spendPublicKey'), paymentID] }
  ]
};

/** Sources offered for an HD standard, in display order. */
/**
 * Whether the coin has a Wallet Import Format: only SLIP10-Secp256k1 coins do (Bitcoin, Ethereum, ...);
 * Ed25519, Nist256p1, Monero and Nano keys have no WIF prefix, and core returns no WIF for them.
 */
export function supportsWIF(symbol: string): boolean {
  try {
    const networks = getCryptocurrency(symbol).NETWORKS;
    return networks.getNetworks().some((name: string) => networks.getNetwork(name).WIF_PREFIX != null);
  } catch {
    return false;
  }
}

/** The sources of an HD standard, without WIF for a coin that has none. */
export function sourcesFor(hd: string, symbol?: string): SourceDef[] {
  return SOURCES[familyOf(hd)].filter((source: SourceDef) =>
    !source.excludeHDs?.includes(hd) && (!source.onlyHDs || source.onlyHDs.includes(hd)) &&
    !(source.key === 'wif' && symbol !== undefined && !supportsWIF(symbol))
  );
}

export function findSource(hd: string, from: string): SourceDef | undefined {
  return sourcesFor(hd).find((source: SourceDef) => source.key === from);
}

/** The fields of the selected source that apply right now, with their locked state resolved. */
export function activeSourceFields(state: DumpsState): Array<{ key: FieldKey; locked: boolean }> {
  const source = findSource(state.hd, state.from);
  if (!source) return [];
  return source.fields
    .filter((field: SourceField) => !field.when || field.when(state))
    .map((field: SourceField) => ({ key: field.key, locked: field.locked?.(state) ?? false }));
}
