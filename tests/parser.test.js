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

// OCR clean-ups
{
  const a = P.parseItem("G6 Pink rain boots $6 ND", { ocr: true });
  assert.deepStrictEqual([a.gender, a.size, a.description, a.price, a.discount], ["Girl", "6", "Pink rain boots", 6, "N"]);
  const b = P.parseItem("B ST Paw Patrol pajamas $3", { ocr: true });
  assert.deepStrictEqual([b.gender, b.size, b.description], ["Boy", "5T", "Paw Patrol pajamas"]);
  assert.strictEqual(P.parseItem("Tags to make", { ocr: true })._priceFound, false);
  console.log("ocr clean-up tests passed");
}


// Quantity: several identical tags
{
  const q = (t) => { const r = P.parseItem(t); return [r.qty, r.description, r.price, r.donate]; };
  assert.deepStrictEqual(q("5 t shirts 2 each donate"), [5, "T-shirts", 2, "Y"]);
  assert.deepStrictEqual(q("five t shirts two dollars each"), [5, "T-shirts", 2, "N"]);
  assert.deepStrictEqual(q("3 at 2 dollars each"), [3, "", 2, "N"]);          // description left blank to write in later
  assert.deepStrictEqual(q("board books x4 1 dollar"), [4, "Board books", 1, "N"]);
  assert.deepStrictEqual(q("6 rain boots 4 dollars"), [1, "6 rain boots", 4, "N"]); // no "each" -> not a count
  assert.strictEqual(P.parseItem("Boy size 3T Carter's coat 12 dollars").qty, 1);
  console.log("quantity tests passed");
}


// Edge cases found by fuzzing
{
  const d = (t) => { const r = P.parseItem(t); return [r.description, r.price]; };
  assert.deepStrictEqual(d("1,200 dollars crib"), ["Crib", 1200]);
  assert.deepStrictEqual(d("12.999 dollars"), ["", 13]);
  assert.deepStrictEqual(d("Boy, size 3T coat, 12 dollars! yes discount."), ["Coat", 12]);
  assert.deepStrictEqual(d("$"), ["", 0]);
  assert.deepStrictEqual(d("2 dollars 50"), ["", 2.5]);
  assert.deepStrictEqual(P.splitItems("Next brand shirt 3 dollars next item girl dress 4 dollars"), ["Next brand shirt 3 dollars", "girl dress 4 dollars"]);
  console.log("edge-case tests passed");
}

// ---- quick price-tag batches
{
  const D = { defaults: { discount: "N", donate: "N" } };
  const sb = (t) => P.splitBatches(t, D).map(b => [b.qty, b.price, b.discount, b.donate, b.gender, b.size].join("/"));
  const cases = [
    ["10 at 3 dollars, 5 at 5 dollars with discount, 3 at 10 dollars donate", ["10/3/N/N//", "5/5/Y/N//", "3/10/N/Y//"]],
    ["ten tags at three dollars and five at five dollars", ["10/3/N/N//", "5/5/N/N//"]],
    ["20 at $1 discount, 10 at 2 dollars and 50 cents", ["20/1/Y/N//", "10/2.5/N/N//"]],
    ["4 girls at 5 dollars donate", ["4/5/N/Y/Girl/"]],
    ["3 size 4T at 2 dollars donate circle later", ["3/2/N/?//4T"]],
    ["6 tags $4", ["6/4/N/N//"]],
  ];
  for (const [t, want] of cases) {
    const got = sb(t);
    if (JSON.stringify(got) !== JSON.stringify(want)) { fail++; console.log("FAIL batches", JSON.stringify(t), "\n  got ", got, "\n  want", want); }
  }
  console.log("batch tests passed");
}

// ---- rack sizes (one size per tag, from the sale's rack sizing post)
{
  const want = { "12-18 months": "18M", "12-18M": "18M", "3-6": "6M", "0-3m": "3M", "newborn": "3M", "6-12": "9M",
    "6-9 mos": "9M", "9-12": "12M", "18-24 months": "24M", "12 months": "12M", "10/12": "10", "4/5": "4T", "5/6": "5T",
    "6X": "6", "6/7": "6", "7-8": "7", "8-10": "8", "14/16": "14", "18/20": "18", "3T": "3T", "5": "5", "XS": "XS" };
  for (const [k, v] of Object.entries(want)) {
    const got = P.rackSize(k);
    if (got !== v) { fail++; console.log("FAIL rackSize", JSON.stringify(k), "got", got, "want", v); }
  }
  console.log("rack size tests passed");
}

console.log(fail ? fail + " failures" : "all parser tests passed");
process.exit(fail ? 1 : 0);
