import { Component, HostListener, OnInit } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs/operators';

import { info } from '@hdwallet/core';

import { TerminalService } from './services/terminal/terminal.service';
import { StorageService } from './services/storage/storage.service';
import { SettingsService } from './services/settings/settings.service';
import { AnalyticsService } from './services/analytics/analytics.service';
import { preloadBIP38 } from './services/bip38/bip38.client';

/** Google Analytics, loaded in index.html (absent when blocked). */
declare const gtag: ((...args: unknown[]) => void) | undefined;

/** Names for links out of the app, by host; a link's data-analytics attribute wins over these. */
const OUTBOUND_LINKS: Record<string, string> = {
  'meherett.com': 'meherett.com',
  'hdwallet.io': 'hdwallet.io',
  'pypi.org': 'PyPI',
  'pepy.tech': 'PyPI downloads',
  'www.npmjs.com': 'npm',
  'npm-stat.com': 'npm downloads',
  'github.com': 'GitHub',
  'readthedocs.io': 'Docs'
};

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class AppComponent implements OnInit {

  constructor(
    private terminalService: TerminalService,
    private storageService: StorageService,
    private analytics: AnalyticsService,
    router: Router,
    // Created here so the saved theme is applied on every page, before any tab loads
    settingsService: SettingsService
  ) {
    // Keep Analytics on the path only as the app navigates; query strings can hold secrets
    router.events.pipe(filter((event) => event instanceof NavigationEnd)).subscribe(() => {
      if (typeof gtag === 'function') {
        gtag('set', { page_location: location.origin + location.pathname });
      }
    });
    this.getInfo();
  }

  /** Reports which link out of the app was followed, by name only. */
  @HostListener('document:click', ['$event'])
  onClick(event: MouseEvent): void {
    const anchor = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!anchor || anchor.origin === location.origin) return;
    const host = anchor.hostname;
    const link = anchor.dataset['analytics'] ??
      OUTBOUND_LINKS[host] ??
      Object.entries(OUTBOUND_LINKS).find(([domain]) => host.endsWith('.' + domain))?.[1] ??
      host;
    this.analytics.event('outbound_click', { link });
  }

  ngOnInit(): void {
    // Load BIP38 in the background, so it keeps working offline once the page has loaded
    const idle = (window as any).requestIdleCallback ?? ((run: () => void) => setTimeout(run, 1500));
    idle(() => preloadBIP38());
    if (!this.storageService.getStorage('disclaimer')) {
      this.storageService.setStorage('disclaimer', false);
    }
  }

  getInfo(): void {

    this.storageService.setJSONStorage('info', {
      project: `${info.__name__}.js`,
      version: info.__version__,
      license: `${info.__license__}-License`,
      author: info.__author__,
      email: info.__email__,
      source: info.__source__,
      changelog: info.__changelog__,
      tracker: info.__tracker__
    });
    this.terminalService.update(null, null, false);
  }
}
