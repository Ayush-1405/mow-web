# Mood Design Studio — the office drawing style (from the Owner's reference video)

**Date:** 2026-12-01. **Source:**
- a 9-second screen recording of AutoCAD 2023 with one of the company drawings open (Sample 3, an interior elevation), with a
  linear dimension being placed;
- the same drawing's DWG file, which holds the exact settings behind what the video shows.

The recording and the drawing stay in `design-samples/` and are never committed.

The Owner asked for "that kind of thing in this system for font and styles and lines". The agreed order:
1. import faithfully;
2. the office standard (dimension style, layer template, line look);
3. text styles and fonts.

## What the office drawings use (read from the DWG, not guessed from pixels)

| Element | Office setting |
|---|---|
| **Dimensions** | On layer `dim` (red, ACI 1). Dimension and extension lines are **dashed** (the file's `DASH` linetype, 0.25" dash / 0.1" gap) and thin (0.10 mm). Ends are **filled dots** (`_Dot`); a few use architectural ticks (`_ArchTick`). |
| Dimension text | Style "canadra" (the Candara font), **3" high**, red, centred above the line. |
| Dimension numbers | **Inches only with ½" fractions**, e.g. `144"`, `81 1/2"` (stacked ½ in AutoCAD); one style in feet-inches (`8'-6"`, `2'-0 1/2"`); a metric drawing in mm with one decimal (`1250.0`). |
| Notes | Multileaders, text 2.5", arrow 2", landing gap 1/16". The leader lines are **curved** (spline leaders). |
| Room / part labels | Magenta (ACI 6) on layers `TEXT` / `a-pl-text`; room names in Times. |
| Layer colours | Walls dark grey (ACI 250, with grey wall hatch ACI 8); furniture and lights orange (ACI 30); dimensions red (1); text magenta (6). |
| Hatches | Herringbone `AR-HBONE` on the arch; solid fills for walls. |
| Fonts in the drawing | 37 text styles (many come from blocks copied from other drawings). The main ones: Candara (dimensions, notes), Times (room names), Arial (title block), Century Gothic, Humanist 521. |

## Piece 1 — faithful import (done 2026-12-01, branch `studio-dwg-fidelity`)

Plotted from the Studio, the same view as the video now shows:
- the curved "STIP LIGHT" leaders and the "light beige laminate frame" and "brown laqured glass" notes;
- the herringbone arch;
- dimensions reading `26 1/2"`, `21"`, `38"`, `88"` exactly as AutoCAD prints them;
- grey walls, orange shelf lines and magenta labels.

Before this, the notes and the arch pattern were missing, and `26 1/2"` read `261/2"`. See DXF_COMPATIBILITY_REPORT.md, "DWG import".

## Piece 2 — the office standard (done 2026-12-01, branch `studio-office-standard`)

| Video | Studio now |
|---|---|
| Dashed thin red dimension and extension lines | Dimension lines take the dimension's linetype and lineweight (office: dashed, 0.13 mm, layer `dim` red); dots stay solid |
| `81½"` with a stacked ½ | Stacked fractions on screen, in the PDF and in DXF (`81\S1/2;"`) |
| New dimensions in the office look | Office drawings and imported office drawings give new dimensions 3" text, 1.25" dots, ½" fractions stacked, dashed lines, on layer `dim` |
| The office layers | New drawings start from the office standard (inches); Layer manager › Add office layers; Dimension style › Use office standard |

Office layers (from the drawings): `0`, `WALL` 250 0.30 mm, `Furniture` 30 0.20, `wood` 26 0.18, `DOOR WINDOW` 5, `ELEVATION` 1,
`ELECTRIC POINT` 1 0.13, `PLUMBING` 3, `HATCH` 8, `dim` 1, `TEXT` 6 0.25, `TITLE BLOCK`, `Defpoints` (not plotted). The drawings
spell two of them `ELEIVATION 01` and `ELCTRIC POINT`; the standard uses the correct spelling.

## Still different from the video (piece 3)

| Difference | Piece |
|---|---|
| All text in one font (Helvetica in PDFs, Segoe UI / Arial on screen) | 3: text styles (STYLE) with fonts: Candara, Times, Arial…; PDF embeds the font (only where the font's licence allows embedding) |
| Notes (multileaders) have their own style in AutoCAD (2.5" text, 2" arrow) | 3: a leader / note style next to the text styles |
