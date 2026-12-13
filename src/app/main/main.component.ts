import { Component, HostListener, OnInit } from '@angular/core';
import { NgClass, NgIf } from '@angular/common';

import { DashboardComponent } from './dashboard/dashboard.component';
import { TerminalComponent } from './terminal/terminal.component';

@Component({
  selector: 'app-main',
  imports: [
    DashboardComponent,
    TerminalComponent,
    NgIf,
    NgClass
  ],
  templateUrl: './main.html',
  styleUrl: './main.css'
})
export class MainComponent implements OnInit {

  gridCols?: string;
  showTerminal: boolean = window.innerWidth >= 640;

  ngOnInit(): void {
    this.updateGridCols(window.innerWidth);
  }

  updateGridCols(screenWidth: number): void {
    if (screenWidth >= 1921) {
      this.gridCols = 'grid-cols-[minmax(600px,32vw)_1fr]';
    } else if (screenWidth > 1024) {
      this.gridCols = 'grid-cols-[minmax(560px,40vw)_1fr]';
    } else {
      this.gridCols = 'grid-cols-[1fr_1fr]';
    }
  }

  @HostListener('window:resize', ['$event'])
  onResize(event: any): void {
    this.showTerminal = window.innerWidth >= 640;
    this.updateGridCols(window.innerWidth);
  }
}
