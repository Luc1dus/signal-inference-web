/* Signal Inference: EN/CZ switch. No cookies, no storage, no tracking.
   Language comes from ?lang=en|cs, otherwise from the browser language. Fires "si:lang" for the hero scene. */
(function () {
  var d = document.documentElement;
  var META = {
    en: { title: "Signal Inference | AI does the work, you make the call | Beroun, Czechia",
          desc: "Watch an AI agent handle four everyday cases: a slow e-shop checkout, an invoice that doesn’t match, a tender deadline and a customer’s request for a quote. Vendor-neutral AI integration from Beroun, launching soon." },
    cs: { title: "Signal Inference | Práci udělá AI, rozhodnutí je na vás | Beroun",
          desc: "Podívejte se, jak AI agent zvládne čtyři běžné situace: pomalou pokladnu e-shopu, fakturu, která nesedí, termín zakázky a poptávku od zákazníka. Nezávislá integrace AI z Berouna, spouštíme brzy." }
  };
  function pick() {
    var m = /[?&]lang=(en|cs|cz)\b/i.exec(location.search);
    if (m) return m[1].toLowerCase() === "en" ? "en" : "cs";
    var langs = navigator.languages || [navigator.language || "en"];
    for (var i = 0; i < langs.length; i++) {
      var l = String(langs[i]).toLowerCase();
      if (l.indexOf("cs") === 0 || l.indexOf("sk") === 0) return "cs";
      if (l.indexOf("en") === 0) return "en";
    }
    return "en";
  }
  function apply(lang, push) {
    d.lang = lang;
    document.title = META[lang].title;
    var md = document.querySelector('meta[name="description"]');
    if (md) md.setAttribute("content", META[lang].desc);
    var btns = document.querySelectorAll("[data-set-lang]");
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute("aria-current", btns[i].getAttribute("data-set-lang") === lang ? "true" : "false");
    }
    if (push) {
      try { history.replaceState(history.state, "", "?lang=" + lang + location.hash); } catch (e) { /* sandboxed preview */ }
    }
    try { document.dispatchEvent(new CustomEvent("si:lang", { detail: lang })); } catch (e) { /* old browser */ }
  }
  apply(pick(), false);
  document.addEventListener("DOMContentLoaded", function () {
    apply(d.lang, false);
    document.addEventListener("click", function (ev) {
      var a = ev.target.closest && ev.target.closest("[data-set-lang]");
      if (!a) return;
      ev.preventDefault();
      var l = a.getAttribute("data-set-lang");
      if (l !== d.lang) apply(l, true);
    });
  });
})();
