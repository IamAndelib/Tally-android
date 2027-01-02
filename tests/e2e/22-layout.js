// Layout across screen sizes and text sizes: every screen, sheet and dialog is opened with realistic data on a range
// of mainstream phones (small to large, 16:9 to 21:9), foldables and tablets (portrait and landscape) and a phone in
// landscape, at the normal and the largest supported text size. Each state is checked for anything that spills off
// the screen, text cut off without an ellipsis, controls overlapping each other, tap targets that are too small and
// sheets taller than the screen. Screenshots of every state go to tests/e2e/output/22-layout/ for review.
//
// LAYOUT_FULL=1 runs every size with every text scale (the default is a smaller matrix that still covers the edges);
// LAYOUT_ONLY=<device ids> runs only those sizes. Then the languages with the longest words (German, Russian) and
// Chinese run on the tightest sizes; LAYOUT_LANGS=<codes> picks others (en-XA: accented English a third longer).
// SUITE_PART=<k>/<n> runs one part of n, so n processes side by side cover all of it: the last part is the checks after
// the sizes, the others share the sizes (the ones the Charges label's check needs are all in the first).
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
const OUT = outDir("22-layout");
/* a screenshot only of a state with a problem (thousands of states otherwise; LAYOUT_SHOTS=1 keeps every one) */
const ALL_SHOTS = !!process.env.LAYOUT_SHOTS;
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};

/* CSS px sizes of mainstream devices */
const DEVICES = [
  { id: "small-16x9", w: 320, h: 640 }, // small phone, or a 360 px phone at the largest display size
  { id: "compact-16x9", w: 360, h: 640 },
  { id: "phone-20x9", w: 360, h: 800 },
  { id: "galaxy-s", w: 360, h: 780 }, // Galaxy S2x, the most sold Android phones
  { id: "galaxy-a", w: 384, h: 854 }, // Galaxy A and Ultra
  { id: "pixel", w: 393, h: 852 },
  { id: "large-phone", w: 412, h: 915 },
  { id: "max-phone", w: 430, h: 932 },
  { id: "small-landscape", w: 640, h: 360 }, // phones held sideways
  { id: "phone-landscape", w: 800, h: 360 },
  { id: "large-landscape", w: 932, h: 430 },
  { id: "foldable", w: 673, h: 841 },
  { id: "foldable-landscape", w: 841, h: 673 },
  { id: "tablet-portrait", w: 800, h: 1280 },
  { id: "tablet-landscape", w: 1280, h: 800 },
];
const SCALES = [1, 1.3];
const FULL = !!process.env.LAYOUT_FULL,
  ONLY = (process.env.LAYOUT_ONLY || "").split(",").filter(Boolean); // e.g. LAYOUT_ONLY=small-16x9,pixel
/* LAYOUT_SIZES=<w>x<h>,…: those window sizes instead (a sweep across the widths where the layout changes) */
const SIZES = (process.env.LAYOUT_SIZES || "")
  .split(",")
  .filter(Boolean)
  .map(x => {
    const [win, scr] = x.split("s"), // <w>x<h>s<screen w>x<screen h>: a window smaller than its screen (split screen)
      [w, h] = win.split("x").map(Number),
      [sw, sh] = (scr || win).split("x").map(Number);
    return { id: x, w, h, sw, sh };
  });
const matrix = (SIZES.length ? SIZES : DEVICES.filter(d => !ONLY.length || ONLY.includes(d.id))).flatMap(d =>
  SCALES.filter(
    s =>
      FULL ||
      s === 1 ||
      SIZES.length ||
      ["small-16x9", "phone-20x9", "phone-landscape", "large-landscape", "tablet-portrait"].includes(d.id)
  ).map(s => ({ ...d, s }))
);

/* other languages, on the sizes where room is tightest; the locale writes numbers and dates as that phone would */
const LANG_LOCALE = { de: "de-DE", ru: "ru-RU", "zh-Hans": "zh-CN", es: "es-ES", "pt-BR": "pt-BR", fr: "fr-FR" };
Object.assign(LANG_LOCALE, { id: "id-ID", tr: "tr-TR", el: "el-GR", "en-XA": "en-US" });
const LANGS = (process.env.LAYOUT_LANGS || "de,ru,zh-Hans").split(",").filter(Boolean);
const runs = matrix
  .map(d => ({ ...d, lang: "en" }))
  .concat(
    (ONLY.length || SIZES.length) && !process.env.LAYOUT_LANGS
      ? []
      : LANGS.flatMap(lang =>
          DEVICES.filter(d => ["small-16x9", "phone-landscape"].includes(d.id)).map(d => ({
            ...d,
            s: d.id === "small-16x9" ? 1.3 : 1,
            lang,
          }))
        )
  );
/* accented English a third longer, to find text that's cut or doesn't wrap (Android's own en-XA idea) */
function pseudo() {
  const flat = (o, p = "") =>
    Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? flat(v, p + k + ".") : [[p + k, v]]));
  const A = [..."àƀçđéƒĝĥîĵķļɱñöþǫŕšţûṽŵẋýžÀßÇĐÉƑĜĤÎĴĶĻṀÑÖÞǪŔŠŢÛṼŴẊÝŽ"],
    L = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const tr = t =>
    t
      .split(/(\{\{\w+\}\})/)
      .map((q, i) => (i % 2 ? q : [...q].map(c => (L.includes(c) ? A[L.indexOf(c)] : c)).join("")))
      .join("") + " ·".repeat(Math.ceil(t.length / 6));
  const en = JSON.parse(require("fs").readFileSync(require("path").join(__dirname, "../../l10n/web/en.json"), "utf8"));
  return JSON.stringify(Object.fromEntries(flat(en).map(([k, v]) => [k, tr(v)])));
}
/* a notebook as a real user might have it: several accounts and currencies, a day of spending, loans, an asset */
function sampleState(t, nCats) {
  const ago = n => {
    const d = new Date(t + "T12:00:00");
    d.setDate(d.getDate() - n);
    return d.toISOString().slice(0, 10);
  };
  const ahead = n => ago(-n);
  const tx = [];
  let n = 0;
  const add = (date, type, amount, account, extra) =>
    tx.push(Object.assign({ id: "t" + ++n, ts: 1000 + n, date, type, amount, account, note: "" }, extra));
  const spend = [
    ["groceries", 46.2],
    ["food", 18.5],
    ["transport", 3.25],
    ["bills", 120],
    ["shopping", 59.99],
    ["fun", 24],
    ["health", 12.4],
  ];
  for (let d = 0; d < 40; d++)
    spend.forEach(([cat, a], i) => (d + i) % 3 === 0 && add(ago(d), "expense", a, i % 2 ? "c" : "b", { cat }));
  add(ago(1), "income", 2450, "b", { cat: "income" });
  add(ago(2), "transfer", 200, "b", { to: "c" });
  /* today's transfer with a charge: Home's ring shows its grey part and the Charges label (docs/specs/charges.md) */
  add(ago(0), "transfer", 80, "b", { to: "k", feeId: "t" + (n + 2) });
  add(ago(0), "expense", 1.5, "b", { cat: "other", feeOf: "t" + n });
  add(ago(5), "loan", 300, "c", {
    dir: "out",
    loan: "L1",
    principal: true,
    due: ago(1),
    note: "Lent for the trip, back by Friday if the pay arrives in time",
  });
  add(ago(4), "adjust", -12.5, "c", { note: "Counted the drawer again and found the coins from the jar missing" });
  add(ago(3), "loan", 1000, "c", { dir: "out", loan: "L1", principal: true, due: ahead(5) });
  add(ago(8), "loan", 2500, "s", { dir: "in", loan: "L2", principal: true, due: ahead(20) });
  /* balance fixes entries were taken out of (fixes.js), every balance as it was: the noted fix above started at
     −31.00 and the day before's 18.50 lunch came out of it (its opened row's line), and one at 0 that a 24.00 outing
     fully explains (dim, "Fully explained") */
  const link = (fix, date, cat, was) => {
    const e = tx.find(x => x.date === date && x.cat === cat && x.account === "c");
    Object.assign(fix, { was });
    Object.assign(e, { fromFix: fix.id, fixAmt: e.amount });
  };
  link(
    tx.find(x => x.type === "adjust"),
    ago(5),
    "food",
    -31
  );
  add(ago(7), "adjust", 0, "c");
  link(tx[tx.length - 1], ago(10), "fun", -24);
  /* the line a deleted account's entries left when they moved here (moveAccount) */
  add(ago(6), "adjust", 0, "b", { movedFrom: "Shared household wallet", moved: 128, came: 12480.75 });
  const cats = [];
  for (let i = 0; i < nCats - 12; i++)
    cats.push({
      id: "x" + i,
      name: [
        "Coffee",
        "Pets",
        "Travel and holidays", // a long name of the user's own: Home's ring shows it whole or no names (ringNames)
        "Gym",
        "Books",
        "Phone",
        "Internet",
        "Kids",
        "Taxes",
        "Repairs",
        "Gifts",
        "Charity",
      ][i],
      i: "star",
      c: "#5b6cff",
      kind: "out",
    });
  return {
    v: 6,
    settings: { cur: "USD", week: 1, clock: "24", lastCheck: t },
    accounts: [
      { id: "b", name: "Everyday account", type: "bank", currency: "USD", opening: 3200 },
      { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 240 },
      { id: "k", name: "Credit card", type: "card", currency: "USD", opening: -350 },
      { id: "s", name: "Savings abroad", type: "savings", currency: "EUR", opening: 12000 },
    ],
    cats: nCats > 12 ? undefined : undefined,
    extraCats: cats,
    txns: tx,
    loans: [
      {
        id: "L1",
        kind: "lend",
        person: "Alexandra Johnson-Smith",
        account: "c",
        date: ago(5),
        note: "",
        status: "open",
      },
      { id: "L2", kind: "borrow", person: "Sam", account: "s", date: ago(8), note: "", status: "open" },
    ],
    assets: [
      { id: "a1", name: "Laptop", i: "laptop", c: "#5b6cff", value: 1400, currency: "USD", asOf: ago(200) },
      /* the longest a quantity gets: 8 decimals, a 12-letter unit, a price with every decimal */
      {
        id: "a2",
        name: "Grandmother's silver coins",
        i: "diamond",
        c: "#c98500",
        currency: "USD",
        qty: 12345.67890123,
        unit: "troy ounces",
        price: 0.24999999,
        value: 3086.42,
        asOf: t,
      },
    ],
  };
}

/* a notebook with one entry of each kind whose opened row shows long figures (the figure check): a purchase and a
   transfer with charges, a cross-currency transfer, a borrow with charges on top and a payment, a lend paid back with
   an extra, a fix two receipts were taken out of, a fully explained fix, a plain fix, and a fix in taka (BDT 2,443.00
   before, BDT 2,000.00 after) */
function figureState(t) {
  const ago = n => {
    const d = new Date(t + "T12:00:00");
    d.setDate(d.getDate() - n);
    return d.toISOString().slice(0, 10);
  };
  let n = 0;
  const x = (id, days, type, amount, account, extra) =>
    Object.assign({ id, ts: 1000 + ++n, date: ago(days), type, amount, account, note: "" }, extra);
  return {
    v: 8,
    settings: { cur: "USD", week: 1, clock: "24", lastCheck: t },
    accounts: [
      { id: "b", name: "Everyday", type: "bank", currency: "USD", opening: 1890.4 },
      { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 196.5 },
      { id: "k", name: "Credit card", type: "card", currency: "USD", opening: -1100.6 },
      { id: "s", name: "Savings", type: "savings", currency: "EUR", opening: 4200 },
      { id: "d", name: "Wallet", type: "cash", currency: "BDT", opening: 2563 },
    ],
    loans: [
      { id: "L1", kind: "borrow", person: "Maya", account: "b", date: ago(20), note: "", status: "open" },
      { id: "L2", kind: "lend", person: "Sam", account: "c", date: ago(5), note: "", status: "open" },
    ],
    assets: [],
    txns: [
      x("XP", 0, "expense", 120, "b", { cat: "shopping", payee: "Electronics Hub", feeId: "XPF" }),
      x("XPF", 0, "expense", 3.5, "b", { cat: "fees", feeOf: "XP" }),
      x("TR", 1, "transfer", 300, "b", { to: "c", feeId: "TRF" }),
      x("TRF", 1, "expense", 2.5, "b", { cat: "fees", feeOf: "TR" }),
      x("L1A", 4, "expense", 12.5, "c", { cat: "health", payee: "Sunrise Pharmacy", fromFix: "FX", fixAmt: 12.5 }),
      x("L1B", 3, "expense", 11.25, "c", {
        cat: "food",
        payee: "Noodle Bar",
        note: "Lunch",
        fromFix: "FX",
        fixAmt: 11.25,
      }),
      x("FX", 2, "adjust", -36.25, "c", { was: -60 }),
      x("L2A", 6, "expense", 20, "k", { cat: "transport", note: "Taxi", fromFix: "FX0", fixAmt: 20 }),
      x("FX0", 5, "adjust", 0, "k", { was: -20 }),
      x("FXP", 9, "adjust", 42.1, "b"),
      x("INC", 16, "income", 3250, "b", { cat: "income", payee: "Northwind Ltd" }),
      x("TRX", 12, "transfer", 650, "k", { to: "s", toAmount: 600 }),
      x("D1", 20, "loan", 400, "b", { dir: "in", loan: "L1", principal: true, due: ago(-13), onTop: 30 }),
      x("D2", 9, "loan", 200, "b", { dir: "in", loan: "L1", principal: true, due: ago(-44) }),
      x("P1", 3, "loan", 250, "b", { dir: "out", loan: "L1", feeId: "P1F" }),
      x("P1F", 3, "expense", 1.5, "b", { cat: "fees", feeOf: "P1" }),
      x("D3", 5, "loan", 50, "c", { dir: "out", loan: "L2", principal: true, due: ago(-11) }),
      x("P2", 1, "loan", 30, "c", { dir: "in", loan: "L2", feeId: "P2F" }),
      x("P2F", 1, "income", 5, "c", { cat: "income", feeOf: "P2" }),
      x("H", 4, "expense", 120, "d", { cat: "health", fromFix: "F", fixAmt: 120 }),
      x("F", 1, "adjust", -443, "d", {
        was: -563,
        /* set in two saves that day (fixFold): its receipt lists each with its time */
        steps: [
          { ts: Date.parse(ago(1) + "T14:06:00"), amount: -500 },
          { ts: Date.parse(ago(1) + "T18:30:00"), amount: -63 },
        ],
      }),
      /* the record of a deleted account's entries moved here (moveAccount) */
      x("MV", 10, "adjust", 0, "b", { movedFrom: "Shared household wallet", moved: 128, came: 12480.75 }),
    ],
  };
}

/* runs in the page: Home's ring names (ringHTML). Every tile shows its name or none does; a name shown is whole, or,
   too long for its tile, fills its line and ends in "…" (data-cut); inside its tile and clear of every other tile's
   icon and name; every tile's label names its category either way */
function ringNames() {
  const tiles = [...document.querySelectorAll("#ring .rt")],
    out = [],
    text = e => {
      if (e.hasAttribute("data-cut")) return e.getBoundingClientRect(); // its line: the range would measure it all
      const r = document.createRange();
      r.selectNodeContents(e);
      return r.getBoundingClientRect();
    },
    meet = (a, b) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
  const named = tiles.filter(
    t => t.querySelector(".cn") && getComputedStyle(t.querySelector(".cn")).display !== "none"
  );
  if (named.length && named.length < tiles.length)
    out.push("names on " + named.length + " of " + tiles.length + " tiles");
  if (document.querySelector("#ring .cn[hidden]"))
    out.push("names measured too narrow: hidden once laid out (fitFigures)");
  for (const t of tiles) {
    const c = cat(t.dataset.v),
      id = catName(c);
    if (!(t.getAttribute("aria-label") || "").includes(catName(c))) out.push(id + ": its label doesn't name it");
    const n = named.includes(t) && t.querySelector(".cn");
    if (!n) continue;
    const b = text(n),
      tb = t.getBoundingClientRect();
    if (n.textContent !== catName(c)) out.push(id + ": name shown as '" + n.textContent + "'");
    const cut = n.hasAttribute("data-cut");
    if (
      n.scrollWidth > n.clientWidth &&
      cut &&
      (getComputedStyle(n).textOverflow !== "ellipsis" || n.clientWidth < tb.width * 0.92 - 1)
    )
      out.push(id + ": cut, but not to a whole line ending in …");
    if (
      (n.scrollWidth > n.clientWidth && !cut) ||
      b.left < tb.left - 0.5 ||
      b.right > tb.right + 0.5 ||
      b.bottom > tb.bottom + 0.5
    )
      out.push(id + ": name cut (" + Math.round(b.width) + " px in " + n.clientWidth + ")");
    for (const o of tiles)
      if (o !== t)
        for (const e of o.querySelectorAll(".ci, .cn"))
          if (
            getComputedStyle(e).display !== "none" &&
            meet(b, e.classList.contains("ci") ? e.getBoundingClientRect() : text(e))
          )
            out.push(
              id + ": name over " + catName(cat(o.dataset.v)) + "'s " + (e.classList.contains("ci") ? "icon" : "name")
            );
  }
  return { named: named.length > 0, out };
}

