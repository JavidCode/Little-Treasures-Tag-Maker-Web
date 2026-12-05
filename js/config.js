/*
 * TagJot — owner settings.
 * This is the ONLY file you need to edit before publishing.
 * Everything here is visible to anyone who opens the site, so never put a
 * password or private API secret in it. (Web3Forms access keys and EmailJS
 * public keys are designed to be public.)
 */
window.LT_CONFIG = {
  // Shown on the confirmation screen and in share messages.
  ownerName: "Print & Deliver",
  ownerEmail: "",          // e.g. "you@example.com" — used for the "Email it to me" backup button
  ownerPhone: "",          // e.g. "5025551234" — used for the "Text it to me" backup button

  // Payment handles shown after checkout. Leave "" to hide an option.
  venmoHandle: "",         // without the @, e.g. "Little-Treasures"
  cashAppHandle: "",       // without the $, e.g. "LittleTreasures"

  pricing: {
    perPage: 0.35,         // B&W cardstock printing, 9 tags per page
    cutPerPage: 0.15,      // optional pre-cutting
    deliveryFee: 5.0,      // Louisville delivery
    freeDeliveryPages: 15  // delivery is free at this many pages or more
  },

  // How Print & Deliver orders reach you.
  //   "drive"     → RECOMMENDED. Your own Google Drive folder + Google Sheet order list
  //                 (set up with apps-script/SETUP.md, then paste the Web app URL below)
  //   "none"      → no inbox; the customer shares the PDF to you with the share sheet
  //   "web3forms" → https://web3forms.com (free plan sends the order; PDF attachment needs Pro)
  //   "emailjs"   → https://www.emailjs.com (template needs a "Variable Attachment" named pdf_file)
  // Tag prices must be whole dollars ($3, not $2.50). Set false to allow cents.
  wholeDollarsOnly: true,

  // Footer link to the sale's own page (consignor registration, dates, rules).
  links: { salePage: "https://littletsale.com/location/louisville/" },

  emailProvider: "none",

  drive: {
    webAppUrl: ""          // e.g. "https://script.google.com/macros/s/AKfy.../exec"
  },

  web3forms: {
    accessKey: ""
  },

  emailjs: {
    publicKey: "",
    serviceId: "",
    templateId: ""
  }
};
