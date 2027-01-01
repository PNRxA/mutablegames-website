#!/usr/bin/env python3
"""Makes the fonts, pictures and icons in public/ from checkouts of the launcher and the games, all in one folder.

    pip install pillow fonttools brotli
    tools/assets.py ..                  # everything
    tools/assets.py .. covers games     # or only some of: fonts icons covers games

The results are committed; this is only needed to change them, and other versions of Pillow may pack the same
pictures a little differently. Prints the names of the fonts and the measures of their stand-ins, both of which
are in public/style.css.
"""
import hashlib
import io
import math
import shutil
import sys
from pathlib import Path

from fontTools.ttLib import TTFont
from PIL import Image, ImageChops

TOOLS = Path(__file__).resolve().parent
PUBLIC = TOOLS.parent / "public"
WEBP = {"format": "WEBP", "method": 6}
# The names of the pages in public/games/, and those of the games in games.toml, in its order.
GAMES = {
    "lanterns-below": "coop-action-rpg", "tumblefire": "tumblefire", "hearthmoor": "hearthmoor",
    "dassie-bay": "dassie-bay", "tusk-and-tide": "tusk-and-tide", "knellwake": "knellwake",
}
# The pictures on each game's page, from its own repository. "captured" are those in tools/captured/: see the README.
GALLERIES = {
    "lanterns-below": ("captured", "lanternrest-hub-town geode-hollow-fight old-fathom-raised-hand kilnwraith-party-fight falselight-party-fight dressing-room-hair"),
    "tumblefire": ("tumblefire/docs/screenshots", "hot-crossing card-pick chaos couch customise workshop"),
    "hearthmoor": ("hearthmoor/docs/images", "coastal-city winter-night building lobby"),
    "dassie-bay": ("dassie-bay/docs/images", "friends hot-springs baobab autumn sunken-garden long-plank"),
    "tusk-and-tide": ("tusk-and-tide/docs/screenshots", "lobby avalanche king-of-the-deep boneyard council story"),
    "knellwake": ("captured", "wheelbearer orchard graveyard old-harrow farm_lights farm_lane farm_fight pouring"),
}
# The part of a picture that is shown, where it is not all: left, top, right, bottom. Here without the bar at the foot.
CROPS = {("knellwake", "graveyard"): (240, 4, 1904, 940), ("knellwake", "old-harrow"): (240, 4, 1904, 940)}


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


def icons(launcher):
    svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="{}">{}</svg>\n'
    (PUBLIC / "img/lily.svg").write_text(svg.format("4 13 92 82", lily()))
    (PUBLIC / "favicon.svg").write_text(svg.format("4 8 92 92", lily()))
    Image.open(launcher / "assets/icon.ico").resize((48, 48), Image.LANCZOS).save(PUBLIC / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    # iOS rounds the corners itself and paints what is transparent black.
    icon = Image.open(launcher / "assets/icon.png").convert("RGBA").crop((24, 24, 232, 232))
    tile = Image.new("RGBA", icon.size, (17, 62, 54, 255))
    tile.alpha_composite(icon)
    tile.convert("RGB").resize((180, 180), Image.LANCZOS).save(PUBLIC / "apple-touch-icon.png", optimize=True)


def enlarged(picture, scale):
    """By whole pixels, before the browser fits it in, so that pixel art stays crisp."""
    return picture.resize((picture.width * scale, picture.height * scale), Image.NEAREST)


def pixels(picture, out, name):
    """Pixel art: as it was drawn, and twice and thrice as large, until it is at least 1280 wide."""
    for scale in range(1, -(-1280 // picture.width) + 1):
        large, file = enlarged(picture, scale), out / f"{name}-{picture.width * scale}.webp"
        large.save(file, lossless=True, quality=100, **WEBP)
        if file.stat().st_size > 256 * 1024:
            lossy(large, file, 90)


def lossy(picture, file, quality):
    """As good as it gets in 250 KB."""
    picture.save(file, quality=quality, **WEBP)
    while file.stat().st_size > 250_000:
        quality -= 4
        picture.save(file, quality=quality, **WEBP)


def painted(picture, out, name, widths, quality=80):
    """Everything that is not made of whole pixels."""
    for width in widths:
        small = picture.resize((width, width * 9 // 16), Image.LANCZOS) if width != picture.width else picture
        lossy(small, out / f"{name}-{width}.webp", quality)


def covers(launcher):
    for page, name in GAMES.items():
        source = next((launcher / "assets/covers").glob(f"{name}.*"))
        cover = Image.open(source).convert("RGB")
        # Not pixel for pixel: lossless would be far too heavy.
        if source.suffix == ".jpg" or cover.width == 960:
            painted(cover, PUBLIC / "img", name, (480, 960))
        else:
            pixels(cover, PUBLIC / "img", name)
        # For shared links. A JPEG, as not everything that shows them knows WebP.
        out = PUBLIC / "img" / page
        out.mkdir(exist_ok=True)
        wide = enlarged(cover, -(-1200 // cover.width)).resize((1200, 675), Image.LANCZOS)
        wide.crop((0, 22, 1200, 652)).save(out / "og.jpg", quality=88, optimize=True, progressive=True)


def games(checkouts):
    for page, (folder, names) in GALLERIES.items():
        out = PUBLIC / "img" / page
        out.mkdir(exist_ok=True)
        for name in names.split():
            source = next((TOOLS / "captured" / page if folder == "captured" else checkouts / folder).glob(f"{name}.*"))
            shot = Image.open(source).convert("RGB")
            shot = shot.crop(CROPS.get((page, name), (0, 0, *shot.size)))
            for scale in (2, 3):
                drawn = shot.resize((shot.width // scale, shot.height // scale), Image.NEAREST)
                if drawn.width * scale == shot.width and not ImageChops.difference(enlarged(drawn, scale), shot).getbbox():
                    pixels(drawn, out, name)
                    break
            else:  # its letters or lights are finer than its pixels
                painted(shot, out, name, (min(shot.width, 1280) // 2, min(shot.width, 1280)), 86)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    checkouts, parts = Path(sys.argv[1]), sys.argv[2:] or ["fonts", "icons", "covers", "games"]
    launcher = checkouts / "lily-launcher"
    for part in parts:
        {"fonts": lambda: fonts(launcher / "assets"), "icons": lambda: icons(launcher), "covers": lambda: covers(launcher),
         "games": lambda: games(checkouts)}[part]()
