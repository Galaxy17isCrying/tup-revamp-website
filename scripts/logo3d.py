from PIL import Image, ImageChops, ImageFilter
import numpy as np
src = Image.open('frontend/images/crest.png').convert('RGBA')
S, pad = 2, 24
face = Image.new('RGBA', (src.width*S+pad*4, src.height*S+pad*4))
face.paste(src.resize((src.width*S, src.height*S), Image.LANCZOS), (pad, pad))
a = np.array(face).astype(float)
alpha = a[..., 3] / 255
def blur(x, r): return np.array(Image.fromarray((x*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))) / 255
gold = ((a[..., 1] > 140) & (alpha > .5)).astype(float)          # gold parts sit higher than red
h = blur(alpha, 7)*14 + blur(gold, 3)*6                           # height map: rim bevel + emboss
gy, gx = np.gradient(h)
n = np.dstack([-gx, -gy, np.ones_like(h)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
L = np.array([-.5, -.65, .57]); L /= np.linalg.norm(L)
d = n @ L
shade = 1 + (d - L[2])*.75
spec = np.clip(d, 0, 1)**30 * .35 * (np.abs(gx)+np.abs(gy) > .05)
rgb = np.clip(a[..., :3]*shade[..., None] + spec[..., None]*255, 0, 255)
top = Image.fromarray(np.dstack([rgb, a[..., 3]]).astype(np.uint8))
out = Image.new('RGBA', face.size)
depth = 22
mask = top.getchannel('A')
shadow = Image.new('RGBA', face.size, (20, 0, 5, 0))
shadow.paste((20, 0, 5, 120), (depth+8, depth+14), mask)
out.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(14)))
for i in range(depth, 0, -1):                                     # extruded side, darker with depth
    t = 1 - i/depth
    side = Image.new('RGBA', face.size)
    side.paste((int(90+80*t), int(40+65*t), int(8+12*t), 255), (i//2, i), mask)
    out.alpha_composite(side)
out.alpha_composite(top)
out = out.crop(out.getbbox())
out.thumbnail((640, 640), Image.LANCZOS)
out.save('frontend/images/crest-3d.png', optimize=True)
print(out.size)
