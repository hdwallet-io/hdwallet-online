import { AfterViewInit, Component, ElementRef, OnDestroy, ViewChild } from '@angular/core';

/** Hex digits with dollar signs mixed in: keys and money. */
const GLYPHS: string = '0123456789abcdef$$';
const CELL: number = 16;
const FRAME_MS: number = 66;

interface Drop {
  y: number;
  speed: number;
  length: number;
  glyphs: string[];
}

/**
 * Faint falling columns of hex digits and dollar signs behind the form.
 * Painted in the theme accent at low opacity, about 15 frames a second; it pauses
 * while the tab is hidden and stays still when the system asks for reduced motion.
 */
@Component({
  selector: 'app-digital-rain',
  template: `<canvas #canvas aria-hidden="true"></canvas>`,
  styles: `
    :host {
      position: sticky;
      top: 0;
      display: block;
      height: 100vh;
      margin-bottom: -100vh;
      pointer-events: none;
      z-index: 0;
    }
    canvas {
      width: 100%;
      height: 100%;
      opacity: 0.16;
    }
  `
})
export class DigitalRainComponent implements AfterViewInit, OnDestroy {

  @ViewChild('canvas', { static: true }) canvasRef!: ElementRef<HTMLCanvasElement>;

  private drops: Drop[] = [];
  private timer?: ReturnType<typeof setInterval>;
  private resizeObserver?: ResizeObserver;
  private readonly reducedMotion: boolean = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  ngAfterViewInit(): void {
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvasRef.nativeElement);
    this.resize();
    if (!this.reducedMotion) {
      this.timer = setInterval(() => !document.hidden && this.step(), FRAME_MS);
    }
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
    this.resizeObserver?.disconnect();
  }

  private resize(): void {
    const canvas = this.canvasRef.nativeElement;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(canvas.clientWidth * ratio));
    canvas.height = Math.max(1, Math.floor(canvas.clientHeight * ratio));
    const columns = Math.ceil(canvas.clientWidth / CELL);
    const rows = Math.ceil(canvas.clientHeight / CELL);
    this.drops = Array.from({ length: columns }, () => this.newDrop(rows, true));
    this.draw();
  }

  private newDrop(rows: number, anywhere: boolean): Drop {
    const length = 6 + Math.floor(Math.random() * 14);
    return {
      y: anywhere ? Math.random() * (rows + length) : -Math.random() * rows * 0.5,
      speed: 0.15 + Math.random() * 0.35,
      length,
      glyphs: Array.from({ length }, () => this.glyph())
    };
  }

  private glyph(): string {
    return GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
  }

  private step(): void {
    const rows = Math.ceil(this.canvasRef.nativeElement.clientHeight / CELL);
    for (let index = 0; index < this.drops.length; index++) {
      const drop = this.drops[index];
      drop.y += drop.speed;
      if (Math.random() < 0.05) drop.glyphs[Math.floor(Math.random() * drop.length)] = this.glyph();
      if (drop.y - drop.length > rows) this.drops[index] = this.newDrop(rows, false);
    }
    this.draw();
  }

  private draw(): void {
    const canvas = this.canvasRef.nativeElement;
    const context = canvas.getContext('2d');
    if (!context) return;
    const ratio = canvas.width / Math.max(1, canvas.clientWidth);
    const styles = getComputedStyle(canvas);
    const accent = styles.getPropertyValue('--hd-accent').trim() || '#83B9FF';
    const text = styles.getPropertyValue('--hd-text').trim() || '#E6EDF5';

    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    context.font = `${CELL - 3}px 'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace`;
    context.textAlign = 'center';
    context.textBaseline = 'top';

    this.drops.forEach((drop: Drop, column: number) => {
      const head = Math.floor(drop.y);
      for (let offset = 0; offset < drop.length; offset++) {
        const row = head - offset;
        if (row < 0) continue;
        const glyph = drop.glyphs[offset];
        // The head is brightest and the tail fades out; dollar signs stand out a little
        context.globalAlpha = offset === 0 ? 1 : Math.max(0.08, 1 - offset / drop.length);
        context.fillStyle = offset === 0 ? text : accent;
        context.fillText(glyph, column * CELL + CELL / 2, row * CELL);
      }
    });
    context.globalAlpha = 1;
  }
}
