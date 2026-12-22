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
LEARNERS = ('student', 'maker', 'monk', 'pilgrim', 'traveller')  # as painted, from the left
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
        return [save(im, f'window-{name}-1000', 130, best=82), save(wide(im, 760), f'window-{name}-760', 80, best=80), '  for WALL in src/data/stairs.ts: opening ' + ', '.join(f'{100 * n:.2f}' for n in cut.opening(im))]
    shares = lambda pairs: ', '.join(f'{100 * n:.2f}' for n in pairs)
    if kind == 'surround':
        im = wide(cut.surround(painted(f'surround-{name}')), 680)
        return [save(im, f'surround-{name}-680', 58, best=82), save(wide(im, 440), f'surround-{name}-440', 30, best=82),
                f'  for src/data/stairs.ts: {im.width} x {im.height}, opening {shares(cut.clearing(im))}']
    if name == 'stair':
        wall = painted('stair-longwall')
        flight, pieces = wide(cut.flight(painted('stair-flight')), 1000), {'wall': cut.stair_wall(wall), 'top': cut.stair_top(wall, painted('stair-walltop'))}
        # A phone shows less than half of the width, so it gets only that part. These are the shares of the wall it starts at, and its shape.
        phone = lambda im, left, shape: im.crop((round(im.width * left), 0, round(im.width * left + im.height * shape), im.height))
        cuts = {'wall-phone': wide(phone(pieces['wall'], .3, 390 / 640), 515), 'top-phone': wide(phone(pieces['top'], .033, 390 / 768), 520),
                'wall-1000': wide(pieces['wall'], 1000), 'top-1000': wide(pieces['top'], 1000)}
        limits = {'wall-phone': 75, 'top-phone': 100, 'wall-1000': 135, 'top-1000': 190}
        return [save(im, f'stair-{n}', limits[n], best=78) for n, im in cuts.items()] \
            + [save(flight, 'stair-flight', 48), '  for src/data/stairs.ts: treads ' + ', '.join(f'[{shares(t)}]' for t in cut.treads(flight)),
               save(wide(cut.landing(painted('stair-landing')), 900), 'stair-landing', 20)]
    if name == 'learners':
        people = cut.learners(painted('stair-learners'))
        if len(people) != len(LEARNERS):
            raise SystemExit(f'learners: {len(people)} people found, not {len(LEARNERS)}')
        tallest = max(p.height for p in people)
        return [save(wide(p, round(p.width * 360 / tallest)), f'learner-{n}', 15) for n, p in zip(LEARNERS, people, strict=True)]
    if name == 'slab':
        slab = painted('slab').convert('RGB')
        return [save(wide(slab, 1200), 'slab', 80, best=84), save(wide(slab, 600), 'slab-600', 16, best=80)]
    cover = Image.open(OUT.parent / 'images/book-cover.jpg').convert('RGB')
    return [save(wide(cover, 760), 'book', 215), save(wide(cover, 360), 'book-small', 60)]


if __name__ == '__main__':
    art, only = sys.argv[1], set(sys.argv[2:])
    OUT.mkdir(parents=True, exist_ok=True)
    jobs = [(art, 'painting', p) for p in PAINTINGS] + [(art, 'column', c) for c in ('west', 'east')] \
        + [(art, 'scene', s) for s in SCENES] + [(art, 'coin', c) for c in ('front', 'back')] + [(art, 'other', o) for o in ('vine', 'slab', 'book', 'stair', 'learners')] \
        + [(art, 'window', 'wall')] + [(art, 'surround', s) for s in ('niche', 'balcony', 'temple')]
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
