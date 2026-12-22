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


def window(im):
    """A ruin on white with a flat blue window. The white stays, because the page multiplies it away; the blue is cut out."""
    a = np.asarray(im.convert('RGB')).astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    blue = np.clip((b - np.maximum(r, g) - 40) / 110, 0, 1)
    a[..., 2] = np.where(blue > 0, np.minimum(b, np.maximum(r, g)), b)
    white = np.clip((a.min(-1) - 244) / 8, 0, 1)[..., None]
    a = a * (1 - white) + 255 * white
    alpha = np.asarray(_edge(1 - blue, 3, .6))
    drawn = (a.min(-1) < 250) & (alpha > 128)
    ys, xs = np.where(drawn.sum(1) > 3)[0], np.where(drawn.sum(0) > 3)[0]
    return Image.fromarray(np.dstack([a, alpha]).clip(0, 255).astype('uint8'), 'RGBA').crop((xs[0], ys[0], xs[-1] + 1, ys[-1] + 1))


def opening(im):
    """The clear rectangle of a cut window: left, top, width and height, each as a share of the whole."""
    clear = np.asarray(im)[..., 3] < 128
    down, across = np.where(clear.mean(1) > .3)[0], np.where(clear.mean(0) > .3)[0]
    return across[0] / im.width, down[0] / im.height, len(across) / im.width, len(down) / im.height


def _piece(im):
    """One piece of the staircase, cut from flat blue and trimmed top and bottom as well."""
    im = from_blue(im, 60, 1.05, 8)
    rows = np.where((np.asarray(im)[..., 3] > 40).sum(1) > 2)[0]
    return im.crop((0, rows[0], im.width, rows[-1] + 1))


def _plants(c):
    """How much of each pixel is leaf or flower, from 0 to 1."""
    r, g = c[..., 0], c[..., 1]
    return np.clip(np.maximum(g - r * .86, np.where((r > 200) & (g > 170), 40, 0)) / 18, 0, 1)


def _quiet_brick(c):
    """The wall stands behind everything, so its red is quietened to old rose and sand."""
    grey = (c @ [.3, .59, .11])[..., None]
    return (grey + (c - grey) * .62) * .7 + np.array([232, 205, 186]) * .3


# One flight of the staircase is 907 wide and 590 high, and the ruined top rises 206 above the first.
FLIGHT, RISE = 590 / 907, 206 / 907


def stair_wall(im):
    """The wall behind one flight. A landing covers the join to the next one, so it need not repeat."""
    im = from_blue(im, 60, 1.05, 8)
    a = np.asarray(im).astype(float)
    a[..., :3] = _quiet_brick(a[..., :3])
    return Image.fromarray(a.clip(0, 255).astype('uint8'), 'RGBA').crop((0, 20, im.width, 20 + round(im.width * FLIGHT)))


def stair_top(wall, top):
    """The wall behind the first flight, with the ruined top above it. The two paintings run into each other lower down."""
    wall = from_blue(wall, 60, 1.05, 8)
    height = round(wall.width * (FLIGHT + RISE))
    wall = wall.crop((0, 6, wall.width, wall.height - 6))
    tall = Image.new('RGBA', (wall.width, height))  # the wall is not high enough, so it goes on upside down behind the ruined top
    tall.paste(wall.transpose(Image.FLIP_TOP_BOTTOM), (0, height - 2 * wall.height))
    tall.paste(wall, (0, height - wall.height))
    base = np.asarray(tall).astype(float)
    base[..., :3] = _quiet_brick(base[..., :3])
    top = _piece(top)
    top = top.resize((wall.width, round(top.height * wall.width / top.width)), Image.LANCZOS)
    over = np.zeros_like(base)
    a = np.asarray(top).astype(float)
    leaf = _plants(a[..., :3])
    a[..., :3] = _quiet_brick(a[..., :3]) * (1 - leaf[..., None]) + a[..., :3] * leaf[..., None]
    over[:top.height] = a
    plants = np.zeros(base.shape[:2])
    plants[:top.height] = np.asarray(Image.fromarray((leaf * 255).astype('uint8')).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MaxFilter(9))) / 255  # not single bright grains of sand
    y = np.arange(height)[:, None]
    gone = np.clip((y - top.height * .72) / (top.height * .22), 0, 1)  # 0 where the ruined top shows, 1 below it
    out = base.copy()
    out[..., :3] = over[..., :3] * (1 - gone[..., None]) + base[..., :3] * gone[..., None]
    # The sides are as broken as the wall below. Only a flower may hang over them.
    out[..., 3] = np.where(gone < 1, np.maximum(over[..., 3], 255 * gone) * np.maximum(base[..., 3] / 255, plants), base[..., 3])
    return Image.fromarray(out.clip(0, 255).astype('uint8'), 'RGBA')


def surround(im):
    """A carved window surround. The rows beside its opening are stretched until the opening is 16 to 9."""
    im = _piece(im)
    left, top, w, h = clearing(im)
    y, tall, m = round(top * im.height), round(h * im.height), 6
    want = round(w * im.width * 9 / 16) - 2 * m
    above, beside, below = (im.crop((0, a, im.width, b)) for a, b in ((0, y + m), (y + m, y + tall - m), (y + tall - m, im.height)))
    out = Image.new('RGBA', (im.width, above.height + want + below.height))
    out.paste(above, (0, 0))
    out.paste(beside.resize((im.width, want), Image.LANCZOS), (0, above.height))
    out.paste(below, (0, above.height + want))
    return out


def clearing(im):
    """The opening of a piece that has clear space outside it too, found from the middle outwards: left, top, width and height, as shares."""
    solid = np.asarray(im)[..., 3] >= 128
    x = im.width // 2
    edges = np.flatnonzero(np.diff(np.r_[True, solid[:, x], True].astype(int)))
    _, top, bottom = max((b - t, t, b) for t, b in zip(edges[::2], edges[1::2]) if t > 0 and b < im.height)
    row = solid[(top + bottom) // 2]
    left, right = x - np.argmax(row[:x][::-1]), x + np.argmax(row[x:])
    return left / im.width, top / im.height, (right - left) / im.width, (bottom - top) / im.height


def flight(im):
    return _piece(im)


def treads(im, steps=13):
    """Where a person can stand on a flight: the middle of each tread, from the top one down, as shares of the picture. Grass is not stood on."""
    a = np.asarray(im).astype(float)
    solid = (a[..., 3] > 128) & (a[..., 0] > a[..., 1] * 1.08)
    run = im.width / (steps + .25)
    return [(x / im.width, float(np.percentile([np.argmax(solid[:, c]) for c in range(int(x - run * .22), int(x + run * .22))], 70)) / im.height)
            for x in (run * (n + .62) for n in range(steps))]


def landing(im):
    return _piece(im)


def learners(im):
    """The people in the queue, one by one from the left, all to the same scale."""
    im = _piece(im)
    a = np.asarray(im)[..., 3] > 60
    edges = np.flatnonzero(np.diff(np.r_[0, a.any(0).astype(int), 0]))
    out = []
    for left, right in zip(edges[::2], edges[1::2]):
        if right - left < 60:
            continue
        rows = np.where(a[:, left:right].sum(1) > 2)[0]
        out.append(im.crop((left, rows[0], right, rows[-1] + 1)))
    return out
