"""Make every picture of the walk, each small enough for a phone on mobile data.

  uv run --no-project --with numpy --with pillow python scripts/art/sizes.py <art folder> [name ...]

The art folder holds originals/ (as painted) and big/ (the nine paintings enlarged four times).
It is not in this repository. The limits are the ones src/lib/ruins-files.test.ts checks.
"""
import io
import pathlib
import sys
from concurrent.futures import ProcessPoolExecutor

from PIL import Image

import cut

OUT = pathlib.Path(__file__).resolve().parents[2] / 'public/assets/ruins'
PAINTINGS = {'hall': 'hall', 'celsus': 'celsus2', 'konark': 'konark2', 'ashoka': 'ashoka2', 'pont': 'pont2',
             'obelisk': 'obelisk2', 'barabar': 'barabar', 'nalanda': 'nalanda', 'avenue': 'avenue'}
WIDTHS = {1080: 120, 1536: 310, 2304: 430}  # pixels wide: most KB
# The avenue is thousands of small flowers. It is the last place on the walk, so it never weighs on the first view.
AVENUE = {1080: 210, 1536: 350, 2304: 580}
SCENES = ('candle', 'costume', 'door', 'arch', 'lisbon', 'gate', 'pebble')


def save(im, name, kb, best=86):
    """Best quality that fits. Below 70 the brushwork breaks up, so stop there and say so."""
    for quality in range(best, 69, -2):
        buf = io.BytesIO()
        im.save(buf, 'webp', quality=quality, method=6)
        if len(buf.getvalue()) <= kb * 1024:
            (OUT / f'{name}.webp').write_bytes(buf.getvalue())
            return f'{name} {im.width}x{im.height} {len(buf.getvalue()) // 1024} KB, quality {quality}'
    raise SystemExit(f'{name}: {len(buf.getvalue()) // 1024} KB at quality 70, over the {kb} KB limit')


def wide(im, w):
    return im if im.width == w else im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)


def make(job):
    art, kind, name = pathlib.Path(job[0]), job[1], job[2]
    painted = lambda n: Image.open(art / 'originals' / f'{n}.png')
    if kind == 'painting':
        big = Image.open(art / 'big' / f'{PAINTINGS[name]}.png').convert('RGB')
        return [save(wide(big, w), f'{name}-{w}', kb) for w, kb in (AVENUE if name == 'avenue' else WIDTHS).items()]
    if kind == 'column':
        im = cut.column(painted({'west': 'pillar', 'east': 'pillar2'}[name]))
        return [save(wide(im, 360), f'col-{name}-360', 60), save(wide(im, min(900, im.width)), f'col-{name}-900', 230)]
    if kind == 'scene':
        im = cut.scene(painted(f's-{name}'))
        im.thumbnail((1100, 1100), Image.LANCZOS)
        return [save(im, f'scene-{name}', 215, best=84)]
    if kind == 'coin':
        im = cut.coin(painted(f'coin-{name}'))
        return [save(wide(im, 132), f'coin-{name}-132', 12, best=90), save(wide(im, 400), f'coin-{name}-400', 70, best=88)]
    if name == 'vine':
        return [save(cut.vine(painted('vine')), 'vine', 215)]
    if kind == 'window':
        im = wide(cut.window(painted(f'window-{name}')), 1000)
        return [save(im, f'window-{name}-1000', 130, best=82), save(wide(im, 760), f'window-{name}-760', 80, best=80), '  for src/data/windows.ts: opening ' + ', '.join(f'{100 * n:.2f}' for n in cut.opening(im))]
    if name == 'slab':
        return [save(wide(painted('slab').convert('RGB'), 1200), 'slab', 80, best=84)]
    cover = Image.open(OUT.parent / 'images/book-cover.jpg').convert('RGB')
    return [save(wide(cover, 760), 'book', 215), save(wide(cover, 360), 'book-small', 60)]


if __name__ == '__main__':
    art, only = sys.argv[1], set(sys.argv[2:])
    OUT.mkdir(parents=True, exist_ok=True)
    jobs = [(art, 'painting', p) for p in PAINTINGS] + [(art, 'column', c) for c in ('west', 'east')] \
        + [(art, 'scene', s) for s in SCENES] + [(art, 'coin', c) for c in ('front', 'back')] + [(art, 'other', o) for o in ('vine', 'slab', 'book')] + [(art, 'window', w) for w in ('wall', 'balcony', 'facade')]
    unknown = only - {j[2] for j in jobs}
    if unknown:
        sys.exit(f'no picture called {", ".join(sorted(unknown))}')
    jobs = [j for j in jobs if not only or j[2] in only]
    failed = 0
    with ProcessPoolExecutor(4) as pool:
        for job in [pool.submit(make, j) for j in jobs]:
            try:
                print('\n'.join(job.result()))
            except SystemExit as e:
                failed += 1
                print('TOO BIG', e)
    sys.exit(1 if failed else 0)
