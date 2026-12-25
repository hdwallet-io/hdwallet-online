import { Component, computed, ElementRef, EventEmitter, OnInit, Output, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, ParamMap, Params, Router } from '@angular/router';
import { take } from 'rxjs/operators';

import { getCryptocurrency } from '@hdwallet/core/cryptocurrencies';

import { ComboboxInterface, DictionaryInterface, DumpsInterface } from '../../../../../interfaces';
import { getDateTimeStamp, saveAsCSV, saveAsJSON, toLowerCase } from '../../../../../utils';
import { StorageService } from '../../../../services/storage/storage.service';
import { SettingsService } from '../../../../services/settings/settings.service';
import { AnalyticsService, resultsBucket } from '../../../../services/analytics/analytics.service';
import { TerminalService } from '../../../../services/terminal/terminal.service';
import { GroupBoxService } from '../../../../services/group-box/group-box.service';
import { CustomComboboxComponent } from '../../../../common/custom-combobox/custom-combobox.component';
import { StepCardComponent } from '../../../../common/step-card/step-card.component';
import { GeneratorComponent } from './generator/generator.component';
import { BIP38Component, BIP38Fill } from './bip38/bip38.component';
import {
  createDumpsForm, describeError, ELECTRUM_CHANGE_VALIDATORS, FieldDef, FieldInput, FieldKey, FIELDS, fieldFromParam
} from './dumps.fields';
import { activeSourceFields, findSource, sourcesFor, SourceDef, supportsBIP38 } from './dumps.sources';
import {
  customClientOptions, defaultDerivation, defaultHDFor, defaultInclude, defaultPublicKeyType, defaultSemantic, defaultSymbolFor,
  derivationOptions, DumpsState, familyOf, hdOptions, isKnownEcc, isSymbolOnEcc, selectOptions
} from './dumps.options';
import { DERIVATION_FIELDS, DerivationField, pathDiagram, PathSegment } from './dumps.derivation';
import { fieldIssue } from './dumps.validation';
import { applyDerivation, countPaths, createHDWallet, decryptWIF, exampleXKey, expectedDumps, PathLevel, streamDumps } from './dumps.generator';

/** The four cards of the form. Errors and warnings are pinned to one of them. */
export type DumpsCard = 'scope' | 'source' | 'derivation' | 'output';

const SELECT_KEYS: FieldKey[] = (Object.keys(FIELDS) as FieldKey[]).filter((key: FieldKey) => FIELDS[key].input === 'select');
/** Source fields with a Generate button that opens the generator panel. */
const GENERATED_KEYS: FieldKey[] = ['entropy', 'mnemonic', 'seed', 'passphrase'];
/** The starting path from an XPublic Key, which can only derive unhardened levels. */
const XPUBLIC_PATH: string = 'm/0/0-1';
/** Checkboxes shown on the same row as the key they modify. */
const INLINE_CHECKBOXES: Partial<Record<FieldKey, FieldKey>> = {
  xprivateKey: 'strict', xpublicKey: 'strict', wif: 'bip38', entropy: 'legacy', mnemonic: 'legacy'
};

/**
 * Dumps tab: pick a cryptocurrency and a source, derive keys and stream them to the output pane.
 *
 * The rules live next to this file, each in one place:
 *   dumps.fields.ts      every input: label, URL name, validation
 *   dumps.sources.ts     which fields each source (mnemonic, seed, WIF, ...) needs
 *   dumps.options.ts     what every select offers, and the defaults
 *   dumps.derivation.ts  derivation fields and the path diagram
 *   dumps.generator.ts   building the wallet and streaming the dumps
 *
 * This component only wires them to the form, the URL and the buttons.
 */
@Component({
  selector: 'app-dumps',
  imports: [ReactiveFormsModule, NgTemplateOutlet, CustomComboboxComponent, StepCardComponent, GeneratorComponent, BIP38Component],
  providers: [StorageService],
  templateUrl: './dumps.html',
  styleUrl: './dumps.css'
})
export class DumpsComponent implements OnInit {

  @Output() onShareModalOpen: EventEmitter<DictionaryInterface> = new EventEmitter<DictionaryInterface>();

