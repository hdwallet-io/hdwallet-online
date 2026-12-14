"""Builds HDWallet Display and HDWallet UI as .woff2 fonts from the drawings in glyphs.py.

Run from the repository root:  python design/fonts/build.py
Needs: pip install fonttools skia-pathops brotli
"""
import os
import re
import sys

import pathops
from fontTools.fontBuilder import FontBuilder
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.pens.t2CharStringPen import T2CharStringPen
from fontTools.pens.transformPen import TransformPen
from fontTools.svgLib.path import parse_path

from glyphs import CAP, GAP, GLYPHS, KERNING, STROKE, UI_STROKE, UI_WIDE

UPM = 1000
BUILD_TIME = 3880828800  # 2026-12-13, in seconds since 1904 (the font epoch)
CAP_HEIGHT = 700
SCALE = CAP_HEIGHT / CAP  # grid units to font units

NAMES = {
    ' ': 'space', '.': 'period', ',': 'comma', ':': 'colon', '-': 'hyphen', '/': 'slash', "'": 'quotesingle',
    '(': 'parenleft', ')': 'parenright', '+': 'plus', '?': 'question', '!': 'exclam',
    '0': 'zero', '1': 'one', '2': 'two', '3': 'three', '4': 'four', '5': 'five', '6': 'six', '7': 'seven', '8': 'eight', '9': 'nine',
}


def glyph_name(char):
    return NAMES.get(char, char)


def outline(path_d, wide, stroke):
    """Strokes a centre-line drawing into a filled outline, in font units with y pointing up."""
    centre = pathops.Path()
    # Grid y points down from the cap line; fonts point up from the baseline
    pen = TransformPen(centre.getPen(), (wide * SCALE, 0, 0, -SCALE, stroke / 2 * SCALE, CAP_HEIGHT))
    # Dots are drawn as zero-length lines; give them a hair of length so the round caps make a dot
    path_d = re.sub(r'M(-?[\d.]+) (-?[\d.]+)V\2(?![\d.])', lambda m: f'M{m[1]} {m[2]}V{float(m[2]) + 0.5}', path_d)
    parse_path(path_d, pen)
    centre.stroke(stroke * SCALE, pathops.LineCap.ROUND_CAP, pathops.LineJoin.ROUND_JOIN, 4)
    # Round caps come out as conics, which fonts cannot store
    centre.convertConicsToQuads()
    centre.simplify()
    return centre


def build(family, style, wide, stroke, out):
    order = ['.notdef'] + [glyph_name(c) for c in GLYPHS]
    fb = FontBuilder(UPM, isTTF=False)
    fb.setupGlyphOrder(order)
    cmap = {}
    for char in GLYPHS:
        cmap[ord(char)] = glyph_name(char)
        if char.isalpha():
            cmap[ord(char.lower())] = glyph_name(char)  # lowercase input shows the same capitals
    fb.setupCharacterMap(cmap)

    charstrings, metrics = {}, {}
    notdef = T2CharStringPen(500, None)
    charstrings['.notdef'], metrics['.notdef'] = notdef.getCharString(), (500, 0)
    for char, (width, path_d) in GLYPHS.items():
        advance = round((width * wide + stroke + GAP) * SCALE)
        pen = T2CharStringPen(advance, None)
        if path_d:
            outline(path_d, wide, stroke).draw(pen)
        charstrings[glyph_name(char)] = pen.getCharString()
        metrics[glyph_name(char)] = (advance, 0)

    full_name = f'{family} {style}'
    fb.setupCFF(full_name.replace(' ', ''), {'FullName': full_name}, charstrings, {})
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=900, descent=-200)
    fb.setupNameTable({
        'familyName': family, 'styleName': style,
        'fullName': full_name, 'psName': f"{family.replace(' ', '')}-{style}", 'uniqueFontIdentifier': f'hdwallet-io: {full_name}',
        'copyright': 'Copyright © 2025-2026, Meheret Tesfaye Batu',
        'licenseDescription': 'MIT License', 'manufacturer': 'hdwallet-io',
    })
    fb.setupOS2(sTypoAscender=900, sTypoDescender=-200, sTypoLineGap=0, usWinAscent=1000, usWinDescent=300,
                sCapHeight=CAP_HEIGHT, sxHeight=CAP_HEIGHT, fsType=0)
    fb.setupPost()
    # A fixed date keeps rebuilds byte-identical
    fb.updateHead(created=BUILD_TIME, modified=BUILD_TIME)
    pairs = '\n'.join(f'    pos {glyph_name(a)} {glyph_name(b)} {round(v * wide * SCALE)};' for (a, b), v in KERNING.items())
    addOpenTypeFeaturesFromString(fb.font, f'feature kern {{\n{pairs}\n}} kern;\n')

    fb.font.flavor = 'woff2'
    path = os.path.join(out, f'{family.replace(" ", "")}-{style}.woff2')
    fb.save(path)
    return path


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'fonts')
    os.makedirs(out, exist_ok=True)
    print(build('HDWallet Display', 'Regular', 1.0, STROKE, out))
    print(build('HDWallet UI', 'Regular', UI_WIDE, UI_STROKE, out))
