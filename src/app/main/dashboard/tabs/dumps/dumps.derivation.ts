/**
 * The Derivation card: which index fields each derivation needs, and the
 * labelled path diagram (m → purpose → coin → account → change → address).
 */

import { DumpsInterface } from '../../../../../interfaces';
import { FieldInput, FieldKey } from './dumps.fields';
import { createDerivation, PathLevel } from './dumps.generator';

export interface DerivationField {
  key: FieldKey;
  /** Overrides the field's usual input, e.g. Electrum's change is a typed index, not a select. */
  input?: FieldInput;
}

const BIP_STYLE: DerivationField[] = [{ key: 'account' }, { key: 'change' }, { key: 'address' }];

export const DERIVATION_FIELDS: Record<string, DerivationField[]> = {
  Custom: [{ key: 'path' }, { key: 'customClient' }],
  BIP44: BIP_STYLE,
  BIP49: BIP_STYLE,
  BIP84: BIP_STYLE,
  BIP86: BIP_STYLE,
  CIP1852: [{ key: 'account' }, { key: 'role' }, { key: 'address' }],
  Electrum: [{ key: 'change', input: 'text' }, { key: 'address' }],
  Monero: [{ key: 'minor' }, { key: 'major' }],
  HDW: [{ key: 'account' }, { key: 'address' }]
};

/** What each level of the path means, per derivation. Custom paths have no fixed meaning. */
const LEVEL_LABELS: Record<string, string[]> = {
  BIP44: ['purpose', 'coin', 'account', 'change', 'address'],
  BIP49: ['purpose', 'coin', 'account', 'change', 'address'],
  BIP84: ['purpose', 'coin', 'account', 'change', 'address'],
  BIP86: ['purpose', 'coin', 'account', 'change', 'address'],
  CIP1852: ['purpose', 'coin', 'account', 'role', 'address'],
  Electrum: ['change', 'address'],
  Monero: ['minor', 'major'],
  HDW: ['account', 'ecc', 'address']
};

export interface PathSegment {
  /** `44`, `0` or a range such as `0-10`. */
  value: string;
  hardened: boolean;
  isRange: boolean;
  label: string;
}

export interface PathDiagram {
  segments: PathSegment[];
  /** The full path as text, e.g. `m/44'/0'/0'/0/0-10`. */
  path: string;
}

/** Builds the diagram from the library's own reading of the form, or null while the input is incomplete. */
export function pathDiagram(data: DumpsInterface): PathDiagram | null {
  try {
    const levels = createDerivation(data).getDerivations() as PathLevel[];
    const labels = LEVEL_LABELS[data.derivation] ?? [];
    const segments: PathSegment[] = levels.map((level: PathLevel, position: number) => {
      const isRange = level.length === 3;
      const value = isRange ? `${level[0]}-${level[1]}` : `${level[0]}`;
      return { value, hardened: level[level.length - 1] as boolean, isRange, label: labels[position] ?? `level ${position + 1}` };
    });
    const path = ['m', ...segments.map((segment: PathSegment) => segment.value + (segment.hardened ? "'" : ''))].join('/');
    return { segments, path };
  } catch {
    return null;
  }
}
