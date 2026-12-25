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
/** While the user reads further up, older results are kept (up to this many) so what they read stays on screen. */
const MAX_ENTRIES_READING = 10000;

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
  /** Long lines stay on one line and the pane scrolls sideways (Settings, Horizontal scroll). */
  readonly noWrap = computed<boolean>(() => this.settingsService.horizontalScroll());
  readonly isMainnet = computed<boolean>(() => this.settingsService.activeTheme() === 'mainnet');

  readonly entries = signal<OutputEntry[]>([]);
  /** Stays true while the reader is at the bottom; scrolling up pauses auto-scroll. */
  readonly following = signal<boolean>(true);
  /** One scroll to the bottom per frame while results stream in, however many arrive. */
  private scrollPending = false;
  /** The last scroll position seen, to tell a scroll up by the user from new output below. */
  private lastScrollTop = 0;
  /** While not following: the result at the top of the view and its offset, kept in place as old results drop off. */
  private anchor: { id: string; offset: number } | null = null;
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
    // Until something is generated, the pane shows the library version
    const info = this.storageService.getJSONStorage('info');
    this.placeholder = syntaxJSONHighlight({
      ...(info?.version ? { version: info.version } : {}),
      message: 'Welcome to HDWallet Online',
      offline: 'Once loaded, it works without internet: everything is generated in your browser',
      source: 'Built and deployed by GitHub Actions on every push: github.com/hdwallet-io/hdwallet-online',
      warning: 'Avoid pasting keys or mnemonics that hold real assets; when done, clear the browser'
    });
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
    if (!this.following() && !this.anchor) this.holdView();
    const limit = this.following() ? MAX_ENTRIES : MAX_ENTRIES_READING;
    this.entries.update((entries: OutputEntry[]) => [...entries, this.toEntry(message)].slice(-limit));
    if (this.following()) this.scheduleScroll();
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

  // While results stream in, the pane follows the bottom only as long as the user is there: scrolling up stops
  // following (generation goes on), and scrolling back to the bottom or pressing Latest follows again.

  onScroll(): void {
    const element = this.scroller?.nativeElement;
    if (!element) return;
    if (element.scrollTop + element.clientHeight >= element.scrollHeight - 40) {
      this.following.set(true);
    } else if (element.scrollTop < this.lastScrollTop - 1) {
      this.following.set(false); // dragged or swiped up
    }
    this.lastScrollTop = element.scrollTop;
  }

  /** Stops following at once on a wheel or key scroll up, before a pending scroll could pull the pane back down. */
  onScrollIntent(event: WheelEvent | KeyboardEvent): void {
    const up = event instanceof WheelEvent ? event.deltaY < 0 : ['ArrowUp', 'PageUp', 'Home'].includes(event.key);
    if (up) this.following.set(false);
  }

  /**
   * Notes the first result in view, then puts it back at the same place once the new output has rendered:
   * past MAX_ENTRIES_READING results, each new one removes one above what the user is reading.
   */
  private holdView(): void {
    const element = this.scroller?.nativeElement;
    if (!element) return;
    const top = element.getBoundingClientRect().top;
    const first = [...element.querySelectorAll<HTMLElement>('.entry[data-id]')].find((entry) => entry.getBoundingClientRect().bottom > top);
    if (!first) return;
    this.anchor = { id: first.dataset['id']!, offset: first.getBoundingClientRect().top - top };
    requestAnimationFrame(() => {
      const anchor = this.anchor;
      this.anchor = null;
      const entry = anchor && element.querySelector<HTMLElement>(`.entry[data-id="${anchor.id}"]`);
      if (!entry || this.following()) return;
      element.scrollTop += entry.getBoundingClientRect().top - element.getBoundingClientRect().top - anchor!.offset;
      this.lastScrollTop = element.scrollTop;
    });
  }

  private scheduleScroll(): void {
    if (this.scrollPending) return;
    this.scrollPending = true;
    requestAnimationFrame(() => {
      this.scrollPending = false;
      if (this.following()) this.scrollToBottom();
    });
  }

  scrollToBottom(): void {
    // Back to following: drop the extra results kept while reading further up
    this.entries.update((entries: OutputEntry[]) => entries.length > MAX_ENTRIES ? entries.slice(-MAX_ENTRIES) : entries);
    const element = this.scroller?.nativeElement;
    if (element) {
      element.scrollTop = element.scrollHeight;
      this.lastScrollTop = element.scrollTop;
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
