// Mood Design Studio — DWG object index and object framing (R2010+ object layout: AutoCAD 2010/2013/2018 formats).
// Each object: MS size (bytes) + UMC handle-stream size (bits), then the bit stream:
//   [ data stream ............ | string stream | string-stream flag ] [ handle stream ]
// Knowing where the string and handle streams start lets every object parser be checked bit-exactly:
// a parser that ends anywhere other than the start of the string stream has misread the object.
import { BitReader, DwgError } from "./bits.js";

export const OBJECT_TYPES = {
  1: "TEXT", 2: "ATTRIB", 3: "ATTDEF", 4: "BLOCK", 5: "ENDBLK", 6: "SEQEND", 7: "INSERT", 8: "MINSERT",
  10: "VERTEX_2D", 11: "VERTEX_3D", 12: "VERTEX_MESH", 13: "VERTEX_PFACE", 14: "VERTEX_PFACE_FACE",
  15: "POLYLINE_2D", 16: "POLYLINE_3D", 17: "ARC", 18: "CIRCLE", 19: "LINE", 20: "DIMENSION_ORDINATE",
  21: "DIMENSION_LINEAR", 22: "DIMENSION_ALIGNED", 23: "DIMENSION_ANG3PT", 24: "DIMENSION_ANG2LN",
  25: "DIMENSION_RADIUS", 26: "DIMENSION_DIAMETER", 27: "POINT", 28: "3DFACE", 29: "POLYLINE_PFACE",
  30: "POLYLINE_MESH", 31: "SOLID", 32: "TRACE", 33: "SHAPE", 34: "VIEWPORT", 35: "ELLIPSE", 36: "SPLINE",
  37: "REGION", 38: "3DSOLID", 39: "BODY", 40: "RAY", 41: "XLINE", 42: "DICTIONARY", 43: "OLEFRAME",
  44: "MTEXT", 45: "LEADER", 46: "TOLERANCE", 47: "MLINE", 48: "BLOCK_CONTROL", 49: "BLOCK_HEADER",
  50: "LAYER_CONTROL", 51: "LAYER", 52: "STYLE_CONTROL", 53: "STYLE", 56: "LTYPE_CONTROL", 57: "LTYPE",
  60: "VIEW_CONTROL", 61: "VIEW", 62: "UCS_CONTROL", 63: "UCS", 64: "VPORT_CONTROL", 65: "VPORT",
  66: "APPID_CONTROL", 67: "APPID", 68: "DIMSTYLE_CONTROL", 69: "DIMSTYLE", 70: "VX_CONTROL", 71: "VX_TABLE_RECORD",
  72: "GROUP", 73: "MLINESTYLE", 74: "OLE2FRAME", 76: "LONG_TRANSACTION", 77: "LWPOLYLINE", 78: "HATCH",
  79: "XRECORD", 80: "ACDBPLACEHOLDER", 81: "VBA_PROJECT", 82: "LAYOUT",
};

/** Object map from the AcDb:Handles section: Map(handle -> offset in AcDb:AcDbObjects). */
export function readObjectMap(sec) {
  const map = new Map();
  let p = 0;
  for (;;) {
    if (p + 2 > sec.length) break;
    const size = (sec[p] << 8) | sec[p + 1];   // big-endian, includes these two bytes
    if (size <= 2) break;
    if (size > 2040) throw new DwgError("object map section too large");
    const r = new BitReader(sec, (p + 2) * 8, (p + size) * 8);
    let handle = 0, loc = 0;
    while (r.pos < r.end) {
      handle += r.UMC();
      loc += r.MC();
      map.set(handle, loc);
    }
    p += size + 2;                              // + CRC (big-endian RS)
  }
  return map;
}

/**
 * Frame one object. Returns { type, handle, r (reader positioned after the handle), dataEnd (bit), strStart (bit|null),
 * handleStart (bit), size } — all bit positions absolute in `buf`.
 */
/** `section` is a Uint8Array or a lazy Section (container.js); both expose length, and we read through view(). */
const viewOf = (section, offset, length) => (section instanceof Uint8Array ? section.subarray(offset, offset + length) : section.view(offset, length));

export function frameObject(section, offset) {
  // work on a small view of just this object so bit positions stay far below 2^31 even in 400+ MB sections
  if (offset < 0 || offset >= section.length) throw new DwgError("object offset outside section");
  const buf = viewOf(section, offset, Math.min(section.length - offset, 16));
  const head = new BitReader(buf, 0);
  const size = head.MS();
  const hsize = head.UMC();
  const startByte = head.pos >> 3;            // byte aligned
  if (offset + startByte + size > section.length) throw new DwgError("object extends past end of section");
  return frameAt(viewOf(section, offset, startByte + size), startByte * 8, size, hsize);
}

function frameAt(buf, start, size, hsize) {
  const end = start + size * 8;
  const handleStart = end - hsize;
  // string stream: flag bit at handleStart-1; size word(s) before it
  let strStart = null, strEnd = handleStart - 1;
  const fr = new BitReader(buf, handleStart - 1, handleStart);
  if (fr.B()) {
    let at = handleStart - 1 - 16;
    let len = new BitReader(buf, at, at + 16).RS();
    if (len & 0x8000) {
      at -= 16;
      const hi = new BitReader(buf, at, at + 16).RS();
      len = (len & 0x7fff) | (hi << 15);
    }
    strStart = at - len;
    strEnd = at;
  }
  const r = new BitReader(buf, start, strStart ?? handleStart - 1);
  const type = r.OT();
  const handle = r.Hraw().value;
  return { buf, type, handle, size, r, start, end, handleStart, strStart, strEnd };
}
