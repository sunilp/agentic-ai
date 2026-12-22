"""Bring the site's older drawings into the ruins palette.

  uv run --no-project --with numpy --with pillow python scripts/art/recolour.py svg|pictures|all

svg       diagrams that use the old brick, changed in place. Running it twice changes nothing.
          Colours only: a sentence that names the old colour has to be changed by hand.
pictures  recoloured copies of the engravings, Signal banners and drawings in public/assets/recoloured/.
          Always made from the untouched original, which share pictures still use.
"""
import pathlib
import sys

import numpy as np
from PIL import Image

ASSETS = pathlib.Path(__file__).resolve().parents[2] / 'public/assets'

SWAPS = {
    '#9b4a3f': '#a30f58',  # brick to bougainvillea
    '#1a1a1a': '#17301f',
    '#6b6b6b': '#3f5246',
    '#e8e8e8': '#c9d5ea',
    '#fafaf8': '#eef3fd',
    '#f5ece9': '#f8e4ee',
}
# Photographs. Their colours are their own, so the copy is only a change of format.
PHOTOS: set[str] = set()


def rgb(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float)


def svgs():
    n = 0
    for f in sorted((ASSETS / 'diagrams').glob('*.svg')):
        s = f.read_text()
        if '#9b4a3f' not in s.lower():
            continue
        for old, new in SWAPS.items():
            s = s.replace(old, new).replace(old.upper(), new)
        f.write_text(s)
        n += 1
    print(f'{n} diagrams changed')


def recolour(im, paper='#eef3fd'):
    """Grey line work turns green-black, brick turns bougainvillea, and white paper turns to the page."""
    a = np.asarray(im.convert('RGB')).astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    red = np.clip(((r - (g + b) / 2) - 14) / 50, 0, 1)[..., None]
    light = (a @ [.3, .59, .11])[..., None]
    ink = rgb('#17301f') + (255 - rgb('#17301f')) * np.clip((light / 250 - .12) / .86, 0, 1)
    flower = rgb('#7d0a42') + (255 - rgb('#7d0a42')) * np.clip((light - 70) / 180, 0, 1) ** 1.15
    out = (ink * (1 - red) + flower * red) / 255 * rgb(paper)
    return Image.fromarray(out.clip(0, 255).astype('uint8'))


def pictures():
    done, small = 0, ASSETS / 'recoloured/small'  # for lists, where a picture is 148 pixels wide
    for f in sorted([*(ASSETS / 'spots').glob('*.png'), *(ASSETS / 'banners').glob('sg-*.png')]):
        to = ASSETS / 'recoloured' / f.parent.name / f'{f.stem}.webp'
        to.parent.mkdir(parents=True, exist_ok=True)
        im = Image.open(f)
        im = im.convert('RGB') if f.stem in PHOTOS else recolour(im)
        im.save(to, quality=84, method=6)
        small.mkdir(exist_ok=True)
        im.resize((360, round(im.height * 360 / im.width)), Image.LANCZOS).save(small / f'{f.stem}.webp', quality=82, method=6)
        done += 1
    # Drawings inside an article, at twice the width of the text. An article names the copy itself.
    drawings = ASSETS / 'recoloured/illustrations'
    drawings.mkdir(exist_ok=True)
    articles = ''.join(f.read_text() for f in (ASSETS.parents[1] / 'src/content').rglob('*.mdx'))
    for f in sorted((ASSETS / 'illustrations').glob('*.png')):
        if f'illustrations/{f.stem}.' not in articles:
            continue
        im = recolour(Image.open(f))
        im = im.resize((1400, round(im.height * 1400 / im.width)), Image.LANCZOS) if im.width > 1400 else im
        im.save(drawings / f'{f.stem}.webp', quality=80, method=6)
        done += 1
    print(f'{done} pictures made')


if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) == 2 else ''
    if what not in ('svg', 'pictures', 'all'):
        sys.exit('say svg, pictures or all')
    if what in ('svg', 'all'):
        svgs()
    if what in ('pictures', 'all'):
        pictures()
