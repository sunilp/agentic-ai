"""Cut the drawn pieces of the walk out of the flat colour they were painted on."""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter


def _edge(alpha, shrink, blur):
    """Pull the edge in a little, then soften it, so no rim of the old background shows."""
    return Image.fromarray((alpha * 255).astype('uint8')).filter(ImageFilter.MinFilter(shrink)).filter(ImageFilter.GaussianBlur(blur))


def from_blue(im, floor, warm, lift):
    """Columns and the vine were painted on flat blue. `floor` keeps wisteria from being read as background."""
    a = np.asarray(im.convert('RGB')).astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    blue = np.clip((b - np.maximum(r, g) - floor) / 110, 0, 1)
    out = a.copy()
    out[..., 2] = np.where(blue > 0, np.minimum(b, np.maximum(r, g) * warm + lift), b)
    alpha = np.asarray(_edge(1 - blue, 3, .6))
    cols = np.where((alpha > 40).sum(0) > 2)[0]
    return Image.fromarray(np.dstack([out, alpha]).clip(0, 255).astype('uint8'), 'RGBA').crop((cols[0], 0, cols[-1] + 1, a.shape[0]))


def column(im):
    return from_blue(im, 70, 1.08, 18)


def vine(im):
    return from_blue(im, 60, 1.05, 8)


def scene(im):
    """The seven small scenes sit on white. Clean the white and trim it."""
    a = np.asarray(im.convert('RGB')).astype(float)
    white = np.clip((a.min(-1) - 244) / 8, 0, 1)[..., None]
    a = a * (1 - white) + 255 * white
    drawn = a.min(-1) < 250
    ys, xs, pad = np.where(drawn.sum(1) > 3)[0], np.where(drawn.sum(0) > 3)[0], 10
    h, w = drawn.shape
    return Image.fromarray(a.astype('uint8')).crop((max(0, xs[0] - pad), max(0, ys[0] - pad), min(w, xs[-1] + pad), min(h, ys[-1] + pad)))


def coin(im):
    """A struck coin has an uneven edge, so find it by flooding in from the corners."""
    im = im.convert('RGB')
    flood = im.copy()
    for corner in ((0, 0), (im.width - 1, 0), (0, im.height - 1), (im.width - 1, im.height - 1)):
        ImageDraw.floodfill(flood, corner, (255, 0, 255), thresh=46)
    a = np.asarray(flood).astype(int)
    outside = (a[..., 0] == 255) & (a[..., 1] == 0) & (a[..., 2] == 255)
    alpha = _edge(~outside, 5, 1.1)
    out = im.convert('RGBA')
    out.putalpha(alpha)
    out = out.crop(alpha.point(lambda v: 255 if v > 30 else 0).getbbox())
    n = max(out.size)
    square = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    square.paste(out, ((n - out.width) // 2, (n - out.height) // 2))
    return square


def frame(im):
    """The stone frame, painted on flat blue outside and inside. Only its own edges are softened."""
    cut = from_blue(im, 60, 1.05, 8)
    rows = np.where((np.asarray(cut)[..., 3] > 40).sum(1) > 2)[0]
    return cut.crop((0, rows[0], cut.width, rows[-1] + 1))


def opening(im):
    """The clear rectangle in the middle of a cut frame: left, top, width and height, each as a share of the whole."""
    clear = np.asarray(im)[..., 3] < 128
    y, x = im.height // 2, im.width // 2
    across, down = np.where(~clear[y])[0], np.where(~clear[:, x])[0]
    left, right = across[across < x][-1] + 1, across[across > x][0]
    top, bottom = down[down < y][-1] + 1, down[down > y][0]
    return left / im.width, top / im.height, (right - left) / im.width, (bottom - top) / im.height
