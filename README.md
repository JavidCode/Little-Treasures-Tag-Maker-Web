# TagJot: consignment tag maker (beta)

A phone-friendly web app that makes print-ready consignment tags for the
**Little Treasures Kids Sale** (Louisville, KY). Everything runs in the browser.
There is no server, no build step and no account.

TagJot is an independent tool. It is not affiliated with, endorsed by or sponsored by
Little Treasures Kid's Sale. The app page carries TagJot's own name and icon
(`icons/`); only the printed tags carry the sale's logo.

It is the web version of `Little_Treasures_Tag_Generator_Working_Version.py`
(in the *Little Treasures Tag Generate (Excel_To_PDF)* repo). It uses the same
3 × 3 Letter layout, the same Code 93 barcode data and the same text positions.

## What sellers can do

| Add items | How |
|---|---|
| 🎙️ **Speak** | Tap the mic and say *"Boy, size 3T, Carter's coat, 12 dollars, yes discount, yes donate"*. Say "next item" to add several at once. |
| 📷 **Snap list** | Take a photo of a written list. It is read on the phone with Tesseract.js, and the user reviews the items before adding them. |
| 📊 **Excel / Type** | Use the quick-add form, or import `.xlsx` / `.xls` / `.csv`. Your inventory workbooks import as-is. |

Voice input is marked **experimental** in the app.

### Quick price tags (fill-in-the-blank)

For sellers who don't want to type every item, the **Quick price tags** mode makes tags that carry only the
price and barcode. The seller writes the size and description by hand and circles Boy or Girl.

- Add batches like *10 tags at $3* with the price chips and quantity stepper, or say or type
  *"10 at 3 dollars, 5 at 8 dollars with discount, 4 girls at 5 dollars donate"*.
- **Discount** must be Yes or No, because it is encoded in the barcode (`ND`).
  **Donate** can be Yes, No or *Circle later*, which prints "Donate Y N" in gray.
- Gender and size are optional for each batch. When they are left blank, the tag prints empty circles and a light
  "size ____" line. Every tag with no description gets two light write-in lines.
- Identical batches merge. A page meter shows how full the last page is, and **Fill the page** tops it up
  with the last batch's price.
- Batches are saved separately (`lt.v1.batches`), so switching modes never touches the full-tag list.

**Prices are whole dollars.** A price with cents ($2.50) is refused everywhere it can come in:
the forms, voice, photo, spreadsheet import and editing a tag. The seller sees a red error.
Tags saved before this rule are flagged, and they block Download and Print & Deliver until they're fixed.
To allow cents, set `wholeDollarsOnly: false` in `js/config.js`.

**💰 What you could make:** once there are tags, a card shows the tag count and the total of the tag prices.
It also shows the seller's share. The share defaults to 70% and can be changed; it is saved on the phone.
It shows the payout if everything sells, the payout if discount items sell at half price,
and a slider for "what if 75% sells". It counts both full tags and quick price tags.

**Tracking spreadsheet:** *Download my tracking spreadsheet* builds an `.xlsx` (ExcelJS, loaded on first use)
from the seller's tags. Identical tags are grouped into one row with a Qty. It has these tabs:

| Tab | What it's for |
|---|---|
| Summary | Settings (share %, half-price discount, a what-if sell-through) and live totals: what you could make and results after the sale |
| Items | The inventory, with dropdowns, a whole-dollar check on Price, an optional Status column and calculated tag value / your share |
| Sales Log | Each day's running payout from the seller report, turned into sold-that-day and still-unsold amounts |
| Reconcile | A check by price (tagged / sold / rejected / should come back / came back / missing). Sale barcodes only hold the ID and price, so this is the only way to match the report to items |
| Size Guide | Rack sizes |

The same workbook, with example rows, is the **Excel template** (`templates/Little_Treasures_Tag_Template.xlsx`),
and it imports straight back into the app (it reads the `Items` sheet). Formulas use plain ranges, so they work in
Excel, Google Sheets and Numbers. Rebuild the template with `npm i exceljs@4.4.0 && node tools/make_templates.js`.

**📏 Size guide and rack sizes:** each tag carries one size, which is the sale's rack size. TagJot converts ranges
wherever a size comes in: forms, voice, photo, import and tag edits. The size guide (opened from the Size fields and the footer)
lists the conversions, taken from the sale's official rack sizing breakdown.
- Baby ranges use the bigger number: 0-3 → 3M, 3-6 → 6M, 6-9/6-12 → 9M, 9-12 → 12M, 12-18 → 18M, 18-24 → 24M.
- Newborn and preemie become 3M.
- Kids' ranges go to the size of the rack they hang on: 4/5 → 4T, 5/6 → 5T, 6X and 6/7 → 6, 7-8 → 7, 8-10 → 8, 10/12 → 10, and so on.

Every tag shows up in an editable list with a live preview. The list and the
Consignor ID are saved on the phone (`localStorage`) automatically.

**Getting the tags printed:**
- **Download Free PDF (DIY):** saves `Little_Treasures_Tag_{ID}_{timestamp}.pdf`.
- **No printer? Print & Deliver:** works out the price, collects contact and
  delivery details, and sends you the order (see setup below).

## Setup (one time)

Edit **`js/config.js`**, which is the only file you need to change:

