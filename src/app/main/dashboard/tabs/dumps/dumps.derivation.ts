/**
 * The Derivation card: which index fields each derivation needs, and the
 * labelled path diagram (m → purpose → coin → account → change → address).
 */

import { DumpsInterface } from '../../../../../interfaces';
import { FieldInput, FieldKey } from './dumps.fields';
import { countPaths, createDerivation, PathLevel } from './dumps.generator';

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

/** A level of the path: what it means, and the field that sets it (null when the standard fixes it). */
interface Level {
  label: string;
  field: FieldKey | null;
}

const level = (label: string, field: FieldKey | null = label as FieldKey): Level => ({ label, field });
const PURPOSE = level('purpose', null);
const COIN = level('coin', null);

/** What each level of the path means, per derivation. Every level of a Custom path is set by the path field. */
const LEVELS: Record<string, Level[]> = {
  BIP44: [PURPOSE, COIN, level('account'), level('change'), level('address')],
  BIP49: [PURPOSE, COIN, level('account'), level('change'), level('address')],
  BIP84: [PURPOSE, COIN, level('account'), level('change'), level('address')],
  BIP86: [PURPOSE, COIN, level('account'), level('change'), level('address')],
  CIP1852: [PURPOSE, COIN, level('account'), level('role'), level('address')],
  Electrum: [level('change'), level('address')],
  Monero: [level('minor'), level('major')],
  HDW: [level('account'), level('ecc', null), level('address')]
};

export interface PathSegment {
  /** `44`, `0` or a range such as `0-10`. */
  value: string;
  hardened: boolean;
  isRange: boolean;
  label: string;
  /** The form field that sets this level, or null when the standard fixes it. */
  field: FieldKey | null;
}

export interface PathDiagram {
  segments: PathSegment[];
  /** The full path as text, e.g. `m/44'/0'/0'/0/0-10`. */
  path: string;
  /** How many concrete paths the ranges expand to. */
  count: number;
}

/** Builds the diagram from the library's own reading of the form, or null while the input is incomplete. */
export function pathDiagram(data: DumpsInterface): PathDiagram | null {
  try {
    const levels = createDerivation(data).getDerivations() as PathLevel[];
    const meanings = LEVELS[data.derivation];
    const segments: PathSegment[] = levels.map((pathLevel: PathLevel, position: number) => {
      const isRange = pathLevel.length === 3;
      const meaning = meanings?.[position] ?? level(`level ${position + 1}`, 'path');
      return {
        value: isRange ? `${pathLevel[0]}-${pathLevel[1]}` : `${pathLevel[0]}`,
        hardened: pathLevel[pathLevel.length - 1] as boolean,
        isRange,
        label: meaning.label,
        field: meaning.field
      };
    });
    const path = ['m', ...segments.map((segment: PathSegment) => segment.value + (segment.hardened ? "'" : ''))].join('/');
    return { segments, path, count: countPaths(levels) };
  } catch {
    return null;
  }
}
