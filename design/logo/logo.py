"""HDWallet logo: the HD wallet mark and the WALLET lettering.

Writes the logo files into public/ and refreshes the inline logo in the app header.
Run from the repository root:  python design/logo/logo.py

The mark is a wallet shaped like a D: a teal card tucked behind the top, an H on the
left, and the D's opening on the right with a clasp holding a key. Only its colors
change between themes; the header reads them from the --hd-logo-* theme tokens.
"""
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# Colors on dark backgrounds (the default)
BODY, CARD, INSIDE, TEXT = '#83B9FF', '#0C7B93', '#0B0F14', '#83B9FF'
# Colors on light backgrounds (the Paper Wallet theme)
LIGHT = {'body': '#2257D6', 'card': '#16378F', 'inside': '#FFFFFF', 'text': '#2257D6'}

MARK_VIEW = 'viewBox="-12 -24 488 488"'
LOGO_VIEW = 'viewBox="-12 -24 1526 488"'

# WALLET as centre lines, stroked 44 wide with round ends. A to T sit 40 units closer
# to the W than an even step, because the slants of W and A make an even gap look wide.
LETTERS = (
    'M500 129 552 366 602 200 652 366 704 129'                 # W
    'M734 366 792 129 850 366M758 282H826'                     # A
    'M920 129V366H996'                                         # L
    'M1066 129V366H1142'                                       # L
    'M1288 129H1212V366H1288M1212 247H1274'                    # E
    'M1358 129H1436M1397 129V366'                              # T
)
LETTERS_OFFSET = 42  # gap between the mark and the W


def mark(body=BODY, card=CARD, inside=INSIDE):
    """The HD wallet mark as SVG elements."""
    cut = f'fill="{inside}"'
    return (
        # Card tucked behind the wallet
        f'<rect x="40" y="0" width="330" height="150" rx="48" fill="{card}" transform="rotate(-6 205 75)"/>'
        # Wallet body, shaped like a D
        f'<path d="M36 55H270a193 193 0 0 1 0 386H36A36 36 0 0 1 0 405V91a36 36 0 0 1 36-36Z" fill="{body}"/>'
        # H: two stems and a crossbar
        f'<rect x="58" y="104" width="58" height="289" rx="16" {cut}/>'
        f'<rect x="168" y="104" width="58" height="289" rx="16" {cut}/>'
        f'<rect x="100" y="221" width="84" height="54" {cut}/>'
        # The D's opening; the clasp tab on its right side joins the curve with rounded corners
        '<path d="M266 104H260A144.4 144.4 0 0 1 394.8 196.2Q401.8 220.2 377.8 220.2H345.5'
        'A27.7 27.7 0 0 0 345.5 275.6H377.8Q401.8 275.6 394.8 299.8A144.4 144.4 0 0 1 260 392.4'
        f'H266A14 14 0 0 1 252 378.4V118A14 14 0 0 1 266 104Z" {cut}/>'
        # The key held by the clasp
        f'<circle cx="352" cy="248" r="15" {cut}/>'
    )


def letters(paint):
    return (f'<path d="{LETTERS}" fill="none" {paint} stroke-width="44" '
            f'stroke-linecap="round" stroke-linejoin="round"/>')


def logo(body=BODY, card=CARD, inside=INSIDE, text=TEXT):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" {LOGO_VIEW} role="img" aria-label="HDWallet">'
            f'<title>HDWallet</title>{mark(body, card, inside)}'
            f'<g transform="translate({LETTERS_OFFSET} 0)">{letters(f"stroke={chr(34)}{text}{chr(34)}")}</g></svg>\n')


def mark_file():
    return (f'<svg xmlns="http://www.w3.org/2000/svg" {MARK_VIEW} role="img" aria-label="HDWallet">'
            f'<title>HDWallet</title>{mark()}</svg>\n')


def header_logo():
    """The logo for the app header, painted by the --hd-logo-* theme tokens."""
    svg = mark('@body@', '@card@', '@inside@')
    for token in ('body', 'card', 'inside'):
        svg = svg.replace(f'fill="@{token}@"', f'style="fill: var(--hd-logo-{token})"')
    text = 'style="stroke: var(--hd-logo-text)"'
    return (f'<svg class="svg-dash" xmlns="http://www.w3.org/2000/svg" {LOGO_VIEW} role="img" aria-label="HDWallet">'
            f'{svg}<g transform="translate({LETTERS_OFFSET} 0)">{letters(text)}</g></svg>')


def write(path, text):
    with open(os.path.join(ROOT, path), 'w', encoding='utf-8', newline='\n') as file:
        file.write(text)


if __name__ == '__main__':
    os.makedirs(os.path.join(ROOT, 'public', 'logo'), exist_ok=True)
    write('public/logo/hdwallet-logo-dark.svg', logo())
    write('public/logo/hdwallet-logo-light.svg', logo(**LIGHT))
    write('public/logo/hdwallet-mark.svg', mark_file())
    write('public/favicon.svg', mark_file())

    header = os.path.join(ROOT, 'src', 'app', 'main', 'dashboard', 'dashboard.html')
    html = open(header, encoding='utf-8', newline='').read()
    html, count = re.subn(r'<svg class="svg-dash".*?</svg>', lambda _: header_logo(), html, count=1, flags=re.S)
    assert count == 1, 'header logo not found in dashboard.html'
    open(header, 'w', encoding='utf-8', newline='').write(html)
    print('logo files written; header logo refreshed')