1. `venmoHandle`, `cashAppHandle`: shown with the total after checkout.
2. `ownerPhone`, `ownerEmail`: used for the "Text us" and "Email us" backup buttons.
3. `pricing`: defaults are $0.35/page, +$0.15/page for cutting, and $5 delivery that is free at 15+ pages.
4. `links.salePage`: the "Sale info & consignor registration" link in the footer (`""` hides it).
5. `emailProvider`: how orders reach you:
   - `"drive"` (**recommended**): each order's PDF is saved to a folder in your Google Drive,
     and a row is added to a Google Sheet that you use as your order list
     (status dropdown: New → Printing → Ready → Delivered → Paid).
     You also get an email for each order. To set it up, follow
     [apps-script/SETUP.md](apps-script/SETUP.md) (about 5 minutes, free).
   - `"none"`: the customer sends you the PDF with the phone's share sheet (text, email, AirDrop…).
   - `"web3forms"`: make a free access key at [web3forms.com](https://web3forms.com).
     The order details arrive by email. **PDF attachments need Web3Forms Pro**.
     On the free plan the app sends the order without the PDF and asks the customer to tap **Share PDF to us**.
   - `"emailjs"`: [emailjs.com](https://www.emailjs.com). In your template, add a
     *Variable Attachment* with parameter name `pdf_file` and file name `{{pdf_name}}`,
     and use `{{message}}` for the order summary. The free plan caps how big an email can be.
     If the PDF is too big, the order is sent without it and the customer is asked to share it.

Everything in `config.js` is public once the site is online. Only put keys there
that are designed to be public, such as a Web3Forms access key or an EmailJS public key.

## Put it online (free)

**GitHub Pages:** push this folder to a GitHub repo. Then go to **Settings → Pages →
Deploy from branch → `main` / root**. The site appears at
`https://<user>.github.io/<repo>/`. Netlify and Vercel also work: drag the folder in,
with no build command.

Voice input and the camera need HTTPS, and all of these hosts provide it. To try it
on your computer, run `python -m http.server` in this folder and open
<http://localhost:8000>. Opening `index.html` directly from disk will not work.

## Files

```
index.html               page markup
css/styles.css           mobile-first styles
js/config.js             ← your settings
js/tag-layout.js         port of draw_tag(); renders both the PDF (pdf-lib) and the preview (canvas)
js/parser.js             voice / OCR text → item fields
js/app.js                UI, storage, import, checkout
logo.png                 default tag logo (sellers can upload their own in ⚙️ settings)
icons/                   TagJot app icon (SVG + PNG); manifest.webmanifest for "Add to Home Screen"
js/logo-data.js          logo.png embedded as base64 so the PDF logo works even from file://
                         (after replacing logo.png, run: python tools/embed_logo.py)
templates/               Excel + CSV import templates
js/workbook.js           seller workbook builder (ExcelJS), shared by the app and tools/make_templates.js
tools/make_templates.js  rebuilds the Excel + CSV templates (needs exceljs: npm i exceljs@4.4.0)
tests/parser.test.js     node tests/parser.test.js
tests/break.layout.js    edge-case layout checks (needs pdf-lib + jsbarcode@3.12: npm i pdf-lib jsbarcode)
```

Libraries load from CDNs: pdf-lib 1.17.1 and JsBarcode 3.12.3 when the page opens.
Tesseract.js 5, SheetJS 0.20.3, ExcelJS 4.4.0 and EmailJS load only when they are first used.
Note that JsBarcode **3.12+** is required, because earlier versions have no CODE93.

## Tag styles

⚙️ Settings → **Tag style**:

- **Sale template** (default): the layout of the sale's own printed tag
  ([littlet-tag-template.pdf](https://littletsale.com/wp-content/uploads/2020/07/littlet-tag-template.pdf)).
  Positions were measured from that PDF, and an overlay check puts every element within about 1 pt.
  - The logo, then lowercase `boy` / `girl` circles.
  - One row of field lines with labels under them: **donate=D (optional)**, **size** and **consignor #**.
    Values print on the lines. Donate = Yes prints a **D**. Otherwise the donate line stays blank, so the seller can write a D by hand.
  - The description sits above a bracket line labelled *description*.
  - The barcode goes where the template says "place barcode sticker here".
  - Month sizes are shortened to fit the short size line ("12-18 months" → "12-18M").
- **Classic:** the original Python/ReportLab layout described below.

The barcode data is identical in both styles.

## How the tags match the Python version

These were checked against ReportLab output, both pixel by pixel and by bar positions:

- **Barcode:** Code 93 with 1.05 pt modules, 32 pt tall, no quiet zone, centered at `y − 210`.
  It encodes `{ID}${price:.2f}`, plus `ND` when Discount ≠ Y. Like ReportLab, it is uppercased,
  and characters Code 93 can't encode are dropped.
- **Text under the barcode:** Helvetica-Bold 11.
  - Discounted tags: the ID at center − 52 and the price at center + 14.
  - Other tags: the ID at center − 64, the price centered, and "No Disc" right-aligned at center + 64.
- **Description wrapping:** measured in Helvetica 12 and drawn in Helvetica 9, just like `split_text()`.

Intentional differences:

- **"Boy / Girl" labels** are always Helvetica-Bold 11. In the Python script the first tag on each
  page used Helvetica 12, because ReportLab resets the font at each new page.
- **Size of `N/A` (or blank)** prints no size line. The Python script printed "size N/A".
- **Spreadsheet import** skips rows with no Description and no Price (for example, rows that only have a
  pre-filled ID). It also skips rows whose `Inclusion Flag` is `N`.
- **Long descriptions:** the app warns when a description wraps past 3 lines,
  because at that length it runs into the barcode.
