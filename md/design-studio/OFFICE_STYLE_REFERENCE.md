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

## Still different from the video (pieces 2 and 3)

| Difference | Piece |
|---|---|
| Dimension lines drawn solid, not dashed | 2: the dimension style gets a line type (and line weight) |
| `81 1/2"` written flat, not with a stacked ½ | 2: stacked fractions in dimension text |
| New dimensions drawn in the Studio do not yet use the office style | 2: an "Office standard" dimension style + layer template for new drawings |
| All text in one font (Helvetica in PDFs, Segoe UI / Arial on screen) | 3: text styles (STYLE) with fonts: Candara, Times, Arial…; PDF embeds the font (only where the font's licence allows embedding) |
