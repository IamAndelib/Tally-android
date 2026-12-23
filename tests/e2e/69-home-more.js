// Categories on Home and under More (#69): any number of categories, up to 24 of each kind on Home and the rest under
// "More", still in the entry form. What is stored (`home: false`, only on a category that is off Home), what migrate()
// makes of any save, the ring's More tile and its places, the entry form's two pages, and Settings.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const J = x => JSON.stringify(x);

(async () => {
  const browser = await chromium.launch(launchOptions),
    errors = [];
  const open = async (o = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "en-US", ...o }),
      page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(appUrl);
    /* a notebook of its own: o.cats goes over the starting ones ({id: fields}), o.more adds that many spending (or
       o.moreIn received) categories named X1, X2, … */
    await page.evaluate(() => {
      window.seed = (o = {}) => {
        BACKTO = null;
        closeSheet();
        closePop();
        hideSnack();
        const d = blank(),
          cats = d.cats.map(c => ({ ...c, ...(o.cats || {})[c.id] }));
        for (const [n, kind] of [
          [o.more || 0, "out"],
          [o.moreIn || 0, "in"],
        ])
          for (let i = 1; i <= n; i++)
            cats.push({ id: "x" + kind + i, name: "X" + i, e: "", i: "label", c: "#2a78d6", kind, ...o.extra });
        S = migrate({
          ...d,
          settings: { ...d.settings, cur: "USD", lastCheck: today(), backupAsk: today(), home: "month" },
          accounts: [{ id: "b", name: "Bank", type: "bank", currency: "USD", opening: 5000 }],
          cats,
          txns: (o.txns || []).map((t, i) => ({
            id: "t" + i,
            ts: i + 1,
            date: "2026-06-10",
            type: "expense",
            account: "b",
            note: "",
            ...t,
          })),
        });
        homePeriod();
        V.screen = o.screen || "home";
        commit();
        return S.cats.length;
      };
      window.ids = l => l.map(c => c.id);
    });
    return { ctx, page };
  };

  // ---- 1. what is stored, and what migrate() makes of any save
  {
    const { ctx, page } = await open();
    let r = await page.evaluate(() => {
      seed({ cats: { fun: { home: false }, food: { home: true }, bills: { home: "no" }, health: { home: 0 } } });
      const a = S.cats.map(c => [c.id, c.home, "home" in c]).filter(x => x[2]);
      save();
      loadState();
      return { a, b: S.cats.filter(c => "home" in c).map(c => c.id), more: ids(moreCats("out")), v: S.v };
    });
    ok(J(r.a) === '[["fun",false,true]]', "only exactly false is off Home, and only that is stored " + J(r.a));
    ok(
      J(r.b) === '["fun"]' && J(r.more) === '["fun"]' && r.v === 8,
      "it stays so after a reload, still data v8 " + J(r)
    );

    r = await page.evaluate(() => {
      const n = blank().cats.filter(c => c.kind === "out").length;
      seed({ more: 30 - n });
      const all = ids(shownCats("out")),
        home = ids(homeCats("out")),
        more = ids(moreCats("out"));
      return {
        n: all.length,
        home: home.length,
        more: more.length,
        same: JSON.stringify(home.concat(more)) === JSON.stringify(all),
      };
    });
    ok(J(r) === J({ n: 30, home: 24, more: 6, same: true }), "30 on Home at once: the first 24 stay, in order " + J(r));
    r = await page.evaluate(() => {
      const n = blank().cats.filter(c => c.kind === "in").length;
      seed({ moreIn: 26 - n });
      return [homeCats("in").length, moreCats("in").length, homeFull("in"), homeFull("out")];
    });
    ok(J(r) === "[24,2,true,false]", "the same for received ones: 24 and 2 " + J(r));
    r = await page.evaluate(() => {
      const off = Object.fromEntries(blank().cats.map(c => [c.id, { home: false }]));
      off.groceries.hidden = true;
      seed({ cats: off });
      return {
        home: ids(homeCats("out")),
        inn: homeCats("in").length,
        hidden: shownCats("out").some(c => c.id === "groceries"),
      };
    });
    ok(
      J(r) === J({ home: ["food"], inn: 1, hidden: false }),
      "all off Home: the first shown one of each kind is on it; hidden ones never count " + J(r)
    );

    // nothing about entries or balances depends on it, and an older version reads the save
    r = await page.evaluate(() => {
      const n = blank().cats.filter(c => c.kind === "out").length;
      seed({ more: 30 - n });
      const txns = S.cats.map((c, i) => ({
        type: c.kind === "in" ? "income" : "expense",
        cat: c.id,
        amount: i + 1.5,
      }));
      seed({ more: 30 - n, txns });
      const before = JSON.stringify([S.txns, balances()]),
        names = S.cats.map(c => [c.id, c.name, c.hidden]);
      setHome("out", ["food", "xout20"]);
      const kept = JSON.stringify([S.txns, balances()]) === before;
      /* 1.5.9 keeps no field it doesn't know: its save is this one without `home` */
      const old = JSON.parse(JSON.stringify(S));
      old.cats.forEach(c => delete c.home);
      const back = migrate(old);
      S = back;
      RBC = null;
      return {
        kept,
        n: back.cats.length,
        home: homeCats("out").length,
        more: moreCats("out").length,
        same: JSON.stringify([S.txns, balances()]) === before,
        names: JSON.stringify(back.cats.map(c => [c.id, c.name, c.hidden])) === JSON.stringify(names),
      };
    });
    ok(r.kept, "off Home: no entry and no balance changes");
    ok(
      r.same && r.names && r.home === 24 && r.more === 6,
      "saved again by an older version and back: every entry, balance and name, 24 on Home and 6 under More " + J(r)
    );
    r = await page.evaluate(() => {
      seed();
      setHome("out", ["fun", "food", "nothing", "income"]);
      return {
        home: ids(homeCats("out")),
        more: ids(moreCats("out")),
        inn: homeCats("in").length,
        stored: S.cats.filter(c => c.home !== undefined && c.home !== false).length,
      };
    });
    ok(
      J(r.home) === '["food","fun"]' && r.more.length === 9 && r.inn === 3 && !r.stored,
      "setHome: exactly those of that kind, in their own order; the rest under More " + J(r)
    );
    r = await page.evaluate(() => {
      seed();
      setHome("out", ["fun", "food", "bills"]);
      S.cats.find(c => c.id === "health").hidden = true;
      const at = () => S.cats.map(c => c.id);
      const before = at();
      S.cats = keepOrder(S.cats, ["bills", "food", "fun"]);
      const after = at();
      return {
        moved: ids(homeCats("out")),
        rest: before.every((id, i) => ["fun", "food", "bills"].includes(id) || after[i] === id),
        n: after.length,
      };
    });
    ok(
      J(r.moved) === '["bills","food","fun"]' && r.rest,
      "dragged ones take each other's places; More's and hidden ones keep theirs " + J(r)
    );
    await ctx.close();
  }

  ok(!errors.length, "no page errors " + J(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exitCode = fails ? 1 : 0;
})().catch(e => {
  console.error(e);
  process.exit(1);
});
