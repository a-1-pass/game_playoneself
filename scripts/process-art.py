"""Prepare the locally generated TeleAI raster artwork for the browser.

The API can return JPEG bytes with a .png suffix. Every output below is
therefore decoded and explicitly re-encoded as a real PNG or WebP.
"""
from collections import deque
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"


def open_rgb(name):
    return Image.open(ASSETS / name).convert("RGB")


def cover(im, size, center=(0.5, 0.5)):
    return ImageOps.fit(im, size, Image.Resampling.LANCZOS, centering=center)


def edge_key(im, mode="green"):
    """Remove only background connected to an edge, never interior colours."""
    im = im.convert("RGB")
    im.thumbnail((560, 560), Image.Resampling.LANCZOS)
    a = np.asarray(im).astype(np.int16)
    r, g, b = a[:, :, 0], a[:, :, 1], a[:, :, 2]
    hi = np.maximum(np.maximum(r, g), b)
    lo = np.minimum(np.minimum(r, g), b)
    green = (g > 30) & (g > r * 1.12) & (g > b * 1.22) & ((g - lo) > 18)
    # The grid gutters are removed by the inset crop above. Only the green
    # studio background is keyed: including dark pixels would erase trousers,
    # ghosts and weapon outlines whose silhouettes touch those gutters.
    candidate = green
    h, w = candidate.shape
    seen = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if candidate[y, x] and not seen[y, x]:
                seen[y, x] = True
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if candidate[y, x] and not seen[y, x]:
                seen[y, x] = True
                q.append((x, y))
    while q:
        x, y = q.popleft()
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if not (0 <= nx < w and 0 <= ny < h) or not candidate[ny, nx] or seen[ny, nx]:
                continue
            # Generated backgrounds vary smoothly; subject boundaries do not.
            if np.max(np.abs(a[ny, nx] - a[y, x])) > 38:
                continue
            seen[ny, nx] = True
            q.append((nx, ny))
    if mode == "icon":
        # Enclosed regions (for example the inside of a whip loop) cannot be
        # reached from the edge, but their strong green is still background.
        seen |= candidate
    alpha = Image.fromarray(np.where(seen, 0, 255).astype(np.uint8), "L")
    # Feather only the outer pixel edge to suppress JPEG colour fringes.
    alpha = alpha.filter(ImageFilter.GaussianBlur(0.7))
    out = im.convert("RGBA")
    out.putalpha(alpha)
    return out


def trim_sprite(im, name, out_size=192, mode="dark", margin=0.055):
    im = edge_key(im, mode)
    box = im.getchannel("A").getbbox()
    if box:
        im = im.crop(box)
    side = int(max(im.size) * (1 + margin * 2))
    canvas = Image.new("RGBA", (side, side))
    canvas.alpha_composite(im, ((side - im.width) // 2, (side - im.height) // 2))
    canvas = canvas.resize((out_size, out_size), Image.Resampling.LANCZOS)
    canvas.save(ASSETS / "sprites" / f"{name}.png", optimize=True)


def main():
    for folder in ("maps", "sprites", "icons", "ui"):
        (ASSETS / folder).mkdir(exist_ok=True)

    # Full-arena artwork: no repeating tiles and no visible texture seams.
    for stage in ("forest", "crypt", "tundra"):
        center = (0.5, 0.38) if stage == "tundra" else (0.5, 0.5)
        cover(open_rgb(f"{stage}.png"), (1200, 800), center).save(
            ASSETS / "maps" / f"{stage}.webp", "WEBP", quality=86, method=6
        )

    title = cover(open_rgb("title-landscape.png"), (1200, 675), (0.5, 0.58))
    title.save(ASSETS / "ui" / "title.webp", "WEBP", quality=88, method=6)
    favicon = cover(open_rgb("player-source.png"), (192, 192), (0.5, 0.38))
    favicon.save(ASSETS / "ui" / "icon-192.png", "PNG", optimize=True)
    favicon.resize((512, 512), Image.Resampling.LANCZOS).save(
        ASSETS / "ui" / "icon-512.png", "PNG", optimize=True
    )
    social = cover(title, (1200, 630), (0.5, 0.5)).convert("RGBA")
    shade = Image.new("RGBA", social.size)
    ImageDraw.Draw(shade).rectangle((0, 390, 1200, 630), fill=(8, 18, 29, 205))
    social = Image.alpha_composite(social, shade)
    draw = ImageDraw.Draw(social)
    font_path = Path("C:/Windows/Fonts/msyhbd.ttc")
    if font_path.exists():
        title_font = ImageFont.truetype(str(font_path), 84)
        sub_font = ImageFont.truetype(str(font_path), 31)
        draw.text((56, 418), "幸存者", font=title_font, fill=(255, 235, 173, 255), stroke_width=2, stroke_fill=(42, 32, 43, 255))
        draw.text((61, 539), "整屏移动 · 自动迎敌 · 每次生存都有新构筑", font=sub_font, fill=(224, 241, 230, 255))
    social.convert("RGB").save(ASSETS / "ui" / "share.png", "PNG", optimize=True)

    trim_sprite(open_rgb("player-source.png"), "player", 256, "green")

    enemy_sheet = open_rgb("enemies-source.png")
    ew, eh = enemy_sheet.size
    enemy_names = ("bat", "zombie", "skeleton", "wolf", "mage", "ghost")
    for index, name in enumerate(enemy_names):
        col, row = index % 3, index // 3
        # Inset cuts exclude the generated sheet's dark grid gutters.
        box = (
            int(col * ew / 3 + ew * 0.052),
            int(row * eh / 2 + eh * 0.05),
            int((col + 1) * ew / 3 - ew * 0.052),
            int((row + 1) * eh / 2 - eh * 0.05),
        )
        trim_sprite(enemy_sheet.crop(box), name, 192, "green")

    icon_sheet = open_rgb("icons-source.png")
    iw, ih = icon_sheet.size
    icon_names = (
        "whip", "wand", "knife", "orbit",
        "mine", "garlic", "frost", "boomerang",
        "soul", "star-shield", "armor", "blaster",
        "heart", "boots", "might", "crystal",
    )
    for index, name in enumerate(icon_names):
        col, row = index % 4, index // 4
        box = (
            int(col * iw / 4 + iw * 0.013),
            int(row * ih / 4 + ih * 0.013),
            int((col + 1) * iw / 4 - iw * 0.013),
            int((row + 1) * ih / 4 - ih * 0.013),
        )
        trim_sprite(icon_sheet.crop(box), name, 128, "icon")

    # Small monochrome-style controls remain PNG, never emoji or SVG.
    for name in ("coin", "pause", "heart", "play", "settings", "star", "gem", "skill"):
        source = ASSETS / f"icon-{name}.png"
        if source.exists():
            with Image.open(source) as im:
                im.convert("RGBA").save(ASSETS / "icons" / f"ui-{name}.png", "PNG", optimize=True)


if __name__ == "__main__":
    main()
