/*
 * Tag layout — a direct port of draw_tag() from
 * Little_Treasures_Tag_Generator_Working_Version.py (ReportLab).
 *
 * All coordinates are PDF points with the origin at the bottom-left of a
 * US Letter page (612 x 792), exactly like ReportLab. The same layout code
 * drives two renderers: pdf-lib (the real PDF) and a <canvas> (live preview).
 */
(function (global) {
  "use strict";

  var PAGE_W = 612;
  var PAGE_H = 792;
  var TAG_W = PAGE_W / 3;   // 204
  var TAG_H = PAGE_H / 3;   // 264
  var MARGIN = 10;
  var TAGS_PER_PAGE = 9;

  var BAR_WIDTH = 1.05;     // Standard93(barWidth=1.05)
  var BAR_HEIGHT = 32;
  // "official": the sale's printed tag template (littlet-tag-template.pdf): values sit on
  // field lines (donate=D, size, consignor #) with labels under them.
  // "classic": the original Python/ReportLab layout.
  var STYLE = "official";
  function setStyle(s) { STYLE = s === "classic" ? "classic" : "official"; }      // Standard93(barHeight=32)
  var CODE93_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%";

  // Font metrics, filled in by init() from pdf-lib's built-in Helvetica AFM data
  // so wrapping and centering are identical in the preview and the PDF.
  var metrics = null;

  async function init() {
    if (metrics) return metrics;
    var PDFLib = global.PDFLib;
    var doc = await PDFLib.PDFDocument.create();
    var regular = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
    var bold = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
    metrics = { Helvetica: regular, "Helvetica-Bold": bold };
    return metrics;
  }

  // ---- text helpers -------------------------------------------------------

  var safeCharCache = {};
  // Standard PDF fonts only cover WinAnsi; swap anything else for a close ASCII char.
  function sanitize(text) {
    var s = String(text == null ? "" : text);
    if (!metrics) return s;
    var out = "";
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (safeCharCache[ch] === undefined) {
        try {
          metrics.Helvetica.encodeText(ch);
          safeCharCache[ch] = ch;
        } catch (e) {
          var plain = ch.normalize ? ch.normalize("NFKD").replace(/[̀-ͯ]/g, "") : "";
          var ok = plain;
          try { metrics.Helvetica.encodeText(plain); } catch (e2) { ok = ""; }
          safeCharCache[ch] = ok;
        }
      }
      out += safeCharCache[ch];
    }
    return out;
  }

  function stringWidth(text, font, size) {
    return metrics[font].widthOfTextAtSize(text, size);
  }

  // Port of split_text(). Note: the Python measures with the canvas's current
  // font at call time, which is always Helvetica 12 (set just before), even
  // though the lines are then drawn at Helvetica 9. We keep that behavior.
  function splitText(text, maxWidth) {
    var words = [];
    // Hard-break any single word too wide for the tag (URLs, run-together text).
    String(text).split(/\s+/).filter(Boolean).forEach(function (w) {
      while (stringWidth(w, "Helvetica", 12) > maxWidth && w.length > 1) {
        var n = w.length - 1;
        while (n > 1 && stringWidth(w.slice(0, n), "Helvetica", 12) > maxWidth) n--;
        words.push(w.slice(0, n));
        w = w.slice(n);
      }
      words.push(w);
    });
    if (!words.length) return [""];
    var lines = [];
    var current = words[0];
    for (var i = 1; i < words.length; i++) {
      var test = current + " " + words[i];
      if (stringWidth(test, "Helvetica", 12) <= maxWidth) {
        current = test;
      } else {
        lines.push(current.trim());
        current = words[i];
      }
    }
    lines.push(current.trim());
    return lines;
  }

  // ---- data helpers -------------------------------------------------------

  function toNumber(v) {
    if (typeof v === "number") return isFinite(v) ? v : 0;
    var n = parseFloat(String(v == null ? "" : v).replace(/[^0-9.\-]/g, ""));
    return isFinite(n) ? n : 0;
  }

  function formatPrice(price) {
    return "$" + toNumber(price).toFixed(2);
  }

  function yn(v, fallback) {
    var s = String(v == null ? "" : v).trim().toUpperCase();
    if (s === "Y" || s === "N") return s;
    return fallback;
  }

  // f"{consignor}{price}" or f"{consignor}{price}ND"
  function barcodeInfo(tag, consignorId) {
    var consignorStr = String(consignorId == null ? "" : consignorId).trim();
    var formatted = formatPrice(tag.price);
    var discounted = yn(tag.discount, "N") === "Y";
    var data = consignorStr + formatted + (discounted ? "" : "ND");
    // ReportLab Standard93.validate(): uppercase, silently drop unsupported chars.
    var validated = data.toUpperCase().split("").filter(function (c) {
      return CODE93_CHARS.indexOf(c) !== -1;
    }).join("");
    return { consignorStr: consignorStr, formattedPrice: formatted, discounted: discounted, data: data, validated: validated };
  }

  // Returns [[x, width], ...] bar runs, relative to the barcode's left edge.
  // Bars use ReportLab's 1.05pt module. If that would be wider than the tag
  // (long ID + big price), shrink the module down to MIN_BAR_WIDTH so the
  // barcode never prints onto the neighbouring tag; past that it's "too long".
  var MIN_BAR_WIDTH = 0.8;
  var MAX_BARCODE_WIDTH = TAG_W - 2 * MARGIN;

  function code93Bars(validated) {
    if (!validated) return null;
    var target = {};
    global.JsBarcode(target, validated, { format: "CODE93" });
    var modules = (target.encodings || []).map(function (e) { return e.data; }).join("");
    if (!modules) return null;
    var bars = [];
    var i = 0;
    while (i < modules.length) {
      if (modules[i] === "1") {
        var start = i;
        while (i < modules.length && modules[i] === "1") i++;
        bars.push([start, i - start]);
      } else {
        i++;
      }
    }
    var bw = Math.min(BAR_WIDTH, MAX_BARCODE_WIDTH / modules.length);
    if (bw < MIN_BAR_WIDTH) return { tooLong: true };
    return {
      bars: bars.map(function (b) { return [b[0] * bw, b[1] * bw]; }),
      width: modules.length * bw,
      moduleWidth: bw
    };
  }

  function descriptionLines(tag) {
    if (STYLE === "official") return wrapWords(sanitize(tag.description || ""), OFF.descWidth, "Helvetica", OFF.descPt);
    return splitText(sanitize(tag.description || ""), TAG_W - 2 * MARGIN);
  }
  // Plain word wrap at the drawn size (long words are hard-broken).
  function wrapWords(text, maxW, font, pt) {
    var out = [], cur = "";
    String(text).split(/\s+/).filter(Boolean).forEach(function (word) {
      while (stringWidth(word, font, pt) > maxW) {
        var k = word.length - 1;
        while (k > 1 && stringWidth(word.slice(0, k), font, pt) > maxW) k--;
        if (cur) { out.push(cur); cur = ""; }
        out.push(word.slice(0, k)); word = word.slice(k);
      }
      var next = cur ? cur + " " + word : word;
      if (stringWidth(next, font, pt) <= maxW) cur = next;
      else { if (cur) out.push(cur); cur = word; }
    });
    if (cur) out.push(cur);
    return out;
  }

  // Description lines start at consignor_y - 20 and move down; more than 3 lines
  // runs into the barcode (which tops out at y - 178).
  function layoutWarnings(tag, consignorId) {
    var w = [];
    var lines = descriptionLines(tag).filter(Boolean);
    if (lines.length > (STYLE === "official" ? OFF.descMaxLines : 3)) w.push("Description is long and may overlap the barcode");
    if (!(toNumber(tag.price) > 0)) w.push("No price");
    if (consignorId !== undefined) {
      var code = null;
      try { code = code93Bars(barcodeInfo(tag, consignorId).validated); } catch (e) { code = null; }
      if (!code || code.tooLong) w.push("Barcode too long — shorten the price or Consignor ID");
    }
    return w;
  }

  // ---- the layout itself ----------------------------------------------------

  /*
   * r = renderer with:
   *   image(x, y, w, h)                 bottom-left anchored, stretched
   *   placeholderLogo(x, y, w, h)
   *   circle(cx, cy, radius, filled)
   *   text(str, x, y, font, size, gray) left-aligned at baseline (gray 0 = black)
   *   rect(x, y, w, h)                  filled black
   *   line(x1, y1, x2, y2, gray, width) thin rule (write-in lines)
   */
  // Official template geometry, in points from the tag's top-left corner (measured from the sale's PDF).
  var OFF = {
    dx: 1,                                   // their tags are 202pt wide, ours 204: center the layout
    logo: { x: 12.6, t: 13.3, w: 184, h: 60 },
    circleT: 82.1, circleR: 4.2, boyX: 115.6, girlX: 156.6, boyLabelX: 124.1, girlLabelX: 164.7, genderLabelT: 84.6,
    fieldT: 117.7, fields: { donate: [17.0, 57.5], size: [61.4, 106.7], consignor: [111.5, 186.8] },
    labelT: 127.6, label2T: 135.6, valueT: 114.6, valuePt: 11, labelPt: 8,
    descT: 189.7, descL: 17.4, descR: 184.8, tick: 4.9, descLabelT: 200.2, descPt: 9, descLead: 10.5, descBottomT: 182.5,
    descWidth: 160, descMaxLines: 4,
    barTopT: 208, barTextT: 252
  };

  function drawOfficialTag(r, tag, x, y, consignorId, hasLogo) {
    var X = function (v) { return x + OFF.dx + v; }, Y = function (t) { return y - t; };
    var L = OFF.logo;
    if (hasLogo) r.image(X(L.x), Y(L.t + L.h), L.w, L.h);
    else r.placeholderLogo(X(L.x), Y(L.t + L.h), L.w, L.h);

    // boy / girl: filled circle = chosen, empty = circle it by hand
    var gender = String(tag.gender || "").toLowerCase();
    r.circle(X(OFF.boyX), Y(OFF.circleT), OFF.circleR, gender === "boy");
    r.circle(X(OFF.girlX), Y(OFF.circleT), OFF.circleR, gender === "girl");
    r.text("boy", X(OFF.boyLabelX), Y(OFF.genderLabelT), "Helvetica", 8);
    r.text("girl", X(OFF.girlLabelX), Y(OFF.genderLabelT), "Helvetica", 8);

    // Field lines with labels under them; printed values sit on the lines.
    function field(span, value, label, label2) {
      var a = X(span[0]), b = X(span[1]), cx = (a + b) / 2;
      r.line(a, Y(OFF.fieldT), b, Y(OFF.fieldT), 0, 0.7);
      centeredText(r, label, cx, Y(OFF.labelT), "Helvetica", OFF.labelPt);
      if (label2) centeredText(r, label2, cx, Y(OFF.label2T), "Helvetica", OFF.labelPt);
      if (!value) return;
      var pt = OFF.valuePt, maxW = b - a - 2, txt = value;
      while (pt > 6 && stringWidth(txt, "Helvetica-Bold", pt) > maxW) pt -= 0.5;
      while (txt.length > 2 && stringWidth(txt, "Helvetica-Bold", pt) > maxW) txt = txt.slice(0, -2) + "…";
      centeredText(r, txt, cx, Y(OFF.valueT), "Helvetica-Bold", pt);
    }
    var size = sanitize(String(tag.size == null ? "" : tag.size).trim());
    if (/^(nan|n\/?a)$/i.test(size)) size = "";
    // The size line is short: "12-18 months" -> "12-18M".
    size = size.replace(/^(\d+(?:\s*-\s*\d+)?)\s*(?:months?|mos?\.?|mths?)$/i, function (m, n) { return n.replace(/\s+/g, "") + "M"; });
    // Donate: "D" when yes; blank (to write a D by hand) when no or undecided.
    field(OFF.fields.donate, yn(tag.donate, "N") === "Y" ? "D" : "", "donate=D", "(optional)");
    field(OFF.fields.size, size, "size");
    field(OFF.fields.consignor, sanitize(String(consignorId).trim()), "consignor #");

    // Description: written just above a bracket line, labelled under it.
    var lines = descriptionLines(tag).filter(Boolean);
    var cx = X((OFF.descL + OFF.descR) / 2);
    lines.slice(0, OFF.descMaxLines + 1).forEach(function (line, i, arr) {
      centeredText(r, line, cx, Y(OFF.descBottomT - (arr.length - 1 - i) * OFF.descLead), "Helvetica", OFF.descPt);
    });
    r.line(X(OFF.descL), Y(OFF.descT), X(OFF.descR), Y(OFF.descT), 0, 0.7);
    r.line(X(OFF.descL), Y(OFF.descT), X(OFF.descL), Y(OFF.descT - OFF.tick), 0, 0.7);
    r.line(X(OFF.descR), Y(OFF.descT), X(OFF.descR), Y(OFF.descT - OFF.tick), 0, 0.7);
    centeredText(r, "description", cx, Y(OFF.descLabelT), "Helvetica", OFF.labelPt);

    // Barcode where the template says "place barcode sticker here".
    var info = barcodeInfo(tag, consignorId);
    var code = null;
    try { code = code93Bars(info.validated); } catch (e) { code = null; }
    var bcY = Y(OFF.barTopT + BAR_HEIGHT);
    var mid = x + TAG_W / 2;
    if (code && !code.tooLong) {
      var bcX = x + (TAG_W - code.width) / 2;
      code.bars.forEach(function (b) { r.rect(bcX + b[0], bcY, b[1], BAR_HEIGHT); });
      drawBarcodeText(r, info, mid, Y(OFF.barTextT), bcX, code.width);
    } else {
      centeredText(r, code && code.tooLong ? "Barcode too long" : "Barcode Error", mid, Y(OFF.barTopT + 16), "Helvetica", 8);
    }
  }

  function drawTag(r, tag, position, consignorId, hasLogo) {
    var x = (position % 3) * TAG_W;
    var y = PAGE_H - Math.floor(position / 3) * TAG_H;
    if (STYLE === "official") return drawOfficialTag(r, tag, x, y, consignorId, hasLogo);

    // Logo: drawInlineImage(x + margin, y - 40 - margin, width=tag_width - 2*margin, height=40)
    if (hasLogo) r.image(x + MARGIN, y - 40 - MARGIN, TAG_W - 2 * MARGIN, 40);
    else r.placeholderLogo(x + MARGIN, y - 40 - MARGIN, TAG_W - 2 * MARGIN, 40);

    // Gender circles
    var boyX = x + TAG_W / 4;
    var girlX = x + 3 * TAG_W / 4;
    var circleY = y - MARGIN - 50;
    var gender = String(tag.gender || "").toLowerCase();
    r.circle(boyX, circleY, 5, gender === "boy");
    r.circle(girlX, circleY, 5, gender === "girl");
    r.text("Boy", boyX + 10, circleY - 5, "Helvetica-Bold", 11);
    r.text("Girl", girlX + 10, circleY - 5, "Helvetica-Bold", 11);

    // Donate=D  (or "Donate  Y  N" to circle by hand when left undecided)
    if (yn(tag.donate, "N") === "Y") {
      r.text("Donate=D", x + MARGIN, y - MARGIN - 70, "Helvetica", 10);
    } else if (tag.donate === "?") {
      r.text("Donate   Y   N", x + MARGIN, y - MARGIN - 70, "Helvetica", 9, 0.3);
    }

    // size / consignor (Helvetica 12, centered)
    var size = sanitize(String(tag.size == null ? "" : tag.size).trim());
    var centerX = x + TAG_W / 2;
    if (size && size.toLowerCase() !== "nan") {
      // Shrink an unusually long size to fit, then trim it.
      var sizeText = "size " + size, sizePt = 12, maxW = TAG_W - 2 * MARGIN;
      while (sizePt > 8 && stringWidth(sizeText, "Helvetica", sizePt) > maxW) sizePt -= 0.5;
      while (sizeText.length > 6 && stringWidth(sizeText, "Helvetica", sizePt) > maxW) sizeText = sizeText.slice(0, -2) + "…";
      centeredText(r, sizeText, centerX, y - MARGIN - 90, "Helvetica", sizePt);
    } else if (tag.writeIn) {
      // Quick tags: a light "size ____" line to write on.
      r.text("size", centerX - 58, y - MARGIN - 90, "Helvetica", 11, 0.4);
      r.line(centerX - 32, y - MARGIN - 91, centerX + 58, y - MARGIN - 91, 0.6, 0.6);
    }
    var consignorY = y - MARGIN - 110;
    centeredText(r, "consignor # " + sanitize(String(consignorId).trim()), centerX, consignorY, "Helvetica", 12);

    // Description (Helvetica 9, centered, vertically offset by half its height)
    var lines = descriptionLines(tag);
    if (!lines.filter(Boolean).length) {
      // Blank description: two light lines for hand-writing (they stay clear of the barcode at y - 178).
      r.line(x + 22, y - 146, x + TAG_W - 22, y - 146, 0.6, 0.6);
      r.line(x + 22, y - 165, x + TAG_W - 22, y - 165, 0.6, 0.6);
    }
    var lineHeight = 10;
    var yText = consignorY - 2 * lineHeight;
    yText -= (lines.length * lineHeight) / 2;
    lines.forEach(function (line) {
      if (line) centeredText(r, line, centerX, yText, "Helvetica", 9);
      yText -= lineHeight;
    });

    // Code 93 barcode at y - margin - 200, centered, no quiet zone
    var info = barcodeInfo(tag, consignorId);
    var code = null;
    try { code = code93Bars(info.validated); } catch (e) { code = null; }
    var bcY = y - MARGIN - 200;
    if (code && !code.tooLong) {
      var bcX = x + (TAG_W - code.width) / 2;
      code.bars.forEach(function (b) { r.rect(bcX + b[0], bcY, b[1], BAR_HEIGHT); });
      drawBarcodeText(r, info, centerX, bcY - 14, bcX, code.width);
    } else {
      centeredText(r, code && code.tooLong ? "Barcode too long" : "Barcode Error", centerX, y - MARGIN - 195, "Helvetica", 8);
    }
  }

  // Python positions (ID at center-52/-64, price at +14/centered, "No Disc" at +64).
  // Only if a long ID or price would make those overlap do we fall back to
  // spreading the parts across the barcode width.
  function drawBarcodeText(r, info, cx, textY, bcX, bcW) {
    var F = "Helvetica-Bold", pt = 11, gap = 4;
    var cs = sanitize(info.consignorStr), pr = info.formattedPrice;
    function w(t) { return stringWidth(t, F, pt); }
    var parts = info.discounted
      ? [[cs, cx - 52], [pr, cx + 14]]
      : [[cs, cx - 64], [pr, cx - w(pr) / 2], ["No Disc", cx + 64 - w("No Disc")]];
    var overlaps = parts.some(function (p, i) { return i > 0 && parts[i - 1][1] + w(parts[i - 1][0]) + gap > p[1]; });
    if (overlaps) {
      var left = Math.min(bcX, cx - 64), right = Math.max(bcX + bcW, cx + 64);
      var total = parts.reduce(function (a, p) { return a + w(p[0]); }, 0);
      while (pt > 8 && total + gap * (parts.length - 1) > right - left) { pt -= 0.5; total = parts.reduce(function (a, p) { return a + w(p[0]); }, 0); }
      var space = (right - left - total) / Math.max(1, parts.length - 1);
      var xx = left;
      parts = parts.map(function (p) { var q = [p[0], xx]; xx += w(p[0]) + space; return q; });
    }
    parts.forEach(function (p) { r.text(p[0], p[1], textY, F, pt); });
  }

  function centeredText(r, str, cx, y, font, size) {
    r.text(str, cx - stringWidth(str, font, size) / 2, y, font, size);
  }

  // ---- pdf-lib renderer -------------------------------------------------------

  async function loadLogoImage(doc, bytes, mime) {
    if (!bytes) return null;
    try {
      if (/png/i.test(mime)) return await doc.embedPng(bytes);
      if (/jpe?g/i.test(mime)) return await doc.embedJpg(bytes);
      try { return await doc.embedPng(bytes); } catch (e) { return await doc.embedJpg(bytes); }
    } catch (e) {
      return null; // Python: except: pass
    }
  }

  /*
   * tags: [{gender, size, description, price, discount, donate}]
   * logo: {bytes: Uint8Array, mime: string} or null
   * returns Uint8Array of the finished PDF
   */
  async function buildPdf(tags, consignorId, logo) {
    await init();
    var PDFLib = global.PDFLib;
    var doc = await PDFLib.PDFDocument.create();
    doc.setTitle("Little Treasures Tags - Consignor " + consignorId);
    doc.setCreator("Little Treasures Tag Maker");
    var fonts = {
      Helvetica: await doc.embedFont(PDFLib.StandardFonts.Helvetica),
      "Helvetica-Bold": await doc.embedFont(PDFLib.StandardFonts.HelveticaBold)
    };
    var logoImage = logo ? await loadLogoImage(doc, logo.bytes, logo.mime) : null;
    var black = PDFLib.rgb(0, 0, 0);

    for (var i = 0; i < tags.length; i += TAGS_PER_PAGE) {
      var page = doc.addPage([PAGE_W, PAGE_H]);
      var r = pdfRenderer(page, fonts, logoImage, black);
      for (var j = 0; j < TAGS_PER_PAGE && i + j < tags.length; j++) {
        drawTag(r, tags[i + j], j, consignorId, !!logoImage);
      }
      drawDashedLines(page, black);
    }
    return doc.save();
  }

  function pdfRenderer(page, fonts, logoImage, black) {
    return {
      image: function (x, y, w, h) { page.drawImage(logoImage, { x: x, y: y, width: w, height: h }); },
      placeholderLogo: function () { /* PDF without a logo: leave the banner area blank, like the Python fallback */ },
      circle: function (cx, cy, radius, filled) {
        page.drawEllipse({ x: cx, y: cy, xScale: radius, yScale: radius, borderColor: black, borderWidth: 1, color: filled ? black : undefined });
      },
      text: function (str, x, y, font, size, gray) {
        if (!str) return;
        page.drawText(str, { x: x, y: y, size: size, font: fonts[font], color: gray ? global.PDFLib.grayscale(gray) : black });
      },
      rect: function (x, y, w, h) {
        page.drawRectangle({ x: x, y: y, width: w, height: h, color: black, borderWidth: 0 });
      },
      line: function (x1, y1, x2, y2, gray, width) {
        page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: width || 0.6, color: global.PDFLib.grayscale(gray || 0) });
      }
    };
  }

  // draw_dashed_lines(): setDash(2, 2), 1pt lines at thirds
  function drawDashedLines(page, black) {
    for (var i = 1; i < 3; i++) {
      var x = i * (PAGE_W / 3);
      var y = i * (PAGE_H / 3);
      page.drawLine({ start: { x: 0, y: y }, end: { x: PAGE_W, y: y }, thickness: 1, color: black, dashArray: [2, 2] });
      page.drawLine({ start: { x: x, y: 0 }, end: { x: x, y: PAGE_H }, thickness: 1, color: black, dashArray: [2, 2] });
    }
  }

  // ---- canvas preview renderer --------------------------------------------------

  // Renders one tag (as if at grid position 0) onto a canvas.
  function renderPreview(canvas, tag, consignorId, logoImg) {
    if (!metrics) return;
    var cssWidth = canvas.clientWidth || 204;
    var scale = cssWidth / TAG_W;
    var dpr = global.devicePixelRatio || 1;
    canvas.width = Math.round(TAG_W * scale * dpr);
    canvas.height = Math.round(TAG_H * scale * dpr);
    var ctx = canvas.getContext("2d");
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, TAG_W, TAG_H);

    // Page coords -> canvas coords for position 0 (top-left tag).
    function cy(y) { return PAGE_H - y; }

    var hasLogo = !!(logoImg && logoImg.complete && logoImg.naturalWidth);
    var r = {
      image: function (x, y, w, h) { ctx.drawImage(logoImg, x, cy(y + h), w, h); },
      placeholderLogo: function (x, y, w, h) {
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = "#bbb";
        ctx.strokeRect(x + 0.5, cy(y + h) + 0.5, w - 1, h - 1);
        ctx.fillStyle = "#999";
        ctx.font = "9px Helvetica, Arial, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("logo", x + w / 2, cy(y + h / 2) + 3);
        ctx.restore();
      },
      circle: function (x, y, radius, filled) {
        ctx.beginPath();
        ctx.arc(x, cy(y), radius, 0, Math.PI * 2);
        ctx.lineWidth = 1;
        ctx.strokeStyle = "#000";
        if (filled) { ctx.fillStyle = "#000"; ctx.fill(); }
        ctx.stroke();
      },
      text: function (str, x, y, font, size, gray) {
        if (!str) return;
        var g = Math.round((gray || 0) * 255);
        ctx.fillStyle = "rgb(" + g + "," + g + "," + g + ")";
        ctx.textAlign = "left";
        ctx.textBaseline = "alphabetic";
        ctx.font = (font === "Helvetica-Bold" ? "bold " : "") + size + "px Helvetica, Arial, sans-serif";
        ctx.fillText(str, x, cy(y));
      },
      rect: function (x, y, w, h) {
        ctx.fillStyle = "#000";
        ctx.fillRect(x, cy(y + h), w, h);
      },
      line: function (x1, y1, x2, y2, gray, width) {
        var g = Math.round((gray || 0) * 255);
        ctx.save();
        ctx.setLineDash([]);
        ctx.strokeStyle = "rgb(" + g + "," + g + "," + g + ")";
        ctx.lineWidth = width || 0.6;
        ctx.beginPath(); ctx.moveTo(x1, cy(y1)); ctx.lineTo(x2, cy(y2)); ctx.stroke();
        ctx.restore();
      }
    };
    drawTag(r, tag, 0, consignorId, hasLogo);
  }

  global.LTLayout = {
    setStyle: setStyle, getStyle: function () { return STYLE; },
    PAGE_W: PAGE_W, PAGE_H: PAGE_H, TAG_W: TAG_W, TAG_H: TAG_H, TAGS_PER_PAGE: TAGS_PER_PAGE,
    init: init,
    buildPdf: buildPdf,
    renderPreview: renderPreview,
    barcodeInfo: barcodeInfo,
    code93Bars: code93Bars,
    formatPrice: formatPrice,
    layoutWarnings: layoutWarnings,
    toNumber: toNumber,
    drawTag: drawTag,           // exposed for tests (tests/layout.test.js)
    stringWidth: function (t, f, s) { return stringWidth(t, f, s); }
  };
})(typeof window !== "undefined" ? window : globalThis);