  readonly form: FormGroup;
  readonly isLoading = signal<boolean>(false);

  /** The form value as a signal, so everything below recomputes when it changes. */
  readonly state = signal<DumpsState>({} as DumpsState);

  readonly sources = computed<ComboboxInterface[]>(() =>
    sourcesFor(this.state().hd, this.state().symbol).map((source: SourceDef) => ({ name: source.label, value: source.key }))
  );
  readonly sourceFields = computed(() => activeSourceFields(this.state()));
  readonly derivable = computed<boolean>(() => findSource(this.state().hd, this.state().from)?.derivable ?? false);
  readonly allowedDerivations = computed<string[]>(() => derivationOptions(this.state().hd, this.state().from, this.state().ecc));
  readonly derivationFields = computed<DerivationField[]>(() => DERIVATION_FIELDS[this.state().derivation] ?? []);
  readonly diagram = computed(() => this.derivable() ? pathDiagram(this.state()) : null);
  readonly options = computed<Partial<Record<FieldKey, ComboboxInterface[]>>>(() => {
    const state = this.state();
    const options: Partial<Record<FieldKey, ComboboxInterface[]>> = { from: this.sources() };
    for (const key of SELECT_KEYS) {
      if (key !== 'from') options[key] = selectOptions(key, state);
    }
    return options;
  });

  constructor(
    formBuilder: FormBuilder,
    public terminalService: TerminalService,
    public groupBoxService: GroupBoxService,
    private storageService: StorageService,
    private activatedRoute: ActivatedRoute,
    private router: Router,
    private elementRef: ElementRef<HTMLElement>,
    private settingsService: SettingsService,
    private analytics: AnalyticsService
  ) {
    this.form = createDumpsForm(formBuilder);
    this.selectSymbol('BTC');
  }

  ngOnInit(): void {
    // A change to one select resets the ones that depend on it (curve → coin → HD → source)
    this.watch('ecc', (ecc: string) => { this.selectEcc(ecc); this.updateRoute(); });
    this.watch('symbol', (symbol: string) => { this.selectSymbol(symbol); this.updateRoute(); });
    this.watch('hd', (hd: string) => this.selectHD(hd));
    this.watch('from', (from: string) => { this.selectFrom(from); this.openGenerator.set(null); });
    // Unticking BIP38 closes its panel
    this.watch('bip38', (bip38: boolean) => { if (!bip38 && this.openGenerator() === 'wif') this.openGenerator.set(null); });
    this.watch('client', () => this.keepValid('language', 'english'));
    this.watch('customClient', (path: string | null) => path && this.set('path', path));
    this.watch('derivation', () => this.updateChangeValidators());
    this.form.valueChanges.subscribe(() => this.sync());

    if (this.storageService.getStorage('disclaimer') === 'true') {
      this.initFromURL();
    } else {
      // Remember the link so it can be applied once the disclaimer is accepted
      this.storageService.setPendingAction(this.router.url.slice(1));
    }
  }

  // Form helpers

  private watch(key: FieldKey, handler: (value: any) => void): void {
    this.form.get(key)!.valueChanges.subscribe(handler);
  }

  private value<T = string>(key: FieldKey): T {
    return this.form.get(key)!.value;
  }

  /** Sets a field without triggering its watcher; callers run the cascade themselves. */
  private set(key: FieldKey, value: unknown): void {
    this.form.get(key)!.setValue(value, { emitEvent: false });
  }

  /** Keeps the current value if it is still offered, otherwise picks `preferred` or the first option. */
  private keepValid(key: FieldKey, preferred?: string): void {
    const values = selectOptions(key, this.form.getRawValue()).map((item: ComboboxInterface) => item.value);
    if (!values.includes(this.value(key))) {
      this.set(key, preferred !== undefined && values.includes(preferred) ? preferred : values[0] ?? null);
    }
  }

  private sync(): void {
    this.state.set(this.form.getRawValue());
  }

  // Cascade: curve → cryptocurrency → HD → source

  selectEcc(ecc: string): void {
    this.set('ecc', ecc);
    this.selectSymbol(defaultSymbolFor(ecc));
  }