/* whatever slides or fades in is in its place (History's Filters row coming back on a phone held sideways): on a busy
   machine it starts late, and a look half-way finds it under the bar. Endless ones (a spinner) aren't waited for */
const settled = () =>
  Promise.race([
    Promise.all(
      document
        .getAnimations()
        .filter(a => a.effect && Number.isFinite(a.effect.getComputedTiming().endTime))
        .map(a => a.finished.catch(() => {}))
    ),
    new Promise(r => setTimeout(r, 2000)),
  ]).then(() => {});
/* runs in the page: problems with the layer on top (dialog, sheet2, sheet or the screen) */
function inspect() {
  const vw = innerWidth,
    vh = innerHeight,
    out = [];
  const layer =
    [...document.querySelectorAll("#pop > *, #sheet2 > *, #sheet > *")]
      .filter(e => e.offsetParent || e.getClientRects().length)
      .pop() || document.getElementById("app");
  const vis = e => {
    const s = getComputedStyle(e);
    if (s.visibility === "hidden" || s.display === "none" || +s.opacity === 0) return false;
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const name = e =>
    (e.id
      ? "#" + e.id
      : e.tagName.toLowerCase() +
        (e.className && typeof e.className === "string" ? "." + e.className.trim().split(/\s+/).join(".") : "")) +
    (e.dataset && e.dataset.act ? "[" + e.dataset.act + (e.dataset.v ? "=" + e.dataset.v : "") + "]" : "");
  // 1. the page never scrolls sideways
  if (document.documentElement.scrollWidth > vw + 1)
    out.push("page scrolls sideways: " + document.documentElement.scrollWidth + " > " + vw);
  // 2. text cut off: a text element wider/taller than its box, without an ellipsis, in a box that hides overflow
  const all = [...layer.querySelectorAll("*")].filter(vis);
  for (const e of all) {
    const s = getComputedStyle(e);
    const own = [...e.childNodes].some(c => c.nodeType === 3 && c.textContent.trim());
    if (!own) continue;
    const scrolls = /auto|scroll/.test(s.overflowX);
    if (
      e.scrollWidth > e.clientWidth + 1 &&
      s.overflowX !== "visible" &&
      !scrolls &&
      s.textOverflow !== "ellipsis" &&
      e.clientWidth > 0
    )
      out.push(
        "text cut off (width) " +
          name(e) +
          " '" +
          e.textContent.trim().slice(0, 30) +
          "' " +
          e.scrollWidth +
          ">" +
          e.clientWidth
      );
    if (
      e.scrollHeight > e.clientHeight + 2 &&
      s.overflowY === "hidden" &&
      !/-webkit-box/.test(s.display) &&
      /* lines clamped on purpose end in "…" (newer Chrome computes their -webkit-box as flow-root): an entry's title
         (.tx.en .d, two lines; .list.tight .tx.en .d and .tx.en.stacked .d, three) and a tile's name (.cat .cn, two) */
      !(s.webkitLineClamp && s.webkitLineClamp !== "none") &&
      e.clientHeight > 0 &&
      s.whiteSpace !== "nowrap"
    )
      out.push(
        "text cut off (height) " +
          name(e) +
          " '" +
          e.textContent.trim().slice(0, 30) +
          "' " +
          e.scrollHeight +
          ">" +
          e.clientHeight
      );
    // text past the screen edge (not inside something that scrolls sideways), as far as no box around it clips it
    const r = document.createRange();
    r.selectNodeContents(e);
    const b = s.overflowX === "visible" ? r.getBoundingClientRect() : e.getBoundingClientRect(); // clipped: its box
    let sc = e.parentElement,
      inScroller = false,
      left = b.left,
      right = b.right;
    while (sc && sc !== document.body) {
      const o = getComputedStyle(sc).overflowX;
      if (/auto|scroll/.test(o)) inScroller = true;
      else if (o !== "visible") {
        const c = sc.getBoundingClientRect();
        left = Math.max(left, c.left);
        right = Math.min(right, c.right);
      }
      sc = sc.parentElement;
    }
    if (!inScroller && (right > vw + 1 || left < -1))
      out.push("text off screen " + name(e) + " '" + e.textContent.trim().slice(0, 30) + "'");
  }
  // 7. text too small to read (the smallest size per state is reported once)
  let tiny = null;
  for (const e of all) {
    if (![...e.childNodes].some(c => c.nodeType === 3 && c.textContent.trim())) continue;
    const px = parseFloat(getComputedStyle(e).fontSize);
    if (px < (e.matches(".rt .cn, .rt .cp, .rchg *") ? 9 : 10) && (!tiny || px < tiny[0])) tiny = [px, e]; // ring names: see ringHTML
  }
  if (tiny)
    out.push(
      "text too small " +
        tiny[0].toFixed(1) +
        "px " +
        name(tiny[1]) +
        " '" +
        tiny[1].textContent.trim().slice(0, 20) +
        "'"
    );
  // 9. a category name cut (Home's ring too, full or not: there only one too long for its tile, to "…": ringNames)
  for (const e of layer.querySelectorAll(".cat .cn:not([data-cut])")) {
    if (vis(e) && e.scrollWidth > e.clientWidth + 1) out.push("name cut " + name(e) + " '" + e.textContent + "'");
  }
  // 2b. Home's balance bar: every figure and code lies wholly inside the bar, the codes in one column, the figures
  //     right-aligned in the other; a row of chips that scrolls fades at its edge
  for (const bar of layer.querySelectorAll(".balbar")) {
    if (!vis(bar)) continue;
    const bt = bar.querySelector(".bt"),
      br = bar.getBoundingClientRect();
    if (bt.scrollWidth > bt.clientWidth + 1) out.push("balance bar figures wider than their box");
    for (const e of bar.querySelectorAll("b, .bcc, .bcap, .l")) {
      const r = e.getBoundingClientRect();
      if (r.left < br.left - 0.5 || r.right > br.right + 0.5)
        out.push("balance bar text outside the bar: " + e.textContent);
    }
    const fig = [...bar.querySelectorAll("b")].map(e => Math.round(e.getBoundingClientRect().right));
    if (new Set(fig).size > 1) out.push("balance bar figures not right-aligned " + fig);
    const lr = bar.querySelector(".l").getBoundingClientRect();
    for (const e of bt.children) {
      const r = e.getBoundingClientRect();
      if (r.width && r.top < lr.bottom - 1 && r.left < lr.right - 1) out.push("balance bar block overlaps its label");
    }
  }
  for (const st of layer.querySelectorAll(".strip"))
    if (
      vis(st) &&
      st.scrollWidth > st.clientWidth + 1 &&
      st.scrollLeft + st.clientWidth < st.scrollWidth - 2 &&
      !st.classList.contains("fade")
    )
      out.push("the scrolling chip row does not fade");
  // 3. controls overlapping, 4. tap targets too small
  /* what History holds at the top while the entries scroll under it: its bar, the Filters row (sideways only once it
     has come back) and the month headings (docs/specs/history-archive.md, A); Settings' bar and section headings (D) */
  const pinned = e =>
    !!e.closest(".hpin, .hsec.pin > .hmon, .ssec > .sec") &&
    !(document.body.classList.contains("land") && e.closest(".hhd:not(.back)"));
  const ctl = all.filter(
    e =>
      e.matches("button, input, select, textarea, a[href], [role=switch]") &&
      !e.closest(".ring, .wheel, .cal, .smchart, .sm, .strip")
  );
  const rects = ctl
    .map(e => [e, e.getBoundingClientRect()])
    .filter(([, r]) => r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw);
  for (let i = 0; i < rects.length; i++) {
    const [a, ra] = rects[i];
    if (ra.width < 32 || ra.height < 32) {
      // (a suggestion chip's tap area reaches past its short name: 24 and 44 measure that)
      if (!a.matches("input[type=search], .x, .chip, a, .nchip-pick"))
        out.push("small target " + name(a) + " " + Math.round(ra.width) + "x" + Math.round(ra.height));
    }
    for (let j = i + 1; j < rects.length; j++) {
      const [b, rb] = rects[j];
      if (a.contains(b) || b.contains(a)) continue;
      // the calculator keypad slides over the form on purpose (the form scrolls above it)
      if (!!a.closest(".calc") !== !!b.closest(".calc")) continue;
      // and a sheet's sticky foot (Filters, the chooser of what is on Home) over what scrolls up behind it
      if (!!a.closest(".hfs-foot") !== !!b.closest(".hfs-foot")) continue;
      // so do the period arrows over the label's padding (on top of it, each keeping its 48px)
      if (a.closest(".pnav") && b.closest(".pnav")) continue;
      // the selection's bar at the bottom over the rows that scroll behind it (3c: the last one can clear it)
      if (!!a.closest(".selbar") !== !!b.closest(".selbar")) continue;
      // and History's pinned block over the entries that scroll under it
      if (pinned(a) !== pinned(b)) continue;
      const x = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left),
        y = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (x > 2 && y > 2) out.push("overlap " + name(a) + " / " + name(b));
    }
  }
  // 3b. every control in a top bar (the selection bar too) lies wholly within the window's width: a long title must
  //     wrap, never push a button off the edge. Measured against the window itself (__winW), not innerWidth: on a
  //     phone, content wider than the window widens the page (innerWidth and scrollWidth grow together), so check 1
  //     doesn't see it; check 11 skips a control whose middle is past the edge, and an icon has no text to be off screen
  const winW = window.__winW || vw;
  for (const e of layer.querySelectorAll(".appbar button, .appbar input, .appbar a[href]")) {
    if (!vis(e)) continue;
    const r = e.getBoundingClientRect();
    if (r.right > winW + 1 || r.left < -1)
      out.push("bar control off screen " + name(e) + " " + Math.round(r.left) + "–" + Math.round(r.right));
  }
  // 3c. the selection's bar never hides the last rows for good: the page leaves room for all of it at its end
  const selb = layer.id === "app" && layer.querySelector(".selbar");
  if (selb && parseFloat(getComputedStyle(document.querySelector("main")).paddingBottom) < selb.offsetHeight)
    out.push("no room to scroll the last row clear of the selection's bar");
  // 11. every control in view can be tapped: nothing lies on top of its middle (a bar, a scrim, another layer). One
  //     only partly in view (under the bottom bar, past its panel's edge, behind the keypad) is reached by scrolling.
  const nav = layer.id === "app" && document.querySelector("#nav"),
    navTop = nav && nav.getClientRects().length ? nav.getBoundingClientRect().top : vh;
  for (const [e, r] of rects) {
    if (e.disabled || e.closest(".calc")) continue;
    const cx = r.left + r.width / 2,
      cy = r.top + r.height / 2;
    if (cx < 0 || cx > vw || cy < 0 || cy > Math.min(vh, navTop)) continue;
    let sc = e.parentElement,
      clipped = false;
    while (sc && sc !== document.body) {
      if (/auto|scroll|hidden/.test(getComputedStyle(sc).overflowY)) {
        const c = sc.getBoundingClientRect();
        if (cy < c.top || cy > c.bottom || cx < c.left || cx > c.right) clipped = true;
      }
      sc = sc.parentElement;
    }
    const pad = [...document.querySelectorAll(".calc")].find(vis); // the open one (a form with a card has several)
    if (pad && cy > pad.getBoundingClientRect().top - 1) clipped = true; // (a middle on its edge: half under it)
    const foot = document.querySelector(".hfs-foot");
    if (foot && vis(foot) && !e.closest(".hfs-foot") && cy > foot.getBoundingClientRect().top - 1) clipped = true;
    if (clipped) continue;
    const hit = document.elementFromPoint(cx, cy);
    // (the calculator's caret mirror, its blinking caret too, lies over the amount on purpose: a tap there places the
    // caret)
    // (under the bottom bar: reached by scrolling)
    if (hit && (hit.closest("#nav") || (hit.closest(".selbar") && !e.closest(".selbar")))) continue;
    // (under History's pinned block, scrolled: reached by scrolling back)
    if (scrollY > 0 && hit && pinned(hit) && !pinned(e)) continue;
    if (hit && hit !== e && !e.contains(hit) && !hit.closest('[data-act="calc-pos"]'))
      out.push("can't be tapped " + name(e) + " (under " + name(hit) + ")");
  }
  // 5. ring icons and labels never overlap each other (only checked on the screen itself)
  const tiles =
    layer.id !== "app"
      ? []
      : [...document.querySelectorAll("#app .ring .cat .ci, #app .ring .cat .cn, #app .ring .cat .cp")]
          .filter(e => (vis(e) && e.textContent.trim() !== "") || e.classList.contains("ci"))
          .map(e => {
            const r = document.createRange();
            r.selectNodeContents(e);
            /* a label's visible part: its text, within its own box */
            const b = e.getBoundingClientRect(),
              tr = r.getBoundingClientRect();
            return [
              e,
              e.classList.contains("ci")
                ? b
                : {
                    left: Math.max(b.left, tr.left),
                    right: Math.min(b.right, tr.right),
                    top: tr.top,
                    bottom: tr.bottom,
                  },
            ];
          });
  for (let i = 0; i < tiles.length; i++)
    for (let j = i + 1; j < tiles.length; j++) {
      const [ea, a] = tiles[i],
        [eb, b] = tiles[j];
      if (ea.closest(".cat") === eb.closest(".cat")) continue;
      /* an icon is a circle: a label in the empty corner of its box is clear of it (ringNamesFit) */
      const round = (e, r, o) => {
        if (!e.classList.contains("ci")) return true;
        const x = (r.left + r.right) / 2,
          y = (r.top + r.bottom) / 2;
        return (
          Math.hypot(Math.max(o.left - x, 0, x - o.right), Math.max(o.top - y, 0, y - o.bottom)) <
          (r.right - r.left) / 2
        );
      };
      if (
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2 &&
        round(ea, a, b) &&
        round(eb, b, a)
      )
        out.push(
          "ring overlap " +
            ea.closest(".cat").dataset.v +
            "." +
            ea.className.split(" ")[0] +
            " / " +
            eb.closest(".cat").dataset.v +
            "." +
            eb.className.split(" ")[0]
        );
    }
  // 12. Home's Charges label: wholly in view, outside the donut, clear of every tile's icon, name and %; in the ring's
  //     top right corner, or, where a tile reaches into it, on a line of its own above the ring; 6px under the chips
  const chl = layer.id === "app" && document.querySelector("#ring .rchg"),
    ring0 = document.getElementById("ring");
  if (chl && vis(chl)) {
    const L = chl.getBoundingClientRect(),
      rg = ring0.getBoundingClientRect(),
      dw = ring0.querySelector(".dwrap").getBoundingClientRect(),
      st = document.querySelector("#app .strip");
    if (L.left < 0 || L.right > vw || (document.body.classList.contains("land") && scrollY === 0 && L.top < 0))
      out.push("Charges label off screen");
    const cx = dw.left + dw.width / 2,
      cy = dw.top + dw.height / 2;
    if (
      Math.hypot(Math.max(L.left, Math.min(cx, L.right)) - cx, Math.max(L.top, Math.min(cy, L.bottom)) - cy) <
      dw.width / 2
    )
      out.push("Charges label on the donut");
    for (const [e, b] of tiles)
      if (
        Math.min(b.right, L.right) > Math.max(b.left, L.left) &&
        Math.min(b.bottom, L.bottom) > Math.max(b.top, L.top)
      )
        out.push("Charges label over " + e.closest(".cat").dataset.v + "." + e.className.split(" ")[0]);
    if (Math.abs(rg.right - L.right - 2) > 0.6)
      out.push("Charges label not at the ring's right " + (rg.right - L.right));
    if (chl.classList.contains("up") ? L.bottom > rg.top + 0.5 : Math.abs(L.top - rg.top - 2) > 0.6)
      out.push("Charges label out of its place " + Math.round(L.top - rg.top));
    if (st && Math.abs(L.top - st.getBoundingClientRect().bottom - 6) > 0.6)
      out.push("Charges label not 6px under the chips " + (L.top - st.getBoundingClientRect().bottom));
  }
  if (chl && !vis(chl)) out.push("Charges label left out"); // the grey slice is never shown by its colour alone
  // 8. the amount being typed is never under the calculator keypad, nor scrolled out of its form (a card's field: its
  // row down to the card's bottom, the preview too, where they fit; a row above it may scroll away. Where they don't
  // (two rows at 320 px, 1.3×, the keypad on the first), the row being filled stays whole and the preview goes under)
  const pad = [...document.querySelectorAll(".calc")].find(vis),
    aoRow = document.querySelector(".aorow.calcing"),
    amt = document.querySelector(".amtwrap.calcing") || aoRow;
  if (pad && amt) {
    const card = aoRow && aoRow.closest(".aocard"),
      r = amt.getBoundingClientRect(),
      k = pad.getBoundingClientRect(),
      sc = amt.closest(".p"),
      cb = card ? card.getBoundingClientRect().bottom : r.bottom,
      fits = cb - r.top <= k.top - (sc ? sc.getBoundingClientRect().top : 0) - 8,
      a = card && fits ? { left: r.left, right: r.right, top: r.top, bottom: cb } : r;
    const under =
      Math.min(a.right, k.right) - Math.max(a.left, k.left) > 2 &&
      Math.min(a.bottom, k.bottom) - Math.max(a.top, k.top) > 2;
    if (under || a.top < 0 || a.bottom > vh + 1 || (sc && a.top < sc.getBoundingClientRect().top - 1))
      out.push("amount hidden by the keypad");
  }
  // 9. a phone held sideways: the Home ring is wholly in view
  const ring = document.getElementById("ring");
  if (document.body.classList.contains("land") && ring && layer.id === "app" && scrollY === 0) {
    const r = ring.getBoundingClientRect();
    if (r.top < -1 || r.bottom > vh + 1)
      out.push("ring not wholly in view sideways " + Math.round(r.top) + ".." + Math.round(r.bottom));
    // and centred in the height: the room above and below it about equal
    if (Math.abs(r.top - (vh - r.bottom)) > 8)
      out.push("ring off centre sideways: " + Math.round(r.top) + " above, " + Math.round(vh - r.bottom) + " below");
  }
  // 10. Home's period label shows "Today" whole at the normal text size, even on a phone held sideways
  const pl = layer.id === "app" && document.querySelector(".pnav .plabel > span");
  if (pl && window.__fontScale === 1 && pl.textContent === "Today" && pl.scrollWidth > pl.clientWidth + 1)
    out.push("period label cut: " + pl.scrollWidth + ">" + pl.clientWidth);
  // 7. words wrap rather than being cut ("…") or set smaller: rows, chips, tiles, fields, tabs and buttons (figures may
  //    shrink, Home's ring keeps its names whole or leaves them out, and a very long entry title ends in "…" after
  //    its lines)
  for (const e of layer.querySelectorAll(
    ".tx:not(.en) .d, .tx .s, .tx .an, .chip .chn, .cat:not(.rt) .cn, .fieldbtn > span, .seg > button, .fbtn, .row > .btn, .acc .n > span"
  )) {
    if (!vis(e) || e.closest("[aria-hidden=true]")) continue;
    const t = "'" + e.textContent.trim().slice(0, 30) + "'";
    if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== "visible")
      out.push("words cut " + name(e) + " " + t);
    else if (getComputedStyle(e).webkitLineClamp !== "none" && e.scrollHeight > e.clientHeight + 2)
      out.push("lines cut " + name(e) + " " + t);
    if (e.style.fontSize) out.push("words set smaller " + name(e) + " " + t);
  }
  // 13. History's pinned block (docs/specs/history-archive.md, A), scrolled: the bar at the top, the Filters row under
  //     it (sideways only once it has come back), then the heading of the month in view right under them, unless the
  //     next month's is pushing it up; together under half the window's height. Settings (D) the same: its bar, then
  //     the heading of the section in view, with a thin line under it only while it is held there
  const pin = layer.id === "app" && document.querySelector("#app .hpin");
  if (layer.id === "app" && V.screen === "settings" && scrollY > 0 && !pin) out.push("Settings' bar not pinned");
  if (pin && scrollY > 0) {
    const bar = pin.querySelector(".appbar").getBoundingClientRect(),
      hhd = pin.querySelector(".hhd"),
      land = document.body.classList.contains("land"),
      held = hhd && hhd.querySelector(".hbar") && (!land || hhd.classList.contains("back")),
      hb = held ? hhd.querySelector(".hbar").getBoundingClientRect() : null,
      bottom = land ? (held ? hhd.getBoundingClientRect().bottom : bar.bottom) : pin.getBoundingClientRect().bottom;
    if (Math.abs(bar.top) > 0.5) out.push("pinned bar not at the top " + bar.top);
    if (hb && (hb.top < bar.bottom - 0.5 || hb.top > bar.bottom + 6))
      out.push("pinned Filters row not under the bar " + hb.top);
    const line = e =>
      parseFloat(getComputedStyle(e).borderBottomWidth) > 0 &&
      getComputedStyle(e).borderBottomColor !== "rgba(0, 0, 0, 0)";
    for (const sec of document.querySelectorAll("#app .ssec")) {
      const r = sec.getBoundingClientRect(),
        h = sec.firstElementChild.getBoundingClientRect(),
        held = h.top > r.top + 0.5;
      if (h.bottom <= 0 || h.top >= vh) continue;
      if (held && !line(sec.firstElementChild)) out.push("pinned section heading without its line");
      if (!held && line(sec.firstElementChild)) out.push("a line under a section heading not pinned");
    }
    for (const sec of document.querySelectorAll("#app .hsec.pin, #app .ssec")) {
      const r = sec.getBoundingClientRect();
      if (r.top >= bottom || r.bottom <= bottom) continue; // not the month (section) in view
      const hm = sec.firstElementChild.matches(".sec") ? sec.firstElementChild : sec.querySelector(".hmon"),
        h = hm.getBoundingClientRect();
      if (getComputedStyle(hm).position !== "sticky") {
        // (the headings scroll where the block and one would cover over half the window: say so if they needn't)
        if (bottom + h.height <= vh / 2) out.push("headings not pinned though there is room");
        continue;
      }
      if (Math.abs(h.top - bottom) > 1 && Math.abs(h.bottom - r.bottom) > 1)
        out.push("heading not pinned under the block: " + Math.round(h.top) + " vs " + Math.round(bottom));
      if (Math.abs(h.top - bottom) <= 1 && h.bottom > vh / 2)
        out.push("pinned part over half the window: " + Math.round(h.bottom) + " of " + vh);
    }
  }
  // 6. a sheet or dialog fits the screen (its content scrolls inside)
  const box = layer.querySelector(".p, .dlg, [role=dialog]");
  if (box && box !== layer) {
    const r = box.getBoundingClientRect();
    if (r.height > vh + 1 || r.top < -1) out.push("layer taller than the screen " + Math.round(r.height) + " > " + vh);
    if (r.width > vw + 1) out.push("layer wider than the screen");
  }
  // 7. an amount field's grey hint (a balance) fits the field, set smaller if need be, never cut
  const cv = document.createElement("canvas").getContext("2d");
  for (const inp of layer.querySelectorAll(".amtwrap input")) {
    if (inp.value || !inp.placeholder || !vis(inp)) continue;
    const ps = getComputedStyle(inp, "::placeholder");
    cv.font = ps.fontWeight + " " + ps.fontSize + " " + ps.fontFamily;
    if (cv.measureText(inp.placeholder).width > inp.clientWidth + 1)
      out.push("hint cut: " + name(inp) + " " + inp.placeholder);
  }
  return [...new Set(out)];
}

