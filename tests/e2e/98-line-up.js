// A heading, and the small line over or under a card, start above the words in that card: the card's own spacing further
// in than its edge, on every screen and in every sheet that has them, and what stands at the end of a month's heading ends
// above the amounts.
const { chromium, appUrl, launchOptions } = require("./harness");
const J = JSON.stringify;
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const D = "2026-06-17";
const loanRow = (id, more) => ({ id, ts: 5, type: "loan", account: "b", note: "", ...more });
const book = {
  v: 9,
  settings: { cur: "USD", lastCheck: D, backupAsk: D, week: 1, clock: "24" },
  accounts: [
    { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 500 },
    { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 80 },
    { id: "k", name: "Card", type: "card", currency: "USD", opening: -40 },
  ],
  txns: [
    { id: "e", ts: 1, date: "2026-06-10", type: "expense", amount: 12.5, account: "b", cat: "food", note: "Lunch" },
    { id: "i", ts: 2, date: "2026-06-11", type: "income", amount: 900, account: "b", cat: "income", note: "" },
    { id: "m", ts: 3, date: "2026-05-11", type: "expense", amount: 7, account: "c", cat: "food", note: "Lunch" },
    loanRow("l1", { date: "2026-05-01", amount: 150, dir: "in", principal: true, loan: "L", due: "2026-06-20" }),
    loanRow("l2", { date: "2026-06-05", amount: 20, dir: "out", principal: false, loan: "L" }),
    loanRow("l3", { date: "2026-06-05", amount: 30, dir: "out", principal: true, loan: "O" }),
    {
      id: "t1",
      ts: 9,
      date: "2026-06-12",
      type: "adjust",
      amount: -40,
      account: "b",
      asset: "g",
      aname: "Shares",
      worth: 40,
    },
  ],
  loans: [
    { id: "L", kind: "borrow", person: "Maya", account: "b", date: "2026-05-01", note: "", status: "open" },
    { id: "O", kind: "lend", person: "Sam", account: "b", date: "2026-06-05", note: "", status: "open" },
  ],
  assets: [{ id: "g", name: "Shares", type: "stock", currency: "USD", value: 8500, ts: 1 }],
};
/* every heading and small line that has a card (a list) right over or under it, or is one of Settings' own: how far
   inside the card it starts, beside how far inside its first words (or its picture) do */
const lines = () => {
  const root = [...document.querySelectorAll("#sheet .p, #sheet2 .p")].pop() || document.querySelector("#app"),
    from = (r, edge) => Math.round((r.left - edge.left) * 10) / 10,
    words = e => {
      const w = document.createTreeWalker(e, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const text = n.nodeType === 3,
          g = document.createRange();
        if (text ? !n.textContent.trim() : !(/** @type {Element} */ (n).matches(".emb, svg"))) continue;
        if (text) g.selectNodeContents(n);
        const r = text ? g.getClientRects()[0] : /** @type {Element} */ (n).getBoundingClientRect();
        if (r && r.width) return r;
      }
      return null;
    },
    out = [];
  let card = null;
  for (const e of root.querySelectorAll(".sec, .hint, .lbl.set, .hmon, .ssec > p")) {
    const at = words(e);
    if (!at || /center/.test(getComputedStyle(e).textAlign) || e.closest(".list, .starter, .card")) continue;
    const near = [e.nextElementSibling, e.previousElementSibling, e.parentElement.nextElementSibling]
      .map(x => x && (x.matches(".list") ? x : x.matches(".rechead, .hsec, .dayh") ? null : x.querySelector(".list")))
      .find(x => x && x.getClientRects().length);
    card = near || (e.closest(".ssec, .hsec") && root.querySelector(".list")) || null;
    if (!card) continue;
    const box = card.getBoundingClientRect(),
      end = e.matches(".hmon") && e.querySelector(".hcol"),
      figs = end && card.querySelector(".a");
    out.push({
      what: e.className + " " + e.textContent.trim().slice(0, 24),
      at: from(at, box),
      its: from(words(card), box),
      end: figs ? Math.round(end.getBoundingClientRect().right - figs.getBoundingClientRect().right) : 0,
    });
  }
  return out;
};
const places = {
  Assets: () => (V.screen = "assets"),
  Liabilities: () => (V.screen = "liabs"),
  History: () => (V.screen = "history"),
  Settings: () => (V.screen = "settings"),
  "a loan": () => loanOpen("L"),
  "a lending": () => loanOpen("O"),
  "an asset": () => assetOpen("g"),
  "recent searches": () => (recentSave(["coins", "gift"]), openFind()),
  "a search": () => (openFind(), findInput("lunch"), findDraw()),
  "an earlier backup": () => daysSheet(["2026-06-16", "2026-06-15"]),
};
(async () => {
  for (const [name, size] of /** @type {[string, any][]} */ ([
    ["phone", { width: 360, height: 780 }],
    ["sideways", { width: 800, height: 360 }],
    ["tablet", { width: 1000, height: 760 }],
  ])) {
    const browser = await chromium.launch(launchOptions),
      ctx = await browser.newContext({ viewport: size, isMobile: true, hasTouch: true, locale: "en-US" }),
      page = await ctx.newPage(),
      errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(appUrl);
    await page.evaluate(o => {
      S = migrate(o);
      commit();
    }, book);
    let all = 0;
    for (const [what, go] of Object.entries(places)) {
      await page.evaluate(
        "(()=>{closePop();closeSheet();if(V.find)findEnd();(" + go + ")();if(!V.find)render();scrollTo(0,0)})()"
      );
      await page.waitForTimeout(350);
      const l = await page.evaluate(lines),
        off = l.filter(x => Math.abs(x.at - x.its) > 0.6 || Math.abs(x.end) > 1);
      all += l.length;
      ok(
        l.length && !off.length,
        name + ", " + what + ": " + l.length + " lines start above their card's words " + J(off)
      );
    }
    ok(all > 18, name + ": " + all + " lines looked at");
    ok(!errors.length, name + ": no page errors " + J(errors));
    await browser.close();
  }
  process.exit(fails ? 1 : 0);
})();
