// Mood Design Studio — Phase 8d: a full flat for the performance test (tests/studio_flat_perf.test.mjs, dev/e2e_flat_perf.mjs).
// A 3-bedroom flat 12 × 10 m (as typed commands): plastered brick outer walls 230, partitions 115, 9 rooms with floors and
// false ceilings, 10 doors, 8 windows, a column and a beam, furniture in every room, lights, fans, switches, sockets, AC
// points, wiring — and the same flat again on a second level (two storeys), so the model is about what a real project holds.
//
//   x: 0 … 12000, y: 0 … 10000 (centre lines)
//   BED 2 0–4000 × 0–5000 · BED 1 0–4000 × 5000–10000 · LIVING 4000–12000 × 0–5500 · BATH 1 4000–6000 × 5500–7000
//   BATH 2 6000–8500 × 5500–7000 · MASTER 4000–8500 × 7000–10000 · KITCHEN 8500–12000 × 5500–10000
//   (a beam crosses the living room; the master bedroom has a walk-in at 4000–5500 × 8500–10000: WALK-IN). Furniture stands
//   inside the rooms, its back on a wall (a symbol's R 0 faces +y, R 90 −x, R 180 −y, R 270 +x from its base point).
const W = (pts, t = 115) => ["WALL", "W", String(t), "H", "3000", ...pts, ""];
export const ROOMS = [["BED 2", "2000,2500"], ["BED 1", "2000,7500"], ["LIVING", "8000,2750"], ["BATH 1", "5000,6250"], ["BATH 2", "7250,6250"],
  ["MASTER", "6750,8000"], ["KITCHEN", "10250,7750"], ["WALK-IN", "4750,9250"]];
const SMALL = new Set(["BATH 1", "BATH 2", "WALK-IN"]);
function storey() {
  const out = [];
  out.push(["WALL", "J", "C", "W", "230", "H", "3000", "0,0", "12000,0", "12000,10000", "0,10000", "C"]);
  out.push(W(["4000,0", "4000,10000"]), W(["0,5000", "4000,5000"]), W(["4000,5500", "12000,5500"]), W(["8500,5500", "8500,10000"]),
    W(["4000,7000", "8500,7000"]), W(["6000,5500", "6000,7000"]), W(["5500,8500", "5500,10000"]), W(["4000,8500", "5500,8500"]));
  // doors (900 × 2100; 750 to the baths and the walk-in), windows (1500 × 1200 at 900; 600 × 600 at 1500 in the baths)
  const D = (w, at) => ["DOOR", "W", String(w), "H", "2100", "S", "SI", at, "", ""];
  out.push(D(900, "4000,2500"), D(900, "4000,7500"), D(900, "6000,0"), D(750, "5000,5500"), D(750, "7250,5500"), D(900, "6750,7000"),
    D(900, "8500,6500"), D(750, "5500,9250"), D(900, "10250,5500"), D(900, "2000,5000"));
  const Wn = (w, h, sill, at) => ["WINDOW", "W", String(w), "H", String(h), "SI", String(sill), "S", "CA", at, ""];
  out.push(Wn(1500, 1200, 900, "2000,0"), Wn(1500, 1200, 900, "2000,10000"), Wn(1500, 1200, 900, "0,7500"), Wn(2400, 1500, 600, "9000,0"),
    Wn(1500, 1200, 900, "12000,2750"), Wn(600, 600, 1500, "12000,8500"), Wn(1500, 1200, 900, "7000,10000"), Wn(1200, 1200, 1050, "10250,10000"));
  out.push(["COLUMN", "W", "230", "D", "450", "RO", "0", "8000,115", ""], ["BEAM", "W", "230", "D", "450", "8000,0", "8000,5500", ""]);
  for (const [name, p] of ROOMS) out.push(["ROOM", name, p], ["FLOOR", "F", "Vitrified tile 600 × 600", "O", "0", p, ""], ["CEILING", p, ""]);
  // furniture
  const S = (name, ...rest) => ["SYMBOL", name, ...rest, ""];
  out.push(S("Queen bed", "R", "0", "2000,5000"), S("Queen bed", "R", "180", "2000,10000"), S("King bed", "R", "180", "7000,10000"),
    S("Wardrobe", "R", "270", "0,2500"), S("Wardrobe", "R", "270", "0,7000"), S("Wardrobe", "R", "180", "4750,10000"),
    S("Sofa (3 seater)", "R", "0", "7000,0"), S("Dining table (6)", "R", "0", "10000,3500"), S("Coffee table", "R", "0", "7000,1800"),
    S("TV unit", "R", "180", "7000,5500"), S("Hob (4 burner)", "R", "180", "9800,10000"), S("Kitchen sink", "R", "180", "11000,10000"), S("Refrigerator", "R", "90", "12000,6500"),
    S("WC", "R", "180", "5000,7000"), S("Wash basin", "R", "270", "4000,6250"), S("WC", "R", "180", "7250,7000"), S("Wash basin", "R", "90", "8500,6250"));
  // ceiling plan: lights and fans in every room; switches and sockets
  out.push(["RCP", "C"]);
  // four downlights 800 from the middle of each room; one in the middle of the small ones (the baths and the walk-in)
  for (const [name, p] of ROOMS) {
    const [x, y] = p.split(",").map(Number);
    out.push(SMALL.has(name) ? S("Downlight", p) : S("Downlight", `${x - 800},${y - 800}`, `${x + 800},${y - 800}`, `${x - 800},${y + 800}`, `${x + 800},${y + 800}`));
  }
  out.push(S("Ceiling fan", "2000,2500", "2000,7500", "8000,2750", "6750,8250", "10250,7750"));
  out.push(["RCP", "F"]);
  out.push(S("Switch (one way)", "4300,2900", "4300,7900", "6400,300", "5400,5800", "7650,5800", "7150,7300", "8800,6900", "10650,5800"));
  out.push(S("Socket 6 A", "300,1500", "300,4000", "300,6000", "300,9000", "4300,1000", "11700,1500", "11700,4500", "9000,9700", "11000,9700", "6000,9700"));
  out.push(S("AC point", "2000,4800", "2000,9800", "11800,2750", "7000,9800"));
  return out;
}
/** Every typed input, in order: the ground floor, then a first floor 3000 up with the same plan. */
export const FLAT = [...storey(), ["LEVEL", "N", "First", "3000", "3000"], ...storey(), ["LEVEL", "Ground"]];
