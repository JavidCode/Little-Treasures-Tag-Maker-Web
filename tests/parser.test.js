// Run: node tests/parser.test.js
const assert = require("assert");
const P = require("../js/parser.js");
const cases = [
  ["Boy, size 3T, Carter's coat, 12 dollars, yes discount, yes donate",
   { gender: "Boy", size: "3T", description: "Carter's coat", price: 12, discount: "Y", donate: "Y" }],
  ["girl size 12 months pink Old Navy dress 5 dollars no discount don't donate",
   { gender: "Girl", size: "12M", description: "Pink Old Navy dress", price: 5, discount: "N", donate: "N" }],
  ["Girl size two T Cat and Jack leggings three dollars discount",
   { gender: "Girl", size: "2T", description: "Cat and Jack leggings", price: 3, discount: "Y", donate: "N" }],
  ["Little Blue Truck book $3.50 no discount",
   { gender: "", size: "", description: "Little Blue Truck book", price: 3.5, discount: "N", donate: "N" }],
  ["Boy size 13 Dream Pairs shoes 5 dollars and 50 cents",
   { gender: "Boy", size: "13", description: "Dream Pairs shoes", price: 5.5 }],
  ["size 6 to 12 months boys swim trunks price 4 discount yes",
   { gender: "Boy", size: "6-12M", description: "Swim trunks", price: 4, discount: "Y" }],
];
let fail = 0;
for (const [input, want] of cases) {
  const got = P.parseItem(input);
  for (const k of Object.keys(want)) {
    if (got[k] !== want[k]) { fail++; console.log("FAIL", JSON.stringify(input), k, "got", JSON.stringify(got[k]), "want", JSON.stringify(want[k])); }
  }
}
// OCR-style lines: trailing number is the price
const ocr = P.parseItem("B 4T Old Navy Shorts - Khaki 4", { ocr: true });
assert.deepStrictEqual([ocr.gender, ocr.size, ocr.price], ["Boy", "4T", 4]);
assert.strictEqual(P.parseItem("G 3T Bluey shirt 3 ND", { ocr: true }).discount, "N");
assert.deepStrictEqual(P.splitItems("boy size 3T coat 12 dollars next item girl size 5 dress 4 dollars").length, 2);
assert.deepStrictEqual(P.splitOcrLines("Gender Size Description Price\nB 3T shirt 3\n|\n"), ["B 3T shirt 3"]);
console.log(fail ? fail + " failures" : "all parser tests passed");
process.exit(fail ? 1 : 0);
