# makes assets/galaxy.jpg (the background)
# not a real photo, just a fake spiral galaxy built from noise
#
#   pip install numpy pillow
#   python tools/make_galaxy.py

import numpy as np
from PIL import Image, ImageFilter

rng = np.random.default_rng(3)

W, H = 1600, 2400
cx, cy = W * 0.5, H * 0.22  # galaxy sits in the top part of the image

Y, X = np.mgrid[0:H, 0:W].astype(np.float32)

# rotate + squash so it looks tilted
ang = np.radians(30)
dx, dy = X - cx, Y - cy
xr = dx * np.cos(ang) - dy * np.sin(ang)
yr = dx * np.sin(ang) + dy * np.cos(ang)
tilt = 0.40
size = 760.0
x = xr / size
y = yr / (size * tilt)
r = np.sqrt(x * x + y * y) + 1e-4
phi = np.arctan2(y, x)


def noise(blur, amp=1):
    n = rng.random((H // 4, W // 4)) * 255
    im = Image.fromarray(n.astype(np.uint8)).filter(ImageFilter.GaussianBlur(blur))
    a = np.asarray(im.resize((W, H), Image.BICUBIC), np.float32) / 255
    return (a - a.mean()) / (a.std() + 1e-6) * amp


n1 = noise(2)
n2 = noise(6)
n3 = noise(1)

# two log-spiral arms
pitch = np.radians(15)
phase = phi - np.log(r) / np.tan(pitch) + 0.22 * n2
arm = ((np.cos(2 * phase) + 1) / 2) ** 3
dust = ((np.cos(2 * phase + 1.1) + 1) / 2) ** 10

disk = np.exp(-r / 0.36) * np.clip((1.15 - r) / 0.5, 0, 1) ** 2
core = np.exp(-(r / 0.07) ** 2) * 4 + np.exp(-(r / 0.2) ** 2) * 1.2

arms = disk * (0.25 + 1.1 * arm) * (1 + 0.35 * n1)
arms *= 1 - 0.7 * dust * np.clip(1 - r * 0.6, 0, 1) * (r > 0.08)
clumps = np.clip(n3 - 1.6, 0, None) * arm * disk * 2.2  # pink star forming spots

blue = np.array([0.42, 0.45, 1.0])
purple = np.array([0.7, 0.45, 1.0])
k = np.clip(0.5 + 0.5 * n2, 0, 1)[..., None]

img = np.zeros((H, W, 3), np.float32)
img += arms[..., None] * (blue * (1 - k) + purple * k) * 2.4
img += core[..., None] * np.array([1.0, 0.88, 0.95])
img += clumps[..., None] * np.array([1.0, 0.45, 0.85])
img += (np.exp(-r / 0.9) * 0.06)[..., None] * np.array([0.35, 0.3, 0.8])

# stars everywhere + extra ones inside the disk
stars = np.zeros((H, W), np.float32)
n = 14000
stars[rng.integers(0, H, n), rng.integers(0, W, n)] = rng.random(n) ** 6 * 3
weights = (disk * (0.4 + arm)).ravel()
idx = rng.choice(H * W, 6000, p=weights / weights.sum())
stars.ravel()[idx] += rng.random(6000) ** 3 * 2

star_img = Image.fromarray(np.clip(stars * 140, 0, 255).astype(np.uint8))
glow = np.asarray(star_img.filter(ImageFilter.GaussianBlur(1.2)), np.float32) / 255 * 2.2 + stars * 0.6
img += glow[..., None] * np.array([0.85, 0.85, 1.0])

# simple tonemap
img = 1 - np.exp(-img * 1.4)
img = np.clip(img, 0, 1) ** 1.05

Image.fromarray((img * 255).astype(np.uint8)).save('galaxy.jpg', quality=86)
print('saved galaxy.jpg')
