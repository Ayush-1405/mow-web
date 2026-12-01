// Mood Design Studio — DWG container for the R2004-family file layout (AC1018, AC1024, AC1027, AC1032 =
// AutoCAD 2004 .. 2025). Our own implementation from the published file-format specification: decrypt the file header,
// read the page map and section map, decompress the data pages and return each named section as one byte array.
// AC1021 (AutoCAD 2007-2009) uses a different container and is reported as not supported yet.
import { DwgError } from "./bits.js";

export const VERSIONS = {
  AC1012: "R13", AC1014: "R14", AC1015: "AutoCAD 2000", AC1018: "AutoCAD 2004",
  AC1021: "AutoCAD 2007", AC1024: "AutoCAD 2010", AC1027: "AutoCAD 2013", AC1032: "AutoCAD 2018",
};
const SUPPORTED = new Set(["AC1018", "AC1024", "AC1027", "AC1032"]);

const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const u64 = (b, o) => u32(b, o) + u32(b, o + 4) * 2 ** 32;

export function dwgVersion(bytes) {
  let s = "";
  for (let i = 0; i < 6 && i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return s;
}

/** Decompress one R2004-style compressed block (the specification's LZ77 variant). */
export function decompress(src, srcStart, srcLen, outSize) {
  const out = new Uint8Array(outSize);
  let ip = srcStart, op = 0;
  const ipEnd = srcStart + srcLen;
  const rd = () => { if (ip >= ipEnd) throw new DwgError("compressed data ended early"); return src[ip++]; };
  const literalLength = () => {
    // returns [length, opcode]; a byte >= 0x10 is not a length but the next opcode
    const b = rd();
    if (b >= 0x01 && b <= 0x0f) return [b + 3, 0];
    if (b === 0) { let t = 0x0f, c; while ((c = rd()) === 0) t += 0xff; return [t + c + 3, 0]; }
    return [0, b];
  };
  const longCount = () => { let b = rd(); if (b !== 0) return b; let t = 0xff; while ((b = rd()) === 0) t += 0xff; return t + b; };
  const twoByteOffset = () => { const a = rd(), b = rd(); return [(a >> 2) | (b << 6), a & 3]; };
  const copyLit = (n) => {
    if (op + n > outSize || ip + n > ipEnd) throw new DwgError("literal overruns block");
    out.set(src.subarray(ip, ip + n), op); op += n; ip += n;
  };

  let [lit, opcode] = literalLength();
  copyLit(lit);
  while (ip < ipEnd) {
    if (opcode === 0) opcode = rd();
    let count, offset;
    if (opcode === 0x11) break;
    if (opcode >= 0x40) {
      count = ((opcode & 0xf0) >> 4) - 1;
      const o2 = rd();
      offset = (o2 << 2) | ((opcode & 0x0c) >> 2);
      lit = opcode & 0x03;
      if (lit) opcode = 0; else [lit, opcode] = literalLength();
    } else if (opcode >= 0x21) {
      count = opcode - 0x1e;
      [offset, lit] = twoByteOffset();
      if (lit) opcode = 0; else [lit, opcode] = literalLength();
    } else if (opcode === 0x20) {
      count = longCount() + 0x21;
      [offset, lit] = twoByteOffset();
      if (lit) opcode = 0; else [lit, opcode] = literalLength();
    } else if (opcode >= 0x10) {
      // 0x10-0x1F (0x11 = end, handled above): far back-reference. Low 3 bits = length (0 = long length follow),
      // bit 0x08 adds 0x4000 to the distance — verified on real AutoCAD 2018 files with distances above 0x7FFF.
      count = opcode & 7;
      count = count ? count + 2 : longCount() + 9;
      [offset, lit] = twoByteOffset();
      offset += 0x3fff + ((opcode & 8) << 11);
      if (lit) opcode = 0; else [lit, opcode] = literalLength();
    } else {
      throw new DwgError(`bad compression opcode 0x${opcode.toString(16)}`);
    }
    let from = op - offset - 1;
    if (from < 0 || op + count > outSize) throw new DwgError("back-reference out of range");
    for (let i = 0; i < count; i++) out[op++] = out[from++];
    copyLit(lit);
  }
  return out;
}

function decryptHeader(bytes) {
  const h = bytes.slice(0x80, 0x80 + 0x6c);
  let seed = 1;
  for (let i = 0; i < h.length; i++) {
    seed = (Math.imul(seed, 0x343fd) + 0x269ec3) >>> 0;
    h[i] ^= (seed >>> 16) & 0xff;
  }
  let magic = "";
  for (let i = 0; i < 11; i++) magic += String.fromCharCode(h[i]);
  if (magic !== "AcFssFcAJMB") throw new DwgError("file header did not decrypt (not a valid DWG of this version)");
  return {
    lastPageId: u32(h, 0x28),
    pageMapId: u32(h, 0x50),
    pageMapAddress: u64(h, 0x54) + 0x100,
    sectionMapId: u32(h, 0x5c),
    pageArraySize: u32(h, 0x60),
  };
}

function readSystemPage(bytes, address, expectType) {
  if (address + 20 > bytes.length) throw new DwgError("system page outside file");
  const type = u32(bytes, address);
  if (type !== expectType) throw new DwgError(`system page type 0x${type.toString(16)} (expected 0x${expectType.toString(16)})`);
  const decSize = u32(bytes, address + 4), compSize = u32(bytes, address + 8), compType = u32(bytes, address + 12);
  if (compType === 2) return decompress(bytes, address + 20, compSize, decSize);
  return bytes.slice(address + 20, address + 20 + decSize);
}

/**
 * Open a DWG file. Returns { version, versionName, sections: Map(name -> Uint8Array), info }.
 * Throws DwgError with a plain-language message when the file cannot be read.
 */
export function openDwg(bytes) {
  const version = dwgVersion(bytes);
  if (!/^AC10\d\d$/.test(version)) throw new DwgError("This is not a DWG file.");
  if (!SUPPORTED.has(version)) {
    throw new DwgError(`DWG version ${VERSIONS[version] || version} is not supported yet. Supported: AutoCAD 2004, 2010, 2013 and 2018 formats.`);
  }
  const maint = bytes[0x0b];
  const codepage = bytes[0x13] | (bytes[0x14] << 8);
  const hdr = decryptHeader(bytes);

  // page map: page id -> file address
  const pm = readSystemPage(bytes, hdr.pageMapAddress, 0x41630e3b);
  const pages = new Map();
  let addr = 0x100;
  for (let o = 0; o + 8 <= pm.length;) {
    const num = u32(pm, o) | 0, size = u32(pm, o + 4);
    o += 8;
    if (num >= 0) pages.set(num, { address: addr, size });
    else o += 16; // gap entry: parent, left, right, 0
    addr += size;
  }

  // section map
  const smPage = pages.get(hdr.sectionMapId);
  if (!smPage) throw new DwgError("section map page missing");
  const sm = readSystemPage(bytes, smPage.address, 0x4163003b);
  const nDesc = u32(sm, 0);
  let o = 20;
  const sections = new Map();
  const info = [];
  for (let d = 0; d < nDesc; d++) {
    const size = u64(sm, o), pageCount = u32(sm, o + 8), maxSize = u32(sm, o + 12);
    const compressed = u32(sm, o + 20), sectionId = u32(sm, o + 24), encrypted = u32(sm, o + 28);
    let name = "";
    for (let i = 0; i < 64; i++) { const c = sm[o + 32 + i]; if (!c) break; name += String.fromCharCode(c); }
    o += 96;
    const pageList = [];
    for (let p = 0; p < pageCount; p++) {
      pageList.push({ id: u32(sm, o), dataSize: u32(sm, o + 4), start: u64(sm, o + 8) });
      o += 16;
    }
    info.push({ name, size, pageCount, maxSize, compressed, sectionId, encrypted });
    if (!name) continue;
    if (encrypted === 1) { sections.set(name, null); continue; } // password-protected section
    const sec = new Section(bytes, pages, name, size, maxSize, compressed, pageList);
    // small sections are simply assembled; the (possibly huge) object section is read page by page on demand
    sections.set(name, size <= 8 * 1024 * 1024 ? sec.view(0, size) : sec);
  }
  return { version, versionName: VERSIONS[version], maintenance: maint, codepage, sections, info, header: hdr };
}

/**
 * One section, decompressed lazily. view(offset, length) returns the bytes as one Uint8Array (copied across page
 * boundaries when needed). Recently used pages are cached, so reading objects in file order touches each page once.
 */
export class Section {
  constructor(file, pages, name, size, maxSize, compressed, pageList) {
    this.file = file; this.name = name; this.length = size; this.maxSize = maxSize; this.compressed = compressed;
    this.pages = pageList
      .map((pg) => ({ ...pg, loc: pages.get(pg.id) }))
      .sort((a, b) => a.start - b.start);
    for (const pg of this.pages) if (!pg.loc) throw new DwgError(`section ${name}: page ${pg.id} missing`);
    this.cache = new Map();
    this.cacheLimit = 192;            // ~5.6 MB of decompressed pages
  }

  page(i) {
    let data = this.cache.get(i);
    if (data) { this.cache.delete(i); this.cache.set(i, data); return data; }
    const pg = this.pages[i], b = this.file, at = pg.loc.address;
    // 32-byte data page header, XOR-masked with the page address
    const mask = (0x4164536b ^ at) >>> 0;
    const w = (k) => (u32(b, at + k * 4) ^ mask) >>> 0;
    if (w(0) !== 0x4163043b) throw new DwgError(`section ${this.name}: bad data page header`);
    const compSize = w(2), pageSize = w(3);
    // the last page of a section still decompresses to a full page; only its first part belongs to the section
    data = this.compressed === 2
      ? decompress(b, at + 32, compSize, Math.max(this.maxSize, pageSize))
      : b.subarray(at + 32, at + 32 + pageSize);
    this.cache.set(i, data);
    if (this.cache.size > this.cacheLimit) this.cache.delete(this.cache.keys().next().value);
    return data;
  }

  pageIndexAt(offset) {
    let lo = 0, hi = this.pages.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.pages[m].start <= offset) lo = m; else hi = m - 1; }
    return lo;
  }

  view(offset, length) {
    if (offset < 0 || length < 0 || offset + length > this.length) throw new DwgError(`read outside section ${this.name}`);
    let i = this.pageIndexAt(offset);
    const first = this.page(i), inPage = offset - this.pages[i].start;
    if (inPage + length <= first.length && (i + 1 >= this.pages.length || offset + length <= this.pages[i + 1].start)) {
      return first.subarray(inPage, inPage + length);
    }
    const out = new Uint8Array(length);
    let done = 0;
    while (done < length) {
      if (i >= this.pages.length) throw new DwgError(`read outside section ${this.name}`);
      const data = this.page(i), pos = offset + done - this.pages[i].start;
      const next = i + 1 < this.pages.length ? this.pages[i + 1].start : this.length;
      const n = Math.min(length - done, next - (offset + done), data.length - pos);
      if (n <= 0) throw new DwgError(`section ${this.name}: gap in page data`);
      out.set(data.subarray(pos, pos + n), done);
      done += n;
      i++;
    }
    return out;
  }
}
