# Mood Design Studio — Geometry engine specification (Phase 2)

Source: `frontend/src/studio/core/geom.js`, `entities.js`, `units.js`, `coords.js`, `snap.js`. Tests: `frontend/tests/studio_*.test.mjs`.

## Units and precision
- Canonical unit: millimetre. 1 in = 25.4 mm, 1 ft = 304.8 mm, 1 m = 1000 mm (exact constants).
- Numbers are IEEE-754 doubles (≈ 15–16 significant digits): 1 µm resolution is kept for coordinates up to ~10⁹ mm.
- Display precision is a view setting only (`formatLength`); stored geometry is never rounded.
- Areas: mm² ÷ 10⁶ = m²; volumes mm³ ÷ 10⁹ = m³. Architectural display rounds to 1/2…1/64 inch for display only.
- Input limit ±10⁹ mm (1,000 km) — larger values are refused.

## Tolerances (explicit, per purpose)
| Name | Value | Used for |
|---|---|---|
| `coincident` | 1e-6 mm | same point; collinear overlap tests; tangent circles |
| `zeroLength` | 1e-6 mm | degenerate segments/radii are refused |
| `parallel` | 1e-12 (relative: `|r×s| ≤ 1e-12·|r||s|`) | parallel / collinear segments |
| `onSegment` | 1e-7 (parameter) | inclusive segment ends for intersections |
| arc membership | 1e-9 rad | angle-in-arc tests |
| pick aperture | 6 px (converted to mm by the zoom) | picking |
| snap aperture | 12 px | object snaps |

## Algorithms
- Distance: `hypot(Δx, Δy[, Δz])`. Direction: `atan2(Δy, Δx)` (correct quadrants). Angles normalised to [0, 2π).
- Segment ∩ segment: parametric `p + t r = q + u s` via 2D cross products; parallel and collinear-overlap handled
  separately (overlap returns its two end points); zero-length inputs return none — never NaN.
- Segment ∩ circle: quadratic in t with a scaled discriminant tolerance (tangency returns one point).
- Circle ∩ circle: radical-line construction; coincident circles return none; tangency returns one point.
- 3-point circle: circumcentre with a relative collinearity test. 3-point arc: the middle point decides direction (CCW from start or from end).
- Arc bounding box: end points plus every axis quadrant inside the sweep (exact).
- Polygon area: shoelace (signed; CCW positive). Centroid: standard area-weighted formula. Holes: net area after validating
  each ring is simple and every hole vertex lies inside the outer ring. Self-intersection: pairwise non-adjacent edge test.
- Point in polygon: even–odd ray cast; boundary counts as inside.
- Transforms: 2D affine `[a b c d e f]`; rotation about a point, uniform scale about a point, mirror about a line, composition.
  Circles/arcs take the uniform scale factor; arcs are re-derived from transformed end points and swap ends when the
  transform mirrors (det < 0) so they stay on the mirrored path.
- Window selection: entity fully inside (exact bbox for arcs/circles, all vertices for lines/polylines).
  Crossing: inside, or any piece intersects a rectangle edge (segment/edge and arc/edge tests) — a circle that contains
  the rectangle without touching it is **not** selected.
- Snaps: candidates from entities within the aperture (plus circle/arc centres); intersections between nearby pairs;
  nearest only if nothing else; ties resolved by a fixed priority.
- Ortho: constrain to the horizontal or vertical through the base point (object snaps take precedence).

## Undo / redo
Each transaction records exact before/after copies of each object (netted per object) plus layer/setting changes.
Removed objects keep their draw-order position; undo merges them back in one pass (O(n + k log k)). A failed transaction
rolls back completely.

## Known numeric limits
- Intersections near-tangent to within ~1e-9 relative may report one point instead of two.
- Snap/pick use bounding-box pre-filtering with a linear scan (measured fine to 50,000 objects; spatial index planned).
