/* Builds templates/Little_Treasures_Tag_Template.xlsx (the TagJot seller workbook with example rows)
 * and templates/Little_Treasures_Tag_Template.csv.
 * Run from the project root:  npm i exceljs@4.4.0  then  node tools/make_templates.js
 */
const fs = require("fs");
const path = require("path");
const ExcelJS = require("exceljs");
const LTWorkbook = require("../js/workbook.js");

const examples = [
  { gender: "Boy", size: "3T", description: "Carter's puffer coat", price: 12, discount: "Y", donate: "Y", qty: 1, category: "Clothing" },
  { gender: "Girl", size: "12-18M", description: "Old Navy pink dress", price: 5, discount: "N", donate: "N", qty: 1, category: "Clothing" },
  { gender: "Boy", size: "4T", description: "T-shirts", price: 2, discount: "Y", donate: "Y", qty: 5, category: "Clothing", notes: "Write the design on each tag" },
  { gender: "N/A", size: "", description: "Little Blue Truck board book", price: 3, discount: "Y", donate: "N", qty: 1, category: "Misc" }
];
const out = path.join(__dirname, "..", "templates");

(async () => {
  const wb = LTWorkbook.build(ExcelJS, { items: examples, title: "Seller Workbook (example rows: replace them with your items)" });
  await wb.xlsx.writeFile(path.join(out, "Little_Treasures_Tag_Template.xlsx"));
  const csv = ["Gender,Size,Description,Price,Discount,Donate,Qty"]
    .concat(examples.map(e => [e.gender, e.size, e.description, e.price, e.discount, e.donate, e.qty]
      .map(v => /[",]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : v).join(",")));
  fs.writeFileSync(path.join(out, "Little_Treasures_Tag_Template.csv"), csv.join("\n") + "\n");
  console.log("templates written");
})();
