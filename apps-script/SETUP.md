# Print order inbox: Google Drive + Google Sheet

Print & Deliver orders land in **your** Google account:

- **The tag PDFs** go into a Drive folder called **Little Treasures Print Orders**.
- **The orders** go into a Google Sheet, one row per order:
  - Received, Order #, Status, Name, Consignor ID, Phone, Fulfillment, Address, Payment, Tags, Pages, Pre-cut, Total, Notes
  - a link to the PDF
- **You get an email** for every new order.

The Sheet is your admin panel. Open it in the **Google Sheets app** on your phone,
change **Status** as you go (New → Printing → Ready → Delivered → Paid), and tap the
PDF link to print. Each row is colored by its status.

It's free, and nothing is stored anywhere except your own Google account.

## Setup (about 5 minutes, once)

1. Go to [sheets.new](https://sheets.new) to create a Google Sheet. Name it **Little Treasures Print Orders**.
2. In the Sheet, open **Extensions → Apps Script**.
3. Delete what's in the editor. Paste in everything from [`Code.gs`](Code.gs), then click **💾 Save**.
4. In the toolbar, pick the **`setup`** function and click **▶ Run**.
   - Google asks for permission. Click **Review permissions**, choose your account, then
     **Advanced → Go to (project) (unsafe) → Allow**. The "unsafe" wording appears for
     any script that hasn't been through Google's review. This one is yours.
   - When it finishes, the Sheet has an **Orders** tab, and the PDF folder exists in your Drive.
5. Click **Deploy → New deployment**, then the ⚙️ gear → **Web app**, and set:
   - Description: `Tag orders`
   - Execute as: **Me**
   - Who has access: **Anyone**. This is needed so customers' phones can send orders
     without signing in. It only lets them *add* orders. Nobody can read your Sheet or Drive.
6. Click **Deploy** and copy the **Web app URL**. It ends in `/exec`.
7. In the Tag Maker repo, edit `js/config.js`:

   ```js
   emailProvider: "drive",
   drive: { webAppUrl: "https://script.google.com/macros/s/XXXXXXXX/exec" },
   ```

   Commit and push. GitHub Pages updates in about a minute.

**Test it:** open the Web app URL in a browser. You should see
`{"ok":true,"service":"Little Treasures print orders"}`. Then place a test order in the app.
A row should appear in the Sheet and a PDF in the folder.

## If you change Code.gs later

Use **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**.
This keeps the same URL. If you choose *New deployment* instead, you get a new URL,
and you'd have to update `config.js`.

## Good to know

- **Email limit:** about 100 emails a day on a free Google account. If you hit it, orders
  are still saved; you just don't get the email for them.
- **Turning off emails:** set `SEND_EMAIL: false` at the top of `Code.gs`, then redeploy as above.
- **Spam protection:** the script only accepts real PDFs (up to 10 MB) with the required fields.
  It also neutralizes text that could act as a spreadsheet formula. If you ever get junk orders,
  set the Status to *Canceled* or delete the row.