  selectSymbol(symbol: string): void {
    const ecc = this.value('ecc');
    // The Default preset is the coin's own path, so it moves to the new coin's path
    const defaultOf = (coin: string): unknown => customClientOptions(coin).find((item) => item.name === 'Default')?.value;
    // The form may already hold the new coin here; the last synced state still has the previous one
    const previous = this.state().symbol ?? this.value('symbol');
    const wasDefault = this.value('customClient') !== null && this.value('customClient') === defaultOf(previous);
    this.set('symbol', symbol);
    if (getCryptocurrency(symbol).DEFAULT_HD === 'BIP32' && defaultOf(symbol)) {
      this.set('customClient', defaultOf(symbol) ?? null);
      this.set('path', defaultOf(symbol) ?? this.value('path'));
    } else if (wasDefault) {
      this.set('customClient', defaultOf(symbol) ?? null);
      this.set('path', defaultOf(symbol) ?? this.value('path'));
    }
    this.set('network', getCryptocurrency(symbol).DEFAULT_NETWORK.NAME);
    const hds = hdOptions(symbol, ecc).map((item: ComboboxInterface) => item.value);
    this.selectHD(hds.includes(this.value('hd')) ? this.value('hd') : defaultHDFor(symbol, ecc));
  }

  /** Keeps the address bar on /:ecc/:symbol for the current selection. */
  private updateRoute(): void {
    this.router.navigate([toLowerCase(this.value('ecc')), this.value('symbol')], {
      replaceUrl: true, queryParamsHandling: 'preserve'
    });
  }

  selectHD(hd: string): void {
    const symbol = this.value('symbol');
    this.set('hd', hd);
    this.set('change', familyOf(hd).startsWith('electrum') ? '0' : 'external-chain');
    this.set('publicKeyType', defaultPublicKeyType(hd, symbol));
    this.set('semantic', defaultSemantic(hd, symbol));
    this.set('cardanoType', 'shelley-icarus');
    this.set('addressType', 'payment');
    this.set('include', defaultInclude(hd, symbol));
    const sources = sourcesFor(hd, symbol).map((source: SourceDef) => source.key as string);
    this.selectFrom(sources.includes(this.value('from')) ? this.value('from') : 'mnemonic');
  }

  selectFrom(from: string): void {
    // An XPublic Key cannot derive hardened levels, and every preset has them: it starts at an unhardened
    // path, and leaving it goes back to the usual one (the form may already hold the new source; the last
    // synced state still has the previous one)
    const previous = this.state().from;
    if (from !== previous && (from === 'xpublic-key' || previous === 'xpublic-key')) {
      this.set('customClient', null);
      this.set('path', from === 'xpublic-key' ? XPUBLIC_PATH : FIELDS.path.initial);
    }
    this.set('from', from);
    this.set('client', selectOptions('client', this.form.getRawValue())[0].value);
    this.keepValid('language', 'english');
    this.keepValid('cardanoType');
    this.set('derivation', defaultDerivation(this.value('symbol'), derivationOptions(this.value('hd'), from, this.value('ecc'))));
    this.updateChangeValidators();
    if (!findSource(this.value('hd'), from)?.derivable) {
      this.set('format', 'json');
    }
    this.sync();
  }

  /** The path follows a chosen preset; with an XPublic Key the presets are off, as all of them are hardened. */
  isDerivationLocked(key: FieldKey): boolean {
    const state = this.state();
    if (key === 'customClient') return state.from === 'xpublic-key';
    return key === 'path' && !!state.customClient;
  }

  selectDerivation(derivation: string): void {
    this.form.get('derivation')!.setValue(derivation);
  }

  private updateChangeValidators(): void {
    const change = this.form.get('change')!;
    change.setValidators(this.value('derivation') === 'Electrum' ? ELECTRUM_CHANGE_VALIDATORS : [Validators.required]);
    change.updateValueAndValidity({ emitEvent: false });
  }

  // Template helpers

  readonly scopeKeys: FieldKey[] = ['ecc', 'symbol', 'network', 'hd', 'from'];

  readonly sourceLabel = computed<string>(() => findSource(this.state().hd, this.state().from)?.label ?? '');

  def(key: FieldKey): FieldDef {
    return FIELDS[key];
  }

