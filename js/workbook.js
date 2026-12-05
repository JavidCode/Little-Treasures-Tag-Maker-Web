/* TagJot seller workbook: inventory, earnings estimate, sales log and reconciliation.
 * One builder for the browser (window.LTWorkbook) and node (module.exports), using ExcelJS.
 * Formulas use plain ranges (no Excel Tables) so they also work in Google Sheets and Numbers.
 */
(function (root) {
  "use strict";

  var GREEN = "FF2F7D5B", GREEN_SOFT = "FFE3F0E9", INPUT = "FFFFF4CC", INK = "FF23201B", MUTED = "FF6D655A", LINE = "FFE6DFD3";
  var MONEY = '"$"#,##0.00', MONEY0 = '"$"#,##0', PCT = "0%";
  var STATUSES = ["Tagged", "Rejected", "Sold", "Picked up", "Donated", "Missing"];
  var RACK = [["3M", "0-3 and 3 months, preemie, newborn"], ["6M", "3-6 and 6 months"], ["9M", "6-9, 9 and 6-12 months"], ["12M", "9-12 and 12 months"], ["18M", "12-18 and 18 months"], ["24M", "18-24 and 24 months"], ["2T", "2"], ["3T", "3"], ["4T", "4, 4/5"], ["5T", "5, 5/6"], ["6", "6X, 6/7"], ["7", "7-8"], ["8", "8-10, 9"], ["10", "10/12"], ["12", "12/14"], ["14", "14/16"], ["16", "16/18"], ["18", "18/20"]];
  var DEFAULT_DAYS = [
    ["Monday", "Early Bird / Peeps / All Worker Pre-Sale"], ["Tuesday", "Drop & Go Seller / Seller / $20 VIP Pre-Sale"],
    ["Wednesday", "$10 VIP / Thank You Pre-Sale"], ["Thursday", "Open to the public"], ["Friday", "Open to the public"],
    ["Saturday", "Open to the public"], ["Sunday", "1/2 Price Pre-Sale"]];

  function ynv(v, d) {
    var s = String(v == null ? "" : v).trim().toLowerCase();
    if (/^(y|yes|true|1|x)$/.test(s)) return "Y";
    if (/^(n|no|false|0)$/.test(s)) return "N";
    return d;
  }
  function num(v) { var n = parseFloat(String(v == null ? "" : v).replace(/[^0-9.\-]/g, "")); return isFinite(n) ? n : 0; }

  // Identical tags (same gender/size/description/price/flags) become one row with a quantity.
  function groupTags(tags) {
    var rows = [], byKey = {};
    (tags || []).forEach(function (t) {
      var r = {
        gender: t.gender || "", size: t.size || "", description: t.description || "",
        price: num(t.price), discount: ynv(t.discount, "N"), donate: t.donate === "?" ? "" : ynv(t.donate, "N"),
        qty: Math.max(1, parseInt(t.qty, 10) || 1), category: t.category || "", notes: t.notes || "",
        include: ynv(t.include, "Y"), batch: t.batch || "", status: t.status || ""
      };
      var key = [r.gender, r.size, r.description, r.price, r.discount, r.donate, r.category, r.notes, r.include, r.batch, r.status].join("|").toLowerCase();
      if (byKey[key]) byKey[key].qty += r.qty;
      else { byKey[key] = r; rows.push(r); }
    });
    return rows;
  }

  function fill(argb) { return { type: "pattern", pattern: "solid", fgColor: { argb: argb } }; }
  var thin = { style: "thin", color: { argb: LINE } };
  var box = { top: thin, left: thin, bottom: thin, right: thin };

  function headerRow(row) {
    row.height = 30;
    row.eachCell(function (c) {
      c.font = { bold: true, color: { argb: "FFFFFFFF" } };
      c.fill = fill(GREEN);
      c.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
      c.border = box;
    });
  }
  function input(cell, fmt) {
    cell.fill = fill(INPUT);
    cell.border = box;
    cell.font = { bold: true, color: { argb: INK } };
    if (fmt) cell.numFmt = fmt;
  }
  function f(formula, result) { return result === undefined ? { formula: formula } : { formula: formula, result: result }; }

  function build(ExcelJS, opts) {
    opts = opts || {};
    var items = groupTags(opts.items || []);
    var share = opts.share != null ? opts.share : 0.7;
    var halfOff = opts.halfOff != null ? opts.halfOff : 0.5;
    var sellThrough = opts.sellThrough != null ? opts.sellThrough : 0.75;
    var LAST = Math.max(500, items.length + 300) + 1;   // last Items row with formulas/dropdowns
    var R = function (col) { return "Items!$" + col + "$2:$" + col + "$" + LAST; };

    var wb = new ExcelJS.Workbook();
    wb.creator = "TagJot";
    wb.created = new Date();
    wb.calcProperties = { fullCalcOnLoad: true };

    // Totals computed here too, so phone viewers that don't recalculate still show numbers.
    var tot = { tags: 0, value: 0, discTags: 0, discValue: 0, donTags: 0 };
    items.forEach(function (it) {
      if (!it.description && !it.price) return;
      if (it.include === "N") return;
      var v = it.price * it.qty;
      tot.tags += it.qty; tot.value += v;
      if (it.discount === "Y") { tot.discTags += it.qty; tot.discValue += v; }
      if (it.donate === "Y") tot.donTags += it.qty;
    });

    // ------------------------------------------------------------------ Summary
    var S = wb.addWorksheet("Summary", { properties: { tabColor: { argb: GREEN } }, views: [{ showGridLines: false }] });
    S.columns = [{ width: 3 }, { width: 46 }, { width: 18 }, { width: 50 }];
    S.mergeCells("B1:D1");
    S.getCell("B1").value = opts.title || "Seller Workbook";
    S.getCell("B1").font = { bold: true, size: 20, color: { argb: GREEN } };
    S.getRow(1).height = 32;
    S.mergeCells("B2:D2");
    S.getCell("B2").value = "Yellow cells are yours to fill in. Everything else adds itself up.";
    S.getCell("B2").font = { italic: true, color: { argb: MUTED } };

    function section(r, text) {
      S.mergeCells("B" + r + ":D" + r);
      var c = S.getCell("B" + r);
      c.value = text; c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = fill(GREEN);
      S.getRow(r).height = 22;
    }
    function line(r, label, value, fmt, note, isInput) {
      S.getCell("B" + r).value = label;
      var c = S.getCell("C" + r);
      c.value = value;
      if (fmt) c.numFmt = fmt;
      if (isInput) input(c, fmt); else { c.font = { bold: true }; c.border = { bottom: thin }; }
      c.alignment = { horizontal: "right" };
      if (note) { S.getCell("D" + r).value = note; S.getCell("D" + r).font = { color: { argb: MUTED }, size: 10 }; S.getCell("D" + r).alignment = { wrapText: true, vertical: "top" }; }
    }

    section(4, "YOUR SETTINGS");
    line(5, "Consignor ID", opts.consignorId || "", null, "", true);
    line(6, "Your share of each sale", share, PCT, "The sale keeps the rest. 70% is the usual split.", true);
    line(7, "Discount on half-price day", halfOff, PCT, "For items marked Discount = Y.", true);
    S.getCell("C5").alignment = { horizontal: "right" };

    section(9, "WHAT YOU'RE SELLING");
    line(10, "Tags (items marked Include = Y)", f("SUM(" + R("N") + ")", tot.tags), "0");
    line(11, "Total of your tag prices", f("SUM(" + R("O") + ")", tot.value), MONEY);
    line(12, "Tags marked Discount", f('SUMIFS(' + R("N") + "," + R("F") + ',"Y")', tot.discTags), "0");
    line(13, "Tag prices marked Discount", f('SUMIFS(' + R("O") + "," + R("F") + ',"Y")', tot.discValue), MONEY);
    line(14, "Tags marked Donate", f('SUMIFS(' + R("N") + "," + R("G") + ',"Y")', tot.donTags), "0");

    section(16, "WHAT YOU COULD MAKE");
    line(17, "If everything sells at full price", f("C11*C6", tot.value * share), MONEY, "Your share of every tag price.");
    line(18, "If discount items sell on half-price day", f("(C11-C13*C7)*C6", (tot.value - tot.discValue * halfOff) * share), MONEY,
      "A more realistic best case.");
    line(19, "What if this much sells?", sellThrough, PCT, "Change this to try other guesses.", true);
    line(20, "You'd get about", f("C11*C19*C6", tot.value * sellThrough * share), MONEY);
    S.getCell("C20").font = { bold: true, size: 13, color: { argb: GREEN } };

    section(22, "AFTER THE SALE");
    line(23, "Payout so far (from the Sales Log)", f("MAX('Sales Log'!E2:E15)", 0), MONEY, "Fill in the Sales Log as the seller reports come in.");
    line(24, "Sold, before the sale's cut", f("IF(C6=0,0,C23/C6)", 0), MONEY);
    line(25, "Tag prices still unsold", f("C11-C24", tot.value), MONEY);
    line(26, "Items missing (see Reconcile)", f("Reconcile!C9", 0), "0", "Should come back unsold but didn't. A negative number means extra came back.");

    section(28, "HOW TO USE THIS WORKBOOK");
    var steps = [
      "1. Items: one row per item, or one row with a Qty for identical items. Prices are whole dollars.",
      "2. Set Include to N for anything you don't want tagged. It stays on the list but isn't counted.",
      "3. Make tags: import this file into TagJot (Excel / Type tab), then download the PDF.",
      "4. During the sale: type each seller report's payout into the Sales Log.",
      "5. After pickup: on Reconcile, enter how many sold and came back at each price.",
      "Why by price? Sale barcodes only hold your Consignor ID and the price, so the seller report",
      "can tell you how many $3 items sold, but not which ones."
    ];
    steps.forEach(function (t, i) {
      S.mergeCells("B" + (29 + i) + ":D" + (29 + i));
      S.getCell("B" + (29 + i)).value = t;
      S.getCell("B" + (29 + i)).font = { color: { argb: i >= 5 ? MUTED : INK }, italic: i >= 5 };
    });

    // ------------------------------------------------------------------ Items
    var I = wb.addWorksheet("Items", { views: [{ state: "frozen", ySplit: 1, xSplit: 0 }], properties: { tabColor: { argb: "FFF2C230" } } });
    I.columns = [
      { header: "#", key: "n", width: 5 },
      { header: "Gender", key: "gender", width: 9 },
      { header: "Size", key: "size", width: 9 },
      { header: "Description", key: "description", width: 42 },
      { header: "Price", key: "price", width: 9 },
      { header: "Discount", key: "discount", width: 10 },
      { header: "Donate", key: "donate", width: 9 },
      { header: "Qty", key: "qty", width: 6 },
      { header: "Category", key: "category", width: 12 },
      { header: "Notes", key: "notes", width: 22 },
      { header: "Include", key: "include", width: 9 },
      { header: "Batch", key: "batch", width: 14 },
      { header: "Status", key: "status", width: 12 },
      { header: "Tags", key: "tags", width: 7 },
      { header: "Tag value", key: "value", width: 11 },
      { header: "Your share", key: "share", width: 11 }
    ];
    headerRow(I.getRow(1));
    var notes = {
      B: "Boy, Girl or N/A (toys, gear).", C: "One size per tag, e.g. 3T or 18M. Baby ranges use the bigger number (12-18 months = 18M). See the Size Guide tab.",
      E: "Whole dollars only.", F: "Y = can sell at half price on the half-price day.", G: "Y = donated if it doesn't sell.",
      H: "How many identical items. Blank = 1.", K: "N = keep on the list but don't tag or count it.",
      L: "Optional: which print batch, e.g. Jan 5.", M: "Optional: track what happened to each item.",
      N: "Calculated.", O: "Calculated: Price × Qty.", P: "Calculated: your share of the tag value."
    };
    Object.keys(notes).forEach(function (col) { I.getCell(col + "1").note = notes[col]; });

    for (var r = 2; r <= LAST; r++) {
      var it = items[r - 2];
      var row = I.getRow(r);
      if (it) {
        [it.gender, it.size, it.description, it.price || null, it.discount, it.donate || null, it.qty,
          it.category || null, it.notes || null, it.include, it.batch || null, it.status || null]
          .forEach(function (v, j) { row.getCell(2 + j).value = v === "" ? null : v; });
      }
      var counted = it && (it.description || it.price) && it.include !== "N";
      row.getCell(1).value = f('IF(D' + r + '="","",ROW()-1)', it ? r - 1 : "");
      row.getCell(14).value = f('IF(OR(AND(D' + r + '="",E' + r + '=""),K' + r + '="N"),0,IF(H' + r + '="",1,H' + r + '))', counted ? it.qty : 0);
      row.getCell(15).value = f('IF(N' + r + '=0,"",N' + r + '*E' + r + ')', counted ? it.qty * it.price : "");
      row.getCell(16).value = f('IF(O' + r + '="","",O' + r + '*Summary!$C$6)', counted ? it.qty * it.price * share : "");
      row.getCell(5).numFmt = MONEY0;
      row.getCell(15).numFmt = MONEY0;
      row.getCell(16).numFmt = MONEY;
      [1, 14, 15, 16].forEach(function (c) { row.getCell(c).font = { color: { argb: MUTED } }; });
    }
    var rng = function (col) { return col + "2:" + col + LAST; };
    var dv = I.dataValidations;
    dv.add(rng("B"), { type: "list", allowBlank: true, formulae: ['"Boy,Girl,N/A"'], showErrorMessage: true, errorTitle: "Gender", error: "Pick Boy, Girl or N/A." });
    dv.add(rng("C"), { type: "list", allowBlank: true, formulae: ['"3M,6M,9M,12M,18M,24M,2T,3T,4T,5T,6,7,8,10,12,14,16,18,N/A"'], showErrorMessage: false });
    dv.add(rng("E"), { type: "whole", operator: "between", allowBlank: true, formulae: [1, 9999], showErrorMessage: true, errorStyle: "stop",
      errorTitle: "Whole dollars only", error: "Prices must be whole dollars, like 3 (not 2.50)." });
    ["F", "G", "K"].forEach(function (col) {
      dv.add(rng(col), { type: "list", allowBlank: true, formulae: ['"Y,N"'], showErrorMessage: true, errorTitle: "Y or N", error: "Pick Y or N." });
    });
    dv.add(rng("H"), { type: "whole", operator: "between", allowBlank: true, formulae: [1, 500], showErrorMessage: true, errorTitle: "Qty", error: "Use a whole number from 1 to 500." });
    dv.add(rng("I"), { type: "list", allowBlank: true, formulae: ['"Clothing,Shoes,Toy,Large,Misc"'], showErrorMessage: false });
    dv.add(rng("M"), { type: "list", allowBlank: true, formulae: ['"' + STATUSES.join(",") + '"'], showErrorMessage: true, errorTitle: "Status", error: "Pick a status from the list." });
    I.autoFilter = { from: "A1", to: "P1" };
    var all = "A2:P" + LAST;
    I.addConditionalFormatting({ ref: all, rules: [
      { type: "expression", priority: 1, formulae: ['$K2="N"'], style: { font: { color: { argb: "FFA39A8C" }, strike: true } } },
      { type: "expression", priority: 2, formulae: ['$M2="Sold"'], style: { fill: fill(GREEN_SOFT) } },
      { type: "expression", priority: 3, formulae: ['OR($M2="Missing",$M2="Rejected")'], style: { fill: fill("FFFDE7E4") } },
      { type: "expression", priority: 4, formulae: ['$M2="Picked up"'], style: { fill: fill("FFEFEFEF") } }
    ] });
    I.addConditionalFormatting({ ref: "E2:E" + LAST, rules: [
      { type: "expression", priority: 5, formulae: ['AND(ISNUMBER(E2),E2<>INT(E2))'], style: { fill: fill("FFFDE7E4"), font: { color: { argb: "FFB4402F" }, bold: true } } }
    ] });

    // ------------------------------------------------------------------ Sales Log
    var L = wb.addWorksheet("Sales Log", { views: [{ state: "frozen", ySplit: 1 }] });
    L.columns = [{ header: "Day #", width: 7 }, { header: "Day", width: 12 }, { header: "Date", width: 12 }, { header: "Event", width: 44 },
      { header: "Payout so far (seller report)", width: 18 }, { header: "Sold so far (before cut)", width: 16 },
      { header: "Sold this day (before cut)", width: 16 }, { header: "Tag prices still unsold", width: 16 }];
    headerRow(L.getRow(1));
    L.getCell("E1").note = "Type the running total the seller report shows you'll be paid.";
    var log = opts.salesLog && opts.salesLog.length ? opts.salesLog : DEFAULT_DAYS.map(function (d) { return { day: d[0], event: d[1] }; });
    var prevSold = 0;
    for (var i = 0; i < 14; i++) {
      var rr = i + 2, d = log[i] || {};
      var row2 = L.getRow(rr);
      var payout = d.payout != null && d.payout !== "" ? num(d.payout) : null;
      var sold = payout != null && share ? payout / share : null;
      row2.getCell(1).value = i < log.length ? i + 1 : null;
      row2.getCell(2).value = d.day || null;
      row2.getCell(3).value = d.date || null; row2.getCell(3).numFmt = "m/d";
      row2.getCell(4).value = d.event || null;
      row2.getCell(5).value = payout; input(row2.getCell(5), MONEY);
      row2.getCell(6).value = f('IF(E' + rr + '="","",E' + rr + '/Summary!$C$6)', sold != null ? sold : "");
      row2.getCell(7).value = f(rr === 2 ? 'IF(E2="","",F2)' : 'IF(E' + rr + '="","",F' + rr + '-MAX($F$2:F' + (rr - 1) + '))', sold != null ? sold - prevSold : "");
      row2.getCell(8).value = f('IF(E' + rr + '="","",Summary!$C$11-F' + rr + ')', sold != null ? tot.value - sold : "");
      [6, 7, 8].forEach(function (c) { row2.getCell(c).numFmt = MONEY; });
      if (sold != null) prevSold = Math.max(prevSold, sold);
    }

    // ------------------------------------------------------------------ Reconcile
    var C = wb.addWorksheet("Reconcile", { views: [{ showGridLines: false }] });
    C.columns = [{ width: 3 }, { width: 40 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 16 }, { width: 14 }, { width: 14 }];
    C.mergeCells("B1:H1");
    C.getCell("B1").value = "Reconcile: did everything sell or come back?";
    C.getCell("B1").font = { bold: true, size: 16, color: { argb: GREEN } };
    C.mergeCells("B2:H2");
    C.getCell("B2").value = "Sale barcodes only hold your ID and the price, so check by price. Fill in the yellow cells from the seller report and your pickup.";
    C.getCell("B2").font = { italic: true, color: { argb: MUTED } };

    var prices = opts.prices;
    if (!prices) {
      var set = {};
      items.forEach(function (it) { if (it.price && it.include !== "N") set[it.price] = 1; });
      prices = Object.keys(set).map(Number).sort(function (a, b) { return a - b; });
      if (!prices.length) prices = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30];
    }
    var T0 = 12, rec = opts.reconcile || {}, byPrice = rec.byPrice || {};
    var hdr = C.getRow(T0);
    ["Price", "Tagged", "Sold (report)", "Rejected", "Should come back", "Came back", "Missing"].forEach(function (v, j) { hdr.getCell(2 + j).value = v; });
    headerRow(hdr);
    C.getCell("E" + T0).note = "Counted from Items marked Status = Rejected. You can also type over it.";
    var rows = prices.map(function (p) { return { price: p }; }).concat([{ price: null, label: "Price unknown / report totals only" }]);
    var first = T0 + 1, last = T0 + rows.length + 3;   // a few spare rows for prices added later
    for (var k = 0; k < last - T0; k++) {
      var pr = rows[k], rN = first + k, rowC = C.getRow(rN);
      if (pr && pr.label) { rowC.getCell(2).value = pr.label; rowC.getCell(2).font = { italic: true, color: { argb: MUTED } }; }
      else if (pr) { rowC.getCell(2).value = pr.price; }
      else input(rowC.getCell(2));
      rowC.getCell(2).numFmt = MONEY0;
      if (!(pr && pr.label)) rowC.getCell(2).alignment = { horizontal: "center" };
      var tagged = 0;
      if (pr && pr.price != null) items.forEach(function (it) { if (it.price === pr.price && it.include !== "N" && (it.description || it.price)) tagged += it.qty; });
      var bp = (pr && pr.price != null && byPrice[pr.price]) || (pr && pr.label && byPrice.unknown) || {};
      rowC.getCell(3).value = f('IF(ISNUMBER(B' + rN + '),SUMIFS(' + R("N") + "," + R("E") + ',B' + rN + '),"")', pr && pr.price != null ? tagged : "");
      rowC.getCell(4).value = bp.sold != null ? bp.sold : null; input(rowC.getCell(4), "0");
      if (pr && pr.label) { rowC.getCell(5).value = bp.rejected != null ? bp.rejected : null; input(rowC.getCell(5), "0"); }
      else rowC.getCell(5).value = f('IF(ISNUMBER(B' + rN + '),SUMIFS(' + R("N") + "," + R("E") + ',B' + rN + ',' + R("M") + ',"Rejected"),"")');
      rowC.getCell(6).value = f('IF(C' + rN + '="","",N(C' + rN + ')-N(D' + rN + ')-N(E' + rN + '))');
      rowC.getCell(7).value = bp.back != null ? bp.back : null; input(rowC.getCell(7), "0");
      rowC.getCell(8).value = f('IF(OR(F' + rN + '="",G' + rN + '=""),"",F' + rN + '-G' + rN + ')');
      [3, 5, 6, 8].forEach(function (c) { rowC.getCell(c).border = box; rowC.getCell(c).alignment = { horizontal: "center" }; });
      [4, 7].forEach(function (c) { rowC.getCell(c).alignment = { horizontal: "center" }; });
    }
    C.addConditionalFormatting({ ref: "H" + first + ":H" + last, rules: [
      { type: "cellIs", operator: "greaterThan", priority: 1, formulae: [0], style: { fill: fill("FFFDE7E4"), font: { bold: true, color: { argb: "FFB4402F" } } } },
      { type: "cellIs", operator: "equal", priority: 2, formulae: [0], style: { fill: fill(GREEN_SOFT), font: { color: { argb: GREEN } } } }
    ] });
    var tr = last + 1, trow = C.getRow(tr);
    trow.getCell(2).value = "Total";
    ["C", "D", "E", "F", "G", "H"].forEach(function (col, j) {
      var formula = col === "F" ? "C" + tr + "-D" + tr + "-E" + tr + "-N($C$7)"     // should come back (after donations)
        : col === "H" ? "IF(AND(D" + tr + "=0,G" + tr + "=0),0,F" + tr + "-G" + tr + ")"
        : "SUM(" + col + first + ":" + col + last + ")";
      trow.getCell(3 + j).value = f(formula);
      trow.getCell(3 + j).alignment = { horizontal: "center" };
    });
    trow.eachCell(function (c) { c.font = { bold: true }; c.border = { top: { style: "medium", color: { argb: INK } } }; });

    // Quick check at the top (uses the table below)
    var Q = function (r, label, value, fmt, note, isInput) {
      C.getCell("B" + r).value = label;
      var c = C.getCell("C" + r); c.value = value; if (fmt) c.numFmt = fmt;
      if (isInput) input(c, fmt); else c.font = { bold: true };
      c.alignment = { horizontal: "center" };
      if (note) { C.mergeCells("D" + r + ":H" + r); C.getCell("D" + r).value = note; C.getCell("D" + r).font = { color: { argb: MUTED }, size: 10 }; }
    };
    Q(4, "Tags", f("C" + tr), "0");
    Q(5, "Sold (from the seller report)", f("D" + tr), "0");
    Q(6, "Rejected at drop-off", f("E" + tr), "0");
    Q(7, "Donated (not coming back)", rec.donated != null ? rec.donated : null, "0", "Unsold items marked Donate that the sale kept.", true);
    Q(8, "Came back to you", f("G" + tr), "0");
    Q(9, "Missing", f("H" + tr), "0",
      "Tags − sold − rejected − donated − came back. Negative = more came back than expected.");
    C.getCell("C9").font = { bold: true, size: 13, color: { argb: "FFB4402F" } };
    Q(10, "Payout check: sold × price × your share", f("SUMPRODUCT(B" + first + ":B" + last + ",D" + first + ":D" + last + ")*Summary!$C$6"), MONEY,
      "Compare with the payout on the Summary tab.");

    // ------------------------------------------------------------------ Size Guide
    var G = wb.addWorksheet("Size Guide", { views: [{ showGridLines: false }] });
    G.columns = [{ header: "Put on the tag", width: 16 }, { header: "Clothing labelled", width: 36 }];
    headerRow(G.getRow(1));
    RACK.forEach(function (r) { G.addRow(r).getCell(1).font = { bold: true }; });
    G.getCell("A" + (RACK.length + 3)).value = "One size per tag. Baby ranges use the bigger number (12-18 months = 18M). From the sale's rack sizing breakdown.";
    G.getCell("A" + (RACK.length + 3)).font = { italic: true, color: { argb: MUTED } };

    return wb;
  }

  var api = { build: build, groupTags: groupTags };
  root.LTWorkbook = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
