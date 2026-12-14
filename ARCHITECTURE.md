# How HDWallet Online works

HDWallet Online is a browser front end for [`@hdwallet/core`](https://github.com/hdwallet-io/hdwallet.js).
There is no back end: keys are derived in the browser, on the user's device.

It is an Angular 20 app using standalone components, zoneless change detection, reactive forms and
Tailwind CSS 4.

## The screen

```
┌──────────────────────── left: the form ─────────────────────┬──── right: the output pane ────┐
│ Header: logo · Tools | Dumps                                │ Output · Stop · Clear          │
│                                                             │                                │
│ Dumps tab                         Tools tab                 │ { "path": "m/44'/0'/0'/0/0",   │
│  1 Scope      curve, coin, HD     Entropy                   │   "address": "1LqBG…",         │
│  2 Source     mnemonic, seed, …   Mnemonic                  │   … }                          │
│  3 Derivation path and ranges     Seed                      │                                │
│  4 Output     format, Generate    Passphrase                │                                │
└─────────────────────────────────────────────────────────────┴────────────────────────────────┘
```

On phones the output pane is hidden behind the `>_` button.

## Folder map

```
src/
├── theme.css                 colors, fonts and radii as CSS variables, one block per theme
├── styles.css                global styles for inputs, buttons, cards… built on theme.css
├── consts.ts                 fixed option lists (changes, roles, semantics, …)
├── interfaces.ts             shared TypeScript types
├── utils.ts                  formatting, escaped JSON/CSV highlighting, file saving
├── libs/bip38.ts             BIP38 decryption of `6P...` keys (checked against the spec's test vectors)
└── app/
    ├── app.routes.ts         /dumps/:ecc/:symbol and /tools/:tool
    ├── common/               reusable UI: dropdown, modal, numbered step card
    ├── services/
    │   ├── terminal          stream of messages for the output pane, and the current run's progress
    │   ├── group-box         which card shows a warning or error border
    │   ├── storage           localStorage and sessionStorage helpers
    │   ├── settings          theme and Remember output, saved under `settings`
    │   └── disabled-state    locks the form until the disclaimer is accepted
    └── main/
        ├── main.component    two-column layout
        ├── terminal/         the output pane
        └── dashboard/        header, disclaimer, footer, Settings, Share and Donation dialogs
            └── tabs/
                ├── tools/    Entropy, Mnemonic, Seed, Passphrase generators
                └── dumps/    the key derivation form (see below)
```

## The Dumps tab

The form has four cards. Each rule that drives it lives in exactly one file:

| File | Answers |
|---|---|
| `dumps.fields.ts` | What is each input? Label, URL parameter name, validation, default value. |
| `dumps.sources.ts` | Which fields does each source need? (mnemonic, seed, WIF, xprv, …) |
| `dumps.options.ts` | What can each dropdown offer right now, and what is its default? |
| `dumps.derivation.ts` | Which index fields does each derivation need, and how is the path diagram drawn? |
| `dumps.generator.ts` | How is the wallet built and how are the dumps streamed? No Angular inside. |
| `dumps.component.ts` | Wires the above to the form, the URL and the buttons. |
| `dumps.html` | Renders the four cards. Every field is drawn by one shared template. |

### HD families and sources

Each HD standard belongs to a family, and each family has its own list of sources:

| Family | HD standards | Sources |
|---|---|---|
| `bip` | Algorand, BIP32, BIP44, BIP49, BIP84, BIP86, BIP141 | entropy, mnemonic, private key, public key, seed, WIF, xprivate key, xpublic key |
| `cardano` | Cardano | entropy, mnemonic, private key, public key, seed, xprivate key, xpublic key |
| `electrum-v1` | Electrum-V1 | entropy, mnemonic, private key, public key, seed, WIF |
| `electrum-v2` | Electrum-V2 | entropy, mnemonic, seed |
| `monero` | Monero | entropy, mnemonic, private key, seed, spend private key, watch only |

A source in `dumps.sources.ts` looks like this:

```ts
{ key: 'wif', label: 'WIF', derivable: false, excludeHDs: ['Algorand'],
  fields: [wif, k('bip38'), bip38Passphrase, publicKeyType, semanticForKeys] }
```

That one entry decides what the Source card shows, what Generate validates and what Share puts in the
link, so the three always agree. A field can be conditional (`when`) or read-only (`locked`), for
example the passphrase only appears once BIP38 is ticked.

### What happens when a dropdown changes

Choices depend on each other: curve → cryptocurrency → HD → source. Picking one resets the ones below it.

```
selectEcc(ecc)        picks the curve's first coin            → selectSymbol
selectSymbol(symbol)  network default, keeps HD if available  → selectHD
selectHD(hd)          key type, semantic, CSV columns         → selectFrom
selectFrom(from)      client, derivation, JSON-only for single keys
```

The form value is mirrored into a signal (`state`), and everything the template shows, such as the
option lists, the active fields and the path diagram, is a `computed()` of that signal.

### What happens on Generate

```
validate Source → Derivation → Output fields        first problem is shown in red on its card
createHDWallet(data)                                 builds the wallet from the source
applyDerivation(hdwallet, data)                      attaches the path, ranges included
streamDumps(hdwallet, data, { onDump, isStopped })   walks every path in the ranges, one at a time
```

`streamDumps` yields to the browser between paths so output streams in and **Stop** works.
Each dump is sent to `TerminalService`, and the output pane renders it.

### Shareable links

Every input has a URL name in `dumps.fields.ts`, so the whole form can be encoded in a link:

```
/dumps/slip10-secp256k1/BTC?hd=BIP44&from=mnemonic&mnemonic=…&address=0-10&format=JSON&generate=true
```

When a link is opened, `applyQueryParams` fills the form in dependency order (scope, source fields,
derivation, output). A value that is not offered falls back to the default with a warning in the output
pane. `generate=true` or `save=true` runs it straight away.

## Keeping secrets safe

- **Output pane:** results are rendered from escaped HTML through Angular's sanitizer, never written
  as raw `innerHTML`, so nothing from a link can run as script. They are only saved to localStorage
  when the user turns on **Remember output** in Settings.
- **Share:** fields marked `sensitive` in `dumps.fields.ts` (mnemonic, seed, private keys, WIF,
  passphrase, ...) are left out of the link until the user ticks them, and a warning names them.
- **Links opened before the disclaimer** are parked in sessionStorage, which the browser drops with
  the tab.
- **Analytics** is told the page path only, in `index.html` and on every navigation in
  `app.component.ts`.
- **Random passphrases** use `crypto.getRandomValues`.

## Common changes

**Add a field to a source.** Define the field once in `FIELDS` (`dumps.fields.ts`), then add it to the
source's `fields` list in `dumps.sources.ts`. The card, validation, URL and Share pick it up.

**Add a source.** Add an entry to the family in `SOURCES`, then handle its `from` key in
`createHDWallet` (`dumps.generator.ts`).

**Add a field that holds a secret.** Mark it `secret: true` (monospace) and, if it can move funds,
`sensitive: true` so Share leaves it out by default.

**Change what a dropdown offers.** Edit its function in `dumps.options.ts`. The same function is used to
render the dropdown and to check values coming from a link.

**Change colors or fonts.** Edit `src/theme.css`. Components only use the variables defined there.

**Add a theme.** Add a `[data-theme="name"]` block to `src/theme.css` that redefines the tokens, import
its fonts in `styles.css`, and list it in `THEMES` (`services/settings/settings.service.ts`). The saved
theme is applied in `index.html` before the first paint, so the page never flashes another theme.

## Running it

```bash
npm install
npm start          # http://localhost:4200
npm run build      # production build in dist/
```
