import { Component, computed, HostListener, inject, OnInit, signal } from '@angular/core';
import { NgClass, NgIf } from '@angular/common';

import { DashboardComponent } from './dashboard/dashboard.component';
import { TerminalComponent } from './terminal/terminal.component';
import { DigitalRainComponent } from '../common/digital-rain/digital-rain.component';
import { SettingsService } from '../services/settings/settings.service';

/** Below this width the form and output keep their fixed split; the divider is a desktop feature. */
const RESIZABLE_FROM: number = 1025;
/** The form can be dragged down to about phone width, where it switches to its narrow layout... */
const MIN_DASHBOARD: number = 400;
/** ...and up to this share of the window. */
const MAX_DASHBOARD_SHARE: number = 0.4;
const STORAGE_KEY: string = 'dashboard-width';

@Component({
  selector: 'app-main',
  imports: [
    DashboardComponent,
    TerminalComponent,
    DigitalRainComponent,
    NgIf,
    NgClass
  ],
  templateUrl: './main.html',
  styleUrl: './main.css'
})
export class MainComponent implements OnInit {

  private readonly settings = inject(SettingsService);
  /** The digital rain belongs to the Mainnet terminal look only. */
  readonly isMainnet = computed<boolean>(() => this.settings.activeTheme() === 'mainnet');

  gridCols?: string;
  showTerminal: boolean = window.innerWidth >= 640;

  readonly windowWidth = signal<number>(window.innerWidth);
  /** The width the user dragged the form to, or null for the default. */
  readonly chosenWidth = signal<number | null>(MainComponent.readWidth());
  readonly isResizable = computed<boolean>(() => this.windowWidth() >= RESIZABLE_FROM);
  readonly maxWidth = computed<number>(() => Math.max(MIN_DASHBOARD, Math.floor(this.windowWidth() * MAX_DASHBOARD_SHARE)));
  /** The form width in pixels on desktop: the chosen one, or 40% (32% on very wide screens), kept between the limits. */
  readonly dashboardWidth = computed<number>(() => {
    const width = this.windowWidth();
    const fallback = width >= 1921 ? Math.max(600, width * 0.32) : width * MAX_DASHBOARD_SHARE;
    return Math.round(Math.min(this.maxWidth(), Math.max(MIN_DASHBOARD, this.chosenWidth() ?? fallback)));
  });
  readonly isDragging = signal<boolean>(false);

  ngOnInit(): void {
    this.updateGridCols(window.innerWidth);
  }

  updateGridCols(screenWidth: number): void {
    // On desktop the columns come from dashboardWidth instead
    this.gridCols = screenWidth >= RESIZABLE_FROM ? undefined : 'grid-cols-[1fr_1fr]';
  }

  // Divider

  startDrag(event: PointerEvent): void {
    event.preventDefault();
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
    this.isDragging.set(true);
  }

  drag(event: PointerEvent): void {
    if (this.isDragging()) this.chosenWidth.set(event.clientX);
  }

  endDrag(event: PointerEvent): void {
    if (!this.isDragging()) return;
    (event.target as HTMLElement).releasePointerCapture(event.pointerId);
    this.isDragging.set(false);
    this.saveWidth(this.dashboardWidth());
  }

  /** Double-click puts the form back to its default width. */
  resetWidth(): void {
    this.chosenWidth.set(null);
    this.saveWidth(null);
  }

  /** Arrow keys move the divider by 16px, Home and End jump to the limits. */
  nudge(event: KeyboardEvent): void {
    const steps: Record<string, number> = { ArrowLeft: -16, ArrowRight: 16 };
    let width: number | null = null;
    if (event.key in steps) width = this.dashboardWidth() + steps[event.key];
    else if (event.key === 'Home') width = MIN_DASHBOARD;
    else if (event.key === 'End') width = this.maxWidth();
    if (width === null) return;
    event.preventDefault();
    this.chosenWidth.set(width);
    this.saveWidth(this.dashboardWidth());
  }

  private saveWidth(width: number | null): void {
    try {
      if (width === null) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, String(width));
    } catch { /* storage may be unavailable, the width then lasts for this visit */ }
  }

  private static readWidth(): number | null {
    try {
      const width = Number(localStorage.getItem(STORAGE_KEY));
      return width > 0 ? width : null;
    } catch {
      return null;
    }
  }

  @HostListener('window:resize', ['$event'])
  onResize(event: any): void {
    this.showTerminal = window.innerWidth >= 640;
    this.windowWidth.set(window.innerWidth);
    this.updateGridCols(window.innerWidth);
  }
}
