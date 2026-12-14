import { Injectable } from '@angular/core';

/** Google Analytics, loaded in index.html (absent when blocked). */
declare const gtag: ((...args: unknown[]) => void) | undefined;

type YesNo = 'yes' | 'no';

/**
 * Every event the app reports, with the only fields each may carry. They are names of choices
 * (a cryptocurrency, a theme, a format), never anything typed or generated: no mnemonic, key,
 * seed, passphrase, address, path or index ever goes to Analytics.
 */
export interface AnalyticsEvents {
  /** A successful Generate or Save. */
  generate: {
    cryptocurrency: string;
    ecc: string;
    hd: string;
    source: string;
    derivation: string;
    format: string;
    /** "1", "2-10", "11-100" or "100+". */
    results: string;
    range: YesNo;
  };
  /** Generate failed, on this card. The message is not sent, as it can quote the input. */
  generate_error: { card: string };
  save_file: { format: string; cryptocurrency: string };
  share_link: { cryptocurrency: string; includes_secrets: YesNo };
  stop: Record<string, never>;
  /** A generator panel filled a field. */
  generator_used: { kind: string; client: string; language?: string; words?: string; strength?: string; mode?: string };
  theme_change: { theme: string };
  setting_change: { setting: string; value: string };
  reset_device: Record<string, never>;
  disclaimer_accepted: Record<string, never>;
  /** A link out of the app, by name: meherett.com, PyPI, npm, GitHub, Docs, Donation, Help, ... */
  outbound_click: { link: string };
}

/** Groups a result count so Analytics shows a handful of buckets instead of every number. */
export function resultsBucket(count: number): string {
  if (count <= 1) return '1';
  if (count <= 10) return '2-10';
  if (count <= 100) return '11-100';
  return '100+';
}

@Injectable({
  providedIn: 'root'
})
export class AnalyticsService {

  /** Reports an event; does nothing when Analytics is blocked. */
  event<K extends keyof AnalyticsEvents>(name: K, params: AnalyticsEvents[K]): void {
    try {
      if (typeof gtag === 'function') gtag('event', name, params);
    } catch { /* Analytics must never break the app */ }
  }
}
