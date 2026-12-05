# Little Treasures Tag Maker (Web)

A phone-friendly web app that makes print-ready consignment tags for the
**Little Treasures Kids Sale** (Louisville, KY). Everything runs in the browser.
There is no server, no build step and no account.

It is the web version of `Little_Treasures_Tag_Generator_Working_Version.py`
(in the *Little Treasures Tag Generate (Excel_To_PDF)* repo). It uses the same
3 × 3 Letter layout, the same Code 93 barcode data and the same text positions.

## What sellers can do

| Add items | How |
|---|---|
| 🎙️ **Speak** | Tap the mic and say *"Boy, size 3T, Carter's coat, 12 dollars, yes discount, yes donate"*. Say "next item" to add several at once. |
| 📷 **Snap list** | Take a photo of a written list. It is read on the phone with Tesseract.js, and the user reviews the items before adding them. |
| 📊 **Excel / Type** | Use the quick-add form, or import `.xlsx` / `.xls` / `.csv`. Your inventory workbooks import as-is. |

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
4. `emailProvider`: how orders reach you:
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
js/logo-data.js          logo.png embedded as base64 so the PDF logo works even from file://
                         (after replacing logo.png, run: python tools/embed_logo.py)
templates/               Excel + CSV import templates
tools/make_template.py   rebuilds the templates (python tools/make_template.py)
tests/parser.test.js     node tests/parser.test.js
tests/break.layout.js    edge-case layout checks (needs pdf-lib + jsbarcode@3.12: npm i pdf-lib jsbarcode)
```

Libraries load from CDNs: pdf-lib 1.17.1 and JsBarcode 3.12.3 when the page opens.
Tesseract.js 5, SheetJS 0.20.3 and EmailJS load only when they are first used.
Note that JsBarcode **3.12+** is required, because earlier versions have no CODE93.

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
