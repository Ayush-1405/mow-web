// Mood Design Studio — pack a drawing for the server: JSON -> gzip (the browser's built-in CompressionStream) -> base64.
// The server stores the bytes unchanged (v3_38); parsing 17 MB of JSON on the database took far longer than the 8 s
// request limit. Unpacking always goes through validateDocument() in the caller, as before.

async function streamBytes(stream) {
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export function bytesToBase64(bytes) {
  let s = "";
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(s);
}
export function base64ToBytes(b64) {
  const s = atob(String(b64).replace(/\s+/g, ""));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** @returns {Promise<{ b64: string, entityCount: number, rawBytes: number, packedBytes: number }>} */
export async function packDocument(doc) {
  const text = JSON.stringify(doc);
  const raw = new TextEncoder().encode(text);
  const gz = await streamBytes(new Blob([raw]).stream().pipeThrough(new CompressionStream("gzip")));
  return { b64: bytesToBase64(gz), entityCount: Array.isArray(doc?.order) ? doc.order.length : 0, rawBytes: raw.length, packedBytes: gz.length };
}

/** base64 gzip -> parsed document (not yet validated). Throws a plain-language error when damaged. */
export async function unpackDocument(b64) {
  try {
    const gz = base64ToBytes(b64);
    const raw = await streamBytes(new Blob([gz]).stream().pipeThrough(new DecompressionStream("gzip")));
    return JSON.parse(new TextDecoder().decode(raw));
  } catch {
    throw new Error("The saved drawing could not be unpacked (damaged data).");
  }
}
