import { Component, signal } from '@angular/core';
import { QRCodeComponent } from 'angularx-qrcode';

import { copyToClipboard } from '../../../../utils';

interface DonationAddress {
  networks: string;
  coins: string;
  address: string;
}

/**
 * The same two addresses as the project READMEs: one for Bitcoin and Bitcoin Cash,
 * one for every EVM chain. QR codes hold the plain address, which every wallet and
 * phone camera can read.
 */
export const DONATION_ADDRESSES: DonationAddress[] = [
  {
    networks: 'Bitcoin & Bitcoin Cash',
    coins: 'BTC & BCH',
    address: '1ERyccKLgR58BCgCBjB9Gc7SFCuCpNF2jd'
  },
  {
    networks: 'Ethereum, BNB Chain, Polygon, ...',
    coins: 'ETH, BNB, POL, USDT, USDC, ...',
    address: '0x95588Af254B66f766Ce79fCC2F3aA92A77C89f1c'
  }
];

@Component({
  selector: 'app-donation',
  imports: [QRCodeComponent],
  templateUrl: './donation.html',
  styleUrl: './donation.css'
})
export class DonationComponent {

  readonly addresses = DONATION_ADDRESSES;
  readonly copied = signal<string | null>(null);

  async copy(address: string): Promise<void> {
    if (await copyToClipboard(address)) {
      this.copied.set(address);
      setTimeout(() => this.copied() === address && this.copied.set(null), 1200);
    }
  }
}
