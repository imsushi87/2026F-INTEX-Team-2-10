#!/usr/bin/env python3
"""
Regenerate the SRCA logo handoff exports in docs/brand/exports/.

    python3 docs/brand/scripts/export_logos.py      (run from the repo root)

Requires only Pillow (pip install Pillow) and the Python standard library.

IMPORTANT: these exports are RASTER-WRAPPED, not vector tracings.
Each SVG embeds the (trimmed) source bitmap as a base64 PNG inside an
<image> element, and each PDF places the same bitmap on a page sized to it,
with its alpha channel kept as a PDF soft mask (transparent background).
Scaling them beyond the source resolution will show pixels. See
docs/brand/README.md for details.
"""
import base64
import io
import os
import zlib

from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_SVG = os.path.join(ROOT, "docs/brand/exports/svg")
OUT_PDF = os.path.join(ROOT, "docs/brand/exports/pdf")

DPI = 300           # physical size written into the PDF / SVG
ALPHA_TRIM = 16     # pixels with alpha <= this count as empty when trimming
PAD = 0.02          # padding kept around the artwork, as a share of its longest side

# export name  ->  source file (relative to repo root)
SOURCES = {
    "logo-full-light-black": "docs/brand/source/logo-full-light-black.png",
    "logo-full-dark-white":  "docs/brand/source/logo-full-dark-white.png",
    "logo-mark-light-black": "docs/brand/source/logo-mark-light-black.png",
    "logo-mark-dark-white":  "docs/brand/source/logo-mark-dark-white.png",
    "logo-full-light-color": "public/img/brand/logo-full-light.webp",
    "logo-full-dark-color":  "public/img/brand/logo-full-dark.webp",
    "logo-mark-light-color": "public/img/brand/logo-mark-light.webp",
    "logo-mark-dark-color":  "public/img/brand/logo-mark-dark.webp",
}

TITLE = "Rise + Care (SR&C) logo"
NOTE = ("Raster-wrapped export: embeds a bitmap of the {src} source "
        "({w}x{h} px). Not a native vector drawing. (c) SRCA - all rights reserved.")


def trimmed(path):
    im = Image.open(path).convert("RGBA")
    mask = im.getchannel("A").point(lambda a: 255 if a > ALPHA_TRIM else 0)
    l, t, r, b = mask.getbbox() or (0, 0, im.width, im.height)
    pad = round(max(r - l, b - t) * PAD)
    box = (max(l - pad, 0), max(t - pad, 0), min(r + pad, im.width), min(b + pad, im.height))
    return im.crop(box)


def write_svg(im, name, note):
    buf = io.BytesIO()
    im.save(buf, "PNG", optimize=True)
    data = base64.b64encode(buf.getvalue()).decode("ascii")
    w, h = im.size
    win, hin = w / DPI, h / DPI
    svg = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        f'<!-- {note} -->\n'
        '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" '
        f'width="{win:.3f}in" height="{hin:.3f}in" viewBox="0 0 {w} {h}" role="img" '
        f'aria-labelledby="title">\n'
        f'  <title id="title">{TITLE.replace("&", "&amp;")}</title>\n'
        f'  <desc>{note.replace("&", "&amp;")}</desc>\n'
        f'  <image width="{w}" height="{h}" preserveAspectRatio="xMidYMid meet" '
        f'href="data:image/png;base64,{data}" xlink:href="data:image/png;base64,{data}"/>\n'
        '</svg>\n'
    )
    with open(os.path.join(OUT_SVG, name + ".svg"), "w", encoding="utf-8") as f:
        f.write(svg)


def pdf_str(s):
    return "(" + s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)") + ")"


def write_pdf(im, name, note):
    w, h = im.size
    pw, ph = w * 72 / DPI, h * 72 / DPI
    rgb = zlib.compress(im.convert("RGB").tobytes(), 9)
    alpha = zlib.compress(im.getchannel("A").tobytes(), 9)
    content = f"q {pw:.3f} 0 0 {ph:.3f} 0 0 cm /Im0 Do Q".encode()

    objs = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        (f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {pw:.3f} {ph:.3f}] "
         f"/Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>").encode(),
        b"<< /Length %d >>\nstream\n" % len(content) + content + b"\nendstream",
        (f"<< /Type /XObject /Subtype /Image /Width {w} /Height {h} /ColorSpace /DeviceRGB "
         f"/BitsPerComponent 8 /Filter /FlateDecode /SMask 6 0 R /Length {len(rgb)} >>\nstream\n"
         ).encode() + rgb + b"\nendstream",
        (f"<< /Type /XObject /Subtype /Image /Width {w} /Height {h} /ColorSpace /DeviceGray "
         f"/BitsPerComponent 8 /Filter /FlateDecode /Length {len(alpha)} >>\nstream\n"
         ).encode() + alpha + b"\nendstream",
        (f"<< /Title {pdf_str(TITLE + ' - ' + name)} /Author (SRCA) "
         f"/Subject {pdf_str(note)} /Producer (docs/brand/scripts/export_logos.py) >>").encode(),
    ]
    out = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = []
    for i, body in enumerate(objs, 1):
        offsets.append(len(out))
        out += b"%d 0 obj\n" % i + body + b"\nendobj\n"
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1)
    out += b"".join(b"%010d 00000 n \n" % o for o in offsets)
    out += b"trailer\n<< /Size %d /Root 1 0 R /Info 7 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, xref)
    with open(os.path.join(OUT_PDF, name + ".pdf"), "wb") as f:
        f.write(out)


def main():
    os.makedirs(OUT_SVG, exist_ok=True)
    os.makedirs(OUT_PDF, exist_ok=True)
    for name, rel in SOURCES.items():
        src = os.path.join(ROOT, rel)
        sw, sh = Image.open(src).size
        im = trimmed(src)
        note = NOTE.format(src=os.path.basename(rel), w=sw, h=sh)
        write_svg(im, name, note)
        write_pdf(im, name, note)
        print(f"{name:24s} <- {rel:46s} trimmed {im.width}x{im.height}px "
              f"= {im.width / DPI:.2f}x{im.height / DPI:.2f}in @ {DPI}dpi")


if __name__ == "__main__":
    main()
