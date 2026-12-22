import { Component, computed, effect, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

import { info } from '@hdwallet/core';

import { SettingsService, THEMES, ThemeName, OutputView } from '../../../services/settings/settings.service';
import { CustomComboboxComponent } from '../../../common/custom-combobox/custom-combobox.component';
import { AnalyticsService } from '../../../services/analytics/analytics.service';
import { ComboboxInterface } from '../../../../interfaces';

/** Settings dialog: theme, output storage, data on this device, and versions. */
@Component({
  selector: 'app-settings',
  imports: [ReactiveFormsModule, CustomComboboxComponent],
  templateUrl: './settings.html',
  styleUrl: './settings.css'
})
export class SettingsComponent {

  readonly themes = THEMES;
  readonly outputViews: { key: OutputView; name: string }[] = [{ key: 'text', name: 'Text' }, { key: 'cards', name: 'Cards' }];
  readonly libraryVersion: string = info.__version__;
  /** Reset asks for a second click before wiping anything. */
  readonly confirmReset = signal<boolean>(false);

  /** On phones the themes are a dropdown instead of a list of cards. */
  readonly themeOptions: ComboboxInterface[] = [
    { name: 'Match System', value: 'system' },
    ...THEMES.map((theme) => ({ name: theme.name, value: theme.key }))
  ];
  readonly themeControl = new FormControl<ThemeName | 'system'>('obsidian', { nonNullable: true });
  /** The description of the chosen theme, shown under the dropdown. */
  readonly themeDescription = computed<string>(() => {
    const theme = this.settings.theme();
    return theme === 'system'
      ? 'Paper Wallet in light mode, Obsidian in dark mode'
      : THEMES.find((item) => item.key === theme)?.description ?? '';
  });

  constructor(public settings: SettingsService, private analytics: AnalyticsService) {
    // The dropdown and the cards show the same choice
    effect(() => this.themeControl.setValue(this.settings.theme(), { emitEvent: false }));
    this.themeControl.valueChanges.subscribe((theme) => this.selectTheme(theme));
  }

  selectTheme(theme: ThemeName | 'system'): void {
    if (theme === this.settings.theme()) return;
    this.settings.theme.set(theme);
    this.analytics.event('theme_change', { theme });
  }

  selectView(view: OutputView): void {
    if (view === this.settings.outputView()) return;
    this.settings.outputView.set(view);
    this.analytics.event('setting_change', { setting: 'view', value: view });
  }

  toggleSinglePath(): void {
    this.settings.combineSinglePath.update((on: boolean) => !on);
    this.analytics.event('setting_change', { setting: 'single-path', value: this.settings.combineSinglePath() ? 'on' : 'off' });
  }

  toggleHorizontalScroll(): void {
    this.settings.horizontalScroll.update((on: boolean) => !on);
    this.analytics.event('setting_change', { setting: 'horizontal-scroll', value: this.settings.horizontalScroll() ? 'on' : 'off' });
  }

  toggleRemember(): void {
    this.settings.rememberOutput.update((remember: boolean) => !remember);
    this.analytics.event('setting_change', { setting: 'remember', value: this.settings.rememberOutput() ? 'on' : 'off' });
  }

  reset(): void {
    if (!this.confirmReset()) {
      this.confirmReset.set(true);
      setTimeout(() => this.confirmReset.set(false), 4000);
      return;
    }
    this.analytics.event('reset_device', {});
    this.settings.resetDevice();
  }
}
