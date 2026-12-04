# SRCA brand assets: Rise + Care (SR&C) logo

This folder holds the **brand and handoff deliverables** for `[BRAND-04]`.
It is **not** served by the web app. The live web/PWA app only uses the small
optimised files in `public/img/brand/` (see below). Nothing in `docs/` is
copied into the runtime bundle (Option A: runtime assets separate from
brand exports).

## Folder layout

```
public/img/brand/              RUNTIME: served at /img/brand/ by the website, admin and field PWA
  logo-full-light.webp           colour full logo, for light backgrounds   (425x480)
  logo-full-dark.webp            colour full logo, for dark backgrounds    (425x480)
  logo-mark-light.webp           colour mark, for light backgrounds        (142x160)
  logo-mark-dark.webp            colour mark, for dark backgrounds         (142x160)
  favicon-light.png / favicon-dark.png   64x64 browser tab icons
  apple-touch-icon.png           180x180 iOS home-screen icon
public/field/icon-192.png, icon-512.png  PWA manifest icons for the field app

docs/brand/                    HANDOFF: not served, not part of the app bundle
  README.md                      this file
  source/                        hi-res master PNGs (1283x1226, transparent)
    logo-full-light-black.png
    logo-full-dark-white.png
    logo-mark-light-black.png
    logo-mark-dark-white.png
  brand-guide.md                 logo use, palette with contrast ratios, fonts, photo style
  exports/
    png/                         9 PNG copies (8 variants + the hi-res colour mark from the team's original artwork)
    svg/                         8 SVG copies (one per logo variant, below)
    pdf/                         8 PDF copies (one per logo variant, below)
  scripts/export_logos.py        regenerates exports/ from the sources
```

## Naming convention

`logo-<type>-<background>[-<variant>].<ext>`

| Part | Values | Meaning |
|---|---|---|
| `<type>` | `logo-full-*` | Full logo: house + "RISE + CARE" + the **SR&C** wordmark |
|  | `logo-mark-*` | Mark (compact logo): house + "RISE + CARE", **no** SR&C wordmark |
| `<background>` | `*-light` | Made for **light** backgrounds |
|  | `*-dark` | Made for **dark** backgrounds |
| `<variant>` | `*-black` | Single-colour **black** artwork (from a black source PNG) |
|  | `*-white` | Single-colour **white** artwork (from a white source PNG) |
|  | `*-color` | Full-colour artwork (blue, yellow, green flag palette) |

The runtime `.webp` files leave out the variant suffix because they are all
colour (`logo-full-light.webp` = colour, light background).

> **Note on "mark":** no file is a symbol-only house with no text. Every
> variant includes the "RISE + CARE" arc. In this project, *mark* means the
> compact version without the "SR&C" wordmark, as used in the site header.

### Renames made when this folder was created

The original black/white PNGs had *full* and *mark* swapped compared with what
they show. They were renamed by content when moved out of `public/`:

| Old path | What it shows | New path |
|---|---|---|
| `public/img/brand/logo-mark-black.png` | has SR&C (full) | `docs/brand/source/logo-full-light-black.png` |
| `public/img/brand/logo-mark-white.png` | has SR&C (full) | `docs/brand/source/logo-full-dark-white.png` |
| `public/img/brand/logo-full-black.png` | no SR&C (mark) | `docs/brand/source/logo-mark-light-black.png` |
| `public/img/brand/logo-full-white.png` | no SR&C (mark) | `docs/brand/source/logo-mark-dark-white.png` |

No view, stylesheet or service worker referenced these four PNGs, so moving
them did not change the app.

## Deliverables (`exports/`)

| Export (`.svg` + `.pdf`) | Source | Source size | Print size @300 dpi | Notes |
|---|---|---|---|---|
| `logo-full-light-black` | `source/logo-full-light-black.png` | 1283x1226 | 3.0 x 3.4 in | Black, but stars, stripe and SR&C are **opaque white** fills, not cut-outs |
| `logo-full-dark-white` | `source/logo-full-dark-white.png` | 1283x1226 | 3.0 x 3.4 in | White with transparent cut-outs |
| `logo-mark-light-black` | `source/logo-mark-light-black.png` | 1283x1226 | 3.0 x 3.4 in | Black with transparent cut-outs; the source has a faint outline at the stripe ends |
| `logo-mark-dark-white` | `source/logo-mark-dark-white.png` | 1283x1226 | 3.0 x 3.4 in | White with transparent cut-outs |
| `logo-full-light-color` | `public/img/brand/logo-full-light.webp` | 425x480 | 1.4 x 1.6 in | **Low-res:** screen use only |
| `logo-full-dark-color` | `public/img/brand/logo-full-dark.webp` | 425x480 | 1.4 x 1.6 in | **Low-res:** screen use only |
| `logo-mark-light-color` | `public/img/brand/logo-mark-light.webp` | 142x160 | 0.5 x 0.5 in | **Very low-res:** not suitable for print |
| `logo-mark-dark-color` | `public/img/brand/logo-mark-dark.webp` | 142x160 | 0.5 x 0.5 in | **Very low-res:** not suitable for print |

