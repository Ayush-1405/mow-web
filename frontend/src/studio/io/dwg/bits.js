// Mood Design Studio — DWG bit-level reader (our own implementation, written from the published
// "Open Design Specification for .dwg files"). DWG object data is a bit stream: values are not byte aligned and most
// numbers use short "bit codes" (BS, BL, BD, DD, ...). Every read checks bounds and throws DwgError on overrun, so a
// damaged object is reported and skipped instead of producing wrong geometry.

export class DwgError extends Error {}

const f64 = new Float64Array(1);
const f64b = new Uint8Array(f64.buffer);

export class BitReader {
  /** @param {Uint8Array} buf  @param {number} startBit  @param {number} endBit (exclusive) */
  constructor(buf, startBit = 0, endBit = buf.length * 8) {
    this.buf = buf;
    this.pos = startBit;
    this.end = Math.min(endBit, buf.length * 8);
  }

  need(n) { if (this.pos + n > this.end) throw new DwgError(`read past end (pos ${this.pos}, need ${n}, end ${this.end})`); }

  B() {
    this.need(1);
    const v = (this.buf[this.pos >> 3] >> (7 - (this.pos & 7))) & 1;
    this.pos++;
    return v;
  }
  BB() { return (this.B() << 1) | this.B(); }
  /** 3B: up to three bits, stops at the first 0 */
  B3() { let v = 0; for (let i = 0; i < 3; i++) { const b = this.B(); v = (v << 1) | b; if (!b) break; } return v; }

  RC() {
    this.need(8);
    const i = this.pos >> 3, s = this.pos & 7;
    this.pos += 8;
    if (!s) return this.buf[i];
    return ((this.buf[i] << s) | (this.buf[i + 1] >> (8 - s))) & 0xff;
  }
  bytes(n) { const out = new Uint8Array(n); for (let i = 0; i < n; i++) out[i] = this.RC(); return out; }
  RS() { const a = this.RC(), b = this.RC(); return a | (b << 8); }
  RSsigned() { const v = this.RS(); return v & 0x8000 ? v - 0x10000 : v; }
  RL() { const a = this.RS(), b = this.RS(); return (a | (b << 16)) >>> 0; }
  RLsigned() { return this.RL() | 0; }
  RD() { for (let i = 0; i < 8; i++) f64b[i] = this.RC(); return f64[0]; }
  RD2() { return { x: this.RD(), y: this.RD() }; }
  RD3() { return { x: this.RD(), y: this.RD(), z: this.RD() }; }

  BS() {
    switch (this.BB()) {
      case 0: return this.RS();
      case 1: return this.RC();
      case 2: return 0;
      default: return 256;
    }
  }
  BSsigned() { const v = this.BS(); return v & 0x8000 ? v - 0x10000 : v; }
  BL() {
    switch (this.BB()) {
      case 0: return this.RL();
      case 1: return this.RC();
      case 2: return 0;
      default: throw new DwgError("invalid BL code");
    }
  }
  BLsigned() { return this.BL() | 0; }
  BLL() { const n = (this.B() << 2) | this.BB(); let v = 0; for (let i = 0; i < n; i++) v += this.RC() * 2 ** (8 * i); return v; }
  BD() {
    switch (this.BB()) {
      case 0: return this.RD();
      case 1: return 1.0;
      case 2: return 0.0;
      default: throw new DwgError("invalid BD code");
    }
  }
  BD2() { return { x: this.BD(), y: this.BD() }; }
  BD3() { return { x: this.BD(), y: this.BD(), z: this.BD() }; }

  /** DD: a double stored as a patch against a default value */
  DD(def) {
    const code = this.BB();
    if (code === 0) return def;
    if (code === 3) return this.RD();
    f64[0] = def;
    if (code === 2) { f64b[4] = this.RC(); f64b[5] = this.RC(); }
    for (let i = 0; i < 4; i++) f64b[i] = this.RC();
    return f64[0];
  }
  DD2(d) { const x = this.DD(d.x); const y = this.DD(d.y); return { x, y }; }
  DD3(d) { const x = this.DD(d.x); const y = this.DD(d.y); const z = this.DD(d.z); return { x, y, z }; }

  /** BT thickness (R2000+) */
  BT() { return this.B() ? 0 : this.BD(); }
  /** BE extrusion (R2000+) */
  BE() { return this.B() ? { x: 0, y: 0, z: 1 } : this.BD3(); }

  /** MC: modular char, signed */
  MC() {
    let v = 0, shift = 0;
    for (let i = 0; i < 5; i++) {
      let b = this.RC();
      if (b & 0x80) { v += (b & 0x7f) * 2 ** shift; shift += 7; continue; }
      const neg = b & 0x40;
      b &= 0x3f;
      v += b * 2 ** shift;
      return neg ? -v : v;
    }
    throw new DwgError("MC too long");
  }
  /** UMC: modular char, unsigned */
  UMC() {
    let v = 0, shift = 0;
    for (let i = 0; i < 8; i++) {
      const b = this.RC();
      v += (b & 0x7f) * 2 ** shift;
      if (!(b & 0x80)) return v;
      shift += 7;
    }
    throw new DwgError("UMC too long");
  }
  /** MS: modular short */
  MS() {
    let v = 0, shift = 0;
    for (let i = 0; i < 4; i++) {
      const w = this.RS();
      v += (w & 0x7fff) * 2 ** shift;
      if (!(w & 0x8000)) return v;
      shift += 15;
    }
    throw new DwgError("MS too long");
  }

  /** OT: object type (R2010+) */
  OT() {
    switch (this.BB()) {
      case 0: return this.RC();
      case 1: return this.RC() + 0x1f0;
      default: return this.RS();
    }
  }

  /** H: handle reference. Returns { code, value } with the raw (possibly relative) value. */
  Hraw() {
    const b = this.RC();
    const code = b >> 4, n = b & 0x0f;
    let v = 0;
    for (let i = 0; i < n; i++) v = v * 256 + this.RC();
    return { code, value: v };
  }
  /** H resolved against the referencing object's handle */
  H(ref) {
    const { code, value } = this.Hraw();
    switch (code) {
      case 0x6: return ref + 1;
      case 0x8: return ref - 1;
      case 0xa: return ref + value;
      case 0xc: return ref - value;
      default: return value;
    }
  }

  /** TU: R2007+ unicode text (BS length + UTF-16LE code units) */
  TU() {
    const n = this.BS();
    if (n > 65535) throw new DwgError("text too long");
    let s = "";
    for (let i = 0; i < n; i++) {
      const c = this.RS();
      if (c === 0 && i === n - 1) break;
      s += String.fromCharCode(c);
    }
    return s;
  }
  /** TV: R2004- 8-bit text (codepage, read as latin-1) */
  TV() {
    const n = this.BS();
    let s = "";
    for (let i = 0; i < n; i++) { const c = this.RC(); if (c) s += String.fromCharCode(c); }
    return s;
  }
}
