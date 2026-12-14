import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';

import { MainComponent } from './main/main.component';

// The site is a single page: /:ecc/:symbol?hd=BIP44&from=mnemonic&...
const DEFAULT: string = 'slip10-secp256k1/BTC';

export const routes: Routes = [
  { path: '', redirectTo: DEFAULT, pathMatch: 'full' },
  // Links from before the Tools page was folded into Dumps; query parameters are kept
  { path: 'dumps', redirectTo: DEFAULT, pathMatch: 'full' },
  { path: 'dumps/:ecc', redirectTo: ':ecc', pathMatch: 'full' },
  { path: 'dumps/:ecc/:symbol', redirectTo: ':ecc/:symbol', pathMatch: 'full' },
  // Tool settings mean nothing to Dumps (?generate=true would even start a dump), so they are dropped
  { path: 'tools', redirectTo: () => inject(Router).parseUrl(`/${DEFAULT}`), pathMatch: 'full' },
  { path: 'tools/:tools', redirectTo: () => inject(Router).parseUrl(`/${DEFAULT}`), pathMatch: 'full' },
  { path: ':ecc', component: MainComponent, pathMatch: 'full' },
  { path: ':ecc/:symbol', component: MainComponent, pathMatch: 'full' },
  { path: '**', redirectTo: DEFAULT, pathMatch: 'full' }
];
