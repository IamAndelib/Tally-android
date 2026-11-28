#!/usr/bin/env node
// Remakes the README's own pictures from the app itself, beside the store's (media.js, whose screenshots it reuses):
//   docs/readme/banner.png       1280×640, the top of the README: the social preview's layout with the README's line
//   docs/readme/languages.png    1280×600, Home in five of the nine languages, each with its own currency and formats
//   docs/readme/<name>.svg       the highlights' emblems, drawn as the app draws a category's (a circle, its icon)
// Run from tests/: `npm run readme-media` (after `npm run media` when the interface changed).

const fs = require("fs");
const path = require("path");
const { chromium, launchOptions } = require("./e2e/harness");
const { serve } = require("./e2e/serve");
const { demo, banner } = require("./media");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "docs/readme");
const SHOTS = path.join(ROOT, "fastlane/metadata/android/en-US/images/phoneScreenshots");

/* the languages shown, each with a currency its readers use and the demo's accounts in its own words; the savings
   account stays in another currency, so Home shows two totals */
const LANGS = [
  ["de-DE", "Deutsch", "EUR", "USD", ["Girokonto", "Bargeld", "Kreditkarte", "Ersparnisse"]],
  ["es-ES", "Español", "EUR", "USD", ["Cuenta", "Efectivo", "Tarjeta", "Ahorros"]],
  ["ru-RU", "Русский", "RUB", "USD", ["Счёт", "Наличные", "Карта", "Накопления"]],
  ["zh-CN", "简体中文", "CNY", "USD", ["日常账户", "现金", "信用卡", "储蓄"]],
  ["tr-TR", "Türkçe", "TRY", "EUR", ["Vadesiz", "Nakit", "Kredi kartı", "Birikim"]],
];

/* the highlights' emblems: a file name, the icon (ICONS, the app's emblem set) and the circle's colour */
const EMBLEMS = [
  ["tap", "bolt", "#e08a00"],
  ["offline", "shield", "#15a06f"],
  ["languages", "language", "#2a78d6"],
  ["currencies", "currency_exchange", "#00838f"],
  ["loans", "handshake", "#a646c9"],
  ["backup", "savings", "#c98500"],
  ["search", "receipt_long", "#4b5fd6"],
  ["theme", "palette", "#e0578c"],
];

const img = f => "data:image/png;base64," + fs.readFileSync(f).toString("base64");

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const server = await serve();
  const url = `http://127.0.0.1:${server.address().port}/index.html`;
  const browser = await chromium.launch(launchOptions);
  const tmp = fs.mkdtempSync(path.join(require("os").tmpdir(), "tally-readme-"));

  // Home in each language
  const shots = [];
  for (const [locale, , cur, other, names] of LANGS) {
    const s = demo();
    s.settings.cur = cur;
    s.accounts.forEach((a, i) => {
      a.name = names[i];
      a.currency = a.id === "s" ? other : cur;
    });
    const ctx = await browser.newContext({
      viewport: { width: 400, height: 800 },
      deviceScaleFactor: 2,
      locale,
      colorScheme: "light",
    });
    await ctx.addInitScript(
      ([j, l]) => {
        if (!localStorage.getItem("tally:v1")) localStorage.setItem("tally:v1", j);
        /* the browser's languages, which the page reads for its words (the launch options pin them to English) */
        Object.defineProperty(navigator, "languages", { get: () => [l] });
      },
      [JSON.stringify(s), locale]
    );
    const page = await ctx.newPage();
    page.on("pageerror", e => {
      throw e;
    });
    await page.goto(url);
    await page.waitForTimeout(600);
    const f = path.join(tmp, locale + ".png");
    await page.screenshot({ path: f });
    shots.push(f);
    await ctx.close();
  }
  const base = url.replace("index.html", "");
  const strip = `<!doctype html><meta charset="utf-8"><style>
  @font-face{font-family:Onest;src:url(${base}fonts/onest-latin.woff2) format("woff2");font-weight:100 900}
  @font-face{font-family:Onest;src:url(${base}fonts/onest-cyrillic.woff2) format("woff2");font-weight:100 900;unicode-range:U+0400-04FF}
  html,body{margin:0;width:1280px;height:600px;overflow:hidden}
  body{background:linear-gradient(135deg,#f7f7ff 0%,#e9ebff 100%);font-family:Onest,"Noto Sans CJK SC",sans-serif;
    display:flex;justify-content:center;align-items:center;gap:28px}
  figure{margin:0;display:flex;flex-direction:column;align-items:center;gap:16px}
  .ph{width:214px;height:428px;padding:7px;border-radius:34px;background:#1b1b21;box-shadow:0 18px 48px rgba(30,40,110,.25)}
  .ph img{display:block;width:100%;height:100%;border-radius:27px}
  figcaption{font-size:22px;font-weight:600;color:#2f45c9}
  </style>${LANGS.map(
    (l, i) =>
      `<figure><div class="ph"><img src="${img(shots[i])}" alt=""></div><figcaption>${l[1]}</figcaption></figure>`
  ).join("")}`;
  let page = await browser.newPage({ viewport: { width: 1280, height: 600 } });
  await page.setContent(strip);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(OUT, "languages.png") });
  await page.close();
  console.log("languages.png");

  // the banner: the store screenshots beside the README's line
  page = await browser.newPage({ viewport: { width: 1280, height: 640 } });
  await page.setContent(
    banner(
      1280,
      640,
      base,
      ["1-home", "2-add"].map(n => path.join(SHOTS, n + ".png")),
      "Offline · no account · 9 languages · open source"
    )
  );
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(OUT, "banner.png") });
  console.log("banner.png");

  // the emblems, as vectors
  await page.goto(url);
  for (const [name, icon, colour] of EMBLEMS) {
    const d = await page.evaluate(i => (ICONS[i] || [])[0], icon);
    if (!d) throw new Error("no icon " + icon);
    fs.writeFileSync(
      path.join(OUT, name + ".svg"),
      `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">` +
        `<circle cx="24" cy="24" r="24" fill="${colour}"/>` +
        `<svg x="11" y="11" width="26" height="26" viewBox="0 -960 960 960"><path fill="#ffffff" d="${d}"/></svg></svg>\n`
    );
  }
  console.log(EMBLEMS.length + " emblems");
  await browser.close();
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