  optionsOf(key: FieldKey): ComboboxInterface[] {
    return this.options()[key] ?? [];
  }

  inputOf(key: FieldKey, override?: FieldInput): FieldInput {
    return override ?? FIELDS[key].input;
  }

  /** A short example of what the field takes; a BIP38-encrypted WIF starts with 6P. */
  /** Example extended keys for the chosen coin, network and semantic, so the placeholder shows the right prefix. */
  private readonly exampleXKeys = computed(() => {
    const { symbol, network, ecc, hd, semantic, from } = this.state();
    if (from !== 'xprivate-key' && from !== 'xpublic-key') return { private: null, public: null };
    const data = { symbol, network, ecc, hd, semantic } as DumpsInterface;
    return { private: exampleXKey(data, 'private'), public: exampleXKey(data, 'public') };
  }, { equal: (a, b) => a.private === b.private && a.public === b.public });

  /** SLIP39 mnemonics hold several shares, one per line. */
  isMultiline(key: FieldKey): boolean {
    return key === 'mnemonic' && this.state().client === 'SLIP39';
  }

  placeholderOf(key: FieldKey): string {
    if (key === 'wif' && this.state().bip38) return 'e.g. 6PYNKZ1EAgYgmQfm…';
    if (this.isMultiline(key)) return 'One share per line, e.g.\nacademic acid academic always …\nacademic acid academic agency …';
    if (key === 'xprivateKey') return this.exampleXKeys().private ?? FIELDS[key].placeholder ?? '';
    if (key === 'xpublicKey') return this.exampleXKeys().public ?? FIELDS[key].placeholder ?? '';
    return FIELDS[key].placeholder ?? '';
  }

  /** Optional fields say so beside their label; the BIP38 passphrase is the key's password, so it is not optional. */
  isOptional(key: FieldKey): boolean {
    if (key === 'passphrase' && this.state().from === 'wif') return false;
    return FIELDS[key].optional === true;
  }

  labelOf(key: FieldKey): string {
    if (key === 'wif' && this.state().bip38) return 'Encrypted Wallet Import Format';
    if (this.isMultiline(key)) return 'Shares';
    if (key === 'passphrase' && this.state().from === 'wif') return 'Passphrase';
    return FIELDS[key].label;
  }

  /** The field being edited, so the path diagram can highlight its level. */
  readonly focusedField = signal<FieldKey | null>(null);

  /**
   * Text fields on screen whose value is wrong, outlined in red as they are typed: while a field
   * is focused only impossible characters count, once it is left the whole value is checked.
   */
  private readonly invalidKeys = computed<Set<FieldKey>>(() => {
    const state = this.state();
    const focused = this.focusedField();
    const keys: FieldKey[] = [
      ...this.sourceInputs().map((field) => field.key),
      ...(this.derivable() ? this.derivationFields().map((field: DerivationField) => field.key) : []),
      state.format === 'csv' ? 'include' : 'exclude'
    ];
    return new Set(keys.filter((key: FieldKey) => fieldIssue(key, state, key === focused) !== null));
  });
  /** The field Generate stopped at, outlined until its value changes. */
  private readonly submitIssue = signal<{ key: FieldKey; value: unknown } | null>(null);

  isInvalid(key: FieldKey): boolean {
    const issue = this.submitIssue();
    return this.invalidKeys().has(key) || (issue?.key === key && (this.state() as any)[key] === issue.value);
  }

  /** Jumps from a level of the path diagram to the field that sets it; dropdowns open right away. */
  focusField(key: FieldKey): void {
    const field = this.elementRef.nativeElement.querySelector(`[data-field="${key}"]`);
    const input = field?.querySelector('input');
    if (input) {
      input.focus();
      input.select();
    } else if (field) {
      field.querySelector('button')?.focus();
      // Open after this click has finished bubbling, or the dropdown closes itself as an outside click
      setTimeout(() => field.querySelector<HTMLElement>('.custom-combobox')?.click());
    }
  }

  segmentTitle(segment: PathSegment): string {
    if (!segment.field) return `Fixed by ${this.state().derivation}`;
    return `${segment.hardened ? 'Hardened · ' : ''}Edit ${FIELDS[segment.field].label}`;
  }

