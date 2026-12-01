// Mood Design Studio — compressed drawing storage (v3_38): pack -> unpack gives back exactly the same drawing.
import test from "node:test";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { packDocument, unpackDocument, bytesToBase64, base64ToBytes } from "../src/studio/io/packing.js";
import { createDocument, validateDocument } from "../src/studio/core/document.js";

function bigDrawing(n) {
  const doc = createDocument();
  for (let i = 1; i <= n; i++) {
    const id = `e${i.toString(36)}`;
    // inch coordinates converted to mm give long decimals, like real imports
    doc.entities[id] = { id, type: "line", layer: "L0", color: null, linetype: null, lineweight: null,
      a: { x: (i % 500) * 25.4 + 0.123456789, y: Math.floor(i / 500) * 25.4 }, b: { x: (i % 500) * 25.4 + 607.6, y: Math.floor(i / 500) * 25.4 + 12.7 } };
    doc.order.push(id);
  }
  doc.seq = n;
  return doc;
}

test("pack / unpack round trip is exact and much smaller", async () => {
  const doc = bigDrawing(50000);
  const p = await packDocument(doc);
  assert.equal(p.entityCount, 50000);
  assert.equal(p.rawBytes, Buffer.byteLength(JSON.stringify(doc)));
  assert.ok(p.packedBytes * 3 < p.rawBytes, `compressed ${p.packedBytes} of ${p.rawBytes} bytes`);
  // standard gzip that any tool (and the server's header check: 1f 8b 08) accepts
  const gz = Buffer.from(p.b64, "base64");
  assert.deepEqual([gz[0], gz[1], gz[2]], [0x1f, 0x8b, 0x08]);
  assert.equal(gunzipSync(gz).toString("utf8"), JSON.stringify(doc));
  const back = await unpackDocument(p.b64);
  assert.deepEqual(back, doc);
  assert.equal(validateDocument(back).ok, true);
});

test("base64 from the server with line breaks still unpacks", async () => {
  const p = await packDocument(createDocument());
  const wrapped = p.b64.replace(/(.{76})/g, "$1\n");
  assert.deepEqual(await unpackDocument(wrapped), createDocument());
});

test("base64 helpers match Node's encoder on all byte values", () => {
  const bytes = Uint8Array.from({ length: 70000 }, (_, i) => (i * 31) & 0xff);
  assert.equal(bytesToBase64(bytes), Buffer.from(bytes).toString("base64"));
  assert.deepEqual([...base64ToBytes(Buffer.from(bytes).toString("base64"))], [...bytes]);
});

test("damaged data gives a plain error, not a broken drawing", async () => {
  await assert.rejects(unpackDocument("H4sIAAAAAAAAAzMwNAA="), /could not be unpacked/);
  await assert.rejects(unpackDocument("not base64!!"), /could not be unpacked/);
});
