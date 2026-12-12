import { Injectable, signal, WritableSignal } from '@angular/core';
import { Subject } from 'rxjs';

/** A line for the output pane: a dump (JSON or CSV row), a warning or an error. */
export type TerminalMessage =
  | { json: any }
  | { csv: any }
  | { warning: string }
  | { error: string };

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
  showTerminal: WritableSignal<boolean> = signal(false);
  stopDerivation: WritableSignal<boolean> = signal(true);

  update(
    data: any, format: 'json' | 'csv' | 'warning' | 'error' | null = 'json', showTerminal: boolean = window.innerWidth < 640
  ): void {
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

  clear(showTerminal: boolean = window.innerWidth < 640): void {
    this.showTerminal.set(showTerminal);
  }
}