  /** The source field whose generator panel is open. */
  readonly openGenerator = signal<FieldKey | null>(null);

  /**
   * Entropy, mnemonic, seed and the mnemonic passphrase can be generated; a BIP38 passphrase cannot.
   * With BIP38 ticked, the WIF field opens the BIP38 panel instead.
   */
  canGenerate(key: FieldKey): boolean {
    if (key === 'wif') return this.state().bip38 && supportsBIP38(this.state());
    return GENERATED_KEYS.includes(key) && !(key === 'passphrase' && this.state().from === 'wif');
  }

  toggleGenerator(key: FieldKey): void {
    this.openGenerator.set(this.openGenerator() === key ? null : key);
  }

  /** Puts a generated value in its field and closes the panel. */
  fillGenerated(key: FieldKey, value: string): void {
    const control = this.form.get(key)!;
    control.setValue(value);
    control.markAsDirty();
    this.openGenerator.set(null);
  }

  /** Puts an encrypted key from the BIP38 panel in the WIF field, and with Encrypt its passphrase too. */
  fillBIP38(fill: BIP38Fill): void {
    this.fillGenerated('wif', fill.wif);
    if (fill.passphrase !== undefined) {
      this.form.get('passphrase')!.setValue(fill.passphrase);
    }
  }

  /** Dropdowns and checkboxes of the source, laid out side by side (Strict and BIP38 sit next to their key instead). */
  readonly sourceOptions = computed(() => this.sourceFields().filter((field) =>
    FIELDS[field.key].input !== 'text' && !this.isInlineCheckbox(field.key)
  ));
  /** Keys, phrases and other text fields of the source, one per row. */
  readonly sourceInputs = computed(() => this.sourceFields().filter((field) => FIELDS[field.key].input === 'text'));

  /** The checkbox shown next to this source field, when the source has it. */
  inlineCheckboxOf(key: FieldKey): FieldKey | null {
    const checkbox = INLINE_CHECKBOXES[key];
    return checkbox && this.sourceFields().some((field) => field.key === checkbox) ? checkbox : null;
  }

  /** Whether this checkbox is already shown next to its key. */
  isInlineCheckbox(key: FieldKey): boolean {
    return this.sourceFields().some((field) => INLINE_CHECKBOXES[field.key] === key);
  }

  /**
   * Columns for a row of short fields, chosen so the last row is not left half empty:
   * 2 and 4 fields in two columns, 3, 5 and 6 in three. A narrow form (inside width under 480px) always uses two.
   */
  gridFor(count: number): string {
    return count === 3 || count >= 5
      ? 'grid grid-cols-3 @max-[30rem]:grid-cols-2 gap-2.5'
      : 'grid grid-cols-2 gap-2.5';
  }

  /** Keys get the full row; short indexes share it. */
  isWide(key: FieldKey): boolean {
    return !!(FIELDS[key].secret || FIELDS[key].wide);
  }

  /** A select with a single choice has nothing to pick, so it is shown read-only. */
  isLocked(key: FieldKey, locked: boolean): boolean {
    return locked || (FIELDS[key].input === 'select' && this.optionsOf(key).length <= 1);
  }

  cardStatus(card: DumpsCard): 'warning' | 'error' | null {
    return this.groupBoxService.statusOf(card);
  }

  // URL: /:ecc/:symbol?hd=BIP44&from=mnemonic&...