### ⚠️ These SVG/PDF files are raster-wrapped, not native vectors

The only logo sources in the repo are bitmaps (PNG/WebP), and no vector
tracing tool (potrace, Inkscape, ImageMagick and so on) was available when
these were made. So:

- each **SVG** embeds the bitmap as a base64 PNG inside an `<image>` element;
- each **PDF** places the same bitmap on a page sized to it, with the alpha
  channel kept as a soft mask (transparent background).

They work as drop-in SVG/PDF files for slides, documents and web use at or
below the sizes above. They are **not** scalable vector artwork: enlarged
past the source resolution they will look pixelated, and they can't be
recoloured or edited path by path. Each file says this in its metadata
(SVG `<desc>`, PDF Subject).

Other notes:
- Exports are trimmed to the artwork with a 2% margin.
- White variants look blank on a white page or viewer background. That is
  expected (white art, transparent background); put them on a dark fill.

**For print or large-format use**, ask SRCA or the original designer for the
master vector file (AI/EPS/SVG/PDF). If that isn't available, have the mono
`source/` PNGs traced into vectors and add them here as `*-vector.svg`.

To regenerate after replacing a source file:

```sh
python3 docs/brand/scripts/export_logos.py   # needs Pillow
```

## Runtime vs. handoff: what is used where

| File | Live web/PWA app | `[BRAND-04]` handoff |
|---|---|---|
| `public/img/brand/logo-mark-{light,dark}.webp` | ✅ site header, admin top bar, field app bar (dark), precached by `views/field/sw.js` | source for `*-color` mark exports |
| `public/img/brand/logo-full-{light,dark}.webp` | ✅ footer (dark), admin login, field login; precached by the service worker | source for `*-color` full exports |
| `public/img/brand/favicon-{light,dark}.png`, `apple-touch-icon.png` | ✅ `views/partials/brand-head.ejs`, `views/field/app.ejs` | — |
| `public/field/icon-192.png`, `icon-512.png` | ✅ field PWA manifest / precache | — |
| `docs/brand/source/*.png` | ❌ not served | ✅ hi-res mono masters |
| `docs/brand/exports/svg/*.svg`, `exports/pdf/*.pdf` | ❌ not served | ✅ deliverables |

Rule of thumb: when adding a brand asset, only put it in `public/` if a page
actually references it. Print, PDF and archive copies go in `docs/brand/`.

## Ownership and licensing

**Logo and brand:** Per the project brief, **SRCA owns all rights** to the
Rise + Care / SR&C name, logo and brand identity, including every file in
this folder and in `public/img/brand/`. The development team uses them only
to build the SRCA project. Do not reuse, change or redistribute them without
SRCA's permission.

**Fonts and third-party assets:** record each one here before handoff.
Licences below are the publishers' usual terms. Check each against the
actual file source and add the licence text to the repo.

| Asset | Where used | Source | Licence | Status |
|---|---|---|---|---|
| Lora (400, 400 italic, 600, 700), `public/fonts/lora-*.woff2` | body and display text | Fontsource package of Google Fonts Lora (Latin subset) | SIL Open Font License 1.1 (expected) | ☐ confirm, add `OFL.txt` |
| DejaVu Sans Bold, `public/fonts/dejavu-sans-bold-latin.woff2` | display/headings | DejaVu Fonts project (Latin subset) | DejaVu Fonts License (Bitstream Vera-derived, permissive; expected) | ☐ confirm, add licence text |
| Flag-style colours/motif in the logo | logo artwork | SRCA logo design | Covered by SRCA ownership above | ☐ SRCA to confirm |
| _TODO: any icons, photos, illustrations_ | | | | ☐ |

Logo designer / original vector source: _TODO: record who created the logo and where the master file is kept._
