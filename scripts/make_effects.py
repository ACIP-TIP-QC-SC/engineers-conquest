"""Makes src/render/pictures/effects.webp, the moving pictures of battle effects, from the free (CC0)
sprite sheets of PVFX Foundry by Studio Deimos. The sheets themselves are not in the repository: pass
the path of their "effects" folder. Needs Pillow and NumPy.

    python3 scripts/make_effects.py path/to/pvfx-foundry-thirteen-spritesheets/effects

The sheets are pixel art. Every frame is enlarged, its steps are melted into round shapes, and fine
grain is laid over it, so that it fits the game's lit models. One row of 16 cells is one effect.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

CELL = 128
FRAMES = 16
UP = 4
OUT = Path(__file__).resolve().parent.parent / 'src/render/pictures/effects.webp'

# Which sheet, its first and last frame (0..1 of its length), the grain, and how much
# softer the last frame is than the first (smoke). The order is that of the FLIP_ numbers in effects.ts.
ROWS = [
    ('explosions/big-explosion', 0.05, 0.66, 0.35, 1.9),
    ('explosions/barrel-explosion', 0.05, 0.66, 0.35, 1.9),
    ('scifi/mech-explosion', 0.05, 0.68, 0.35, 1.9),
    ('explosions/small-explosion', 0.06, 0.62, 0.35, 1.3),
    ('explosions/toxic-explosion', 0.06, 0.62, 0.35, 1.3),
    ('nature/acid-splash', 0.05, 0.85, 0.1, 0.4),
    ('lightning/static-burst', 0.1, 0.8, 0.0, 0.3),
    ('scifi/emp-pulse', 0.05, 0.85, 0.0, 0.5),
    ('scifi/muzzle-flash', 0.0, 0.5, 0.15, 0.6),
    ('fire/ground-flames', 0.0, 1.0, 0.2, 0.0),
    ('lightning/lightning-strike', 0.05, 0.75, 0.0, 0.2),
    ('explosions/shrapnel-blast', 0.05, 0.7, 0.35, 1.9),
]


def noise(rng, size):
    """Cloudy grain round 0, `size` dots square."""
    total = np.zeros((size, size), np.float32)
    for step, share in ((8, 0.3), (16, 0.35), (32, 0.35)):
        small = Image.fromarray((rng.random((step, step)) * 255).astype(np.uint8))
        total += (np.asarray(small.resize((size, size), Image.BICUBIC), np.float32) / 255 - 0.5) * share
    return total * 2


def frames(folder):
    note = json.loads((folder / 'manifest.json').read_text())
    sheet = Image.open(folder / 'sprite-sheet.png').convert('RGBA')
    w, h = note['source_size']
    across = sheet.width // w
    return [sheet.crop(((i % across) * w, (i // across) * h, (i % across + 1) * w, (i // across + 1) * h)) for i in range(len(note['frames']))]


def melt(frame, box, grain, soft):
    """One frame, cut to `box`, enlarged and smoothed into a cell; `soft` is the blur in dots of the sheet."""
    side = box[2] - box[0]
    cut = frame.crop(box).resize((side * UP, side * UP), Image.NEAREST)
    # With its colours multiplied by how much they cover, so that edges don't darken.
    px = np.asarray(cut, np.float32) / 255
    px = np.dstack([px[..., :3] * px[..., 3:], px[..., 3]])
    layers = []
    for k in range(4):
        layer = Image.fromarray((px[..., k] * 255).astype(np.uint8))
        # A middle value rounds the corners; a blur softens what is left.
        layer = layer.filter(ImageFilter.MedianFilter(2 * UP + 1)).filter(ImageFilter.GaussianBlur(UP * soft))
        layers.append(np.asarray(layer.resize((CELL - 4, CELL - 4), Image.LANCZOS), np.float32) / 255)
    a = np.clip(layers[3], 0, 1)
    rgb = np.dstack(layers[:3]) / np.maximum(a, 1e-3)[..., None]
    # Grain eats into the edges first and shades the inside.
    a = np.clip(a + grain * 0.9 * a * (1 - a) * 4, 0, 1)
    rgb = np.clip(rgb * (1 + grain[..., None]), 0, 1)
    cell = np.zeros((CELL, CELL, 4), np.uint8)
    cell[2:-2, 2:-2] = (np.dstack([rgb, a]) * 255).astype(np.uint8)
    return cell


def main():
    folder = Path(sys.argv[1])
    rng = np.random.default_rng(29)
    sheet = np.zeros((CELL * len(ROWS), CELL * FRAMES, 4), np.uint8)
    for row, (name, first, last, much, cloudy) in enumerate(ROWS):
        every = frames(folder / name / 'lit' / 'grid')
        top = len(every) - 1
        used = []
        for k in range(FRAMES):
            # Between two frames of the sheet: a mix of them.
            at = top * (first + (last - first) * k / (FRAMES - 1))
            here = min(top, int(at))
            used.append(Image.blend(every[here].convert('RGBa'), every[min(top, here + 1)].convert('RGBa'), at - here).convert('RGBA'))
        boxes = [f.getbbox() for f in used if f.getbbox()]
        x0, y0 = min(b[0] for b in boxes), min(b[1] for b in boxes)
        x1, y1 = max(b[2] for b in boxes), max(b[3] for b in boxes)
        side = max(x1 - x0, y1 - y0) + 2
        # Middle across; standing on the lower edge of the cell when it is wider than high.
        left = (x0 + x1 - side) // 2
        box = (left, y1 + 1 - side, left + side, y1 + 1)
        grain = noise(rng, CELL - 4) * much
        for k, f in enumerate(used):
            sheet[row * CELL:(row + 1) * CELL, k * CELL:(k + 1) * CELL] = melt(f, box, grain, 0.5 + cloudy * (k / (FRAMES - 1)) ** 2)
        print(name, 'cell covers', side, 'dots; bottom at', y1, 'of', used[0].height)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(sheet).save(OUT, quality=82, alpha_quality=85, method=6)
    print(OUT, OUT.stat().st_size, 'bytes')


main()
