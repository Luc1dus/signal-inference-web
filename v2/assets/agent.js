/* Signal Inference v6: "Agent at work", the hero. The visitor picks a run with the buttons
   above the scene; it plays once and then rests on a still frame (no auto-cycling). One caption line under the scene, the
   full log one tap away. No pop-ups: when the agent asks a person, their station waits in ice blue, the scene dims around
   it and the caption says who is asked; the named person approves after a short wait.
   An AI agent wakes on an event, uses its tools, keeps what it verified apart from what it only suspects, waits for a
   person's OK and checks its own fix. Four example runs, each with and without the agent, and each laid out the way its
   workflow is shaped: an investigation pipeline, a three-way document match, a
   checklist wall with a deadline, a journey path. Stations are solid glass shapes (solid.js): the shape says what a
   station is, the colour says what is happening to it, and data moves as light along solid tubes.
   The canvas is decorative (aria-hidden): every fact is also in the DOM log beside it. Canvas 2D fallback without
   WebGL2; prefers-reduced-motion gets a calm version (no camera drift, slower light) plus a button for the full run.
   No storage, no network, no third-party code. URL switches for testing: ?gl=0 (2D fallback), ?q=1 (fixed full quality),
   ?run=shop|inv|tnd|qte and ?mode=without (start on that run). */
