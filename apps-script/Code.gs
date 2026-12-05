/**
 * Little Treasures — Print & Deliver order inbox (Google Apps Script)
 *
 * Paste this into Extensions → Apps Script of a Google Sheet, run setup() once,
 * then deploy as a Web app. See apps-script/SETUP.md for the full steps.
 *
 * Each order from the Tag Maker:
 *   • saves the tag PDF into the Drive folder "Little Treasures Print Orders"
 *   • adds a row to the "Orders" tab (status dropdown + link to the PDF)
 *   • emails you a heads-up with the PDF link
 */

var SETTINGS = {
  FOLDER_NAME: "Little Treasures Print Orders",
  SHEET_NAME: "Orders",
  SEND_EMAIL: true,                 // set false to skip the email heads-up
  MAX_PDF_BYTES: 10 * 1024 * 1024,  // reject anything bigger than 10 MB
  STATUSES: ["New", "Printing", "Ready", "Delivered", "Paid", "Canceled"]
};

var HEADERS = ["Received", "Order #", "Status", "Name", "Consignor ID", "Phone", "Fulfillment",
  "Address", "Payment", "Tags", "Pages", "Pre-cut", "Total", "Notes", "PDF"];

/** Run once from the editor (▶ Run → setup). Creates the folder + Orders tab. */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var props = PropertiesService.getScriptProperties();
  props.setProperty("SPREADSHEET_ID", ss.getId());

  var folder = getFolder_();
  var sheet = ss.getSheetByName(SETTINGS.SHEET_NAME) || ss.insertSheet(SETTINGS.SHEET_NAME, 0);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight("bold").setBackground("#f2c230");
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 140); sheet.setColumnWidth(4, 150); sheet.setColumnWidth(8, 220); sheet.setColumnWidth(15, 220);
  }
  var statusRule = SpreadsheetApp.newDataValidation().requireValueInList(SETTINGS.STATUSES, true).build();
  sheet.getRange(2, 3, sheet.getMaxRows() - 1, 1).setDataValidation(statusRule);
  sheet.getRange(2, 13, sheet.getMaxRows() - 1, 1).setNumberFormat("$#,##0.00");

  var colors = { New: "#fdf3cf", Printing: "#dbeafe", Ready: "#e4f2ea", Delivered: "#e5e7eb", Paid: "#c7ebd5", Canceled: "#f5d0cb" };
  var statusRange = sheet.getRange(2, 1, sheet.getMaxRows() - 1, HEADERS.length);
  var rules = Object.keys(colors).map(function (s) {
    return SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=$C2="' + s + '"').setBackground(colors[s]).setRanges([statusRange]).build();
  });
  sheet.setConditionalFormatRules(rules);

  Logger.log("Setup done.\nSheet: " + ss.getUrl() + "\nPDF folder: " + folder.getUrl());
}

/** Health check: open the web app URL in a browser to see this. */
function doGet() {
  return json_({ ok: true, service: "Little Treasures print orders" });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (body.source !== "lt-tag-maker") throw new Error("Unknown sender");
    var required = ["orderId", "name", "phone", "consignorId", "pdfBase64"];
    required.forEach(function (k) { if (!body[k]) throw new Error("Missing " + k); });

    var bytes = Utilities.base64Decode(body.pdfBase64);
    if (bytes.length > SETTINGS.MAX_PDF_BYTES) throw new Error("PDF too large");
    if (!(bytes[0] === 37 && bytes[1] === 80 && bytes[2] === 68 && bytes[3] === 70)) throw new Error("Not a PDF"); // %PDF

    lock.waitLock(20000);
    var fileName = clean_(body.orderId) + "_" + clean_(body.name) + "_" + clean_(body.consignorId) + ".pdf";
    var file = getFolder_().createFile(Utilities.newBlob(bytes, "application/pdf", fileName));
    file.setDescription(String(body.summary || "").slice(0, 4000));

    var sheet = getSheet_();
    sheet.appendRow([
      new Date(), text_(body.orderId), "New", text_(body.name), text_(body.consignorId), text_(body.phone),
      text_(body.fulfillment), text_(body.address), text_(body.payment), Number(body.tags) || 0,
      Number(body.pages) || 0, body.cut ? "Yes" : "No", Number(body.total) || 0, text_(body.notes), file.getUrl()
    ]);

    if (SETTINGS.SEND_EMAIL) {
      try {
        MailApp.sendEmail({
          to: Session.getEffectiveUser().getEmail(),
          subject: "🏷️ New tag print order " + body.orderId + " — " + body.name + " ($" + Number(body.total || 0).toFixed(2) + ")",
          body: String(body.summary || "") + "\n\nPDF: " + file.getUrl() + "\nOrders sheet: " + SpreadsheetApp.openById(sheetId_()).getUrl()
        });
      } catch (mailErr) { /* email is a bonus; the order is already saved */ }
    }
    return json_({ ok: true, orderId: body.orderId });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

// ---------------------------------------------------------------- helpers
function sheetId_() {
  var id = PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID");
  if (!id) throw new Error("Run setup() first");
  return id;
}
function getSheet_() {
  var ss = SpreadsheetApp.openById(sheetId_());
  return ss.getSheetByName(SETTINGS.SHEET_NAME) || ss.insertSheet(SETTINGS.SHEET_NAME, 0);
}
function getFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty("FOLDER_ID");
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var it = DriveApp.getFoldersByName(SETTINGS.FOLDER_NAME);
  var folder = it.hasNext() ? it.next() : DriveApp.createFolder(SETTINGS.FOLDER_NAME);
  props.setProperty("FOLDER_ID", folder.getId());
  return folder;
}
// Stop sheet formulas being injected through form fields.
function text_(v) { var s = String(v == null ? "" : v).slice(0, 500); return /^[=+\-@]/.test(s) ? "'" + s : s; }
function clean_(v) { return String(v || "").replace(/[^A-Za-z0-9\-]+/g, "_").slice(0, 40); }
function json_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
