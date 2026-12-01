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
| Dimension text | Style "canadra", **3" high**, red, centred above the line. Despite its name the style's font is **SSParis** (the family stored in the style's extended data; corrected 2026-12-01 — piece 1 had guessed Candara from the name). SSParis is not installed on the laptop used for testing. |
| Dimension numbers | **Inches only with ½" fractions**, e.g. `144"`, `81 1/2"` (stacked ½ in AutoCAD); one style in feet-inches (`8'-6"`, `2'-0 1/2"`); a metric drawing in mm with one decimal (`1250.0`). |
| Notes | Multileaders, text 2.5", arrow 2", landing gap 1/16". The leader lines are **curved** (spline leaders). |
| Room / part labels | Magenta (ACI 6) on layers `TEXT` / `a-pl-text`; room names in Times. |
| Layer colours | Walls dark grey (ACI 250, with grey wall hatch ACI 8); furniture and lights orange (ACI 30); dimensions red (1); text magenta (6). |
| Hatches | Herringbone `AR-HBONE` on the arch; solid fills for walls. |
| Fonts in the drawing | 37 text styles (many come from blocks copied from other drawings). Read from each style's extended data: dimensions "canadra" = SSParis; notes (multileaders) "candara" = Bahnschrift SemiLight Condensed (the narrow letters of "STIP LIGHT" and "light beige laminate frame" in the video); room names "Times" = Times New Roman; title block "ARIAL" = Arial; "Vishal" = Humanst521 Lt BT (in blocks); also Century Gothic. (The first version of this page said Candara for dimensions and notes, guessed from the style names; the fonts stored in the file say otherwise.) |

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

## Piece 3 — text styles and fonts (done 2026-12-01, branch `studio-text-styles`)

| Video | Studio now |
|---|---|
| Notes in a narrow font | Notes keep their style "candara"; "Bahnschrift SemiLight Condensed" is found on the computer as Bahnschrift weight 350, condensed, and drawn so (checked side by side with the video frame) |
| Dimension numbers in the "canadra" style | Kept; its font SSParis is not on the test laptop, so it is drawn in Arial and listed under "fonts this computer does not have" |
| Room names in Times | Times New Roman on screen; Times in the PDF |
| PDF | Arial → Helvetica, Times New Roman → Times (standard PDF fonts); other fonts embedded when the browser may read the font file and the font's licence (OS/2 fsType) allows it — Candara, Century Gothic, Swis721 do; Bahnschrift is a variable font and is not embedded (Helvetica at the same width instead) |

Office drawings started from the office standard get these styles (canadra, candara, Times, ARIAL, Century-Gothic) with the
same names, so they match the AutoCAD files.

## Still open

| Item | Needs |
|---|---|
| SSParis (dimension numbers) and Humanst521 Lt BT are not installed on this laptop | The Owner: install them (from the office PC) on the computers that use the Studio, or say which font to use instead |
| Multileader style details (2.5" text, 2" arrow, landing) are read per note, not as a named note style | Later: an MLEADERSTYLE-like note style |
