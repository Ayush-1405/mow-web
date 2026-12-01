// Mood Design Studio — DWG class table (AcDb:Classes, R2007+ layout with a separate string stream).
// Object types >= 500 are numbered by this table; we need the DXF names (MLEADER, WIPEOUT, ...) for the import report.
import { BitReader } from "./bits.js";

const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

/** Locate the string stream that ends at bit `endbit` (flag bit at endbit-1). */
export function stringStreamBefore(buf, endbit) {
  if (!new BitReader(buf, endbit - 1, endbit).B()) return null;
  let at = endbit - 1 - 16;
  let len = new BitReader(buf, at, at + 16).RS();
  if (len & 0x8000) {
    at -= 16;
    const hi = new BitReader(buf, at, at + 16).RS();
    len = (len & 0x7fff) | (hi << 15);
  }
  return { start: at - len, end: at };
}

/** Returns Map(classNumber -> { dxfName, cppName, appName, isEntity }) and a list of problems (never throws). */
export function readClasses(sec) {
  const classes = new Map();
  const problems = [];
  try {
    // 16-byte sentinel, RL size, RL high size (R2010+), RL bit size of the data, then the bit stream
    const bitSize = u32(sec, 24);
    // the bit count is measured from the bit-size field itself (byte 24), verified on AutoCAD 2018 files
    const start = 28 * 8, endbit = 24 * 8 + bitSize;
    const ss = stringStreamBefore(sec, endbit);
    if (!ss) { problems.push("class table has no names"); return { classes, problems }; }
    const r = new BitReader(sec, start, ss.start), s = new BitReader(sec, ss.start, ss.end);
    const maxNum = r.BS(); r.RC(); r.RC(); r.B();
    while (r.end - r.pos >= 40) {
      const num = r.BS();
      r.BS();                       // proxy flags
      const appName = s.TU(), cppName = s.TU(), dxfName = s.TU();
      r.B();                        // was a zombie
      const itemClassId = r.BS();
      r.BL(); r.BL(); r.BL(); r.BL(); r.BL();   // instances, dwg version, maintenance, 2 unknown
      if (num < 500 || num > maxNum) { problems.push(`unexpected class number ${num}`); break; }
      classes.set(num, { dxfName, cppName, appName, isEntity: itemClassId === 0x1f2 });
      if (num === maxNum) break;
    }
  } catch (e) {
    problems.push(`class table: ${e.message}`);
  }
  return { classes, problems };
}
