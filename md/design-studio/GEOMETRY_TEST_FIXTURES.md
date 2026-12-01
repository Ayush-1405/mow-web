# Mood Design Studio — Geometry test fixtures

The expected values come from the Owner's specification (§44) or are worked out by hand. They are never produced by the
code under test. Every row below is an automated test that was run on 2026-12-01.

## Spec §44 dataset — `frontend/tests/studio_math_dataset.test.mjs`

| # | Test | Input | Expected | How it is exercised | Result |
|---|---|---|---|---|---|
| 1 | Distance | (0,0)–(3000,4000) | 5000 mm | DIST command, printed value | PASS |
| 2 | Rectangle | 4200 × 3600 | 15.12 m², perimeter 15.6 m | RECTANG, then area and length | PASS (tolerance 1e-12 m²) |
| 3 | Units | 8 ft 6 in | 2590.8 mm | `8' 6"`, `8 ft 6 in`, `8 ft + 6 in`, `8ft6in` | PASS (1e-9) |
| 4 | Fraction | 3/4 in | 19.05 mm | `3/4"`, `3/4 in`, `0.75in` | PASS (1e-9; binary floating point gives 19.049999999999997) |
| 5 | Polar | (100,200), 1000, 90° | (100,1200) | typed `@1000<90` | PASS |
| 6 | Midpoint | (100,200), (500,600) | (300,400) | geometry | PASS (exact) |
| 7 | Intersection | crossing diagonals | (500,500) | geometry | PASS |
| 8 | Parallel | distinct parallel lines | no intersection | geometry (infinite lines) → "parallel" | PASS |
| 9 | Circle r 500 | | area 785398.163397, circumference 3141.592654 | CIRCLE | PASS (1e-6) |
| 10 | Arc r 1000, 90° | | 1570.796327 | ARC by centre | PASS (1e-6) |
| 11 | Polygon with hole | 5000 × 4000 − 1000 × 1000 | 19 m² | geometry, then HATCH clicked between two rectangles | PASS |
| 12 | Rotation | (1000,0) by 90° | (0,1000) | ROTATE | PASS (1e-9) |
| 13 | Fillet r 100 | perpendicular lines | radius 100, tangent | FILLET; centre 100 from each line; arc ends where the lines end | PASS |
| 14 | Chamfer 50/50 | perpendicular lines | (50,0), (0,50), diagonal 70.710678 | CHAMFER; walls stop at the cut | PASS |
| 15 | Box | 1000 × 500 × 2000 | 1 m³ | — | **TODO** (3D not built) |
| 16 | Plot | 5000 mm at 1:50 | 100 mm | `paperLength()` only | PASS (formula only; the PDF plot is not built) |
| 17 | Cabinet | 1800, 18 mm sides | 1764 mm | — | **TODO** (furniture rules) |
| 18 | Bays | 1800, 3 × 18 | 873 mm | — | **TODO** (furniture rules; the calculator does compute `(1800 - 3*18)/2` = 873) |
| 19 | Wall | 4000 × 2700 − 900 × 2100 | 8.91 m² | — | **TODO** (walls) |
| 20 | Mass | 0.018 m³ × 650 kg/m³ | 11.7 kg | — | **TODO** (materials) |

## Calculator (spec §15) — `frontend/tests/studio_calc_lengthen.test.mjs`

| Input | Expected | Note |
|---|---|---|
| `2400 - 2 * 18` | 2364 | plain number, in the drawing's unit |
| `(1800 - 3 * 18) / 2` | 873 | |
| `sqrt(3000² + 4000²)` | 5000 | |
| `8 ft + 6 in` | 2590.8 mm | |
| `2 * pi * 500` | 3141.592653589793 | |
| `2.4m * 3m` | 7.2 m² (dimension 2) | refused where a length is asked |
| `sqrt(7.2 m * 0.8 m)` | 2400 mm | √(mm²) gives mm |
| `-2^2`, `2^3^2` | −4, 512 | unary minus binds after power; power is right-associative |
| `sin(30)`, `atan2(1,1)` | 0.5, 45 | degrees |
| `8 ft + 6`, `1/0`, `sqrt(-4)`, `sqrt(2 m)`, `tan(90)`, `alert(1)`, 201 characters, nesting deeper than 40 | refused with a message | |

## LENGTHEN / CHAMFER (hand-worked)

- **Line 0→1000:**
  - DE 250 near the end → 1250.
  - DE −100 near the start → the start moves to 100.
  - P 50 → 575.
  - T 2000 → 2000.
  - DY to (3000,500) → the end is projected to x = 3000.
- **Arc r 1000, 0°→90°:**
  - +500π at the 90° end → ends at 180°.
  - Delta angle 45° at the start → starts at −45°.
  - Total angle 360° → refused.
- **Polyline, half-circle end segment (bulge 1, centre (1000,500), r 500):** +250π → the end moves to (500,500); length 1000 + 750π.
- **CHAMFER P 100/100 on a 1000 square:** area 1,000,000 − 4 × 5,000 = 980,000; perimeter 4·800 + 4·100√2.
- **CHAMFER A, 100 at 30° on a right angle:** second distance = 100·sin 30° / sin 60° = 100·tan 30° = 57.735.