  /** Fills the form from the current URL. Also called by the dashboard once the disclaimer is accepted. */
  initFromURL(eccParam?: string, symbolParam?: string): void {
    this.activatedRoute.paramMap.pipe(take(1)).subscribe((params: ParamMap) => {
      const rawEcc = eccParam ?? params.get('ecc') ?? 'SLIP10-Secp256k1';
      const rawSymbol = symbolParam ?? params.get('symbol') ?? '';

      const ecc = selectOptions('ecc', this.form.getRawValue())
        .map((item: ComboboxInterface) => item.value as string)
        .find((name: string) => name.toLowerCase() === rawEcc.toLowerCase() && isKnownEcc(name));
      if (!ecc) this.warn('scope', `Unknown '${rawEcc}' ECC, defaulting to 'SLIP10-Secp256k1'`);
      this.set('ecc', ecc ?? 'SLIP10-Secp256k1');

      let symbol = rawSymbol.toUpperCase();
      try {
        getCryptocurrency(symbol);
        if (!isSymbolOnEcc(symbol, this.value('ecc'))) {
          symbol = defaultSymbolFor(this.value('ecc'));
          this.warn('scope', `Unsupported '${rawSymbol}' symbol by ${this.value('ecc')} ECC, defaulting to '${symbol}'`);
        }
      } catch {
        symbol = defaultSymbolFor(this.value('ecc'));
        if (rawSymbol) this.warn('scope', `Unknown '${rawSymbol}' symbol, defaulting to '${symbol}'`);
      }
      this.selectSymbol(symbol);
      this.updateRoute();

      this.activatedRoute.queryParams.pipe(take(1)).subscribe((queries: Params) => this.applyQueryParams(queries));
    });
  }

  /**
   * Applies URL parameters in dependency order: scope first, then the fields of
   * the chosen source, derivation and output. Unknown choices fall back to the
   * default with a warning.
   */
  private applyQueryParams(queries: Params): void {
    const params: Record<string, string> = {};
    for (const [name, value] of Object.entries(queries)) {
      const key = fieldFromParam(name);
      params[key ?? name.toLowerCase()] = String(value);
    }

    const apply = (key: FieldKey, card: DumpsCard): void => {
      const raw = params[key];
      if (raw === undefined || raw === '') return;
      const field = FIELDS[key];
      if (field.input === 'checkbox') {
        const value = raw.toLowerCase();
        if (['true', 'false'].includes(value)) this.set(key, value === 'true');
        else this.warn(card, `Invalid '${raw}' ${field.label}, defaulting to '${this.value(key)}'`);
      } else if (field.input === 'select' && !(key === 'change' && this.value('derivation') === 'Electrum')) {
        const wanted = raw.toLowerCase().replace(/_/g, '-');
        const match = (this.options()[key] ?? []).find((item: ComboboxInterface) =>
          String(item.value).toLowerCase() === wanted
        );
        if (match) {
          this.setAndCascade(key, match.value);
        } else {
          this.warn(card, `Unsupported '${raw}' ${field.label}, defaulting to '${this.value(key)}'`);
        }
      } else {
        this.set(key, raw);
      }
      this.sync();
    };

    apply('network', 'scope');
    apply('hd', 'scope');
    apply('from', 'scope');
    for (const { key } of this.sourceFields()) apply(key, 'source');
    for (const { key } of this.sourceFields()) apply(key, 'source'); // fields revealed by the first pass, e.g. Cardano address type
    apply('derivation', 'derivation');
    for (const { key } of this.derivationFields()) apply(key, 'derivation');
    apply('format', 'output');
    apply(this.value('format') === 'csv' ? 'include' : 'exclude', 'output');
    if (!this.derivable() && this.value('format') !== 'json') this.set('format', 'json');
    this.sync();

    if (params['generate']?.toLowerCase() === 'true') setTimeout(() => this.generate('generate'), 10);
    if (params['save']?.toLowerCase() === 'true') setTimeout(() => this.generate('save'), 10);
  }

  /** Sets a select and runs the same cascade a user pick would. */
  private setAndCascade(key: FieldKey, value: string): void {
    switch (key) {
      case 'hd': return this.selectHD(value);
      case 'from': return this.selectFrom(value);
      case 'client': this.set('client', value); return this.keepValid('language', 'english');
      case 'derivation': this.set('derivation', value); return this.updateChangeValidators();
      case 'customClient': this.set('customClient', value); return value ? this.set('path', value) : undefined;
      default: this.set(key, value);
    }
  }

  private warn(card: DumpsCard, message: string): void {
    this.terminalService.update(message, 'warning');
    this.groupBoxService.update(card, 'warning');
  }

  // Generate, Save, Share

