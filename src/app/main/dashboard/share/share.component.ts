import { Component, computed, inject, signal } from '@angular/core';

import { getCryptocurrency } from '@hdwallet/core/cryptocurrencies';

import { DictionaryInterface } from '../../../../interfaces';
import { copyToClipboard } from '../../../../utils';
import { AnalyticsService } from '../../../services/analytics/analytics.service';
import { FieldKey, FIELDS } from '../tabs/dumps/dumps.fields';

const endpoint: string = 'https://hdwallet.online';

/** Parts of the link that are always there: without them the link would not open the same form. */
const REQUIRED: string[] = ['ecc', 'symbol', 'network', 'hd', 'from', 'format'];
/** Actions run when the link is opened; off unless the user ticks them. */
const ACTIONS: string[] = ['generate', 'save', 'clear'];

interface ShareItem {
  key: string;
  label: string;
  value: any;
  required: boolean;
  /** Controls funds if leaked; left out unless the user ticks it. */
  sensitive: boolean;
}

/**
 * Share dialog: builds a hdwallet.online link that reopens the Dumps form as it is now.
 * Every value can be left out; secrets are left out by default and trigger a warning when included.
 */
@Component({
  selector: 'app-share',
  templateUrl: './share.html',
  styleUrl: './share.css'
})
export class ShareComponent {

  private readonly analytics = inject(AnalyticsService);
  readonly items = signal<ShareItem[]>([]);
  readonly included = signal<Set<string>>(new Set());
  readonly copyMessage = signal<'Copy' | 'Copied' | 'Failed'>('Copy');

  /** Secrets the link currently carries, named for the warning. */
  readonly includedSecrets = computed<string[]>(() =>
    this.items().filter((item: ShareItem) => item.sensitive && this.included().has(item.key)).map((item: ShareItem) => item.label)
  );

  readonly url = computed<string>(() => {
    const values = Object.fromEntries(this.items().map((item: ShareItem) => [item.key, item.value]));
    const url = new URL(`${endpoint}/${String(values['ecc']).toLowerCase()}/${String(values['symbol']).toUpperCase()}`);
    for (const item of this.items()) {
      if (['ecc', 'symbol'].includes(item.key) || !this.included().has(item.key)) continue;
      const value = item.key === 'format' ? String(item.value).toUpperCase() : String(item.value);
      url.searchParams.set(FIELDS[item.key as FieldKey]?.param ?? item.key, value);
    }
    return url.toString();
  });

  /** Called by the dashboard with the fields that matter for the current form. */
  updateShareData(data: DictionaryInterface): void {
    const items: ShareItem[] = Object.entries(data)
      .filter(([key, value]) => ACTIONS.includes(key) || (value !== null && value !== undefined && value !== ''))
      .map(([key, value]) => ({
        key,
        value,
        label: FIELDS[key as FieldKey]?.label ?? key.charAt(0).toUpperCase() + key.slice(1),
        required: REQUIRED.includes(key),
        sensitive: !!FIELDS[key as FieldKey]?.sensitive
      }));
    this.items.set(items);
    this.included.set(new Set(
      items.filter((item: ShareItem) => !item.sensitive && !ACTIONS.includes(item.key)).map((item: ShareItem) => item.key)
    ));
    this.copyMessage.set('Copy');
  }

  toggle(key: string): void {
    this.included.update((included: Set<string>) => {
      const next = new Set(included);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }

  async copyURL(): Promise<void> {
    const copied = await copyToClipboard(this.url());
    this.copyMessage.set(copied ? 'Copied' : 'Failed');
    if (copied) {
      const symbol = String(this.items().find((item: ShareItem) => item.key === 'symbol')?.value ?? '');
      let cryptocurrency = symbol;
      try { cryptocurrency = getCryptocurrency(symbol).NAME; } catch { /* keep the symbol */ }
      // Whether the link carries secrets, never which ones or their values
      this.analytics.event('share_link', { cryptocurrency, includes_secrets: this.includedSecrets().length ? 'yes' : 'no' });
    }
    setTimeout(() => this.copyMessage.set('Copy'), 1200);
  }
}
