/*
 * Natural-language item parser for voice and OCR input.
 *
 *   "Boy, size 3T, Carter's coat, 12 dollars, yes discount, yes donate"
 *     -> { gender: "Boy", size: "3T", description: "Carter's coat", price: 12, discount: "Y", donate: "Y" }
 *
 * Works in the browser (window.LTParser) and in Node (module.exports) for tests.
 */
(function (global) {
  "use strict";

  var ONES = {
    zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
    ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
    seventeen: 17, eighteen: 18, nineteen: 19
  };
  var TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  var NUM_WORD = "(?:" + Object.keys(ONES).concat(Object.keys(TENS)).concat(["hundred", "a"]).join("|") + ")";

  function wordsToNumber(phrase) {
    var total = 0, current = 0, seen = false;
    phrase.toLowerCase().split(/[\s-]+/).forEach(function (w) {
      if (w in ONES) { current += ONES[w]; seen = true; }
      else if (w in TENS) { current += TENS[w]; seen = true; }
      else if (w === "hundred") { current = (current || 1) * 100; seen = true; }
      else if (w === "a") { /* "a hundred" */ }
    });
    total += current;
    return seen ? total : null;
  }

  // "twelve dollars" -> "12 dollars", "size three t" -> "size 3 t", "two fifty" stays as words.
  function normalizeNumberWords(s) {
    var re = new RegExp("\\b(" + NUM_WORD + "(?:[\\s-]+" + NUM_WORD + ")*)\\b(?=\\s*(?:dollars?|bucks?|cents?|each\\b|apiece\\b|t\\b|months?|mo\\b|years?|yrs?\\b))", "gi");
    s = s.replace(re, function (m) {
      var n = wordsToNumber(m);
      return n == null ? m : String(n);
    });
    // "size two" / "size three t"
    s = s.replace(new RegExp("\\b(size)\\s+(" + NUM_WORD + "(?:[\\s-]+" + NUM_WORD + ")*)\\b", "gi"), function (m, kw, words) {
      var n = wordsToNumber(words);
      return n == null ? m : kw + " " + n;
    });
    return s;
  }

  function yesNo(word) {
    return /^(no|not|don'?t|do\s+not|without|n|off|false|nope)$/i.test(word.trim()) ? "N" : "Y";
  }

  function cut(state, match) {
    // Replace the matched text with a comma so the remaining words stay separated.
    state.text = state.text.slice(0, match.index) + " , " + state.text.slice(match.index + match[0].length);
  }

  function takeFlag(state, nouns) {
    var n = "(?:" + nouns + ")";
    var neg = "(?:no|not|don'?t|do\\s+not|without|nope)";
    var pos = "(?:yes|yeah|yep|ok|okay|with|y)";
    var patterns = [
      [new RegExp("\\b" + neg + "\\s+(?:to\\s+)?" + n + "\\b", "i"), "N"],
      [new RegExp("\\b" + n + "\\s*[:=\\-]?\\s*(no|n|off|false|nope)\\b", "i"), "N"],
      [new RegExp("\\b" + pos + "\\s+(?:to\\s+)?" + n + "\\b", "i"), "Y"],
      [new RegExp("\\b" + n + "\\s*[:=\\-]?\\s*(yes|y|ok|okay|on|true|yeah|yep)\\b", "i"), "Y"],
      [new RegExp("\\b" + n + "\\b", "i"), "Y"]
    ];
    for (var i = 0; i < patterns.length; i++) {
      var m = state.text.match(patterns[i][0]);
      if (m) { cut(state, m); return patterns[i][1]; }
    }
    return null;
  }

  function normalizeSize(raw) {
    var s = raw.trim().replace(/[.,;]+$/, "");
    var lower = s.toLowerCase();
    var words = {
      "extra extra small": "XXS", "extra small": "XS", "small": "S", "medium": "M", "large": "L",
      "extra large": "XL", "extra extra large": "XXL", "newborn": "NB", "preemie": "Preemie",
      "one size": "One Size", "youth small": "Youth S", "youth medium": "Youth M", "youth large": "Youth L"
    };
    if (words[lower]) return words[lower];
    var m;
    // "6 to 12 months", "6-12 months", "6/12 m"
    if ((m = lower.match(/^(\d{1,2})\s*(?:to|-|\/)\s*(\d{1,2})\s*(months?|mos?|m)$/))) return m[1] + "-" + m[2] + "M";
    if ((m = lower.match(/^(\d{1,2})\s*(months?|mos?|m)$/))) return m[1] + "M";
    if ((m = lower.match(/^(\d{1,2})\s*(t|toddler)$/))) return m[1] + "T";
    if ((m = lower.match(/^(\d{1,2})\s*(years?|yrs?|y)$/))) return m[1] + "Y";
    if ((m = lower.match(/^(\d{1,2})\s*(?:to|-|\/)\s*(\d{1,2})$/))) return m[1] + "/" + m[2];
    if (/^(xxs|xs|s|m|l|xl|xxl|nb)$/.test(lower)) return lower.toUpperCase();
    return s.toUpperCase() === s ? s : s.replace(/\b([a-z])$/i, function (c) { return c.toUpperCase(); });
  }

  // The sale's rack sizing: a tag carries ONE size. Baby ranges go by the bigger number
  // (12-18 months -> 18M); kids' ranges by the rack they hang on (10/12 -> 10, 4/5 -> 4T).
  var BABY_RANGES = { "0-3": "3M", "3-6": "6M", "6-9": "9M", "6-12": "9M", "9-12": "12M", "12-18": "18M", "18-24": "24M" };
  var KID_RANGES = { "4-5": "4T", "5-6": "5T", "6-7": "6", "7-8": "7", "8-10": "8", "10-12": "10", "12-14": "12", "14-16": "14", "16-18": "16", "18-20": "18" };
  function rackSize(raw) {
    var s = String(raw == null ? "" : raw).trim();
    if (!s) return "";
    var u = s.toLowerCase().replace(/\s+/g, " ").replace(/[.,;]+$/, "");
    if (/^(nb|newborn|new born|preemie|premie|0 ?m|0 months?)$/.test(u)) return "3M";
    if (/^6 ?x$/.test(u)) return "6";
    var m = u.match(/^(\d{1,2}) ?(?:-|–|\/| to ) ?(\d{1,2}) ?(m|mo|mos|mth|mths|month|months)?$/);
    if (m) {
      var key = (+m[1]) + "-" + (+m[2]);
      if (m[3] && BABY_RANGES[key]) return BABY_RANGES[key];
      if (!m[3] && KID_RANGES[key]) return KID_RANGES[key];
      if (BABY_RANGES[key]) return BABY_RANGES[key];
      return s;
    }
    if ((m = u.match(/^(\d{1,2}) ?(m|mo|mos|mth|mths|month|months)$/))) return (+m[1]) + "M";
    if ((m = u.match(/^(\d{1,2}) ?(t|toddler)$/))) return (+m[1]) + "T";
    return s;
  }

  var SIZE_UNIT = "(?:t\\b|toddler|months?|mos?\\b|m\\b|years?|yrs?\\b|y\\b)";
  var SIZE_WORD = "(?:extra\\s+extra\\s+small|extra\\s+extra\\s+large|extra\\s+small|extra\\s+large|youth\\s+(?:small|medium|large)|small|medium|large|newborn|preemie|one\\s+size|xxs|xs|xxl|xl|nb)";

  function takeSize(state) {
    var patterns = [
      // "size 6 to 12 months", "size 3T", "size 3 t", "size 12 months", "size small", "size 10/12", "size 5"
      new RegExp("\\bsize\\s*[:=]?\\s*(" + SIZE_WORD + "|\\d{1,2}\\s*(?:to|-|\\/)\\s*\\d{1,2}(?:\\s*" + SIZE_UNIT + ")?|\\d{1,2}(?:\\.5)?(?:\\s*" + SIZE_UNIT + ")?|[a-z]{1,3}\\b)", "i"),
      // bare "3T", "18 months", "6-12M", "newborn"
      new RegExp("\\b(\\d{1,2}\\s*(?:to|-|\\/)\\s*\\d{1,2}\\s*(?:months?|mos?\\b|m\\b))", "i"),
      new RegExp("\\b(\\d{1,2}\\s*(?:t\\b|months?\\b|mos?\\b|m\\b))", "i"),
      new RegExp("\\b(newborn|preemie|nb)\\b", "i")
    ];
    for (var i = 0; i < patterns.length; i++) {
      var m = state.text.match(patterns[i]);
      if (m) { cut(state, m); return normalizeSize(m[1]); }
    }
    return "";
  }

  function takePrice(state, allowTrailingNumber) {
    var m;
    // $12, $ 12.50
    if ((m = state.text.match(/\$\s*(\d+(?:\.\d{1,2})?)/))) { cut(state, m); return parseFloat(m[1]); }
    // "2 each", "2 dollars each", "2.50 apiece"
    if ((m = state.text.match(/\b(\d+(?:\.\d{1,2})?)\s*(?:dollars?|bucks?)?\s*(?:each|apiece|a\s+piece)\b/i))) { cut(state, m); return parseFloat(m[1]); }
    // 12 dollars (and) 50 (cents) | 12 dollars
    if ((m = state.text.match(/(?:^|[^\d.])(\d+(?:\.\d+)?)\s*(?:dollars?|bucks?|usd)\b(?:\s*(?:and\s*)?(\d{1,2})\s*(?:cents?)?\b(?!\s*(?:dollars?|bucks?)))?/i))) {
      cut(state, m);
      return parseFloat(m[1]) + (m[2] ? parseInt(m[2], 10) / 100 : 0);
    }
    // 50 cents
    if ((m = state.text.match(/\b(\d{1,2})\s*cents?\b/i))) { cut(state, m); return parseInt(m[1], 10) / 100; }
    // price 12 / for 12 / at 12 / costs 12
    if ((m = state.text.match(/\b(?:price(?:d)?|for|at|costs?|is)\s*(?:is\s*|of\s*|at\s*)?[:=]?\s*(\d+(?:\.\d{1,2})?)\b/i))) { cut(state, m); return parseFloat(m[1]); }
    // OCR lists: a number at the end of the line, "Carter's coat 12" / "coat - 12.50"
    if (allowTrailingNumber && (m = state.text.match(/(?:^|[\s,\-])(\d{1,3}(?:\.\d{1,2})?)\s*[,.;]*\s*$/))) {
      cut(state, { index: m.index, 0: m[0] });
      return parseFloat(m[1]);
    }
    return null;
  }

  function takeGender(state) {
    var m = state.text.match(/\b(boys?|girls?|unisex|neutral|either|n\/a)\b/i);
    if (!m) {
      // OCR lists often start with "B" / "G"
      m = state.text.match(/^\s*([BG])(?=[\s,.:\-])/);
      if (m) { cut(state, m); return m[1] === "B" ? "Boy" : "Girl"; }
      return "";
    }
    cut(state, m);
    var w = m[1].toLowerCase();
    if (w.indexOf("boy") === 0) return "Boy";
    if (w.indexOf("girl") === 0) return "Girl";
    return "";
  }

  /*
   * How many identical tags to make. Explicit markers always count ("x5", "qty 5",
   * "5 of these"); a bare leading number only counts when the price is "each"/"apiece",
   * so "6 rain boots" stays one tag.
   */
  function takeQty(state, hasEach, quick) {
    var patterns = [
      /\b(?:times|x)\s*(\d{1,3})\b/i,
      /\b(?:qty|quantity|count)\s*[:=]?\s*(\d{1,3})\b/i,
      /(?:^|\s)[x×]\s*(\d{1,3})\b/i,
      /\b(\d{1,3})\s*[x×](?=\s|,|$)/i,
      /\b(\d{1,3})\s+(?:of\s+(?:these|them|those|this)|times|pcs|pieces|tags)\b/i
    ];
    if (hasEach) patterns.push(/^[\s,]*(\d{1,3})(?=\s+[a-z])/i);
    if (quick) patterns.push(/(?:^|[^\d.$])(\d{1,3})(?![\d.])/);   // quick mode: any number left after the price is the count
    for (var i = 0; i < patterns.length; i++) {
      var m = state.text.match(patterns[i]);
      if (m) { cut(state, m); return Math.max(1, Math.min(100, parseInt(m[1], 10))); }
    }
    return 1;
  }

  function cleanDescription(s) {
    s = s
      .replace(/\b(?:each|apiece|a\s+piece)\b/gi, " ")
      .replace(/^[\s,]*(?:at|for|@)\b/i, " ")
      .replace(/\b(description|item|it'?s|it is|this is|a|an)\s*[:=]?\s*(?=,|$)/gi, " ")
      .replace(/^\s*(?:(?:and|item|description|it'?s|this is)\b[\s:,]*)+/i, "")
      .replace(/\s*(?:,\s*)+/g, ", ")
      .replace(/\s+/g, " ")
      .replace(/^[\s,.;:\-]+|[\s,.;:\-]+$/g, "")
      .replace(/(?:,\s*)?\band\s*$/i, "")
      .trim();
    // Trim trailing "and"/"price" fragments left after removals
    s = s.replace(/[\s,]+(?:and|price|priced|for)$/i, "").replace(/^(?:and|price)[\s,]+/i, "");
    // drop stray punctuation left behind ("Coat, !") and punctuation-only results ("$")
    s = s.replace(/(^|[\s,])[!?.;:$]+(?=[\s,]|$)/g, "$1").replace(/[\s,]+$/, "").replace(/^[\s,]+/, "").trim();
    if (!/[a-z0-9]/i.test(s)) s = "";
    if (s) s = s.charAt(0).toUpperCase() + s.slice(1);
    return s;
  }

  /*
   * Parse one spoken/written item.
   * opts.defaults = {discount: "N", donate: "N"}
   * opts.ocr = true lets a bare trailing number count as the price.
   */
  function parseItem(text, opts) {
    opts = opts || {};
    var defaults = opts.defaults || {};
    var raw = String(text || "");
    if (opts.ocr) {
      raw = raw
        .replace(/^\s*([BG])(\d)/, "$1 $2")        // "G6 rain boots" -> "G 6 rain boots"
        .replace(/\bS(T)\b/g, "5$1")               // OCR reads "5T" as "ST"
        .replace(/\b[Il](\d)(T|M)\b/g, "1$1$2")    // "l2M" -> "12M"
        // list style "G 6 rain boots" / "B 13 shoes": a bare number right after the gender is the size
        .replace(/^(\s*(?:[BG]|boys?|girls?)[\s,.:-]+)(\d{1,2})(?=\s+[A-Za-z])/i, "$1size $2");
    }
    // "t shirts" would otherwise read as size "5 T" in "5 t shirts"; protect it as one word.
    raw = raw.replace(/\bt[\s-]?shirt(s?)\b/gi, "Tshirt$1");
    var hasEach = !!opts.quick || /\b(?:each|apiece|a\s+piece)\b/i.test(raw);
    if (hasEach) {
      // "five t shirts two each" -> "5 ..." (leading count spoken as a word)
      raw = raw.replace(new RegExp("^(\\s*(?:(?:boys?|girls?)\\b[\\s,]*)?)(" + NUM_WORD + "(?:[\\s-]+" + NUM_WORD + ")*)\\b", "i"), function (m, pre, words) {
        var n = wordsToNumber(words);
        return n == null ? m : pre + n;
      });
    }
    raw = raw.replace(/(\d),(\d{3})(?!\d)/g, "$1$2");   // "1,200" -> "1200"
    var state = { text: " " + normalizeNumberWords(raw) + " " };

    var discount = takeFlag(state, "discount(?:ed)?|disc|discounts|half\\s*price");
    if (!discount && /(?:^|\s)ND(?=\s|$|[,.])/.test(state.text)) {
      var nd = state.text.match(/(?:^|\s)ND(?=\s|$|[,.])/);
      cut(state, nd);
      discount = "N";
    }
    // "donate circle", "leave donate blank", "write in donate" -> "?" (print "Donate  Y  N" to circle by hand)
    var donate = null;
    var dq = state.text.match(/\b(?:circle|blank|write[\s-]?in|leave|undecided|maybe|decide\s+later)\b[^,]{0,12}\bdonat\w*|\bdonat\w*\b[^,]{0,8}\b(?:circle|blank|write[\s-]?in|later|maybe|undecided)\b(?:\s+later)?/i);
    if (dq) { cut(state, dq); donate = "?"; }
    if (!donate) donate = takeFlag(state, "donate|donated|donation|donating");
    var size = takeSize(state);
    var price = takePrice(state, !!opts.ocr);
    var gender = takeGender(state);
    var qty = takeQty(state, hasEach, !!opts.quick);
    var description = cleanDescription(state.text).replace(/\bTshirt(s?)\b/g, "T-shirt$1");

    return {
      qty: qty,
      gender: gender,
      size: size,
      description: description,
      price: price == null ? 0 : Math.round(price * 100) / 100,
      discount: discount || defaults.discount || "N",
      donate: donate || defaults.donate || "N",
      _priceFound: price != null
    };
  }

  // Split a long transcript into separate items on "next", "next item", "new item", "then".
  function splitItems(transcript) {
    return String(transcript || "")
      .replace(/^\s*next\b(?!\s+(?:item|one)\b)/i, "\u0001")   // keep a leading "Next" (the brand)
      .split(/\b(?:next\s+item|new\s+item|another\s+item|next\s+one|next|item\s+number\s+\w+)\b|[\n;]+/i)
      .map(function (s) { return s.replace("\u0001", "Next").trim(); })
      .filter(function (s) { return /[a-z0-9]/i.test(s); });
  }

  // OCR text -> candidate lines (drops headers and junk).
  function splitOcrLines(text) {
    return String(text || "")
      .split(/\r?\n/)
      .map(function (s) { return s.replace(/[|_~`]+/g, " ").replace(/\s+/g, " ").trim(); })
      .filter(function (s) {
        if ((s.match(/[a-z0-9]/gi) || []).length < 3) return false;
        if (/^(gender|size|description|item|price|qty|discount|donate)(\W+(gender|size|description|item|price|qty|discount|donate))+\W*$/i.test(s)) return false;
        return true;
      });
  }

  /*
   * Quick price tags: "10 at 3 dollars, 5 at 5 dollars with discount, and 3 at 10 donate"
   * -> [{qty:10, price:3}, {qty:5, price:5, discount:"Y"}, {qty:3, price:10, donate:"Y"}]
   * Pieces without a price ("with discount", "all girls") attach to the batch before them.
   */
  function splitBatches(text, opts) {
    opts = opts || {};
    var src = String(text || "")
      .replace(/\b(dollars?|bucks?)\s+and\s+(?=\S+\s+cents?\b)/gi, "$1 ")   // keep "3 dollars and 50 cents" together
      .replace(/(\d),(\d{3})(?!\d)/g, "$1$2");
    var pieces = src.split(new RegExp("[,;\\n]+|\\b(?:next(?:\\s+(?:item|one|batch))?|then|also|plus)\\b|\\band\\b(?=\\s+(?:\\d|" + NUM_WORD + "\\b))", "i"))
      .map(function (p) { return (p || "").trim(); })
      .filter(function (p) { return /[a-z0-9]/i.test(p); });
    var groups = [];
    pieces.forEach(function (p) {
      var probe = parseItem(p, { quick: true });
      if (probe._priceFound || !groups.length) groups.push(p);
      else groups[groups.length - 1] += " " + p;                 // "with discount" -> previous batch
    });
    // A leading piece without a price ("all girls") joins the first priced one.
    if (groups.length > 1 && !parseItem(groups[0], { quick: true })._priceFound) {
      groups[1] = groups[0] + " " + groups[1];
      groups.shift();
    }
    return groups.map(function (g) {
      var it = parseItem(g, { quick: true, defaults: opts.defaults });
      return { qty: it.qty, price: it.price, discount: it.discount, donate: it.donate,
               gender: it.gender, size: it.size, _priceFound: it._priceFound, _flags: it._flags };
    });
  }

  var api = { parseItem: parseItem, splitItems: splitItems, splitBatches: splitBatches, splitOcrLines: splitOcrLines, normalizeSize: normalizeSize, rackSize: rackSize };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.LTParser = api;
})(typeof window !== "undefined" ? window : globalThis);
