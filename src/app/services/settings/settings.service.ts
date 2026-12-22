import { computed, effect, Injectable, signal } from '@angular/core';

export type ThemeName = 'obsidian' | 'paper' | 'vault' | 'mainnet' | 'blueprint' | 'aurora';

export interface ThemeOption {
  key: ThemeName;
  name: string;
  description: string;
  /** Background, card and accent colors, for the preview swatch. */
  swatch: [string, string, string];
}

/** Every theme in src/theme.css, in the order the Settings dialog shows them. */
export const THEMES: ThemeOption[] = [
  { key: 'obsidian', name: 'Obsidian', description: 'Dark, with a soft blue accent', swatch: ['#0B0F14', '#18202A', '#83B9FF'] },
  { key: 'paper', name: 'Paper Wallet', description: 'Light, ink on paper', swatch: ['#FAF8F3', '#FFFFFF', '#2257D6'] },
  { key: 'vault', name: 'Vault', description: 'Navy and gold', swatch: ['#0A1424', '#14263F', '#E0B354'] },
  { key: 'mainnet', name: 'Mainnet', description: 'Green on black terminal', swatch: ['#000000', '#0A120C', '#39FF88'] },
  { key: 'blueprint', name: 'Blueprint', description: 'Technical drawing on a grid', swatch: ['#0E2A47', '#173A5C', '#5CE1E6'] },
  { key: 'aurora', name: 'Aurora', description: 'Violet and teal glows', swatch: ['#0D0B1A', '#1C1835', '#8B5CF6'] }
];

export type OutputView = 'text' | 'cards';

interface StoredSettings {
  theme?: ThemeName | 'system';
  rememberOutput?: boolean;
  outputView?: OutputView;
  combineSinglePath?: boolean;
  horizontalScroll?: boolean;
}

/** Everything the app keeps in localStorage; Reset removes exactly these. */
const STORAGE_KEYS: string[] = [
  'settings', 'terminal', 'disclaimer', 'info', 'remember-output', 'action', 'dashboard-width', 'generator-choices', 'library-stats'
];

/**
 * User preferences, saved in this browser's localStorage under `settings`.
 * The theme is applied as `data-theme` on <html>; index.html applies it once
 * before the first paint, and this service keeps it in sync afterwards.
 */
@Injectable({
  providedIn: 'root'
})
export class SettingsService {

  private readonly stored: StoredSettings = this.read();
  private readonly prefersLight = signal<boolean>(matchMedia('(prefers-color-scheme: light)').matches);

  /** The chosen theme, or 'system' to follow the device: Paper Wallet in light mode, Obsidian in dark mode. */
  readonly theme = signal<ThemeName | 'system'>(this.stored.theme ?? 'obsidian');
  /** Keep the output pane after a reload, in localStorage. Off by default. */
  readonly rememberOutput = signal<boolean>(
    this.stored.rememberOutput ?? localStorage.getItem('remember-output') === 'true'
  );

  /** A path without ranges, in JSON, as one result (the wallet and the path together, like getDump). On by default. */
  readonly combineSinglePath = signal<boolean>(this.stored.combineSinglePath ?? true);
  /** Long output lines keep their length and the output pane scrolls sideways; off, they wrap. On by default. */
  readonly horizontalScroll = signal<boolean>(this.stored.horizontalScroll ?? true);
  /** How results show in the output pane: JSON/CSV text, or one card of labelled rows per result. */
  readonly outputView = signal<OutputView>(this.stored.outputView === 'cards' ? 'cards' : 'text');

  readonly activeTheme = computed<ThemeName>(() => {
    const theme = this.theme();
    if (theme !== 'system') return theme;
    return this.prefersLight() ? 'paper' : 'obsidian';
  });

  constructor() {
    matchMedia('(prefers-color-scheme: light)').addEventListener('change', (event) => this.prefersLight.set(event.matches));
    localStorage.removeItem('remember-output'); // moved into `settings`

    effect(() => document.documentElement.setAttribute('data-theme', this.activeTheme()));
    effect(() => {
      const settings: StoredSettings = {
        theme: this.theme(), rememberOutput: this.rememberOutput(), outputView: this.outputView(),
        combineSinglePath: this.combineSinglePath(), horizontalScroll: this.horizontalScroll()
      };
      localStorage.setItem('settings', JSON.stringify(settings));
    });
  }

  /** Removes everything HDWallet Online stored in this browser, then reloads. */
  resetDevice(): void {
    for (const key of STORAGE_KEYS) {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    }
    location.reload();
  }

  private read(): StoredSettings {
    try {
      return JSON.parse(localStorage.getItem('settings') ?? '{}') ?? {};
    } catch {
      return {};
    }
  }
}
