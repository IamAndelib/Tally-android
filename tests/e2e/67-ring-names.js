// Home's ring keeps its category names with ordinary spending (issue #85): the starting categories, a few more or
// fewer, on common phone widths and text sizes, under many spreads of spending. Where names show, the page itself is
// measured: every name whole, inside its tile, and clear of the other tiles' icons, names and %.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const EXTRA = ["Coffee", "Pets", "Car"];
/* spreads of spending over the tiles: none, the steps that hid every name in 1.5.7, and seeded random ones */
const SPREADS = (() => {
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const out = [null, Array.from({ length: 12 }, (_, i) => 10 + i * 7)];
  for (let k = 0; k < 25; k++)
    out.push(Array.from({ length: 12 }, () => (rand() < 0.15 ? 0 : Math.round(rand() ** 2 * 900 * 100) / 100)));
  return out;
})();
(async () => {
  const browser = await chromium.launch(launchOptions);
  for (const w of [360, 384, 393, 412])
    for (const s of [1, 1.15, 1.3]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, isMobile: true, hasTouch: true });
      await ctx.addInitScript(sc => {
        window.Android = { fontScale: () => sc, getLocale: () => "en", ready() {}, permsIntro: () => false };
      }, s);
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      await page.goto(appUrl);
      const bad = await page.evaluate(
        ([SPREADS, EXTRA]) => {
          /* what is drawn: a name's glyphs (descenders too), a %'s line (digits have none: the glyph box below them is
             empty), an icon's circle */
          const out = [],
            box = e => {
              if (e.classList.contains("cp")) return e.getBoundingClientRect();
              const r = document.createRange();
              r.selectNodeContents(e);
              return r.getBoundingClientRect();
            },
            meet = (a, b) =>
              Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5,
            onCircle = (a, e) => {
              const c = e.getBoundingClientRect(),
                x = c.left + c.width / 2,
                y = c.top + c.height / 2;
              return (
                Math.hypot(Math.max(a.left - x, 0, x - a.right), Math.max(a.top - y, 0, y - a.bottom)) < c.width / 2
              );
            };
          for (const extra of [-2, -1, 0, 1])
            SPREADS.forEach((amts, k) => {
              const n = blank();
              n.settings.cur = "USD";
              n.accounts = [{ id: "a", name: "Bank", currency: "USD", opening: 9000, type: "bank" }];
              if (extra < 0)
                n.cats
                  .filter(c => c.kind === "out")
                  .slice(0, -extra)
                  .forEach(c => (c.hidden = true));
              for (let i = 0; i < extra; i++)
                n.cats.push({ id: "x" + i, name: EXTRA[i], e: "", c: PALETTE[i], i: "category", kind: "out" });
              n.txns = !amts
                ? []
                : n.cats
                    .filter(c => c.kind === "out" && !c.hidden)
                    .map((c, i) => ({ id: "t" + i, type: "expense", amount: amts[i], account: "a", cat: c.id }))
                    .filter(t => t.amount > 0)
                    .map(t => ({ ...t, date: today(), note: "" }));
              S = migrate(n);
              commit();
              closeSheet();
              V.screen = "home";
              render();
              const tiles = [...document.querySelectorAll("#app .rt")],
                tag = tiles.length + " categories, spending " + (amts ? "spread " + k : "none"),
                named = tiles.filter(t => t.querySelector(".cn"));
              if (named.length !== tiles.length) {
                out.push(tag + ": names on " + named.length + " of " + tiles.length);
                return;
              }
              for (const t of tiles) {
                const nm = t.querySelector(".cn"),
                  b = box(nm),
                  tb = t.getBoundingClientRect();
                if (nm.scrollWidth > nm.clientWidth || b.left < tb.left - 0.5 || b.right > tb.right + 0.5)
                  out.push(tag + ": " + nm.textContent + " cut");
                /* nothing drawn below the tile's edge, where the button cuts it off (button{overflow:hidden}): a name's
                   glyphs, descenders too; a %'s line less its bottom fifth, which is empty (digits and % have no
                   descenders) */
                for (const e of [nm, t.querySelector(".cp")])
                  if (e && e.textContent) {
                    const room = e === nm ? 0.5 : 0.2 * parseFloat(getComputedStyle(e).fontSize),
                      over = box(e).bottom - tb.bottom;
                    if (over > room)
                      out.push(
                        tag + ": " + e.textContent + " cut off at the tile's bottom by " + over.toFixed(1) + "px"
                      );
                  }
                for (const o of tiles)
                  if (o !== t)
                    for (const e of o.querySelectorAll(".ci, .cn, .cp"))
                      if (e.textContent !== "" || e.classList.contains("ci"))
                        for (const mine of [nm, t.querySelector(".cp")])
                          if (
                            mine &&
                            mine.textContent &&
                            (e.classList.contains("ci") ? onCircle(box(mine), e) : meet(box(mine), box(e)))
                          )
                            out.push(tag + ": " + mine.textContent + " touches " + (e.textContent || "an icon"));
              }
            });
          return out;
        },
        [SPREADS, EXTRA]
      );
      ok(
        !bad.length,
        w +
          "px, text ×" +
          s +
          ": names show, whole and clear" +
          (bad.length ? ": " + bad.slice(0, 6).join(" | ") + (bad.length > 6 ? " | … " + bad.length : "") : "")
      );
      ok(!errors.length, w + "px, text ×" + s + ": no page errors " + errors.slice(0, 2).join(" | "));
      await ctx.close();
    }
  await browser.close();
  console.log(fails ? fails + " FAILED" : "all passed");
  process.exit(fails ? 1 : 0);
})();
