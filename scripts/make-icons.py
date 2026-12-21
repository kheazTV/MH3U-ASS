#!/usr/bin/env python3
"""Generates PWA icons + favicon.svg: dark rounded square, orange helmet mark."""
from PIL import Image, ImageDraw
import os

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'icons')
os.makedirs(OUT, exist_ok=True)

BG = (20, 22, 26, 255)
ACCENT = (232, 134, 42, 255)
DARK = (232, 134, 42, 60)


def draw_icon(size: int, maskable: bool = False) -> Image.Image:
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    s = size
    if not maskable:
        # rounded square background
        r = int(s * 0.18)
        d.rounded_rectangle([0, 0, s - 1, s - 1], radius=r, fill=BG)
    else:
        d.rectangle([0, 0, s, s], fill=BG)
    # helmet: dome + visor notch + plume
    cx = s / 2
    pad = s * (0.30 if maskable else 0.22)
    w = s - 2 * pad
    top = pad * 0.95
    # dome
    d.ellipse([cx - w / 2, top, cx + w / 2, top + w * 0.78], fill=ACCENT)
    # lower face guard
    d.rounded_rectangle([cx - w / 2, top + w * 0.38, cx + w / 2, top + w * 0.72], radius=int(w * 0.10), fill=ACCENT)
    # visor cut (background color)
    d.rounded_rectangle(
        [cx - w * 0.30, top + w * 0.42, cx + w * 0.30, top + w * 0.56],
        radius=int(w * 0.05),
        fill=BG if not maskable else (20, 22, 26, 255),
    )
    # plume stripe
    d.rounded_rectangle(
        [cx - w * 0.045, top - w * 0.16, cx + w * 0.045, top + w * 0.16],
        radius=int(w * 0.04),
        fill=(240, 162, 79, 255),
    )
    return img


for name, size, maskable in [
    ('icon-192.png', 192, False),
    ('icon-512.png', 512, False),
    ('icon-maskable-512.png', 512, True),
]:
    draw_icon(size, maskable).save(os.path.join(OUT, name))
    print('wrote', name)

# favicon.svg — same mark as vector
svg = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<rect width="64" height="64" rx="12" fill="#14161a"/>
<circle cx="32" cy="30" r="19" fill="#e8862a"/>
<rect x="13" y="30" width="38" height="14" rx="4" fill="#e8862a"/>
<rect x="23" y="32" width="18" height="5" rx="2" fill="#14161a"/>
<rect x="30.7" y="6" width="2.6" height="9" rx="1.3" fill="#f0a24f"/>
</svg>'''
with open(os.path.join(os.path.dirname(__file__), '..', 'public', 'favicon.svg'), 'w') as f:
    f.write(svg)
print('wrote favicon.svg')
