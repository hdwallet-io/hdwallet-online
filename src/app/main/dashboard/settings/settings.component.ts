import { Component, signal } from '@angular/core';

import { info } from '@hdwallet/core';

import { SettingsService, THEMES, ThemeName } from '../../../services/settings/settings.service';

/** Settings dialog: theme, output storage, data on this device, and versions. */
@Component({
  selector: 'app-settings',
  templateUrl: './settings.html',
  styleUrl: './settings.css'
})
export class SettingsComponent {

  readonly themes = THEMES;
  readonly libraryVersion: string = info.__version__;
  /** Reset asks for a second click before wiping anything. */
  readonly confirmReset = signal<boolean>(false);

  constructor(public settings: SettingsService) { }

  selectTheme(theme: ThemeName | 'system'): void {
    this.settings.theme.set(theme);
  }

  toggleRemember(): void {
    this.settings.rememberOutput.update((remember: boolean) => !remember);
  }

  reset(): void {
    if (!this.confirmReset()) {
      this.confirmReset.set(true);
      setTimeout(() => this.confirmReset.set(false), 4000);
      return;
    }
    this.settings.resetDevice();
  }
}
