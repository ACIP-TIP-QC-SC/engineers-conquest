"""Draws the app icons (an original gear-and-flag mark) as PNGs into public/icons/.

Run with: npm run icons   (needs Python 3 with Pillow)
"""
import math
import pathlib
import sys

from PIL import Image, ImageDraw

OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "public/icons")
BG = (43, 58, 47)
GEAR = (224, 164, 58)
FLAG = (216, 224, 208)


def draw(size: int) -> Image.Image:
    scale = 4  # draw large, then shrink, for smooth edges
    s = size * scale
    img = Image.new("RGB", (s, s), BG)
    d = ImageDraw.Draw(img)
    cx, cy = s / 2, s * 0.56
    r = s * 0.24
    tooth_w, tooth_h = s * 0.11, s * 0.13
    for i in range(8):
        a = i * math.pi / 4
        pts = []
        for dx, dy in ((-tooth_w / 2, 0), (tooth_w / 2, 0), (tooth_w / 2, -(r + tooth_h)), (-tooth_w / 2, -(r + tooth_h))):
            pts.append((cx + dx * math.cos(a) - dy * math.sin(a), cy + dx * math.sin(a) + dy * math.cos(a)))
        d.polygon(pts, fill=GEAR)
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=GEAR)
    hole = r * 0.45
    d.ellipse((cx - hole, cy - hole, cx + hole, cy + hole), fill=BG)
    pole_x = cx - s * 0.03
    d.rectangle((pole_x, s * 0.08, pole_x + s * 0.03, cy - hole), fill=FLAG)
    d.polygon([(pole_x + s * 0.03, s * 0.08), (pole_x + s * 0.22, s * 0.14), (pole_x + s * 0.03, s * 0.20)], fill=FLAG)
    return img.resize((size, size), Image.LANCZOS)


OUT.mkdir(parents=True, exist_ok=True)
for name, size in (("icon-192.png", 192), ("icon-512.png", 512), ("apple-touch-icon.png", 180)):
    draw(size).save(OUT / name)
    print("wrote", OUT / name)
