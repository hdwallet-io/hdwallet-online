/**
 * The Generate panel under a Source field: makes a new entropy, mnemonic, seed
 * or passphrase and hands it back to fill the field.
 *
 * The client, language and types come from the Dumps form, so the result always
 * fits the selected cryptocurrency and HD standard; the panel only asks for what
 * the form does not know (strength, words, the mnemonic behind a seed, ...).
 */

import { Component, computed, effect, EventEmitter, inject, input, Output, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

import { ENTROPIES } from '@hdwallet/core/entropies';
import { ELECTRUM_V2_MNEMONIC_TYPES, MNEMONICS, SLIP39Mnemonic } from '@hdwallet/core/mnemonics';
import { SEEDS } from '@hdwallet/core/seeds';

import { ComboboxInterface } from '../../../../../../interfaces';
import { generatePassphrase, toTitleCase } from '../../../../../../utils';
import { CustomComboboxComponent } from '../../../../../common/custom-combobox/custom-combobox.component';
import { TerminalService } from '../../../../../services/terminal/terminal.service';
import { GroupBoxService } from '../../../../../services/group-box/group-box.service';
import { DumpsState, languageOptions } from '../dumps.options';
import { AnalyticsService } from '../../../../../services/analytics/analytics.service';

export type GeneratorKind = 'entropy' | 'mnemonic' | 'seed' | 'passphrase';

/** The panel's last choices, kept in this browser so it reopens where it was left. */
const CHOICES_KEY: string = 'generator-choices';

type MnemonicFrom = 'words' | 'entropy' | 'bip39';

interface Choices {
  strength?: number;
  from?: MnemonicFrom;
  words?: number;
  language?: string;
  mnemonicType?: string;
  length?: string;
  upperCase?: boolean;
  lowerCase?: boolean;
  numbers?: boolean;
  symbols?: boolean;
  groupThreshold?: string;
  groups?: string;
  extendable?: boolean;
  iterationExponent?: string;
}

function readChoices(): Choices {
  try {
    return JSON.parse(localStorage.getItem(CHOICES_KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

const titled = (value: string): ComboboxInterface => ({ name: toTitleCase(value), value });
const numbered = (value: number): ComboboxInterface => ({ name: String(value), value });

@Component({
  selector: 'app-generator',
  imports: [ReactiveFormsModule, CustomComboboxComponent],
  templateUrl: './generator.html',
  styleUrl: './generator.css'
})
export class GeneratorComponent {

  readonly kind = input.required<GeneratorKind>();
  readonly state = input.required<DumpsState>();
  @Output() readonly generated = new EventEmitter<string>();
  @Output() readonly closed = new EventEmitter<void>();

  // Entropy
  readonly strength = new FormControl<number | null>(null);
  readonly strengths = computed<ComboboxInterface[]>(() => this.entropyClass()?.strengths.map(numbered) ?? []);

  // Mnemonic
  readonly from = new FormControl<MnemonicFrom>('words', { nonNullable: true });
  /** SLIP39 can also back up existing BIP39 words as shares. */
  readonly froms = computed<ComboboxInterface[]>(() => this.isSLIP39()
    ? [...['words', 'entropy'].map(titled), { name: 'Mnemonic', value: 'bip39' }]
    : ['words', 'entropy'].map(titled));
  readonly words = new FormControl<number | null>(null);
  readonly wordsList = computed<ComboboxInterface[]>(() => this.mnemonicClass()?.wordsList.map(numbered) ?? []);
  readonly language = new FormControl<string>('english', { nonNullable: true });
  readonly languages = computed<ComboboxInterface[]>(() => languageOptions(this.client()));
  readonly entropy = new FormControl<string>('', { nonNullable: true });
  readonly bip39Words = new FormControl<string>('', { nonNullable: true });

  // SLIP39 shares: groups of "threshold/count", how many groups recover the secret, and the encryption options
  readonly groupThreshold = new FormControl<string>('1', { nonNullable: true });
  readonly groups = new FormControl<string>('1/1', { nonNullable: true });
  readonly extendable = new FormControl<boolean>(true, { nonNullable: true });
  readonly iterationExponent = new FormControl<string>('1', { nonNullable: true });

  // Seed
  readonly mnemonic = new FormControl<string>('', { nonNullable: true });
  readonly passphrase = new FormControl<string>('', { nonNullable: true });
  readonly mnemonicType = new FormControl<string>('standard', { nonNullable: true });
  readonly mnemonicTypes: ComboboxInterface[] = Object.values(ELECTRUM_V2_MNEMONIC_TYPES).map(titled);

  // Passphrase
  readonly length = new FormControl<string>('12', { nonNullable: true });
  readonly upperCase = new FormControl<boolean>(true, { nonNullable: true });
  readonly lowerCase = new FormControl<boolean>(true, { nonNullable: true });
  readonly numbers = new FormControl<boolean>(true, { nonNullable: true });
  readonly symbols = new FormControl<boolean>(false, { nonNullable: true });

  /** The client of the Dumps form: BIP39, Electrum-V1, Electrum-V2, Monero, Algorand or Cardano (seeds only). */
  readonly client = computed<string>(() => this.state().client ?? 'BIP39');
  /** Electrum-V2 mnemonics carry a type; the mnemonic source has it in the form, the seed source asks here. */
  readonly isElectrumV2 = computed<boolean>(() => this.client() === 'Electrum-V2');
  /** SLIP39 splits the secret into shares, encrypted with the wallet passphrase of the form. */
  readonly isSLIP39 = computed<boolean>(() => this.client() === 'SLIP39');
  /** Read through a computed so typing elsewhere in the form does not reset the panel. */
  private readonly formLanguage = computed<string>(() => this.state().language ?? 'english');
  /** The panel title, "Entropy", shown with the client beside it. */
  readonly title = computed<string>(() => toTitleCase(this.kind()));

  private readonly entropyClass = computed(() => this.find(() => ENTROPIES.getEntropyClass(this.client())));
  private readonly mnemonicClass = computed(() => this.find(() => MNEMONICS.getMnemonicClass(this.client())));

  private readonly choices: Choices = readChoices();
  /** Outlines this panel in red, instead of its card, when its value fails; cleared on the next try. */
  readonly hasError = signal<boolean>(false);
  private readonly analytics = inject(AnalyticsService);

  constructor(
    private terminalService: TerminalService,
    private groupBoxService: GroupBoxService
  ) {
    const choices = this.choices;
    this.from.setValue(choices.from ?? 'words');
    this.mnemonicType.setValue(choices.mnemonicType ?? 'standard');
    this.length.setValue(choices.length ?? '12');
    this.upperCase.setValue(choices.upperCase ?? true);
    this.lowerCase.setValue(choices.lowerCase ?? true);
    this.numbers.setValue(choices.numbers ?? true);
    this.symbols.setValue(choices.symbols ?? false);
    this.groupThreshold.setValue(choices.groupThreshold ?? '1');
    this.groups.setValue(choices.groups ?? '1/1');
    this.extendable.setValue(choices.extendable ?? true);
    this.iterationExponent.setValue(choices.iterationExponent ?? '1');

    // Use the last strength, word count and language while the client offers them, else its first ones
    effect(() => {
      const pick = <T>(options: ComboboxInterface[], ...wanted: (T | undefined)[]): T | null => {
        const values = options.map((item: ComboboxInterface) => item.value);
        return (wanted.find((value) => value !== undefined && values.includes(value)) ?? values[0] ?? null) as T | null;
      };
      this.strength.setValue(pick<number>(this.strengths(), choices.strength));
      this.words.setValue(pick<number>(this.wordsList(), choices.words));
      this.language.setValue(pick<string>(this.languages(), choices.language, this.formLanguage(), 'english') ?? 'english');
    });
  }

  /** Remembers the panel's choices for the next time it opens. */
  private saveChoices(): void {
    const choices: Choices = {
      ...this.choices,
      from: this.from.value,
      mnemonicType: this.mnemonicType.value,
      length: this.length.value,
      upperCase: this.upperCase.value,
      lowerCase: this.lowerCase.value,
      numbers: this.numbers.value,
      symbols: this.symbols.value,
      groupThreshold: this.groupThreshold.value,
      groups: this.groups.value,
      extendable: this.extendable.value,
      iterationExponent: this.iterationExponent.value
    };
    // Strength, words and language only mean something for the panel that shows them
    if (this.kind() === 'entropy' && this.strength.value !== null) choices.strength = this.strength.value;
    if (this.kind() === 'mnemonic') {
      if (this.words.value !== null) choices.words = this.words.value;
      choices.language = this.language.value;
    }
    Object.assign(this.choices, choices);
    try {
      localStorage.setItem(CHOICES_KEY, JSON.stringify(choices));
    } catch { /* storage may be blocked; the choices then last for this panel only */ }
  }

  /** Seeds of BIP39, Electrum-V2 and the Ledger Cardano types take a passphrase. */
  hasSeedPassphrase(): boolean {
    const state = this.state();
    return ['BIP39', 'Electrum-V2', 'SLIP39'].includes(this.client()) ||
      (this.client() === 'Cardano' && ['byron-ledger', 'shelley-ledger'].includes(state.cardanoType));
  }

  generate(): void {
    this.hasError.set(false);
    try {
      const value = this.make();
      if (value === null) return;
      this.saveChoices();
      // The kind of value and the options picked, never the value itself
      const kind = this.kind();
      this.analytics.event('generator_used', {
        kind,
        client: kind === 'passphrase' ? 'random' : this.client(),
        ...(kind === 'mnemonic' ? { language: this.language.value, words: this.from.value === 'words' ? String(this.words.value) : `from-${this.from.value}` } : {}),
        ...(kind === 'mnemonic' && this.isSLIP39() ? { groups: this.groups.value, group_threshold: this.groupThreshold.value } : {}),
        ...(kind === 'entropy' ? { strength: String(this.strength.value) } : {})
      });
      this.groupBoxService.update(null, null);
      this.generated.emit(value);
    } catch (error) {
      this.fail((error as Error)?.message || `Invalid ${this.client()} ${this.kind()}`);
    }
  }

  private make(): string | null {
    const state = this.state();
    switch (this.kind()) {
      case 'entropy':
        return this.entropyClass()!.generate(this.strength.value!);
      case 'mnemonic': {
        if (this.isSLIP39()) return this.makeShares();
        const options = { mnemonicType: this.isElectrumV2() ? state.mnemonicType ?? 'standard' : undefined };
        const mnemonic = this.mnemonicClass()!;
        if (this.from.value === 'entropy') {
          if (!this.entropy.value.trim()) return this.fail('Entropy is required');
          return mnemonic.fromEntropy(this.entropy.value.trim(), this.language.value, options);
        }
        return mnemonic.fromWords(this.words.value!, this.language.value, options);
      }
      case 'seed': {
        if (!this.mnemonic.value.trim()) return this.fail('Mnemonic is required');
        return SEEDS.getSeedClass(this.client()).fromMnemonic(this.mnemonic.value.trim(), {
          mnemonicType: this.isElectrumV2() ? this.mnemonicType.value : undefined,
          cardanoType: this.client() === 'Cardano' ? state.cardanoType : undefined,
          passphrase: this.hasSeedPassphrase() && this.passphrase.value ? this.passphrase.value : undefined
        });
      }
      case 'passphrase': {
        const length = Number(this.length.value);
        if (!/^\d+$/.test(this.length.value) || length < 1 || length > 999) {
          return this.fail('Length must be a number from 1 to 999');
        }
        if (!(this.upperCase.value || this.lowerCase.value || this.numbers.value || this.symbols.value)) {
          return this.fail('Select at least one of upper case, lower case, numbers or symbols');
        }
        return generatePassphrase(length, this.upperCase.value, this.lowerCase.value, this.numbers.value, this.symbols.value);
      }
    }
  }

  /** SLIP39 shares, one per line, encrypted with the passphrase of the form so the wallet opens with it. */
  private makeShares(): string | null {
    const groupThreshold = Number(this.groupThreshold.value);
    const iterationExponent = Number(this.iterationExponent.value);
    if (!/^\d+$/.test(this.groupThreshold.value) || groupThreshold < 1) {
      return this.fail('Group threshold must be a number of 1 or more');
    }
    if (!/^\d+$/.test(this.iterationExponent.value) || iterationExponent > 15) {
      return this.fail('Iteration exponent must be a number from 0 to 15');
    }
    const options = {
      groupThreshold,
      groups: SLIP39Mnemonic.parseGroups(this.groups.value),
      passphrase: this.state().passphrase ?? '',
      extendable: this.extendable.value,
      iterationExponent
    };
    switch (this.from.value) {
      case 'entropy':
        if (!this.entropy.value.trim()) return this.fail('Entropy is required');
        return SLIP39Mnemonic.fromEntropy(this.entropy.value.trim(), 'english', options);
      case 'bip39':
        if (!this.bip39Words.value.trim()) return this.fail('A BIP39 mnemonic is required');
        return SLIP39Mnemonic.fromBIP39(this.bip39Words.value.trim(), options);
      default:
        return SLIP39Mnemonic.fromWords(this.words.value!, 'english', options);
    }
  }

  private fail(message: string): null {
    this.hasError.set(true);
    this.terminalService.update(message, 'error');
    return null;
  }

  private find<T>(get: () => T): T | null {
    try {
      return get();
    } catch {
      return null;
    }
  }
}
