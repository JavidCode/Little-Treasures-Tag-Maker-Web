// Adversarial layout checks: nothing may print outside its tag.
// Run: npm i pdf-lib jsbarcode@3.12 (anywhere) and set NODE_PATH to that node_modules, then node tests/break.layout.js
const fs = require("fs");
globalThis.PDFLib = require("pdf-lib"); globalThis.JsBarcode = require("jsbarcode");
require("../js/tag-layout.js");
const L = globalThis.LTLayout;
const cases = {
  normal: [{ gender: "Boy", size: "3T", description: "Carter's coat", price: 12, discount: "Y", donate: "Y" }, "1234"],
  longWord: [{ description: "Supercalifragilisticexpialidociousandthensomemoretextwithoutspaces", price: 3 }, "1234"],
  longSize: [{ size: "6-12 months extra long size text here", description: "x", price: 3 }, "1234"],
  emoji: [{ description: "Cute 🦕 dino shirt — “quoted” ñ 中文", size: "3T 👶", price: 4 }, "1234"],
  bigPrice: [{ description: "Crib", price: 99999.99 }, "1234"],
  hugeId: [{ description: "Shirt", price: 999.99 }, "ABCDEFGHIJKL"],
  idSixNoDisc: [{ description: "Shirt", price: 125.5 }, "123456"],
  zero: [{ description: "Free", price: 0 }, "1234"],
  negative: [{ description: "Neg", price: -5 }, "1234"],
  nanPrice: [{ description: "NaN", price: "abc" }, "1234"],
  lowerId: [{ description: "x", price: 1 }, "ab12"],
  badIdChars: [{ description: "x", price: 1 }, "12#4"],
  manyLines: [{ description: Array(40).fill("word").join(" "), price: 2 }, "1234"],
  newlineDesc: [{ description: "line one\nline two\ttab", price: 2 }, "1234"],
  emptyAll: [{}, "1234"],
  quickWriteIn: [{ price: 3, discount: "N", donate: "?", writeIn: true }, "7997"],
  quickAllSet: [{ price: 12.5, discount: "Y", donate: "Y", gender: "Girl", size: "18-24M", writeIn: true }, "12345678"],
  quickNoDisc: [{ price: 999.99, discount: "N", donate: "?", gender: "Boy", writeIn: true }, "A-1"],
};
(async () => {
  await L.init();
  const problems = [];
  for (const style of ["official", "classic"]) {
  L.setStyle(style);
  for (const [base, [tag, id]] of Object.entries(cases)) {
    const name = style + "/" + base;
    const ex = { minX: 1e9, maxX: -1e9, items: [] };
    const box = { x0: 0, x1: L.TAG_W, y0: L.PAGE_H - L.TAG_H, y1: L.PAGE_H };
    const note = (x0, x1, y0, y1, what) => { ex.items.push(what); if (x0 < box.x0 - 0.5 || x1 > box.x1 + 0.5 || y0 < box.y0 - 0.5 || y1 > box.y1 + 0.5) problems.push(`${name}: ${what} outside tag (x ${x0.toFixed(1)}..${x1.toFixed(1)})`); };
    const r = {
      image() {}, placeholderLogo() {},
      circle(cx, cy, rad) { note(cx - rad, cx + rad, cy - rad, cy + rad, "circle"); },
      text(s, x, y, font, size) {
        let w; try { w = L.stringWidth(s, font, size); } catch (e) { problems.push(`${name}: unencodable text ${JSON.stringify(s)} -> ${e.message}`); return; }
        note(x, x + w, y - 2, y + size, `text ${JSON.stringify(s.slice(0, 25))}`);
      },
      rect(x, y, w, h) { note(x, x + w, y, y + h, "bar"); },
      line(x1, y1, x2, y2) { note(Math.min(x1, x2), Math.max(x1, x2), Math.min(y1, y2), Math.max(y1, y2), "line"); },
    };
    try { L.drawTag(r, tag, 0, id, false); } catch (e) { problems.push(`${name}: drawTag threw ${e.message}`); }
    try { await L.buildPdf([tag], id, null); } catch (e) { problems.push(`${name}: buildPdf threw ${e.message}`); }
    const info = L.barcodeInfo(tag, id);
    if (info.validated !== info.data.toUpperCase()) problems.push(`${name}: barcode silently changed ${JSON.stringify(info.data)} -> ${JSON.stringify(info.validated)}`);
  }
  }
  console.log(problems.length ? problems.join("\n") : "no layout problems");
})();
