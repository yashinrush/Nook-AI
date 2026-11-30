"""Draws the original sample art used by the README screenshots: seven
generic app icons for the dock and one album cover. No third-party logos.

python scripts/ui-smoke/make-assets.py
"""
import os
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets")
os.makedirs(OUT, exist_ok=True)
S = 256  # drawn at 2x, saved at 128


def tile(c1, c2):
    """Rounded square with a diagonal gradient."""
    img = Image.new("RGBA", (S, S))
    px = img.load()
    a, b = [int(c1[i:i + 2], 16) for i in (1, 3, 5)], [int(c2[i:i + 2], 16) for i in (1, 3, 5)]
    for y in range(S):
        for x in range(S):
            t = (x + y) / (2 * S)
            px[x, y] = tuple(int(a[k] * (1 - t) + b[k] * t) for k in range(3)) + (255,)
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([8, 8, S - 8, S - 8], radius=58, fill=255)
    out = Image.new("RGBA", (S, S))
    out.paste(img, (0, 0), mask)
    # soft top highlight
    hl = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(hl).rounded_rectangle([8, 8, S - 8, S // 2], radius=58, fill=(255, 255, 255, 28))
    return Image.alpha_composite(out, Image.composite(hl, Image.new("RGBA", (S, S)), mask))


W = (255, 255, 255, 245)


def files(d):
    d.rounded_rectangle([58, 84, 198, 182], 14, fill=W)
    d.rounded_rectangle([58, 70, 122, 98], 10, fill=W)


def browser(d):
    d.ellipse([62, 62, 194, 194], outline=W, width=12)
    d.ellipse([100, 62, 156, 194], outline=W, width=10)
    d.line([62, 128, 194, 128], fill=W, width=10)


def code(d):
    d.line([104, 84, 64, 128, 104, 172], fill=W, width=16, joint="curve")
    d.line([152, 84, 192, 128, 152, 172], fill=W, width=16, joint="curve")


def music(d):
    d.ellipse([70, 150, 116, 190], fill=W)
    d.ellipse([140, 132, 186, 172], fill=W)
    d.rectangle([104, 74, 116, 172], fill=W)
    d.rectangle([174, 58, 186, 154], fill=W)
    d.polygon([(104, 74), (186, 58), (186, 84), (104, 100)], fill=W)


def mail(d):
    d.rounded_rectangle([58, 82, 198, 176], 14, outline=W, width=12)
    d.line([62, 90, 128, 138, 194, 90], fill=W, width=12, joint="curve")


def photos(d):
    d.rounded_rectangle([58, 70, 198, 186], 16, outline=W, width=11)
    d.polygon([(72, 172), (118, 116), (150, 152), (166, 136), (186, 172)], fill=W)
    d.ellipse([150, 88, 176, 114], fill=W)


def terminal(d):
    d.line([74, 96, 112, 128, 74, 160], fill=W, width=14, joint="curve")
    d.line([126, 164, 182, 164], fill=W, width=14)


ICONS = {
    "files": ("#ffb347", "#ff7a1a", files),
    "browser": ("#5aa9ff", "#2f5bd8", browser),
    "code": ("#3fc0ff", "#1e6fd9", code),
    "music": ("#ff6b8b", "#d8325a", music),
    "mail": ("#6fd3ff", "#2a8de0", mail),
    "photos": ("#ffd166", "#f08a24", photos),
    "terminal": ("#3b3b44", "#16161b", terminal),
}

for name, (c1, c2, glyph) in ICONS.items():
    img = tile(c1, c2)
    glyph(ImageDraw.Draw(img))
    img.resize((128, 128), Image.LANCZOS).save(os.path.join(OUT, f"icon-{name}.png"))
    print("wrote", f"icon-{name}.png")

# Album cover: warm sunset over layered hills.
A = 512
cover = Image.new("RGB", (A, A))
px = cover.load()
for y in range(A):
    t = y / A
    for x in range(A):
        px[x, y] = (int(255 - 90 * t), int(170 - 120 * t), int(110 - 70 * t))
d = ImageDraw.Draw(cover)
glow = Image.new("RGBA", (A, A), (0, 0, 0, 0))
ImageDraw.Draw(glow).ellipse([176, 150, 336, 310], fill=(255, 240, 210, 255))
cover.paste(glow.filter(ImageFilter.GaussianBlur(6)), (0, 0), glow.filter(ImageFilter.GaussianBlur(6)))
for i, (col, base) in enumerate([((214, 92, 48), 300), ((160, 56, 30), 350), ((96, 30, 20), 410)]):
    pts = [(0, A)] + [(x, base + 28 * __import__("math").sin(x / (70 + i * 25) + i)) for x in range(0, A + 8, 8)] + [(A, A)]
    d.polygon(pts, fill=col)
cover.save(os.path.join(OUT, "album-cover.jpg"), quality=90)
print("wrote album-cover.jpg")
