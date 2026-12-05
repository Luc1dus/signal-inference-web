/* Signal Inference v6: the small page helpers outside the hero (copy the contact address). No storage, no network. */
(function () {
  "use strict";
  var d = document, toastT = 0;
  function T(en, cs) { return d.documentElement.lang === "cs" ? cs : en; }
  function toast(msg) { var t = d.getElementById("toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("on"); }, 1800); }
  function boot() {
    var b = d.getElementById("addr-copy"), a = d.getElementById("addr");
    if (!b || !a) return;
    b.addEventListener("click", function () {
      var text = a.textContent, ok = function () { toast(T("Address copied", "Adresa zkopírována")); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, function () { select(a); });
      else select(a);
    });
  }
  function select(node) { var r = d.createRange(); r.selectNodeContents(node); var s = window.getSelection(); s.removeAllRanges(); s.addRange(r); }
  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", boot); else boot();
})();
