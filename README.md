# HDWallet Online

[![Deploy](https://img.shields.io/github/actions/workflow/status/hdwallet-io/hdwallet-online/deploy.yml?label=deploy)](https://github.com/hdwallet-io/hdwallet-online/actions/workflows/deploy.yml)
[![Website](https://img.shields.io/website?url=https%3A%2F%2Fhdwallet.online&label=hdwallet.online)](https://hdwallet.online)
[![License](https://img.shields.io/github/license/hdwallet-io/hdwallet-online?color=black)](https://github.com/hdwallet-io/hdwallet-online/blob/master/LICENSE)

> This project is for research and testing. Never enter keys that hold real funds on a computer or browser you do not trust.

A web playground for [hdwallet.js](https://github.com/hdwallet-io/hdwallet.js): generate entropy, mnemonics and seeds, and derive keys and addresses for 200+ cryptocurrencies, all in your browser.

Try it live at https://hdwallet.online, deployed from `master` with GitHub Pages.

## What you can do

**Dumps** derives keys and addresses in four steps:

1. **Scope**: pick the curve, cryptocurrency, network and HD standard (BIP32, BIP44, BIP49, BIP84, BIP86, BIP141, Cardano, Electrum, Monero, ...).
2. **Source**: start from entropy, a mnemonic, a seed, an extended key, a private or public key, a WIF (including BIP38-encrypted `6P...` keys), or Monero spend/view keys. Every field is checked as you type, and a wrong value is outlined in red.
3. **Derivation**: choose a path standard and the ranges to walk, e.g. addresses `0-10`. The path is drawn as a diagram; click any level to edit it.
4. **Output**: stream the results as JSON or CSV, then copy them, save them to a file, or share the setup as a link.

**Generate** buttons inside the Entropy, Mnemonic, Seed and Passphrase fields make a new one that fits the selected cryptocurrency: pick the strength, word count or length, and it fills the field.

**BIP38**: tick BIP38 next to the WIF field to decrypt a `6P...` key with its passphrase. Its Generate button opens a BIP38 panel to encrypt a WIF, or to use EC multiply: make an intermediate code from a passphrase, create new encrypted keys from it, and check their confirmation codes. It uses [@hdwallet/bip38](https://www.npmjs.com/package/@hdwallet/bip38), run in a background worker so the page stays responsive.

**Settings** (the gear in the header) picks one of six themes (Obsidian, Paper Wallet, Vault, Mainnet, Blueprint, Aurora) or matches your system's light or dark mode.

## Privacy and security

- Keys are generated in your browser. There is no back end.
- Output is not saved unless you turn on **Remember** under Output in Settings, which keeps it in this browser's local storage. **Reset this device** in Settings removes everything the app stored.
- **Share** leaves secrets (mnemonics, seeds, private keys, passphrases) out of the link unless you tick them, and warns you when a link contains them.
- Analytics only ever sees the page path (e.g. `/slip10-secp256k1/BTC`), never the query string that a shared link may carry, and events carry only the names of choices (cryptocurrency, HD, format, theme, ...), never keys, phrases or addresses.

## Shareable links

Every input can be set from the URL, so a link reopens the form exactly as it was:

```
https://hdwallet.online/slip10-secp256k1/BTC?hd=BIP84&from=mnemonic&mnemonic=...&address=0-10&format=JSON&generate=true
```

The path holds the curve and cryptocurrency; the query holds everything else, using the field names shown in the form (`hd`, `from`, `mnemonic`, `passphrase`, `derivation`, `account`, `change`, `address`, `format`, `exclude`, `include`, ...). Add `generate=true` to run it on open, or `save=true` to download the result. Older `/dumps/...` links still work and redirect to the same setup.

## Development

Requires Node.js 20.19 or later.

```bash
npm install
npm start          # http://localhost:4200
npm run build      # production build in dist/
```

How the app is organized, and where to make common changes, is explained in [ARCHITECTURE.md](ARCHITECTURE.md).

## Deployment

Every push to `master` builds the app and deploys it to [hdwallet.online](https://hdwallet.online) with GitHub Pages, through the [Deploy](https://github.com/hdwallet-io/hdwallet-online/actions/workflows/deploy.yml) workflow. It can also be run by hand from the Actions tab.

The workflow builds with `npm run build`, copies `index.html` into `404.html` so links such as `/slip10-secp256k1/BTC` open the app, and adds the `CNAME` for the custom domain. HTTPS is GitHub's own certificate, with Enforce HTTPS on.

## Related projects

| Project | Language |
|:--|:--|
| [hdwallet.js](https://github.com/hdwallet-io/hdwallet.js) | TypeScript / JavaScript |
| [python-hdwallet](https://github.com/hdwallet-io/python-hdwallet) | Python |

## Donations

If you find this project valuable, you can support by donating to one of the addresses below.

<table>
  <tr>
    <td rowspan="3" align="center"><img src="https://raw.githubusercontent.com/meherett/meherett.github.io/refs/heads/master/public/png/donations/bitcoin.png" alt="Bitcoin donation QR code" width="110" style="min-width: 110px"></td>
    <th align="left" width="420">Bitcoin & Bitcoin Cash</th>
  </tr>
  <tr>
    <td>1ERyccKLgR58BCgCBjB9Gc7SFCuCpNF2jd</td>
  </tr>
  <tr>
    <td>BTC & BCH</td>
  </tr>
</table>

<table>
  <tr>
    <td rowspan="3" align="center"><img src="https://raw.githubusercontent.com/meherett/meherett.github.io/refs/heads/master/public/png/donations/evm.png" alt="EVM-Chains donation QR code" width="110" style="min-width: 110px"></td>
    <th align="left" width="420">Ethereum, BNB Chain, Polygon, ...</th>
  </tr>
  <tr>
    <td>0x95588Af254B66f766Ce79fCC2F3aA92A77C89f1c</td>
  </tr>
  <tr>
    <td>ETH, BNB, POL, USDT, USDC, ...</td>
  </tr>
</table>

## License

Distributed under the [MIT](https://github.com/hdwallet-io/hdwallet-online/blob/master/LICENSE) license. See `LICENSE` for more information.
