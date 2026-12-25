/**
 * Every input of the Dumps form, defined once.
 *
 * A field knows its label, how it is rendered, the name it uses in a shared
 * URL and how it is validated. Which fields appear for a given source lives in
 * `dumps.sources.ts`; which options a select offers lives in `dumps.options.ts`.
 */

import { AbstractControl, FormBuilder, FormGroup, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';

export type FieldKey =
  // Scope
  | 'ecc' | 'symbol' | 'network' | 'hd' | 'from'
  // Source
  | 'client' | 'entropy' | 'mnemonic' | 'mnemonicType' | 'legacy' | 'language' | 'seed'
  | 'xprivateKey' | 'xpublicKey' | 'strict' | 'privateKey' | 'publicKey' | 'wif' | 'bip38'
  | 'spendPrivateKey' | 'viewPrivateKey' | 'spendPublicKey' | 'paymentID'
  | 'passphrase' | 'publicKeyType' | 'semantic' | 'mode'
  | 'cardanoType' | 'addressType' | 'stakingPublicKey' | 'bounceable'
  // Derivation
  | 'derivation' | 'path' | 'customClient' | 'account' | 'change' | 'role' | 'address' | 'minor' | 'major' | 'domain'
  // Output
  | 'format' | 'exclude' | 'include';

export type FieldInput = 'text' | 'select' | 'checkbox';

export interface FieldDef {
  label: string;
  input: FieldInput;
  /** Query parameter name used in shared URLs, e.g. `xprivate-key`. */
  param: string;
  initial: string | boolean | null;
  validators?: ValidatorFn[];
  placeholder?: string;
  /** May be left empty: "Optional" is shown beside the label. */
  optional?: boolean;
  /** Holds key material: rendered in a monospace font. */
  secret?: boolean;
  /** Takes the full width of its card. */
  wide?: boolean;
  /** Controls funds when leaked (mnemonic, private keys, ...): Share leaves it out unless the user opts in. */
  sensitive?: boolean;
}

const HEX = /^[a-fA-F0-9]+$/;
const INDEX = /^\d+(-\d+)?$/;
const PATH = /^m(\/(\d+(-\d+)?'?)?)+$/;
const DOMAIN = /^[a-zA-Z0-9.-]+(:\d+)?$/;
const KEYS = /^([a-zA-Z0-9_-]+(:[a-zA-Z0-9_-]+)?)(,[a-zA-Z0-9_-]+(:[a-zA-Z0-9_-]+)?)*$/;

/** Rejects ranges written backwards, e.g. `10-2` (or `m/0'/10-2` inside a path). */
export function rangeValidator(control: AbstractControl): ValidationErrors | null {
  const value: string | null = control.value;
  if (!value) return null;
  for (const [, first, second] of String(value).matchAll(/(\d+)-(\d+)/g)) {
    if (Number(first) >= Number(second)) {
      return { comparison: { firstNumber: Number(first), secondNumber: Number(second) } };
    }
  }
  return null;
}

const required = Validators.required;
const index = [required, Validators.pattern(INDEX), rangeValidator];
const hex = [required, Validators.pattern(HEX)];

export const FIELDS: Record<FieldKey, FieldDef> = {
  ecc: { label: 'ECC', input: 'select', param: 'ecc', initial: 'SLIP10-Secp256k1', validators: [required] },
  symbol: { label: 'Cryptocurrency', input: 'select', param: 'symbol', initial: 'BTC', validators: [required] },
  network: { label: 'Network', input: 'select', param: 'network', initial: 'mainnet', validators: [required] },
  hd: { label: 'HD', input: 'select', param: 'hd', initial: 'BIP44', validators: [required] },
  from: { label: 'From', input: 'select', param: 'from', initial: 'mnemonic', validators: [required] },

  client: { label: 'Client', input: 'select', param: 'client', initial: 'BIP39', validators: [required] },
  entropy: {
    label: 'Entropy', input: 'text', param: 'entropy', initial: null, secret: true, placeholder: 'e.g. 7f7f7f7f7f7f7f7f…', sensitive: true,
    validators: [required, Validators.pattern(HEX), Validators.minLength(32), Validators.maxLength(128)]
  },
  mnemonic: { label: 'Mnemonic', input: 'text', param: 'mnemonic', initial: null, secret: true, placeholder: 'e.g. abandon ability able about …', sensitive: true, validators: [required] },
  mnemonicType: { label: 'Mnemonic Type', input: 'select', param: 'mnemonic-type', initial: 'standard', validators: [required] },
  /** Electrum-V2 mnemonics made by python-hdwallet v3.7.1 / hdwallet.js 1.0.0-beta.14 and earlier, before Electrum's normalization */
  legacy: { label: 'Legacy', input: 'checkbox', param: 'legacy', initial: false },
  language: { label: 'Language', input: 'select', param: 'language', initial: 'english', validators: [required] },
  seed: { label: 'Seed', input: 'text', param: 'seed', initial: null, secret: true, placeholder: 'e.g. 5eb00bbddcf06908…', sensitive: true, validators: [required] },
  xprivateKey: { label: 'XPrivate Key', input: 'text', param: 'xprivate-key', initial: null, secret: true, placeholder: 'e.g. xprv9s21ZrQH143K…', sensitive: true, validators: [required] },
  xpublicKey: { label: 'XPublic Key', input: 'text', param: 'xpublic-key', initial: null, secret: true, placeholder: 'e.g. xpub661MyMwAqRbc…', validators: [required] },
  strict: { label: 'Strict', input: 'checkbox', param: 'strict', initial: true },
  privateKey: { label: 'Private Key', input: 'text', param: 'private-key', initial: null, secret: true, placeholder: 'e.g. e8f32e723decf405…', sensitive: true, validators: hex },
  publicKey: { label: 'Public Key', input: 'text', param: 'public-key', initial: null, secret: true, placeholder: 'e.g. 0339a36013301597…', validators: hex },
  wif: { label: 'Wallet Import Format', input: 'text', param: 'wif', initial: null, secret: true, placeholder: 'e.g. KwDiBf89QgGbjEhK…', sensitive: true, validators: [required] },
  bip38: { label: 'BIP38', input: 'checkbox', param: 'bip38', initial: false },
  spendPrivateKey: { label: 'Spend Private Key', input: 'text', param: 'spend-private-key', initial: null, secret: true, placeholder: 'e.g. 0e7e1d1c2b0bd37a…', sensitive: true, validators: hex },
  viewPrivateKey: { label: 'View Private Key', input: 'text', param: 'view-private-key', initial: null, secret: true, placeholder: 'e.g. 7a6a1f0d8c1e2b43…', sensitive: true, validators: hex },
  spendPublicKey: { label: 'Spend Public Key', input: 'text', param: 'spend-public-key', initial: null, secret: true, placeholder: 'e.g. 3fb2c6d4a9e15b70…', validators: hex },
  paymentID: {
    label: 'Payment ID', input: 'text', param: 'payment-id', initial: null, secret: true, optional: true, placeholder: 'e.g. ad17dc6e…',
    validators: [Validators.pattern(HEX), Validators.minLength(16), Validators.maxLength(16)]
  },
  passphrase: { label: 'Passphrase', input: 'text', param: 'passphrase', initial: null, secret: true, sensitive: true, optional: true, placeholder: 'e.g. K7#pQ2v!Lm9$xZ' },
  publicKeyType: { label: 'Public Key Type', input: 'select', param: 'public-key-type', initial: 'compressed', validators: [required] },
  semantic: { label: 'Semantic', input: 'select', param: 'semantic', initial: 'p2pkh', validators: [required] },
  mode: { label: 'Mode', input: 'select', param: 'mode', initial: 'standard', validators: [required] },
  cardanoType: { label: 'Cardano Type', input: 'select', param: 'cardano-type', initial: 'shelley-icarus', validators: [required] },
  addressType: { label: 'Address Type', input: 'select', param: 'address-type', initial: 'payment', validators: [required] },
  bounceable: { label: 'Bounceable', input: 'checkbox', param: 'bounceable', initial: false },
  stakingPublicKey: { label: 'Staking Public Key', input: 'text', param: 'staking-public-key', initial: null, secret: true, placeholder: 'e.g. ca2c2d4e8f9a1b3c…', validators: [required] },

  derivation: { label: 'Derivation', input: 'select', param: 'derivation', initial: 'BIP44', validators: [required] },
  path: {
    label: 'Path', input: 'text', param: 'path', initial: "m/0'/0-1", placeholder: "m/0'/0",
    validators: [required, Validators.pattern(PATH), rangeValidator]
  },
  customClient: { label: 'Preset', input: 'select', param: 'custom-client', initial: null },
  account: { label: 'Account', input: 'text', param: 'account', initial: '0', placeholder: 'index', validators: index },
  change: { label: 'Change', input: 'select', param: 'change', initial: 'external-chain', validators: [required] },
  role: { label: 'Role', input: 'select', param: 'role', initial: 'external-chain', validators: [required] },
  address: { label: 'Address', input: 'text', param: 'address', initial: '0-10', placeholder: 'index', validators: index },
  minor: { label: 'Minor', input: 'text', param: 'minor', initial: '1', placeholder: 'index', validators: index },
  major: { label: 'Major', input: 'text', param: 'major', initial: '0-10', placeholder: 'index', validators: index },
  /** LNURL-Auth service: empty derives the hashing key (m/138'/0), a domain its linking key */
  domain: {
    label: 'Domain', input: 'text', param: 'domain', initial: null, optional: true, wide: true, placeholder: 'e.g. site.com',
    validators: [Validators.pattern(DOMAIN)]
  },

  format: { label: 'Format', input: 'select', param: 'format', initial: 'json', validators: [required] },
  exclude: { label: 'Exclude', input: 'text', param: 'exclude', initial: 'root', placeholder: 'e.g. root,indexes', validators: [Validators.pattern(KEYS)] },
  include: { label: 'Include', input: 'text', param: 'include', initial: null, placeholder: 'e.g. at:path,address', validators: [required, Validators.pattern(KEYS)] }
};

export const FIELD_KEYS = Object.keys(FIELDS) as FieldKey[];

/** Electrum's change level is a plain index (`0` or `0-1`), not a chain name. */
export const ELECTRUM_CHANGE_VALIDATORS: ValidatorFn[] = index;

export function createDumpsForm(formBuilder: FormBuilder): FormGroup {
  const controls: Record<string, unknown[]> = {};
  for (const key of FIELD_KEYS) {
    controls[key] = [FIELDS[key].initial, FIELDS[key].validators ?? []];
  }
  return formBuilder.group(controls);
}

/** Maps a URL query parameter (`xprivate-key`, `xprivate_key`, `XPrivate-Key`) back to its field. */
export function fieldFromParam(param: string): FieldKey | undefined {
  const normalized = param.toLowerCase().replace(/_/g, '-');
  return FIELD_KEYS.find((key: FieldKey) => FIELDS[key].param === normalized);
}

/** Human-readable error for an invalid field, shown in the output pane. */
export function describeError(key: FieldKey, errors: ValidationErrors): string {
  const label = FIELDS[key].label;
  if (errors['required']) return `${label} is required`;
  if (errors['pattern']) return `${label} has an invalid format`;
  if (errors['minlength']) return `${label} must be at least ${errors['minlength'].requiredLength} characters long`;
  if (errors['maxlength']) return `${label} must be no more than ${errors['maxlength'].requiredLength} characters long`;
  if (errors['comparison']) {
    const { firstNumber, secondNumber } = errors['comparison'];
    return `Invalid range for ${label}: ${firstNumber}-${secondNumber} must go from the smaller to the larger number`;
  }
  return `${label} has an invalid format`;
}
