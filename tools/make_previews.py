"""Small first-paint versions of the two satellite images.

The map opens on these, then main.js swaps in the untouched full-size ground.jpg and campus.jpg in the
background, so the final picture is exactly the same but the map shows sooner.
Run after fetch_tiles.py whenever those images change:  tools/.venv/Scripts/python tools/make_previews.py
"""
import os
from PIL import Image

DATA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "site", "data")
for name, width in (("ground", 1400), ("campus", 980)):
    im = Image.open(os.path.join(DATA, name + ".jpg"))
    size = (width, round(im.height * width / im.width))
    im.draft("RGB", size)   # decode at reduced size: far less memory
    out = os.path.join(DATA, name + "-small.webp")
    im.convert("RGB").resize(size, Image.LANCZOS).save(out, quality=72, method=6)
    print(out, size, os.path.getsize(out) // 1024, "KB")
