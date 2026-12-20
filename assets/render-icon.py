"""Rasterize icon.svg to the 180x180 PNG the plugin market requires.

The source SVG is simple geometry, so redraw it at 4x and downscale instead of
pulling in an SVG renderer.
"""
from PIL import Image, ImageDraw

S = 180
SS = 4                      # supersample factor
U = S * SS / 64             # SVG unit -> pixel

def px(v):
    return v * U

img = Image.new("RGBA", (S * SS, S * SS), (0, 0, 0, 0))
d = ImageDraw.Draw(img)

# <rect x=4 y=10 w=56 h=44 rx=8 fill=#4D6BFE>
d.rounded_rectangle(
    [px(4), px(10), px(4 + 56), px(10 + 44)],
    radius=px(8), fill=(0x4D, 0x6B, 0xFE, 255),
)
# <rect x=11 y=17 w=42 h=30 rx=4 fill=#0E1424>
d.rounded_rectangle(
    [px(11), px(17), px(11 + 42), px(17 + 30)],
    radius=px(4), fill=(0x0E, 0x14, 0x24, 255),
)
# <path d="M28 25 v14 l11-7 z" fill=#fff>
d.polygon([(px(28), px(25)), (px(28), px(39)), (px(39), px(32))], fill=(255, 255, 255, 255))
# <circle cx=19 cy=24 r=2.2 fill=#7CE0B0>
r = px(2.2)
d.ellipse([px(19) - r, px(24) - r, px(19) + r, px(24) + r], fill=(0x7C, 0xE0, 0xB0, 255))

img = img.resize((S, S), Image.LANCZOS)
img.save(r"D:\deepseekhanesspace\dsh-universal-preview\assets\icon-180.png")
print("saved", img.size)
