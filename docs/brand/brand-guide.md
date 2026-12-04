# SR&C brand guide

How to use the Rise + Care (SR&C) logo, colours, type and photos on the website, the field app and
printed materials. SRCA owns all rights to the logo and brand (see [README.md](README.md#ownership-and-licensing)).

## Logo

| Version | When to use it | Files |
|---|---|---|
| **Full logo** (house + "RISE + CARE" + SR&C wordmark) | Wherever it can be shown at least 120 px or 3 cm wide: footer, sign-in screens, printed flyers, slides | `exports/{png,svg,pdf}/logo-full-*` |
| **Compact mark** (house + "RISE + CARE", no wordmark) | Small spaces: site header, admin bar, field app bar | `exports/{png,svg,pdf}/logo-mark-*` |
| **App icon / favicon** (house only, simplified) | Browser tab, phone home screen, PWA icon (16 to 512 px) | `public/img/brand/favicon-*.png`, `apple-touch-icon.png`, `public/field/icon-*.png` |

Each comes in three colourways: **colour** (flag blue, yellow and green), **one-colour black** (for
light paper and cheap black-and-white printers) and **one-colour white** (for dark backgrounds,
T-shirts, vehicle decals). File names say which background they are made for: `-light` files go on
light backgrounds and `-dark` files on dark ones.

Rules:
- Leave clear space around the logo of at least the height of the "+" in "RISE + CARE".
- Don't stretch, rotate, recolour, outline or add shadows. Don't place the colour logo on busy photos;
  use the white version on a dark overlay instead.
- For one-colour printing at local print shops, use the black (or white) PNG at 300 dpi.
- `exports/png/logo-mark-dark-color-hires.png` is the team's original high-resolution colour artwork
  (about 900 x 1000 px). The other colour exports are smaller web copies, so use the hi-res file for
  slides and the mono files for print.
- The SVG and PDF files wrap a bitmap (no vector master exists yet). For large-format print, have the
  mono source PNGs traced to vectors first.

## Colour palette

The flag colours are softened slightly so text on them passes WCAG 2.2 AA (4.5:1 for normal text,
3:1 for large text and graphics). Values live as tokens at the top of `public/css/styles.css`.

| Colour | Hex | Text on it | Contrast | Use for |
|---|---|---|---|---|
| Flag blue | `#1d5fa6` | White | 6.5:1 (AA) | Buttons, header accent, focus rings, Education pillar |
| Flag yellow | `#e8c547` | Black | 12.5:1 (AAA) | Highlights, the stripe motif, Clean water & shelter accents. Never white text on yellow (1.7:1) |
| Flag green | `#2f6e45` | White | 6.1:1 (AA) | Success messages, Job creation pillar |
| Link blue | `#1a5596` | on white | 7.5:1 (AAA) | Text links on light backgrounds |
| Ink | `#111111` | on white | 18.9:1 | Body text |
| Muted grey | `#4d4f53` | on white | 8.2:1 | Captions, dates, secondary text |
| Page background | `#f6f8fb` | Black | 19.7:1 | Light-theme page background |

A dark theme uses the same brand colours with light text; its tokens are in `:root[data-theme="dark"]`.
Contrast ratios are calculated with the WCAG relative-luminance formula.

## Typography (free web fonts)

| Role | Font | Licence | Why |
|---|---|---|---|
| Headings | **DejaVu Sans Bold** (subset to Latin, about 23 KB) | DejaVu Fonts licence (free, permissive) | Matches the logo's lettering; very readable at small sizes on low-cost screens |
| Body text | **Lora** 400, 400 italic, 600, 700 | SIL Open Font License 1.1 (Google Fonts, via Fontsource) | Warm, readable serif for stories and long text |

Both are self-hosted in `public/fonts/` as WOFF2 (about 87 KB in total, cached for 7 days), so pages
make no third-party font requests. In Word or Google Docs, use DejaVu Sans (or Arial) for headings and
Lora (or Georgia) for body text.

## Photo style

- **Real people, real work:** SR&C crews building, families at their new WASH station, staff in the
  field. No stock photos.
- **Dignity first:** show people as capable partners, not as objects of pity. No photos of people in
  distress. Ask before photographing, and show the photo to the person.
- **Consent is required:** every person shown must have a consent record in the field app (a guardian's
  consent for children). Withdrawn consent removes the photo from the public site at once.
- **Children:** avoid close-ups of children unless a guardian consented. When in doubt, photograph
  hands, tools and buildings.
- **Light and framing:** natural daylight, eye level, landscape for the website hero, a clear subject.
- **Small files:** the field app shrinks photos to about 1024 px and 150 KB before upload. For the
  website, export WebP at 1100 px wide or less.
- **Alt text:** describe what matters in one sentence ("A finished water tank and its crew").

## Cultural fit

The house shape stands for the families and homes SR&C serves. The flag colours and five stars honour
the Solomon Islands and its provinces, used respectfully inside the house rather than as decoration.
Before using new imagery or local language, check it with SR&C's Honiara team.
