import {
  KeyValuePairInterface, GroupBoxInterface
} from './interfaces';

export const publicKeyTypes: string[] = [
  'compressed', 'uncompressed'
];

export const addressTypes: string[] = [
  'payment', 'staking'
];

export const mnemonicTypes: string[] = [
  'standard', 'segwit', 'standard-2fa', 'segwit-2fa'
];

export const modes: string[] = [
  'standard', 'segwit'
];

export const cardanoTypes: string[] = [
  'byron-icarus', 'byron-ledger', 'byron-legacy', 'shelley-icarus', 'shelley-ledger'
];

export const changes: KeyValuePairInterface[] = [
  { key: 'External', value: 'external-chain' },
  { key: 'Internal', value: 'internal-chain' }
];

export const roles: KeyValuePairInterface[] = [
  { key: 'External', value: 'external-chain' },
  { key: 'Internal', value: 'internal-chain' },
  { key: 'Staking', value: 'staking-key' }
];

export const customClients: KeyValuePairInterface[] = [
  { key: 'Custom', value: null },
  { key: 'Bitcoin Core', value: "m/0'/0'" },
  { key: 'blockchain.info', value: "m/44'/0'/0'" },
  { key: 'MultiBit HD', value: "m/0'/0" },
  { key: 'Coinomi, Ledger', value: "m/44'/0'/0'" }
];

export const semantics: KeyValuePairInterface[] = [
  { key: 'P2WPKH', value: 'p2wpkh' },
  { key: 'P2WPKH-In-P2SH', value: 'p2wpkh-in-p2sh' },
  { key: 'P2WSH', value: 'p2wsh' },
  { key: 'P2WSH-In-P2SH', value: 'p2wsh-in-p2sh' }
];

export const formats: string[] = [
  'json', 'csv'
];

export const derivations: string[] = [
  'Custom', 'BIP44', 'BIP49', 'BIP84', 'BIP86', 'CIP1852', 'Electrum', 'Monero', 'LNURL-Auth', 'HDW'
];

export const groupBox: GroupBoxInterface = {
  name: null,
  color: 'var(--hd-border)',
  flag: null,
  flags: {
    warning: 'var(--hd-warning-border)',
    error: 'var(--hd-danger-border)'
  }
}
