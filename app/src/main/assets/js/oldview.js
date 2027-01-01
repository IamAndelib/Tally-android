/*
 * oldview.js — The last script. A web view too old for Tally can't read the scripts before this one and was left with an
 * empty page: it says so instead, with the way to the update. Written for such a web view: no const, no arrow functions.
 */
(function () {
  "use strict";
  if (window.tallyOpen || (window.CSS && CSS.supports && CSS.supports("inset", "0"))) return; // started, or new enough
  var all = window.I18N || {},
    lang = "en",
    chrome = /Android [7-9]\b/.test(navigator.userAgent); // there Chrome is what shows web pages in apps
  try {
    lang = JSON.parse(window.Android.getLocale()).ui;
  } catch (e) {}
  function text(key) {
    try {
      return JSON.parse(all[lang])[key] || JSON.parse(all.en)[key];
    } catch (e) {
      return JSON.parse(all.en)[key];
    }
  }
  var box = document.createElement("div"),
    say = document.createElement("p"),
    go = document.createElement("a");
  document.documentElement.lang = all[lang] ? lang : "en";
  box.className = "oldview";
  say.textContent = text(chrome ? "oldView.chrome" : "oldView.say");
  go.textContent = text("oldView.update");
  go.className = "btn";
  go.href =
    "https://play.google.com/store/apps/details?id=" + (chrome ? "com.android.chrome" : "com.google.android.webview"); // opens the store, where there is one
  box.appendChild(say);
  box.appendChild(go);
  document.getElementById("app").appendChild(box);
  try {
    window.Android.ready(); // the logo goes
  } catch (e) {}
})();
