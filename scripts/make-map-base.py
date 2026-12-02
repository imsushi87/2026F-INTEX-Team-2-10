"""Render a static Solomon Islands basemap (land/sea in OpenStreetMap colours) from the
GLOBE 1 km land mask, in Web Mercator, for the homepage Impact Map teaser."""
import math, sys
import numpy as np
from global_land_mask import globe
from PIL import Image, ImageFilter

W, H_OUT = 960, None
LON0, LON1, LAT0, LAT1 = 156.8, 162.4, -7.3, -11.0  # west, east, north, south

def my(lat):
    return math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))

y0, y1 = my(LAT0), my(LAT1)
x0, x1 = math.radians(LON0), math.radians(LON1)
H = round(W * (y0 - y1) / (x1 - x0))
S = 3  # supersample
w, h = W * S, H * S
xs = np.degrees(np.linspace(x0, x1, w))
ys = np.linspace(y0, y1, h)
lats = np.degrees(2 * np.arctan(np.exp(ys)) - math.pi / 2)
LON, LAT = np.meshgrid(xs, lats)
land = globe.is_land(LAT, LON).astype(np.uint8) * 255
mask = Image.fromarray(land, 'L').filter(ImageFilter.GaussianBlur(S * 1.2)).point(lambda v: 255 if v > 110 else 0)
mask = mask.filter(ImageFilter.GaussianBlur(S * 0.6))
sea = Image.new('RGB', (w, h), (170, 211, 223))      # OSM water #aad3df
landc = Image.new('RGB', (w, h), (242, 239, 233))    # OSM land #f2efe9
edge = mask.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(S))
shore = Image.new('RGB', (w, h), (150, 190, 205))
img = Image.composite(shore, sea, edge)
green = Image.new('RGB', (w, h), (205, 235, 176))    # OSM forest-ish tint inland
inner = mask.filter(ImageFilter.MinFilter(9))
landimg = Image.composite(green, landc, inner.point(lambda v: v * 0.55))
img = Image.composite(landimg, img, mask)
img = img.resize((W, H), Image.LANCZOS)
img.save(sys.argv[1], 'WEBP', quality=80, method=6)
print(W, H, LON0, LON1, LAT0, LAT1)