(async () => {
  const browser = await chromium.launch(launchOptions);
  const summary = {},
    chgSeen = {}; // where Home's Charges label went: in its corner, or up on its own line (sideways: "cut", the ring smaller)
  /* each size in its own context, a few at a time (LAYOUT_JOBS, default 4): they only add to summary and chgSeen */
  const one = async dev => {
    const ctx = await browser.newContext({
      uiLang: dev.lang,
      viewport: { width: dev.w, height: dev.h },
      screen: { width: dev.sw || dev.w, height: dev.sh || dev.h }, // its shape tells a phone held sideways (phoneLand)
      deviceScaleFactor: 1,
      isMobile: true,
      reducedMotion: "reduce", // sheets and dialogs appear at once, so each state is measured settled
      hasTouch: true,
      locale: LANG_LOCALE[dev.lang] || "en-US",
    });
    if (dev.lang === "en-XA") await ctx.addInitScript(c => (window.I18N = { "en-XA": c }), pseudo());
    await ctx.addInitScript(
      ([s, w]) => {
        window.Android = {
          getColors: () => null,
          setBars() {},
          setReminders() {},
          takeActions: () => "[]",
          requestNotifications() {},
          saveFile() {},
          fontScale: () => s,
        };
        window.__fontScale = s;
        window.__winW = w; // the window's own width: content too wide widens the page's (innerWidth) on a phone
      },
      [dev.s, dev.w]
    );
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(appUrl);
    const tag = dev.id + "@" + dev.s + (dev.lang === "en" ? "" : "-" + dev.lang);
    const states = [];
    const shot = async (label, open) => {
      await page.evaluate(() => {
        closeSheet();
        $("#pop").innerHTML = "";
        if (V.find) {
          V.find = false; // search mode left without keeping its words
          histClear();
        }
        V.screen = "home";
        render();
        scrollTo(0, 0);
      });
      if (open) await open();
      await page.waitForTimeout(80);
      await page.evaluate(settled);
      const probs = await page.evaluate(inspect);
      if (probs.length || ALL_SHOTS) await page.screenshot({ path: OUT + "/" + tag + "-" + label + ".png" });
      states.push(label);
      if (probs.length) summary[tag + " " + label] = probs;
    };
    let seededDay = ""; // the day the sample notebook is built around (its "today"), for screens shown later
    const seed = async nCats => {
      const t = await page.evaluate(() => today());
      seededDay = t;
      const st = sampleState(t, nCats);
      await page.evaluate(st => {
        const extra = st.extraCats;
        delete st.extraCats;
        localStorage.setItem("tally:v1", JSON.stringify(st));
        localStorage.setItem("extra", JSON.stringify(extra));
      }, st);
      await page.reload();
      await page.evaluate(() => {
        const extra = JSON.parse(localStorage.getItem("extra") || "[]");
        extra.forEach(c => S.cats.splice(S.cats.filter(x => x.kind === "out").length, 0, c));
        save();
        render();
      });
    };
    // welcome
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await shot("welcome");
    await seed(12);
    const ev = f => () => page.evaluate(f);
    await shot("home", null);
    if (!(await page.evaluate(() => !!document.querySelector("#ring .rchg"))))
      summary[tag + " home"] = ["no Charges label on Home"];
    /* a few big tiles: the one right of 12 o'clock can reach into the label's corner (then it takes its own line) */
    const charges = async label => {
      const c = await page.evaluate(() => {
        const l = document.querySelector("#ring .rchg");
        if (!l) return "none";
        return l.classList.contains("up") ? (document.getElementById("ring").dataset.cut ? "cut" : "up") : "corner";
      });
      chgSeen[c] = (chgSeen[c] || []).concat(tag + " " + label);
    };
    const shown = await page.evaluate(() => S.cats.map(c => c.hidden));
    for (const k of [4, 5, 6, 7]) {
      await shot("home-" + k, () =>
        page.evaluate(k => {
          S.cats.filter(c => c.kind === "out").forEach((c, i) => (c.hidden = i >= k));
          render();
        }, k)
      );
      await charges("home-" + k);
    }
    await page.evaluate(shown => {
      S.cats.forEach((c, i) => (c.hidden = shown[i]));
      save();
      render();
    }, shown);
    await shot(
      "home-check",
      ev(() => {
        S.settings.lastCheck = "";
        S.settings.remind.check = true;
        S.settings.remind.checkTime = "00:00";
        render();
      })
    );
    await page.evaluate(() => {
      S.settings.lastCheck = today();
      save();
    });
    /* B9: three currencies stack down the bar; B10 / B11: loan rows with dots, the loan sheets, a balance fix */
    await shot(
      "home-3cur",
      ev(() => {
        S.accounts.push({ id: "g", name: "Pound account", type: "bank", currency: "GBP", opening: 380 });
        render();
      })
    );
    await shot(
      "loan-paid",
      ev(() => {
        S.txns.push({
          id: "p1",
          ts: 9000,
          date: today(),
          type: "loan",
          dir: "in",
          loan: "L1",
          amount: 400,
          account: "c",
        });
        loanOpen("L1");
        $("#sheet .lhist .tx.en").click(); // its newest entry opened in place
      })
    );
    await page.evaluate(() => {
      S.txns = S.txns.filter(t => t.id !== "p1");
      S.accounts = S.accounts.filter(a => a.id !== "g");
      save();
    });
    await shot(
      "loan-unpaid",
      ev(() => loanOpen("L2"))
    );
    /* no open account in its currency: the archived one offered, under a long name, and picked */
    const archivedPay = pick => () =>
      page.evaluate(p => {
        Object.assign(acc("s"), { archived: true, name: "Savings abroad for the long summer holidays" });
        loanOpen("L2");
        const chip = $('#sheet [data-act="f-acc"]');
        if (p) chip.click();
        chip.scrollIntoView({ block: "center" });
      }, pick);
    await shot("loan-archived-account", archivedPay(false));
    await shot("loan-archived-picked", archivedPay(true));
    await page.evaluate(() => Object.assign(acc("s"), { archived: false, name: "Savings abroad" }));
    await shot(
      "balance-fix",
      ev(() => adjSheet(S.txns.find(t => t.type === "adjust").id))
    );
    /* Edit balance fix with an amount it refuses (below what its entries took): the line under the field */
    await shot(
      "balance-fix-refused",
      ev(() => {
        adjSheet(S.txns.find(t => t.type === "adjust").id);
        $("#f-amt").value = "5";
        adjPreview();
      })
    );
    /* a fix its entries fully explain: no "Add what it was" */
    await shot(
      "balance-fix-explained",
      ev(() => adjSheet(S.txns.find(t => t.type === "adjust" && t.amount === 0 && t.was != null).id))
    );
    await shot(
      "assets",
      ev(() => {
        V.screen = "assets";
        render();
      })
    );
    await shot(
      "liabilities",
      ev(() => {
        V.screen = "liabs";
        render();
      })
    );
    /* Hide balances (docs/specs/plan-limits-cards.md §6.1): the dots, and the eye, Search and ⋮ in the top bar (the
       menu open too); Settings at its Privacy switch */
    const hideOn = (screen, then) => () =>
      page.evaluate(
        ([screen, then]) => {
          S.settings.hide = true;
          V.screen = screen;
          render();
          if (then === "menu") document.querySelector('#app [data-act="more"]').click();
          if (then === "privacy") {
            const p = [...document.querySelectorAll("#app .sec")].find(x => x.textContent === T("privacy.title"));
            scrollTo(0, p.getBoundingClientRect().top + scrollY - innerHeight / 3);
          }
        },
        [screen, then]
      );
    await shot("home-hidden", hideOn("home"));
    await shot("home-hidden-menu", hideOn("home", "menu"));
    await shot("assets-hidden", hideOn("assets"));
    await shot("liabilities-hidden", hideOn("liabs"));
    await shot("settings-privacy", hideOn("settings", "privacy"));
    /* the same card with Lock Tally on (as the shell would answer): Lock after beside it */
    await shot("settings-privacy-lock", async () => {
      await page.evaluate(() => (LOCK = { has: true, on: true, after: 60, can: true }));
      await hideOn("settings", "privacy")();
    });
    await page.evaluate(() => (LOCK = { has: false, on: false, after: 0, can: false }));
    /* the menus of its choices: the longest one, and the one of Hide after */
    for (const k of ["vibe", "week", "hide-after"])
      await shot("settings-menu-" + k, async () => {
        await hideOn("settings")();
        await page.evaluate(k => {
          const b = document.querySelector(`#app [data-act="choices"][data-v="${k}"]`);
          b.scrollIntoView({ block: "center" });
          b.click();
        }, k);
      });
    /* the bar with it on: the eye and ⋮ keep 48dp; every kind of period label keeps its ‹ › and stays whole wherever it
       does with the setting off, and on an upright phone from 360px those Home opens on (today, this month, this
       year) and a range within a month always keep both, at every text size */
    {
      const bar = await page.evaluate(() => {
        const P = {
          today: { period: "day", anchor: today() },
          "another day": { period: "day", anchor: addDays(today(), -2) },
          "this month": { period: "month", anchor: today() },
          "a month last year": { period: "month", anchor: addDays(today(), -400) },
          "this year": { period: "year", anchor: today() },
          "a range in a month": { period: "range", rs: today().slice(0, 8) + "01", re: today(), anchor: today() },
          "a range over a new year": { period: "range", rs: "2025-12-15", re: "2026-01-14", anchor: "2026-01-14" },
        };
        const out = {};
        let targets = [];
        V.screen = "home";
        for (const hide of [false, true]) {
          S.settings.hide = hide;
          for (const k in P) {
            Object.assign(V, { rs: null, re: null }, P[k]);
            render();
            const sp = document.querySelector("#app .pnav .plabel > span");
            out[k] = (out[k] || []).concat(
              (document.querySelector("#app .pnav").classList.contains("noarr") ? "no ‹ ›" : "‹ ›") +
                (sp.scrollWidth > sp.clientWidth + 1 ? ", cut" : "")
            );
          }
          if (hide)
            targets = ["eye", "more"].map(a => {
              const r = document.querySelector('#app [data-act="' + a + '"]').getBoundingClientRect();
              return [a, Math.round(r.width), Math.round(r.height)];
            });
        }
        S.settings.hide = false;
        homePeriod();
        render();
        return { out, targets };
      });
      const probs = [];
      for (const [k, [off, on]] of Object.entries(bar.out)) {
        if (on !== off) probs.push(k + ": " + on + " with balances hidden, " + off + " without");
        const must = ["today", "this month", "this year", "a range in a month"].includes(k);
        if (must && dev.w >= 360 && dev.w < 600 && dev.h > dev.w && on !== "‹ ›") probs.push(k + ": " + on);
      }
      bar.targets.forEach(([a, w, h]) => (w < 48 || h < 48) && probs.push(a + " button " + w + "x" + h));
      if (probs.length) summary[tag + " bar with balances hidden"] = probs;
    }
    await shot(
      "history",
      ev(() => {
        V.screen = "history";
        render();
      })
    );
    await shot(
      "history-eye",
      ev(() => {
        S.settings.hide = true;
        V.screen = "history";
        render();
      })
    );
    await page.evaluate(() => (S.settings.hide = false));
    /* History scrolled (docs/specs/history-archive.md, A): halfway through the first month, its bar, Filters row and
       month heading pinned; the next month's heading pushing it up; scrolled back up a little (sideways, the Filters
       row comes back) */
    const histAt = (setup, how) => async () => {
      await page.evaluate(setup);
      await page.evaluate(async how => {
        const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const ms = [...document.querySelectorAll("#app .hmon")].map(m => m.getBoundingClientRect().top + scrollY);
        const pinned = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--hpin")) || 0;
        if (how === "hand") scrollTo(0, ms[1] - pinned() - 30);
        else scrollTo(0, ms[0] + ((ms[1] || document.body.scrollHeight) - ms[0]) / 2);
        await frame();
        if (how === "up") {
          scrollBy(0, -40);
          await frame();
          scrollBy(0, -40);
          await frame();
        }
      }, how);
    };
    const histOpen = () => {
      V.screen = "history";
      render();
    };
    await shot("history-pinned", histAt(histOpen, "mid"));
    await shot("history-pinned-hand", histAt(histOpen, "hand"));
    await shot("history-pinned-up", histAt(histOpen, "up"));
    /* History filtered (chips), and the Filters sheet for Spent, Lent and Transfers with an account */
    await shot(
      "history-filtered",
      ev(() => {
        openHistory({ kind: "out", acc: "b", cat: "groceries" });
      })
    );
    /* the heading columns in words (Transfers) and with the rows' signs (Lent) */
    await shot(
      "history-transfers",
      ev(() => openHistory({ kind: "xfer" }))
    );
    await shot(
      "history-lent",
      ev(() => openHistory({ kind: "lend" }))
    );
    const sheetFor = f => () =>
      page.evaluate(f => {
        V.screen = "history";
        render();
        filtersSheet();
        HFD = histNorm({ ...histBlank(), ...f });
        hfsDraw();
      }, f);
    await shot("history-filters-spent", sheetFor({ kind: "out" }));
    await shot("history-filters-lent", sheetFor({ kind: "lend" }));
    await shot("history-filters-transfers", sheetFor({ kind: "xfer", from: "b" }));
    await page.evaluate(() => histClear());
    /* a loan's and a balance fix's note show in the opened row */
    const openNote = (label, test) =>
      shot(label, () =>
        page.evaluate(test => {
          histClear();
          V.screen = "history";
          render();
          const t = S.txns.find(x => x.note && x.type === test);
          V.open = t.id;
          render();
          const o = document.querySelector(".txo");
          if (o) o.scrollIntoView({ block: "center" });
        }, test)
      );
    await openNote("history-open-loan-note", "loan");
    await openNote("history-open-fix-note", "adjust");
    await shot("history-open-moved", () =>
      page.evaluate(() => {
        histClear();
        V.screen = "history";
        render();
        V.open = S.txns.find(isMoved).id;
        render();
        const o = document.querySelector(".txo");
        if (!o || o.querySelectorAll(".fbox").length !== 2) throw new Error("the move's record isn't open");
        o.scrollIntoView({ block: "center" });
      })
    );
    /* a fix entries were taken out of: its receipt in the opened row; one at 0: dim, "Fully explained" (fixes.js) */
    await shot("history-open-fix-explained", () =>
      page.evaluate(() => {
        histClear();
        V.screen = "history";
        render();
        const z = S.txns.find(x => x.type === "adjust" && x.amount === 0);
        V.open = z.id;
        render();
        const o = document.querySelector(".txo");
        if (o) o.scrollIntoView({ block: "center" });
        if (!document.querySelector('.tx.dim[data-v="' + z.id + '"]') || !document.querySelector(".txo .rcpt"))
          throw new Error("the fully explained fix isn't drawn dim with its receipt");
      })
    );
    /* an opened row: a transfer with its fee (two balance boxes), a loan payment (the bar box) */
    const opened = () =>
      ev(() => {
        V.screen = "history";
        render();
        const t = S.txns.find(x => x.type === "transfer");
        V.open = t.id;
        render();
        const o = document.querySelector(".txo");
        if (o) o.scrollIntoView({ block: "center" });
      });
    await shot("history-open-transfer", opened());
    await shot(
      "history-open-loan",
      ev(() => {
        V.screen = "history";
        render();
        const t = S.txns.find(x => x.type === "loan" && !x.principal) || S.txns.find(x => x.type === "loan");
        V.open = t ? t.id : "";
        render();
        const o = document.querySelector(".txo");
        if (o) o.scrollIntoView({ block: "center" });
      })
    );
    /* charges and extras (docs/specs/charges.md, "History rows"): a lend with a transfer charge and an extra (its chips
       in the loan's box), its part payback (the quiet line), a payback with a tip, a purchase with its charge, a loan
       payment covering its charges with a transfer charge; then the Lent and Borrowed headings with their words */
    await page.evaluate(() => {
      const d = today(),
        e = (id, type, amount, account, more) =>
          S.txns.push({ id, ts: 9000 + S.txns.length, date: d, type, amount, account, note: "", ...more });
      S.loans.push({
        id: "L9",
        kind: "lend",
        person: "Maximiliane Hoffmann-Lindqvist",
        account: "c",
        date: d,
        note: "",
        status: "open",
      });
      e("c9d", "loan", 1000, "c", { dir: "out", loan: "L9", principal: true, onTop: 150, feeId: "c9c" });
      e("c9c", "loan", 100, "c", { dir: "out", loan: "L9", principal: true, feeOf: "c9d" });
      e("c9p", "loan", 500, "c", { dir: "in", loan: "L9" });
      e("c9e", "expense", 1000, "b", { cat: "food", payee: "Restaurant am Marktplatz", feeId: "c9x" });
      e("c9x", "expense", 150, "b", { cat: "food", feeOf: "c9e" });
      e("c9t", "loan", 300, "c", { dir: "in", loan: "L1", feeId: "c9tt" });
      e("c9tt", "income", 25, "c", { cat: "otherin", feeOf: "c9t" });
      S.txns.find(t => t.loan === "L2" && t.principal).onTop = 100;
      e("c9b", "loan", 2600, "s", { dir: "out", loan: "L2", feeId: "c9bc" });
      e("c9bc", "expense", 5, "s", { cat: "fees", feeOf: "c9b" });
      save();
    });
    /* each row opened at the top of History, filtered to its loan or category so that it is in view unscrolled */
    const openRow = (id, f) => () =>
      page.evaluate(
        ([id, f]) => {
          openHistory(f);
          V.open = id;
          render();
        },
        [id, f]
      );
    const maxi = { who: "Maximiliane Hoffmann-Lindqvist" };
    for (const [label, id, f] of [
      ["history-open-lend-chips", "c9d", maxi],
      ["history-open-part-payback", "c9p", maxi],
      ["history-open-tip", "c9t", { who: "Alexandra Johnson-Smith" }],
      ["history-open-purchase-charge", "c9e", { cat: "food" }],
      ["history-open-loan-charges", "c9b", { who: "Sam" }],
    ])
      await shot(label, openRow(id, f));
    await shot(
      "history-lent-extras",
      ev(() => openHistory({ kind: "lend" }))
    );
    await shot(
      "history-borrowed-charges",
      ev(() => openHistory({ kind: "borrow" }))
    );
    /* the Charges and Extras kinds: their headings in words, and the Filters sheet with both after the other kinds */
    await shot(
      "history-charges",
      ev(() => openHistory({ kind: "charges" }))
    );
    await shot(
      "history-extras",
      ev(() => openHistory({ kind: "extras" }))
    );
    await shot("history-filters-charges", sheetFor({ kind: "charges" }));
    await page.evaluate(() => {
      S.txns = S.txns.filter(t => !/^c9/.test(t.id));
      S.loans = S.loans.filter(l => l.id !== "L9");
      delete S.txns.find(t => t.loan === "L2" && t.principal).onTop;
      histClear();
      save();
    });
    await shot(
      "settings",
      ev(() => {
        V.screen = "settings";
        render();
      })
    );
    await shot(
      "settings-end",
      ev(() => {
        V.screen = "settings";
        render();
        scrollTo(0, document.body.scrollHeight);
      })
    );
    /* Settings scrolled (docs/specs/history-archive.md, D): halfway through Region, its bar and Region's heading
       pinned; then the next heading (Privacy) pushing it up */
    const setAt = how => async () => {
      await page.evaluate(async how => {
        V.screen = "settings";
        render();
        const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const ms = [...document.querySelectorAll("#app .sec")].map(m => m.getBoundingClientRect().top + scrollY);
        const pinned = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--hpin")) || 0;
        if (how === "hand") scrollTo(0, ms[2] - pinned() - 30);
        else scrollTo(0, ms[1] + (ms[2] - ms[1]) / 2);
        await frame();
      }, how);
    };
    await shot("settings-pinned", setAt("mid"));
    await shot("settings-pinned-hand", setAt("hand"));
    await shot(
      "spend",
      ev(() => txSheet(null, "expense", "groceries"))
    );
    await shot(
      "spend-payee",
      ev(() => {
        txSheet(null, "expense", "groceries");
        $("#f-payee").value = "Supermercado Hipermaxi Central"; // long: the box keeps its room, the text scrolls
        $("#f-payee-sug").innerHTML = '<button class="chip"><span class="chn">Supermercado Hipermaxi</span></button>';
        $("#f-payee-sug").hidden = false;
      })
    );
    await shot(
      "spend-cats",
      ev(() => {
        txSheet(null, "expense");
        $("#sheet .p").scrollTop = 0;
      })
    );
    await shot(
      "income",
      ev(() => txSheet(null, "income"))
    );
    // design round, task 9: Received's category chip with its grid open, a picked account's tint, the emblem's pen
    await shot("income-cats", async () => {
      await page.evaluate(() => txSheet(null, "income", "income")); // a category picked, so the chip shows
      await page.click("#f-catchip");
    });
    await shot(
      "spend-account-picked",
      ev(() => {
        txSheet(null, "expense", "groceries");
        pickAccount(S.accounts[S.accounts.length - 1].id);
        $("#sheet .p").scrollTop = 1e5;
      })
    );
    await shot(
      "lend-note",
      ev(() => {
        loanForm("lend");
        $("#sheet .p").scrollTop = 1e5;
      })
    );
    await shot("quick-add", async () => {
      await page.evaluate(() => {
        txSheet(null, "expense", "groceries");
        txQuickAdd("cat");
      });
    });
    await shot("spend-calc", async () => {
      await page.evaluate(() => txSheet(null, "expense", "groceries"));
      await page.click('#sheet [data-act="calc-toggle"]');
    });
    /* Spent with its charge's card (docs/specs/charges.md, "The card"): open and filled on the longest account's name,
       so the preview wraps; the keypad on the charge (its bar named, a result after the name), and on the amount while
       the card is open */
    const spendCharge = keypad => async () => {
      await page.evaluate(() => txSheet(null, "expense", "groceries"));
      await page.waitForTimeout(100); // the form focuses its amount 60ms after it opens (focusAmt)
      await page.evaluate(keypad => {
        pickAccount("b");
        $("#f-amt").value = groupDigits("1000");
        $('#sheet [data-act="addon-add"][data-v="charge"]').click();
        $("#f-charge").value = "150";
        txPreview();
        document.activeElement.blur();
        if (keypad) {
          calcToggle(keypad, calcToggleBtn(keypad));
          ["+", "5"].forEach(calcKey);
        }
      }, keypad);
      const bad = await page.evaluate(keypad => {
        const out = [],
          c = $("#sheet .aocard"),
          res = CALC && $("#cr-" + CALC.id);
        if (!c || !c.offsetParent || !c.querySelector(".aoprev").textContent) out.push("no card with its preview");
        if ($("#sheet .aoline")) out.push("Spent has no preview line outside its card");
        if (keypad && (!res || CALC.id !== keypad || !res.querySelector(".calcname") || !res.querySelector(".calceq")))
          out.push("the keypad's bar doesn't name its field and result");
        return out;
      }, keypad);
      if (bad.length) throw new Error("spend charge card: " + bad.join("; "));
    };
    await shot("spend-charge", spendCharge(false));
    await shot("spend-charge-keypad", spendCharge("f-charge"));
    await shot("spend-charge-amount", spendCharge("f-amt"));
    await shot(
      "transfer",
      ev(() => trSheet())
    );
    /* an entry changed to another kind: the menu under its form's title, then each form it can become */
    const asKind = to => async () =>
      page.evaluate(to => {
        const t = S.txns.find(t => kindOf(t) === "out" && !t.feeId && !t.archived);
        txSheet(t.id);
        if (!to) return kindMenu($('#sheet [data-act="kind"]'));
        F.kd = { payee: "Maria Fernandez de la Cruz" };
        pickKind(to);
      }, to);
    await shot("kind-menu", asKind(""));
    await shot("kind-received", asKind("in"));
    await shot("kind-transfer", asKind("tr"));
    await shot("kind-lent", asKind("lent"));
    await shot(
      "kind-paid",
      ev(() => {
        S.loans.push({
          id: "Lk",
          ts: 1,
          kind: "borrow",
          person: "Maria Fernandez de la Cruz",
          account: "b",
          date: "2026-01-01",
        });
        S.txns.push({
          id: "tk",
          ts: 1,
          date: "2026-01-01",
          type: "loan",
          amount: 1234.5,
          account: "b",
          loan: "Lk",
          dir: "in",
          principal: true,
        });
        txSheet(S.txns.find(t => kindOf(t) === "out" && !t.feeId && t.account === "b" && !t.archived).id);
        pickKind("paid");
        payPick("Lk");
      })
    );
    await page.evaluate(() => {
      S.loans = S.loans.filter(l => l.id !== "Lk");
      S.txns = S.txns.filter(t => t.id !== "tk");
    });
    /* an account in the wrong currency: the question, on its form */
    await shot(
      "currency-question",
      ev(() => {
        accForm("c");
        relabelAsk(
          "c",
          "EUR",
          () => relabel("c", "EUR"),
          () => {}
        );
      })
    );
    /* between two currencies: what arrived is an amount field of its own (its code, its calculator), a charge open */
    await shot("transfer-currencies", async () => {
      const bad = await page.evaluate(() => {
        const [a, b] = activeAccounts().reduce(
          (p, x) => (p.length < 2 && (!p.length || x.currency !== p[0].currency) ? p.concat([x]) : p),
          []
        );
        if (!b) return "no two accounts in two currencies";
        trSheet();
        trPickFrom(a.id);
        F.to = b.id;
        trSync();
        $("#f-amt").value = groupDigits("123456.78");
        $("#f-toamt").value = groupDigits("98765.43");
        $('#sheet [data-act="addon-add"][data-v="xcharge"]').click();
        $("#f-charge").value = "12";
        trPreview();
        document.activeElement.blur();
        const w = $("#recv-wrap");
        return w.hidden || !w.querySelector(".amtwrap .cur").textContent ? "no arrived field with its code" : "";
      });
      if (bad) throw new Error("transfer between currencies: " + bad);
    });
    /* the stacked-button dialogs (choiceDialog) and their second steps */
    const folderAsk = async text => {
      await page.evaluate(t => {
        window.__readAuto = readAutoBackup;
        readAutoBackup = cb => cb({ text: t || JSON.stringify(S) });
        folderCheck();
        readAutoBackup = window.__readAuto;
      }, text);
    };
    await shot("choice-folder", () => folderAsk());
    await shot("choice-folder-restore", async () => {
      await folderAsk();
      await page.click("#pop .cd-keep");
    });
    await shot("choice-folder-overwrite", async () => {
      await folderAsk();
      await page.click("#pop .cd-destroy");
    });
    await shot("choice-unreadable", () => folderAsk('{"v":6,"accounts":['));
    await shot("choice-unreadable-days", () =>
      page.evaluate(() => {
        window.__readAuto = readAutoBackup;
        readAutoBackup = cb => cb({ text: "{", days: [addDays(today(), -1), addDays(today(), -2)] });
        folderCheck();
        readAutoBackup = window.__readAuto;
      })
    );
    await shot("choice-unreadable-overwrite", async () => {
      await folderAsk('{"v":6,"accounts":[');
      await page.click("#pop .cd-destroy");
    });
    await shot(
      "choice-restore-file",
      ev(() => restoreText(JSON.stringify(S), { when: Date.now() }))
    );
    const DAYS = await page.evaluate(() => [1, 2, 3, 5, 8, 40, 400].map(n => addDays(today(), -n)));
    await shot("choice-restore-days", () =>
      page.evaluate(days => restoreText(JSON.stringify(S), { when: Date.now(), days }), DAYS)
    );
    await shot("restore-days", () => page.evaluate(days => daysSheet(days), DAYS));
    await shot("restore-day", () =>
      page.evaluate(days => (daysSheet(days), restoreText(JSON.stringify(S), { day: days[6] })), DAYS)
    );
    await shot(
      "choice-restore-picked",
      ev(() => restoreText(JSON.stringify(S)))
    );
    await shot(
      "choice-wipe",
      ev(() => wipeAll())
    );
    await shot("choice-wipe-final", async () => {
      await page.evaluate(() => wipeAll());
      await page.click("#pop .cd-destroy");
    });
    /* Delete asks first, with its warning line: one entry, a selection, and a loan entry (… and the loan) */
    await shot(
      "choice-delete",
      ev(() => deleteAsk([S.txns.find(t => t.type === "expense" && !t.feeOf).id], () => {}))
    );
    await shot(
      "choice-delete-several",
      ev(() =>
        deleteAsk(
          S.txns
            .filter(t => t.type === "expense" && !t.feeOf)
            .map(t => t.id)
            .slice(0, 3),
          () => {}
        )
      )
    );
    await shot(
      "choice-delete-loan",
      ev(() => deleteAsk([S.txns.find(t => t.type === "loan").id], () => {}))
    );
    /* the entry form's fix option (sheets.js, fixOptSync), under the note and the day: Spent for a receipt bigger than
       what Cash's fix has left (on, as the fix already took one in: the longest line), and a transfer whose two
       accounts both have a fix (a card each); the notebook is left as it was */
    const fixOption = transfer => () =>
      page.evaluate(t => {
        const [a, b] = activeAccounts(),
          was = S.txns,
          d = addDays(today(), -1);
        if (t)
          S.txns = was.concat([
            { id: "lx1", ts: 1, date: d, type: "adjust", amount: -20, account: a.id, note: "" },
            { id: "lx2", ts: 2, date: d, type: "adjust", amount: 50, account: b.id, note: "" },
          ]);
        if (t) {
          trSheet();
          trPickFrom(a.id);
          F.to = b.id;
          trSync();
        } else {
          txSheet(null, "expense", "food");
          pickAccount("c");
        }
        $("#f-amt").value = t ? "10" : "50";
        setDateField($("#f-date"), addDays(today(), t ? -3 : -6));
        formPreview();
        S.txns = was;
        const o = document.querySelectorAll("#fx-opts .fxo");
        if (o.length !== (t ? 2 : 1)) throw new Error("the fix option shows " + o.length + " cards");
        o[o.length - 1].scrollIntoView({ block: "nearest" });
      }, transfer);
    await shot("form-fix-option", fixOption(false));
    await shot("form-fix-transfer", fixOption(true));
    /* paid more than owed (docs/specs/charges.md, "Paid more than owed"), over the loan's sheet: the lending's wording
       (a long name, twice in its text) and the loan's */
    const overpaid = id => async () => {
      const bad = await page.evaluate(id => {
        loanOpen(id);
        $("#f-amt").value = groupDigits(String(rnd(loanInfo(loan(id)).left + 150)));
        payLoan();
        const d = $("#pop .dialog");
        return d && $("#cd-x").textContent && d.querySelectorAll(".cd-main, .cd-alt, .cd-out").length === 3
          ? ""
          : "no dialog with its text and three answers";
      }, id);
      if (bad) throw new Error("overpaid " + id + ": " + bad);
    };
    await shot("choice-overpaid-lend", overpaid("L1"));
    await shot("choice-overpaid-loan", overpaid("L2"));
    /* the transfer charge's card: open and filled, the keypad on it (its bar named, a result after the name), and the
       keypad on the amount while it is open (the card idle) */
    const card = async keys => {
      await page.evaluate(() => trSheet());
      await page.waitForTimeout(100); // the form focuses its amount 60ms after it opens (focusAmt)
      await page.evaluate(() => {
        $("#f-amt").value = groupDigits("1000"); // the phone's separators
        $('#sheet [data-act="addon-add"][data-v="xcharge"]').click();
        $("#f-charge").value = "10";
        trPreview();
        document.activeElement.blur();
      });
      /* (the keys through the page: a keypad still sliding up can't be clicked in this run's frames) */
      for (const [id, ks] of keys)
        await page.evaluate(
          ([id, ks]) => {
            calcToggle(id, calcToggleBtn(id));
            ks.forEach(calcKey);
          },
          [id, ks]
        );
      const bad = await page.evaluate(
        want => {
          const out = [],
            c = $("#sheet .aocard"),
            res = CALC && $("#cr-" + CALC.id);
          if (want && (!CALC || CALC.id !== want)) out.push("the keypad isn't open on " + want);
          if (!c || !c.offsetParent || !c.querySelector(".aoprev").textContent) out.push("no card with its preview");
          if ($("#sheet .aoline").textContent) out.push("the preview shown twice");
          /* demo B: every row's line is inset 16px from both sides of the card, above its preview */
          if (c) {
            const cr = c.getBoundingClientRect();
            c.querySelectorAll(".aorow:not([hidden])").forEach(r => {
              const rr = r.getBoundingClientRect();
              if (Math.abs(rr.left - cr.left - 16) > 0.5 || Math.abs(cr.right - rr.right - 16) > 0.5)
                out.push("a row's line is not inset 16px: " + (rr.left - cr.left) + " / " + (cr.right - rr.right));
              if (rr.bottom > c.querySelector(".aoprev").getBoundingClientRect().top + 1.5)
                out.push("a row's line reaches the preview");
            });
          }
          if (res && (!res.querySelector(".calcname") || (CALC.expr.length > 2 && !res.querySelector(".calceq"))))
            out.push("the keypad's bar doesn't name its field and result: " + res.textContent);
          return out;
        },
        (keys[keys.length - 1] || [])[0]
      );
      if (bad.length) throw new Error("transfer charge card: " + bad.join("; "));
    };
    await shot("transfer-charge", () => card([]));
    await shot("transfer-charge-keypad", () => card([["f-charge", ["+", "5"]]]));
    await shot("transfer-charge-amount", () => card([["f-amt", ["+", "2", "5", "0"]]]));
    await shot(
      "account",
      ev(() => accOpen("b"))
    );
    await shot(
      "account-form",
      ev(() => accForm("b"))
    );
    /* a credit card: "Doesn't match?" asks the amount owed, a long one typed; New account as a card */
    await shot("account-card", async () => {
      await page.evaluate(() => accOpen("k"));
      await page.fill("#f-actual", "123456.78");
    });
    await shot(
      "account-form-card",
      ev(() => accForm(null, null, "card"))
    );
    await shot(
      "lend-form",
      ev(() => loanForm("lend"))
    );
    /* the lend and borrow forms with their cards (docs/specs/charges.md, "The card"): Lend's one card of two rows with
       one preview at its bottom (and the keypad on its extra), one row with the other's button back under it, and
       Borrow's charges; each with a long name, so the preview wraps */
    /* cut: the keypad opens on the extra first, the form is scrolled until the first row's top is that far above the
       form's top, then the keypad moves to `keypad` (as a tap on that row's calculator would) */
    const loanFormLook = (kind, kinds, keypad, cut) => async () => {
      await page.evaluate(kind => loanForm(kind), kind);
      await page.waitForTimeout(100); // the form focuses the name 60ms after it opens, which would close a keypad
      await page.evaluate(
        ([kinds, keypad, cut]) => {
          $("#f-person").value = "Maximiliane Hoffmann-Lindqvist";
          $("#f-amt").value = groupDigits("1000");
          kinds.forEach((k, i) => {
            $('#sheet [data-act="addon-add"][data-v="' + k + '"]').click();
            $(k === "extra" ? "#f-extra" : "#f-charge").value = i ? "150" : "100";
          });
          formPreview();
          if (document.activeElement) document.activeElement.blur();
          if (keypad && !cut) {
            calcToggle(keypad, calcToggleBtn(keypad));
            ["+", "5"].forEach(calcKey);
          }
        },
        [kinds, keypad, cut]
      );
      if (cut) {
        await page.evaluate(() => calcToggle("f-extra", calcToggleBtn("f-extra")));
        await page.waitForTimeout(80);
        await page.evaluate(cut => {
          const p = $("#sheet .p"),
            row = $("#sheet .aorow");
          p.scrollTop += row.getBoundingClientRect().top - p.getBoundingClientRect().top + cut;
        }, cut);
        await page.evaluate(keypad => {
          calcToggle(keypad, calcToggleBtn(keypad));
          ["+", "5"].forEach(calcKey);
        }, keypad);
      }
      const bad = await page.evaluate(
        ([n, keypad]) => {
          const out = [],
            card = $("#sheet .aocard"),
            prev = card.querySelector(".aoprev"),
            res = CALC && $("#cr-" + CALC.id);
          if (card.hidden || card.querySelectorAll(".aorow:not([hidden])").length !== n)
            out.push("no card with " + n + " rows");
          if (!prev.textContent || card.lastElementChild !== prev) out.push("no preview at the card's bottom");
          if ($("#sheet .aoline").textContent) out.push("the preview shown twice");
          /* demo B: every row's line is inset 16px from both sides of the card, above its preview */
          const cr = card.getBoundingClientRect();
          card.querySelectorAll(".aorow:not([hidden])").forEach(r => {
            const rr = r.getBoundingClientRect();
            if (Math.abs(rr.left - cr.left - 16) > 0.5 || Math.abs(cr.right - rr.right - 16) > 0.5)
              out.push("a row's line is not inset 16px: " + (rr.left - cr.left) + " / " + (cr.right - rr.right));
            if (rr.bottom > card.querySelector(".aoprev").getBoundingClientRect().top + 1.5)
              out.push("a row's line reaches the preview");
          });
          if (
            keypad &&
            (!res || CALC.id !== keypad || !res.querySelector(".calcname") || !res.querySelector(".calceq"))
          )
            out.push("the keypad's bar doesn't name its field and result");
          return out;
        },
        [kinds.length, keypad]
      );
      if (bad.length) throw new Error(kind + " form: " + bad.join("; "));
    };
    await shot("lend-form-both", loanFormLook("lend", ["xcharge", "extra"]));
    await shot("lend-form-both-keypad", loanFormLook("lend", ["xcharge", "extra"], "f-extra"));
    await shot("lend-form-both-keypad-charge", loanFormLook("lend", ["xcharge", "extra"], "f-charge"));
    await shot("lend-form-both-keypad-back", loanFormLook("lend", ["xcharge", "extra"], "f-charge", 20));
    await shot("lend-form-both-amount", loanFormLook("lend", ["xcharge", "extra"], "f-amt"));
    await shot("lend-form-extra", loanFormLook("lend", ["extra"]));
    await shot("lend-form-extra-keypad", loanFormLook("lend", ["extra"], "f-extra"));
    await shot("borrow-form-charges", loanFormLook("borrow", ["charges"]));
    await shot("borrow-form-charges-keypad", loanFormLook("borrow", ["charges"], "f-charge"));
    await shot("borrow-form-charges-amount", loanFormLook("borrow", ["charges"], "f-amt"));
    await shot(
      "loan",
      ev(() => loanOpen("L1"))
    );
    /* a sheet's card holding account chips reaches 8px past the sheet's padding (.card.out), so three short account
       names take two rows in "Got money back?" at 320 px and 1.3x text (the chip row was 72px narrower than the screen) */
    if (dev.w === 320 && dev.s === 1.3 && dev.lang === "en") {
      await page.evaluate(() => {
        closeSheet();
        loanOpen("L1");
      });
      const rows = await page.evaluate(() => {
        const chips = [...document.querySelectorAll('#sheet .card [data-act="f-acc"]')];
        return { n: chips.length, rows: new Set(chips.map(c => Math.round(c.getBoundingClientRect().top))).size };
      });
      ok(
        rows.n === 3 && rows.rows === 2,
        tag + " Got money back?: 3 account chips take 2 rows (" + rows.n + " chips, " + rows.rows + " rows)"
      );
    }
    await shot("loan-fee", async () => {
      await page.evaluate(() => loanOpen("L1"));
      await page.click('#sheet [data-act="addon-add"]');
    });
    /* the loan sheet with add-ons (docs/specs/charges.md, "The loan sheet"): the chips under its figure and its history
       lines; the payment card with a tip (the preview in its card) and a loan's payment covering its charges with a
       transfer charge; the Edit of a lend's draw (one card, two rows), of a borrow's (its charges) and of a payment with
       its tip; each card also with the keypad on one of its rows and on the amount */
    const loanLook = (id, step, want, keypad) => async () => {
      await page.evaluate(
        ([id, step]) => {
          /* a lending with a transfer charge and an extra, part paid back with a tip on top, and a loan with charges on
             top (made here: the History rows' loans above don't last until now) */
          if (!loan("L7")) {
            const d = today(),
              e = (id, type, amount, account, more) =>
                S.txns.push({ id, ts: 9900 + S.txns.length, date: d, type, amount, account, note: "", ...more });
            S.loans.push(
              { id: "L7", kind: "lend", person: "Maximiliane Hoffmann-Lindqvist", account: "c", date: d, note: "" },
              { id: "L8", kind: "borrow", person: "Maya", account: "b", date: d, note: "" }
            );
            S.loans.slice(-2).forEach(l => (l.status = "open"));
            e("c7d", "loan", 1000, "c", { dir: "out", loan: "L7", principal: true, onTop: 150, feeId: "c7c" });
            e("c7c", "loan", 100, "c", { dir: "out", loan: "L7", principal: true, feeOf: "c7d" });
            e("c7p", "loan", 500, "c", { dir: "in", loan: "L7", feeId: "c7t" });
            e("c7t", "income", 25, "c", { cat: "otherin", feeOf: "c7p" });
            e("c8d", "loan", 1000, "b", { dir: "in", loan: "L8", principal: true, onTop: 100 });
            save();
          }
          loanOpen(id);
          if (step === "tip" || step === "charge") {
            $('#sheet [data-act="addon-add"][data-v="' + (step === "tip" ? "extra" : "xcharge") + '"]').click();
            $(step === "tip" ? "#f-extra" : "#f-charge").value = step === "tip" ? "25" : "5";
          } else if (step) loanDrawEdit(step);
          formPreview();
          if (document.activeElement) document.activeElement.blur();
        },
        [id, step]
      );
      if (keypad) {
        await page.waitForTimeout(100); // the loan sheet focuses its amount 60ms after it opens (focusAmt)
        await page.evaluate(keypad => {
          calcToggle(keypad, calcToggleBtn(keypad));
          ["+", "5"].forEach(calcKey);
        }, keypad);
      }
      const bad = await page.evaluate(
        ([want, keypad]) => {
          const out = [],
            top = $("#sheet2 .p") || $("#sheet .p"),
            card = top.querySelector(".aocard:not([hidden])"),
            line = top.querySelector(".aoline"),
            res = CALC && $("#cr-" + CALC.id);
          if (
            keypad &&
            (!res || CALC.id !== keypad || !res.querySelector(".calcname") || !res.querySelector(".calceq"))
          )
            out.push("the keypad isn't open on " + keypad + " with its bar named and its result");
          if (want.chips && $("#sheet .hero .lparts").children.length !== want.chips)
            out.push("not " + want.chips + " chips");
          if (want.rows && (!card || card.querySelectorAll(".aorow:not([hidden])").length !== want.rows))
            out.push("no card with " + want.rows + " rows");
          if (want.prev && !(card ? card.querySelector(".aoprev").textContent : line && line.textContent))
            out.push("no preview");
          if (card && line && line.textContent) out.push("the preview shown twice");
          return out;
        },
        [want, keypad]
      );
      if (bad.length) throw new Error("loan sheet " + id + ": " + bad.join("; "));
    };
    await shot("loan-chips", loanLook("L7", "", { chips: 3, prev: true }));
    await shot("loan-pay-tip", loanLook("L7", "tip", { chips: 3, rows: 1, prev: true }));
    await shot("loan-pay-tip-keypad", loanLook("L7", "tip", { rows: 1, prev: true }, "f-extra"));
    await shot("loan-pay-tip-amount", loanLook("L7", "tip", { rows: 1, prev: true }, "f-amt"));
    await shot("loan-pay-charges", loanLook("L8", "charge", { chips: 2, rows: 1, prev: true }));
    await shot("loan-pay-charges-keypad", loanLook("L8", "charge", { rows: 1, prev: true }, "f-charge"));
    await shot("loan-edit-draw", loanLook("L7", "c7d", { rows: 2, prev: true }));
    await shot("loan-edit-draw-keypad", loanLook("L7", "c7d", { rows: 2, prev: true }, "ed-extra"));
    await shot("loan-edit-draw-keypad-charge", loanLook("L7", "c7d", { rows: 2, prev: true }, "ed-charge"));
    await shot("loan-edit-draw-amount", loanLook("L7", "c7d", { rows: 2, prev: true }, "ed-amt"));
    await shot("loan-edit-borrow", loanLook("L8", "c8d", { rows: 1, prev: true }));
    await shot("loan-edit-borrow-keypad", loanLook("L8", "c8d", { rows: 1, prev: true }, "ed-charge"));
    await shot("loan-edit-tip", loanLook("L7", "c7p", { rows: 1, prev: true }));
    await shot("loan-edit-tip-keypad", loanLook("L7", "c7p", { rows: 1, prev: true }, "ed-extra"));
    /* the Days and Months pie: a whole disc (no hole, no hub), square, inside the window and the sheet, above the total,
       every part listed with its share */
    const pieLook = () =>
      page.evaluate(() => {
        const p = document.querySelector("#sm .smpie"),
          r = p && p.getBoundingClientRect(),
          sh = document.querySelector("#sheet").getBoundingClientRect(),
          big = document.querySelector("#sm .smd .big");
        if (!r) return ["no pie"];
        const out = [];
        if (Math.abs(r.width - r.height) > 1) out.push("pie not square " + r.width + "x" + r.height);
        if (r.left < sh.left - 1 || r.right > sh.right + 1 || r.right > innerWidth + 1)
          out.push("pie outside the sheet");
        if (p.querySelector(".c, circle[stroke]")) out.push("pie has a hub or ring stroke");
        if (!big || big.getBoundingClientRect().top < r.bottom - 1) out.push("total not under the pie");
        /* today's transfer charge: the list ends with the Charges line (a grey dot in the emblem's place, inside its
           row), and the pie with the grey slice */
        const last = document.querySelector("#sm .smtop .tx:last-child"),
          dot = last && last.querySelector(".smi .chdot"),
          paths = p.querySelectorAll("path");
        if (!dot) out.push("no Charges line at the end of the list");
        else {
          const d = dot.getBoundingClientRect(),
            l = last.getBoundingClientRect();
          if (d.left < l.left || d.right > l.right || d.top < l.top || d.bottom > l.bottom)
            out.push("the Charges dot outside its row");
        }
        if (!paths.length || paths[paths.length - 1].getAttribute("fill") !== "#7a8190")
          out.push("the pie doesn't end grey");
        const rows = [...document.querySelectorAll("#sm .smtop .tx")];
        if (rows.length !== p.querySelectorAll("path, circle").length) out.push("not one slice per listed part");
        if (rows.some(x => !x.querySelector(".d .small"))) out.push("a part without its share");
        return out;
      });
    await shot("summary", async () => {
      /* Days: the notebook's day of spending as a pie, as Months (that day, not the clock's: a run that passes
         midnight would open on an empty day) */
      await page.evaluate(day => {
        summarySheet();
        SM.end = day;
        smRender();
      }, seededDay);
      const pie = await pieLook();
      if (pie.length) summary[tag + " summary-days pie"] = pie;
    });
    await shot("summary-weeks", async () => {
      await page.evaluate(() => summarySheet());
      await page.click('#sheet [data-act="sm-mode"][data-v="w"]');
    });
    await shot("summary-months", async () => {
      await page.evaluate(() => summarySheet());
      await page.click('#sheet [data-act="sm-mode"][data-v="m"]');
      const pie = await pieLook();
      if (pie.length) summary[tag + " summary-months pie"] = pie;
    });
    /* what came in, from Home's Received: a year's bars, and a month with its extras */
    for (const m of ["m", "y"])
      await shot("summary-received-" + m, async () => {
        await page.evaluate(() => {
          V.ring = "in";
          summarySheet();
          V.ring = "out";
        });
        await page.click('#sheet [data-act="sm-mode"][data-v="' + m + '"]');
      });
    /* a part opened in place (the one with the most entries), scrolled into view, its first entry opened in place too:
       its entries' names, amounts, days and accounts, the opened entry's boxes and actions and Show in History, across
       the card with the same inset on both sides, at every size and text size */
    await shot("summary-open", async () => {
      await page.evaluate(() => summarySheet());
      await page.click('#sheet [data-act="sm-mode"][data-v="m"]');
      const k = await page.evaluate(() => {
        const ks = [...document.querySelectorAll("#sm .smx")].map(r => r.dataset.v);
        return ks.sort((a, b) => smPartRows(b).length - smPartRows(a).length)[0];
      });
      await page.click('#sm .smx[data-v="' + k + '"]');
      await page.click("#sm .smo .tx.en");
      const bad = await page.evaluate(() => {
        const o = document.querySelector("#sm .smo"),
          row = o && o.previousElementSibling;
        if (!o || !row || row.getAttribute("aria-expanded") !== "true") return ["the part didn't open"];
        const txo = o.querySelector(".txo");
        if (!txo) return ["the entry didn't open"];
        o.scrollIntoView({ block: "end" });
        const out = [],
          r = row.getBoundingClientRect(),
          rows = [...o.querySelectorAll(".tx.en")],
          inset = row.querySelector(".smi").getBoundingClientRect().left - r.left,
          near = (a, b) => Math.abs(a - b) <= 1;
        if (!rows.length || rows.length > 5) out.push(rows.length + " entries");
        if (!o.querySelector(':scope > [data-act="sm-all"]')) out.push("no Show in History");
        /* each entry's text starts where the part's emblem does, its amount as far in from the right edge */
        rows.forEach(e => {
          const d = e.querySelector(".d").getBoundingClientRect().left,
            a = e.querySelector(".a").getBoundingClientRect().right;
          if (!near(d - r.left, inset)) out.push("an entry's text at " + d + ", not under the part's emblem");
          /* (a tight list or a stacked row puts its amount under the title, from the left) */
          if (!e.closest(".tight") && !e.classList.contains("stacked") && !near(r.right - a, inset))
            out.push("an entry's amount at " + a + ", not " + inset + "px in from the right");
        });
        const t = txo.getBoundingClientRect();
        if (!near(t.left, r.left) || !near(t.right, r.right)) out.push("the opened entry's band not across the card");
        txo.querySelectorAll(".fbox, .acts").forEach(b => {
          const x = b.getBoundingClientRect();
          if (x.left < r.left + inset - 1 || x.right > r.right - inset + 1)
            out.push("a box or the actions past the inset");
        });
        return out;
      });
      if (bad.length) summary[tag + " summary-open"] = bad;
    });
    await shot("search", async () => {
      await page.evaluate(() => {
        openFind();
        $("#find-q").value = "a";
        findInput("a");
        findDraw();
      });
    });
    await shot("summary-year", async () => {
      await page.evaluate(() => summarySheet());
      await page.click('#sheet [data-act="sm-mode"][data-v="y"]');
    });
    /* one of its months picked, and the calendar over Summary: a week's days, and the twelve months */
    await shot("summary-year-month", async () => {
      await page.evaluate(() => summarySheet());
      await page.click('#sheet [data-act="sm-mode"][data-v="y"]');
      await page.click("#smy .smcol.on");
    });
    for (const m of ["w", "m"])
      await shot("summary-dates-" + m, async () => {
        await page.evaluate(() => summarySheet());
        await page.click('#sheet [data-act="sm-mode"][data-v="' + m + '"]');
        await page.click('#sm [data-act="sm-dates"]');
      });
    await shot(
      "entries",
      ev(() => entriesSheet())
    );
    await shot(
      "period",
      ev(() => periodDialog(V))
    );
    await shot("date", async () => {
      await page.evaluate(() => txSheet(null, "expense", "groceries"));
      await page.click('#sheet [data-act="date-open"], #sheet .fieldbtn.date').catch(() => {});
    });
    await shot(
      "time",
      ev(() => timePicker("Evening nudge", "21:00", () => {}))
    );
    await shot(
      "currency",
      ev(() => curPicker("USD", () => {}))
    );
    await shot(
      "icons",
      ev(() => iconPicker("star", "#5b6cff", () => {}))
    );
    await shot(
      "ask",
      ev(() =>
        askDialog("Delete all data?", "Every account and entry on this phone. This can't be undone.", "Yes", () => {}, {
          danger: true,
        })
      )
    );
    await shot("loan-fee", async () => {
      await page.evaluate(() => loanOpen("L1"));
      await page.click('#sheet [data-act="addon-add"]');
    });
    await shot(
      "draw-edit",
      ev(() => {
        loanOpen("L1");
        loanDrawEdit(S.txns.find(x => x.loan === "L1" && x.principal).id);
      })
    );
    /* the loan sheet: a draw opened in place (Still owed | ● Cash after this, Edit / Delete), the name being renamed in
       its title, and a loan entry's form opened on its own (History's Edit) */
    await shot(
      "loan-row-open",
      ev(() => {
        loanOpen("L1");
        [...document.querySelectorAll("#sheet .lhist .tx.en")].pop().click();
        const o = $("#sheet .lhist .txo");
        if (o) o.scrollIntoView();
      })
    );
    await shot(
      "loan-rename",
      ev(() => {
        loanOpen("L1");
        loanRename();
      })
    );
    await shot(
      "loan-entry-form",
      ev(() => loanDrawEdit(S.txns.find(x => x.loan === "L1" && x.principal).id))
    );
    await shot(
      "category-form",
      ev(() => catForm("groceries", "out"))
    );
    /* a used category's Delete: the question, then the Move picker with one picked */
    await shot(
      "category-delete-ask",
      ev(() => {
        catForm(S.txns.find(t => t.type === "expense" && !t.feeOf && t.cat).cat);
        deleteCat();
      })
    );
    await shot(
      "category-move",
      ev(() => {
        catForm(S.txns.find(t => t.type === "expense" && !t.feeOf && t.cat).cat);
        deleteCat();
        $("#pop .cd-keep").click();
        pickMoveTo("cat-mv", $('#pop [data-act="cat-mv"]').dataset.v);
      })
    );
    /* an account's panel at its foot (Edit account | Delete) and the questions its Delete asks: with the switch, its
       longest line (two accounts), one with a loan's entries, the Move picker with one picked, and below zero */
    const delAcc = (what, then) => () =>
      page.evaluate(
        ([what, then]) => {
          const was = [S.txns, S.accounts, S.loans];
          S.accounts = was[1].concat([
            { id: "lz", name: "Old mobile wallet", type: "wallet", currency: "USD", opening: 0, archived: false },
            { id: "ly", name: "Emergency money", type: "savings", currency: "USD", opening: 900, archived: false },
          ]);
          const e = (id, type, amount, account, more) => ({
            id,
            ts: 1,
            date: today(),
            type,
            amount,
            account,
            note: "",
            ...more,
          });
          S.txns = was[0].concat([
            e("lz1", "transfer", 1234.5, "b", { to: "lz" }),
            e("lz2", "expense", 200, "lz", { cat: "groceries" }),
            ...(what === "two" ? [e("lz3", "transfer", 60, "ly", { to: "lz" })] : []),
            ...(what === "loan" ? [e("lz4", "loan", 15, "lz", { loan: was[2][0].id, dir: "in" })] : []),
          ]);
          RBC = LPC = null;
          accOpen("lz");
          if (what === "panel") {
            const b = $('#sheet [data-act="acc-del"]');
            b.scrollIntoView({ block: "end" });
          } else deleteAccount("lz");
          if (then === "off") accKeepToggle();
          if (then === "move") {
            $("#pop .cd-keep").click();
            pickMoveTo("acc-mv", "ly");
          }
          [S.txns, S.accounts, S.loans] = was;
          RBC = LPC = null;
        },
        [what, then]
      );
    await shot("account-panel-foot", delAcc("panel"));
    await shot("account-delete-ask", delAcc("one"));
    await shot("account-delete-off", delAcc("one", "off"));
    await shot("account-delete-two", delAcc("two"));
    await shot("account-delete-loan", delAcc("loan"));
    await shot("account-move", delAcc("two", "move"));
    await shot(
      "asset-form",
      ev(() => assetForm("a1"))
    );
    await shot(
      "asset-form-quantity",
      ev(() => assetForm("a2"))
    );
    await shot(
      "asset-form-units",
      ev(() => {
        S.assets.push(...["g", "BTC", "王"].map((unit, n) => ({ ...S.assets[1], id: "au" + n, name: "U" + n, unit })), {
          ...S.assets[1],
          id: "au9",
          name: "U9",
          unit: "grammes 999",
        });
        assetForm("a1");
        assetQtyToggle();
      })
    );
    await page.evaluate(() => (S.assets = S.assets.filter(x => !x.id.startsWith("au"))));
    await shot(
      "asset-sheet",
      ev(() => assetOpen("a1"))
    );
    await shot(
      "asset-sheet-quantity",
      ev(() => assetOpen("a2"))
    );
    await shot(
      "asset-sheet-typed",
      ev(() => {
        assetOpen("a2");
        $("#f-actual").value = groupDigits("12345.67890123");
        fitFigures($("#sheet"));
      })
    );
    /* buying and selling (trade.js): the forms with everything they can show, the asset's own list with a row open, one
       sold out, and the question before one with entries is deleted; all taken out again after */
    await page.evaluate(() => {
      const e = { type: "adjust", date: today(), side: true, note: "", account: S.accounts[0].id };
      S.txns.push(
        {
          ...e,
          id: "tb",
          ts: 5001,
          amount: -1234567.89,
          asset: "a2",
          aname: "",
          worth: 900,
          feeId: "tbf",
          memo: "Coin fair",
        },
        { ...e, id: "tbf", ts: 5002, type: "expense", amount: 1234.56, cat: "fees", side: undefined, feeOf: "tb" },
        {
          ...e,
          id: "ts",
          ts: 5003,
          amount: 530,
          asset: "a2",
          aname: "",
          worth: 5,
          qty: 12345.67890123,
          unit: "troy ounces",
        }
      );
      Object.assign(
        S.txns.find(t => t.id === "tb"),
        { qty: 12345.67890123, unit: "troy ounces" }
      );
      S.assets.push({ ...S.assets[0], id: "a3", name: "Old phone", value: 0, sold: true });
    });
    const trade = (id, buy, then) => () =>
      page.evaluate(
        ([id, buy, then]) => {
          tradeSheet(id, buy);
          const put = (f, v) => $(f) && ($(f).value = groupDigits(v));
          put("#f-qty", "2345.67890123");
          put("#f-amt", "1234567.89");
          if (then === "part") F.part = true;
          if (then === "charge") {
            addOnAdd($("#sheet"), "charge");
            put("#f-charge", "1234.56");
          }
          if (then === "other")
            F.account = (S.accounts.find(a => !a.archived && a.currency !== "USD") || S.accounts[0]).id;
          tradeSync();
          put("#f-rest", "1234567.89");
          put("#f-adds", "1234567.89");
          tradePreview();
          fitFigures($("#sheet"));
        },
        [id, buy, then]
      );
    await shot("trade-buy-quantity", trade("a2", true, "charge"));
    await shot("trade-sell-quantity", trade("a2", false));
    await shot("trade-buy-other-currency", trade("a1", true, "other"));
    await shot("trade-sell-part", trade("a1", false, "part"));
    await shot(
      "trade-edit",
      ev(() => openEntry("tb"))
    );
    await shot(
      "asset-sheet-trades",
      ev(() => assetOpen("a2", "tb"))
    );
    await shot(
      "asset-sheet-sold",
      ev(() => assetOpen("a3"))
    );
    await shot(
      "asset-delete-ask",
      ev(() => {
        assetOpen("a2");
        deleteAsset();
      })
    );
    await shot(
      "asset-form-paid",
      ev(() => {
        assetForm();
        $("#f-aname").value = "Laptop";
        $("#f-aval").value = groupDigits("1234567.89");
        assetPaidPick((S.accounts.find(a => !a.archived && a.currency !== "USD") || S.accounts[0]).id);
      })
    );
    await shot(
      "assets-sold",
      ev(() => {
        V.showSold = true;
        V.screen = "assets";
        render();
      })
    );
    await shot(
      "history-trades",
      ev(() => openHistory())
    );
    await page.evaluate(() => {
      V.showSold = false;
      S.txns = S.txns.filter(t => !["tb", "tbf", "ts"].includes(t.id));
      S.assets = S.assets.filter(x => x.id !== "a3");
      V.screen = "assets";
      render();
    });
    await shot(
      "assets-all",
      ev(() => {
        S.accounts[1].archived = true;
        V.showArchived = true;
        V.showCleared = true;
        V.screen = "assets";
        render();
      })
    );
    await page.evaluate(() => {
      S.accounts[1].archived = false;
      V.showArchived = false;
      V.showCleared = false;
    });
    /* Liabilities with a card in credit and an archived card shown; then Assets and Liabilities with every section but
       the accounts empty: their starter cards */
    await shot(
      "liabilities-all",
      ev(() => {
        S.accounts.push(
          { id: "k2", name: "Store card in credit", type: "card", currency: "USD", opening: 1234.5, archived: false },
          { id: "k3", name: "Old card", type: "card", currency: "USD", opening: -12.5, archived: true }
        );
        V.showArchCards = true;
        V.screen = "liabs";
        render();
      })
    );
    const kept = await page.evaluate(() => JSON.stringify({ loans: S.loans, assets: S.assets, accounts: S.accounts }));
    for (const s of ["assets", "liabs"])
      await shot(s + "-starters", () =>
        page.evaluate(s => {
          S.loans = [];
          S.assets = [];
          S.accounts = S.accounts.filter(a => a.type !== "card");
          V.screen = s;
          render();
        }, s)
      );
    await page.evaluate(k => {
      Object.assign(S, JSON.parse(k));
      V.showArchCards = false;
      render();
    }, kept);
    await shot(
      "history-select",
      ev(() => {
        V.screen = "history";
        render();
        V.sel = new Set();
        render();
      })
    );
    /* selecting, scrolled: the bar and the dimmed Filters row stay, the month headings scroll */
    await shot(
      "history-select-pinned",
      histAt(() => {
        V.screen = "history";
        render();
        V.sel = new Set([S.txns[3].id]);
        render();
      }, "mid")
    );
    /* selecting in a filtered History: the same row and chips, dimmed */
    await shot(
      "history-select-filtered",
      ev(() => {
        openHistory({ kind: "out", acc: "b", cat: "groceries" });
        V.sel = new Set();
        render();
      })
    );
    /* archived entries (docs/specs/history-archive.md, B): History with its archive button on the Filters line (after
       Clear all, filtered), the Archived screen (its months pinned as it scrolls, an opened row, the delete question
       there, empty once the last is unarchived), and History when every entry is archived */
    await page.evaluate(() => {
      S.txns.filter((t, i) => t.type === "expense" && !t.feeOf && i % 3 === 0).forEach(t => (t.archived = true));
      save();
    });
    const archived = () => {
      openHistory();
      archOpen();
    };
    /* (evaluated in the page: only its own names) */
    const archRow = del => () =>
      page.evaluate(del => {
        openHistory();
        archOpen();
        const r = document.querySelector("#app .tx[data-v]");
        rowToggle(r, r.dataset.v);
        if (del) $('#app .txo [data-act="tx-del"]').click();
      }, del);
    await shot(
      "history-archive-button",
      ev(() => openHistory())
    );
    await shot(
      "history-archive-button-filtered",
      ev(() => openHistory({ kind: "out", acc: "b", cat: "groceries" }))
    );
    await shot("archived", ev(archived));
    await shot("archived-pinned", histAt(archived, "mid"));
    await shot("archived-open", archRow(false));
    await shot("archived-delete", archRow(true));
    await shot(
      "archived-empty",
      ev(() => {
        S.txns.forEach(t => delete t.archived);
        openHistory();
        archOpen();
      })
    );
    await shot(
      "history-all-archived",
      ev(() => {
        S.txns.forEach(t => (t.archived = true));
        openHistory();
      })
    );
    await page.evaluate(() => {
      S.txns.forEach(t => delete t.archived);
      save();
    });
    for (const tab of ["range", "month"])
      await shot("period-" + tab, async () => {
        await page.evaluate(() => periodDialog(V));
        await page.click('#pd [data-act="pd-tab"][data-v="' + tab + '"]');
      });
    /* a month that starts on payday: its dates beside its name everywhere, and the sheet that chooses the day */
    await page.evaluate(() => setMonthStart(15));
    await shot(
      "payday-home",
      ev(() => {
        Object.assign(V, { screen: "home", period: "month", anchor: today() });
        render();
      })
    );
    await shot(
      "payday-period",
      ev(() => (periodDialog(V), (PD.tab = "month"), pdRender()))
    );
    await shot(
      "payday-history",
      ev(() => openHistory())
    );
    await shot(
      "payday-summary",
      ev(() => summarySheet())
    );
    await shot(
      "payday-settings",
      ev(() => {
        V.screen = "settings";
        render();
        $('[data-act="ms-open"]').scrollIntoView({ block: "center" });
      })
    );
    await shot(
      "payday-sheet",
      ev(() => monthStartSheet())
    );
    await shot(
      "payday-days",
      ev(() => (monthStartSheet(), monthStartDays()))
    );
    await page.evaluate(() => {
      setMonthStart(1);
      V.period = "day";
    });
    /* search mode (History with a field): empty with recent searches, typing with suggestions, a suggestion picked, an
       amount, nothing found (with and without the near-word button) and a row whose note matched */
    await page.evaluate(() => {
      const pays = ["Corner Café", "Green Market", "Coffee Bar", "Fresh Corner"];
      S.txns.filter(x => x.type === "expense").forEach((x, i) => (x.payee = pays[i % pays.length]));
      const out = S.txns.filter(x => x.type === "expense");
      out[0].amount = 50;
      out[3].amount = 50.75;
      save();
    });
    /* each state asserts what it shows, so a broken one fails instead of shooting another state under its name */
    const FIND_SHOWS = {
      recent: () => document.querySelectorAll("#hbody .rec").length > 0,
      empty: () => !document.querySelector("#hbody .rec") && !document.querySelector("#hbody .sug"),
      typing: () => document.querySelectorAll("#hbody .sug").length > 0,
      picked: () => /^out:/.test(HF.pay) && !!document.querySelector("#app .hchips .hchip") && HF.q === "",
      amount: () =>
        [...document.querySelectorAll("#hbody .sug .s")].some(x => x.textContent.startsWith(T("search.group.amount"))),
      near: () => !!document.querySelector('#hbody [data-act="find-fix"]'),
      nothing: () =>
        !!document.querySelector("#hbody .empty") && !document.querySelector('#hbody [data-act="find-fix"]'),
      note: () => !!document.querySelector("#hbody .hnote mark.hl"),
    };
    const findOpen = (typed, then, shows) => async () => {
      await page.evaluate(
        ([typed, then]) => {
          histClear();
          openFind();
          const inp = $("#find-q");
          if (typed) {
            inp.value = typed;
            findInput(typed);
            findDraw();
          }
          if (then === "pay") findPick(SUGS.findIndex(x => /^out:/.test(x.r.f.pay || "")));
        },
        [typed, then]
      );
      if (!(await page.evaluate("(" + FIND_SHOWS[shows].toString() + ")()")))
        throw new Error("search state '" + shows + "' does not show what it should");
    };
    await page.evaluate(() =>
      recentSave(["corner café", "coins", "50", "a rather long search of several words", "gift"])
    );
    await shot("search-empty-recent", findOpen("", "", "recent"));
    await shot("search-typing", findOpen("corner", "", "typing"));
    await shot("search-picked", findOpen("corner", "pay", "picked"));
    await shot("search-amount", findOpen("50", "", "amount"));
    await shot("search-nothing-near", findOpen("cofee", "", "near"));
    await shot("search-nothing", findOpen("qzxv", "", "nothing"));
    await shot("search-note", findOpen("coins", "", "note"));
    /* search, scrolled: the field, the Filters row and the month heading pinned */
    await shot("search-pinned", async () => {
      await findOpen("corner", "", "typing")();
      await histAt(() => document.activeElement.blur(), "mid")();
    });
    /* archived entries in search (docs/specs/history-archive.md, C): Settings' History section with its switch, then
       search listing an archived match, marked "Archived" on its second line, and that match opened (Unarchive,
       Delete) */
    await shot(
      "settings-history",
      ev(() => {
        V.screen = "settings";
        render();
        const b = $('#app [data-act="search-arch"]').getBoundingClientRect();
        scrollTo(0, b.top + scrollY - innerHeight / 2); // the page only (scrollIntoView may move the visual viewport)
      })
    );
    await page.evaluate(() => {
      S.settings.searchArch = true;
      archiveEntries(
        S.txns
          .filter(x => x.type === "expense" && !x.feeOf && /Corner/.test(x.payee || ""))
          .map(x => x.id)
          .slice(1, 3),
        true
      );
      save();
    });
    const archFind = open => async () => {
      await findOpen("corner", "", "typing")();
      const ok = await page.evaluate(open => {
        clearTimeout(FIND_T); // the redraw typing would bring after its pause: already drawn (findOpen)
        document.activeElement.blur();
        const m = document.querySelector("#app .tx[data-v] .tarch");
        if (!m) return false;
        const r = m.closest(".tx");
        if (open) rowToggle(r, r.dataset.v);
        /* the page only: scrollIntoView may move the visual viewport too, under the pinned bar */
        const b = (open ? document.querySelector("#app .txo") : r).getBoundingClientRect();
        scrollTo(0, open ? b.bottom + scrollY - innerHeight : b.top + scrollY - innerHeight / 2);
        return !open || !!document.querySelector('#app .txo [data-act="unarchive"]');
      }, open);
      if (!ok) throw new Error("search state 'archived' does not show what it should");
    };
    await shot("search-archived", archFind(false));
    await shot("search-archived-open", archFind(true));
    /* selecting in that search: the archived matches stay, faded and without a tick box (Ruling O) */
    await shot("search-archived-select", async () => {
      await findOpen("corner", "", "typing")();
      const ok = await page.evaluate(() => {
        clearTimeout(FIND_T); // the redraw typing would bring after its pause: already drawn (findOpen)
        document.activeElement.blur();
        const live = document.querySelector("#app .tx[data-act='row-open']:not(.txarch)");
        if (!live) return false;
        V.sel = new Set([live.dataset.v]);
        render();
        const r = document.querySelector("#app .tx.unsel");
        return !!r && !r.querySelector(".em.pick");
      });
      if (!ok) throw new Error("search state 'archived, selecting' does not show what it should");
      /* after the row kept in view by that redraw is let go (toAnchor, 250ms), the faded row in the middle */
      await page.waitForTimeout(300);
      await page.evaluate(() => {
        const b = document.querySelector("#app .tx.unsel").getBoundingClientRect();
        scrollTo(0, b.top + scrollY - innerHeight / 2); // the page only (scrollIntoView may move the visual viewport)
      });
    });
    await page.evaluate(() => {
      delete S.settings.searchArch;
      S.txns.forEach(t => delete t.archived);
      save();
    });
    await page.evaluate(() => recentSave([]));
    await shot("search-empty", findOpen("", "", "empty"));
    await seed(15);
    await shot("home-15", null);
    await charges("home-15");
    await seed(24);
    await shot("home-24", null);
    /* categories under More: its tile beside 24 others, and in a usual ring */
    const under = async (n, label) => {
      await page.evaluate(n => {
        const some = shownCats("out").slice(n);
        some.forEach(c => (c.home = false));
        if (!some.length)
          S.cats.push({ id: "m1", name: "Car repair", i: "car_repair", e: "", c: "#b0671f", kind: "out", home: false });
        S.txns.push({ id: "m1", ts: 1, date: today(), type: "expense", amount: 85, account: S.accounts[0].id });
        S.txns.at(-1).cat = moreCats("out")[0].id;
        S.txns.at(-1).note = "";
        commit();
      }, n);
      await shot(label, null);
      const got = await page.evaluate(() => [homeCats("out").length, !!$('#ring [data-act="add-more"]')]);
      if (got[0] !== n || !got[1]) summary[tag + " " + label] = ["not " + n + " categories and More: " + got];
    };
    await under(24, "home-24-more");
    await under(11, "home-11-more");
    /* the entry form's two pages, Settings with More's grid, and the chooser: its button in view at the top and at the
       end of the list */
    await shot(
      "entry-more-home",
      ev(() => txSheet(null, "expense"))
    );
    await shot(
      "entry-more-rest",
      ev(() => txSheet(null, "expense", MORE))
    );
    await shot(
      "category-home-switch",
      ev(() => catForm(moreCats("out")[0].id))
    );
    await shot(
      "settings-more",
      ev(() => {
        V.screen = "settings";
        render();
        document.querySelector('#app [data-act="home-choose"]').scrollIntoView({ block: "center" });
      })
    );
    /* Inside More: ticked, grey and Home's, from its top and its end; and the form's More page with each one's share */
    for (const end of [false, true])
      await shot(
        "inside-more" + (end ? "-end" : ""),
        ev(end => {
          moreSheet("out");
          document.querySelectorAll('#sheet [data-act="more-pick"]').forEach((b, i) => i % 3 || b.click());
          if (end) $("#sheet .p").scrollTop = 1e5;
        }, end)
      );
    await shot(
      "category-new",
      ev(() => catForm(null, "out"))
    );
    await shot(
      "inside-more-edit",
      ev(() => {
        moreSheet("out");
        $('#sheet [data-act="more-edit"]').click();
      })
    );
    await shot(
      "home-more-shares",
      ev(() => {
        V.screen = "home";
        render();
        txSheet(null, "expense", MORE);
        F.shares = Object.fromEntries(moreCats("out").map((c, i) => [c.id, percent(i % 2 ? 100 : 7)]));
        catPage("more");
      })
    );
    for (const end of [false, true])
      await shot("home-choose" + (end ? "-end" : ""), async () => {
        await page.evaluate(end => {
          for (let i = shownCats("out").length; i < 30; i++)
            S.cats.push({
              id: "n" + i,
              name: "Versicherung " + i,
              i: "shield",
              e: "",
              c: "#4b5fd6",
              kind: "out",
              home: false,
            });
          homeSheet("out");
          if (end) $("#sheet .p").scrollTop = 1e5;
        }, end);
        await page.waitForTimeout(80);
        // the sheet at rest, however busy the machine is
        await page.waitForFunction(() => !document.getAnimations().some(a => a.playState === "running"));
        const gap = await page.evaluate(() => {
          const b = $('#sheet [data-act="home-done"]').getBoundingClientRect();
          return b.top < 0 || b.bottom > innerHeight ? Math.round(b.bottom - innerHeight) : null;
        });
        if (gap != null) summary[tag + " home-choose"] = ["Done is out of view by " + gap + "px"];
        /* scrolled to its end, the grid is wholly above the button's foot */
        const under = await page.evaluate(() =>
          Math.round(
            $("#sheet .pickgrid").getBoundingClientRect().bottom - $("#sheet .hfs-foot").getBoundingClientRect().top
          )
        );
        if (end && under > 0) summary[tag + " home-choose-end"] = ["the last row is under Done by " + under + "px"];
      });
    /* the balance check's days: all in one bar, and one bar beside single days */
    await shot(
      "check-days",
      ev(() => checkSheet())
    );
    await shot(
      "check-days-some",
      ev(() => (checkSheet(), [2, 6].forEach(checkDay)))
    );
    await shot(
      "nudge-days",
      ev(() => (checkSheet("nudge"), [1, 2, 3].forEach(checkDay)))
    );
    /* the first use's two steps, and Home's ring on Received: a usual few, with More, and 24 */
    await shot(
      "first-use-1",
      ev(() => homeSheet("out", { step: 1 }))
    );
    await shot(
      "first-use-2",
      ev(() => homeSheet("in", { step: 2 }))
    );
    for (const n of [3, 24])
      await shot("home-received-" + n, async () => {
        await page.evaluate(n => {
          for (let i = shownCats("in").length; i <= n; i++)
            S.cats.push({ id: "r" + i, name: "Rückerstattung " + i, i: "receipt", e: "", c: "#a646c9", kind: "in" });
          setHome(
            "in",
            shownCats("in")
              .slice(0, n)
              .map(c => c.id)
          );
          shownCats("in").forEach((c, i) =>
            S.txns.push({
              id: "ri" + n + i,
              ts: 1,
              date: today(),
              type: "income",
              amount: 90 + i,
              account: S.accounts[0].id,
            })
          );
          shownCats("in").forEach((c, i) => {
            const t = S.txns.at(i - shownCats("in").length);
            t.cat = c.id;
            t.note = "";
          });
          V.ring = "in";
          commit();
        }, n);
        const got = await page.evaluate(() => document.querySelectorAll("#ring .rt").length);
        if (got !== n + 1) summary[tag + " home-received-" + n] = [got + " circles, not " + (n + 1)];
      });
    await page.evaluate(() => (V.ring = "out"));
    await page.evaluate(() => (V.screen = "home"));
    await seed(24);
    await shot(
      "settings-24",
      ev(() => {
        V.screen = "settings";
        render();
        scrollTo(0, 600);
      })
    );
    if (errors.length) summary[tag + " errors"] = errors;
    console.log(tag + ": " + states.length + " states");
    await ctx.close();
  };
  const [part, parts] = (process.env.SUITE_PART || "1/1").split("/").map(Number),
    label = d => d.lang === "en" && d.s === 1.3 && ["small-16x9", "phone-landscape"].includes(d.id),
    others = runs.filter(d => !label(d)),
    /* the first part's two come first in its share */
    share = (parts < 2 ? [] : Array.from({ length: runs.length }, (x, i) => (i % (parts - 1)) + 1)).filter(
      (k, i) => k > 1 || i >= 2 * (parts - 1)
    ),
    mine = parts < 2 ? runs : runs.filter(d => (label(d) ? 1 : share[others.indexOf(d)]) === part),
    first = part === 1;
  const JOBS = Math.max(1, +process.env.LAYOUT_JOBS || 4);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(JOBS, mine.length) }, async () => {
      while (next < mine.length) await one(mine[next++]);
    })
  );
  if (part === parts) {
    /* Home's ring with long names (docs/decisions.md, 2026-11-05: ring names are whole or left out): 12, 14 and 16
     categories on a phone and a tablet, at both text sizes, in English and German; once with names that fit some
     rings ("Personal care", "Versicherung") and once with one too long for any tile at these counts ("Travel and
     holidays", cut to "…"). Each ring shows every name or none (ringNames) */
    if (!SIZES.length) {
      const ringSeen = { named: [], bare: [] };
      for (const lang of ["en", "de"])
        for (const dev of DEVICES.filter(d => ["galaxy-s", "tablet-portrait"].includes(d.id))) {
          const ctx = await browser.newContext({
            uiLang: lang,
            viewport: { width: dev.w, height: dev.h },
            screen: { width: dev.w, height: dev.h },
            deviceScaleFactor: 1,
            isMobile: true,
            reducedMotion: "reduce",
            hasTouch: true,
            locale: LANG_LOCALE[lang] || "en-US",
          });
          await ctx.addInitScript(() => {
            window.__fontScale = 1;
            window.Android = {
              getColors: () => null,
              setBars() {},
              setReminders() {},
              takeActions: () => "[]",
              requestNotifications() {},
              saveFile() {},
              fontScale: () => window.__fontScale,
            };
          });
          const page = await ctx.newPage();
          const errors = [];
          page.on("pageerror", e => errors.push(e.message));
          await page.goto(appUrl);
          const t = await page.evaluate(() => today());
          await page.evaluate(
            st => {
              localStorage.setItem("extra", JSON.stringify(st.extraCats));
              delete st.extraCats;
              localStorage.setItem("tally:v1", JSON.stringify(st));
            },
            sampleState(t, 16)
          );
          await page.reload();
          await page.evaluate(() => document.fonts.ready);
          for (const s of SCALES)
            for (const k of [12, 14, 16])
              for (const long of [["Personal care", "Versicherung"], ["Travel and holidays"]]) {
                const tag =
                  "ring-" + dev.id + "@" + s + (lang === "en" ? "" : "-" + lang) + "-" + k + "-" + long.length;
                await page.evaluate(
                  ([s, k, long]) => {
                    window.__fontScale = s;
                    applyTextScale();
                    const extra = JSON.parse(localStorage.getItem("extra"));
                    S.cats = S.cats.filter(c => !c.id.startsWith("x"));
                    /* the long names first, so every count shows them, then the notebook's own */
                    const outs = long
                      .map((name, i) => ({ ...extra[i], name }))
                      .concat(S.cats.filter(c => c.kind === "out"));
                    outs.forEach((c, i) => (c.hidden = i >= k));
                    S.cats = outs.concat(S.cats.filter(c => c.kind !== "out"));
                    V.screen = "home";
                    render();
                    scrollTo(0, 0);
                  },
                  [s, k, long]
                );
                const r = await page.evaluate(ringNames);
                if (r.out.length || ALL_SHOTS) await page.screenshot({ path: OUT + "/" + tag + ".png" });
                ringSeen[r.named ? "named" : "bare"].push(tag);
                if (r.out.length) summary[tag] = r.out;
              }
          if (errors.length) summary["ring-" + dev.id + "-" + lang + " errors"] = errors;
          await ctx.close();
        }
      ok(
        /* where shorter names fit is left to the measuring (on a phone at 1× "Personal care" sits at the edge, and a
         headless browser's text widths differ by a hair): some ring shows them; every name shown is whole or, too
         long, cut to "…", and none crosses (summary) */
        ringSeen.named.some(x => x.endsWith("-2")) && ringSeen.named.some(x => x.endsWith("-1")),
        "Home's ring shows its names, a long one ending in … rather than leaving them all out (issue #85) " +
          JSON.stringify(ringSeen)
      );
    }
    /* History's rows on phones 320–393 px wide, at both text sizes, in English, German and Russian (docs/decisions.md,
     2026-11-07): a row whose title the amount beside it would cut stacks (.stacked) and shows its whole title; a row
     left side by side has its whole title too; nothing else on the screen breaks */
    const rowSeen = {};
    if (!ONLY.length && !SIZES.length)
      for (const lang of ["en", "de", "ru"]) {
        const ctx = await browser.newContext({
          uiLang: lang,
          viewport: { width: 393, height: 852 },
          deviceScaleFactor: 1,
          isMobile: true,
          reducedMotion: "reduce",
          hasTouch: true,
          locale: LANG_LOCALE[lang] || "en-US",
        });
        await ctx.addInitScript(() => {
          window.__fontScale = 1;
          window.Android = {
            getColors: () => null,
            setBars() {},
            setReminders() {},
            takeActions: () => "[]",
            requestNotifications() {},
            saveFile() {},
            fontScale: () => window.__fontScale,
          };
        });
        const page = await ctx.newPage();
        const errors = [];
        page.on("pageerror", e => errors.push(e.message));
        await page.goto(appUrl);
        const t = await page.evaluate(() => today());
        await page.evaluate(
          st => {
            delete st.extraCats;
            localStorage.setItem("tally:v1", JSON.stringify(st));
          },
          sampleState(t, 12)
        );
        await page.reload();
        await page.evaluate(() => {
          const d = today(),
            e = (id, type, amount, account, more) =>
              S.txns.push({ id, ts: 9000 + S.txns.length, date: d, type, amount, account, note: "", ...more });
          S.loans.push({
            id: "L9",
            kind: "lend",
            person: "Maximiliane Hoffmann-Lindqvist",
            account: "c",
            date: d,
            note: "",
            status: "open",
          });
          e("c9d", "loan", 1000, "c", { dir: "out", loan: "L9", principal: true, onTop: 150, feeId: "c9c" });
          e("c9c", "loan", 100, "c", { dir: "out", loan: "L9", principal: true, feeOf: "c9d" });
          e("c9e", "expense", 1000, "b", { cat: "food", payee: "Restaurant am Marktplatz", feeId: "c9x" });
          e("c9x", "expense", 150, "b", { cat: "food", feeOf: "c9e" });
          e("c9t", "loan", 300, "c", { dir: "in", loan: "L1", feeId: "c9tt" });
          e("c9tt", "income", 25, "c", { cat: "otherin", feeOf: "c9t" });
          e("c9b", "loan", 2600, "s", { dir: "out", loan: "L2", feeId: "c9bc" });
          e("c9bc", "expense", 5, "s", { cat: "fees", feeOf: "c9b" });
          save();
        });
        await page.evaluate(() => document.fonts.ready);
        for (const w of [320, 360, 384, 393])
          for (const s of SCALES)
            for (const [view, f] of [
              ["all", {}],
              ["lent", { kind: "lend" }],
            ]) {
              await page.setViewportSize({ width: w, height: 800 });
              const tag = "rows-" + w + "@" + s + (lang === "en" ? "" : "-" + lang) + "-" + view;
              const r = await page.evaluate(
                ([s, f]) => {
                  window.__fontScale = s;
                  applyTextScale();
                  closeSheet();
                  openHistory(f);
                  scrollTo(0, 0);
                  const near = [...document.querySelectorAll("#app .tx.en")].filter(
                    e => e.getBoundingClientRect().top < innerHeight
                  );
                  const cut = e => {
                    const d = e.querySelector(".d");
                    return d.scrollHeight > d.clientHeight + 1;
                  };
                  return {
                    tight: !!document.querySelector("#app .list.tight"),
                    stacked: near.filter(e => e.classList.contains("stacked")).map(e => e.dataset.v),
                    cut: near.filter(cut).map(e => e.dataset.v + (e.classList.contains("stacked") ? " (stacked)" : "")),
                  };
                },
                [s, f]
              );
              await page.waitForTimeout(80);
              const probs = await page.evaluate(inspect);
              if (probs.length || r.cut.length || ALL_SHOTS) await page.screenshot({ path: OUT + "/" + tag + ".png" });
              if (probs.length) summary[tag] = probs;
              if (r.cut.length) summary[tag] = (summary[tag] || []).concat("titles cut: " + r.cut.join(", "));
              if (r.tight && r.stacked.length) summary[tag] = (summary[tag] || []).concat("stacked in a tight list");
              rowSeen[tag] = r.stacked;
            }
        if (errors.length) summary["rows-" + lang + " errors"] = errors;
        await ctx.close();
      }
    if (Object.keys(rowSeen).length)
      ok(
        ["", "-de", "-ru"].every(l => (rowSeen["rows-393@1" + l + "-lent"] || []).includes("c9d")),
        "at 393 px and 1×, Maximiliane's row stacks in every language " +
          JSON.stringify(Object.fromEntries(Object.entries(rowSeen).filter(([, v]) => v.length)))
      );

    /* figures never break across lines ("BDT 2,443.0 / 0" in a fix's boxes, 1.5.3 beta): one row of each kind is
     opened (by the tap's own path, rowToggle) at the widths and text sizes where they used to break, and the loan
     sheet's figures checked too. A money figure (digits with a separator, its currency joined to it) whose characters
     sit on two lines fails; a box too narrow moves to its own line, and a figure too wide is set smaller (fitFigures) */
    {
      const ctx = await browser.newContext({
        viewport: { width: 360, height: 800 },
        deviceScaleFactor: 1,
        isMobile: true,
        reducedMotion: "reduce",
        hasTouch: true,
        locale: "en-US",
      });
      await ctx.addInitScript(() => {
        window.__fontScale = 1;
        window.Android = {
          getColors: () => null,
          setBars() {},
          setReminders() {},
          takeActions: () => "[]",
          requestNotifications() {},
          saveFile() {},
          fontScale: () => window.__fontScale,
        };
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      await page.goto(appUrl);
      const t = await page.evaluate(() => today());
      await page.evaluate(st => localStorage.setItem("tally:v1", JSON.stringify(st)), figureState(t));
      await page.reload();
      await page.evaluate(() => document.fonts.ready);
      const ROWS = ["XP", "INC", "TR", "TRX", "D1", "P1", "D3", "P2", "FX", "FX0", "FXP", "L1A", "F", "H"];
      const broken = {};
      for (const w of [320, 360, 375, 384, 390, 412])
        for (const s of [0.85, 1, 1.1, 1.15, 1.2, 1.3]) {
          await page.setViewportSize({ width: w, height: 800 });
          const tag = w + "@" + s;
          for (const id of ROWS.concat("loan:L1", "loan:L2")) {
            const r = await page.evaluate(
              async ([s, id]) => {
                const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
                window.__fontScale = s;
                applyTextScale();
                closeSheet();
                let box;
                if (id.startsWith("loan:")) {
                  loanOpen(id.slice(5));
                  await frame();
                  box = document.querySelector("#sheet .hero");
                } else {
                  V.open = "";
                  openHistory();
                  const row = document.querySelector('#app .tx[data-v="' + id + '"]');
                  if (!row) return ["no row"];
                  row.scrollIntoView({ block: "center" });
                  rowToggle(row, id);
                  await frame();
                  box = document.querySelector('#app .txo[data-v="' + id + '"]');
                }
                if (!box) return ["not opened"];
                const re =
                    /[−\-+]?(?:[^\s\d]{1,4}[\u00a0\u202f]?)?\d[\d,.\u00a0\u202f]*[,.]\d+(?:[\u00a0\u202f][^\s\d]{1,4})?/g,
                  out = [],
                  walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
                for (let n; (n = walk.nextNode());) {
                  if (!n.parentElement || !n.parentElement.getClientRects().length) continue;
                  for (const m of n.data.matchAll(re)) {
                    const g = document.createRange();
                    g.setStart(n, m.index);
                    g.setEnd(n, m.index + m[0].length);
                    const tops = new Set(
                      [...g.getClientRects()].filter(q => q.width > 0).map(q => Math.round(q.top / 3))
                    );
                    if (tops.size > 1) out.push(m[0] + " in ." + n.parentElement.className);
                  }
                }
                /* an account's dot stays on the line of its name's first letter (a transfer's "● Everyday → ● Cash") */
                const row = box.previousElementSibling;
                (row && row.classList.contains("tx") ? [row, box] : [box]).forEach(b =>
                  b.querySelectorAll(".adot").forEach(d => {
                    const n = d.nextSibling,
                      g = document.createRange();
                    if (!n || !n.textContent) return;
                    const tn = n.nodeType === 3 ? n : document.createTreeWalker(n, NodeFilter.SHOW_TEXT).nextNode();
                    if (!tn) return;
                    g.setStart(tn, 0);
                    g.setEnd(tn, 1);
                    const a = d.getClientRects()[0],
                      c = g.getClientRects()[0];
                    if (a && c && Math.abs(a.top + a.height / 2 - (c.top + c.height / 2)) > c.height / 2)
                      out.push("dot apart from " + tn.data);
                  })
                );
                /* a figure set smaller still has to fit its box (never cut) */
                box.querySelectorAll(FIGS).forEach(el => {
                  if (el.parentElement.scrollWidth > el.parentElement.clientWidth + 1)
                    out.push(el.textContent + " cut in ." + el.parentElement.className);
                });
                return out;
              },
              [s, id]
            );
            if (r.length) {
              broken[tag + " " + id] = r;
              await page.screenshot({ path: OUT + "/figures-" + tag + "-" + id.replace(":", "-") + ".png" });
            }
          }
        }
      ok(
        !Object.keys(broken).length && !errors.length,
        "opened rows and the loan sheet never break or cut a figure, nor part an account's dot from its name, at 320–412 px " +
          "and 0.85–1.3× text " +
          JSON.stringify({ broken, errors })
      );
      await ctx.close();
    }
    /* an upright phone with its keyboard open (a short window on a tall screen) keeps the upright layout */
    {
      const ctx = await browser.newContext({
        viewport: { width: 360, height: 330 },
        screen: { width: 360, height: 800 },
        isMobile: true,
      });
      const page = await ctx.newPage();
      await page.goto(appUrl);
      const t = await page.evaluate(() => today());
      await page.evaluate(
        st => localStorage.setItem("tally:v1", JSON.stringify(st)),
        Object.assign(sampleState(t, 12), { extraCats: undefined })
      );
      await page.reload();
      const cls = await page.evaluate(() => [
        document.body.classList.contains("land"),
        document.body.classList.contains("rail"),
      ]);
      ok(!cls[0] && !cls[1], "an upright phone with the keyboard open stays upright: " + JSON.stringify(cls));
      await ctx.close();
    }
  }
  console.log(
    "Charges label: " + JSON.stringify(Object.fromEntries(Object.entries(chgSeen).map(([k, v]) => [k, v.length])))
  );
  ok(!chgSeen.none, "the Charges label is never left out " + JSON.stringify(chgSeen.none || []));
  if (first && !ONLY.length && !SIZES.length) {
    ok(
      (chgSeen.up || []).some(x => x.startsWith("small-16x9@1.3")) &&
        (chgSeen.cut || []).some(x => x.startsWith("phone-landscape@1.3")) &&
        (chgSeen.corner || []).length > 0,
      "the Charges label takes its own line where a tile reaches into its corner (sideways, with the ring a little " +
        "smaller where the room above it is short), and keeps its corner elsewhere " +
        JSON.stringify([chgSeen.up, chgSeen.cut])
    );
  }
  const keys = Object.keys(summary);
  for (const k of keys) console.log("  " + k + "\n    - " + summary[k].join("\n    - "));
  ok(keys.length === 0, "no layout problems in " + mine.length + " sizes and languages");
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exitCode = fails ? 1 : 0;
})().catch(e => {
  console.error(e);
  process.exit(1);
});
