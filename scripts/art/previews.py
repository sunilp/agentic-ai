"""Makes the soft preview of each painting: 36 by 24 pixels, small enough to sit inside the page.

    python3 scripts/art/previews.py

Needs cwebp. Writes src/data/painting-previews.ts.
"""
import base64
import pathlib
import re
import subprocess
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
names = re.findall(r"painting: '([\w-]+)'", (ROOT / 'src/data/places.ts').read_text())
lines = []
with tempfile.TemporaryDirectory() as tmp:
    for name in names:
        big = pathlib.Path(tmp) / f'{name}.png'
        small = pathlib.Path(tmp) / f'{name}.webp'
        subprocess.run(['dwebp', '-quiet', ROOT / f'public/assets/ruins/{name}-1080.webp', '-o', big], check=True)
        subprocess.run(['cwebp', '-quiet', '-q', '45', '-m', '6', '-resize', '36', '24', big, '-o', small], check=True)
        lines.append(f"  {name}: 'data:image/webp;base64,{base64.b64encode(small.read_bytes()).decode()}',")
(ROOT / 'src/data/painting-previews.ts').write_text(
    '/** Each painting at 36 by 24 pixels, shown until the real one has loaded. Made by scripts/art/previews.py. */\n'
    'export const PREVIEWS: Record<string, string> = {\n' + '\n'.join(lines) + '\n};\n')
print(max(map(len, lines)), 'characters at most,', sum(map(len, lines)), 'in all')
