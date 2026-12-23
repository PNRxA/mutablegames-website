#!/usr/bin/env python3
"""Makes the fonts, pictures and icons in public/ from a checkout of the launcher.

    pip install pillow fonttools brotli
    tools/assets.py ../lily-launcher

The results are committed; this is only needed to change them. Prints the names of the fonts and the
measures of their stand-ins, both of which are in public/style.css.
"""
import hashlib
import io
import math
import shutil
import sys
from pathlib import Path

from fontTools.ttLib import TTFont
from PIL import Image

PUBLIC = Path(__file__).resolve().parent.parent / "public"
WEBP = {"format": "WEBP", "method": 6}
# In the order of games.toml. Pixel art is enlarged by whole pixels before the browser fits it in, so it stays crisp.
COVERS = ["coop-action-rpg", "tumblefire", "hearthmoor", "dassie-bay", "tusk-and-tide"]


def fonts(assets):
    out = PUBLIC / "fonts"
    for old in out.glob("*.woff2"):
        old.unlink()
    for name in ("Fraunces-SemiBold", "Nunito-Medium", "Nunito-ExtraBold"):
        font = TTFont(assets / f"fonts/{name}.ttf", recalcTimestamp=False)
        font.flavor = "woff2"
        data = io.BytesIO()
        font.save(data)
        # The hash in the name is what makes it safe to cache them for a year.
        digest = hashlib.sha256(data.getvalue()).hexdigest()[:8]
        file = out / f"{name.lower()}.{digest}.woff2"
        file.write_bytes(data.getvalue())
        em, hhea = font["head"].unitsPerEm, font["hhea"]
        text = "the quick brown fox jumps over the lazy dog and starts the games "
        width = sum(font["hmtx"][font.getBestCmap()[ord(c)]][0] for c in text) / len(text) / em
        print(file.name, f"width {width:.4f} ascent {hhea.ascent / em:.3f} descent {-hhea.descent / em:.3f}")
    for name in ("Fraunces", "Nunito"):
        shutil.copy(assets / f"fonts/{name}-OFL.txt", out)


def petal(angle, length, width):
    """The petals of tools/art.py in the launcher, as a path."""
    def at(t, side):
        x, y = width * math.sin(math.pi * t ** 0.8) ** 0.85 * side if 0 < t < 1 else 0, -length * t
        c, s = math.cos(angle), math.sin(angle)
        return f"{50 + 100 * (x * c - y * s):.1f} {74.5 + 100 * (x * s + y * c):.1f}"

    steps = [i / 14 for i in range(15)]
    points = [at(t, 1) for t in steps] + [at(t, -1) for t in reversed(steps[1:-1])]
    return "M" + "L".join(points) + "Z"


def lily():
    def hexed(c):
        return "#%02x%02x%02x" % c

    def pad(dy, fill):
        def edge(deg):
            a = math.radians(deg)
            return f"{50 + 43 * math.cos(a):.1f} {73 + dy + 17 * math.sin(a):.1f}"
        return f'<path fill="{fill}" d="M50 {73 + dy}L{edge(68)}A43 17 0 1 1 {edge(32)}Z"/>'

    rows = [
        ((-62, -38, 38, 62), 0.45, 0.092, (214, 92, 134), (238, 130, 164)),
        ((-20, 20), 0.54, 0.100, (226, 104, 144), (246, 152, 180)),
        ((0,), 0.58, 0.104, (240, 134, 166), (252, 188, 204)),
        ((-78, 78), 0.40, 0.080, (232, 118, 152), (250, 176, 196)),
        ((-49, 49), 0.42, 0.092, (240, 142, 170), (254, 204, 214)),
        ((-24, 24), 0.42, 0.094, (246, 164, 186), (255, 224, 226)),
        ((0,), 0.40, 0.094, (250, 186, 200), (255, 242, 234)),
    ]
    defs, petals = [], []
    for i, (angles, length, width, bottom, top) in enumerate(rows):
        for j, deg in enumerate(angles):
            a = math.radians(deg)
            tip = f'x2="{50 + 100 * length * math.sin(a):.1f}" y2="{74.5 - 100 * length * math.cos(a):.1f}"'
            defs.append(f'<linearGradient id="g{i}{j}" gradientUnits="userSpaceOnUse" x1="50" y1="74.5" {tip}>'
                        f'<stop stop-color="{hexed(bottom)}"/><stop offset="1" stop-color="{hexed(top)}"/></linearGradient>')
            petals.append(f'<path fill="url(#g{i}{j})" d="{petal(a, length, width)}"/>')
    veins = "".join(f"M50 73l{36 * math.cos(math.radians(d)):.1f} {14 * math.sin(math.radians(d)):.1f}" for d in (95, 130, 165, 375))
    return (f'<defs>{"".join(defs)}</defs>{pad(2.5, "#124a3a")}{pad(0, "#439666")}'
            f'<path stroke="#62b27c" stroke-width=".9" d="{veins}"/>'
            f'<g stroke="#b03e68" stroke-width=".7" stroke-linejoin="round">{"".join(petals)}</g>')


def pictures(launcher):
    out = PUBLIC / "img"
    svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="{}">{}</svg>\n'
    (out / "lily.svg").write_text(svg.format("4 13 92 82", lily()))
    (PUBLIC / "favicon.svg").write_text(svg.format("4 8 92 92", lily()))
    Image.open(launcher / "assets/icon.ico").resize((48, 48), Image.LANCZOS).save(PUBLIC / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    # iOS rounds the corners itself and paints what is transparent black.
    icon = Image.open(launcher / "assets/icon.png").convert("RGBA").crop((24, 24, 232, 232))
    tile = Image.new("RGBA", icon.size, (17, 62, 54, 255))
    tile.alpha_composite(icon)
    tile.convert("RGB").resize((180, 180), Image.LANCZOS).save(PUBLIC / "apple-touch-icon.png", optimize=True)

    for name in COVERS:
        source = next((launcher / "assets/covers").glob(f"{name}.*"))
        cover = Image.open(source).convert("RGB")
        if source.suffix == ".jpg":
            for width in (480, 960):
                cover.resize((width, width * 9 // 16), Image.LANCZOS).save(out / f"{name}-{width}.webp", quality=80, **WEBP)
        else:
            for scale in (1, 2):
                size = (cover.width * scale, cover.height * scale)
                cover.resize(size, Image.NEAREST).save(out / f"{name}-{size[0]}.webp", lossless=True, quality=100, **WEBP)

    shot = Image.open(launcher / "docs/library.png").convert("RGB")
    for width in (800, 1200, 1600):
        size = (width, round(width * shot.height / shot.width))
        small = shot.resize(size, Image.LANCZOS)
        small.save(out / f"library-{width}.avif", quality=62, speed=2)
        small.save(out / f"library-{width}.webp", quality=82, **WEBP)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    launcher = Path(sys.argv[1])
    fonts(launcher / "assets")
    pictures(launcher)
