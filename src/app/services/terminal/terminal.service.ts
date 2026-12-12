import { Injectable, signal, WritableSignal } from '@angular/core';
import { Subject } from 'rxjs';

/** A line for the output pane: a dump (JSON or CSV row), a warning or an error. */
export type TerminalMessage =
  | { json: any }
  | { csv: any }
  | { warning: string }
  | { error: string };

/** The generation shown in the output pane header, e.g. "Generating 4 of 11 · BIP44 · Bitcoin". */
export interface TerminalRun {
  label: string;
  done: number;
  /** Expected number of results, when known up front. */
  total: number | null;
}

@Injectable({
  providedIn: 'root'
})
export class TerminalService {

  /**
   * Every message for the output pane, in order. A stream rather than a signal,
   * so several messages sent in a row (e.g. URL warnings) all reach the pane.
   * `'clear'` empties the pane and `null` only re-renders it.
   */
  readonly messages = new Subject<TerminalMessage | 'clear' | null>();
  readonly run = signal<TerminalRun | null>(null);
  showTerminal: WritableSignal<boolean> = signal(false);
  /** True while nothing is being generated; set to true to stop a running generation. */
  stopDerivation: WritableSignal<boolean> = signal(true);

  update(
    data: any, format: 'json' | 'csv' | 'warning' | 'error' | null = 'json', showTerminal: boolean = window.innerWidth < 640
  ): void {
    if (data !== null && data !== 'clear' && (format === 'json' || format === 'csv') && this.stopDerivation()) {
      // A result outside a run (e.g. from the Tools tab) replaces the last run's summary
      this.run.set(null);
    }
    if (data === null || data === 'clear') {
      this.messages.next(data);
    } else if (format === 'json') {
      this.messages.next({ json: data });
    } else if (format === 'csv') {
      this.messages.next({ csv: data });
    } else if (format === 'warning') {
      this.messages.next({ warning: data });
    } else if (format === 'error') {
      this.messages.next({ error: data });
    }
    this.showTerminal.set(showTerminal);
  }

  /** Starts a run; results sent with `result()` are counted in the pane header. */
  startRun(label: string, total: number | null): void {
    this.run.set({ label, done: 0, total });
    this.stopDerivation.set(false);
  }

  /** Sends one generated result and counts it. */
  result(data: any, format: 'json' | 'csv'): void {
    this.run.update((run: TerminalRun | null) => run && { ...run, done: run.done + 1 });
    this.update(data, format);
  }

  endRun(): void {
    this.stopDerivation.set(true);
  }

  clear(showTerminal: boolean = window.innerWidth < 640): void {
    this.run.set(null);
    this.showTerminal.set(showTerminal);
  }
}
