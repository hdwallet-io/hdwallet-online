/**
 * The BIP38 panel under the WIF field, opened by its Generate button when BIP38 is ticked.
 *
 * Four modes of @hdwallet/bip38, for the cryptocurrency and network of the form:
 *   - encrypt:      a plain WIF and a passphrase give an encrypted `6P...` key (no EC multiply)
 *   - intermediate: the owner's passphrase (and lot & sequence) gives an intermediate code
 *   - new:          anyone with the intermediate code creates a new encrypted key and its confirmation code
 *   - confirm:      the owner checks a confirmation code with the passphrase, which gives the address
 *
 * Encrypted keys fill the WIF field, so the form decrypts them with Generate; codes and
 * addresses are printed to the output pane. Passphrases are never printed.
 */

import { Component, EventEmitter, inject, input, Output, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

import { ComboboxInterface } from '../../../../../../interfaces';
import { CustomComboboxComponent } from '../../../../../common/custom-combobox/custom-combobox.component';
import { AnalyticsService } from '../../../../../services/analytics/analytics.service';
import { isIncorrectPassphrase, runBIP38 } from '../../../../../services/bip38/bip38.client';
import { GroupBoxService } from '../../../../../services/group-box/group-box.service';
import { TerminalService } from '../../../../../services/terminal/terminal.service';
import { DumpsState } from '../dumps.options';

export type BIP38Mode = 'encrypt' | 'intermediate' | 'new' | 'confirm';

/** What the panel puts in the form: an encrypted key, and with Encrypt its passphrase too. */
export interface BIP38Fill {
  wif: string;
  passphrase?: string;
}

/** Shared with the generator panels, so Reset clears both. */
const CHOICES_KEY: string = 'generator-choices';

interface Choices {
  bip38Mode?: BIP38Mode;
  bip38PublicKeyType?: 'compressed' | 'uncompressed';
}

function readChoices(): Choices {
  try {
    return JSON.parse(localStorage.getItem(CHOICES_KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

@Component({
  selector: 'app-bip38',
  imports: [ReactiveFormsModule, CustomComboboxComponent],
  templateUrl: './bip38.html',
  styleUrls: ['../generator/generator.css', './bip38.css']
})
export class BIP38Component {

  readonly state = input.required<DumpsState>();
  @Output() readonly filled = new EventEmitter<BIP38Fill>();
  @Output() readonly closed = new EventEmitter<void>();

  readonly modes: ComboboxInterface[] = [
    { name: 'Encrypt', value: 'encrypt' },
    { name: 'Intermediate Code', value: 'intermediate' },
    { name: 'New Encrypted Key', value: 'new' },
    { name: 'Confirm Code', value: 'confirm' }
  ];
  readonly publicKeyTypes: ComboboxInterface[] = [
    { name: 'Compressed', value: 'compressed' },
    { name: 'Uncompressed', value: 'uncompressed' }
  ];

  private readonly choices: Choices = readChoices();

  readonly mode = new FormControl<BIP38Mode>(this.choices.bip38Mode ?? 'encrypt', { nonNullable: true });
  readonly wif = new FormControl<string>('', { nonNullable: true });
  readonly passphrase = new FormControl<string>('', { nonNullable: true });
  /** The lowest valid lot and sequence; clearing both makes an intermediate code without them. */
  readonly lot = new FormControl<string>('100000', { nonNullable: true });
  readonly sequence = new FormControl<string>('0', { nonNullable: true });
  readonly intermediateCode = new FormControl<string>('', { nonNullable: true });
  readonly publicKeyType = new FormControl<'compressed' | 'uncompressed'>(this.choices.bip38PublicKeyType ?? 'compressed', { nonNullable: true });
  readonly confirmationCode = new FormControl<string>('', { nonNullable: true });

  /** Set while scrypt runs; from 0 to 1, or null when idle. */
  readonly progress = signal<number | null>(null);

  private readonly terminalService = inject(TerminalService);
  private readonly groupBoxService = inject(GroupBoxService);
  private readonly analytics = inject(AnalyticsService);

  /** Outlines this panel in red, instead of its card, when it fails; cleared on the next try. */
  readonly hasError = signal<boolean>(false);

  percent(): number {
    return Math.round((this.progress() ?? 0) * 100);
  }

  async generate(): Promise<void> {
    if (this.progress() !== null) return;
    const mode = this.mode.value;
    this.saveChoices();
    this.hasError.set(false);
    this.progress.set(0);
    try {
      const { symbol, network } = this.state();
      const onProgress = (progress: number): void => this.progress.set(progress);
      switch (mode) {
        case 'encrypt': {
          const wif = this.required(this.wif, 'WIF');
          const passphrase = this.required(this.passphrase, 'Passphrase', false);
          const encrypted = await runBIP38('encrypt', symbol, network, { wif, passphrase }, onProgress);
          this.done(mode);
          this.filled.emit({ wif: encrypted, passphrase });
          break;
        }
        case 'intermediate': {
          const passphrase = this.required(this.passphrase, 'Passphrase', false);
          const lotSequence = Boolean(this.lot.value.trim() || this.sequence.value.trim());
          const lot = lotSequence ? this.number(this.lot, 'Lot') : undefined;
          const sequence = lotSequence ? this.number(this.sequence, 'Sequence') : undefined;
          const code = await runBIP38('intermediateCode', symbol, network, { passphrase, lot, sequence }, onProgress);
          this.done(mode);
          this.terminalService.update({ 'intermediate-code': code, lot: lot ?? null, sequence: sequence ?? null }, 'json');
          // The next step is creating keys from this code
          this.intermediateCode.setValue(code);
          this.mode.setValue('new');
          break;
        }
        case 'new': {
          const code = this.required(this.intermediateCode, 'Intermediate code');
          const created = await runBIP38('createNewEncryptedWIF', symbol, network, {
            intermediateCode: code, wifType: this.publicKeyType.value === 'compressed' ? 'wif-compressed' : 'wif'
          });
          this.done(mode);
          this.terminalService.update({
            'encrypted-wif': created.encryptedWIF,
            'confirmation-code': created.confirmationCode,
            'public-key': created.publicKey,
            'public-key-type': created.publicKeyType,
            'seed': created.seed,
            'address': created.address
          }, 'json');
          this.filled.emit({ wif: created.encryptedWIF });
          break;
        }
        case 'confirm': {
          const code = this.required(this.confirmationCode, 'Confirmation code');
          const passphrase = this.required(this.passphrase, 'Passphrase', false);
          const confirmed = await runBIP38('confirmCode', symbol, network, { passphrase, confirmationCode: code }, onProgress);
          this.done(mode);
          this.terminalService.update({
            'address': confirmed.address,
            'public-key': confirmed.publicKey,
            'public-key-type': confirmed.publicKeyType,
            'lot': confirmed.lot,
            'sequence': confirmed.sequence
          }, 'json');
          break;
        }
      }
    } catch (error) {
      const message = isIncorrectPassphrase(error) ? 'Incorrect BIP38 passphrase' : (error as Error)?.message || 'BIP38 failed';
      this.hasError.set(true);
      this.terminalService.update(message, 'error');
    } finally {
      this.progress.set(null);
    }
  }

  private done(mode: BIP38Mode): void {
    this.groupBoxService.update(null, null);
    // The mode only, never a key, code or passphrase
    this.analytics.event('generator_used', { kind: 'bip38', client: 'BIP38', mode });
  }

  /** The trimmed value of a field, or an error naming it; passphrases are taken as typed. */
  private required(control: FormControl<string>, name: string, trim: boolean = true): string {
    const value = trim ? control.value.trim() : control.value;
    if (!value) throw new Error(`${name} is required`);
    return value;
  }

  private number(control: FormControl<string>, name: string): number {
    const value = control.value.trim();
    if (!/^\d+$/.test(value)) throw new Error(`${name} must be a number`);
    return Number(value);
  }

  private saveChoices(): void {
    const choices: Choices = {
      ...readChoices(),
      bip38Mode: this.mode.value,
      bip38PublicKeyType: this.publicKeyType.value
    };
    try {
      localStorage.setItem(CHOICES_KEY, JSON.stringify(choices));
    } catch { /* storage may be blocked; the choices then last for this panel only */ }
  }
}
