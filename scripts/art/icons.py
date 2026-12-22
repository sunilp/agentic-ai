"""The coin as the site's icon, and the picture shown when the homepage is shared.

  uv run --no-project --with numpy --with pillow --with fonttools --with brotli python scripts/art/icons.py <art folder>
"""
import io
import pathlib
import sys

from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

import cut

ROOT = pathlib.Path(__file__).resolve().parents[2]
PUBLIC = ROOT / 'public'
INK, SKY = '#17301f', '#d3defb'


def marcellus(size):
    """Pillow cannot read woff2, so unpack the site's own font file in memory."""
    font = TTFont(ROOT / 'node_modules/@fontsource/marcellus/files/marcellus-latin-400-normal.woff2')
    font.flavor = None
    buf = io.BytesIO()
    font.save(buf)
    buf.seek(0)
    return ImageFont.truetype(buf, size)


def main(art):
    art = pathlib.Path(art)
    plain = cut.coin(Image.open(art / 'originals/coin-small.png'))  # one column and a vine, no lettering, for small sizes
    lettered = cut.coin(Image.open(art / 'originals/coin-front.png'))
    at = lambda im, n: im.resize((n, n), Image.LANCZOS)

    at(plain, 48).save(PUBLIC / 'favicon.png', optimize=True)
    touch = Image.new('RGB', (180, 180), SKY)
    coin = at(plain, 156)
    touch.paste(coin, (12, 12), coin)
    touch.save(PUBLIC / 'apple-touch-icon.png', optimize=True)
    at(lettered, 512).quantize(256, method=Image.Quantize.FASTOCTREE).save(PUBLIC / 'assets/logo.png', optimize=True)

    hall = Image.open(art / 'big/hall.png').convert('RGB')
    share = hall.resize((1200, 800), Image.LANCZOS).crop((0, 100, 1200, 730))
    draw = ImageDraw.Draw(share)
    coin = at(lettered, 150)
    share.paste(coin, (525, 34), coin)
    draw.text((600, 236), 'Agent Engineering Lab', font=marcellus(50), fill=INK, anchor='mm')
    draw.text((600, 284), 'Sunil Prakash', font=marcellus(28), fill=INK, anchor='mm')
    share.quantize(256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG).save(PUBLIC / 'og-default.png', optimize=True)


if __name__ == '__main__':
    main(sys.argv[1])
