// Renders public/favicon.svg into the PNG and ICO favicons.
//
// Run from the repository root, after `python design/logo/logo.py`:
//   npm install --no-save playwright-core
//   node design/logo/icons.mjs
// It uses the installed Google Chrome; set CHROME_PATH to use another Chromium build.

import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync } from 'node:fs';

const svg = readFileSync('public/favicon.svg', 'utf8').replace('<svg ', '<svg width="100%" height="100%" ');
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });

async function render(size, { padding = 0, background = 'transparent' } = {}) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(
    `<body style="margin:0"><div style="width:${size}px;height:${size}px;box-sizing:border-box;padding:${padding}px;background:${background}">${svg}</div></body>`
  );
  const png = await page.screenshot({ omitBackground: background === 'transparent' });
  await page.close();
  return png;
}

const tab = { 16: await render(16), 32: await render(32), 48: await render(48) };
writeFileSync('public/favicon-32.png', tab[32]);
// iOS fills transparency with black, so the touch icon gets the app background and some room
writeFileSync('public/apple-touch-icon.png', await render(180, { padding: 22, background: '#0B0F14' }));
writeFileSync('public/logo/hdwallet-mark-512.png', await render(512, { padding: 24 }));
await browser.close();

// favicon.ico holds the 16, 32 and 48 px PNGs: a 6-byte header, a 16-byte entry per image, then the images
const sizes = [16, 32, 48];
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = 6 + 16 * sizes.length;
const entries = sizes.map((size) => {
  const entry = Buffer.alloc(16);
  entry.writeUInt8(size, 0);
  entry.writeUInt8(size, 1);
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(tab[size].length, 8);
  entry.writeUInt32LE(offset, 12);
  offset += tab[size].length;
  return entry;
});
writeFileSync('public/favicon.ico', Buffer.concat([header, ...entries, ...sizes.map((size) => tab[size])]));
console.log('favicons written');
