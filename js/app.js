/* Little Treasures Tag Maker — app logic (no build step, no server). */
(function () {
  "use strict";

  var CFG = window.LT_CONFIG || {};
  var PRICING = Object.assign({ perPage: 0.35, cutPerPage: 0.15, deliveryFee: 5, freeDeliveryPages: 15 }, CFG.pricing || {});
  var LIBS = {
    tesseract: "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js",
    xlsx: "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js",
    emailjs: "https://cdn.jsdelivr.net/npm/@emailjs/browser@4.4.1/dist/email.min.js"
  };
  var KEY = {
    id: "lt.v1.consignorId", tags: "lt.v1.tags", settings: "lt.v1.settings",
    logo: "lt.v1.logo", customer: "lt.v1.customer"
  };
  // Embedded data: URL (js/logo-data.js) so the logo works over https AND from file://
  var DEFAULT_LOGO = window.LT_DEFAULT_LOGO || "logo.png";

  // ---------------------------------------------------------------- state
  var state = {
    consignorId: load(KEY.id, ""),
    tags: load(KEY.tags, []),
    settings: Object.assign({ discount: "N", donate: "N", handsFree: false, tab: "speak" }, load(KEY.settings, {})),
    customLogo: load(KEY.logo, null), // {dataUrl, mime}
    customer: load(KEY.customer, {})
  };
  var openPreviews = {};
  var logoImg = new Image();
  var lastOrder = null;
  var nextId = Date.now();

  function load(key, fallback) {
    try { var v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); }
    catch (e) { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (e) { return false; }
  }
  var saveTagsSoon = debounce(function () { save(KEY.tags, state.tags); }, 250);

  // ---------------------------------------------------------------- utils
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function debounce(fn, ms) { var t; return function () { var a = arguments; clearTimeout(t); t = setTimeout(function () { fn.apply(null, a); }, ms); }; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function money(n) { return "$" + (Math.round(n * 100) / 100).toFixed(2); }
  function round2(n) { return Math.round(n * 100) / 100; }
  function uid() { return "t" + (nextId++).toString(36); }
  function pages(n) { return Math.ceil(n / 9); }
  function plural(n, word) { return n + " " + word + (n === 1 ? "" : "s"); }
  function stamp() {
    var d = new Date();
    function p(n) { return String(n).padStart(2, "0"); }
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "_" + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  }
  function parsePrice(v) {
    var n = parseFloat(String(v == null ? "" : v).replace(/[^0-9.]/g, ""));
    return isFinite(n) ? round2(n) : 0;
  }
  function yn(v, fallback) {
    var s = String(v == null ? "" : v).trim().toLowerCase();
    if (/^(y|yes|true|1|x|✓)$/.test(s)) return "Y";
    if (/^(n|no|false|0)$/.test(s)) return "N";
    return fallback;
  }
  function normGender(v) {
    var s = String(v == null ? "" : v).trim().toLowerCase();
    if (/^(boy|boys|b|m|male)$/.test(s)) return "Boy";
    if (/^(girl|girls|g|f|female)$/.test(s)) return "Girl";
    return "";
  }
  function normSize(v) {
    var s = String(v == null ? "" : v).trim();
    return /^(n\/?a|nan|none|-)$/i.test(s) ? "" : s;
  }
  function cleanTag(t) {
    return {
      id: t.id || uid(),
      gender: normGender(t.gender),
      size: normSize(t.size),
      description: String(t.description || "").trim(),
      price: parsePrice(t.price),
      discount: yn(t.discount, "N"),
      donate: yn(t.donate, "N")
    };
  }
  function describe(t) {
    var q = qtyOf(t);
    return (q > 1 ? q + " × " : "") +
      [t.gender, t.size, t.description || "(write description later)", money(parsePrice(t.price))].filter(Boolean).join(" · ");
  }

  var scriptPromises = {};
  function loadScript(src) {
    if (!scriptPromises[src]) {
      scriptPromises[src] = new Promise(function (resolve, reject) {
        var s = document.createElement("script");
        s.src = src; s.async = true;
        s.onload = resolve;
        s.onerror = function () { delete scriptPromises[src]; reject(new Error("Couldn't load " + src + ". Check your connection.")); };
        document.head.appendChild(s);
      });
    }
    return scriptPromises[src];
  }

  // ---------------------------------------------------------------- toasts
  function toast(msg, opts) {
    opts = opts || {};
    var el = document.createElement("div");
    el.className = "toast" + (opts.error ? " error" : "");
    var span = document.createElement("span");
    span.textContent = msg;
    el.appendChild(span);
    if (opts.action) {
      var b = document.createElement("button");
      b.type = "button"; b.textContent = opts.action;
      b.onclick = function () { opts.onAction(); el.remove(); };
      el.appendChild(b);
    }
    $("#toasts").appendChild(el);
    setTimeout(function () { el.remove(); }, opts.ms || (opts.action ? 6000 : 3200));
  }

  // ---------------------------------------------------------------- sheets
  var openSheetEl = null;
  function openSheet(id) {
    closeSheet();
    openSheetEl = document.getElementById(id);
    openSheetEl.hidden = false;
    $("#backdrop").hidden = false;
    document.body.style.overflow = "hidden";
  }
  function closeSheet() {
    if (!openSheetEl) return;
    openSheetEl.hidden = true;
    openSheetEl = null;
    $("#backdrop").hidden = true;
    document.body.style.overflow = "";
  }
  $("#backdrop").addEventListener("click", closeSheet);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeSheet(); });
  document.addEventListener("click", function (e) { if (e.target.closest("[data-close]")) closeSheet(); });

  // ---------------------------------------------------------------- consignor ID
  var idInput = $("#consignorId");
  idInput.value = state.consignorId;
  idInput.addEventListener("input", function () {
    // Only characters Code 93 can encode (ReportLab drops the rest anyway).
    var clean = idInput.value.toUpperCase().replace(/[^A-Z0-9\-. ]/g, "");
    if (clean !== idInput.value) idInput.value = clean;
    state.consignorId = clean.trim();
    save(KEY.id, state.consignorId);
    idInput.classList.remove("needs");
    refreshOpenPreviews();
    rerenderSoon();   // barcode-length warnings depend on the ID
  });
  var rerenderSoon = debounce(function () { renderQueue(); }, 400);
  function requireConsignor() {
    if (state.consignorId) return true;
    idInput.classList.remove("needs");
    void idInput.offsetWidth;
    idInput.classList.add("needs");
    idInput.focus();
    toast("Enter your Consignor ID first — it goes on every tag and barcode.", { error: true });
    return false;
  }

  // ---------------------------------------------------------------- tabs
  function selectTab(name) {
    $all('[role="tab"]').forEach(function (t) {
      var on = t.id === "tab-" + name;
      t.setAttribute("aria-selected", on ? "true" : "false");
      document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
    });
    state.settings.tab = name;
    save(KEY.settings, state.settings);
  }
  $all('[role="tab"]').forEach(function (t) {
    t.addEventListener("click", function () { selectTab(t.id.replace("tab-", "")); });
  });
  selectTab(state.settings.tab || "speak");

  // ---------------------------------------------------------------- queue
  function qtyOf(it) {
    var n = parseInt(it && it.qty, 10);
    return isFinite(n) ? Math.max(1, Math.min(100, n)) : 1;
  }

  // Items may carry qty: N → N identical tags (each still editable on its own).
  function addTags(items, sourceLabel) {
    var big = items.filter(function (it) { return qtyOf(it) >= 25; });
    if (big.length) {
      var total = items.reduce(function (a, it) { return a + qtyOf(it); }, 0);
      var first = big[0];
      if (!confirm("Make " + total + " tags? (" + qtyOf(first) + " × " + (String(first.description || "").trim() || "item") + (big.length > 1 ? " and more" : "") + ")")) return;
    }
    var added = [];
    items.forEach(function (it) {
      for (var k = 0; k < qtyOf(it); k++) added.push(cleanTag(Object.assign({}, it, { id: null })));
    });
    if (!added.length) return;
    added.forEach(function (t) { t._fresh = true; });
    state.tags = state.tags.concat(added);
    saveTagsSoon();
    renderQueue();
    var ids = added.map(function (t) { return t.id; });
    var msg = added.length === 1 ? "Added: " + describe(added[0])
      : items.length === 1 ? "Added " + added.length + " tags: " + describe(added[0])
      : "Added " + added.length + " tags" + (sourceLabel ? " from " + sourceLabel : "");
    toast(msg, {
      action: "Undo",
      onAction: function () {
        state.tags = state.tags.filter(function (t) { return ids.indexOf(t.id) === -1; });
        saveTagsSoon(); renderQueue();
      }
    });
  }

  function findTag(id) {
    for (var i = 0; i < state.tags.length; i++) if (state.tags[i].id === id) return state.tags[i];
    return null;
  }

  function cardHtml(t, i) {
    var warns = window.LTLayout && LTLayout.layoutWarnings ? safeWarnings(t) : [];
    return '' +
      '<li class="tag-card' + (t._fresh ? " fresh" : "") + '" data-id="' + t.id + '">' +
        '<div class="tag-top"><span class="tag-num">#' + (i + 1) + '</span>' +
          '<input class="desc" data-f="description" value="' + esc(t.description) + '" placeholder="Description" maxlength="120" aria-label="Description"></div>' +
        '<div class="tag-mid">' +
          '<label>Size<input data-f="size" value="' + esc(t.size) + '" placeholder="—" list="sizeList"></label>' +
          '<label>Price<span class="money"><input data-f="price" inputmode="decimal" value="' + (t.price ? t.price.toFixed(2) : "") + '" placeholder="0.00"></span></label>' +
        '</div>' +
        '<div class="tag-toggles">' +
          '<button type="button" class="pill' + (t.gender === "Boy" ? " on" : "") + '" data-toggle="gender" data-value="Boy">Boy</button>' +
          '<button type="button" class="pill' + (t.gender === "Girl" ? " on" : "") + '" data-toggle="gender" data-value="Girl">Girl</button>' +
          '<button type="button" class="pill y' + (t.discount === "Y" ? " on" : "") + '" data-toggle="discount">' + (t.discount === "Y" ? "Discount ✓" : "No discount") + '</button>' +
          '<button type="button" class="pill y' + (t.donate === "Y" ? " on" : "") + '" data-toggle="donate">' + (t.donate === "Y" ? "Donate ✓" : "Don't donate") + '</button>' +
        '</div>' +
        '<div class="tag-preview"' + (openPreviews[t.id] ? "" : " hidden") + '><canvas></canvas></div>' +
        '<div class="tag-foot">' +
          '<span class="' + (warns.length ? "warn" : "spacer") + '">' + esc(warns.join(" · ")) + '</span>' +
          '<button type="button" class="link-btn" data-act="preview">' + (openPreviews[t.id] ? "Hide preview" : "Preview") + '</button>' +
          '<button type="button" class="link-btn" data-act="dup">Duplicate</button>' +
          '<button type="button" class="link-btn danger" data-act="del">Delete</button>' +
        '</div>' +
      '</li>';
  }

  function safeWarnings(t) {
    try { return LTLayout.layoutWarnings(t, state.consignorId || "0000"); } catch (e) { return []; }
  }

  function renderQueue() {
    var list = $("#tagList");
    list.innerHTML = state.tags.map(cardHtml).join("");
    state.tags.forEach(function (t) { delete t._fresh; });
    $("#emptyState").hidden = state.tags.length > 0;
    $("#queueCount").textContent = state.tags.length;
    $("#clearAllBtn").hidden = $("#previewSheetBtn").hidden = state.tags.length === 0;
    refreshOpenPreviews();
    updateSummary();
  }

  function updateSummary() {
    var n = state.tags.length;
    $("#sumTags").textContent = plural(n, "tag");
    $("#sumPages").textContent = plural(pages(n), "page");
    $("#downloadBtn").disabled = $("#deliverBtn").disabled = n === 0;
  }

  function renderPreview(card, tag) {
    if (!window.LTLayout) return;
    var canvas = card.querySelector("canvas");
    try { LTLayout.renderPreview(canvas, tag, state.consignorId || "0000", logoReady() ? logoImg : null); } catch (e) { /* metrics not ready yet */ }
  }
  function refreshOpenPreviews() {
    $all(".tag-card").forEach(function (card) {
      if (openPreviews[card.dataset.id]) renderPreview(card, findTag(card.dataset.id));
    });
  }
  function refreshCardMeta(card, tag) {
    var w = safeWarnings(tag);
    var span = card.querySelector(".tag-foot > span");
    span.className = w.length ? "warn" : "spacer";
    span.textContent = w.join(" · ");
    if (openPreviews[tag.id]) renderPreview(card, tag);
  }

  var list = $("#tagList");
  list.addEventListener("input", function (e) {
    var f = e.target.dataset.f;
    if (!f) return;
    var card = e.target.closest(".tag-card");
    var tag = findTag(card.dataset.id);
    tag[f] = f === "price" ? parsePrice(e.target.value) : e.target.value;
    saveTagsSoon();
    refreshCardMeta(card, tag);
  });
  list.addEventListener("focusout", function (e) {
    if (e.target.dataset.f === "price") {
      var tag = findTag(e.target.closest(".tag-card").dataset.id);
      e.target.value = tag.price ? tag.price.toFixed(2) : "";
    }
    if (e.target.dataset.f === "description" || e.target.dataset.f === "size") {
      var t2 = findTag(e.target.closest(".tag-card").dataset.id);
      t2[e.target.dataset.f] = e.target.value.trim();
      saveTagsSoon();
    }
  });
  list.addEventListener("click", function (e) {
    var btn = e.target.closest("button");
    if (!btn) return;
    var card = btn.closest(".tag-card");
    var tag = findTag(card.dataset.id);
    var idx = state.tags.indexOf(tag);

    if (btn.dataset.toggle) {
      var f = btn.dataset.toggle;
      if (f === "gender") tag.gender = tag.gender === btn.dataset.value ? "" : btn.dataset.value;
      else tag[f] = tag[f] === "Y" ? "N" : "Y";
      saveTagsSoon();
      card.outerHTML = cardHtml(tag, idx);
      var fresh = list.querySelector('[data-id="' + tag.id + '"]');
      if (openPreviews[tag.id]) renderPreview(fresh, tag);
      return;
    }
    switch (btn.dataset.act) {
      case "preview":
        openPreviews[tag.id] = !openPreviews[tag.id];
        card.querySelector(".tag-preview").hidden = !openPreviews[tag.id];
        btn.textContent = openPreviews[tag.id] ? "Hide preview" : "Preview";
        if (openPreviews[tag.id]) renderPreview(card, tag);
        break;
      case "dup":
        var copy = Object.assign({}, tag, { id: uid(), _fresh: true });
        state.tags.splice(idx + 1, 0, copy);
        saveTagsSoon(); renderQueue();
        break;
      case "del":
        state.tags.splice(idx, 1);
        delete openPreviews[tag.id];
        saveTagsSoon(); renderQueue();
        toast("Deleted " + (tag.description || "tag"), {
          action: "Undo",
          onAction: function () { state.tags.splice(idx, 0, tag); saveTagsSoon(); renderQueue(); }
        });
        break;
    }
  });

  $("#clearAllBtn").addEventListener("click", function () {
    if (!state.tags.length) return;
    if (!confirm("Remove all " + state.tags.length + " tags?")) return;
    var backup = state.tags;
    state.tags = [];
    saveTagsSoon(); renderQueue();
    toast("Cleared all tags", { action: "Undo", onAction: function () { state.tags = backup; saveTagsSoon(); renderQueue(); } });
  });

  // ---------------------------------------------------------------- logo
  function logoSrc() { return state.customLogo ? state.customLogo.dataUrl : DEFAULT_LOGO; }
  function logoReady() { return logoImg.complete && logoImg.naturalWidth > 0; }
  function loadLogo() {
    logoImg.onload = logoImg.onerror = function () { refreshOpenPreviews(); };
    logoImg.src = logoSrc();
    $("#logoPreview").src = logoSrc();
  }
  async function getLogoBytes() {
    var src = logoSrc();
    // data: URLs (default + uploaded logos) decode directly — no fetch, so no file:// restrictions.
    var m = /^data:([^;,]+);base64,(.*)$/.exec(src);
    if (m) {
      var bin = atob(m[2]);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return { bytes: bytes, mime: m[1] };
    }
    try {
      var res = await fetch(src);
      if (!res.ok) throw new Error("logo fetch failed");
      var buf = await res.arrayBuffer();
      return { bytes: new Uint8Array(buf), mime: res.headers.get("content-type") || (state.customLogo ? state.customLogo.mime : "image/png") };
    } catch (e) {
      // e.g. opened from file:// — fall back to re-encoding the loaded <img>
      try {
        if (!logoReady()) return null;
        var c = document.createElement("canvas");
        c.width = logoImg.naturalWidth; c.height = logoImg.naturalHeight;
        c.getContext("2d").drawImage(logoImg, 0, 0);
        var blob = await new Promise(function (r) { c.toBlob(r, "image/png"); });
        return { bytes: new Uint8Array(await blob.arrayBuffer()), mime: "image/png" };
      } catch (e2) { return null; }
    }
  }
  $("#logoFile").addEventListener("change", function (e) {
    var file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    var img = new Image();
    var url = URL.createObjectURL(file);
    img.onload = function () {
      // Keep it small enough for localStorage: max 1200px wide, PNG keeps transparency.
      var scale = Math.min(1, 1200 / img.naturalWidth);
      var c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * scale);
      c.height = Math.round(img.naturalHeight * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      var isJpg = /jpe?g/i.test(file.type);
      var dataUrl = c.toDataURL(isJpg ? "image/jpeg" : "image/png", 0.9);
      URL.revokeObjectURL(url);
      state.customLogo = { dataUrl: dataUrl, mime: isJpg ? "image/jpeg" : "image/png" };
      if (!save(KEY.logo, state.customLogo)) toast("Logo is in use, but it's too big to remember after you close the page.", { error: true });
      loadLogo();
      toast("Logo updated");
    };
    img.onerror = function () { toast("That image couldn't be read. Try a PNG or JPG.", { error: true }); };
    img.src = url;
  });
  $("#logoReset").addEventListener("click", function () {
    state.customLogo = null;
    localStorage.removeItem(KEY.logo);
    loadLogo();
    toast("Using the default logo");
  });

  // ---------------------------------------------------------------- settings (defaults)
  function paintPills(group, value) {
    $all(".pill", group).forEach(function (p) { p.classList.toggle("on", p.dataset.value === value); });
  }
  $all("[data-setting]").forEach(function (g) {
    var key = g.dataset.setting;
    paintPills(g, state.settings[key]);
    g.addEventListener("click", function (e) {
      var p = e.target.closest(".pill");
      if (!p) return;
      state.settings[key] = p.dataset.value;
      save(KEY.settings, state.settings);
      paintPills(g, p.dataset.value);
      resetManualToggles();
    });
  });
  $("#settingsBtn").addEventListener("click", function () { openSheet("settingsSheet"); });
  function defaults() { return { discount: state.settings.discount, donate: state.settings.donate }; }

  // ---------------------------------------------------------------- speak
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var micBtn = $("#micBtn");
  var rec = null, listening = false, stopRequested = false, finalText = "", fatal = false;
  var handsFree = $("#handsFree");
  handsFree.checked = !!state.settings.handsFree;
  handsFree.addEventListener("change", function () { state.settings.handsFree = handsFree.checked; save(KEY.settings, state.settings); });

  if (!SR) {
    $("#speechUnsupported").hidden = false;
    $("#typeInstead").open = true;
    micBtn.disabled = true;
    $("#micLabel").textContent = "Voice not supported here";
    handsFree.closest(".switch-row").hidden = true;
  }

  function setMicUi(on, label) {
    listening = on;
    micBtn.classList.toggle("listening", on);
    micBtn.setAttribute("aria-pressed", on ? "true" : "false");
    $("#micLabel").textContent = label || (on ? "Listening… tap to stop" : "Tap to speak an item");
  }

  function showTranscript(finalPart, interim) {
    var box = $("#transcript");
    box.hidden = false;
    box.innerHTML = esc(finalPart) + (interim ? ' <span class="interim">' + esc(interim) + "</span>" : "");
  }

  function startListening() {
    if (!SR || listening) return;
    stopRequested = false; fatal = false; finalText = "";
    rec = new SR();
    rec.lang = "en-US";
    rec.interimResults = true;
    rec.continuous = false;   // one utterance per session is the most reliable on phones
    rec.maxAlternatives = 1;
    rec.onresult = function (e) {
      var fin = "", interim = "";
      for (var i = 0; i < e.results.length; i++) {
        if (e.results[i].isFinal) fin += e.results[i][0].transcript;
        else interim += e.results[i][0].transcript;
      }
      finalText = fin;
      showTranscript(fin, interim);
    };
    rec.onerror = function (e) {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        fatal = true;
        toast("Microphone is blocked. Allow mic access for this site in your browser settings.", { error: true, ms: 6000 });
      } else if (e.error === "no-speech") {
        $("#micLabel").textContent = "Didn't hear anything — tap to try again";
      } else if (e.error === "network") {
        fatal = true;
        toast("Voice needs an internet connection in this browser.", { error: true });
      } else if (e.error !== "aborted") {
        toast("Voice error: " + e.error, { error: true });
      }
    };
    rec.onend = function () {
      setMicUi(false);
      var text = finalText.trim();
      finalText = "";
      if (text) handleSpoken(text);
      if (handsFree.checked && !stopRequested && !fatal) setTimeout(startListening, 350);
    };
    try {
      rec.start();
      setMicUi(true);
      showTranscript("", "Listening…");
    } catch (err) {
      setMicUi(false);
    }
  }
  function stopListening() { stopRequested = true; if (rec) rec.stop(); }

  micBtn.addEventListener("click", function () { listening ? stopListening() : startListening(); });

  function handleSpoken(text) {
    var items = LTParser.splitItems(text)
      .map(function (t) { return LTParser.parseItem(t, { defaults: defaults() }); })
      .filter(function (it) { return it.description || it._priceFound; });
    if (!items.length) {
      showTranscript(text, "");
      toast("Didn't catch an item there — try again.", { error: true });
      return;
    }
    var missing = items.filter(function (it) { return !it._priceFound; }).length;
    showTranscript("✓ " + items.map(describe).join("  |  "), missing ? "(no price heard — set it below)" : "");
    addTags(items, "voice");
  }

  $("#speakTextAdd").addEventListener("click", function () {
    var ta = $("#speakText");
    if (!ta.value.trim()) return;
    handleSpoken(ta.value);
    ta.value = "";
  });

  // ---------------------------------------------------------------- OCR
  var ocrDrafts = [];
  async function downscale(file) {
    try {
      if (!window.createImageBitmap) return file;
      var bmp = await createImageBitmap(file);
      var max = 2000;
      var scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
      if (scale === 1) return file;
      var c = document.createElement("canvas");
      c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
      c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
      return await new Promise(function (r) { c.toBlob(r, "image/jpeg", 0.92); });
    } catch (e) { return file; }
  }

  async function runOcr(file) {
    if (!file) return;
    var status = $("#ocrStatus"), bar = $("#ocrBar"), txt = $("#ocrStatusText");
    status.hidden = false; bar.style.width = "3%"; txt.textContent = "Loading the text reader (first time takes a moment)…";
    $("#ocrResult").hidden = true;
    var prev = $("#ocrPreview");
    prev.src = URL.createObjectURL(file); prev.hidden = false;
    var worker;
    try {
      await loadScript(LIBS.tesseract);
      var img = await downscale(file);
      worker = await Tesseract.createWorker("eng", 1, {
        logger: function (m) {
          if (m.status === "recognizing text") {
            bar.style.width = Math.max(5, Math.round(m.progress * 100)) + "%";
            txt.textContent = "Reading your list… " + Math.round(m.progress * 100) + "%";
          } else if (m.status) {
            txt.textContent = m.status.charAt(0).toUpperCase() + m.status.slice(1) + "…";
          }
        }
      });
      var result = await worker.recognize(img);
      bar.style.width = "100%";
      txt.textContent = "Done! Check the items below.";
      $("#ocrText").value = result.data.text.trim();
      $("#ocrResult").hidden = false;
      parseOcrText();
    } catch (e) {
      txt.textContent = "Couldn't read that photo.";
      toast(e.message || "OCR failed", { error: true });
    } finally {
      if (worker) worker.terminate();
    }
  }

  function parseOcrText() {
    var lines = LTParser.splitOcrLines($("#ocrText").value);
    ocrDrafts = lines.map(function (line) {
      var it = LTParser.parseItem(line, { ocr: true, defaults: defaults() });
      it.src = line;
      return it;
    }).filter(function (it) { return it.description || it._priceFound; });
    $("#ocrDrafts").innerHTML = ocrDrafts.map(function (it, i) {
      return '<li><input type="checkbox" data-i="' + i + '"' + (it._priceFound ? " checked" : "") + ' aria-label="Include item ' + (i + 1) + '">' +
        '<div><strong>' + esc(describe(it)) + '</strong>' +
        (it.discount === "Y" ? " · Disc" : "") + (it.donate === "Y" ? " · Donate" : "") +
        (it._priceFound ? "" : ' <span class="warn">· no price</span>') +
        '<span class="src">“' + esc(it.src) + '”</span></div></li>';
    }).join("") || '<li>No items found. Edit the text above (one item per line) and try again.</li>';
    $("#ocrAdd").hidden = !ocrDrafts.length;
    $("#ocrAdd").textContent = "Add " + plural($all("#ocrDrafts input:checked").length, "item") + " to my tags";
  }
  $("#ocrDrafts").addEventListener("change", function () {
    var n = $all("#ocrDrafts input:checked").length;
    $("#ocrAdd").textContent = "Add " + plural(n, "item") + " to my tags";
  });
  $("#ocrParse").addEventListener("click", parseOcrText);
  $("#ocrAdd").addEventListener("click", function () {
    var picked = $all("#ocrDrafts input:checked").map(function (c) { return ocrDrafts[+c.dataset.i]; });
    if (!picked.length) return;
    addTags(picked, "your photo");
    $("#ocrResult").hidden = true; $("#ocrStatus").hidden = true; $("#ocrPreview").hidden = true;
  });
  ["#ocrCamera", "#ocrFile"].forEach(function (sel) {
    $(sel).addEventListener("change", function (e) { var f = e.target.files[0]; e.target.value = ""; runOcr(f); });
  });

  // ---------------------------------------------------------------- manual form
  var form = $("#manualForm");
  var manual = { gender: "", discount: state.settings.discount, donate: state.settings.donate };
  function resetManualToggles() {
    manual.discount = state.settings.discount; manual.donate = state.settings.donate;
    $all(".pill-group[data-field]", form).forEach(function (g) { paintPills(g, manual[g.dataset.field]); });
  }
  resetManualToggles();
  $all(".pill-group[data-field]", form).forEach(function (g) {
    g.addEventListener("click", function (e) {
      var p = e.target.closest(".pill");
      if (!p) return;
      var f = g.dataset.field;
      manual[f] = (f === "gender" && manual.gender === p.dataset.value) ? "" : p.dataset.value;
      paintPills(g, manual[f]);
    });
  });
  form.addEventListener("click", function (e) {
    var b = e.target.closest("[data-step]");
    if (!b) return;
    form.qty.value = Math.max(1, Math.min(100, (parseInt(form.qty.value, 10) || 1) + parseInt(b.dataset.step, 10)));
    paintAddLabel();
  });
  function paintAddLabel() {
    var n = qtyOf({ qty: form.qty.value });
    form.querySelector('button[type="submit"]').textContent = n > 1 ? "＋ Add " + n + " tags" : "＋ Add tag";
  }
  form.qty.addEventListener("input", paintAddLabel);
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var desc = form.description.value.trim();
    var priceRaw = form.price.value.trim();
    if (!desc && !priceRaw) { form.description.focus(); toast("Add a description and price.", { error: true }); return; }
    if (!priceRaw) { form.price.focus(); toast("Add a price.", { error: true }); return; }
    addTags([{ qty: form.qty.value, gender: manual.gender, size: form.size.value, description: desc, price: priceRaw, discount: manual.discount, donate: manual.donate }]);
    // keep gender + size for fast batch entry
    form.description.value = ""; form.price.value = ""; form.qty.value = "1"; paintAddLabel();
    form.description.focus();
  });

  // ---------------------------------------------------------------- spreadsheet import
  var HEADERS = {
    gender: /^(gender|sex|boy\/?girl|b\/?g)$/,
    size: /^(size|sz)$/,
    description: /^(description|desc|item|itemdescription|name)$/,
    price: /^(price|amount|cost|saleprice)$/,
    discount: /^(discount|disc|discountyn|halfprice)$/,
    donate: /^(donate|donation|donateyn)$/,
    include: /^(inclusionflag|include|print)$/,
    qty: /^(qty|quantity|count|howmany|tags)$/
  };
  function mapHeaders(row) {
    var map = {};
    Object.keys(row).forEach(function (h) {
      var k = String(h).toLowerCase().replace(/[^a-z\/]/g, "");
      Object.keys(HEADERS).forEach(function (field) {
        if (!map[field] && HEADERS[field].test(k)) map[field] = h;
      });
    });
    return map;
  }

  async function importSheet(file) {
    if (!file) return;
    try {
      await loadScript(LIBS.xlsx);
      var wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      // Prefer a sheet named "Data" (the Little Treasures inventory workbook), else the first sheet with item columns.
      var names = wb.SheetNames.slice().sort(function (a, b) { return (/^data$/i.test(b.trim()) ? 1 : 0) - (/^data$/i.test(a.trim()) ? 1 : 0); });
      var rows = null, map = null, headerOnly = false;
      for (var i = 0; i < names.length; i++) {
        var r = XLSX.utils.sheet_to_json(wb.Sheets[names[i]], { defval: "", raw: true });
        if (!r.length) {
          // Column names but no rows yet?
          var head = (XLSX.utils.sheet_to_json(wb.Sheets[names[i]], { header: 1 })[0] || []);
          var hm = {}; head.forEach(function (h) { hm[h] = ""; });
          var hmap = mapHeaders(hm);
          if (hmap.description || hmap.price) headerOnly = true;
          continue;
        }
        var m = mapHeaders(r[0]);
        if (m.description || m.price) { rows = r; map = m; break; }
      }
      if (!rows) throw new Error(headerOnly
        ? "That sheet has the column names but no items yet. Fill in a row per item, then import it."
        : "Couldn't find Description / Price columns. Use the template's column names.");
      var skipped = 0;
      var d = defaults();
      var items = [];
      rows.forEach(function (row) {
        var desc = map.description ? String(row[map.description]).trim() : "";
        var priceVal = map.price ? row[map.price] : "";
        if (!desc && (priceVal === "" || priceVal == null)) return; // empty / pre-numbered rows
        if (map.include && yn(row[map.include], "Y") === "N") { skipped++; return; }
        items.push({
          qty: map.qty ? row[map.qty] : 1,
          gender: map.gender ? row[map.gender] : "",
          size: map.size ? row[map.size] : "",
          description: desc,
          price: priceVal,
          discount: map.discount ? yn(row[map.discount], "N") : d.discount,
          donate: map.donate ? yn(row[map.donate], "N") : d.donate
        });
      });
      if (!items.length) throw new Error("No items found in that file.");
      addTags(items, file.name);
      if (skipped) toast("Skipped " + plural(skipped, "row") + " marked Inclusion Flag = N");
    } catch (e) {
      toast(e.message || "Couldn't read that file.", { error: true, ms: 5000 });
    }
  }
  var dz = $("#dropzone");
  $("#sheetFile").addEventListener("change", function (e) { var f = e.target.files[0]; e.target.value = ""; importSheet(f); });
  ["dragenter", "dragover"].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add("drag"); }); });
  ["dragleave", "drop"].forEach(function (ev) { dz.addEventListener(ev, function () { dz.classList.remove("drag"); }); });
  dz.addEventListener("drop", function (e) { e.preventDefault(); importSheet(e.dataTransfer.files[0]); });

  // ---------------------------------------------------------------- PDF
  function pdfName() { return "Little_Treasures_Tag_" + state.consignorId.replace(/[^A-Za-z0-9\-]/g, "_") + "_" + stamp() + ".pdf"; }

  async function makePdf() {
    if (!window.PDFLib || !window.JsBarcode) throw new Error("PDF tools didn't load. Check your connection and refresh.");
    var logo = await getLogoBytes();
    if (!logo) toast("Heads up: the logo couldn't be loaded, so tags will print without it. Re-upload it in ⚙️ settings.", { error: true, ms: 6000 });
    var tags = state.tags.map(cleanTag);
    var bytes = await LTLayout.buildPdf(tags, state.consignorId, logo);
    return new Blob([bytes], { type: "application/pdf" });
  }

  function triggerDownload(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }

  var lastPdfUrl = null;
  $("#downloadBtn").addEventListener("click", async function () {
    if (!state.tags.length || !requireConsignor()) return;
    var btn = this; var label = btn.textContent;
    btn.disabled = true; btn.textContent = "Making your PDF…";
    try {
      var blob = await makePdf();
      var name = pdfName();
      triggerDownload(blob, name);
      if (lastPdfUrl) URL.revokeObjectURL(lastPdfUrl);
      lastPdfUrl = URL.createObjectURL(blob);
      $("#tipFile").textContent = name + " · " + plural(state.tags.length, "tag") + " on " + plural(pages(state.tags.length), "page");
      openSheet("tipSheet");
    } catch (e) {
      toast(e.message || "Couldn't make the PDF.", { error: true });
    } finally {
      btn.disabled = false; btn.textContent = label;
    }
  });
  $("#tipOpen").addEventListener("click", function () { if (lastPdfUrl) window.open(lastPdfUrl, "_blank"); });

  $("#previewSheetBtn").addEventListener("click", async function () {
    if (!state.tags.length || !requireConsignor()) return;
    var win = window.open("", "_blank"); // open synchronously so pop-up blockers allow it
    try {
      var blob = await makePdf();
      var url = URL.createObjectURL(blob);
      if (win) win.location.href = url; else triggerDownload(blob, pdfName());
    } catch (e) {
      if (win) win.close();
      toast(e.message || "Couldn't make the PDF.", { error: true });
    }
  });

  // ---------------------------------------------------------------- Print & Deliver
  var orderForm = $("#orderForm");
  $("#cutRate").textContent = "+" + money(PRICING.cutPerPage) + "/page";
  $("#delRate").textContent = "+" + money(PRICING.deliveryFee) + " · FREE on " + PRICING.freeDeliveryPages + "+ pages";

  function quote() {
    var n = state.tags.length, p = pages(n);
    var cut = orderForm.cut.checked;
    var delivery = orderForm.fulfillment.value === "delivery";
    var q = {
      tags: n, pages: p,
      print: round2(p * PRICING.perPage),
      cut: cut ? round2(p * PRICING.cutPerPage) : 0,
      wantsCut: cut,
      delivery: delivery,
      deliveryFee: delivery ? (p >= PRICING.freeDeliveryPages ? 0 : PRICING.deliveryFee) : 0
    };
    q.total = round2(q.print + q.cut + q.deliveryFee);
    return q;
  }
  function paintQuote() {
    var q = quote();
    $("#pPagesLabel").textContent = "Cardstock printing (B&W) · " + plural(q.pages, "page") + " × " + money(PRICING.perPage);
    $("#pPrint").textContent = money(q.print);
    $("#pCutLine").hidden = !q.wantsCut;
    $("#pCut").textContent = money(q.cut);
    $("#pDelLabel").textContent = q.delivery ? "Louisville delivery" : "Porch pickup / sale meet-up";
    var del = $("#pDel");
    del.textContent = q.delivery && q.deliveryFee === 0 ? "FREE" : money(q.deliveryFee);
    del.className = q.delivery && q.deliveryFee === 0 ? "free" : "";
    $("#pTotal").textContent = money(q.total);
    $("#addressField").hidden = !q.delivery;
  }
  orderForm.addEventListener("change", paintQuote);

  $("#deliverBtn").addEventListener("click", function () {
    if (!state.tags.length || !requireConsignor()) return;
    $("#orderStep").hidden = false; $("#confirmStep").hidden = true;
    $("#orderError").hidden = true;
    orderForm.consignorId.value = state.consignorId;
    ["name", "phone", "address"].forEach(function (k) { if (state.customer[k] && !orderForm[k].value) orderForm[k].value = state.customer[k]; });
    paintQuote();
    openSheet("orderSheet");
  });

  function orderSummary(o) {
    var q = o.quote;
    return [
      "New Print & Deliver order " + o.orderId,
      "",
      "Name: " + o.name,
      "Consignor ID: " + o.consignorId,
      "Phone: " + o.phone,
      "Fulfillment: " + (q.delivery ? "Local Louisville delivery" : "Porch pickup / sale meet-up"),
      q.delivery ? "Address: " + o.address : null,
      "Payment: " + o.payment,
      o.notes ? "Notes: " + o.notes : null,
      "",
      "Tags: " + q.tags + " (" + plural(q.pages, "page") + ")",
      "Cardstock printing: " + q.pages + " × " + money(PRICING.perPage) + " = " + money(q.print),
      q.wantsCut ? "Pre-cutting: " + q.pages + " × " + money(PRICING.cutPerPage) + " = " + money(q.cut) : null,
      q.delivery ? "Delivery: " + (q.deliveryFee ? money(q.deliveryFee) : "FREE (" + PRICING.freeDeliveryPages + "+ pages)") : null,
      "TOTAL: " + money(q.total),
      "",
      "PDF: " + o.fileName
    ].filter(function (l) { return l !== null; }).join("\n");
  }

  function blobToDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(r.result); };
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
  }

  // Returns {sent: bool, attached: bool}
  async function sendOrder(o) {
    var provider = (CFG.emailProvider || "none").toLowerCase();
    var subject = "Tag order " + o.orderId + " — " + o.name + " (" + money(o.quote.total) + ")";

    // Google Drive + Sheet inbox (apps-script/Code.gs). text/plain avoids a CORS preflight.
    if (provider === "drive" && CFG.drive && CFG.drive.webAppUrl) {
      var dataUrl = await blobToDataUrl(o.file);
      var payload = {
        source: "lt-tag-maker",
        orderId: o.orderId, name: o.name, consignorId: o.consignorId, phone: o.phone,
        fulfillment: o.quote.delivery ? "Louisville delivery" : "Porch pickup / meet-up",
        address: o.quote.delivery ? o.address : "", payment: o.payment, notes: o.notes || "",
        tags: o.quote.tags, pages: o.quote.pages, cut: o.quote.wantsCut, total: o.quote.total,
        summary: o.summary, fileName: o.fileName,
        pdfBase64: String(dataUrl).split(",")[1]
      };
      var res = await fetch(CFG.drive.webAppUrl, {
        method: "POST", body: JSON.stringify(payload), headers: { "Content-Type": "text/plain;charset=utf-8" }
      });
      var out = await res.json();
      if (!out.ok) throw new Error(out.error || "The order inbox didn't accept the order.");
      return { sent: true, attached: true };
    }

    if (provider === "web3forms" && CFG.web3forms && CFG.web3forms.accessKey) {
      async function post(withFile) {
        var fd = new FormData();
        fd.append("access_key", CFG.web3forms.accessKey);
        fd.append("subject", subject);
        fd.append("from_name", "Little Treasures Tag Maker");
        fd.append("name", o.name);
        fd.append("phone", o.phone);
        fd.append("consignor_id", o.consignorId);
        fd.append("total", money(o.quote.total));
        fd.append("message", o.summary + (withFile ? "" : "\n\n(PDF not attached — customer was asked to share it.)"));
        if (withFile) fd.append("attachment", o.file, o.fileName);
        var res = await fetch("https://api.web3forms.com/submit", { method: "POST", body: fd, headers: { Accept: "application/json" } });
        var json = {};
        try { json = await res.json(); } catch (e) { /* ignore */ }
        return !!(res.ok && json.success);
      }
      if (await post(true)) return { sent: true, attached: true };
      if (await post(false)) return { sent: true, attached: false };
      throw new Error("The order form service didn't accept the order.");
    }

    if (provider === "emailjs" && CFG.emailjs && CFG.emailjs.publicKey) {
      await loadScript(LIBS.emailjs);
      var params = {
        order_id: o.orderId, name: o.name, consignor_id: o.consignorId, phone: o.phone,
        address: o.address || "", payment: o.payment, notes: o.notes || "",
        total: money(o.quote.total), message: o.summary, subject: subject, pdf_name: o.fileName
      };
      try {
        await emailjs.send(CFG.emailjs.serviceId, CFG.emailjs.templateId, Object.assign({ pdf_file: await blobToDataUrl(o.file) }, params), { publicKey: CFG.emailjs.publicKey });
        return { sent: true, attached: true };
      } catch (e) {
        // Usually "too large" on the free plan — send the order without the file.
        await emailjs.send(CFG.emailjs.serviceId, CFG.emailjs.templateId, params, { publicKey: CFG.emailjs.publicKey });
        return { sent: true, attached: false };
      }
    }
    return { sent: false, attached: false };
  }

  orderForm.addEventListener("submit", async function (e) {
    e.preventDefault();
    var err = $("#orderError");
    var q = quote();
    var o = {
      name: orderForm.name.value.trim(),
      phone: orderForm.phone.value.trim(),
      address: orderForm.address.value.trim(),
      notes: orderForm.notes.value.trim(),
      payment: orderForm.payment.value,
      consignorId: state.consignorId,
      quote: q
    };
    var problem = !o.name ? ["name", "Please add your name."]
      : o.phone.replace(/\D/g, "").length < 10 ? ["phone", "Please add a phone number we can text."]
      : q.delivery && o.address.length < 6 ? ["address", "Please add your Louisville delivery address."]
      : null;
    if (problem) { err.textContent = problem[1]; err.hidden = false; orderForm[problem[0]].focus(); return; }
    err.hidden = true;

    state.customer = { name: o.name, phone: o.phone, address: o.address };
    save(KEY.customer, state.customer);

    var btn = $("#orderSubmit"); var label = btn.textContent;
    btn.disabled = true; btn.textContent = "Preparing your PDF…";
    try {
      var blob = await makePdf();
      o.fileName = pdfName();
      o.file = new File([blob], o.fileName, { type: "application/pdf" });
      o.orderId = "LT-" + state.consignorId.replace(/\s+/g, "") + "-" + stamp().slice(4).replace("_", "");
      o.summary = orderSummary(o);
      btn.textContent = "Sending your order…";
      var result;
      try { result = await sendOrder(o); }
      catch (sendErr) { result = { sent: false, attached: false, error: sendErr }; }
      lastOrder = o;
      showConfirmation(o, result);
    } catch (ex) {
      err.textContent = ex.message || "Something went wrong. Please try again.";
      err.hidden = false;
    } finally {
      btn.disabled = false; btn.textContent = label;
    }
  });

  function showConfirmation(o, result) {
    var done = result.sent && result.attached;
    $("#orderStep").hidden = true;
    $("#confirmStep").hidden = false;
    $("#orderSheet").scrollTop = 0;
    var badge = $("#confirmBadge");
    badge.className = "confirm-badge" + (done ? "" : " pending");
    badge.textContent = done ? "✓" : "1";
    $("#confirmTitle").textContent = done ? "Order received!" : (result.sent ? "Almost done — send us your PDF" : "One last step: send us your PDF");
    $("#confirmText").textContent = done
      ? "We got your order and your tag file. We'll text " + o.phone + " when your tags are ready."
      : result.sent
        ? "Your order details reached us. Tap “Share PDF to us” below so we get your tag file too."
        : "Tap “Share PDF to us” below to send your order and tag file by text or email.";
    $("#cOrderId").textContent = o.orderId;
    $("#cTotal").textContent = money(o.quote.total);

    var pay = $("#payBox");
    var amt = o.quote.total.toFixed(2);
    var html = "";
    if (o.payment === "Venmo") {
      html = CFG.venmoHandle
        ? '<div class="pay-line">Pay <strong>' + money(o.quote.total) + '</strong> on Venmo to <strong>@' + esc(CFG.venmoHandle) + '</strong><br>' +
          '<a class="btn btn-secondary btn-block" target="_blank" rel="noopener" href="https://venmo.com/' + encodeURIComponent(CFG.venmoHandle) + "?txn=pay&amount=" + amt + "&note=" + encodeURIComponent("Tags " + o.orderId) + '">Open Venmo</a></div>'
        : '<div class="pay-line">We\'ll text you our Venmo to pay <strong>' + money(o.quote.total) + "</strong>.</div>";
    } else if (o.payment === "Cash App") {
      html = CFG.cashAppHandle
        ? '<div class="pay-line">Pay <strong>' + money(o.quote.total) + '</strong> on Cash App to <strong>$' + esc(CFG.cashAppHandle) + '</strong><br>' +
          '<a class="btn btn-secondary btn-block" target="_blank" rel="noopener" href="https://cash.app/$' + encodeURIComponent(CFG.cashAppHandle) + "/" + amt + '">Open Cash App</a></div>'
        : '<div class="pay-line">We\'ll text you our Cash App to pay <strong>' + money(o.quote.total) + "</strong>.</div>";
    } else {
      html = '<div class="pay-line">Pay <strong>' + money(o.quote.total) + "</strong> in cash at " + (o.quote.delivery ? "delivery" : "pickup") + ".</div>";
    }
    pay.innerHTML = html;

    $("#backupHint").textContent = done ? "Want to be extra sure? You can also send the PDF straight to us:" : "Send your PDF to us:";
    var sms = $("#smsLink"), mail = $("#mailLink");
    var shortMsg = "Little Treasures tag order " + o.orderId + " — " + o.name + ", consignor " + o.consignorId + ", " + money(o.quote.total) + ". (Attaching my tag PDF.)";
    sms.hidden = !CFG.ownerPhone;
    if (CFG.ownerPhone) sms.href = "sms:" + CFG.ownerPhone.replace(/[^\d+]/g, "") + "?&body=" + encodeURIComponent(shortMsg);
    mail.hidden = !CFG.ownerEmail;
    if (CFG.ownerEmail) mail.href = "mailto:" + CFG.ownerEmail + "?subject=" + encodeURIComponent("Tag order " + o.orderId) + "&body=" + encodeURIComponent(o.summary + "\n\n(Please attach the PDF you saved.)");
  }

  $("#shareBtn").addEventListener("click", async function () {
    if (!lastOrder) return;
    var o = lastOrder;
    var data = { files: [o.file], title: "Little Treasures tag order " + o.orderId, text: o.summary };
    if (navigator.canShare && navigator.canShare({ files: [o.file] })) {
      try { await navigator.share(data); return; }
      catch (e) { if (e.name === "AbortError") return; }
    }
    // No file sharing here: save the PDF and open an email draft instead.
    triggerDownload(o.file, o.fileName);
    if (CFG.ownerEmail) {
      location.href = "mailto:" + CFG.ownerEmail + "?subject=" + encodeURIComponent("Tag order " + o.orderId) + "&body=" + encodeURIComponent(o.summary + "\n\n(The PDF was saved to your device — please attach it.)");
    } else {
      toast("PDF saved — attach it in a text or email to us.");
    }
  });
  $("#saveCopyBtn").addEventListener("click", function () { if (lastOrder) triggerDownload(lastOrder.file, lastOrder.fileName); });

  // ---------------------------------------------------------------- boot
  // Saved data can be anything (old versions, manual edits): keep only real tag objects.
  state.tags = (Array.isArray(state.tags) ? state.tags : [])
    .filter(function (t) { return t && typeof t === "object" && !Array.isArray(t); })
    .map(cleanTag);
  if (!state.settings || typeof state.settings !== "object") state.settings = { discount: "N", donate: "N" };
  loadLogo();
  renderQueue();
  if (window.LTLayout) {
    LTLayout.init().then(function () { renderQueue(); }).catch(function () {
      toast("PDF tools didn't load. Check your connection and refresh.", { error: true, ms: 6000 });
    });
  } else {
    toast("PDF tools didn't load. Check your connection and refresh.", { error: true, ms: 6000 });
  }
})();
