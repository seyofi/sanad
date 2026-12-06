/* Sanad — introduction page. Loaded in <head> so the language and direction are right before anything is painted.
   Order of choice: ?lang=ar|en in the address, then the visitor's saved choice, then the browser's language. */
(function () {
  "use strict";
  var KEY = "sanad-site-lang", root = document.documentElement;

  function fromAddress() { var m = /[?&]lang=(ar|en)(?:&|#|$)/.exec(location.search); return m ? m[1] : null; }
  function saved() { try { var v = localStorage.getItem(KEY); return v === "ar" || v === "en" ? v : null; } catch (e) { return null; } }
  function fromBrowser() { return /^ar/i.test(navigator.language || "") ? "ar" : "en"; }

  function show(lang, remember) {
    root.setAttribute("lang", lang);
    root.setAttribute("dir", lang === "ar" ? "rtl" : "ltr");
    root.setAttribute("data-lang", lang);
    var t = root.getAttribute("data-title-" + lang); if (t) document.title = t;
    var buttons = document.querySelectorAll("[data-set-lang]");
    for (var i = 0; i < buttons.length; i++) buttons[i].setAttribute("aria-pressed", String(buttons[i].getAttribute("data-set-lang") === lang));
    if (remember) { try { localStorage.setItem(KEY, lang); } catch (e) { /* private mode: the choice just is not remembered */ } }
  }

  show(fromAddress() || saved() || fromBrowser(), false);

  document.addEventListener("DOMContentLoaded", function () {
    show(root.getAttribute("data-lang") || "ar", false);   // buttons exist now: mark the pressed one
    var buttons = document.querySelectorAll("[data-set-lang]");
    for (var i = 0; i < buttons.length; i++) buttons[i].addEventListener("click", function (e) { show(e.currentTarget.getAttribute("data-set-lang"), true); });
  });
})();
