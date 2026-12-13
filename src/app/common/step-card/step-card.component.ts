import { Component, input } from '@angular/core';

/**
 * A numbered form card: "1 Scope", "2 Source", ...
 * The border turns yellow or red when the step has a warning or an error.
 */
@Component({
  selector: 'app-step-card',
  template: `
    <section class="step-card" [class.warning]="status() === 'warning'" [class.error]="status() === 'error'">
      <header class="step-card-header">
        <span class="step-card-number">{{ step() }}</span>
        <h2 class="step-card-title">{{ heading() }}</h2>
        @if (subtitle()) {
          <span class="step-card-subtitle">{{ subtitle() }}</span>
        }
        <span class="flex-1"></span>
        <ng-content select="[header]"></ng-content>
      </header>
      <ng-content></ng-content>
    </section>
  `,
  styles: `
    .step-card {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 14px 16px 16px;
      border-radius: var(--hd-radius-card);
      border: 1px solid var(--hd-border);
      background-color: var(--hd-surface);
      transition: border-color 0.15s ease;
    }
    .step-card.warning { border-color: var(--hd-warning-border); }
    .step-card.error { border-color: var(--hd-danger-border); }
    .step-card-header {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .step-card-number {
      width: 22px;
      height: 22px;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: var(--hd-radius-chip);
      background-color: var(--hd-accent-soft);
      color: var(--hd-accent);
      font-size: 12px;
      font-weight: 700;
    }
    .step-card-title {
      font-family: var(--hd-font-heading);
      font-size: 14px;
      font-weight: 400;
      font-synthesis: none;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      white-space: nowrap;
    }
    .step-card-subtitle {
      font-size: 12px;
      color: var(--hd-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  `
})
export class StepCardComponent {
  step = input.required<number>();
  // Not called title: an input of that name stays on the element as an HTML title, a browser tooltip over the whole card
  heading = input.required<string>();
  subtitle = input<string>();
  status = input<'warning' | 'error' | null>(null);
}
