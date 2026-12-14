import {
  AfterViewInit, ChangeDetectorRef, Component, ElementRef, HostListener, Input, OnInit, Renderer2, signal, ViewChild
} from '@angular/core';
import { NgClass, NgIf } from '@angular/common';

import { DumpsComponent } from './tabs/dumps/dumps.component';
import { TerminalComponent } from '../terminal/terminal.component';
import { CustomModalComponent } from '../../common/custom-modal/custom-modal.component';
import { DonationComponent } from './donation/donation.component';
import { SettingsComponent } from './settings/settings.component';
import { LibrariesComponent } from './libraries/libraries.component';
import { TerminalService } from '../../services/terminal/terminal.service';
import { ShareComponent } from './share/share.component';
import { ReactiveFormsModule } from '@angular/forms';
import { StorageService } from '../../services/storage/storage.service';
import { DisabledStateService } from '../../services/disabled-state/disabled-state.service';
import { AnalyticsService } from '../../services/analytics/analytics.service';
import { toBoolean } from '../../../utils';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    DumpsComponent,
    TerminalComponent,
    CustomModalComponent,
    DonationComponent,
    SettingsComponent,
    LibrariesComponent,
    ShareComponent,
    NgIf,
    NgClass,
    ReactiveFormsModule
  ],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css'
})
export class DashboardComponent implements OnInit, AfterViewInit {

  currentYear: number;
  showMobileTerminal: boolean = window.innerWidth < 640;
  @ViewChild('dashboard', { static: false }) dashboard!: ElementRef;
  @ViewChild('donationModal', { static: false }) donationModal!: CustomModalComponent;
  @ViewChild('settingsModal', { static: false }) settingsModal!: CustomModalComponent;
  @ViewChild('shareModal', { static: false }) shareModal!: CustomModalComponent;
  @ViewChild(DumpsComponent) dumpsComponent!: DumpsComponent;
  @Input() main!: HTMLDivElement;

  constructor (
    public terminalService: TerminalService,
    public storageService: StorageService,
    private changeDetectorRef: ChangeDetectorRef,
    private disabledStateService: DisabledStateService,
    private renderer2: Renderer2,
    private analytics: AnalyticsService
  ) {
    this.currentYear = new Date().getFullYear();
  }

  ngOnInit(): void {
    if (this.storageService.getStorage('disclaimer') !== 'true') {
      this.storageService.clearStorage('terminal');
      this.disabledStateService.setDisabledState(true);
    }
  }

  ngAfterViewInit(): void {
    setTimeout((): void => { this.updateModalHeights() }, 10);
  }

  /** Browsers that can fill the screen with a page; iPhone Safari cannot, so the button is not shown there. */
  readonly canFullscreen: boolean = !!(document.fullscreenEnabled || (document as any).webkitFullscreenEnabled);
  readonly isFullscreen = signal<boolean>(false);

  toggleFullscreen(): void {
    const doc = document as any;
    if (document.fullscreenElement || doc.webkitFullscreenElement) {
      (document.exitFullscreen ?? doc.webkitExitFullscreen)?.call(document);
    } else {
      const root = document.documentElement as any;
      (root.requestFullscreen ?? root.webkitRequestFullscreen)?.call(root);
    }
  }

  // Also follows Esc and the browser's own controls
  @HostListener('document:fullscreenchange')
  @HostListener('document:webkitfullscreenchange')
  onFullscreenChange(): void {
    this.isFullscreen.set(!!(document.fullscreenElement || (document as any).webkitFullscreenElement));
  }

  iUnderstand(): void {
    this.storageService.setStorage('disclaimer', true);
    this.analytics.event('disclaimer_accepted', {});
    // Apply the link the visitor opened, e.g. slip10-ed25519/SOL?hd=BIP44
    const action: string | null = this.storageService.getPendingAction();
    if (action !== null) {
      const [ecc, symbol] = action.split('?')[0].split('/');
      this.dumpsComponent.initFromURL(ecc || undefined, symbol || undefined);
    }
    this.storageService.clearPendingAction();
    this.terminalService.update('clear', null, false);
    this.disabledStateService.setDisabledState(false);
    setTimeout(() => { this.updateModalHeights() }, 10);
  }

  updateModalHeights(): void {
    this.donationModal.customModalStyle = { height: this.dashboard.nativeElement.offsetHeight + 'px' };
    this.settingsModal.customModalStyle = { height: this.dashboard.nativeElement.offsetHeight + 'px' };
    this.shareModal.customModalStyle = { height: this.dashboard.nativeElement.offsetHeight + 'px' };
    this.changeDetectorRef.detectChanges();
  }

  @ViewChild(ShareComponent) shareComponent!: ShareComponent;

  share(data: any): void {
    this.shareComponent.updateShareData(data);
    this.shareModal.open();
    this.renderer2.setProperty(this.main, 'scrollTop', 0);
  }

  settings(): void {
    this.settingsModal.open();
    this.renderer2.setProperty(this.main, 'scrollTop', 0);
  }

  donation(): void {
    this.analytics.event('outbound_click', { link: 'Donation' });
    this.donationModal.open();
    this.renderer2.setProperty(this.main, 'scrollTop', 0);
  }

  @HostListener('window:resize', ['$event'])
  onResize(event: any): void {
    this.showMobileTerminal = window.innerWidth < 640;
    this.terminalService.update(null, null, false);
    setTimeout(() => { this.updateModalHeights() }, 10);
  }

  protected readonly toBoolean = toBoolean;
}
