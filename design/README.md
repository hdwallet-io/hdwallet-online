# Design sources

The logo and the two fonts are generated from the scripts in this folder.
Run every command from the repository root.

## Logo

`logo/logo.py` draws the HD wallet mark and the WALLET lettering. It writes
`public/logo/hdwallet-logo-dark.svg`, `hdwallet-logo-light.svg` (Paper Wallet
colors), `hdwallet-mark.svg` and `public/favicon.svg`, and refreshes the inline
logo in `src/app/main/dashboard/dashboard.html`. The header takes its colors
from the `--hd-logo-body`, `--hd-logo-card`, `--hd-logo-inside` and
`--hd-logo-text` tokens in `src/theme.css`.

```sh
python design/logo/logo.py
```

`logo/icons.mjs` renders `public/favicon.svg` into `favicon.ico`,
`favicon-32.png`, `apple-touch-icon.png` and `logo/hdwallet-mark-512.png`
with Google Chrome (set `CHROME_PATH` to use another Chromium build).

```sh
npm install --no-save playwright-core
node design/logo/icons.mjs
```

## Fonts

`fonts/glyphs.py` holds the letters, drawn as centre lines in the style of the
logo's WALLET lettering: A-Z, 0-9 and `. , : - / ' ( ) + ? !`. Lowercase input
shows the same capitals. `fonts/build.py` strokes them into two fonts:

- **HDWallet Display**: stroke 44, for large titles.
- **HDWallet UI**: 18% wider with a stroke of 34, for button labels around
  13 to 14px (`--hd-font-button` in `src/theme.css`).

```sh
pip install fonttools skia-pathops brotli
python design/fonts/build.py
```

It writes `public/fonts/HDWalletDisplay-Regular.woff2` and
`HDWalletUI-Regular.woff2`. The build date is fixed, so a rebuild without
changes gives byte-identical files.
