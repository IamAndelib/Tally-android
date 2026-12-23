// Home's ring keeps its category names with ordinary spending (issue #85): the starting categories, a few more or
// fewer, one with a long name of its own, on common phone widths and text sizes, in English and the languages with the
// longest names, under many spreads of spending. The page itself is measured: every name inside its tile, whole unless
// it is wider than the tile (then it ends in "…" and the tile's label still says it all), clear of the other tiles'
// icons, names and %, and no leader line through a name or %.
// SUITE_PART=<k>/<n> runs one part of n, so n processes side by side cover all of it.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
/* the starting categories less two or one, as they are, and with one more: a short name, or one too long for any tile;
   then with one under More, which gets a tile of its own, spending included */
const CASES = [
  { hide: 2 },
  { hide: 1 },
  {},
  { add: "Coffee" },
  { add: "School fees and uniforms" },
  { add: "Vet", off: true },
];
/* English with every spread; the languages whose starting names are the longest with a few */
const LANGS = [["en"], ["el", "id", "es", "de", "fr", "pt-BR"]];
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
  const browser = await chromium.launch(launchOptions),
    [part, parts] = (process.env.SUITE_PART || "1/1").split("/").map(Number);
  let turn = 0;
  for (const lang of LANGS.flat())
    for (const w of [360, 384, 393, 412])
      for (const s of [1, 1.15, 1.3]) {
        if (turn++ % parts !== part - 1) continue;
        const ctx = await browser.newContext({
          uiLang: lang,
          viewport: { width: w, height: 800 },
          isMobile: true,
          hasTouch: true,
        });
        /* the phone's own locale too, for its numbers ("26 %" in German, French) */
        await ctx.addInitScript(
          ([sc, lc]) => {
            window.Android = { fontScale: () => sc, getLocale: () => lc, ready() {}, permsIntro: () => false };
          },
          [s, lang]
        );
        const page = await ctx.newPage();
        const errors = [];
        page.on("pageerror", e => errors.push(e.message));
        await page.goto(appUrl);
        const spreads = lang === "en" ? SPREADS : SPREADS.slice(0, 5);
        const bad = await page.evaluate(
          ([SPREADS, CASES]) => {
            /* what is drawn: a name's glyphs (descenders too), a %'s line (digits have none: the glyph box below them is
             empty), an icon's circle */
            const out = [],
              box = e => {
                /* a %'s line, and a name cut to "…" (the range would measure the whole text) */
                if (e.classList.contains("cp") || e.scrollWidth > e.clientWidth) return e.getBoundingClientRect();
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
            for (const cs of CASES)
              SPREADS.forEach((amts, k) => {
                const n = blank();
                n.settings.cur = "USD";
                n.accounts = [{ id: "a", name: "Bank", currency: "USD", opening: 9000, type: "bank" }];
                if (cs.hide)
                  n.cats
                    .filter(c => c.kind === "out")
                    .slice(0, cs.hide)
                    .forEach(c => (c.hidden = true));
                if (cs.add)
                  n.cats.push({
                    id: "x",
                    name: cs.add,
                    e: "",
                    c: PALETTE[3],
                    i: "category",
                    kind: "out",
                    ...(cs.off ? { home: false } : {}),
                  });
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
                  tag =
                    tiles.length +
                    " categories" +
                    (cs.add ? " with " + cs.add : "") +
                    (cs.off ? " under More" : "") +
                    ", spending " +
                    (amts ? "spread " + k : "none"),
                  named = tiles.filter(t => t.querySelector(".cn:not([hidden])"));
                if (named.length !== tiles.length) {
                  out.push(tag + ": names on " + named.length + " of " + tiles.length);
                  return;
                }
                for (const t of tiles) {
                  const nm = t.querySelector(".cn"),
                    b = box(nm),
                    tb = t.getBoundingClientRect();
                  if (b.left < tb.left - 0.5 || b.right > tb.right + 0.5)
                    out.push(tag + ": " + nm.textContent + " outside");
                  /* cut only when wider than the tile can hold, and then with "…" */
                  if (
                    nm.scrollWidth > nm.clientWidth &&
                    (getComputedStyle(nm).textOverflow !== "ellipsis" || nm.scrollWidth < tb.width * 0.92 - 1)
                  )
                    out.push(tag + ": " + nm.textContent + " cut, though it fits, or without …");
                  if (!(t.getAttribute("aria-label") || "").includes(nm.textContent))
                    out.push(tag + ": the label doesn't say " + nm.textContent);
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
                /* a leader line stops before the words: no point of it within a pixel of a name or % */
                const svg = document.querySelector("#app .leaders"),
                  words = tiles
                    .flatMap(t => [...t.querySelectorAll(".cn, .cp")])
                    .filter(e => e.textContent)
                    .map(e => [e.textContent, box(e)]);
                /* and is there: one per tile with a share, from its slice */
                const shares = tiles.filter(t => t.querySelector(".cp").textContent).length,
                  drawn = svg ? svg.querySelectorAll("line").length : 0;
                if (drawn !== shares) out.push(tag + ": " + drawn + " lines for " + shares + " slices");
                if (svg) {
                  const o = svg.getBoundingClientRect();
                  for (const ln of svg.querySelectorAll("line")) {
                    const [x1, y1, x2, y2] = ["x1", "y1", "x2", "y2"].map(a => +ln.getAttribute(a));
                    for (const [txt, r] of words)
                      for (let q = 0; q <= 1; q += 0.005) {
                        const x = o.left + x1 + (x2 - x1) * q,
                          y = o.top + y1 + (y2 - y1) * q;
                        if (x > r.left - 1 && x < r.right + 1 && y > r.top - 1 && y < r.bottom + 1) {
                          out.push(tag + ": a line crosses " + txt);
                          break;
                        }
                      }
                  }
                }
              });
            return out;
          },
          [spreads, CASES]
        );
        ok(
          !bad.length,
          lang +
            ", " +
            w +
            "px, text ×" +
            s +
            ": names show, clear of each other and of the lines" +
            (bad.length ? ": " + bad.slice(0, 6).join(" | ") + (bad.length > 6 ? " | … " + bad.length : "") : "")
        );
        ok(!errors.length, lang + ", " + w + "px, text ×" + s + ": no page errors " + errors.slice(0, 2).join(" | "));
        await ctx.close();
      }
  await browser.close();
  console.log(fails ? fails + " FAILED" : "all passed");
  process.exit(fails ? 1 : 0);
})();
