// Mood Design Studio — AutoCAD conventions shared by the DWG and DXF imports: the AutoCAD Color Index palette and the
// clean-up of TEXT / MTEXT strings (special characters, formatting codes, stacked fractions).
const ACI_BASE = { 1: [255, 0, 0], 2: [255, 255, 0], 3: [0, 255, 0], 4: [0, 255, 255], 5: [0, 0, 255], 6: [255, 0, 255], 7: [255, 255, 255], 8: [128, 128, 128], 9: [192, 192, 192] };
const GRAYS = [51, 91, 132, 173, 214, 255];
const hex = (r, g, b) => "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
function hsv(h, s, v) {
  const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return [f(5), f(3), f(1)];
}
/** AutoCAD Color Index -> #rrggbb (standard palette; 7 is stored as black so it prints on white paper). */
export function aciHex(i) {
  if (i === 7) return "#000000";
  if (ACI_BASE[i]) return hex(...ACI_BASE[i]);
  if (i >= 250 && i <= 255) { const g = GRAYS[i - 250]; return hex(g, g, g); }
  if (i >= 10 && i <= 249) {
    const k = i - 10, hue = Math.floor(k / 10) * 15, col = k % 10;
    const v = [255, 255, 165, 165, 127, 127, 76, 76, 38, 38][col] / 255;
    const s = col % 2 ? 0.5 : 1;
    return hex(...hsv(hue, s, v * 255));
  }
  return "#000000";
}

// ------------------------------------------------------------------ text clean-up
const SPECIAL = { c: "Ø", d: "°", p: "±" };
export function cleanText(s) {
  return String(s || "").replace(/%%([cdpCDP])/g, (_, k) => SPECIAL[k.toLowerCase()]).replace(/%%[uUoOkK]/g, "").replace(/%%(\d{3})/g, (_, n) => String.fromCharCode(+n));
}
/** Strip MTEXT formatting codes to plain text with line breaks. */
export function mtextPlain(s) {
  let t = String(s || "");
  t = t.replace(/\\[Pp]/g, "\n").replace(/\\~/g, " ");
  // stacked fractions (\S1/2; \S1#2; \S1^2;) become "1/2"; a whole number in front gets a space, 26\S1/2; -> "26 1/2"
  // (the Studio's own way of writing inches). The marker \uE010 survives the code stripping below.
  t = t.replace(/\\S([^;]*?)[#^/]([^;]*?);/g, "\uE010$1/$2");
  t = t.replace(/\\[fFhHwWqQtTaAcCpP][^;\\]*;/g, "");                    // font, height, width, oblique, tracking, align, colour, paragraph
  t = t.replace(/\\[LlOoKkNnXx]/g, "");                                  // under/over-line, strike, column/break markers
  t = t.replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  // keep escaped \\ \{ \} while dropping the grouping braces (private-use placeholders)
  t = t.replace(/\\\\/g, "").replace(/\\\{/g, "").replace(/\\\}/g, "").replace(/[{}]/g, "")
    .replace(//g, "{").replace(//g, "}").replace(//g, "\\");
  t = t.replace(/(\d)\uE010/g, "$1 ").replace(/\uE010/g, "");
  return cleanText(t).replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n+$/, "");
}