  /** Validates a card's fields, reporting the first problem in the output pane. */
  private isCardValid(card: DumpsCard, keys: FieldKey[]): boolean {
    for (const key of keys) {
      const control = this.form.get(key)!;
      // The form's own rules first (required, ...), then the checks against the coin and curve
      const message = control.invalid && control.errors ? describeError(key, control.errors) : fieldIssue(key, this.state());
      if (message) {
        this.submitIssue.set({ key, value: control.value });
        this.terminalService.update(message, 'error');
        this.groupBoxService.update(card, 'error');
        this.analytics.event('generate_error', { card });
        return false;
      }
    }
    return true;
  }

  private cardKeys(): Record<'source' | 'derivation' | 'output', FieldKey[]> {
    return {
      source: this.sourceFields().map((field) => field.key),
      derivation: this.derivable() ? this.derivationFields().map((field: DerivationField) => field.key) : [],
      output: ['format', this.value('format') === 'csv' ? 'include' : 'exclude']
    };
  }

  async generate(mode: 'generate' | 'save'): Promise<void> {
    this.sync();
    const keys = this.cardKeys();
    if (!this.isCardValid('source', keys.source) || !this.isCardValid('derivation', keys.derivation) || !this.isCardValid('output', keys.output)) {
      return;
    }
    let data: DumpsInterface = this.form.getRawValue();

    let hdwallet;
    this.isLoading.set(true);
    try {
      // BIP38 decryption takes a moment, so the buttons are disabled from here
      data = await decryptWIF(data);
      hdwallet = createHDWallet(data);
    } catch (error) {
      this.isLoading.set(false);
      return this.fail('source', error);
    }
    try {
      applyDerivation(hdwallet, data);
    } catch (error) {
      this.isLoading.set(false);
      return this.fail('derivation', error);
    }

    const combineSinglePath = this.settingsService.combineSinglePath();
    // Counted before the run, which walks the derivation in place
    const isRange = !!hdwallet.derivation && countPaths(hdwallet.derivation.getDerivations() as PathLevel[]) > 1;
    this.terminalService.startRun(`${data.hd} · ${getCryptocurrency(data.symbol).NAME}`, expectedDumps(hdwallet, data, combineSinglePath));
    try {
      const dumps = await streamDumps(hdwallet, data, {
        onDump: (dump: DictionaryInterface) => this.terminalService.result(dump, data.format),
        isStopped: () => this.terminalService.stopDerivation(),
        combineSinglePath
      });
      if (mode === 'save' && hdwallet.derivation) {
        const name = `hdwallet-${getDateTimeStamp()}`;
        data.format === 'csv' ? saveAsCSV(dumps, name) : saveAsJSON(dumps, name);
      }
      // Names of the choices only; nothing typed or generated is reported. A stopped run sent its own event
      const cryptocurrency = getCryptocurrency(data.symbol).NAME;
      if (!this.terminalService.stopDerivation()) {
        this.analytics.event('generate', {
          cryptocurrency,
          ecc: data.ecc,
          hd: data.hd,
          source: data.from,
          derivation: hdwallet.derivation ? data.derivation : 'none',
          format: data.format,
          results: resultsBucket(dumps.length),
          range: isRange ? 'yes' : 'no'
        });
      }
      if (mode === 'save' && hdwallet.derivation) this.analytics.event('save_file', { format: data.format, cryptocurrency });
      this.groupBoxService.clear();
    } catch (error) {
      this.fail('output', error);
    } finally {
      this.isLoading.set(false);
      this.terminalService.endRun();
    }
  }

  private fail(card: DumpsCard, error: unknown): void {
    this.terminalService.update((error as Error).message, 'error');
    this.groupBoxService.update(card, 'error');
    this.analytics.event('generate_error', { card });
  }

  /** Opens the Share dialog with exactly the fields that matter for the current source. */
  share(): void {
    const data: DumpsInterface = this.form.getRawValue();
    const keys = this.cardKeys();
    const pick = (list: FieldKey[]): DictionaryInterface =>
      Object.fromEntries(list.map((key: FieldKey) => [key, (data as unknown as DictionaryInterface)[key]]));
    this.onShareModalOpen.emit({
      ecc: data.ecc,
      symbol: data.symbol,
      network: data.network,
      hd: data.hd,
      from: data.from,
      derivation: data.derivation,
      ...pick(keys.source),
      ...pick(keys.derivation),
      ...pick(keys.output),
      generate: true,
      save: true,
      clear: true
    });
  }
}