(function () {
  "use strict";
  var d = document, root = d.documentElement, win = window;
  var mq = win.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  var QS = location.search;
  var FORCE_Q = /[?&]q=1\b/.test(QS), NO_GL = /[?&]gl=0\b/.test(QS);

  /* ---------- helpers */
  function $(id) { return d.getElementById(id); }
  function L() { return root.lang === "cs" ? "cs" : "en"; }
  function cs() { return L() === "cs"; }
  function nbsp(s) { var re = /(^|[\s(„])([kvszouaiKVSZOUAI])\s+/g; return s.replace(re, "$1$2 ").replace(re, "$1$2 "); }
  function tx(o) { if (o == null) return ""; if (typeof o === "function") return tx(o()); if (typeof o === "string") return amounts(o); var s = o[L()] || o.en || ""; return amounts(cs() ? nbsp(s) : s); }
  function T(en, c) { return amounts(cs() ? nbsp(c) : en); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mix(a, b, t) { return a + (b - a) * t; }
  function ease(t) { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function ico(id) { return '<svg class="ico" aria-hidden="true"><use href="#i-' + id + '"/></svg>'; }
  function el(tag, cls, html) { var e = d.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  var NF = {};
  function nf(n, dig) { dig = dig || 0; var k = L() + dig; if (!NF[k]) NF[k] = new Intl.NumberFormat(cs() ? "cs-CZ" : "en-GB", { minimumFractionDigits: dig, maximumFractionDigits: dig }); return NF[k].format(n); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }

  /* money: every amount in the runs is defined once, in CZK, and shown in the visitor's currency (chosen by country).
     In text, an amount is the token {m:CZK}; tx() and T() format it at render time, so a currency switch repaints everything.
     CZK keeps the exact figures; other currencies are converted at a fixed illustrative rate and rounded to a clean figure:
     3 significant digits from 1,000 up, whole units below that, cents under 10. (2 significant digits broke the stories'
     own arithmetic, e.g. "1,400 paid out = 1,400 minus the 41 excess".) Example figures in the simulations, never prices. */
  var FX = { // units per 1 EUR, fixed 2026-10-20. CZK, DKK, HUF, PLN, SEK: ECB reference rates of 8 Oct 2026 (Bundesbank table);
    // USD: ECB, August 2026; GBP, CHF, NOK: approximate, not checked against the ECB. Update together when they drift.
    EUR: 1, CZK: 24.4, USD: 1.16, GBP: 0.87, PLN: 4.375, HUF: 366, CHF: 0.93, SEK: 11.19, DKK: 7.474, NOK: 11.7 };
  var CUR_OF = { CZ: "CZK", GB: "GBP", US: "USD", PL: "PLN", HU: "HUF", CH: "CHF", SE: "SEK", DK: "DKK", NO: "NOK" }; // anything else: EUR
  var H = { cur: "CZK" }, CF = {};
  function mround(x) { return x >= 100000 ? Math.round(x / 1000) * 1000 : x >= 1000 ? Math.round(x / 100) * 100 : x >= 100 ? Math.round(x / 10) * 10 : Math.round(x); }
  function clean(x) { if (x <= 0) return 0; if (x < 10) return Math.round(x * 100) / 100; if (x < 1000) return Math.round(x); var p = Math.pow(10, Math.floor(Math.log10(x)) - 2); return Math.round(x / p) * p; }
  function money(czk, exact) { // exact: a figure from the story ({m:18320} stays {m:18320}); otherwise a computed one, rounded
    var c = H.cur, v = c === "CZK" ? (exact ? Math.round(czk) : mround(czk)) : clean(czk / FX.CZK * FX[c]);
    var fd = Math.abs(v - Math.round(v)) > 1e-9 ? 2 : 0, k = L() + c + fd; // small converted amounts keep cents (€2.90)
    if (!CF[k]) CF[k] = new Intl.NumberFormat(cs() ? "cs-CZ" : "en-GB", { style: "currency", currency: c, minimumFractionDigits: fd, maximumFractionDigits: fd });
    return CF[k].format(v);
  }
  function mt(czk) { return "{m:" + Math.round(czk) + "}"; }
  function amounts(s) { return s.indexOf("{m:") < 0 ? s : s.replace(/\{m:(\d+)\}/g, function (x, n) { return money(+n, true); }); }

  /* story clock: seconds since 00:00 of the run's first day */
  var DOW = { en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], cs: ["Po", "Út", "St", "Čt", "Pá", "So", "Ne"] };
  var CZACC = ["v pondělí", "v úterý", "ve středu", "ve čtvrtek", "v pátek", "v sobotu", "v neděli"];
  var DOWL = { en: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], cs: ["pondělí", "úterý", "středa", "čtvrtek", "pátek", "sobota", "neděle"] };
  function hms(dd, h, m, s) { return dd * 86400 + h * 3600 + m * 60 + (s || 0); }
  function hm(sec) { sec = Math.floor(sec); var h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60); return (cs() ? h : pad(h)) + ":" + pad(m); }
  function hmsTxt(sec) { sec = Math.floor(sec); return pad(Math.floor(sec % 86400 / 3600)) + ":" + pad(Math.floor(sec % 3600 / 60)) + ":" + pad(sec % 60); }
  function dowOf(run, sec) { return (run.dow0 + Math.floor(sec / 86400)) % 7; }
  function dayTime(run, sec) { return DOW[L()][dowOf(run, sec)] + " " + hm(sec); }
  function dur(sec) {
    sec = Math.max(0, Math.round(sec)); if (sec < 60) return sec + " s";
    var m = Math.floor(sec / 60), s = sec % 60; if (m < 60) return m + " min" + (s ? " " + s + " s" : "");
    var h = Math.floor(m / 60), mm = m % 60; return h + " h" + (mm ? " " + mm + " min" : "");
  }
  function hoursTxt(h) { var r = Math.round(h * 10) / 10; return (h < 10 ? nf(r, r % 1 ? 1 : 0) : nf(Math.round(h))) + " h"; }

  /* ---------- 4x4 matrices, column-major (WebGL layout) */
  function persp(fy, asp, n, f) { var t = 1 / Math.tan(fy / 2), r = 1 / (n - f); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) * r, -1, 0, 0, 2 * f * n * r, 0]; }
  function sub3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function norm3(a) { var l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function cross3(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function dot3(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function lookAt(e, c, up) {
    var z = norm3(sub3(e, c)), x = norm3(cross3(up, z)), y = cross3(z, x);
    return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot3(x, e), -dot3(y, e), -dot3(z, e), 1];
  }
  function mul4(a, b) { var o = new Array(16); for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) { var s = 0; for (var k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; }
  function inv4(m) {
    var a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3], a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7],
      a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11], a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
    var b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11,
      b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30,
      b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    var det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06; if (!det) return m.slice(); det = 1 / det;
    return [(a11 * b11 - a12 * b10 + a13 * b09) * det, (a02 * b10 - a01 * b11 - a03 * b09) * det, (a31 * b05 - a32 * b04 + a33 * b03) * det, (a22 * b04 - a21 * b05 - a23 * b03) * det,
      (a12 * b08 - a10 * b11 - a13 * b07) * det, (a00 * b11 - a02 * b08 + a03 * b07) * det, (a32 * b02 - a30 * b05 - a33 * b01) * det, (a20 * b05 - a22 * b02 + a23 * b01) * det,
      (a10 * b10 - a11 * b08 + a13 * b06) * det, (a01 * b08 - a00 * b10 - a03 * b06) * det, (a30 * b04 - a31 * b02 + a33 * b00) * det, (a21 * b02 - a20 * b04 - a23 * b00) * det,
      (a11 * b07 - a10 * b09 - a12 * b06) * det, (a00 * b09 - a01 * b07 + a02 * b06) * det, (a31 * b01 - a30 * b03 - a32 * b00) * det, (a20 * b03 - a21 * b01 + a22 * b00) * det];
  }
  function xf4(m, x, y, z) { return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], m[3] * x + m[7] * y + m[11] * z + m[15]]; }

  /* ---------- colours (linear-ish RGB for the shaders) */
  var C = {
    violet: [0.62, 0.48, 1.0], rose: [1.0, 0.34, 0.5], ember: [1.0, 0.6, 0.34], gold: [1.0, 0.8, 0.48],
    ice: [0.56, 0.86, 1.0], dim: [0.42, 0.36, 0.6], white: [1.0, 0.94, 0.86]
  };
  /* v5 solid layer: role colours (what a station is) and state colours (what is happening to it) */
  function hx3(h) { return [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255]; }
  var K = {
    tool: hx3("#A68BFF"), sys: hx3("#8FA2FF"), doc: hx3("#C7BBD1"), human: hx3("#8FD8FF"), out: hx3("#FFCB80"), mem: hx3("#FFF1C9"),
    alarm: hx3("#FF4D5E"), sus: hx3("#FF9A5A"), ok: hx3("#5FE3A1"), flow: hx3("#FFCB80"), agent: hx3("#FFCB80"), flare: hx3("#FFF1C9"), dim: hx3("#5E5474")
  };

  /* =====================================================================================================================
     RUNS. Invented companies (checked in the ARES register: no match), realistic scope: the agent gets only the access
     listed on each station, proposes, and a named person approves anything that changes the world. Station positions:
     p = wide layout (x, z on the table), q = portrait layout. Beat times "at" are real seconds; "c" is story time.
     ===================================================================================================================== */
  var TAG = {
    ev: ["EVENT", "UDÁLOST"], tool: ["TOOL", "NÁSTROJ"], sus: ["SUSPECTED", "PODEZŘENÍ"], ver: ["VERIFIED", "OVĚŘENO"],
    draft: ["PREPARED", "PŘIPRAVENO"], wait: ["WAITING", "ČEKÁ"], ok: ["APPROVED", "SCHVÁLENO"], done: ["DONE", "HOTOVO"],
    chg: ["CHANGE", "ZMĚNA"], chk: ["CHECK", "KONTROLA"], miss: ["UNNOTICED", "NIKDO NEVÍ"], cmp: ["COMPLAINT", "STÍŽNOST"], stall: ["STUCK", "STOJÍ"],
    fix: ["FIXED", "OPRAVENO"], sum: ["RESULT", "VÝSLEDEK"], no: ["NOT YET", "ZATÍM NE"]
  };

  /* ---- run 1: e-shop checkout (the flagship) */
  var W24 = [0.25, 0.12, 0.07, 0.05, 0.05, 0.07, 0.15, 0.3, 0.45, 0.6, 0.7, 0.72, 0.7, 0.68, 0.7, 0.75, 0.85, 0.9, 0.95, 1, 1, 0.95, 0.75, 0.45];
  var SLOW0 = hms(0, 16, 31, 0), ALARM = hms(0, 16, 38, 4), CAUSE = hms(0, 16, 39, 40);
  function ordersBetween(t0, t1, peak) { // orders an hour follow a typical e-shop day; "peak" = a Friday evening hour
    var s = 0, t = t0; while (t < t1) { var hEnd = (Math.floor(t / 3600) + 1) * 3600, e = Math.min(hEnd, t1); s += W24[Math.floor(t / 3600) % 24] * (e - t) / 3600; t = e; }
    return s * peak;
  }
  function devFix(noticed) { // the developer works weekdays 08-20; reaching them and rolling back takes 1.5 h
    var c = noticed + 5400, day = Math.floor(c / 86400), dow = (4 + day) % 7, h = (c % 86400) / 3600;
    if (dow < 5 && h >= 8 && h < 20) return c;
    var d2 = day + (dow < 5 && h < 8 ? 0 : 1); while ((4 + d2) % 7 >= 5) d2++;
    return d2 * 86400 + 9 * 3600;
  }

  var SHOP = {
    id: "shop", uc: "webwatch", ic: "pulse", dow0: 4,
    cat: { en: "E-shop", cs: "E-shop" }, tab: { en: "Slow checkout", cs: "Pomalá pokladna" }, aud: { en: "E-shop · mid-sized", cs: "E-shop · střední firma" },
    who: { en: "Cyklo-Rám, online bike shop, 60 people", cs: "Cyklo-Rám, e-shop s koly, 60 lidí" },
    setup: { en: "Set the watchdog to your shop", cs: "Nastavit hlídače pro váš e-shop" },
    comp: { // INVESTIGATION PIPELINE: the live checkout behind, the agent's investigation lane in front, the approval gate at its end
      cam: { L: { pitch: 0.82, tgt: [0, 0, 0] }, P: { pitch: 0.9, tgt: [0, 0, 0] } },
      home: function (P) { return P ? [0, 0.24, -0.02] : [0.02, 0.26, -0.06]; },
      props: [
        { id: "shoppers", sh: 3, ro: "human", h: 0.11, p: [-1.548, -1.0], q: [-0.52, -1.56], l: { en: "Customers", cs: "Zákazníci" } },
        { id: "cart", sh: 0, ro: "sys", h: 0.11, p: [-0.765, -1.0], q: [-0.52, -0.78], l: { en: "Cart", cs: "Košík" } },
        { id: "orders", sh: 0, ro: "sys", h: 0.11, p: [0.783, -1.0], q: [-0.52, 0.78], l: { en: "Orders", cs: "Objednávky" } }
      ],
      labels: [{ k: "hyp", l: { en: "Suspects", cs: "Podezření" } }],
      hyp: { L: [[0.6, 0.85], [0.88, 0.85]], P: [[0.4, 0.78], [0.64, 0.78]] },
      draw: function (S) {
        var jam = S.ease("jam", S.fx.jam ? 1 : 0, 2.2), J = jam > 0.5, o = S.v.o, fv = 46 + o, W = S.mode === "without";
        var cu = S.prop("shoppers"), ca = S.prop("cart"), or = S.prop("orders"), se = S.st("set"), by = S.st("buyer"), lg = S.st("log"), lb = S.st("lab"), ph = S.st("phone");
        // the live checkout: orders flow to the payment step, which jams while the widget is slow
        S.tube(S.at(cu), S.at(ca), K.flow, fv * (1 - 0.55 * jam), 0.8);
        S.tube(S.at(ca), S.at(se), J ? K.alarm : K.flow, J ? -22 : fv, 0.85);
        S.tube(S.at(se), S.at(or), J ? K.alarm : K.flow, J ? -11 : fv, 0.85 - 0.4 * jam);
        S.tube(S.at(by), S.at(ca), K.tool, W ? 0 : 56, W ? 0.12 : 0.5, 0.012); // a test purchase every 5 minutes
        var cs2 = S.fx.cust || 0; // without the agent, the real customers carry the story: leaving at payment, then paying again
        S.label("shoppers", S.shape(cu.x, cu.z, hOf(cu), 3, cs2 === 1 ? K.alarm : cs2 === 2 ? K.ok : K.human, cs2 ? 0.6 : 0.15, 0.9),
          cs2 === 1 ? T("leaving at payment", "odcházejí u platby") : cs2 === 2 ? T("paying again", "zase platí") : T(o + " orders/h", o + " obj./h"));
        S.label("cart", S.shape(ca.x, ca.z, hOf(ca), 0, mixc(K.sys, K.alarm, 0.55 * jam), 0.15 + 0.35 * jam, 0.9), J ? T("stuck at payment", "vázne u platby") : T("ok", "v pořádku"));
        S.label("orders", S.shape(or.x, or.z, hOf(or), 0, K.sys, 0.15, 0.9), J ? T("1 in 3 fails", "každá 3. selže") : T("going through", "procházejí"));
        // the investigation lane lights up step by step as the agent gets there
        var hs = S.P ? this.hyp.P : this.hyp.L, hc = [(hs[0][0] + hs[1][0]) / 2, 0, (hs[0][1] + hs[1][1]) / 2];
        S.lane(S.at(by), S.at(lg), "l1", live(lg), K.tool);
        S.lane(S.at(lg), S.at(lb), "l2", live(lb), K.tool);
        S.lane(S.at(lb), hc, "l3", E.sh[0].ver, K.ok);
        S.lane(hc, S.at(ph), "l4", live(ph), K.human);
        // Petra's approval travels to the widget as one bright pulse; the rollback lands there
        if (ph.state === "ok" && S.mem.ok == null) S.mem.ok = S.t;
        var ok = S.mem.ok != null;
        if (!W) S.tube(S.at(ph), S.at(se), K.human, ok ? 40 : 0, ok ? 0.5 : 0.12, 0.012);
        if (ok) S.spark(S.at(ph), S.at(se), (S.t - S.mem.ok) / 1.1, K.human);
        S.hyp(hs, "hyp", function () { return E.sh[0].ver ? T("cause: widget 4.2", "příčina: widget 4.2") : T("widget 4.2 · CDN", "widget 4.2 · CDN"); });
      }
    },
    st: [
      { id: "buyer", k: "tool", ic: "cart", off: 1, sh: 1, ro: "tool", l: { en: "Test customer", cs: "Testovací zákazník" },
        s0: { en: "checkout 1.9 s", cs: "pokladna 1,9 s" },
        a: { en: "A scripted shopper that goes through to the payment page every 5 minutes and stops before paying. No real card, no admin password.", cs: "Skriptovaný zákazník, který každých 5 minut projde až na platební stránku a před zaplacením skončí. Bez skutečné karty a bez hesla do administrace." },
        p: [-1.458, 0.85], q: [0.52, -1.56] },
      { id: "log", k: "tool", ic: "doc", off: 1, sh: 2, ro: "doc", l: { en: "Change log", cs: "Záznam změn" },
        a: { en: "Read-only: the list of updates and setting changes your developer already keeps.", cs: "Jen pro čtení: seznam aktualizací a změn nastavení, který už vede váš vývojář." },
        p: [-0.72, 0.85], q: [0.52, -0.78] },
      { id: "lab", k: "tool", ic: "pulse", off: 1, sh: 7, ro: "tool", h: 0.14, l: { en: "Network trace", cs: "Síťový záznam" }, ls: { en: "Trace", cs: "Záznam" },
        a: { en: "What the test customer’s browser recorded: every request and how long it took.", cs: "Co zaznamenal prohlížeč testovacího zákazníka: každý požadavek a jak dlouho trval." },
        p: [0.018, 0.85], q: [0.52, 0.0] },
      { id: "set", k: "tool", ic: "key", sh: 0, ro: "sys", sz: 1.3, l: { en: "Payment widget", cs: "Platební widget" },
        a: { en: "A limited key, set up with your developer: it can switch only the payment widget version, and only after a person approves.", cs: "Omezený klíč nastavený s vaším vývojářem: smí přepnout jen verzi platebního widgetu, a to jen po schválení člověkem." },
        p: [0.018, -1.0], q: [-0.52, 0.0] },
      { id: "phone", k: "human", ic: "phone", sh: 4, ro: "human", l: { en: "Petra’s phone", cs: "Petřin telefon" },
        a: { en: "Petra runs the e-shop. Nothing changes until she taps Approve.", cs: "Petra vede e-shop. Nic se nezmění, dokud neklepne na Schválit." },
        p: [1.458, 0.85], q: [0.52, 1.56] },
      { id: "note", k: "out", ic: "book", off: 1, sh: 5, ro: "out", l: { en: "Incident note", cs: "Záznam o incidentu" },
        a: { en: "Written to your shared folder, with a ticket for the developer.", cs: "Uloží se do vaší sdílené složky, s úkolem pro vývojáře." },
        p: [1.548, -1.0], q: [-0.52, 1.56] }
    ],
    sl: [
      { k: "o", min: 5, max: 150, step: 1, def: 40, l: { en: "Orders an hour, Friday evening", cs: "Objednávek za hodinu, pátek večer" }, f: function (v) { return nf(v); } },
      { k: "b", min: 300, max: 6000, step: 50, def: 1450, l: { en: "Average order", cs: "Průměrná objednávka" }, f: function (v) { return money(v); } },
      { k: "h", min: 1, max: 60, step: 1, def: 17, l: { en: "Someone notices after", cs: "Někdo si všimne za" },
        f: function (v) { var t = SLOW0 + v * 3600; return v + " h · " + dayTime(SHOP, t); } }
    ],
    model: function (v, ctx) {
      var fixWith = ctx.fixWith || hms(0, 16, 51, 31), noticed = SLOW0 + v.h * 3600, fixOff = devFix(noticed);
      function lost(t) { return ordersBetween(SLOW0, Math.max(SLOW0, t), v.o) / 3 * v.b; }
      return { fixWith: fixWith, fixOff: fixOff, noticed: noticed, lost: lost, start: SLOW0 };
    },
    kpi: function (v, m, live) {
      var w = live.mode === "with" ? m.lost(Math.min(live.clock, m.fixWith)) : m.lost(m.fixWith),
        o = live.mode === "without" ? m.lost(Math.min(live.clock, m.fixOff)) : m.lost(m.fixOff);
      return [
        { k: { en: "Lost while checkout is slow", cs: "Ztráta, než se pokladna opraví" }, bars: 1,
          w: money(w), o: money(o), wv: w, ov: m.lost(m.fixOff) },
        { k: { en: "Cause verified", cs: "Příčina ověřena" },
          w: dur(CAUSE - ALARM), ws: T("after the alarm", "po alarmu"),
          o: dayTime(SHOP, m.fixOff), os: T("after " + dur(m.fixOff - SLOW0).replace(/ \d+ min$/, ""), "po " + dur(m.fixOff - SLOW0).replace(/ \d+ min$/, "")) },
        { k: { en: "Your time", cs: "Váš čas" },
          w: T("1 tap", "1 klepnutí"), ws: T("+ a minute to read", "+ minuta čtení"),
          o: "≈ 3 h", os: T("complaints, calls, checking", "stížnosti, telefony, zjišťování") }
      ];
    },
    note: { en: "Illustration: orders follow a typical day, about 1 in 3 orders fails while payments time out, and the developer works weekdays 8:00–20:00.",
      cs: "Ilustrace: objednávky podle běžného průběhu dne, zhruba každá třetí při vypršení platby selže a vývojář pracuje ve všední dny 8–20 h." },
    beats: function (v) {
      return [
        { at: 0, c: hms(0, 16, 37, 52), agent: "sleep" },
        { at: 0.05, c: hms(0, 16, 37, 52), lc: hms(0, 16, 30, 4), tag: "chk", t: { en: "Test customer: checkout 1.9 s. Normal.", cs: "Testovací zákazník: pokladna 1,9 s. V pořádku." } },
        { at: 0.1, c: hms(0, 16, 37, 52), lc: hms(0, 16, 35, 3), tag: "chk", t: { en: "Test customer: checkout 2.0 s. Normal.", cs: "Testovací zákazník: pokladna 2,0 s. V pořádku." } },
        { at: 0.9, c: ALARM, tag: "ev", wave: ["buyer", "rose"], on: { buyer: "alarm", set: "alarm" }, fx: { jam: 1 }, chip: { buyer: { en: "checkout 9.8 s", cs: "pokladna 9,8 s" } }, agent: "work",
          t: { en: "Test customer: checkout took 9.8 s instead of the usual 1.9 s. The agent wakes up.", cs: "Testovací zákazník: pokladna trvala 9,8 s místo obvyklých 1,9 s. Agent se probouzí." } },
        { at: 2.1, c: hms(0, 16, 38, 9), tag: "tool", fly: "buyer", stream: ["buyer", 1], chip: { buyer: { en: "payment step 8.7 s", cs: "platba 8,7 s" } },
          t: { en: "Replays the purchase: the payment step takes 8.7 s, and 2 of 6 times the payment form doesn’t load.", cs: "Zopakuje nákup: platební krok trvá 8,7 s a ve 2 případech ze 6 se platební formulář nenačte." } },
        { at: 3.5, c: hms(0, 16, 38, 16), tag: "tool", fly: "log", stream: ["log", 1], on: { log: "active" }, chip: { log: { en: "2 changes today", cs: "dnes 2 změny" } },
          t: { en: "Change log: the payment widget was updated to 4.2 at 16:31; CDN cache rules changed at 16:20.", cs: "Záznam změn: v 16:31 aktualizace platebního widgetu na 4.2, v 16:20 změna pravidel cache v CDN." } },
        { at: 4.8, c: hms(0, 16, 38, 22), tag: "sus", shards: [1, 1], on: { log: "sus" }, stream: null,
          t: { en: "Payment widget 4.2, live since 16:31, seven minutes before the alarm.", cs: "Platební widget 4.2, nasazený v 16:31, sedm minut před alarmem." } },
        { at: 5.4, c: hms(0, 16, 38, 23), tag: "sus",
          t: { en: "CDN cache rules, changed at 16:20.", cs: "Pravidla cache v CDN, změněná v 16:20." } },
        { at: 6.3, c: hms(0, 16, 38, 51), tag: "tool", fly: "lab", stream: ["lab", 1], on: { lab: "active", log: "done" }, chip: { lab: { en: "widget 8.4 s", cs: "widget 8,4 s" } },
          t: { en: "Network trace of the test purchases: 8.4 of the 8.7 s is spent waiting for the payment widget’s server. Pages from the CDN load in 0.3 s.", cs: "Síťový záznam testovacích nákupů: 8,4 z 8,7 s se čeká na server platebního widgetu. Stránky z CDN se načtou za 0,3 s." } },
        { at: 7.7, c: CAUSE, tag: "ver", wave: ["lab", "gold"], shards: [2, 0], on: { lab: "done" }, chip: { lab: { en: "cause found", cs: "příčina nalezena" } },
          t: { en: "Cause: payment widget 4.2. CDN ruled out.", cs: "Příčina: platební widget 4.2. CDN vyloučeno." } },
        { at: 8.8, c: hms(0, 16, 40, 5), tag: "draft", stream: null, shards: [0, 0],
          t: { en: "Prepares a rollback to 4.1 and a note for the developer with the evidence. Nothing has changed yet.", cs: "Připraví návrat na 4.1 a poznámku pro vývojáře s důkazy. Zatím se nic nezměnilo." } },
        { at: 9.8, c: hms(0, 16, 40, 12), tag: "wait", fly: "phone", stream: ["phone", -1], on: { phone: "wait" }, agent: "wait",
          gate: { auto: 5, rate: 132 },
          t: { en: "Asks Petra, who runs the e-shop, to approve the rollback.", cs: "Žádá Petru, která vede e-shop, o schválení návratu." } },
        { at: 9.9, cr: 0, tag: "ok", wave: ["phone", "ice"], on: { phone: "ok" }, agent: "work", stream: null,
          t: function (g) { return { en: "Petra approved on her phone at " + hm(g.c) + ".", cs: "Petra schválila v telefonu v " + hm(g.c) + "." }; } },
        { at: 10.9, cr: 14, tag: "tool", fly: "set", stream: ["set", -1], on: { set: "active" }, chip: { set: { en: "widget 4.1", cs: "widget 4.1" } }, fix: 1, fx: { jam: 0 },
          t: { en: "Switches the widget back to 4.1 with a key that can change only this one setting.", cs: "Vrátí widget na 4.1 klíčem, který smí měnit jen toto jedno nastavení." } },
        { at: 12.3, cr: 95, tag: "ver", fly: "buyer", stream: ["buyer", 1], wave: ["buyer", "gold"], on: { buyer: "done", set: "done" }, chip: { buyer: { en: "checkout 1.9 s", cs: "pokladna 1,9 s" } },
          t: { en: "Checkout is back to 1.9 s in 3 test runs, and orders are coming through again.", cs: "Pokladna je ve 3 testech zpět na 1,9 s a objednávky zase přibývají." } },
        { at: 13.7, cr: 160, tag: "done", fly: "note", stream: ["note", -1], on: { note: "done" }, chip: { note: { en: "ticket filed", cs: "úkol založen" } },
          t: { en: "Incident note and a ticket for the developer: cause, evidence and what to fix in 4.2.", cs: "Záznam o incidentu a úkol pro vývojáře: příčina, důkazy a co opravit ve verzi 4.2." } },
        { at: 15.2, cr: 170, fly: "home", stream: null, agent: "idle", end: 1 }
      ];
    },
    off: function (v) {
      var noticed = SLOW0 + v.h * 3600, fix = devFix(noticed), late = fix - noticed > 6 * 3600, m = this.model(v, {});
      return [
        { at: 0, c: SLOW0 - 25, agent: "off" },
        { at: 0.8, c: SLOW0, tag: "chg", wave: ["set", "rose"], on: { set: "alarm" }, fx: { jam: 1 }, chip: { set: { en: "widget 4.2", cs: "widget 4.2" } },
          t: { en: "Payment widget 4.2 goes live. Checkout slows to 9.8 s and 1 in 3 payments fails.", cs: "Nasadí se platební widget 4.2. Pokladna zpomalí na 9,8 s a každá třetí platba selže." } },
        { at: 2.4, c: SLOW0 + 3000, tag: "miss", fx: { cust: 1 },
          t: { en: "Friday evening, the busiest hours. Customers give up at the payment step and nobody is watching.", cs: "Páteční večer, nejsilnější hodiny. Zákazníci to u platby vzdávají a nikdo to nehlídá." } },
        { at: 5.8, c: noticed, tag: "cmp", wave: ["phone", "rose"], on: { phone: "alarm" },
          t: function () { return { en: dayTime(SHOP, noticed) + ": the first complaint arrives by email: “I can’t pay for my order.”", cs: dayTime(SHOP, noticed) + ": první stížnost e-mailem: „Nejde mi zaplatit objednávka.“" }; } },
        { at: 7.2, c: noticed + 1620, tag: "stall", on: { phone: "wait" },
          t: late ? { en: "Petra calls the developer. No answer until the next working morning.", cs: "Petra volá vývojáři. Do dalšího pracovního rána to nebere." }
            : { en: "Petra calls the developer, who starts looking for the cause.", cs: "Petra volá vývojáři a ten začne hledat příčinu." } },
        { at: 10.2, c: fix, tag: "fix", wave: ["set", "gold"], on: { set: "done", phone: "idle" }, fx: { jam: 0, cust: 2 }, chip: { set: { en: "widget 4.1", cs: "widget 4.1" } },
          t: function () { return { en: dayTime(SHOP, fix) + ": the developer finds the widget update and rolls it back.", cs: dayTime(SHOP, fix) + ": vývojář najde aktualizaci widgetu a vrátí ji zpět." }; } },
        { at: 11.8, c: fix + 60, tag: "sum", end: 1,
          t: function () { return { en: "Checkout was broken for " + dur(fix - SLOW0) + ". Lost orders: about " + money(m.lost(fix)) + ".", cs: "Pokladna byla rozbitá " + dur(fix - SLOW0) + ". Ztracené objednávky zhruba za " + money(m.lost(fix)) + "." }; } }
      ];
    }
  };

  /* ---- run 2: invoice mismatch at a mid-sized manufacturer (read-only access, approval rule in code, audit log) */
  var INV = {
    id: "inv", uc: "exceptions", ic: "diff", dow0: 1,
    cat: { en: "Invoices", cs: "Faktury" }, tab: { en: "Order and invoice don’t match", cs: "Faktura nesedí s objednávkou" }, aud: { en: "Mid-sized", cs: "Střední firma" },
    who: { en: "Strojírny Litava, metalwork, 140 people", cs: "Strojírny Litava, kovovýroba, 140 lidí" },
    setup: { en: "Set mismatch checks to your numbers", cs: "Nastavit kontrolu nesouladů podle vás" },
    comp: { // THREE-WAY MATCH: order, delivery note and invoice on a triangle with the agent inside; sources behind, approval and outputs in front
      cam: { L: { pitch: 0.78, tgt: [0, 0, 0.04] }, P: { pitch: 0.92, tgt: [0, 0, -0.1] } },
      cen: { L: [0, 0.02], P: [0, -0.19] },
      home: function (P) { var c = this.cen[P ? "P" : "L"]; return [c[0], 0.3, c[1]]; },
      hover: function (s, P) { if (s.id !== "po" && s.id !== "dn" && s.id !== "inv") return null; var c = this.cen[P ? "P" : "L"]; return [mix(c[0], s.x, 0.4), 0.28, mix(c[1], s.z, 0.4) + 0.02]; },
      clock: 1,
      labels: [{ k: "cn", l: { en: "Credit note", cs: "Dobropis" } }],
      draw: function (S) {
        var fx = S.fx, P = S.P, po = S.st("po"), dn = S.st("dn"), iv = S.st("inv"), erp = S.st("erp"), ctr = S.st("ctr"), ap = S.st("appr"), out = S.st("out");
        var c = this.cen[P ? "P" : "L"], cen = [c[0], 0, c[1]];
        function side(a, b, key) { // a match line between two documents: compared, suspect, mismatch, then resolved / matching
          var m = fx[key] || 0, col = m === 2 ? K.sus : m === 3 ? K.alarm : m >= 4 ? K.ok : K.tool, v = m === 1 ? 90 : m === 2 ? 46 : m === 3 ? -18 : m === 4 ? 60 : 0;
          S.tube(S.at(a, 0.03), S.at(b, 0.03), col, v, m ? 0.92 : 0.18, m ? 0.02 : 0.012);
        }
        side(po, dn, "pd"); side(dn, iv, "di"); side(iv, po, "ip");
        S.tube(S.at(erp), cen, K.sys, live(erp) ? 70 : 0, live(erp) ? 0.6 : 0.14, 0.012);
        S.tube(S.at(ctr), S.at(iv), K.doc, live(ctr) ? 60 : 0, live(ctr) ? 0.6 : 0.14, 0.012);
        S.tube(S.at(iv), S.at(ap), K.human, live(ap) ? 50 : 0, live(ap) ? 0.55 : 0.12, 0.012);
        if (ap.state === "ok" && S.mem.ok == null) S.mem.ok = S.t;
        if (S.mem.ok != null) { S.tube(S.at(ap), S.at(out), K.human, 40, 0.5, 0.012); S.spark(S.at(ap), S.at(out), (S.t - S.mem.ok) / 1.2, K.human); }
        // the credit note request appears beside the invoice and turns green when the supplier's credit note matches
        var cn = S.ease("cn", fx.cn ? 1 : 0, 2.5);
        if (cn > 0.02) S.label("cn", S.shape(iv.x + (P ? 0 : 0.44), iv.z + (P ? 0.46 : -0.3), 0.08, 8, fx.cn === 2 ? K.ok : K.out, 0.5, cn), fx.cn === 2 ? T("D-311 matches", "D-311 sedí") : money(18320, true), cn);
        // the audit log: one bar of light per logged step
        var n = MODE === "with" ? Math.min(10, LINES.length) : 0, ax = out.x + (P ? 0.3 : 0.34);
        for (var k = 0; k < n; k++) S.tube([ax - 0.09, 0.03 + k * 0.034, out.z], [ax + 0.09, 0.03 + k * 0.034, out.z], K.out, 0, k === n - 1 ? 1 : 0.55, 0.009);
      }
    },
    st: [
      { id: "erp", k: "tool", ic: "db", sh: 0, ro: "sys", l: { en: "ERP check", cs: "Kontrola v ERP" },
        a: { en: "Your ERP flags invoices that don’t match an order. The agent is told; it doesn’t keep asking.", cs: "Vaše ERP označí faktury, které nesedí s objednávkou. Agent dostane zprávu, nemusí se pořád ptát." },
        p: [-1.7, -0.86], q: [-0.6, -1.42] },
      { id: "inv", k: "tool", ic: "invoice", sh: 2, ro: "doc", sz: 1.3, l: { en: "Invoice 1184", cs: "Faktura 1184" },
        a: { en: "Read-only: the PDF from the inbox for supplier invoices.", cs: "Jen pro čtení: PDF ze schránky pro přijaté faktury." },
        p: [0.95, 0.46], q: [0.6, 0.12] },
      { id: "po", k: "tool", ic: "doc", off: 1, sh: 2, ro: "doc", sz: 1.2, l: { en: "Order PO-8841", cs: "Objednávka PO-8841" },
        a: { en: "Read-only access to orders in the ERP. It can’t change them.", cs: "Přístup jen pro čtení k objednávkám v ERP. Nemůže je měnit." },
        p: [0, -0.86], q: [0, -0.8] },
      { id: "dn", k: "tool", ic: "truck", off: 1, sh: 2, ro: "doc", sz: 1.2, l: { en: "Delivery note", cs: "Dodací list" },
        a: { en: "Read-only: what the warehouse received and signed for.", cs: "Jen pro čtení: co sklad převzal a podepsal." },
        p: [-0.95, 0.46], q: [-0.6, 0.12] },
      { id: "ctr", k: "tool", ic: "seal", off: 1, sh: 2, ro: "doc", h: 0.12, l: { en: "Supplier contract", cs: "Smlouva s dodavatelem" }, ls: { en: "Contract", cs: "Smlouva" },
        a: { en: "Read-only: agreed prices and how long they are valid.", cs: "Jen pro čtení: dohodnuté ceny a jak dlouho platí." },
        p: [1.7, -0.86], q: [0.6, -1.42] },
      { id: "appr", k: "human", ic: "phone", sh: 4, ro: "human", l: { en: "Jana, purchasing", cs: "Jana z nákupu" },
        a: { en: "The named approver. A request over {m:10000} can’t leave without her, whatever the AI writes.", cs: "Určená schvalovatelka. Žádost nad {m:10000} bez ní neodejde, ať AI napíše cokoli." },
        p: [1.7, 0.98], q: [0.6, 1.06] },
      { id: "out", k: "out", ic: "mail", sh: 5, ro: "out", l: { en: "Supplier email + audit log", cs: "E-mail dodavateli + audit" }, ls: { en: "Email + audit", cs: "E-mail + audit" },
        a: { en: "Sent only after approval. Every step is logged: what it read, who approved, what was sent.", cs: "Odejde až po schválení. Každý krok se zaznamená: co četl, kdo schválil, co odešlo." },
        p: [-1.7, 0.98], q: [-0.6, 1.06] }
    ],
    sl: [
      { k: "v", min: 5, max: 600, step: 5, def: 80, l: { en: "Mismatches a month", cs: "Nesouladů měsíčně" }, f: function (v) { return nf(v); } },
      { k: "m", min: 10, max: 90, step: 5, def: 25, l: { en: "Minutes per check by hand", cs: "Minut na ruční kontrolu" }, f: function (v) { return v + " min"; } }
    ],
    model: function (v) { return { by: v.v * v.m / 60, ag: v.v * (0.65 * 5 + 0.35 * v.m) / 60 }; },
    kpi: function (v, m, live) {
      var w = 0, o = live.mode === "without" && live.clock < hms(14, 9, 0, 0) ? 0 : 18320;
      return [
        { k: { en: "Overpaid on invoice 1184", cs: "Přeplaceno na faktuře 1184" }, bars: 1, w: money(w), o: money(live.mode === "without" ? o : 18320, live.mode !== "without"), wv: w, ov: 18320,
          ws: T("credit note on Wednesday", "dobropis ve středu"), os: T("found at the audit", "zjištěno při auditu") },
        { k: { en: "Cause verified", cs: "Příčina ověřena" }, w: dur(41), ws: T("after the ERP flag", "po označení v ERP"), o: T("2 months", "2 měsíce"), os: T("later, at the audit", "později, při auditu") },
        { k: { en: "Team time a month", cs: "Čas týmu měsíčně" }, w: "≈ " + hoursTxt(m.ag), ws: T("approvals + hard cases", "schválení + těžké případy"),
          o: "≈ " + hoursTxt(m.by), os: T("every mismatch by hand", "každý nesoulad ručně") }
      ];
    },
    note: { en: "Illustration: the agent fully explains about 2 in 3 mismatches; each takes you about 5 minutes to approve. The rest you check by hand.",
      cs: "Ilustrace: agent plně vysvětlí zhruba 2 ze 3 nesouladů a schválení vám zabere asi 5 minut. Zbytek kontrolujete ručně." },
    beats: function () {
      return [
        { at: 0, c: hms(0, 9, 11, 48), agent: "sleep" },
        { at: 0.05, c: hms(0, 9, 11, 48), lc: hms(0, 6, 0, 0), tag: "chk", t: { en: "ERP overnight import: 41 invoices matched their orders. Nothing to do.", cs: "Noční import do ERP: 41 faktur sedí s objednávkami. Není co řešit." } },
        { at: 0.9, c: hms(0, 9, 12, 3), tag: "ev", wave: ["erp", "rose"], on: { erp: "alarm" }, chip: { erp: { en: "1 mismatch", cs: "1 nesoulad" } }, agent: "work",
          t: { en: "The ERP flags invoice 1184 from the steel supplier: {m:157200} invoiced, the order says {m:148800}.", cs: "ERP označí fakturu 1184 od dodavatele oceli: fakturováno {m:157200}, v objednávce {m:148800}." } },
        { at: 2.1, c: hms(0, 9, 12, 6), tag: "tool", fly: "inv", stream: ["inv", 1], on: { inv: "active", erp: "done" }, chip: { inv: { en: "120 × 1,310", cs: "120 × 1 310" } },
          t: { en: "Reads the invoice: 120 steel profiles at {m:1310} each.", cs: "Přečte fakturu: 120 ocelových profilů po {m:1310}." } },
        { at: 3.3, c: hms(0, 9, 12, 9), tag: "tool", fly: "po", stream: ["po", 1], on: { po: "active", inv: "done" }, fx: { ip: 1 }, chip: { po: { en: "120 × 1,240", cs: "120 × 1 240" } },
          t: { en: "Order PO-8841, read-only: 120 profiles at the contract price of {m:1240}.", cs: "Objednávka PO-8841, jen pro čtení: 120 profilů za smluvní cenu {m:1240}." } },
        { at: 4.5, c: hms(0, 9, 12, 13), tag: "tool", fly: "dn", stream: ["dn", 1], on: { dn: "active", po: "done" }, fx: { pd: 1, di: 1 }, chip: { dn: { en: "112 received", cs: "převzato 112" } },
          t: { en: "Delivery note, read-only: the warehouse received and signed for 112 profiles.", cs: "Dodací list, jen pro čtení: sklad převzal a podepsal 112 profilů." } },
        { at: 5.6, c: hms(0, 9, 12, 15), tag: "sus", shards: [1, 1], on: { dn: "done" }, stream: null, fx: { di: 2 },
          t: { en: "8 profiles invoiced but never delivered.", cs: "8 profilů je fakturováno, ale nedodáno." } },
        { at: 6.2, c: hms(0, 9, 12, 16), tag: "sus", fx: { ip: 2 },
          t: { en: "A newer price list was used instead of the contract price.", cs: "Místo smluvní ceny byl použit novější ceník." } },
        { at: 7.2, c: hms(0, 9, 12, 31), tag: "tool", fly: "ctr", stream: ["ctr", 1], on: { ctr: "active" }, chip: { ctr: { en: "1,240 until 31 Dec", cs: "1 240 do 31. 12." } },
          t: { en: "Supplier contract: {m:1240} per profile, valid until 31 December.", cs: "Smlouva s dodavatelem: {m:1240} za profil, platí do 31. prosince." } },
        { at: 8.5, c: hms(0, 9, 12, 44), tag: "ver", wave: ["ctr", "gold"], shards: [2, 2], on: { ctr: "done" }, fx: { di: 3, ip: 3, pd: 5 },
          t: { en: "Both confirmed: 8 profiles short ({m:10480}) and {m:70} too much on each of the 112 delivered ({m:7840}).", cs: "Obojí potvrzeno: chybí 8 profilů ({m:10480}) a každý ze 112 dodaných je o {m:70} dražší ({m:7840})." } },
        { at: 9.7, c: hms(0, 9, 13, 5), tag: "draft", stream: null, shards: [0, 0], fx: { cn: 1 },
          t: { en: "Drafts a credit note request for {m:18320} with all three documents attached.", cs: "Připraví žádost o dobropis na {m:18320} se všemi třemi doklady." } },
        { at: 10.7, c: hms(0, 9, 13, 6), tag: "wait", fly: "appr", stream: ["appr", -1], on: { appr: "wait" }, agent: "wait",
          gate: { auto: 5, rate: 588 },
          t: { en: "Requests over {m:10000} need Jana from purchasing. That rule is in code, not in the AI’s instructions.", cs: "Žádost nad {m:10000} musí schválit Jana z nákupu. To pravidlo je v kódu, ne v pokynech pro AI." } },
        { at: 10.8, cr: 0, tag: "ok", wave: ["appr", "ice"], on: { appr: "ok" }, agent: "work", stream: null,
          t: function (g) { return { en: "Jana approved at " + hm(g.c) + ".", cs: "Jana schválila v " + hm(g.c) + "." }; } },
        { at: 11.8, cr: 20, tag: "tool", fly: "out", stream: ["out", -1], on: { out: "active" },
          t: { en: "Sends the request to the supplier and asks accounts payable to hold invoice 1184.", cs: "Pošle žádost dodavateli a požádá účtárnu, ať fakturu 1184 zatím neplatí." } },
        { at: 13.0, cr: 40, fly: "home", stream: null, agent: "sleep", on: { out: "done" } },
        { at: 15.0, c: hms(1, 14, 20, 2), tag: "ev", wave: ["inv", "violet"], fly: "inv", stream: ["inv", 1], on: { inv: "active" }, agent: "work", chip: { inv: { en: "credit note D-311", cs: "dobropis D-311" } },
          t: { en: "Wednesday 14:20: the supplier’s credit note arrives and the agent wakes on that email.", cs: "Středa 14:20: přijde dobropis od dodavatele a agent se na ten e-mail probudí." } },
        { at: 16.3, c: hms(1, 14, 20, 40), tag: "ver", wave: ["inv", "gold"], on: { inv: "done" }, stream: null, fx: { di: 4, ip: 4, cn: 2 },
          t: { en: "Credit note D-311 for {m:18320} matches the difference exactly.", cs: "Dobropis D-311 na {m:18320} sedí s rozdílem přesně." } },
        { at: 17.5, c: hms(1, 14, 21, 0), tag: "done", fly: "out", stream: ["out", -1], on: { out: "done" }, chip: { out: { en: "audit log complete", cs: "audit kompletní" } },
          t: { en: "Audit log complete: what it read, what it found, who approved and what was sent.", cs: "Auditní záznam je kompletní: co četl, co zjistil, kdo schválil a co odeslal." } },
        { at: 18.9, c: hms(1, 14, 21, 10), fly: "home", stream: null, agent: "idle", end: 1 }
      ];
    },
    off: function () {
      return [
        { at: 0, c: hms(0, 9, 11, 48), agent: "off" },
        { at: 0.9, c: hms(0, 9, 12, 3), tag: "ev", wave: ["erp", "rose"], on: { erp: "alarm" }, chip: { erp: { en: "24 in the queue", cs: "24 ve frontě" } },
          t: { en: "The ERP flags invoice 1184. It joins 23 other mismatches waiting for someone.", cs: "ERP označí fakturu 1184. Přidá se k 23 dalším nesouladům, které čekají na člověka." } },
        { at: 3.0, c: hms(2, 16, 0, 0), tag: "stall", on: { erp: "wait" },
          t: { en: "Month-end closing. Nobody gets to the queue this week.", cs: "Měsíční uzávěrka. Tento týden se k frontě nikdo nedostane." } },
        { at: 5.6, c: hms(14, 9, 0, 0), tag: "miss", wave: ["inv", "rose"], on: { inv: "alarm" },
          t: { en: "Day 14, the due date: invoice 1184 is paid in full, {m:157200}.", cs: "14. den, splatnost: faktura 1184 se zaplatí celá, {m:157200}." } },
        { at: 8.4, c: hms(63, 10, 0, 0), tag: "fix", wave: ["ctr", "gold"], on: { ctr: "done" }, fx: { di: 3, ip: 3 },
          t: { en: "Two months later, at the audit, someone finds the {m:18320} difference and starts chasing the supplier.", cs: "O dva měsíce později při auditu někdo najde rozdíl {m:18320} a začne ho po dodavateli vymáhat." } },
        { at: 10.0, c: hms(63, 10, 25, 0), tag: "sum", end: 1,
          t: { en: "One invoice out of about 80 a month, each needing 25 minutes by hand.", cs: "Jedna faktura z asi 80 měsíčně a každá chce 25 minut ruční práce." } }
      ];
    }
  };

  /* ---- run 3: a tender with 12 documents over 9 days (waits for events, reminds, escalates, resumes) */
  var TND = {
    id: "tnd", uc: "chaser", ic: "plane", dow0: 0, days: 1,
    cat: { en: "Tenders", cs: "Zakázky" }, tab: { en: "12 documents by the deadline", cs: "12 dokladů do termínu" }, aud: { en: "Small business", cs: "Malá firma" },
    who: { en: "Brdstav, construction, 25 people", cs: "Brdstav, stavební firma, 25 lidí" },
    setup: { en: "Set the document chaser to your numbers", cs: "Nastavit sběr dokumentů podle vás" },
    comp: { // CHECKLIST WALL + DEADLINE: the documents as a wall of tiles, a timeline with the deadline in front, people and tools between
      cam: { L: { pitch: 0.66, tgt: [0, 0.1, -0.05] }, P: { pitch: 0.84, tgt: [0, 0.08, 0] } },
      home: function (P) { return P ? [0, 0.28, -0.5] : [-0.45, 0.32, -0.2]; },
      hover: function (s, P) {
        if (s.id === "tnd") return P ? [0, 0.3, -0.78] : [0, 0.34, -0.5];
        if (s.id === "sub") return P ? [s.x, 0.26, s.z - 0.2] : [s.x, 0.3, s.z - 0.12];
        return null;
      },
      clock: 1,
      wall: function (n, P) { // the tile grid of the checklist wall
        var cols = P ? (n <= 12 ? 3 : n <= 20 ? 4 : 5) : (n <= 12 ? 4 : n <= 20 ? 5 : 6), rows = Math.ceil(n / cols);
        var pitch = Math.min((P ? 1.5 : 2.3) / cols, (P ? 1.1 : 1.08) / rows);
        return { cols: cols, rows: rows, pitch: pitch, th: pitch * 0.36, z: P ? -1.12 : -0.82 };
      },
      rail: function (P) { return P ? { z: 1.5, x0: -0.8, x1: 0.8 } : { z: 1.15, x0: -1.75, x1: 1.75 }; },
      subX: function (P) { return P ? [-0.27, -0.09, 0.09, 0.27] : [-0.33, -0.11, 0.11, 0.33]; },
      multi: { sub: function (S, s) { // four subcontractors; the silent one turns red when it needs Radek's call
        var off = RUN.comp.subX(S.P);
        for (var k = 0; k < 4; k++) {
          var bad = s.state === "alarm" && k === 3;
          S.shape(s.x + off[k], s.z + (k % 2 ? 0.035 : -0.035), 0.075, 3, bad ? K.alarm : s.state === "done" ? K.ok : s.c, bad ? 0.9 : s.hot, s.a);
        }
        var c = project(s.x, 0, s.z + 0.035); return c ? { x: c[0], y: c[1] } : null;
      } },
      labels: [{ k: "d1", l: { en: "Day 1", cs: "1. den" } }, { k: "dl", l: { en: "Deadline", cs: "Termín" } }],
      extent: function (P, pts) {
        var g = this.wall(vals(RUN).n, P), r = this.rail(P), w = (g.cols - 1) / 2 * g.pitch + g.th, top = g.rows * g.pitch * 0.92 + 0.02;
        pts.push([-w, 0, g.z], [w, 0, g.z], [-w, top, g.z], [w, top, g.z], [r.x0, 0, r.z], [r.x1, 0.17, r.z]);
      },
      draw: function (S) {
        var v = S.v, n = v.n, dl = v.dl, fx = S.fx, P = S.P, g = this.wall(n, P), r = this.rail(P);
        var shown = S.ease("wall", fx.wall ? 1 : 0, 2), gN = fx.g || 0, ci = fx.ci != null ? fx.ci : -1, cnt = 0, cert = null;
        for (var i = 0; i < n; i++) { // tiles: waiting (paper), checked (green), problem (red)
          var col = i % g.cols, row = Math.floor(i / g.cols), x = (col - (g.cols - 1) / 2) * g.pitch, yb = 0.012 + (g.rows - 1 - row) * g.pitch * 0.92;
          var st = i === ci ? (fx.cert || 0) : (cnt < gN ? 2 : 0); if (i !== ci && st === 2) cnt++;
          var a = clamp(shown * 1.8 - i / n * 0.8, 0, 1) * (st ? 1 : 0.72);
          var hot = st === 3 ? 0.7 + 0.3 * Math.sin(S.t * 6) : st === 2 ? 0.35 : fx.wait ? 0.12 + 0.12 * Math.sin(S.t * 2 + i) : 0.08;
          S.shape(x, g.z, g.th, 8, st === 3 ? K.alarm : st === 2 ? K.ok : K.doc, hot, a, yb, row === g.rows - 1 ? 1 : 0);
          if (i === ci) cert = [x, yb + g.th, g.z];
        }
        var mail = S.st("mail"), sub = S.st("sub"), ins = S.st("ins"), fold = S.st("fold"), off = this.subX(P);
        var on = mail.state === "active" || sub.state === "active"; // requests and reminders fan out to the subcontractors
        for (var k = 0; k < 4; k++) S.tube(S.at(mail), [sub.x + off[k], 0, sub.z + (k % 2 ? 0.035 : -0.035)], K.tool, on ? 70 : 0, on ? 0.6 : 0.1, 0.009);
        if (cert) S.tube(S.at(ins), cert, fx.cert === 2 ? K.ok : K.sys, live(ins) ? 60 : 0, live(ins) ? 0.5 : 0.08, 0.01);
        S.tube([0, 0, g.z], S.at(fold), K.out, live(fold) ? 70 : 0, live(fold) ? 0.5 : 0.1, 0.012);
        // the timeline: days pass while the agent sleeps between events; the deadline waits at the end
        var day = DIR ? DIR.clock / 86400 + 1 : 1, xd = mix(r.x0, r.x1, clamp((day - 1) / dl, 0, 1));
        S.tube([r.x0, 0, r.z], [r.x1, 0, r.z], K.tool, 0, 0.45, 0.013);
        S.tube([r.x0, 0, r.z], [xd, 0, r.z], K.out, 0, 1, 0.017, 0, 3);
        for (var d = 1; d <= dl; d++) { var xt = mix(r.x0, r.x1, (d - 1) / dl); S.tube([xt, 0, r.z], [xt, 0.05, r.z], d <= day ? K.out : K.tool, 0, d <= day ? 0.8 : 0.3, 0.006); }
        S.label("d1", S.lp(r.x0, r.z), "", 1);
        S.label("dl", S.shape(r.x1, r.z, 0.075, 4, K.out, 0.6, 0.95), T("day " + dl, dl + ". den"), 1);
        S.shape(xd, r.z, 0.06, 9, K.flare, 0.9, 1);
      }
    },
    st: [
      { id: "tnd", k: "tool", ic: "doc", ro: "doc", l: { en: "Tender documents", cs: "Zadávací dokumentace" }, ls: { en: "Tender documents", cs: "Dokumentace" },
        a: { en: "Read-only: the tender files you downloaded.", cs: "Jen pro čtení: soubory zakázky, které jste stáhli." },
        p: [0, -0.82], q: [0, -1.12] },
      { id: "list", k: "mem", ic: "list", off: 1, sh: 0, ro: "mem", l: { en: "Checklist: its memory", cs: "Seznam: jeho paměť" }, ls: { en: "Checklist", cs: "Seznam" },
        a: { en: "Its notes: what’s done, what’s missing, who it’s waiting for and what comes next. That’s how it can wait for days.", cs: "Jeho poznámky: co je hotovo, co chybí, na koho čeká a co přijde dál. Díky nim může čekat celé dny." },
        p: [-1.75, -0.42], q: [-0.62, -0.14] },
      { id: "mail", k: "tool", ic: "mail", off: 1, sh: 1, ro: "tool", l: { en: "Tender mailbox", cs: "Schránka zakázek" }, ls: { en: "Mailbox", cs: "Schránka" },
        a: { en: "Sends from your mailbox only after approval and wakes when a reply lands.", cs: "Posílá z vaší schránky až po schválení a probudí se, když přijde odpověď." },
        p: [-0.95, 0.3], q: [0.02, -0.14] },
      { id: "sub", k: "tool", ic: "people", sh: 3, ro: "human", h: 0.075, l: { en: "4 subcontractors", cs: "4 subdodavatelé" },
        a: { en: "Reference letters, licences and price confirmations come from them.", cs: "Od nich přijdou reference, oprávnění a potvrzení cen." },
        p: [0.2, 0.3], q: [-0.36, 0.48] },
      { id: "ins", k: "tool", ic: "umbrella", sh: 0, ro: "sys", l: { en: "Insurer and bank", cs: "Pojišťovna a banka" }, ls: { en: "Insurer, bank", cs: "Pojišťovna" },
        a: { en: "The liability insurance certificate and the bank guarantee.", cs: "Certifikát pojištění odpovědnosti a bankovní záruka." },
        p: [1.75, -0.42], q: [0.64, -0.14] },
      { id: "own", k: "human", ic: "phone", sh: 4, ro: "human", l: { en: "Radek, the owner", cs: "Radek, majitel" },
        a: { en: "Approves the first message to each person and makes the calls an email can’t.", cs: "Schválí první zprávu každému a zavolá tam, kde e-mail nestačí." },
        p: [1.42, 0.68], q: [0.56, 0.48] },
      { id: "fold", k: "out", ic: "folder", off: 1, sh: 5, ro: "out", l: { en: "Tender folder", cs: "Složka zakázky" },
        a: { en: "Every document checked, named and filed, ready to upload.", cs: "Každý dokument zkontrolovaný, pojmenovaný a uložený, připravený k nahrání." },
        p: [-0.3, 0.8], q: [0, 1.02] }
    ],
    sl: [
      { k: "n", min: 4, max: 30, step: 1, def: 12, l: { en: "Documents to collect", cs: "Dokumentů k sehnání" }, f: function (v) { return nf(v); } },
      { k: "p", min: 2, max: 15, step: 1, def: 7, l: { en: "People to chase", cs: "Lidí k urgování" }, f: function (v) { return nf(v); } },
      { k: "dl", min: 6, max: 30, step: 1, def: 10, l: { en: "Days until the deadline", cs: "Dní do termínu" }, f: function (v) { return nf(v); } }
    ],
    model: function (v) {
      function wd(n) { var w = (n - 1) % 7; return w === 5 ? n + 2 : w === 6 ? n + 1 : n; } // day 1 is a Monday
      var rem = wd(Math.max(3, Math.round(v.dl * 0.3) + 1)), esc = wd(Math.max(rem + 1, Math.round(v.dl * 0.7))), done = Math.max(wd(v.dl - 1), esc + 1);
      return { by: v.n * 0.5, ag: (v.p + 12) / 60, rem: rem, esc: esc, done: done };
    },
    kpi: function (v, m) {
      return [
        { k: { en: "Your time on it", cs: "Váš čas" }, bars: 1, w: "≈ " + Math.round(m.ag * 60) + " min", o: "≈ " + hoursTxt(m.by), wv: m.ag, ov: m.by,
          ws: T("approvals and one call", "schválení a jeden telefonát"), os: T("emails, calls, checking", "e-maily, telefony, kontrola") },
        { k: { en: "Ready", cs: "Hotovo" }, w: T("day " + m.done + " of " + v.dl, m.done + ". den z " + v.dl), ws: T("with time to spare", "s rezervou"),
          o: T("day " + v.dl + ", 23:40", v.dl + ". den, 23:40"), os: T("the last evening", "poslední večer") },
        { k: { en: "Expired certificate", cs: "Prošlý certifikát" }, w: T("day 2", "2. den"), ws: T("caught and renewed", "zachycen a obnoven"),
          o: T("missed", "přehlédnut"), os: T("flagged at the opening", "odhalen při otevírání obálek") }
      ];
    },
    note: { en: "Illustration: about 30 minutes of chasing and checking per document by hand; the agent needs your approvals and one phone call.",
      cs: "Ilustrace: ručně zhruba 30 minut urgování a kontroly na dokument; agent potřebuje vaše schválení a jeden telefonát." },
    beats: function (v) {
      var m = this.model(v), first = Math.max(1, Math.round(v.n * 0.42)), silent = Math.max(1, Math.round(v.p * 0.3)), cert = v.dl - 2;
      function day(n, h, mi, s) { return hms(n - 1, h, mi, s); }
      return [
        { at: 0, c: day(1, 8, 28, 0), agent: "sleep" },
        { at: 0.05, c: day(1, 8, 28, 0), lc: day(1, 8, 0, 0), tag: "chk", t: { en: "Tender watcher: 2 new public tenders today; 1 fits Brdstav.", cs: "Hlídač zakázek: dnes 2 nové veřejné zakázky, 1 sedí pro Brdstav." } },
        { at: 0.9, c: day(1, 8, 30, 0), tag: "ev", wave: ["tnd", "violet"], on: { tnd: "alarm" }, agent: "work",
          t: { en: "New tender: a school gym renovation. Bids are due in " + v.dl + " days.", cs: "Nová zakázka: rekonstrukce školní tělocvičny. Nabídky do " + v.dl + " dnů." } },
        { at: 2.1, c: day(1, 8, 31, 10), tag: "tool", fly: "tnd", stream: ["tnd", 1], on: { tnd: "active" }, fx: { wall: 1 }, chip: { tnd: { en: v.n + " documents", cs: v.n + " dokumentů" } },
          t: { en: "Reads the tender conditions: " + v.n + " documents needed from " + v.p + " people.", cs: "Přečte zadávací podmínky: potřeba " + v.n + " dokumentů od " + v.p + " lidí." } },
        { at: 3.4, c: day(1, 8, 33, 0), tag: "draft", fly: "list", stream: ["list", -1], on: { list: "active", tnd: "done" }, chip: { list: { en: "0 of " + v.n, cs: "0 z " + v.n } },
          t: { en: "Writes its checklist: what, from whom, by when. That is its memory while it waits.", cs: "Sepíše si seznam: co, od koho a do kdy. To je jeho paměť, zatímco čeká." } },
        { at: 4.6, c: day(1, 8, 34, 0), tag: "wait", fly: "own", stream: ["own", -1], on: { own: "wait" }, agent: "wait",
          gate: { auto: 4.5, rate: 133 },
          t: { en: "Asks Radek, the owner, to approve the " + v.p + " request emails.", cs: "Požádá majitele Radka o schválení " + v.p + " e-mailů se žádostmi." } },
        { at: 4.7, cr: 0, tag: "ok", wave: ["own", "ice"], on: { own: "ok" }, agent: "work", stream: null,
          t: function (g) { return { en: "Radek approved at " + hm(g.c) + ".", cs: "Radek schválil v " + hm(g.c) + "." }; } },
        { at: 5.7, cr: 30, tag: "tool", fly: "mail", stream: ["mail", -1], on: { mail: "active", own: "idle" }, fx: { wait: 1 }, chip: { mail: { en: v.p + " sent", cs: "odesláno " + v.p } },
          t: { en: v.p + " personal requests sent. The agent sleeps until a reply arrives.", cs: "Odešle " + v.p + " osobních žádostí. Agent spí, dokud nepřijde odpověď." } },
        { at: 6.9, cr: 60, fly: "home", stream: null, agent: "sleep", on: { mail: "idle" } },
        { at: 8.3, c: day(2, 10, 15, 0), tag: "ev", wave: ["mail", "violet"], fly: "mail", stream: ["mail", 1], on: { mail: "active" }, agent: "work",
          t: { en: "Day 2: replies bring " + first + " documents. It wakes on each one.", cs: "2. den: v odpovědích přijde " + first + " dokumentů. Probudí se na každou z nich." } },
        { at: 9.5, c: day(2, 10, 17, 0), tag: "ver", fly: "fold", stream: ["fold", -1], on: { fold: "active", mail: "done" }, fx: { g: first - 1 }, chip: { fold: { en: (first - 1) + " of " + v.n, cs: (first - 1) + " z " + v.n } },
          t: { en: "Checks names, dates and signatures: " + (first - 1) + " of " + first + " are fine and filed.", cs: "Zkontroluje jména, data a podpisy: " + (first - 1) + " z " + first + " sedí a jsou uložené." } },
        { at: 10.7, c: day(2, 10, 18, 0), tag: "sus", shards: [1, 0], stream: null, fx: { ci: first - 1, cert: 3 },
          t: { en: "The insurance certificate expires on day " + cert + ", before the bids are opened.", cs: "Certifikát pojištění vyprší " + cert + ". den, ještě před otevíráním obálek." } },
        { at: 11.8, c: day(2, 10, 19, 0), tag: "tool", fly: "ins", stream: ["ins", -1], on: { ins: "active" }, chip: { ins: { en: "renewal asked", cs: "žádost o obnovu" } },
          t: { en: "Asks the insurer for the renewed certificate.", cs: "Požádá pojišťovnu o obnovený certifikát." } },
        { at: 13.0, c: day(2, 10, 20, 0), fly: "home", stream: null, agent: "sleep", on: { ins: "idle" } },
        { at: 14.4, c: day(m.rem, 8, 0, 0), tag: "tool", wave: ["mail", "violet"], fly: "sub", stream: ["sub", -1], on: { sub: "active" }, agent: "work", fx: { g: Math.max(first - 1, v.n - 1 - silent) },
          t: { en: "Day " + m.rem + ": polite reminders to the " + silent + " people who haven’t replied.", cs: m.rem + ". den: zdvořile připomene " + silent + " lidem, kteří neodpověděli." } },
        { at: 15.6, c: day(m.esc, 8, 0, 0), tag: "wait", fly: "own", stream: ["own", -1], on: { own: "wait", sub: "alarm" }, agent: "wait",
          gate: { auto: 4, rate: 900 },
          t: { en: "Day " + m.esc + ": the roofing subcontractor is still silent. Asks Radek to call.", cs: m.esc + ". den: subdodavatel střechy pořád mlčí. Požádá Radka, ať zavolá." } },
        { at: 15.7, cr: 0, tag: "ok", wave: ["own", "ice"], on: { own: "ok", sub: "done" }, agent: "work", stream: null, fx: { g: Math.max(first - 1, v.n - 2) },
          t: { en: "Radek calls. The reference letter arrives that afternoon.", cs: "Radek zavolá. Reference dorazí to odpoledne." } },
        { at: 17.0, c: day(m.esc, 11, 5, 0), tag: "ver", fly: "ins", stream: ["ins", 1], wave: ["ins", "gold"], shards: [2, 0], on: { ins: "done" }, fx: { cert: 2 }, chip: { ins: { en: "valid to next year", cs: "platí do příštího roku" } },
          t: { en: "Day " + m.esc + ": the renewed certificate arrives, valid until next year.", cs: m.esc + ". den: přijde obnovený certifikát, platný do příštího roku." } },
        { at: 18.3, c: day(m.done, 16, 0, 0), tag: "done", fly: "fold", stream: ["fold", -1], on: { fold: "done", list: "done" }, shards: [0, 0], fx: { g: v.n - 1, wait: 0 }, chip: { fold: { en: v.n + " of " + v.n, cs: v.n + " z " + v.n }, list: { en: "complete", cs: "kompletní" } },
          t: { en: "Day " + m.done + ": " + v.n + " of " + v.n + " documents checked and filed, " + (v.dl - m.done) + " day" + (v.dl - m.done === 1 ? "" : "s") + " to spare.", cs: m.done + ". den: " + v.n + " z " + v.n + " dokumentů zkontrolováno a uloženo, " + (v.dl - m.done === 1 ? "den" : (v.dl - m.done) + (v.dl - m.done < 5 ? " dny" : " dní")) + " v záloze." } },
        { at: 19.7, c: day(m.done, 16, 1, 0), fly: "home", stream: null, agent: "idle", end: 1 }
      ];
    },
    off: function (v) {
      var m = this.model(v);
      function day(n, h, mi) { return hms(n - 1, h, mi, 0); }
      return [
        { at: 0, c: day(1, 8, 28), agent: "off" },
        { at: 0.9, c: day(1, 8, 30), tag: "ev", wave: ["tnd", "violet"], on: { tnd: "alarm" }, fx: { wall: 1, wait: 1 },
          t: { en: "New tender, bids due in " + v.dl + " days. The office starts emailing " + v.p + " people.", cs: "Nová zakázka, nabídky do " + v.dl + " dnů. Kancelář začne psát " + v.p + " lidem." } },
        { at: 3.2, c: day(Math.max(3, Math.round(v.dl * 0.45)), 15, 0), tag: "stall", on: { sub: "wait", tnd: "idle" }, fx: { g: Math.round((v.n - 1) * 0.5) },
          t: { en: "Replies trickle in. The office chases by phone in between other work.", cs: "Odpovědi přicházejí po kapkách. Kancelář urguje telefonem mezi jinou prací." } },
        { at: 5.6, c: day(v.dl - 2, 9, 0), tag: "miss", on: { ins: "alarm" },
          t: { en: "Day " + (v.dl - 2) + ": the insurance certificate in the pile expires. Nobody checks the date.", cs: (v.dl - 2) + ". den: certifikát pojištění v hromádce vyprší. Datum nikdo nekontroluje." } },
        { at: 7.6, c: day(v.dl, 21, 40), tag: "stall", on: { sub: "done" }, fx: { g: v.n - 1, ci: v.n - 1, cert: 2, wait: 0 },
          t: { en: "Day " + v.dl + ", 21:40: the last reference letter arrives and the bid goes out before midnight.", cs: v.dl + ". den ve 21:40 dorazí poslední reference a nabídka odchází před půlnocí." } },
        { at: 9.8, c: day(v.dl + 1, 10, 0), tag: "cmp", wave: ["ins", "rose"], fx: { cert: 3 },
          t: { en: "At the opening, the client flags the expired certificate. The bid is at risk.", cs: "Při otevírání obálek zadavatel upozorní na prošlý certifikát. Nabídka je v ohrožení." } },
        { at: 11.4, c: day(v.dl + 1, 10, 5), tag: "sum", end: 1,
          t: { en: "About " + hoursTxt(m.by) + " of chasing, and the one problem that mattered was missed.", cs: "Zhruba " + hoursTxt(m.by) + " urgování a jediný problém, na kterém záleželo, zůstal přehlédnutý." } }
      ];
    }
  };

  /* ---- run 4: a small business turns an inquiry into a priced quote (journey path) */
  var QTE = {
    id: "qte", uc: null, ic: "quote", dow0: 1,
    cat: { en: "Quotes", cs: "Nabídky" }, tab: { en: "From inquiry to quote", cs: "Od poptávky k nabídce" }, aud: { en: "Small business", cs: "Malá firma" },
    who: { en: "A print shop, 12 people", cs: "Tiskárna, 12 lidí" },
    setup: { en: "Set quotes up from your price list", cs: "Nastavit nabídky z vašeho ceníku" },
    comp: { // JOURNEY PATH: one curved path of milestones; the agent walks it and waits at the gates
      cam: { L: { pitch: 0.86, tgt: [0, 0, 0] }, P: { pitch: 0.98, tgt: [0, 0, 0] } },
      path: { L: [[-1.8, 1.0], [-1.1, -0.47], [-0.2, 0.34], [0.6, -0.6], [1.35, 0.2], [1.8, -0.95]], P: [[-0.5, -1.62], [0.5, -1.08], [-0.5, -0.54], [0.5, 0], [-0.5, 0.54], [0.5, 1.08], [-0.5, 1.62]] },
      home: function () { var q = pathAt(0), r = [q[0], 0.22, q[1]]; r.pf = 0; return r; },
      homeStay: 1, clock: 1,
      hover: function (s) { if (s.def.pf == null) return null; var q = pathAt(s.def.pf), r = [q[0], 0.22, q[1]]; r.pf = s.def.pf; return r; },
      labels: [{ k: "hyp", l: { en: "Discount", cs: "Sleva" } }],
      extent: function (P, pts) { for (var i = 0; i <= 24; i++) { var q = pathAt(i / 24); pts.push([q[0], 0, q[1]]); } },
      draw: function (S) {
        var pp = S.ease("pp", S.fx.pp || 0, 1.3), paid = S.ease("paid", S.fx.paid ? 1 : 0, 1), N = 48, lit = mixc(K.tool, K.out, paid), i, q;
        if (!E.path.seg) { E.path.seg = []; for (i = 0; i <= N; i++) E.path.seg.push(pathAt(i / N)); } // sampled once per layout
        for (i = 0; i < N; i++) { // the path: dim ahead, lit where the claim has been
          var f0 = i / N, f1 = (i + 1) / N, A = E.path.seg[i], B = E.path.seg[i + 1];
          S.tube([A[0], 0, A[1]], [B[0], 0, B[1]], K.tool, 0, 0.5, 0.011, 0, 1);
          if (f0 < pp) { var M = pathAt(Math.min(f1, pp)); S.tube([A[0], 0, A[1]], [M[0], 0, M[1]], lit, 0, 1, 0.019, 0, 2); }
        }
        if (pp > 0.02) { var u = (S.t * (E.calm ? 0.1 : 0.22)) % 1.25; if (u <= 1) { var h0 = pathAt(Math.max(0, u - 0.05) * pp), h1 = pathAt(u * pp); S.tube([h0[0], 0.004, h0[1]], [h1[0], 0.004, h1[1]], K.flare, 0, 0.95, 0.022, 0, 3); } }
        var ms = [0]; RUN.st.forEach(function (d) { if (d.pf != null) ms.push(d.pf); });
        for (i = 0; i < ms.length; i++) { q = pathAt(ms[i]); var on = pp >= ms[i] - 0.004; S.shape(q[0], q[1], 0.042, 9, on ? lit : K.dim, on ? 0.6 : 0.1, on ? 1 : 0.7); }
        for (i = 0; i < MAXS; i++) { var s = E.st[i]; if (!s.def || s.def.pf == null) continue; q = pathAt(s.def.pf); S.tube([q[0], 0, q[1]], S.at(s), s.c, 0, 0.35, 0.007); }
        var rc = S.st("rec"); // the discount question floats over the past orders that settle it
        S.hyp([[rc.x, rc.z]], "hyp", function () { return E.sh[0].ver ? T("5% agreed", "5 % dohodnuto") : T("5% discount?", "sleva 5 %?"); }, topOf(rc.def) + 0.07);
      }
    },
    st: [
      { id: "msg", k: "tool", ic: "mail", sh: 1, ro: "tool", pf: 0.04, side: 1, l: { en: "Inquiry", cs: "Poptávka" },
        a: { en: "The inquiry as it arrives in the sales mailbox, with any attachments.", cs: "Poptávka tak, jak přijde do obchodní schránky, i s přílohami." },
        p: [-1.22, -0.00], q: [-0.5, 0.2] },
      { id: "pol", k: "tool", ic: "tag", off: 1, sh: 2, ro: "doc", pf: 0.21, side: -1, l: { en: "Price list", cs: "Ceník" },
        a: { en: "Read-only: your own price list, as you keep it today.", cs: "Jen pro čtení: váš vlastní ceník, tak jak ho dnes vedete." },
        p: [-0.82, -0.55], q: [-0.52, -0.62] },
      { id: "rec", k: "tool", ic: "receipt", off: 1, sh: 2, ro: "doc", h: 0.12, pf: 0.37, side: 1, l: { en: "Past orders", cs: "Dřívější zakázky" },
        a: { en: "Read-only: earlier orders and what was agreed with this customer.", cs: "Jen pro čtení: dřívější zakázky a co bylo s tímto zákazníkem dohodnuto." },
        p: [0.04, -0.74], q: [0.0, -1.18] },
      { id: "form", k: "tool", ic: "quote", off: 1, sh: 2, ro: "doc", pf: 0.53, side: -1, l: { en: "Quote draft", cs: "Koncept nabídky" }, ls: { en: "Draft", cs: "Koncept" },
        a: { en: "Written in your own quote template. Nothing is sent without Tomáš.", cs: "Napsaný ve vaší šabloně nabídky. Bez Tomáše se nic neodešle." },
        p: [0.93, -0.48], q: [0.52, -0.72] },
      { id: "eva", k: "human", ic: "phone", sh: 4, ro: "human", pf: 0.67, side: 1, l: { en: "Tomáš, sales", cs: "Tomáš, obchod" },
        a: { en: "Tomáš checks the price and decides what goes out in the company’s name.", cs: "Tomáš zkontroluje cenu a rozhodne, co odejde jménem firmy." },
        p: [1.20, 0.13], q: [0.55, 0.08] },
      { id: "insr", k: "tool", ic: "mail", sh: 0, ro: "sys", pf: 0.83, side: -1, l: { en: "Customer’s replies", cs: "Odpovědi zákazníka" }, ls: { en: "Customer", cs: "Zákazník" },
        a: { en: "Replies land in the sales mailbox; the agent wakes when one arrives.", cs: "Odpovědi chodí do obchodní schránky; agent se probudí, když nějaká přijde." },
        p: [0.57, 0.65], q: [0.5, 0.88] },
      { id: "pack", k: "out", ic: "folder", off: 1, sh: 5, ro: "out", pf: 0.985, side: 1, l: { en: "Order draft", cs: "Koncept objednávky" },
        a: { en: "The accepted quote becomes a draft order in your system. A person confirms it.", cs: "Z přijaté nabídky vznikne koncept objednávky ve vašem systému. Potvrzuje ho člověk." },
        p: [-0.75, 0.58], q: [-0.45, 1.02] }
    ],
    sl: [
      { k: "n", min: 100, max: 20000, step: 100, def: 2000, l: { en: "Copies", cs: "Počet kusů" }, f: function (v) { return nf(v); } }
    ],
    kpi: function () {
      return [
        { k: { en: "Quote sent", cs: "Nabídka odeslána" }, w: "17 min", ws: T("after the inquiry", "po poptávce"),
          o: T("next day", "druhý den"), os: T("when someone got to it", "až se k tomu někdo dostal") },
        { k: { en: "Agreed discount", cs: "Dohodnutá sleva" }, w: T("applied", "uplatněna"), ws: T("found in the March order", "z březnové zakázky"),
          o: T("missed", "opomenuta"), os: T("the customer pointed it out", "upozornil na ni zákazník") },
        { k: { en: "Tomáš’s time", cs: "Tomášův čas" }, w: "≈ 10 min", ws: T("checking and approving", "kontrola a schválení"),
          o: T("≈ 1.5 h", "≈ 1,5 h"), os: T("pricing, searching, writing", "počítání, hledání, psaní") }
      ];
    },
    model: function () { return {}; },
    note: { en: "Illustration: prices come only from your own price list, and discounts only from what was agreed in earlier orders.",
      cs: "Ilustrace: ceny jen z vašeho vlastního ceníku a slevy jen podle toho, co bylo dohodnuto v dřívějších zakázkách." },
    beats: function () {
      return [
        { at: 0, c: hms(0, 9, 10, 0), agent: "sleep" },
        { at: 0.9, c: hms(0, 9, 12, 0), tag: "ev", wave: ["msg", "violet"], on: { msg: "alarm" }, agent: "work", chip: { msg: { en: "2,000 brochures", cs: "2 000 brožur" } }, fx: { pp: 0.04 },
          t: { en: "A language school asks for a price: 2,000 A5 brochures, 16 pages, delivery in two weeks.", cs: "Jazyková škola chce cenu: 2 000 brožur A5, 16 stran, dodání do dvou týdnů." } },
        { at: 2.1, c: hms(0, 9, 13, 0), tag: "tool", fly: "pol", stream: ["pol", 1], on: { pol: "active", msg: "done" }, fx: { pp: 0.21 }, chip: { pol: { en: "{m:19600}", cs: "{m:19600}" } },
          t: { en: "Price list: A5, 16 pages, 2,000 copies comes to {m:19600}.", cs: "Ceník: A5, 16 stran, 2 000 kusů vychází na {m:19600}." } },
        { at: 3.3, c: hms(0, 9, 14, 0), tag: "tool", fly: "rec", stream: ["rec", 1], on: { rec: "active", pol: "done" }, fx: { pp: 0.37 }, chip: { rec: { en: "3 earlier orders", cs: "3 zakázky" } },
          t: { en: "Past orders: the school has ordered three times, the last time in March.", cs: "Dřívější zakázky: škola objednávala třikrát, naposledy v březnu." } },
        { at: 4.5, c: hms(0, 9, 15, 0), tag: "sus", shards: [1, 0], on: { rec: "sus" }, stream: null,
          t: { en: "The March order shows a lower price. There may be an agreed discount.", cs: "Březnová zakázka má nižší cenu. Možná je dohodnutá sleva." } },
        { at: 5.6, c: hms(0, 9, 16, 0), tag: "ver", shards: [2, 0], on: { rec: "done" }, wave: ["rec", "gold"],
          t: { en: "Confirmed in the March email: 5% off for this customer from 1,000 copies.", cs: "Potvrzeno v březnovém e-mailu: pro tohoto zákazníka 5 % sleva od 1 000 kusů." } },
        { at: 6.7, c: hms(0, 9, 18, 0), tag: "draft", fly: "form", stream: ["form", -1], on: { form: "active" }, fx: { pp: 0.53 }, chip: { form: { en: "{m:18620}", cs: "{m:18620}" } },
          t: { en: "Drafts the quote in your template: {m:18620} after the agreed 5%, delivery in 10 working days.", cs: "Připraví nabídku ve vaší šabloně: {m:18620} po dohodnuté 5% slevě, dodání do 10 pracovních dní." } },
        { at: 7.9, c: hms(0, 9, 19, 0), tag: "wait", fly: "eva", stream: ["eva", -1], on: { eva: "wait" }, agent: "wait", fx: { pp: 0.67 }, shards: [0, 0],
          gate: { auto: 4.5, rate: 120 },
          t: { en: "Asks Tomáš from sales to check the price and approve the quote.", cs: "Požádá Tomáše z obchodu, ať zkontroluje cenu a nabídku schválí." } },
        { at: 8.0, cr: 0, tag: "ok", wave: ["eva", "ice"], on: { eva: "ok", form: "done" }, agent: "work", stream: null,
          t: function (g) { return { en: "Tomáš approved at " + hm(g.c) + ".", cs: "Tomáš schválil v " + hm(g.c) + "." }; } },
        { at: 9.1, cr: 60, tag: "tool", fly: "insr", stream: ["insr", -1], on: { insr: "active" }, fx: { pp: 0.83 }, chip: { insr: { en: "quote sent", cs: "nabídka odeslána" } },
          t: { en: "Sends the quote from the sales mailbox, then sleeps until the customer replies.", cs: "Odešle nabídku z obchodní schránky a pak spí, dokud zákazník neodpoví." } },
        { at: 10.3, cr: 90, fly: "home", stream: null, agent: "sleep", on: { insr: "idle" } },
        { at: 11.8, c: hms(2, 14, 5, 0), tag: "ev", wave: ["insr", "violet"], fly: "insr", stream: ["insr", 1], on: { insr: "active" }, agent: "work", chip: { insr: { en: "1 question", cs: "1 dotaz" } },
          t: { en: "Thursday: the school asks for 3,000 copies instead. The agent wakes on that email.", cs: "Ve čtvrtek škola chce místo toho 3 000 kusů. Agent se na ten e-mail probudí." } },
        { at: 13.0, c: hms(2, 14, 8, 0), tag: "tool", fly: "pol", stream: ["pol", 1], on: { pol: "active" },
          t: { en: "Reprices from the price list: {m:25365} with the 5%. Tomáš taps OK and it goes out.", cs: "Přepočítá podle ceníku: {m:25365} s 5% slevou. Tomáš klepne na OK a nabídka odejde." } },
        { at: 14.4, c: hms(3, 10, 30, 0), tag: "ver", wave: ["insr", "gold"], fly: "insr", stream: ["insr", 1], on: { insr: "done", pol: "done" }, fx: { pp: 1, paid: 1 }, chip: { insr: { en: "accepted", cs: "přijato" } },
          t: { en: "Friday: the school accepts the quote for 3,000 copies.", cs: "V pátek škola nabídku na 3 000 kusů přijme." } },
        { at: 15.7, c: hms(3, 10, 32, 0), tag: "done", fly: "pack", stream: ["pack", -1], on: { pack: "done" },
          t: { en: "Order drafted in your system for Tomáš to confirm. His time in total: about 10 minutes.", cs: "Objednávka připravená ve vašem systému k potvrzení. Tomáše to celkem stálo asi 10 minut." } },
        { at: 17.0, c: hms(3, 10, 33, 0), fly: "home", stream: null, agent: "idle", end: 1 }
      ];
    },
    off: function () {
      return [
        { at: 0, c: hms(0, 9, 10, 0), agent: "off" },
        { at: 0.9, c: hms(0, 9, 12, 0), tag: "ev", wave: ["msg", "violet"], on: { msg: "alarm" }, fx: { pp: 0.04 },
          t: { en: "The inquiry lands in the shared sales mailbox. Everyone is busy with print jobs.", cs: "Poptávka přijde do společné obchodní schránky. Všichni mají plno s tiskem." } },
        { at: 3.0, c: hms(1, 14, 0, 0), tag: "stall", on: { pol: "wait" }, fx: { pp: 0.21 },
          t: { en: "Next day: Tomáš prices it by hand from the price list.", cs: "Druhý den: Tomáš to počítá ručně podle ceníku." } },
        { at: 5.2, c: hms(1, 16, 30, 0), tag: "miss", on: { insr: "alarm" }, fx: { pp: 0.83 },
          t: { en: "The quote goes out at {m:19600}. The agreed 5% from March is missed.", cs: "Nabídka odejde na {m:19600}. Dohodnutá 5% sleva z března se přehlédne." } },
        { at: 7.4, c: hms(2, 9, 0, 0), tag: "cmp", wave: ["insr", "rose"],
          t: { en: "Thursday: the customer points out the discount and asks for 3,000 copies.", cs: "Ve čtvrtek zákazník upozorní na slevu a chce 3 000 kusů." } },
        { at: 9.6, c: hms(3, 15, 0, 0), tag: "fix", wave: ["insr", "gold"], on: { insr: "done" }, fx: { pp: 1, paid: 1 },
          t: { en: "Friday afternoon: a corrected quote for {m:25365} goes out.", cs: "V pátek odpoledne odejde opravená nabídka na {m:25365}." } },
        { at: 11.2, c: hms(3, 15, 5, 0), tag: "sum", end: 1,
          t: { en: "About 1.5 hours of Tomáš’s time, three days, and one corrected quote.", cs: "Zhruba 1,5 hodiny Tomášova času, tři dny a jedna opravená nabídka." } }
      ];
    }
  };

  var RUNS = [SHOP, INV, TND, QTE];

  /* =====================================================================================================================
     SCENE STATE, shared by both renderers. v5: every run has its own composition (pipeline, three-way match, checklist
     wall, journey path); stations are solid glass shapes whose shape says what they are and whose colour says what is
     happening; data moves as light along solid tubes.
     ===================================================================================================================== */
  var MAXS = 8, HIST = 48;
  var BASE = [0.80, 1.10, 0.92, 0.92, 0.98, 0.70, 1.0, 0.78, 0.80, 0.88]; // floor contact per shape (as solid.js)
  var E = {
    t: 0, st: [], home: [0, 0.3, 0],
    ag: { p: [0, 0.3, 0], from: null, to: null, t0: 0, dur: 1, arc: 0, fly: false, e: 0.15, vis: 1, visT: 1, mode: "sleep", ring: 0, wait: 0, pf: null, pf0: null, pf1: null, at: "home" },
    hist: new Float32Array(HIST * 3), hAcc: 0,
    waves: [], wi: 0,
    sh: [{ a: 0, aT: 0, m: 0, ver: false, out: false }, { a: 0, aT: 0, m: 0, ver: false, out: false }],
    night: 0, tint: 0, motion: 1, calm: false,
    fx: {}, mem: {}, ez: {}, ca: 1, props: [], lbl: {}, path: null
  };
  for (var wi = 0; wi < 4; wi++) E.waves.push({ x: 0, z: 0, t0: -99, s: 0, c: C.rose, sp: 1 });
  for (var si = 0; si < MAXS; si++) E.st.push({ id: "", k: "tool", x: 0, z: 0, state: "gone", c: K.dim.slice(), hot: 0, a: 0, sl: 0, slT: 0, dir: 1, chip: null, scr: null });

  function look(s, t) { // colour, inner light and opacity by state; at rest the colour says what a station is
    var d = s.def || {}, rc = K[d.ro] || K.tool, st = s.state;
    if (st === "gone") return { c: rc, hot: 0, a: 0 };
    if (st === "off") return { c: K.dim, hot: 0, a: 0.4 };
    if (st === "alarm") return { c: K.alarm, hot: 0.75 + 0.25 * Math.sin(t * 6.5), a: 1 };
    if (st === "active") return { c: rc, hot: 1, a: 1 };
    if (st === "sus") return { c: K.sus, hot: 0.6, a: 1 };
    if (st === "done") return { c: d.ro === "out" ? K.out : d.ro === "human" ? K.human : K.ok, hot: 0.4, a: 1 };
    if (st === "wait") return { c: K.human, hot: 0.55 + 0.45 * Math.sin(t * 3.2), a: 1 };
    if (st === "ok") return { c: K.human, hot: 1, a: 1 };
    return { c: rc, hot: 0.12, a: 0.92 };
  }
  function live(s) { return !!s && s.state !== "idle" && s.state !== "off" && s.state !== "gone"; }
  function stById(id) { for (var i = 0; i < MAXS; i++) if (E.st[i].id === id) return E.st[i]; return null; }
  function propById(id) { for (var i = 0; i < E.props.length; i++) if (E.props[i].id === id) return E.props[i]; return null; }
  function isP() { return !!hero && hero.classList.contains("is-p"); }
  function hOf(d) { return (d.h || 0.15) * (d.sz || 1) * (isP() ? 0.86 : 1.1); }
  function topOf(d) { return hOf(d) * (d.sh === 4 ? 2.25 : d.sh === 1 ? 2.2 : 1.9); }
  function sq(x) { return x * x; }
  function mixc(a, b, t) { return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]; }

  /* the journey path (Catmull-Rom through the composition's points), sampled by arc length */
  function buildPath(pts) {
    var S = [], L = [0], n = pts.length;
    for (var i = 0; i < n - 1; i++) {
      var p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
      for (var k = 0; k < 16; k++) {
        var u = k / 16, u2 = u * u, u3 = u2 * u, o = [];
        for (var c = 0; c < 2; c++) o.push(0.5 * (2 * p1[c] + (p2[c] - p0[c]) * u + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * u2 + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * u3));
        S.push(o);
      }
    }
    S.push(pts[n - 1].slice());
    for (var j = 1; j < S.length; j++) L.push(L[j - 1] + Math.sqrt(sq(S[j][0] - S[j - 1][0]) + sq(S[j][1] - S[j - 1][1])));
    return { s: S, l: L, len: L[L.length - 1] };
  }
  function pathAt(f) {
    var P = E.path; if (!P) return [0, 0];
    var d = clamp(f, 0, 1) * P.len, i = 1; while (i < P.l.length - 1 && P.l[i] < d) i++;
    var a = P.s[i - 1], b = P.s[i], u = (d - P.l[i - 1]) / Math.max(1e-6, P.l[i] - P.l[i - 1]);
    return [mix(a[0], b[0], u), mix(a[1], b[1], u)];
  }
  function pathDir(f) { var a = pathAt(f - 0.012), b = pathAt(f + 0.012), l = Math.sqrt(sq(b[0] - a[0]) + sq(b[1] - a[1])) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }

  function hoverPos(s) { // where the agent hovers while it uses a station: beside or above it, never over its label
    var cp = RUN.comp, P = isP();
    if (cp.hover) { var r = cp.hover(s, P); if (r) return r; }
    if (P) return [s.x * 0.3, Math.max(0.2, topOf(s.def) * 0.7), s.z + 0.02];
    return [s.x, topOf(s.def) + 0.12, s.z + 0.04];
  }
  function homePos() { return RUN.comp.home ? RUN.comp.home(isP()) : [0, 0.3, 0]; }
  function flyTo(p) {
    var a = E.ag; a.from = a.p.slice(); a.to = p.slice(); a.t0 = E.t;
    a.pf0 = p.pf != null && a.pf != null && E.path ? a.pf : null; a.pf1 = p.pf != null ? p.pf : null;
    var dist = a.pf0 != null ? Math.abs(a.pf1 - a.pf0) * E.path.len : Math.sqrt(sq(p[0] - a.p[0]) + sq(p[2] - a.p[2]));
    a.dur = (0.6 + dist * 0.3) * (E.calm ? 1.35 : 1); a.arc = a.pf0 != null ? 0.03 : 0.05 + dist * 0.06; a.fly = true;
  }
  function snapAgent() { // after a layout change the stations moved: put the agent where it belongs now
    var a = E.ag, s = a.at && a.at !== "home" ? stById(a.at) : null, p = s ? hoverPos(s) : E.home;
    a.p = p.slice(); a.pf = p.pf != null ? p.pf : null; a.fly = false; resetHist();
  }
  function addWave(s, col) {
    var w = E.waves[E.wi = (E.wi + 1) % 4];
    w.x = s.x; w.z = s.z; w.t0 = E.t; w.c = C[col] || C.rose; w.s = E.calm ? 0.45 : 1; w.sp = E.calm ? 0.65 : 1.15;
  }
  function resetHist() { for (var i = 0; i < HIST; i++) { E.hist[i * 3] = E.ag.p[0]; E.hist[i * 3 + 1] = E.ag.p[1]; E.hist[i * 3 + 2] = E.ag.p[2]; } }

  function updateScene(dt) {
    var t = E.t, a = E.ag, k = 1 - Math.exp(-dt * 5);
    if (a.fly) {
      var u = (t - a.t0) / a.dur, e = ease(u);
      if (a.pf0 != null) { var f = mix(a.pf0, a.pf1, e), pp = pathAt(f); a.p[0] = pp[0]; a.p[2] = pp[1]; a.pf = f; }
      else { a.p[0] = mix(a.from[0], a.to[0], e); a.p[2] = mix(a.from[2], a.to[2], e); }
      a.p[1] = mix(a.from[1], a.to[1], e) + a.arc * Math.sin(Math.PI * e);
      if (u >= 1) { a.fly = false; a.p = a.to.slice(); a.pf = a.pf1; }
    }
    var bob = a.fly ? 0 : Math.sin(t * 1.7) * 0.012 * E.motion;
    var eT = a.mode === "work" ? 1 : a.mode === "wait" ? 0.42 + 0.16 * Math.sin(t * 1.6) : a.mode === "idle" ? 0.5 : 0.16;
    a.e += (eT - a.e) * (1 - Math.exp(-dt * 3));
    a.visT = a.mode === "off" ? 0 : 1; a.vis += (a.visT - a.vis) * (1 - Math.exp(-dt * 2.5));
    a.wait += (((DIR && DIR.gate) || a.mode === "wait" ? 1 : 0) - a.wait) * (1 - Math.exp(-dt * 3));
    a.ring += dt * (0.25 + 1.6 * a.e) * (0.4 + 0.6 * E.motion);
    E.hAcc += dt;
    while (E.hAcc >= 0.025) { E.hAcc -= 0.025; E.hist.copyWithin(3, 0, HIST * 3 - 3); E.hist[0] = a.p[0]; E.hist[1] = a.p[1] + bob; E.hist[2] = a.p[2]; }
    for (var i = 0; i < MAXS; i++) {
      var s = E.st[i], lk = look(s, t);
      for (var j = 0; j < 3; j++) s.c[j] += (lk.c[j] - s.c[j]) * k;
      s.hot += (lk.hot - s.hot) * k; s.a += (lk.a - s.a) * k;
      s.sl += (s.slT - s.sl) * (1 - Math.exp(-dt * 4));
    }
    for (var q = 0; q < 2; q++) { var h = E.sh[q]; h.a += (h.aT - h.a) * (1 - Math.exp(-dt * 3)); }
    E.ca += (1 - E.ca) * (1 - Math.exp(-dt * 2.6));
    E.agentY = a.p[1] + bob;
  }

  /* camera: lens-shifted so each composition fills the free part of the hero; eases to a new run's framing */
  var STAGE = { l: 0, r: 1, t: 0, b: 1 };
  var CAM = { oy: 0, fov: 0.6, dist: 5, pitch: 0.6, tgt: [0, 0, 0], shift: [0.3, 0], yaw: 0, V: null, P: null, VP: null, inv: null, eye: [0, 0, 0], w: 1, h: 1, F: 1, from: null, to: null, et0: 0 };
  var ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  function camera(W, Hh) {
    var t = E.t, m = E.calm ? 0 : 1;
    if (CAM.to) {
      var u = ease((t - CAM.et0) / 1.2), f = CAM.from, g = CAM.to;
      CAM.pitch = mix(f.pitch, g.pitch, u); CAM.dist = mix(f.dist, g.dist, u);
      CAM.shift = [mix(f.shift[0], g.shift[0], u), mix(f.shift[1], g.shift[1], u)];
      CAM.tgt = [mix(f.tgt[0], g.tgt[0], u), mix(f.tgt[1], g.tgt[1], u), mix(f.tgt[2], g.tgt[2], u)];
      if (u >= 1) CAM.to = null;
    }
    ptr.x += (ptr.tx - ptr.x) * 0.04; ptr.y += (ptr.ty - ptr.y) * 0.04;
    var yaw = CAM.yaw + m * (Math.sin(t * 0.045) * 0.045 + ptr.x * 0.035), pitch = CAM.pitch + m * (Math.sin(t * 0.037) * 0.014 - ptr.y * 0.018);
    var tg = CAM.tgt, dist = CAM.dist * (1 + m * Math.sin(t * 0.03) * 0.01);
    var eye = [tg[0] + dist * Math.sin(yaw) * Math.cos(pitch), tg[1] + dist * Math.sin(pitch), tg[2] + dist * Math.cos(yaw) * Math.cos(pitch)];
    CAM.eye = eye; CAM.V = lookAt(eye, tg, [0, 1, 0]); CAM.P = persp(CAM.fov, W / Hh, 0.05, 60);
    CAM.VP = mul4(CAM.P, CAM.V); CAM.inv = inv4(CAM.VP); CAM.w = W; CAM.h = Hh; CAM.F = Hh / 2 / Math.tan(CAM.fov / 2);
  }
  function project(x, y, z) {
    var c = xf4(CAM.VP, x, y, z); if (c[3] <= 0.01) return null;
    var nx = c[0] / c[3] + CAM.shift[0], ny = c[1] / c[3] + CAM.shift[1];
    return [(nx + 1) / 2 * CAM.w, (1 - ny) / 2 * CAM.h, c[3]];
  }
  function projectH(x, y, z) { var p = project(x, y, z); if (p) p[1] += CAM.oy; return p; }
  function fitPts() { // world points the framing keeps in view: every shape (floor and top), props, path, wall, rail
    var pts = [], i, s;
    for (i = 0; i < MAXS; i++) { s = E.st[i]; if (!s.def) continue; pts.push([s.x, 0, s.z], [s.x, s.def.sh == null ? 0.05 : topOf(s.def), s.z]); }
    for (i = 0; i < E.props.length; i++) { s = E.props[i]; pts.push([s.x, 0, s.z], [s.x, topOf(s), s.z]); }
    if (RUN.comp.extent) RUN.comp.extent(isP(), pts);
    return pts;
  }
  function frameFor(W, Hh, rect) { // distance + lens shift that fit the composition into rect (canvas px)
    var cc = RUN.comp.cam[isP() ? "P" : "L"], pitch = cc.pitch, tg = cc.tgt || [0, 0, 0], pts = fitPts(), Pm = persp(CAM.fov, W / Hh, 0.05, 60);
    function bb(dist) {
      var eye = [tg[0], tg[1] + dist * Math.sin(pitch), tg[2] + dist * Math.cos(pitch)], VP = mul4(Pm, lookAt(eye, tg, [0, 1, 0]));
      var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (var i = 0; i < pts.length; i++) {
        var c = xf4(VP, pts[i][0], pts[i][1], pts[i][2]); if (c[3] <= 0.05) return null;
        var nx = c[0] / c[3], ny = c[1] / c[3]; if (nx < x0) x0 = nx; if (nx > x1) x1 = nx; if (ny < y0) y0 = ny; if (ny > y1) y1 = ny;
      }
      return [x0, x1, y0, y1];
    }
    var mx = (isP() ? 50 : 60) / W * 2, mb = 42 / Hh * 2, mt = 14 / Hh * 2; // room for the labels (CSS px -> NDC)
    var rx0 = rect.l / W * 2 - 1 + mx, rx1 = rect.r / W * 2 - 1 - mx, ry0 = 1 - rect.b / Hh * 2 + mb, ry1 = 1 - rect.t / Hh * 2 - mt;
    var lo = 1, hi = 40, b;
    for (var it = 0; it < 28; it++) { var mid = (lo + hi) / 2; b = bb(mid); if (b && b[1] - b[0] <= rx1 - rx0 && b[3] - b[2] <= ry1 - ry0) hi = mid; else lo = mid; }
    var dist = hi * 1.04; b = bb(dist) || [-1, 1, -1, 1];
    return { pitch: pitch, dist: dist, tgt: tg.slice(), shift: [(rx0 + rx1) / 2 - (b[0] + b[1]) / 2, (ry0 + ry1) / 2 - (b[2] + b[3]) / 2] };
  }

  /* =====================================================================================================================
     COMPOSER: each frame, the run's composition becomes a list of solid shapes, tubes and floor lights (CSS px, y down)
     ===================================================================================================================== */
  var SC = { shapes: [], tubes: [], pools: [] };
  var S = { // what a composition's draw() gets
    t: 0, dt: 0, fx: null, mem: null, v: null, P: false, mode: "with", calm: false,
    st: function (id) { return stById(id); }, prop: function (id) { return propById(id); },
    ease: function (key, target, rate) { var z = E.ez[key]; if (z == null) z = target; z += (target - z) * (1 - Math.exp(-S.dt * (rate || 3))); E.ez[key] = z; return z; },
    at: function (o, y) { return [o.x, y || 0, o.z]; },
    lp: function (x, z) { var p = project(x, 0, z); return p ? { fx: p[0], fy: p[1] } : null; },
    shape: function (x, z, h, sh, col, hot, a, y, refl) { // a solid shape standing at (x, z) on the floor (or raised to y)
      if (a <= 0.004) return null;
      var pf = project(x, y || 0, z); if (!pf) return null;
      var s = h * CAM.F / pf[2], o = { x: pf[0], y: pf[1] - BASE[sh] * s, s: s, sh: sh, c: col, hot: hot, a: a * E.ca, refl: refl == null ? (y ? 0 : 1) : refl, ico: 1, tilt: 0, d: pf[2], fx: pf[0], fy: pf[1] };
      SC.shapes.push(o); return o;
    },
    tube: function (A, B, col, v, a, rw, ph, seam) { // a solid tube; v > 0: light pulses travel A -> B, v < 0: jammed; seam: 1 joins a path, 2 lit neon path
      if (a <= 0.004) return;
      var pa = project(A[0], A[1], A[2]), pb = project(B[0], B[1], B[2]); if (!pa || !pb) return;
      SC.tubes.push({ ax: pa[0], ay: pa[1], bx: pb[0], by: pb[1], r: Math.max(1.1, (rw || 0.016) * CAM.F / ((pa[2] + pb[2]) / 2)), c: col, v: (v || 0) * (E.calm ? 0.45 : 1), ph: ph || 0, a: a * E.ca, seam: seam === 1 || seam === 2 ? 1 : 0, neon: seam === 2 || seam === 3 ? 1 : 0 });
    },
    lane: function (A, B, key, on, col) { // a track that fills with light once the agent gets to its end
      var f = S.ease(key, on && S.mode !== "without" ? 1 : 0, 1.7);
      S.tube(A, B, col, 0, S.mode === "without" ? 0.08 : 0.2, 0.013);
      if (f > 0.01) S.tube(A, [mix(A[0], B[0], f), mix(A[1], B[1], f), mix(A[2], B[2], f)], col, f > 0.98 ? 80 : 0, 0.92, 0.015, 0, 3);
    },
    spark: function (A, B, u, col) { // one bright pulse travelling A -> B (u: 0..1), fading after it lands
      if (u < 0 || u > 1.3) return;
      var h = Math.min(1, u), tl = Math.max(0, h - 0.22), a = u > 1 ? 1 - (u - 1) / 0.3 : 1;
      S.tube([mix(A[0], B[0], tl), mix(A[1], B[1], tl), mix(A[2], B[2], tl)], [mix(A[0], B[0], h), mix(A[1], B[1], h), mix(A[2], B[2], h)], mixc(col, K.flare, 0.55), 0, a, 0.024, 0, 3);
    },
    label: function (key, o, sub, a) { var L = E.lbl[key]; if (!L || !o) return; L.x = o.fx; L.y = o.fy; L.a = (a == null ? 1 : a) * E.ca; L.sub = sub || ""; },
    hyp: function (spots, key, sub, y) { // suspect cards: amber while suspected, green once verified, faded when ruled out (y: float them)
      var any = 0, mx = 0, mz = 0, top = null;
      for (var k = 0; k < spots.length; k++) {
        var h = E.sh[k], a = h.ver ? 1 : h.out ? 0.32 : h.a; mx += spots[k][0] / spots.length; mz += spots[k][1] / spots.length; if (a < 0.02) continue; any = Math.max(any, a);
        var o = S.shape(spots[k][0], spots[k][1], 0.085, 8, h.ver ? K.ok : h.out ? K.dim : K.sus, h.ver ? 0.6 : h.out ? 0 : 0.45 + 0.3 * Math.sin(S.t * 4 + k * 2), a, y);
        if (o && (!top || o.y - o.s < top.fy)) top = { fx: o.x, fy: o.y - o.s * 0.9 - 34 };
      }
      if (any > 0.02) S.label(key, y ? top : S.lp(mx, mz), sub(), any);
    }
  };
  function clockRing(pa, a) { // sleeping or waiting in a long run: a slow clock sweep around the agent (waiting costs nothing)
    var r = 0.062 * CAM.F / pa[2] * 2.5, n = 30, sw = (E.t * (E.calm ? 0.2 : 0.42)) % 1;
    for (var i = 0; i < n; i++) {
      var a0 = i / n * 6.2832, a1 = (i + 0.72) / n * 6.2832, d = (i / n - sw + 1) % 1;
      SC.tubes.push({ ax: pa[0] + Math.cos(a0) * r, ay: pa[1] + Math.sin(a0) * r, bx: pa[0] + Math.cos(a1) * r, by: pa[1] + Math.sin(a1) * r, r: 1.2, c: K.human, v: 0, ph: 0, a: (0.12 + 0.62 * Math.exp(-d * 6)) * a.vis * E.ca * (1 - a.e * 0.6) });
    }
  }
  function assemble(dt) {
    SC.shapes.length = 0; SC.tubes.length = 0; SC.pools.length = 0;
    var cp = RUN.comp, a = E.ag, i;
    S.t = E.t; S.dt = dt; S.fx = E.fx; S.mem = E.mem; S.v = vals(RUN); S.P = isP(); S.mode = MODE; S.calm = E.calm;
    for (var k in E.lbl) E.lbl[k].a = 0;
    for (i = 0; i < MAXS; i++) {
      var s = E.st[i], d = s.def; s.scr = null; if (!d || s.state === "gone") continue;
      if (d.sh == null) { var pf = project(s.x, 0, s.z); if (pf) s.scr = { x: pf[0], y: pf[1] }; continue; } // anchor only (chip)
      if (cp.multi && cp.multi[d.id]) s.scr = cp.multi[d.id](S, s);
      else { var o = S.shape(s.x, s.z, hOf(d), d.sh, s.c, s.hot, s.a); if (o) s.scr = { x: o.fx, y: o.fy }; }
      SC.pools.push([s.x, s.z, 0.06 + 0.03 * (d.sz || 1), s.state === "off" ? 0 : s.state === "idle" ? 0.07 : 0.16 + 0.22 * s.hot, s.c]);
    }
    if (cp.draw) cp.draw(S);
    if (a.vis > 0.02) {
      var ay = E.agentY, AP = [a.p[0], ay, a.p[2]];
      for (i = 0; i < MAXS; i++) { // data moving between the agent and the station it is using
        var st = E.st[i]; if (st.sl < 0.02 || !st.def) continue;
        var T0 = [st.x, st.def.sh == null ? 0.2 : topOf(st.def) * 0.62, st.z];
        if (st.dir > 0) S.tube(T0, AP, mixc(st.c, K.flare, 0.25), 120, st.sl * a.vis, 0.013); else S.tube(AP, T0, K.agent, 120, st.sl * a.vis, 0.013);
      }
      for (i = 0; i + 2 < HIST; i += 2) { // a short solid light trail behind it
        var o3 = i * 3;
        if (sq(E.hist[o3] - E.hist[o3 + 6]) + sq(E.hist[o3 + 1] - E.hist[o3 + 7]) + sq(E.hist[o3 + 2] - E.hist[o3 + 8]) < 1e-7) continue;
        S.tube([E.hist[o3], E.hist[o3 + 1], E.hist[o3 + 2]], [E.hist[o3 + 6], E.hist[o3 + 7], E.hist[o3 + 8]], K.flare, 0, (1 - i / HIST) * 0.75 * a.vis, 0.011 * (1 - i / HIST) + 0.002, 0, 1);
      }
      var pa = project(a.p[0], ay, a.p[2]);
      if (pa) {
        SC.shapes.push({ x: pa[0], y: pa[1], s: 0.062 * CAM.F / pa[2], sh: 6, c: mixc(K.agent, K.human, a.wait), hot: a.e, a: a.vis * E.ca, refl: 0, ico: 0, tilt: a.ring, d: -1 });
        if (cp.clock && MODE === "with" && (a.mode === "sleep" || a.mode === "wait") && DIR && !DIR.done) clockRing(pa, a);
      }
      SC.pools.push([a.p[0], a.p[2], 0.06, 0.2 * a.e * a.vis, K.agent]);
    }
    SC.shapes.sort(function (p, q) { return q.d - p.d; }); // far first; the agent (d = -1) last
  }

  /* =====================================================================================================================
     WEBGL2 RENDERER: (1) sky + floor per pixel (line grid, light pools, shockwaves), (2) faint dust, (3) the solid layer
     from solid.js (glass stations, tubes with travelling light, the agent), bloomed and composited over the floor
     ===================================================================================================================== */
  var VS_BG = "#version 300 es\nvoid main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.0-1.0,0.0,1.0);}";
  var FS_BG = [
    "#version 300 es", "precision highp float;",
    "uniform vec2 uRes; uniform vec2 uShift; uniform mat4 uInv; uniform vec3 uCam; uniform float uTime;",
    "uniform vec4 uPool[16]; uniform vec4 uPoolC[16]; uniform vec4 uWave[4]; uniform vec4 uWaveC[4];",
    "uniform float uNight; uniform vec4 uTint;",
    "out vec4 o;",
    "float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}",
    "float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}",
    "float grid(vec2 g){vec2 l=abs(fract(g+0.5)-0.5)/max(fwidth(g),vec2(1e-4));return 1.0-min(min(l.x,l.y),1.0);}",
    "void main(){",
    " vec2 uv=gl_FragCoord.xy/uRes; vec2 ndc=uv*2.0-1.0-uShift;",
    " vec4 a=uInv*vec4(ndc,-1.0,1.0); a/=a.w; vec4 b=uInv*vec4(ndc,1.0,1.0); b/=b.w; vec3 rd=normalize(b.xyz-a.xyz);",
    " float n=vn(uv*vec2(2.6,1.7)+vec2(uTime*0.006,0.0))*0.65+vn(uv*6.0-uTime*0.01)*0.35;",
    " vec3 col=vec3(0.026,0.018,0.052);",
    " col+=vec3(0.30,0.10,0.62)*0.16*smoothstep(1.0,0.0,length((uv-vec2(0.08,0.12))*vec2(1.3,1.0)))*(0.55+0.7*n);",
    " col+=vec3(0.62,0.16,0.38)*0.11*smoothstep(0.9,0.0,length((uv-vec2(0.7,0.72))*vec2(1.1,1.0)))*(0.45+0.8*n);",
    " float hy=(rd.y+0.03)*9.0; col+=vec3(0.36,0.22,0.70)*0.10*exp(-hy*hy);",
    " if(rd.y<-0.002){",
    "  float t=-uCam.y/rd.y; vec3 p=uCam+rd*t; float fog=exp(-t*0.1)*smoothstep(0.0,0.06,-rd.y);",
    "  float fine=grid(p.xz*2.5), major=grid(p.xz*0.5);",
    "  vec3 fc=vec3(0.50,0.42,0.88)*(fine*0.07+major*0.10);",
    "  for(int i=0;i<16;i++){vec4 P=uPool[i]; if(P.w<=0.0) continue; vec2 dv=p.xz-P.xy; float pl=exp(-dot(dv,dv)/P.z); fc+=uPoolC[i].rgb*P.w*(0.2+fine*0.9)*pl;}",
    "  for(int j=0;j<4;j++){vec4 W=uWave[j]; float age=uTime-W.z; if(W.w<=0.0||age<0.0||age>4.5) continue;",
    "   float R=age*uWaveC[j].a; float dist=length(p.xz-W.xy); float q1=(dist-R)/0.05; float q2=(dist-R)/0.4; float ring=exp(-q1*q1); float fade=W.w*(1.0-age/4.5)*(1.0-age/4.5);",
    "   fc+=uWaveC[j].rgb*fade*(ring*0.5+ring*fine*1.4+exp(-q2*q2)*0.05);}",
    "  col=col*0.72+fc*fog;",
    " }",
    " col=mix(col,col*vec3(0.55,0.62,1.0)*0.7,uNight);",
    " col+=uTint.rgb*uTint.a*0.07*(0.4+0.6*(1.0-uv.y));",
    " float v=smoothstep(1.35,0.3,length((uv-vec2(0.55,0.5))*vec2(1.15,1.0))); col*=mix(0.5,1.0,v);",
    " col+=(h21(gl_FragCoord.xy+fract(uTime)*91.0)-0.5)/255.0;",
    " o=vec4(col,1.0);",
    "}"].join("\n");

  var VS_PT = [ // faint atmosphere only: slow dust and a few soft bokeh discs
    "#version 300 es", "precision highp float;",
    "layout(location=0) in vec4 aA; layout(location=1) in vec4 aB;",
    "uniform mat4 uVP; uniform vec2 uShift; uniform float uTime; uniform float uPx; uniform float uMotion; uniform float uNight; uniform vec4 uTint;",
    "out vec3 vCol;",
    "void main(){",
    " float t=uTime; vec3 p; vec3 c; float a; float sz;",
    " if(aA.x<0.5){",
    "  vec3 b=aB.xyz; float m=uMotion;",
    "  p=b+vec3(sin(t*0.05*m+aA.y*6.28+b.y*1.7),0.6*sin(t*0.04*m+aA.z*6.28+b.x*1.3),cos(t*0.045*m+aA.w*6.28+b.z*1.1))*0.07;",
    "  float tw=0.6+0.4*sin(t*(0.4+aA.y*0.8)*(0.3+0.7*m)+aA.z*40.0);",
    "  c=mix(mix(vec3(0.45,0.25,0.95),vec3(0.95,0.36,0.52),aA.z),vec3(1.0,0.66,0.4),smoothstep(0.8,1.0,aA.w));",
    "  a=0.2*tw*(0.35+0.65*aA.y); sz=0.8+aB.w*1.6; c=mix(c,uTint.rgb,uTint.a*0.5);",
    " } else {",
    "  p=aB.xyz+vec3(sin(t*0.03*uMotion+aA.y*6.28),sin(t*0.025*uMotion+aA.z*6.28)*0.5,0.0)*0.12;",
    "  c=mix(mix(vec3(0.45,0.25,0.95),vec3(0.95,0.36,0.52),aA.z),vec3(1.0,0.66,0.4),step(0.8,aB.w)); a=0.07+0.06*aA.y; sz=10.0+aB.w*12.0;",
    " }",
    " c=mix(c,c*vec3(0.6,0.7,1.0),uNight*0.45);",
    " vec4 clip=uVP*vec4(p,1.0); clip.xy+=uShift*clip.w; gl_Position=clip;",
    " float ps=sz*uPx/max(clip.w,0.1); gl_PointSize=clamp(ps,1.0,aA.x>0.5?90.0:20.0);",
    " vCol=c*a*clamp(ps*ps,0.15,1.0);",
    "}"].join("\n");
  var FS_PT = "#version 300 es\nprecision mediump float;\nin vec3 vCol; out vec4 o;\nvoid main(){vec2 q=gl_PointCoord*2.0-1.0; float r2=dot(q,q); if(r2>1.0) discard; float f=exp(-r2*3.2)-0.04; o=vec4(vCol*max(f,0.0),1.0);}";

  function GLR(cv, small) {
    var gl = cv.getContext("webgl2", { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: "default" });
    if (!gl) throw new Error("no webgl2");
    if (!win.SolidR) throw new Error("no solid layer");
    function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
    function prog(vs, fs) {
      var p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (var i = 0; i < n; i++) { var info = gl.getActiveUniform(p, i); u[info.name.replace(/\[0\]$/, "")] = gl.getUniformLocation(p, info.name); }
      return { p: p, u: u };
    }
    var BG = prog(VS_BG, FS_BG), PT = prog(VS_PT, FS_PT), SR = win.SolidR(gl);
    var N = small ? { dust: 1400, bokeh: 22 } : { dust: 3800, bokeh: 56 };
    var arr = [], blocks = [], start = 0, R = Math.random;
    function block(n, fn) { for (var i = 0; i < n; i++) fn(i); blocks.push([start, n]); start += n; }
    block(N.dust, function (i) { var far = i % 3 === 0, x = (R() * 2 - 1) * (far ? 5 : 2.6), z = far ? -7.5 + R() * 10 : -2.8 + R() * 4.6, y = 0.04 + Math.pow(R(), far ? 1.5 : 2) * (far ? 2.8 : 1.5); arr.push(0, R(), R(), R(), x, y, z, R()); });
    block(N.bokeh, function () { arr.push(1, R(), R(), R(), (R() * 2 - 1) * 2.4, 0.25 + R() * 1.5, 1.2 + R() * 1.6, R()); });
    var vaoP = gl.createVertexArray(); gl.bindVertexArray(vaoP);
    var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
    gl.bindVertexArray(null); arr = null;
    var vaoE = gl.createVertexArray();
    var uP = new Float32Array(64), uPC = new Float32Array(64), uW = new Float32Array(16), uWC = new Float32Array(16);
    var poolS = [], poolT = [];

    this.kind = "gl";
    this.draw = function (q, sc) {
      var W = cv.width, Hh = cv.height, t = E.t, kx = W / CAM.w, ky = Hh / CAM.h, i;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, Hh);
      uP.fill(0);
      for (i = 0; i < 16 && i < sc.pools.length; i++) { var pl = sc.pools[i], o = i * 4; uP[o] = pl[0]; uP[o + 1] = pl[1]; uP[o + 2] = pl[2]; uP[o + 3] = pl[3]; uPC[o] = pl[4][0]; uPC[o + 1] = pl[4][1]; uPC[o + 2] = pl[4][2]; uPC[o + 3] = 1; }
      for (var j = 0; j < 4; j++) { var w = E.waves[j], p = j * 4; uW[p] = w.x; uW[p + 1] = w.z; uW[p + 2] = w.t0; uW[p + 3] = w.s; uWC[p] = w.c[0]; uWC[p + 1] = w.c[1]; uWC[p + 2] = w.c[2]; uWC[p + 3] = w.sp; }
      gl.disable(gl.BLEND);
      gl.useProgram(BG.p); gl.bindVertexArray(vaoE);
      gl.uniform2f(BG.u.uRes, W, Hh); gl.uniform2f(BG.u.uShift, CAM.shift[0], CAM.shift[1]);
      gl.uniformMatrix4fv(BG.u.uInv, false, CAM.inv); gl.uniform3fv(BG.u.uCam, CAM.eye); gl.uniform1f(BG.u.uTime, t);
      gl.uniform4fv(BG.u.uPool, uP); gl.uniform4fv(BG.u.uPoolC, uPC);
      gl.uniform4fv(BG.u.uWave, uW); gl.uniform4fv(BG.u.uWaveC, uWC); gl.uniform1f(BG.u.uNight, E.night); gl.uniform4f(BG.u.uTint, C.rose[0], C.rose[1], C.rose[2], E.tint);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(PT.p); gl.bindVertexArray(vaoP);
      gl.uniformMatrix4fv(PT.u.uVP, false, CAM.VP); gl.uniform2f(PT.u.uShift, CAM.shift[0], CAM.shift[1]);
      gl.uniform1f(PT.u.uTime, t); gl.uniform1f(PT.u.uPx, Hh * 0.0118); gl.uniform1f(PT.u.uMotion, E.motion);
      gl.uniform1f(PT.u.uNight, E.night); gl.uniform4f(PT.u.uTint, C.rose[0], C.rose[1], C.rose[2], E.tint);
      for (var b = 0; b < blocks.length; b++) { var n = Math.floor(blocks[b][1] * q); if (n > 0) gl.drawArrays(gl.POINTS, blocks[b][0], n); }
      var vs = [], vt = []; // the solid layer works in device pixels with y up
      for (i = 0; i < sc.shapes.length; i++) {
        var s = sc.shapes[i], d = poolS[i] || (poolS[i] = {});
        d.x = s.x * kx; d.y = Hh - s.y * ky; d.s = s.s * ky; d.sh = s.sh; d.c = s.c; d.hot = s.hot; d.a = s.a; d.refl = s.refl; d.ico = s.ico; d.tilt = s.tilt || 0; vs.push(d);
      }
      for (i = 0; i < sc.tubes.length; i++) {
        var u = sc.tubes[i], f = poolT[i] || (poolT[i] = {});
        f.ax = u.ax * kx; f.ay = Hh - u.ay * ky; f.bx = u.bx * kx; f.by = Hh - u.by * ky; f.r = u.r * ky; f.c = u.c; f.v = u.v * ky; f.ph = u.ph; f.a = u.a; f.seam = u.seam; f.neon = u.neon; vt.push(f);
      }
      SR.resize(W, Hh);
      SR.frame(t, vs, vt, { bloom: q < 0.45 ? 0 : 1.15, px: ky });
      gl.bindVertexArray(null);
    };
    this.lost = function () { return gl.isContextLost(); };
  }

  /* =====================================================================================================================
     CANVAS 2D FALLBACK: the same compositions with canvas gradients (no bloom, simpler glass)
     ===================================================================================================================== */
  function C2R(cv) {
    var c = cv.getContext("2d"); if (!c) throw new Error("no 2d");
    var dust = [], R = Math.random;
    for (var i = 0; i < 380; i++) dust.push([(R() * 2 - 1) * 4.5, 0.05 + Math.pow(R(), 1.7) * 2.5, -7 + R() * 9.5, R(), R()]);
    function rgba(col, a) { return "rgba(" + Math.round(clamp(col[0], 0, 1) * 255) + "," + Math.round(clamp(col[1], 0, 1) * 255) + "," + Math.round(clamp(col[2], 0, 1) * 255) + "," + clamp(a, 0, 1).toFixed(3) + ")"; }
    function glow(x, y, r, col, a) { if (r <= 0 || a <= 0.003) return; var g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, rgba(col, a)); g.addColorStop(1, rgba(col, 0)); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 6.2832); c.fill(); }
    function rr(x, y, w, h, r) { c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
    function outline(sh, x, y, s) { // the silhouettes of solid.js (screen space, y down)
      c.beginPath();
      if (sh === 0) rr(x - 0.9 * s, y - 0.8 * s, 1.8 * s, 1.6 * s, 0.3 * s);
      else if (sh === 1) { for (var k = 0; k < 6; k++) { var an = Math.PI / 2 + k * Math.PI / 3, px = x + Math.cos(an) * 1.08 * s, py = y + Math.sin(an) * 1.08 * s; if (k) c.lineTo(px, py); else c.moveTo(px, py); } c.closePath(); }
      else if (sh === 2) rr(x - 0.7 * s, y - 0.92 * s, 1.4 * s, 1.84 * s, 0.13 * s);
      else if (sh === 8) rr(x - 0.62 * s, y - 0.8 * s, 1.24 * s, 1.6 * s, 0.1 * s);
      else if (sh === 3) c.arc(x, y, 0.92 * s, 0, 6.2832);
      else if (sh === 4) { var aw = 0.68 * s, top = y - 0.55 * s; c.moveTo(x - aw, y + 0.98 * s); c.lineTo(x - aw, top); c.arc(x, top, aw, Math.PI, 0); c.lineTo(x + aw, y + 0.98 * s); c.closePath(); }
      else if (sh === 5) { rr(x - s, y - 0.7 * s, 2 * s, 1.4 * s, 0.14 * s); rr(x - 0.91 * s, y - 0.84 * s, 0.72 * s, 0.2 * s, 0.06 * s); }
      else if (sh === 7) rr(x - 1.05 * s, y - 0.78 * s, 2.1 * s, 1.56 * s, 0.1 * s);
      else { c.moveTo(x, y - 0.88 * s); c.lineTo(x + 0.88 * s, y); c.lineTo(x, y + 0.88 * s); c.lineTo(x - 0.88 * s, y); c.closePath(); }
    }
    function icon(sh, x, y, s, col, a) { // engraved role marks, simplified
      if (a <= 0.02) return;
      c.strokeStyle = rgba(mixc(col, [1, 1, 1], 0.25), 0.9 * a); c.lineWidth = Math.max(1, 0.08 * s); c.beginPath();
      if (sh === 1) { for (var k = 0; k < 6; k++) { var an = Math.PI / 2 + k * Math.PI / 3, px = x + Math.cos(an) * 0.42 * s, py = y + Math.sin(an) * 0.42 * s; if (k) c.lineTo(px, py); else c.moveTo(px, py); } c.closePath(); }
      else if (sh === 2 || sh === 8) { for (var l = 0; l < 4; l++) { var yy = y - (0.42 - 0.24 * l) * s; c.moveTo(x - 0.4 * s, yy); c.lineTo(x + (l === 3 ? 0.05 : 0.4) * s, yy); } }
      else if (sh === 3) { c.arc(x, y - 0.2 * s, 0.24 * s, 0, 6.2832); c.moveTo(x + 0.4 * s, y + 0.4 * s); c.arc(x, y + 0.4 * s, 0.4 * s, 0, Math.PI, true); }
      else if (sh === 4) { c.arc(x, y - 0.16 * s, 0.2 * s, 0, 6.2832); c.rect(x - 0.26 * s, y + 0.02 * s, 0.52 * s, 0.4 * s); }
      else if (sh === 5) { c.moveTo(x - 0.5 * s, y + 0.05 * s); c.lineTo(x + 0.5 * s, y + 0.05 * s); }
      else if (sh === 7) rr(x - 0.72 * s, y - 0.46 * s, 1.44 * s, 0.92 * s, 0.06 * s);
      else if (sh === 9) c.arc(x, y, 0.22 * s, 0, 6.2832);
      else if (sh === 0) { c.ellipse(x, y - 0.5 * s, 0.9 * s, 0.24 * s, 0, 0, 6.2832); }
      c.stroke();
    }
    function shape(s) {
      var x = s.x, y = s.y, z = s.s, col = s.c, a = s.a; if (a <= 0.01 || z < 0.6) return;
      c.globalCompositeOperation = "lighter"; glow(x, y, z * 2.4, col, (0.08 + 0.22 * s.hot) * a);
      c.globalCompositeOperation = "source-over";
      if (s.refl) { // faint mirror image on the glass floor
        var bz = y + BASE[s.sh] * z; c.save(); c.translate(0, 2 * bz); c.scale(1, -1); outline(s.sh, x, y, z);
        var gr = c.createLinearGradient(0, bz, 0, bz - 1.4 * z); gr.addColorStop(0, rgba(col, 0.22 * a)); gr.addColorStop(1, rgba(col, 0)); c.fillStyle = gr; c.fill(); c.restore();
      }
      outline(s.sh, x, y, z);
      var g = c.createLinearGradient(0, y - z, 0, y + z); g.addColorStop(0, rgba(mixc([0.06, 0.05, 0.11], col, 0.42), 0.95 * a)); g.addColorStop(1, rgba([0.04, 0.03, 0.08], 0.95 * a));
      c.fillStyle = g; c.fill();
      c.shadowColor = rgba(col, 0.9 * a); c.shadowBlur = z * (0.25 + 0.5 * s.hot);
      c.lineWidth = Math.max(1, z * 0.07); c.strokeStyle = rgba(mixc(col, [1, 1, 1], 0.15 * s.hot), (0.55 + 0.45 * s.hot) * a); c.stroke(); c.shadowBlur = 0;
      icon(s.sh, x, y, z, col, a * s.ico);
    }
    function agent(s) {
      var x = s.x, y = s.y, r = s.s, col = s.c, a = s.a, e = s.hot;
      c.globalCompositeOperation = "lighter"; glow(x, y, r * 3.4, col, (0.12 + 0.4 * e) * a);
      c.globalCompositeOperation = "source-over";
      var g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.08, x, y, r);
      g.addColorStop(0, rgba([1, 0.98, 0.93], a)); g.addColorStop(0.55, rgba(mixc(col, [1, 1, 1], 0.2), (0.55 + 0.45 * e) * a)); g.addColorStop(1, rgba(mixc(col, [0, 0, 0], 0.45), a));
      c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 6.2832); c.fill();
      c.save(); c.translate(x, y); c.rotate(-s.tilt); c.scale(1, 0.32); c.beginPath(); c.arc(0, 0, r * 1.75, 0, 6.2832); c.restore();
      c.strokeStyle = rgba(mixc(col, [1, 1, 1], 0.2), (0.3 + 0.6 * e) * a); c.lineWidth = Math.max(1, r * 0.1); c.stroke();
    }
    function tube(u, t) {
      var dx = u.bx - u.ax, dy = u.by - u.ay, len = Math.sqrt(dx * dx + dy * dy); if (len < 0.5 || u.a <= 0.01) return;
      c.lineCap = u.seam ? "butt" : "round"; c.beginPath(); c.moveTo(u.ax, u.ay); c.lineTo(u.bx, u.by);
      c.strokeStyle = rgba(mixc([0.05, 0.04, 0.09], u.c, 0.3), 0.9 * u.a); c.lineWidth = u.r * 2; c.stroke();
      c.strokeStyle = rgba(u.c, 0.5 * u.a); c.lineWidth = Math.max(1, u.r * 0.45); c.stroke();
      if (!u.v) return;
      var jam = u.v < 0, sp = jam ? 70 : 240, tail = jam ? u.r * 3 : u.r * 16, off = (t * Math.abs(u.v) + u.ph * sp) % sp;
      for (var d = off; d < len; d += sp) {
        var tl = Math.min(tail, d), hx = u.ax + dx * d / len, hy = u.ay + dy * d / len, tx0 = u.ax + dx * (d - tl) / len, ty0 = u.ay + dy * (d - tl) / len;
        var g = c.createLinearGradient(tx0, ty0, hx, hy); g.addColorStop(0, rgba(u.c, 0)); g.addColorStop(1, rgba(mixc(u.c, [1, 0.97, 0.9], 0.55), 0.95 * u.a));
        c.strokeStyle = g; c.lineWidth = u.r * 1.3; c.beginPath(); c.moveTo(tx0, ty0); c.lineTo(hx, hy); c.stroke();
        c.globalCompositeOperation = "lighter"; glow(hx, hy, u.r * 3, u.c, 0.45 * u.a); c.globalCompositeOperation = "source-over";
      }
    }
    this.kind = "2d";
    this.draw = function (q, sc) {
      var W = cv.width, Hh = cv.height, t = E.t, k = W / CAM.w, i;
      c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = "source-over"; c.globalAlpha = 1; c.shadowBlur = 0;
      var bg = c.createLinearGradient(0, 0, 0, Hh); bg.addColorStop(0, "#07050E"); bg.addColorStop(0.55, "#0D0920"); bg.addColorStop(1, "#07050E"); c.fillStyle = bg; c.fillRect(0, 0, W, Hh);
      c.setTransform(k, 0, 0, k, 0, 0);
      c.lineWidth = 1; // the floor: solid grid lines receding into fog
      for (var gx = -12; gx <= 12; gx++) { var a0 = project(gx * 0.4, 0, -6), a1 = project(gx * 0.4, 0, 2.6); if (!a0 || !a1) continue; c.strokeStyle = rgba([0.5, 0.42, 0.88], gx % 5 ? 0.06 : 0.11); c.beginPath(); c.moveTo(a0[0], a0[1]); c.lineTo(a1[0], a1[1]); c.stroke(); }
      for (var gz = -15; gz <= 6; gz++) { var b0 = project(-4.8, 0, gz * 0.4), b1 = project(4.8, 0, gz * 0.4); if (!b0 || !b1) continue; c.strokeStyle = rgba([0.5, 0.42, 0.88], (gz % 5 ? 0.06 : 0.11) * Math.exp(-Math.max(0, b0[2] - 3) * 0.15)); c.beginPath(); c.moveTo(b0[0], b0[1]); c.lineTo(b1[0], b1[1]); c.stroke(); }
      c.globalCompositeOperation = "lighter";
      for (i = 0; i < sc.pools.length; i++) { var pl = sc.pools[i], pp = project(pl[0], 0, pl[1]); if (!pp || pl[3] <= 0) continue; c.save(); c.translate(pp[0], pp[1]); c.scale(1, 0.42); glow(0, 0, Math.sqrt(pl[2]) * CAM.F / pp[2] * 1.7, pl[4], pl[3] * 1.5); c.restore(); }
      for (var w = 0; w < 4; w++) {
        var wv = E.waves[w], age = t - wv.t0; if (age < 0 || age > 4.5 || wv.s <= 0) continue;
        var Rr = age * wv.sp, fade = wv.s * Math.pow(1 - age / 4.5, 2); c.strokeStyle = rgba(wv.c, 0.5 * fade); c.lineWidth = 2; c.beginPath();
        for (var kk = 0; kk <= 48; kk++) { var an = kk / 48 * 6.2832, wp = project(wv.x + Math.cos(an) * Rr, 0, wv.z + Math.sin(an) * Rr); if (!wp) continue; if (kk) c.lineTo(wp[0], wp[1]); else c.moveTo(wp[0], wp[1]); }
        c.stroke();
      }
      for (var j = 0; j < dust.length; j++) {
        var dd = dust[j], dq = project(dd[0] + Math.sin(t * 0.05 * E.motion + dd[3] * 6.3) * 0.07, dd[1], dd[2] + Math.cos(t * 0.045 * E.motion + dd[4] * 6.3) * 0.07); if (!dq) continue;
        c.fillStyle = rgba(dd[3] > 0.5 ? [0.95, 0.4, 0.55] : [0.55, 0.35, 0.95], 0.22 * (0.4 + 0.6 * dd[4])); var ds = clamp(5 / dq[2], 0.6, 2.2); c.fillRect(dq[0], dq[1], ds, ds);
      }
      c.globalCompositeOperation = "source-over";
      for (i = 0; i < sc.tubes.length; i++) tube(sc.tubes[i], t);
      for (i = 0; i < sc.shapes.length; i++) { var s = sc.shapes[i]; if (s.sh === 6) agent(s); else shape(s); }
      c.globalCompositeOperation = "source-over";
      if (E.night > 0.01) { c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = "rgba(4,6,22," + (E.night * 0.35).toFixed(3) + ")"; c.fillRect(0, 0, W, Hh); }
    };
    this.lost = function () { return false; };
  }

  /* =====================================================================================================================
     DIRECTOR: plays a run's beats; gates wait for a person (the visitor can tap; otherwise the named person approves)
     ===================================================================================================================== */
  var V = {}, RUN = SHOP, MODE = "with", DIR = null, LIVE = { mode: "with", clock: 0 }, CTX = {};
  function vals(run) { var o = V[run.id] || (V[run.id] = {}); run.sl.forEach(function (s) { if (o[s.k] == null) o[s.k] = s.def; }); return o; }

  function Director(run, mode) {
    this.run = run; this.mode = mode; var v = vals(run);
    this.b = mode === "with" ? run.beats.call(run, v) : run.off.call(run, v);
    this.i = 0; this.rt = 0; this.gate = null; this.gc = 0; this.done = false; this.clock = this.b[0].c; this.lastAt = 0; this.lastC = this.b[0].c;
    this.nextC = null;
  }
  Director.prototype.resolveC = function (b) { return b.c != null ? b.c : b.cr != null ? this.gc + b.cr : null; };
  Director.prototype.peekNext = function () { // the next beat with a story time we already know (beats after an open gate aren't known yet)
    for (var j = this.i; j < this.b.length; j++) { var b = this.b[j]; if (b.cr != null && this.gate) return null; var c = this.resolveC(b); if (c != null) return { at: b.at, c: c }; }
    return null;
  };
  Director.prototype.step = function (dt) {
    if (this.done) return;
    if (this.gate) {
      var g = this.gate; g.el += dt;
      this.clock = g.c0 + g.el * g.rate;
      if (g.el >= g.auto) approve();
      return;
    }
    this.rt += dt;
    while (this.i < this.b.length && this.b[this.i].at <= this.rt && !this.gate) this.exec(this.b[this.i++]);
    var nx = this.peekNext();
    if (nx && nx.at > this.lastAt) this.clock = mix(this.lastC, nx.c, clamp((this.rt - this.lastAt) / (nx.at - this.lastAt), 0, 1));
  };
  Director.prototype.exec = function (b) {
    var c = this.resolveC(b);
    if (c != null) { this.lastAt = b.at; this.lastC = c; this.clock = c; }
    if (b.agent) { E.ag.mode = b.agent; if (b.agent === "off") E.ag.vis = Math.min(E.ag.vis, 1); }
    if (b.on) for (var id in b.on) { var s = stById(id); if (s) s.state = b.on[id]; paintChip(s); }
    if (b.chip) for (var id2 in b.chip) { var s2 = stById(id2); if (s2) { s2.stat = b.chip[id2]; paintChip(s2); } }
    if (b.stream !== undefined) { for (var i = 0; i < MAXS; i++) E.st[i].slT = 0; if (b.stream) { var s3 = stById(b.stream[0]); if (s3) { s3.slT = 1; s3.dir = b.stream[1]; } } }
    if (b.fly) {
      if (b.fly === "home") { if (!RUN.comp.homeStay) { E.ag.at = "home"; flyTo(E.home); } }
      else { var s4 = stById(b.fly); if (s4) { E.ag.at = b.fly; flyTo(hoverPos(s4)); } }
    }
    if (b.wave) { var s5 = stById(b.wave[0]); if (s5) addWave(s5, b.wave[1]); }
    if (b.shards) for (var k = 0; k < 2; k++) { // suspects: 1 suspected, 2 verified; a suspect dropped beside a verified one is ruled out
      var h = E.sh[k], m = b.shards[k]; h.aT = m ? 1 : 0; if (m === 2) h.ver = true; if (!m && h.m === 1 && E.sh[1 - k].m === 2) h.out = true; h.m = m;
    }
    if (b.fx) for (var fk in b.fx) E.fx[fk] = b.fx[fk];
    if (b.fix) CTX.fixWith = c;
    if (b.tag) addLine(b, b.lc != null ? b.lc : c);
    if (b.gate) { this.gate = { def: b.gate, el: 0, auto: b.gate.auto, rate: b.gate.rate, c0: c }; hero.classList.add("is-asking"); logStatus(); }
    if (b.end) { this.done = true; onRunEnd(); }
    logStatus();
  };

  function approve() { // no pop-up (owner, 2026-10-20): the waiting station and the caption carry the moment
    if (!DIR || !DIR.gate) return;
    var c = DIR.clock;
    DIR.gate = null; DIR.gc = c; DIR.lastC = c; DIR.lastAt = DIR.rt; DIR.gview = { c: c };
    hero.classList.remove("is-asking");
    // the next beat is the approval line; give it the time it was approved
    var nb = DIR.b[DIR.i]; if (nb && typeof nb.t === "function") nb.tv = nb.t(DIR.gview);
  }

  /* =====================================================================================================================
     DOM: station chips, agent tag, log, clock, KPI band, tabs, controls
     ===================================================================================================================== */
  var nowEl, nowT = 0, scene, resting = false, restT = 0;
  var hero, cv, chipsBox, logOl, logSr, clockEl, tagEl, R = null, raf = 0, running = false, visible = true, last = 0, paused = false, started = false;
  var Q = { q: 1, dpr: 1, ema: 16, frames: 0, small: false, locked: FORCE_Q };

  function chipHTML(s) {
    return '<span class="hx-chip-in"><button type="button" class="hx-chip-b" aria-expanded="false">' + ico(s.ic) + '<span class="hx-chip-n"></span></button><span class="hx-chip-s" aria-hidden="true"></span>' +
      '<span class="hx-pop" role="note"><b class="hx-pop-k"></b><span class="hx-pop-t"></span></span></span>';
  }
  function buildStations(run) {
    chipsBox.textContent = "";
    for (var i = 0; i < MAXS; i++) {
      var s = E.st[i], def = run.st[i];
      if (!def) { s.id = ""; s.state = "gone"; s.chip = null; s.def = null; s.slT = 0; continue; }
      s.id = def.id; s.k = def.k; s.def = def; s.ic = def.ic; s.stat = null; s.slT = 0; s.sl = 0;
      s.state = MODE === "without" && def.off ? "off" : "idle";
      var ch = el("div", "hx-chip k-" + def.k, chipHTML(s)); ch.dataset.i = i; s.chip = ch; chipsBox.appendChild(ch);
      paintChip(s);
    }
    buildLabels(run);
    placeStations();
  }
  function buildLabels(run) { // quiet labels for scenery and props (decorative: the log carries the facts)
    E.lbl = {};
    var list = (run.comp.props || []).filter(function (p) { return p.l; }).map(function (p) { return { k: p.id, l: p.l }; }).concat(run.comp.labels || []);
    list.forEach(function (it) {
      var e = el("p", "hx-lb", "<b></b><i></i>"); e.setAttribute("aria-hidden", "true"); chipsBox.appendChild(e);
      E.lbl[it.k] = { el: e, l: it.l, x: 0, y: 0, a: 0, sub: "", shown: null };
      e.firstChild.textContent = tx(it.l);
    });
  }
  function placeStations() { // world positions for this orientation (the journey run derives them from its path)
    var P = isP(), cp = RUN.comp;
    E.path = cp.path ? buildPath(P ? cp.path.P : cp.path.L) : null;
    for (var i = 0; i < MAXS; i++) {
      var s = E.st[i], d = s.def; if (!d) continue;
      if (d.pf != null && E.path) { var q = pathAt(d.pf), n = pathDir(d.pf), o = 0.2 * (d.side || 1); s.x = q[0] - n[1] * o; s.z = q[1] + n[0] * o; }
      else { var p = P ? d.q : d.p; s.x = p[0]; s.z = p[1]; }
    }
    E.props = (cp.props || []).map(function (pr) { var o2 = Object.create(pr), pos = P ? pr.q : pr.p; o2.x = pos[0]; o2.z = pos[1]; return o2; });
    E.home = homePos();
  }
  var STATE_TXT = {
    alarm: { en: "alert", cs: "výstraha" }, active: { en: "in use", cs: "používá" }, sus: { en: "suspect", cs: "podezření" }, done: { en: "checked", cs: "ověřeno" },
    wait: { en: "waiting", cs: "čeká" }, ok: { en: "approved", cs: "schváleno" }, off: { en: "not used", cs: "nepoužito" }
  };
  function paintChip(s) {
    if (!s || !s.chip) return;
    var ch = s.chip, def = s.def, name = MODE === "without" && def.lo ? def.lo : isP() && def.ls ? def.ls : def.l;
    ch.className = "hx-chip k-" + def.k + " s-" + s.state + (ch.classList.contains("is-pop") ? " is-pop" : "");
    ch.querySelector(".hx-chip-n").textContent = tx(name);
    var stat = s.stat ? tx(s.stat) : s.state === "idle" && def.s0 && MODE === "with" ? tx(def.s0) : STATE_TXT[s.state] ? tx(STATE_TXT[s.state]) : "";
    ch.querySelector(".hx-chip-s").textContent = stat;
    ch.querySelector(".hx-pop-k").textContent = T("Access", "Přístup");
    ch.querySelector(".hx-pop-t").textContent = tx(def.a);
  }
  function placeChips() {
    var W = CAM.w, Hh = CAM.h;
    for (var i = 0; i < MAXS; i++) { // labels sit just under each shape's floor contact
      var s = E.st[i]; if (!s.chip) continue;
      if (!s.scr) { s.chip.style.opacity = "0"; continue; }
      s.chip.style.transform = "translate3d(" + s.scr.x.toFixed(1) + "px," + (s.scr.y + CAM.oy + 6).toFixed(1) + "px,0)";
      s.chip.style.opacity = s.state === "gone" ? "0" : "";
    }
    for (var key in E.lbl) {
      var lb = E.lbl[key], vis = lb.a > 0.02;
      lb.el.style.opacity = vis ? Math.min(1, lb.a).toFixed(2) : "0";
      if (vis) lb.el.style.transform = "translate3d(" + lb.x.toFixed(1) + "px," + (lb.y + CAM.oy + 5).toFixed(1) + "px,0)";
      if (lb.sub !== lb.shown) { lb.shown = lb.sub; lb.el.lastChild.textContent = lb.sub; }
    }
    if (tagEl) {
      var a = tagSpot();
      if (a && E.ag.vis > 0.3 && a[1] > STAGE.t + 18 && a[0] > STAGE.l) { tagEl.style.transform = "translate3d(" + a[0].toFixed(1) + "px," + a[1].toFixed(1) + "px,0)"; tagEl.style.opacity = ""; } else tagEl.style.opacity = "0";
    }
    if (DIR && DIR.gate) { // the approval moment: the scene dims around the person being asked
      var ws = null; for (var j = 0; j < MAXS; j++) if (E.st[j].def && E.st[j].state === "wait") { ws = E.st[j]; break; }
      var hp = ws ? projectH(ws.x, 0, ws.z) : null;
      if (hp) { scene.style.setProperty("--fx", Math.round(hp[0]) + "px"); scene.style.setProperty("--fy", Math.round(hp[1]) + "px"); }
    }
  }

  var tagBelow = false, tagT = 0;
  function tagSpot() { // the agent's tag sits above or below it, whichever hides fewer labels and shapes (no flicker: holds ~1 s)
    var a = E.ag, up = projectH(a.p[0], E.agentY + 0.15, a.p[2]), dn = projectH(a.p[0], E.agentY - 0.1, a.p[2]);
    if (!up || !dn) return up;
    function cost(p, below) {
      var x0 = p[0] - 58, x1 = p[0] + 58, y0 = below ? p[1] : p[1] - 20, y1 = below ? p[1] + 20 : p[1], c = 0, i;
      for (i = 0; i < MAXS; i++) { var st = E.st[i]; if (!st.scr || !st.chip) continue; var ly = st.scr.y + CAM.oy + 4; c += Math.max(0, Math.min(x1, st.scr.x + 62) - Math.max(x0, st.scr.x - 62)) * Math.max(0, Math.min(y1, ly + 34) - Math.max(y0, ly)); }
      for (i = 0; i < SC.shapes.length; i++) { var sh = SC.shapes[i]; if (sh.sh === 6) continue; var sy = sh.y + CAM.oy; c += Math.max(0, Math.min(x1, sh.x + sh.s) - Math.max(x0, sh.x - sh.s)) * Math.max(0, Math.min(y1, sy + sh.s) - Math.max(y0, sy - sh.s)); }
      return c;
    }
    var cu = cost(up, false), cd = cost(dn, true), cur = tagBelow ? cd : cu, oth = tagBelow ? cu : cd;
    if (E.t - tagT > 1 && oth < cur * 0.6 - 40) { tagBelow = !tagBelow; tagT = E.t; tagEl.classList.toggle("is-below", tagBelow); }
    return tagBelow ? dn : up;
  }

  /* ---- the log */
  var LINES = [];
  function lineText(b) { if (b.tv) return b.tv; if (typeof b.t === "function") return b.t(DIR ? DIR.gview || {} : {}); return b.t; }
  function addLine(b, c) {
    var o = { tag: b.tag, t: lineText(b), c: c, typed: 0 };
    LINES.push(o);
    var li = el("li", "hx-ln t-" + b.tag);
    li.innerHTML = '<time></time><b class="hx-tag"></b><span class="hx-txt"></span>';
    o.li = li; paintLine(o, true); logOl.appendChild(li);
    o.full = tx(o.t); o.typed = 0; li.classList.add("is-typing");
    while (logOl.children.length > 40) logOl.removeChild(logOl.firstChild);
    paintNow(o);
    logOl.scrollTop = logOl.scrollHeight;
    if (/^(ev|ver|wait|ok|done|cmp|fix|sum)$/.test(b.tag)) logSr.textContent = tx(TAG[b.tag] ? { en: TAG[b.tag][0], cs: TAG[b.tag][1] } : "") + ": " + tx(o.t);
  }
  function paintLine(o, fresh) {
    var dn = o.c != null ? Math.floor(o.c / 86400) : 0;
    o.li.querySelector("time").textContent = o.c == null ? "" : RUN.days ? (cs() ? (dn + 1) + ". den " : "Day " + (dn + 1) + " ") + hm(o.c) : (dn || MODE === "without" ? DOW[L()][dowOf(RUN, o.c)] + " " : "") + hm(o.c);
    o.li.querySelector(".hx-tag").textContent = TAG[o.tag] ? TAG[o.tag][cs() ? 1 : 0] : "";
    if (!fresh) { o.full = tx(o.t); o.typed = o.full.length; o.li.classList.remove("is-typing"); o.li.querySelector(".hx-txt").textContent = o.full; }
  }
  function typeLines(dt) {
    var cps = E.calm ? 70 : 85;
    for (var i = Math.max(0, LINES.length - 3); i < LINES.length; i++) {
      var o = LINES[i]; if (o.typed >= o.full.length) continue;
      o.typed = Math.min(o.full.length, o.typed + dt * cps * (o.full.length > 90 ? 1.4 : 1));
      o.li.querySelector(".hx-txt").textContent = o.full.slice(0, Math.floor(o.typed));
      if (o.typed >= o.full.length) o.li.classList.remove("is-typing");
      logOl.scrollTop = logOl.scrollHeight;
      break;
    }
  }
  function clearLog() { LINES = []; logOl.textContent = ""; paintNow(null); }
  function paintNow(o) { // one calm line under the scene: what the agent is doing right now
    if (!nowEl) return;
    nowEl.className = "hx-now" + (o ? " t-" + o.tag + " is-in" : "");
    nowEl.querySelector(".hx-tag").textContent = o && TAG[o.tag] ? TAG[o.tag][cs() ? 1 : 0] : "";
    nowEl.querySelector(".hx-txt").textContent = o ? tx(o.t) : "";
    if (o) { void nowEl.offsetWidth; nowEl.classList.add("is-new"); clearTimeout(nowT); nowT = setTimeout(function () { nowEl.classList.remove("is-new"); }, 700); }
  }
  function logStatus() {
    var st = $("hx-st"), a = E.ag.mode, txt;
    if (MODE === "without") txt = DIR && DIR.done ? T("what it cost", "co to stálo") : T("nobody is watching", "nikdo to nehlídá");
    else if (DIR && DIR.gate) txt = T("waiting for a person · costs nothing", "čeká na člověka · nic nestojí");
    else txt = a === "work" ? T("working", "pracuje") : a === "wait" ? T("waiting", "čeká") : a === "idle" ? T("done · watching again", "hotovo · zase hlídá") : T("asleep · wakes on an event", "spí · probudí ho událost");
    st.textContent = txt; st.className = "hx-st m-" + (MODE === "without" ? "off" : DIR && DIR.gate ? "wait" : a);
    if (!tagEl) return;
    tagEl.querySelector(".hx-ag-s").textContent = a === "work" ? T("working", "pracuje") : a === "wait" || (DIR && DIR.gate) ? T("waiting", "čeká") : a === "idle" ? T("watching", "hlídá") : T("asleep", "spí");
    tagEl.className = "hx-ag m-" + (DIR && DIR.gate ? "wait" : a) + (tagBelow ? " is-below" : "");
  }

  /* ---- clock */
  var lastClockTxt = "", lapseT = 0, prevClock = null;
  function paintClock(dt) {
    if (!DIR) return;
    var c = DIR.clock, dow = DOW[L()][dowOf(RUN, c)];
    var day = RUN.days ? T("Day " + (Math.floor(c / 86400) + 1), (Math.floor(c / 86400) + 1) + ". den") + " · " + dow : dow;
    var txt = day + "|" + hmsTxt(c);
    if (txt !== lastClockTxt) { lastClockTxt = txt; clockEl.querySelector(".hx-day").textContent = day; clockEl.querySelector(".hx-time").textContent = hmsTxt(c); }
    if (prevClock != null && dt > 0) { var rate = (c - prevClock) / dt; if (rate > 110) lapseT = 0.6; }
    prevClock = c; lapseT = Math.max(0, lapseT - dt);
    clockEl.classList.toggle("is-lapse", lapseT > 0);
    E.night = MODE === "without" || RUN.id !== "shop" ? nightOf(c) : nightOf(c) * 0.6;
    if (MODE === "without" && RUN.id === "shop") E.tint = clamp((c - SLOW0) / (16 * 3600), 0, 1) * (DIR.done ? 0.4 : 1);
    else E.tint += (0 - E.tint) * 0.05;
  }
  function nightOf(c) { var h = (c % 86400) / 3600; return h >= 22 || h < 5 ? 0.85 : h >= 20 ? (h - 20) / 2 * 0.85 : h < 7 ? (7 - h) / 2 * 0.85 : 0; }

  /* ---- KPI band */
  function buildBand() {
    var run = RUN, v = vals(run), box = $("hx-sl");
    if (box) box.textContent = "";
    if (box) run.sl.forEach(function (s) {
      var id = "hx-sl-" + s.k, row = el("div", "sl-row");
      row.innerHTML = '<label for="' + id + '"><span class="sl-l">' + esc(tx(s.l)) + '</span><output class="sl-v" id="' + id + '-v"></output></label><input class="rng" type="range" id="' + id + '" min="' + s.min + '" max="' + s.max + '" step="' + s.step + '"><p class="sl-s" id="' + id + '-s" aria-live="off"></p>';
      box.appendChild(row);
      var inp = row.querySelector("input"); inp.value = v[s.k];
      inp.addEventListener("input", function () { v[s.k] = +inp.value; paintSlider(inp, s); paintKpi(true); if (MODE === "without" || !DIR || DIR.done) restartLater(); });
      paintSlider(inp, s);
    });
    $("hx-note").textContent = tx(run.note);
    $("hx-who").textContent = tx(run.who);
    paintKpi(false);
  }
  function paintSlider(inp, s) {
    var v = +inp.value, p = (v - s.min) / (s.max - s.min) * 100;
    inp.style.setProperty("--p", p + "%");
    $(inp.id + "-v").textContent = s.f(v);
    var sub = $(inp.id + "-s"); sub.textContent = s.s ? s.s(v) : ""; sub.hidden = !s.s;
    inp.setAttribute("aria-valuetext", s.f(v));
  }
  var restartT = 0;
  function restartLater() { clearTimeout(restartT); restartT = setTimeout(function () { startRun(RUN, MODE); }, 650); }
  var KP = [];
  function paintKpi(changed) {
    var box = $("hx-kpis"), v = vals(RUN), m = RUN.model(v, CTX), k = RUN.kpi(v, m, LIVE);
    if (!box.children.length || box.dataset.run !== RUN.id || changed === "lang") {
      box.textContent = ""; box.dataset.run = RUN.id;
      k.forEach(function (it, i) {
        var d0 = el("div", "hk" + (it.bars ? " hk-bars" : ""));
        d0.innerHTML = '<p class="hk-k"></p><div class="hk-r w"><span class="hk-l"></span><b class="hk-v"></b><span class="hk-s"></span>' + (it.bars ? '<i class="hk-bar"><i></i></i>' : "") + '</div>' +
          '<div class="hk-r o"><span class="hk-l"></span><b class="hk-v"></b><span class="hk-s"></span>' + (it.bars ? '<i class="hk-bar"><i></i></i>' : "") + '</div>';
        box.appendChild(d0);
      });
    }
    var rows = box.children;
    k.forEach(function (it, i) {
      var r = rows[i]; if (!r) return;
      r.querySelector(".hk-k").textContent = tx(it.k);
      var w = r.querySelector(".hk-r.w"), o = r.querySelector(".hk-r.o");
      w.querySelector(".hk-l").textContent = T("with agent", "s agentem"); o.querySelector(".hk-l").textContent = T("without", "bez agenta");
      w.querySelector(".hk-v").textContent = it.w; o.querySelector(".hk-v").textContent = it.o;
      w.querySelector(".hk-s").textContent = it.ws || ""; o.querySelector(".hk-s").textContent = it.os || "";
      if (it.bars) {
        var mx = Math.max(it.wv, it.ov, 1e-6);
        w.querySelector(".hk-bar i").style.transform = "scaleX(" + clamp(it.wv / mx, 0.012, 1).toFixed(4) + ")";
        o.querySelector(".hk-bar i").style.transform = "scaleX(" + clamp((LIVE.mode === "without" && it.bars === 1 ? parseLive(it, m) : it.ov) / mx, 0.012, 1).toFixed(4) + ")";
      }
      r.classList.toggle("is-live-w", LIVE.mode === "with" && !!DIR && !DIR.done);
      r.classList.toggle("is-live-o", LIVE.mode === "without" && !!DIR && !DIR.done);
    });
  }
  function parseLive(it, m) { if (RUN.id === "shop") return m.lost(Math.min(LIVE.clock, m.fixOff)); return it.ov; }

  /* ---- tabs and controls */
  function buildTabs() {
    var box = $("hx-runs"); box.textContent = "";
    RUNS.forEach(function (r) {
      var b = el("button", "hx-run", ico(r.ic) + '<span class="hx-run-t"></span><span class="hx-run-a"></span>');
      b.type = "button"; b.dataset.id = r.id;
      b.addEventListener("click", function () { startRun(r, "with"); });
      box.appendChild(b);
    });
    paintTabs();
  }
  function paintTabs() {
    Array.prototype.forEach.call($("hx-runs").children, function (b) {
      var r = RUNS.filter(function (x) { return x.id === b.dataset.id; })[0];
      b.querySelector(".hx-run-t").textContent = tx(r.cat); b.querySelector(".hx-run-a").textContent = tx(r.tab);
      b.setAttribute("aria-pressed", r === RUN ? "true" : "false");
    });
    $("hx-m-w").setAttribute("aria-pressed", MODE === "with" ? "true" : "false");
    $("hx-m-o").setAttribute("aria-pressed", MODE === "without" ? "true" : "false");
    hero.classList.toggle("is-without", MODE === "without");
  }
  function paintPlay() {
    var b = $("hx-pause"), done = DIR && DIR.done;
    b.querySelector("use").setAttribute("href", paused ? "#i-play" : done ? "#i-replay" : "#i-pause");
    b.querySelector(".sr-only").textContent = paused ? T("Play", "Přehrát") : done ? T("Replay", "Přehrát znovu") : T("Pause", "Pozastavit");
    b.setAttribute("aria-label", b.querySelector(".sr-only").textContent);
    var full = $("hx-full"); full.hidden = !(mq.matches && E.calm);
  }

  function startRun(run, mode) {
    var changed = run !== RUN; RUN = run; MODE = mode; LIVE.mode = mode;
    CTX = {}; hero.classList.remove("is-asking");
    clearLog(); lastClockTxt = ""; prevClock = null;
    if (changed || !started) { buildStations(run); buildBand(); } else { buildStations(run); paintKpi(false); }
    for (var k = 0; k < 2; k++) { var hk = E.sh[k]; hk.aT = 0; hk.a = 0; hk.m = 0; hk.ver = false; hk.out = false; }
    for (var w = 0; w < 4; w++) E.waves[w].s = 0;
    E.fx = {}; E.mem = {}; E.ez = {}; if (changed) E.ca = 0;
    E.ag.mode = mode === "without" ? "off" : "sleep"; E.ag.at = "home"; E.ag.p = E.home.slice(); E.ag.pf = E.home.pf != null ? E.home.pf : null; E.ag.fly = false; resetHist();
    if (mode === "without") E.ag.vis = 0;
    DIR = new Director(run, mode); LIVE.clock = DIR.clock;
    $("hx-log-h").textContent = mode === "without" ? T("Full log without an agent", "Celý záznam bez agenta") : T("Full agent log", "Celý záznam agenta");
    logOl.classList.toggle("is-long", mode === "without" || run.id !== "shop");
    paused = false; started = true; resting = false; clearTimeout(restT); paintTabs(); paintPlay(); logStatus(); paintKpi(false);
    hero.classList.remove("is-paused"); layout(changed);
    if (!running) kick();
  }
  function onRunEnd() {
    paintPlay(); paintKpi(false); hero.classList.add("is-done"); setTimeout(function () { hero.classList.remove("is-done"); }, 1600);
    clearTimeout(restT); restT = setTimeout(function () { if (DIR && DIR.done) { LINES.forEach(function (o) { paintLine(o, false); }); resting = true; halt(); still(); } }, E.calm ? 1500 : 4000);
  }
  function still() { // one frame without time passing (after a resize while the scene rests)
    if (!R || running) return;
    requestAnimationFrame(function () { if (running) return; updateScene(0); camera(CAM.w, CAM.h); assemble(0); try { R.draw(Q.q, SC); } catch (e) { fallback(e); } placeChips(); });
  }

  /* ---- layout: frame the table in the free part of the hero */
  var lastP = null;
  function layout(easeCam) {
    var r = scene.getBoundingClientRect(), W = Math.max(1, r.width), ch = Math.max(1, r.height);
    var portrait = W < 760 || W / ch < 0.95;
    hero.classList.toggle("is-p", portrait);
    var dprMax = portrait ? 2 : 1.6, dpr = Math.min(win.devicePixelRatio || 1, dprMax) * Q.dpr;
    CAM.oy = 0;
    cv.width = Math.round(W * dpr); cv.height = Math.round(ch * dpr);
    cv.style.width = W + "px"; cv.style.height = ch + "px";
    var tp = $("hx-top"), cs0 = win.getComputedStyle(tp), tr = tp.getBoundingClientRect();
    var cl = tr.left - r.left + parseFloat(cs0.paddingLeft), cr = tr.right - r.left - parseFloat(cs0.paddingRight);
    if (!portrait) { STAGE = { l: cl, r: cr, t: 6, b: ch - 4 }; CAM.fov = 0.76; }
    else { STAGE = { l: 0, r: W, t: 0, b: ch }; CAM.fov = 0.62; }
    CAM.w = W; CAM.h = ch;
    placeStations();
    var fr = frameFor(W, ch, STAGE);
    if (easeCam && CAM.V) { CAM.from = { pitch: CAM.pitch, dist: CAM.dist, shift: CAM.shift.slice(), tgt: CAM.tgt.slice() }; CAM.to = fr; CAM.et0 = E.t; }
    else { CAM.to = null; CAM.pitch = fr.pitch; CAM.dist = fr.dist; CAM.shift = fr.shift; CAM.tgt = fr.tgt; }
    if (portrait !== lastP) { var was = lastP; lastP = portrait; if (was !== null && DIR) { snapAgent(); for (var i = 0; i < MAXS; i++) paintChip(E.st[i]); } }
    if (resting) still();
  }

  /* ---- loop */
  function frame(now) {
    raf = 0; if (!running) return;
    var dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016; last = now;
    if (!paused) {
      E.t += dt;
      if (DIR) { DIR.step(dt); LIVE.clock = DIR.clock; }
      typeLines(dt);
      paintClock(dt);
      kpiT += dt; if (kpiT > 0.12) { kpiT = 0; paintKpi(false); }
    }
    updateScene(paused ? 0 : dt);
    camera(CAM.w, CAM.h);
    assemble(paused ? 0 : dt);
    try { R.draw(Q.q, SC); } catch (e) { fallback(e); }
    placeChips();
    perf(dt);
    if (running) raf = requestAnimationFrame(frame);
  }
  var kpiT = 0;
  function perf(dt) {
    if (Q.locked || paused) return;
    Q.ema = Q.ema * 0.95 + dt * 1000 * 0.05; Q.frames++;
    if (Q.frames > 90 && Q.ema > 27) {
      Q.frames = 0;
      if (Q.q > 0.45) Q.q = Q.q > 0.7 ? 0.62 : 0.4;
      else if (Q.dpr > 0.7) { Q.dpr = Q.dpr > 0.9 ? 0.75 : 0.6; layout(); }
      else Q.locked = true;
    }
  }
  function kick() { if (resting) return still(); if (raf || !visible || d.hidden) return; running = true; last = 0; raf = requestAnimationFrame(frame); }
  function halt() { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
  function fallback(err) {
    if (R && R.kind === "2d") return;
    try { if (win.console) console.warn("agent scene: 2D fallback", err && err.message); } catch (e) { /* ignore */ }
    var n = cv.cloneNode(false); cv.parentNode.replaceChild(n, cv); cv = n;
    try { R = new C2R(cv); hero.classList.add("is-2d"); layout(); } catch (e2) { halt(); hero.classList.add("is-static"); }
  }

  function refreshText() { // language or currency changed: repaint every text the scene owns
    NF = {}; CF = {}; paintTabs(); buildBand(); paintKpi("lang"); lastClockTxt = "";
    for (var i = 0; i < MAXS; i++) paintChip(E.st[i]);
    for (var lk in E.lbl) { E.lbl[lk].el.firstChild.textContent = tx(E.lbl[lk].l); E.lbl[lk].shown = null; }
    LINES.forEach(function (o) { paintLine(o, false); });
    paintNow(LINES.length ? LINES[LINES.length - 1] : null);
    logStatus(); paintPlay();
    $("hx-log-h").textContent = MODE === "without" ? T("Full log without an agent", "Celý záznam bez agenta") : T("Full agent log", "Celý záznam agenta");
  }

  /* the visitor's country, for the currency only: same-origin Cloudflare trace (loc=XX), then time zone and browser
     language, else Czechia. Kept in sessionStorage for this tab. No cookies, no third-party geo service.
     Test switches: ?cur=EUR (any FX key) and ?country=XX. */
  var TZ = { "Europe/Prague": "CZ", "Europe/London": "GB", "Europe/Warsaw": "PL", "Europe/Budapest": "HU", "Europe/Zurich": "CH",
    "Europe/Stockholm": "SE", "Europe/Copenhagen": "DK", "Europe/Oslo": "NO", "Europe/Berlin": "DE", "Europe/Vienna": "AT",
    "Europe/Bratislava": "SK", "Europe/Paris": "FR", "Europe/Amsterdam": "NL", "Europe/Brussels": "BE", "Europe/Rome": "IT",
    "Europe/Madrid": "ES", "Europe/Lisbon": "PT", "Europe/Dublin": "IE", "Europe/Helsinki": "FI", "Europe/Athens": "GR",
    "Europe/Ljubljana": "SI", "Europe/Zagreb": "HR", "Europe/Tallinn": "EE", "Europe/Riga": "LV", "Europe/Vilnius": "LT",
    "Europe/Luxembourg": "LU", "Europe/Malta": "MT", "Asia/Nicosia": "CY", "America/New_York": "US", "America/Chicago": "US",
    "America/Denver": "US", "America/Phoenix": "US", "America/Los_Angeles": "US", "America/Anchorage": "US", "Pacific/Honolulu": "US" };
  function guessCountry() {
    try { var z = Intl.DateTimeFormat().resolvedOptions().timeZone; if (TZ[z]) return TZ[z]; } catch (e) { /* old browser */ }
    var langs = navigator.languages || [navigator.language || ""];
    for (var i = 0; i < langs.length; i++) { var m = /-([A-Za-z]{2})$/.exec(String(langs[i])); if (m) return m[1].toUpperCase(); }
    return "CZ";
  }
  function curOf(country) { return CUR_OF[country] || "EUR"; }
  function pickCurrency(cb) {
    var qc = /[?&]cur=([A-Za-z]{3})\b/.exec(QS), qn = /[?&]country=([A-Za-z]{2})\b/.exec(QS);
    if (qc && FX[qc[1].toUpperCase()]) return cb(qc[1].toUpperCase());
    if (qn) return cb(curOf(qn[1].toUpperCase()));
    try { var c0 = sessionStorage.getItem("si-country"); if (c0 && /^[A-Z]{2}$/.test(c0)) return cb(curOf(c0)); } catch (e) { /* storage blocked */ }
    var done = false, timer = 0;
    function fin(country) {
      if (done) return; done = true; clearTimeout(timer);
      try { sessionStorage.setItem("si-country", country); } catch (e) { /* storage blocked */ }
      cb(curOf(country));
    }
    if (!win.fetch || !/^https?:$/.test(location.protocol)) return fin(guessCountry());
    timer = setTimeout(function () { fin(guessCountry()); }, 1500);
    fetch("/cdn-cgi/trace", { cache: "no-store", credentials: "omit" })
      .then(function (r) { return r.ok ? r.text() : ""; })
      .then(function (t) { var m = /^loc=([A-Z]{2})$/m.exec(t || ""); fin(m && m[1] !== "XX" && m[1] !== "T1" ? m[1] : guessCountry()); })
      .catch(function () { fin(guessCountry()); });
  }

  /* ---- boot */
  function boot() {
    hero = d.querySelector("section.hx"); cv = $("hx-cv"); if (!hero || !cv) return;
    scene = $("hx-scene"); nowEl = $("hx-now"); chipsBox = $("hx-chips"); logOl = $("hx-log"); logSr = $("hx-sr"); clockEl = $("hx-clock"); tagEl = $("hx-ag");
    E.calm = !!mq.matches; E.motion = E.calm ? 0.3 : 1;
    try { if (NO_GL) throw new Error("gl=0"); R = new GLR(cv, (win.innerWidth || 1200) < 760); hero.classList.add("is-gl"); }
    catch (e) { try { R = new C2R(cv); hero.classList.add("is-2d"); } catch (e2) { hero.classList.add("is-static"); return; } }
    hero.classList.add("is-live");
    buildTabs();
    layout();
    $("hx-m-w").addEventListener("click", function () { startRun(RUN, "with"); });
    $("hx-m-o").addEventListener("click", function () { startRun(RUN, "without"); });
    $("hx-pause").addEventListener("click", function () {
      if (DIR && DIR.done) return startRun(RUN, MODE);
      paused = !paused; paintPlay(); hero.classList.toggle("is-paused", paused);
    });
    $("hx-full").addEventListener("click", function () { E.calm = false; E.motion = 1; CTX.full = true; this.hidden = true; startRun(RUN, "with"); });
    chipsBox.addEventListener("click", function (ev) {
      var b = ev.target.closest && ev.target.closest(".hx-chip-b"); if (!b) return;
      var open = b.getAttribute("aria-expanded") === "true";
      Array.prototype.forEach.call(chipsBox.querySelectorAll(".hx-chip-b"), function (x) { x.setAttribute("aria-expanded", "false"); x.parentNode.classList.remove("is-pop"); });
      if (!open) { b.setAttribute("aria-expanded", "true"); b.parentNode.classList.add("is-pop"); }
    });
    d.addEventListener("click", function (ev) { if (!ev.target.closest || !ev.target.closest(".hx-chip")) Array.prototype.forEach.call(chipsBox.querySelectorAll(".is-pop"), function (x) { x.classList.remove("is-pop"); x.querySelector(".hx-chip-b").setAttribute("aria-expanded", "false"); }); });
    hero.addEventListener("pointermove", function (ev) { if (ev.pointerType !== "mouse") return; var r = hero.getBoundingClientRect(); ptr.tx = (ev.clientX - r.left) / r.width * 2 - 1; ptr.ty = (ev.clientY - r.top) / r.height * 2 - 1; });
    hero.addEventListener("pointerleave", function () { ptr.tx = 0; ptr.ty = 0; });
    if ("ResizeObserver" in win) { var ro = new ResizeObserver(function () { layout(); }); ro.observe(scene); } else win.addEventListener("resize", layout);
    if ("IntersectionObserver" in win) new IntersectionObserver(function (es) { visible = es[0].isIntersecting; if (visible) kick(); else halt(); }, { threshold: 0.02 }).observe(hero);
    d.addEventListener("visibilitychange", function () { if (d.hidden) halt(); else kick(); });
    if (mq.addEventListener) mq.addEventListener("change", function () { E.calm = mq.matches; E.motion = E.calm ? 0.3 : 1; paintPlay(); });
    d.addEventListener("si:lang", refreshText);
    var stat = $("hx-static"); if (stat) stat.hidden = true;
    pickCurrency(function (c) { if (c === H.cur || !FX[c]) return; H.cur = c; CF = {}; if (started) refreshText(); });
    var qr = /[?&]run=(\w+)/.exec(QS), qm = /[?&]mode=without\b/.test(QS);
    startRun(RUNS.filter(function (r) { return qr && r.id === qr[1]; })[0] || SHOP, qm ? "without" : "with");
  }
  win.SIAgent = { stats: function () { return { renderer: R && R.kind, q: Q.q, dpr: Q.dpr, ema: Math.round(Q.ema), run: RUN.id, mode: MODE, clock: DIR && DIR.clock, calm: E.calm, shapes: SC.shapes.length, tubes: SC.tubes.length, at: E.ag.at, cam: { dist: +CAM.dist.toFixed(2), fov: CAM.fov, pitch: CAM.pitch, shift: CAM.shift.map(function (x) { return +x.toFixed(3); }), w: CAM.w, h: CAM.h } }; } };
  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", boot); else boot();
})();
