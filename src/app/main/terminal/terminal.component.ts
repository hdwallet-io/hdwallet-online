import { AfterViewInit, Component, computed, effect, ElementRef, inject, signal, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';

import {
  copyToClipboard, escapeHTML, syntaxCSVHighlight, stringifyJSON, syntaxJSONHighlight, toBoolean, toLowerCase
} from '../../../utils';
import { StorageService } from '../../services/storage/storage.service';
import { TerminalMessage, TerminalService } from '../../services/terminal/terminal.service';
import { GroupBoxService } from '../../services/group-box/group-box.service';
import { SettingsService } from '../../services/settings/settings.service';
import { AnalyticsService } from '../../services/analytics/analytics.service';

/** One block of the output pane. `html` is escaped and colored; `text` is what Copy puts on the clipboard. */
interface OutputEntry {
  id: number;
  kind: 'json' | 'csv' | 'warning' | 'error';
  html: string;
  text: string;
  /** The result as labelled rows, for the card view. */
  rows?: CardRow[];
}

interface CardRow {
  label: string;
  value: string;
  tone: 'address' | 'secret' | 'plain';
}

/** Words written in capitals in row labels. */
const ACRONYMS: Record<string, string> = { wif: 'WIF', xprivate: 'XPrivate', xpublic: 'XPublic', id: 'ID', bip38: 'BIP38' };
/** Fields that can spend funds, shown in the warning color. */
const SECRET_KEYS: string[] = ['wif', 'private-key', 'xprivate-key', 'spend-private-key', 'view-private-key', 'seed', 'mnemonic', 'entropy', 'passphrase'];

/** "public-key" → "Public key", "xprivate-key" → "XPrivate key". */
function labelOf(key: string): string {
  return key.split('-').map((word: string, index: number) =>
    ACRONYMS[word] ?? (index === 0 ? word.charAt(0).toUpperCase() + word.slice(1) : word)
  ).join(' ');
}

/** One row per field; nested fields are flattened: at.path → "Path", addresses.p2pkh → "P2PKH address". */
function toRows(result: Record<string, any>, parent: string | null = null): CardRow[] {
  const rows: CardRow[] = [];
  for (const [key, value] of Object.entries(result ?? {})) {
    if (value === null || value === undefined || value === '') continue;
    if (typeof value === 'object' && !Array.isArray(value)) {
      rows.push(...toRows(value, key));
      continue;
    }
    // CSV columns come as "at:path" or "addresses:p2pkh"
    const [group, name] = key.includes(':') ? key.split(':') : [parent, key];
    // Levels of the path ("at") are indexes, not the address itself
    const label = group === 'addresses' ? `${name.toUpperCase()} address`
      : group === 'at' && name === 'address' ? 'Address index' : labelOf(name);
    const tone = group === 'at' ? 'plain'
      : group === 'addresses' || /address/.test(name) ? 'address' : SECRET_KEYS.includes(name) ? 'secret' : 'plain';
    rows.push({ label, value: Array.isArray(value) ? value.join(', ') : String(value), tone });
  }
  return rows;
}

/** Oldest entries are dropped beyond this, so a long run cannot freeze the page. */
const MAX_ENTRIES = 500;

/**
 * The output pane: generated dumps, warnings and errors, newest at the bottom.
 * Messages arrive from TerminalService; the header shows the current run.
 */
@Component({
  selector: 'app-terminal',
  templateUrl: './terminal.html',
  styleUrl: './terminal.css'
})
export class TerminalComponent implements AfterViewInit {

  @ViewChild('scroller') scroller?: ElementRef<HTMLElement>;

  private readonly analytics = inject(AnalyticsService);

  stop(): void {
    this.terminalService.stopDerivation.set(true);
    this.analytics.event('stop', {});
  }

  /** Results as cards of labelled rows, chosen in Settings. */
  readonly isCards = computed<boolean>(() => this.settingsService.outputView() === 'cards');
  /** The "$" prompt belongs to the Mainnet terminal look only. */
  readonly isMainnet = computed<boolean>(() => this.settingsService.activeTheme() === 'mainnet');

  readonly entries = signal<OutputEntry[]>([]);
  /** Stays true while the reader is at the bottom; scrolling up pauses auto-scroll. */
  readonly following = signal<boolean>(true);
  readonly copiedId = signal<number | 'all' | null>(null);
  readonly placeholder: string;
  private nextId = 0;
  /** The raw messages on screen, kept to save them when Remember is switched on. */
  private messages: TerminalMessage[] = [];

  readonly results = computed<OutputEntry[]>(() =>
    this.entries().filter((entry: OutputEntry) => entry.kind === 'json' || entry.kind === 'csv')
  );

  /** Fraction done, for the progress bar while a run with a known total is going. */
  readonly progress = computed<number | null>(() => {
    const run = this.terminalService.run();
    if (!run?.total || this.terminalService.stopDerivation()) return null;
    return Math.min(1, run.done / run.total);
  });

  constructor(
    public storageService: StorageService,
    public terminalService: TerminalService,
    public groupBoxService: GroupBoxService,
    private settingsService: SettingsService,
    private activatedRoute: ActivatedRoute
  ) {
    const info = this.storageService.getJSONStorage('info');
    this.placeholder = info ? syntaxJSONHighlight(info) : '';
    this.restore();
    // "Remember output" in Settings: save what is on screen, or wipe what was saved
    effect(() => this.settingsService.rememberOutput() ? this.save() : this.storageService.clearStorage('terminal'));
    this.terminalService.messages.pipe(takeUntilDestroyed()).subscribe((message) => this.receive(message));
    // Shown by the pane itself, as it may open after the dashboard; "I understand" clears it
    if (!toBoolean(this.storageService.getStorage('disclaimer'))) {
      this.receive({ warning: 'Read and understand the disclaimer before proceeding' });
    }
  }

  ngAfterViewInit(): void {
    this.scrollToBottom();
    this.activatedRoute.queryParams.subscribe((queries) => {
      if (toLowerCase(queries['clear'] ?? '') === 'true') {
        setTimeout(() => this.clear(), 1);
      }
    });
  }

  private receive(message: TerminalMessage | 'clear' | null): void {
    if (message === 'clear') {
      this.clear();
    } else if (message) {
      this.add(message);
      this.messages = [...this.messages, message].slice(-MAX_ENTRIES);
      this.save();
    }
  }

  private add(message: TerminalMessage): void {
    this.entries.update((entries: OutputEntry[]) => [...entries, this.toEntry(message)].slice(-MAX_ENTRIES));
    if (this.following()) {
      setTimeout(() => this.scrollToBottom());
    }
  }

  private toEntry(message: TerminalMessage): OutputEntry {
    const id = this.nextId++;
    if ('json' in message) {
      return { id, kind: 'json', html: syntaxJSONHighlight(message.json), text: stringifyJSON(message.json), rows: toRows(message.json) };
    }
    if ('csv' in message) {
      const cells = Object.values(message.csv).map((cell) => typeof cell === 'object' ? JSON.stringify(cell) : String(cell));
      return { id, kind: 'csv', html: syntaxCSVHighlight(message.csv), text: cells.join(','), rows: toRows(message.csv) };
    }
    const kind = 'warning' in message ? 'warning' : 'error';
    const text = 'warning' in message ? message.warning : message.error;
    return { id, kind, html: `<span class="tok-${kind}">${kind.toUpperCase()}</span>: ${escapeHTML(text)}`, text };
  }

  // With "Remember output" on, the pane is kept across reloads as the list of raw messages (never as HTML).

  private save(): void {
    if (this.settingsService.rememberOutput()) {
      this.storageService.setJSONStorage('terminal', this.messages);
    }
  }

  private stored(): TerminalMessage[] {
    try {
      const messages = this.storageService.getJSONStorage('terminal');
      return Array.isArray(messages) ? messages : [];
    } catch {
      return []; // written by an older version as HTML
    }
  }

  private restore(): void {
    if (!this.settingsService.rememberOutput()) {
      // Remove output saved by older versions, which always wrote it to disk
      this.storageService.clearStorage('terminal');
      return;
    }
    this.messages = this.stored();
    this.entries.set(this.messages.map((message: TerminalMessage) => this.toEntry(message)));
  }

  // Scrolling

  onScroll(): void {
    const element = this.scroller?.nativeElement;
    if (element) {
      this.following.set(element.scrollTop + element.clientHeight >= element.scrollHeight - 40);
    }
  }

  scrollToBottom(): void {
    const element = this.scroller?.nativeElement;
    if (element) {
      element.scrollTop = element.scrollHeight;
      this.following.set(true);
    }
  }

  // Actions

  async copy(entry: OutputEntry): Promise<void> {
    await this.copyText(entry.text, entry.id);
  }

  async copyAll(): Promise<void> {
    await this.copyText(this.results().map((entry: OutputEntry) => entry.text).join('\n'), 'all');
  }

  private async copyText(text: string, id: number | 'all'): Promise<void> {
    if (await copyToClipboard(text)) {
      this.copiedId.set(id);
      setTimeout(() => this.copiedId() === id && this.copiedId.set(null), 1200);
    }
  }

  clear(): void {
    this.groupBoxService.clear();
    this.terminalService.clear();
    this.storageService.clearStorage('terminal');
    this.messages = [];
    this.entries.set([]);
    this.following.set(true);
  }

  protected readonly toBoolean = toBoolean;
}
