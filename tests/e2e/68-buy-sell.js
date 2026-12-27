// Buying and selling assets (#60, #72): an entry that moves money between an account and an asset. What it is stored as,
// what it does to the asset when it is saved, edited or deleted, what an older version makes of it, and that it never
// counts as spending or income.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const J = x => JSON.stringify(x);

const GOLD = {
    id: "g",
    name: "Gold 22K",
    i: "diamond",
    e: "",
    c: "#c98500",
    currency: "USD",
    value: 2180,
    qty: 20,
    unit: "g",
    price: 109,
    asOf: "2026-05-28",
  },
  LAPTOP = { id: "l", name: "Laptop", i: "laptop", e: "", c: "#2a78d6", currency: "USD", value: 900 },
  /* a buy of 10 g and a sale of 5 g, as saved */
  BUY = {
    id: "b1",
    ts: 1,
    date: "2026-06-10",
    type: "adjust",
    amount: -1090,
    account: "b",
    note: "Bought 10 g of Gold 22K",
    side: true,
    asset: "g",
    aname: "Gold 22K",
    worth: 1090,
    qty: 10,
    unit: "g",
  },
  SALE = {
    ...BUY,
    id: "s1",
    ts: 2,
    date: "2026-06-11",
    amount: 530,
    note: "Sold 5 g of Gold 22K",
    worth: 545,
    qty: 5,
  };

(async () => {
  const browser = await chromium.launch(launchOptions),
    errors = [];
  const open = async (o = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "en-US", ...o }),
      page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(appUrl);
    return { ctx, page };
  };
  const seed = (page, o = {}) =>
    page.evaluate(o => {
      BACKTO = null; // a form left open goes back nowhere
      closeSheet();
      closePop();
      hideSnack();
      const d = blank();
      S = migrate({
        ...d,
        settings: { ...d.settings, cur: "USD", lastCheck: today(), backupAsk: today(), ...o.settings },
        accounts: o.accounts || [
          { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 5000 },
          { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 232 },
        ],
        assets: o.assets || [],
        txns: o.txns || [],
      });
      V.screen = "assets";
      commit();
    }, o);

  // ---- 1. what is stored, and what comes back from a save or a backup
  {
    const { ctx, page } = await open();
    const r = await page.evaluate(
      ([g, b, s]) => {
        const one = (t, assets = [g]) => {
          const n = migrate({
            ...blank(),
            settings: { ...blank().settings, cur: "USD" },
            accounts: [{ id: "b", name: "Bank", type: "bank", currency: "USD", opening: 5000 }],
            assets,
            txns: [].concat(t),
          });
          return n;
        };
        const fee = { id: "f1", ts: 3, date: b.date, type: "expense", amount: 65, account: "b", cat: "fees", note: "" },
          sold = { ...g, qty: 0, value: 0, sold: true };
        return {
          same: [b, s].map(t => JSON.stringify(one(t).txns[0]) === JSON.stringify(one(one(t).txns[0]).txns[0])),
          buy: one(b).txns[0],
          memo: one({ ...b, memo: "From Sam" }).txns[0].memo,
          fee: one([
            { ...b, feeId: "f1" },
            { ...fee, feeOf: "b1" },
          ]).txns.map(t => [t.id, t.feeId, t.feeOf]),
          two: one([b, { ...b, id: "b2", ts: 5 }]).txns.length,
          gone: one(b, []).txns[0],
          odd: [
            one({ ...b, qty: "x" }).txns[0],
            one({ ...b, qty: -3 }).txns[0],
            one({ ...b, worth: "x" }).txns[0],
            one({ ...b, amount: 0 }).txns[0],
            one({ ...b, unit: 7, aname: {} }).txns[0],
          ],
          sold: one([], [sold]).assets[0],
          soldPlain: one([], [{ id: "l", name: "Laptop", currency: "USD", value: 0, sold: true }]).assets[0],
          soldOdd: [
            one([], [{ ...sold, value: 5 }]).assets[0],
            one([], [{ ...sold, sold: "yes" }]).assets[0],
            one([], [{ ...sold, price: "x" }]).assets[0],
          ],
          v: blank().v,
        };
      },
      [GOLD, BUY, SALE]
    );
    ok(r.v === 8, "the data format stays 8");
    ok(J(r.same) === "[true,true]", "a buy and a sale read the same again");
    ok(
      r.buy.asset === "g" && r.buy.qty === 10 && r.buy.unit === "g" && r.buy.worth === 1090 && r.buy.side === true,
      "every field is kept: " + J(r.buy)
    );
    ok(r.memo === "From Sam", "the person's own note is kept");
    ok(
      J(r.fee) ===
        J([
          ["b1", "f1", null],
          ["f1", null, "b1"],
        ]),
      "with its charge: " + J(r.fee)
    );
    ok(r.two === 2, "two on one day stay two");
    ok(r.gone.asset === "g" && r.gone.aname === "Gold 22K" && r.gone.amount === -1090, "kept when its asset is gone");
    ok(
      !("qty" in r.odd[0]) && !("qty" in r.odd[1]) && r.odd[2].worth === 0 && r.odd[4].unit === "7",
      "odd figures are left out, the money stays: " + J(r.odd)
    );
    ok(r.odd.slice(0, 3).every(t => t.amount === -1090) && !r.odd[3].asset, "no money moved: a plain fix");
    ok(
      r.sold.sold === true && r.sold.qty === 0 && r.sold.unit === "g" && r.sold.price === 109 && r.sold.value === 0,
      "sold out, its unit and price are remembered: " + J(r.sold)
    );
    ok(r.soldPlain.sold === true && !("qty" in r.soldPlain), "sold, without a quantity: " + J(r.soldPlain));
    ok(
      !("sold" in r.soldOdd[0]) && !("sold" in r.soldOdd[1]) && r.soldOdd[2].sold && !("qty" in r.soldOdd[2]),
      "a worth wins over the mark: " + J(r.soldOdd)
    );
    await ctx.close();
  }

  // ---- 2. it moves the account's balance and nothing else; a charge is spending
  {
    const { ctx, page } = await open();
    const fee = {
      id: "f1",
      ts: 3,
      date: BUY.date,
      type: "expense",
      amount: 65,
      account: "b",
      cat: "fees",
      note: "",
      feeOf: "b1",
    };
    await seed(page, { assets: [GOLD], txns: [{ ...BUY, feeId: "f1" }, fee, SALE] });
    const r = await page.evaluate(() => {
      const list = S.txns;
      return {
        bal: balances(),
        worth: netWorth(),
        spend: list.filter(isSpend).map(t => [t.amount, spendCat(t)]),
        got: list.filter(t => t.type === "income").length,
        fix: fixFor({ type: "expense", date: "2026-06-01", amount: 5, account: "b", cat: "food" }),
        title: list.filter(isTrade).map(tradeNote),
      };
    });
    ok(J(r.bal) === J({ b: 4375, c: 232 }), "balances: " + J(r.bal));
    ok(J(r.worth) === J({ USD: 4375 + 232 + 2180 }), "net worth: " + J(r.worth));
    ok(J(r.spend) === J([[65, "_charges"]]) && !r.got, "only the charge is spending, in Charges: " + J(r.spend));
    ok(r.fix === null, "an entry is never taken out of it");
    ok(
      J(r.title.map(x => x.replace(/\u00a0/g, " "))) === J(["Bought 10 g of Gold 22K", "Sold 5 g of Gold 22K"]),
      "its words: " + J(r.title)
    );
    /* trying a change on copies leaves the assets alone, also when it throws them about */
    const t = await page.evaluate(() => {
      const was = JSON.stringify(S.assets),
        out = [];
      balancesAfter(() => deleteEntries(["b1"]));
      out.push(JSON.stringify(S.assets) === was);
      tryChange(() => (deleteEntries(["b1", "s1"]), false));
      out.push(JSON.stringify(S.assets) === was && S.txns.length === 3);
      return out;
    });
    ok(J(t) === "[true,true]", "a change tried on copies leaves the assets as they are");
    await ctx.close();
  }

  // ---- 3. deleting it puts the asset back, and Undo brings both back
  {
    const { ctx, page } = await open();
    const del = (ids, o) =>
      seed(page, o).then(() =>
        page.evaluate(ids => {
          const was = JSON.stringify([S.assets, S.txns]);
          withUndo("x", () => deleteEntries(ids));
          const now = { assets: JSON.parse(JSON.stringify(S.assets)), bal: balances().b, n: S.txns.length };
          $('#snack [data-act="undo"]').click();
          return { ...now, undone: JSON.stringify([S.assets, S.txns]) === was };
        }, ids)
      );
    const both = { assets: [GOLD], txns: [BUY, SALE] };
    let r = await del(["b1"], both);
    ok(r.assets[0].qty === 10 && r.assets[0].value === 1090 && r.bal === 5530 && r.undone, "a buy deleted: " + J(r));
    r = await del(["s1"], both);
    ok(r.assets[0].qty === 25 && r.assets[0].value === 2725 && r.bal === 3910 && r.undone, "a sale deleted: " + J(r));
    const small = { ...GOLD, qty: 5, value: 545 };
    for (const ids of [
      ["b1", "s1"],
      ["s1", "b1"],
    ]) {
      r = await del(ids, { assets: [small], txns: [{ ...BUY, start: true }, SALE] });
      ok(!r.assets.length && r.undone, "both deleted, nothing left and nothing recorded: the asset goes: " + J(r));
    }
    r = await del(["b1"], { assets: [small], txns: [BUY, SALE] });
    ok(r.assets[0].sold && r.assets[0].qty === 0 && r.assets[0].value === 0, "never below nothing: " + J(r.assets));
    const out = { ...GOLD, qty: 0, value: 0, sold: true };
    r = await del(["s1"], { assets: [out], txns: [BUY, SALE] });
    ok(
      !("sold" in r.assets[0]) && r.assets[0].qty === 5 && r.assets[0].value === 545,
      "a sale of the last of it: back"
    );
    /* without a quantity: its worth */
    const lb = { ...BUY, id: "lb", asset: "l", aname: "Laptop", amount: -900, worth: 900, start: true };
    delete lb.qty;
    delete lb.unit;
    r = await del(["lb"], { assets: [{ ...LAPTOP, value: 700 }], txns: [lb] });
    ok(!r.assets.length && r.undone, "the buy it came with deleted: it goes, whatever it is worth now: " + J(r));
    r = await del(["lb"], { assets: [{ ...LAPTOP, value: 1200 }], txns: [{ ...lb, start: false, worth: 300 }] });
    ok(r.assets[0].value === 900, "more put into it, deleted: " + J(r.assets));
    const ls = { ...lb, id: "ls", amount: 600, worth: 900 };
    delete ls.start;
    r = await del(["ls"], { assets: [{ ...LAPTOP, value: 0, sold: true }], txns: [ls] });
    ok(r.assets[0].value === 900 && !("sold" in r.assets[0]), "a whole sale deleted: yours again: " + J(r.assets));
    /* a quantity given later, or taken away */
    r = await del(["x1"], { assets: [GOLD], txns: [{ ...lb, id: "x1", asset: "g", start: false, worth: 1090 }] });
    ok(r.assets[0].qty === 10 && r.assets[0].value === 1090, "bought before it had a quantity: " + J(r.assets));
    r = await del(["b1"], { assets: [{ ...LAPTOP, id: "g", value: 2180 }], txns: [BUY] });
    ok(r.assets[0].value === 1090, "bought while it had a quantity: " + J(r.assets));
    r = await del(["b1"], { assets: [], txns: [BUY] });
    ok(!r.assets.length && r.bal === 5000, "its asset gone: only the money: " + J(r));
    await ctx.close();
  }

  // ---- 4. accounts joined or deleted: the asset stays as it is
  {
    const { ctx, page } = await open();
    await seed(page, { assets: [GOLD], txns: [BUY, SALE] });
    let r = await page.evaluate(() => {
      const all = () => {
          const b = balances();
          return Object.keys(b).reduce((a, k) => a + b[k], 0);
        },
        was = all();
      moveAccount("b", "c");
      return { same: all() === was, gold: S.assets[0].qty, on: S.txns.filter(isTrade).map(t => t.account) };
    });
    ok(r.same && r.gold === 20 && J(r.on) === '["c","c"]', "joined to another account: " + J(r));
    for (const keep of [true, false]) {
      await seed(page, { assets: [GOLD], txns: [BUY, SALE] });
      r = await page.evaluate(k => (dropAccount("b", k), { gold: S.assets[0], n: S.txns.length }), keep);
      ok(r.gold.qty === 20 && r.gold.value === 2180 && !r.n, "its account deleted, keep " + keep + ": " + J(r));
    }
    await ctx.close();
  }

  // ---- 5. the form, from the asset's own sheet
  const text = (page, sel) =>
      page.evaluate(
        s => [...document.querySelectorAll(s)].map(e => e.textContent.replace(/[\u00a0\u2060]/g, " ")).join("|"),
        sel
      ),
    tap = async (page, sel) => {
      /* a saved form goes back to the asset's own sheet: closed first to reach the screen behind it */
      if (sel.startsWith("#app")) await page.evaluate(() => ((BACKTO = null), closeSheet()));
      await page.click(sel);
      await page.waitForTimeout(380);
    },
    act = (page, a, v) => tap(page, `#sheet [data-act="${a}"]` + (v ? `[data-v="${v}"]` : "")),
    fill = async (page, o) => {
      for (const id in o) await page.fill("#" + id, o[id]);
    },
    row = async (page, id) => {
      await page.evaluate(() => ((BACKTO = null), closeSheet(), hideSnack()));
      await page.waitForTimeout(350);
      await tap(page, `#app [data-act="asset-open"][data-v="${id}"]`);
    },
    state = page =>
      page.evaluate(() => ({ assets: S.assets, txns: S.txns, bal: balances(), open: !!F && F.kind === "trade" })),
    preview = page => text(page, "#sheet .aoline, #sheet .aocard:not([hidden]) .aoprev"),
    EUR = { id: "e", name: "Wise", type: "bank", currency: "EUR", opening: 1000 },
    ACCS = [
      { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 5000 },
      { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 232 },
    ];
  {
    const { ctx, page } = await open();
    const seed1 = { assets: [GOLD, LAPTOP], settings: { lastAcc: "b" } };
    await seed(page, seed1);
    await row(page, "g");
    ok(
      (await text(page, '#sheet [data-act="trade-buy"], #sheet [data-act="trade-sell"]')) === "Buy more|Sell",
      "two buttons on the asset's sheet"
    );
    ok(!(await page.$("#sheet .trades")), "no list before anything is bought or sold");

    // sell some
    await act(page, "trade-sell");
    ok((await text(page, "#sheet h2, #sheet .sh-t")).includes("Sell Gold 22K"), "its name is in the title");
    await fill(page, { "f-qty": "5", "f-amt": "530" });
    ok(
      (await preview(page)).includes("$106.00 for 1 g") && (await preview(page)).includes("15 g left"),
      "the price you got and what is left: " + (await preview(page))
    );
    const sw = () =>
      page.evaluate(() => {
        const e = $('#sheet [data-act="trade-price"]');
        return !e || e.offsetParent === null ? null : [e.getAttribute("aria-checked"), e.textContent];
      });
    ok(J(await sw()) === J(["false", "Use as the new price1 g stays at $109.00"]), "another price: " + J(await sw()));
    await fill(page, { "f-amt": "545" });
    ok((await sw()) === null, "the same price: no switch");
    await fill(page, { "f-amt": "530" });
    await act(page, "trade-save");
    let s = await state(page),
      g = s.assets[0],
      t = s.txns[0];
    ok(g.qty === 15 && g.price === 109 && g.value === 1635 && g.asOf === "2026-05-28", "sold 5 g: " + J(g));
    ok(
      s.bal.b === 5530 && t.amount === 530 && t.qty === 5 && t.unit === "g" && t.worth === 545 && t.asset === "g",
      "the money arrived: " + J(t)
    );
    ok(t.note.replace(/\u00a0/g, " ") === "Sold 5 g of Gold 22K" && t.side === true, "in words for older versions");
    ok((await text(page, "#snack")).startsWith("Sold 5 g of Gold 22K") && !s.open, "said, and the form closed");
    await tap(page, '#snack [data-act="undo"]');
    s = await state(page);
    ok(s.assets[0].qty === 20 && !s.txns.length && s.bal.b === 5000, "Undo takes both back");

    // the switch on
    await row(page, "g");
    await act(page, "trade-sell");
    await fill(page, { "f-qty": "5", "f-amt": "530" });
    await act(page, "trade-price");
    ok(J(await sw()) === J(["true", "Use as the new price1 g becomes $106.00"]), "switched on: " + J(await sw()));
    await act(page, "trade-save");
    g = (await state(page)).assets[0];
    ok(g.price === 106 && g.value === 1590 && g.asOf === "2026-06-17", "the new price, from today: " + J(g));

    // more than there is, and nothing typed
    await seed(page, seed1);
    await row(page, "g");
    await act(page, "trade-sell");
    await act(page, "trade-save");
    ok((await text(page, "#snack")).includes("Type how much"), "no quantity: " + (await text(page, "#snack")));
    await fill(page, { "f-qty": "25", "f-amt": "2700" });
    await act(page, "trade-save");
    ok(
      (await text(page, "#snack")).includes("You have 20 g") && !(await state(page)).txns.length,
      "more than there is: " + (await text(page, "#snack"))
    );
    await fill(page, { "f-qty": "20", "f-amt": "" });
    await act(page, "trade-save");
    ok((await text(page, "#snack")).includes("Enter an amount"), "no amount: " + (await text(page, "#snack")));

    // all of it
    await fill(page, { "f-amt": "2100" });
    ok(
      (await preview(page)).includes("Gold 22K moves to Sold") && (await sw()) === null,
      "all of it, so no new price to ask about: " + (await preview(page))
    );
    await act(page, "trade-save");
    s = await state(page);
    ok(s.assets[0].sold && s.assets[0].qty === 0 && s.assets[0].value === 0 && s.bal.b === 7100, "sold out");
    ok(
      (await text(page, '#app [data-act="asset-open"]')).startsWith("Laptop") &&
        (await text(page, '#app [data-act="toggle-sold"]')) === "Show sold · 1",
      "it leaves the list: " + (await text(page, '#app [data-act="toggle-sold"]'))
    );
    await tap(page, '#app [data-act="toggle-sold"]');
    ok(
      (await text(page, '#app [data-act="asset-open"]')).includes("Gold 22K") &&
        (await text(page, '#app [data-act="toggle-sold"]')) === "Hide sold · 1",
      "shown when asked"
    );
    await row(page, "g");
    const hero = await text(page, "#sheet .hero");
    ok(hero.includes("Sold") && !/\d/.test(hero), "its sheet says so: " + hero);
    ok(
      !(await page.$("#f-actual")) && !(await page.$('#sheet [data-act="trade-sell"]')),
      "no price to update, nothing to sell"
    );
    await act(page, "trade-buy");
    await fill(page, { "f-qty": "3", "f-amt": "327" });
    await act(page, "trade-save");
    g = (await state(page)).assets[0];
    ok(g.qty === 3 && g.value === 327 && !("sold" in g) && g.price === 109, "bought again: " + J(g));
    ok(!(await page.$('#app [data-act="toggle-sold"]')), "nothing is sold any more");

    // a buy with a charge
    await seed(page, seed1);
    await row(page, "g");
    await act(page, "trade-buy");
    await fill(page, { "f-qty": "10", "f-amt": "1,090.00", "f-note": "From Sam" });
    await act(page, "addon-add", "charge");
    await fill(page, { "f-charge": "65" });
    ok(
      (await preview(page)).includes("$109.00 for 1 g") && (await preview(page)).includes("30 g after"),
      "what you have after: " + (await preview(page))
    );
    await act(page, "trade-save");
    s = await state(page);
    const c = s.txns.find(x => x.type === "expense");
    ok(
      s.bal.b === 3845 && s.assets[0].qty === 30 && c && c.amount === 65 && c.feeOf === s.txns[0].id,
      "the charge leaves too, as spending: " + J(s.bal)
    );
    ok(s.txns[0].memo === "From Sam" && s.txns[0].note.endsWith("· From Sam"), "the note: " + s.txns[0].note);

    // not enough money: asked
    await row(page, "g");
    await act(page, "trade-buy");
    await fill(page, { "f-qty": "10", "f-amt": "1090" });
    await act(page, "trade-acc", "c");
    await act(page, "trade-save");
    ok((await page.$("#pop .dlg-t")) && (await state(page)).assets[0].qty === 30, "below zero: asked first");
    await page.evaluate(() => closePop());

    // without a quantity
    await seed(page, seed1);
    await row(page, "l");
    await act(page, "trade-sell");
    ok(!(await page.$("#f-qty")), "nothing asks for a quantity");
    await fill(page, { "f-amt": "600" });
    ok(
      (await preview(page)).includes("Bank after this $5,600.00") &&
        (await preview(page)).includes("Laptop moves to Sold"),
      "all of it: " + (await preview(page))
    );
    await act(page, "trade-save");
    s = await state(page);
    ok(s.assets[1].sold && s.assets[1].value === 0 && s.txns[0].worth === 900 && s.bal.b === 5600, "the whole laptop");
    await seed(page, seed1);
    await row(page, "l");
    await act(page, "trade-sell");
    await fill(page, { "f-amt": "600" });
    await act(page, "trade-part");
    await act(page, "trade-save");
    ok((await text(page, "#snack")).includes("what the rest is worth"), "a part: the rest is asked for");
    await fill(page, { "f-rest": "400" });
    await act(page, "trade-save");
    s = await state(page);
    ok(
      s.assets[1].value === 400 && !s.assets[1].sold && s.txns[0].worth === 500 && s.txns[0].part === true,
      "a part of it: " + J(s.assets[1])
    );
    ok((await text(page, "#snack")).startsWith("Sold part of Laptop"), "said: " + (await text(page, "#snack")));
    await row(page, "l");
    await act(page, "trade-buy");
    await fill(page, { "f-amt": "100" });
    await act(page, "trade-save");
    s = await state(page);
    ok(s.assets[1].value === 500 && s.assets[1].asOf === "2026-06-17", "more put into it: " + J(s.assets[1]));
    await ctx.close();
  }

  // ---- 6. an account in another currency
  {
    const { ctx, page } = await open();
    await seed(page, { assets: [GOLD, LAPTOP], accounts: [...ACCS, EUR] });
    await row(page, "l");
    await act(page, "trade-buy");
    ok(!(await page.isVisible("#f-adds")), "one currency: one amount");
    await act(page, "trade-acc", "e");
    await fill(page, { "f-amt": "90" });
    await act(page, "trade-save");
    ok(!(await state(page)).txns.length, "what it adds in dollars is asked for: " + (await text(page, "#snack")));
    await fill(page, { "f-adds": "100" });
    await act(page, "trade-save");
    let s = await state(page);
    ok(s.assets[1].value === 1000 && s.bal.e === 910 && s.txns[0].worth === 100, "both amounts: " + J(s.txns[0]));
    await row(page, "g");
    await act(page, "trade-sell");
    await act(page, "trade-acc", "e");
    await fill(page, { "f-qty": "5", "f-amt": "400" });
    ok(!(await page.isVisible('#sheet [data-act="trade-price"]')), "a price in euros is no new price in dollars");
    await act(page, "trade-save");
    s = await state(page);
    ok(s.assets[0].qty === 15 && s.assets[0].price === 109 && s.bal.e === 1310, "sold for euros: " + J(s.assets[0]));
    await ctx.close();
  }

  // ---- 7. its rows on the asset's sheet: opened in place, edited, deleted
  {
    const { ctx, page } = await open();
    const all = { assets: [{ ...GOLD, qty: 25, value: 2725 }, LAPTOP], txns: [BUY, SALE] };
    await seed(page, all);
    await row(page, "g");
    const rows = () => text(page, "#sheet .trades .tx .d");
    ok((await rows()) === "Sold 5 g|Bought 10 g", "newest first: " + (await rows()));
    await act(page, "lrow-open", "b1");
    ok((await text(page, "#sheet .txo")).includes("Bank after this"), "opened in place: " + (await text(page, ".txo")));
    await act(page, "tx-open", "b1");
    ok(
      (await page.inputValue("#f-qty")) === "10" && (await page.inputValue("#f-amt")) === "1,090.00",
      "its form, filled in"
    );
    await fill(page, { "f-qty": "8", "f-amt": "872" });
    await act(page, "trade-save");
    let s = await state(page);
    ok(
      s.assets[0].qty === 23 && s.assets[0].value === 2507 && s.txns.length === 2 && s.txns[0].qty === 8,
      "edited: the asset follows: " + J(s.assets[0])
    );
    ok(s.bal.b === 5000 - 872 + 530 && s.txns[0].note.startsWith("Bought 8"), "and the balance: " + J(s.bal));
    ok((await rows()) === "Sold 5 g|Bought 8 g", "back on the asset's sheet: " + (await rows()));
    await act(page, "lrow-open", "s1");
    await act(page, "tx-del", "s1");
    const q = await text(page, "#pop .dlg-x");
    ok(q.includes("Deleting changes the account balance and what you have of Gold 22K"), "asked: " + q);
    await tap(page, '#pop .cd-btns button:text-is("Delete")');
    s = await state(page);
    ok(s.assets[0].qty === 28 && (await rows()) === "Bought 8 g", "deleted: the sheet follows: " + (await rows()));
    ok((await text(page, "#sheet .hero")).includes("28 g"), "its figures too: " + (await text(page, "#sheet .hero")));

    // a sale of all of it, edited: what it took is there to sell
    const sold = { ...GOLD, qty: 0, value: 0, sold: true };
    await seed(page, { assets: [sold], txns: [BUY, { ...SALE, qty: 20, worth: 2180, amount: 2100 }] });
    await page.evaluate(() => openEntry("s1"));
    await page.waitForTimeout(350);
    await fill(page, { "f-qty": "21" });
    await act(page, "trade-save");
    ok(
      (await text(page, "#snack")).includes("You have 20 g"),
      "no more than there was: " + (await text(page, "#snack"))
    );
    await fill(page, { "f-qty": "12" });
    await act(page, "trade-save");
    s = await state(page);
    ok(s.assets[0].qty === 8 && !("sold" in s.assets[0]), "less of it: the rest is back: " + J(s.assets[0]));

    // its asset gone: the money can still be put right
    await seed(page, { txns: [BUY] });
    await page.evaluate(() => openEntry("b1"));
    await page.waitForTimeout(350);
    await fill(page, { "f-amt": "1000" });
    await act(page, "trade-save");
    s = await state(page);
    ok(s.bal.b === 4000 && s.txns[0].aname === "Gold 22K" && !s.assets.length, "its asset gone: " + J(s.txns[0]));

    // deleting the asset asks, as its record stays
    await seed(page, all);
    await row(page, "g");
    await act(page, "asset-del");
    ok((await text(page, "#pop .dlg-x")).includes("stays in History"), "asked: " + (await text(page, "#pop .dlg-x")));
    await tap(page, '#pop .cd-btns button:text-is("Delete")');
    s = await state(page);
    ok(s.assets.length === 1 && s.txns.length === 2 && s.bal.b === 4440, "only the asset goes: " + J(s.bal));
    await row(page, "l");
    await act(page, "asset-del");
    ok(!(await state(page)).assets.length, "one with no record goes at once, as before");
    await ctx.close();
  }

  // ---- 8. "Paid from" on a new asset
  {
    const { ctx, page } = await open();
    await seed(page, { accounts: [...ACCS, EUR] });
    await page.evaluate(() => assetForm());
    await page.waitForTimeout(350);
    ok(
      (await text(page, '#sheet [data-act="as-paid"]')) === "Already mine|Bank|Cash|Wise" &&
        (await text(page, '#sheet [data-act="as-paid"][aria-pressed="true"]')) === "Already mine",
      "Already mine first: " + (await text(page, '#sheet [data-act="as-paid"]'))
    );
    await fill(page, { "f-aname": "Bike", "f-aval": "300" });
    await act(page, "asset-save");
    let s = await state(page);
    ok(s.assets[0].value === 300 && !s.txns.length && s.bal.b === 5000, "already mine: no money moves");
    await page.evaluate(() => assetForm());
    await page.waitForTimeout(350);
    await fill(page, { "f-aname": "Laptop", "f-aval": "900" });
    await act(page, "as-paid", "b");
    ok(
      (await preview(page)).includes("Bank after this $4,100.00") && (await preview(page)).includes("not spending"),
      "what is left there: " + (await preview(page))
    );
    await act(page, "addon-add", "charge");
    await fill(page, { "f-charge": "20" });
    await act(page, "asset-save");
    s = await state(page);
    let t = s.txns[0];
    ok(
      s.bal.b === 4080 && t.amount === -900 && t.start === true && t.worth === 900 && t.asset === s.assets[1].id,
      "paid from Bank: " + J(t)
    );
    ok(s.txns.filter(x => x.type === "expense").length === 1, "its charge is spending");
    await tap(page, '#snack [data-act="undo"]');
    s = await state(page);
    ok(s.assets.length === 1 && !s.txns.length && s.bal.b === 5000, "Undo takes it all back");
    await page.evaluate(() => assetForm());
    await page.waitForTimeout(350);
    await fill(page, { "f-aname": "Silver" });
    await act(page, "asset-qty");
    await fill(page, { "f-aqty": "100", "f-aunit": "g", "f-aprice": "1" });
    await act(page, "as-paid", "e");
    await act(page, "asset-save");
    ok(
      (await state(page)).assets.length === 1,
      "paid in euros: how much is asked for: " + (await text(page, "#snack"))
    );
    await fill(page, { "f-amt": "92" });
    await act(page, "asset-save");
    s = await state(page);
    t = s.txns[0];
    ok(
      s.bal.e === 908 && t.amount === -92 && t.worth === 100 && t.qty === 100 && t.unit === "g",
      "a quantity, paid in euros: " + J(t)
    );
    await page.evaluate(id => assetForm(id), s.assets[1].id);
    ok(!(await page.$('#sheet [data-act="as-paid"]')), "Edit asset has no Paid from");
    await ctx.close();
  }

  // ---- 9. in History: its row, Transfers, search, the CSV; hidden balances
  {
    const { ctx, page } = await open();
    const fee = {
      id: "f1",
      ts: 3,
      date: BUY.date,
      type: "expense",
      amount: 65,
      account: "b",
      cat: "fees",
      note: "",
      feeOf: "b1",
    };
    const lunch = {
      id: "x1",
      ts: 9,
      date: "2026-06-11",
      type: "expense",
      amount: 12,
      account: "b",
      cat: "food",
      note: "",
    };
    await seed(page, {
      assets: [GOLD],
      txns: [{ ...BUY, memo: "From Sam", feeId: "f1" }, fee, SALE, lunch],
    });
    await page.evaluate(() => openHistory());
    await page.waitForTimeout(350);
    let r = await text(page, "#app .tx.en");
    ok(
      r.includes("Sold 5 g of Gold 22K$530.00Gold 22K → Bank") &&
        r.includes("Bought 10 g of Gold 22K$1,090.00+ $65.00 chargeBank → Gold 22K"),
      "its rows: " + r
    );
    ok(
      await page.evaluate(() => [...document.querySelectorAll("#app .tx.en .a.xfer")].length === 2),
      "in a transfer's blue"
    );
    ok(!/530|1,090|1,620/.test(await text(page, "#app .hm, #app .hmon, #app .mh")), "not in the month's totals");
    await page.evaluate(() => openHistory({ kind: "xfer" }));
    r = await page.evaluate(() => [
      histRows(histList()).map(t => t.id),
      histLines(histList(), "xfer").map(l => [l.key, l.amount]),
    ]);
    ok(
      J(r) ===
        J([
          ["s1", "b1"],
          [
            ["moved", 1620],
            ["charges", 65],
          ],
        ]),
      "among the transfers: " + J(r)
    );
    r = await page.evaluate(() => {
      const find = q => S.txns.filter(t => !t.feeOf && srEntryHit(t, srTerms(q), false)).map(t => t.id);
      return [find("gold"), find("sam"), find("1090"), find("bank gold"), find("10 g")];
    });
    ok(J(r.slice(0, 4)) === J([["b1", "s1"], ["b1"], ["b1"], ["b1", "s1"]]), "found by name, note and amount: " + J(r));
    ok(
      await page.evaluate(() => (filtersSheet(), hfsDraw(), HFD && (HFD.from = "b"), hfCount(HFD) >= 0)),
      "the Filters sheet counts them"
    );
    const csv = await page.evaluate(() => {
      let out = "";
      const was = saveOut;
      saveOut = (n, m, t) => (out = t);
      exportCsv();
      saveOut = was;
      return out.replace(/\u00a0/g, " ").split("\n");
    });
    ok(
      csv.some(l => /^2026-06-10,asset-buy,1090,USD,"Bank".*"Bought 10 g of Gold 22K · From Sam"/.test(l)) &&
        csv.some(l => /^2026-06-11,asset-sale,530,USD,"Bank".*"Sold 5 g of Gold 22K"/.test(l)) &&
        csv.some(l => /^2026-06-10,asset-fee,65,/.test(l)),
      "the CSV: " + J(csv)
    );
    /* renamed: its rows follow; gone: they keep the name it had */
    r = await page.evaluate(() => {
      S.assets[0].name = "Ring";
      const a = tradeNote(entry("b1"));
      S.assets = [];
      return [a, tradeNote(entry("b1"))].map(x => x.replace(/\u00a0/g, " "));
    });
    ok(J(r) === J(["Bought 10 g of Ring", "Bought 10 g of Gold 22K"]), "its name: " + J(r));

    /* hidden balances: a form from History tells nothing of what is held */
    await seed(page, { assets: [{ ...GOLD, qty: 25, value: 2725 }], txns: [BUY, SALE], settings: { hide: true } });
    await page.evaluate(() => openEntry("s1"));
    await page.waitForTimeout(350);
    r = await text(page, "#sheet");
    ok(!/\b(25|20|30) g|left/.test(r), "hidden: what is left stays hidden: " + r);
    await fill(page, { "f-qty": "40" });
    await act(page, "trade-save");
    r = await text(page, "#snack");
    ok(!/\d/.test(r) && r, "hidden: too much is said without the figure: " + r);
    await page.evaluate(() => closeSheet());
    await row(page, "g");
    await act(page, "trade-sell");
    await fill(page, { "f-qty": "5", "f-amt": "530" });
    ok((await preview(page)).includes("20 g left"), "from its own sheet it shows: " + (await preview(page)));
    await page.evaluate(() => hideAgain());
    ok(!/\d+ g left/.test(await preview(page)), "until Tally is left: " + (await preview(page)));
    ok((await page.inputValue("#f-qty")) === "5", "what was typed stays");
    await ctx.close();
  }

  // ---- 10. a buy made smaller, or deleted, after more than that was sold: what was sold too much is remembered
  {
    const { ctx, page } = await open();
    const four = { ...GOLD, qty: 4, value: 436 },
      sold6 = { ...SALE, qty: 6, worth: 654 };
    /* each step: an entry edited ([id, its quantity]), deleted ("-id"), or the asset read again ("load") */
    const steps = (assets, txns, list) =>
      seed(page, { assets, txns }).then(() =>
        page.evaluate(list => {
          const out = [];
          list.forEach(s => {
            if (s === "load") S = migrate(JSON.parse(JSON.stringify(S)));
            else if (typeof s === "string") withUndo("x", () => deleteEntries([s.slice(1)]));
            else {
              tradeSheet(null, false, s[0]);
              if ($("#f-qty")) $("#f-qty").value = s[1];
              else $("#f-amt").value = s[1];
              saveTrade();
            }
            const x = S.assets[0];
            out.push(x ? (x.qty ?? "") + "/" + x.value + (x.sold ? " sold" : "") : "gone");
          });
          return out;
        }, list)
      );
    let r = await steps([four], [BUY, sold6], [["b1", "4"], "load", ["b1", "10"]]);
    ok(J(r) === J(["0/0 sold", "0/0 sold", "4/436"]), "a buy made smaller than what was sold, and back: " + J(r));
    r = await steps([four], [BUY, sold6], [["b1", "4"], "-s1"]);
    ok(J(r) === J(["0/0 sold", "4/436"]), "… or the sale deleted: what the buy brought: " + J(r));
    r = await steps([four], [BUY, sold6], ["-b1", "load", "-s1"]);
    ok(J(r) === J(["0/0 sold", "0/0 sold", "gone"]), "both deleted one by one: nothing is made up: " + J(r));
    r = await steps([four], [BUY, sold6], ["-b1", ["s1", "6"], "-s1"]);
    ok(J(r) === J(["0/0 sold", "0/0 sold", "gone"]), "a sale with nothing behind it can still be edited: " + J(r));
    const plain = { ...LAPTOP, value: 400 },
      pb = { ...BUY, id: "pb", asset: "l", amount: -1000, worth: 1000 },
      ps = { ...SALE, id: "ps", asset: "l", amount: 700, worth: 600, part: true };
    [pb, ps].forEach(t => (delete t.qty, delete t.unit));
    r = await steps(
      [plain],
      [pb, ps],
      [
        ["pb", "500"],
        ["pb", "1000"],
      ]
    );
    ok(J(r) === J(["/0 sold", "/400"]), "without a quantity too: never below nothing, and back: " + J(r));
    r = await steps([{ ...LAPTOP, value: -5000 }], [{ ...pb, worth: 100, amount: -100 }], [["pb", "50"]]);
    ok(J(r) === J(["/-5050"]), "one kept with a negative worth stays so: " + J(r));
    /* buying it again starts from the nothing it shows */
    r = await steps([four], [BUY, sold6], [["b1", "4"]]);
    r = await page.evaluate(() => {
      tradeSheet("g", true);
      $("#f-qty").value = "3";
      $("#f-amt").value = "327";
      saveTrade();
      return S.assets[0];
    });
    ok(r.qty === 3 && !r.sold && !("short" in r), "bought again: " + J(r));

    /* "I kept part of it": the rest is never below nothing */
    await seed(page, { assets: [LAPTOP] });
    r = await page.evaluate(() => {
      tradeSheet("l", false);
      F.part = true;
      tradeSync();
      $("#f-amt").value = "100";
      $("#f-rest").value = "0−100";
      saveTrade();
      return [S.assets[0].value, S.txns.length, $("#snack").textContent];
    });
    ok(r[0] === LAPTOP.value && !r[1] && /rest/.test(r[2]), "a rest below nothing is refused: " + J(r));

    /* a new one by quantity and without a price can't be paid for: it would be worth nothing */
    await seed(page, {
      accounts: [
        { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 5000 },
        { id: "w", name: "Wise", type: "bank", currency: "EUR", opening: 900 },
      ],
    });
    for (const a of ["b", "w"]) {
      r = await page.evaluate(a => {
        closeSheet();
        hideSnack();
        assetForm();
        $("#f-aname").value = "Gold";
        assetQtyToggle();
        $("#f-aqty").value = "1";
        assetPaidPick(a);
        if (a === "w") $("#f-amt").value = "850";
        saveAsset();
        return [S.assets.length, S.txns.length, $("#snack").textContent];
      }, a);
      ok(J(r) === J([0, 0, "Type the price of 1"]), "no price, paid from " + a + ": asked for: " + J(r));
    }

    /* a sold one's currency no longer has a line in the net worth */
    const eur = { ...LAPTOP, currency: "EUR", value: 0, sold: true };
    await seed(page, { assets: [eur] });
    r = await page.evaluate(() => netWorth());
    ok(J(r) === J({ USD: 5232 }), "a sold one adds no empty line: " + J(r));

    /* Tally left while a sold one's form is open and balances are hidden */
    await seed(page, { assets: [eur], settings: { hide: true } });
    r = await page.evaluate(() => {
      assetForm("l");
      $("#f-aname").value = "Old laptop";
      hideAgain();
      const form = [!$("#f-aval"), $("#f-aname").value];
      saveAsset();
      return [...form, S.assets[0]];
    });
    ok(r[0] && r[1] === "Old laptop" && r[2].name === "Old laptop" && r[2].sold, "its form stays as it was: " + J(r));

    /* hidden: the new price's switch comes whatever was typed, so it tells nothing of what there is or its price */
    await seed(page, { assets: [GOLD], settings: { hide: true } });
    r = await page.evaluate(() => {
      tradeSheet("g", false);
      return [
        ["5", "545"],
        ["5", "530"],
        ["20", "2100"],
        ["30", "3000"],
      ].map(([q, a]) => {
        $("#f-qty").value = q;
        $("#f-amt").value = a;
        tradePreview();
        return $('#sheet [data-act="trade-price"]').hidden;
      });
    });
    ok(J(r) === "[false,false,false,false]", "hidden: the switch gives nothing away: " + J(r));

    /* an archived one taken back from the asset's own sheet: the sheet is drawn again */
    await seed(page, { assets: [GOLD], txns: [{ ...BUY, archived: true }, SALE] });
    await page.evaluate(() => assetOpen("g", "b1"));
    await act(page, "unarchive");
    r = await page.evaluate(() => [
      !!$("#sheet .trades"),
      !$('#sheet [data-act="unarchive"]'),
      !!S.txns.find(t => t.id === "b1").archived,
    ]);
    ok(J(r) === "[true,true,false]", "unarchived there: " + J(r));
    await ctx.close();
  }

  // ---- 11. what the person typed last wins over older entries; a price an entry set goes back with it
  {
    const { ctx, page } = await open();
    const gold = () => page.evaluate(() => S.assets[0]),
      /* the form of entry id (or a new one: asset, buy) with these fields, saved */
      save = (what, f, np) =>
        page.evaluate(
          ([what, f, np]) => {
            if (typeof what === "string") tradeSheet(null, false, what);
            else tradeSheet(what[0], what[1]);
            Object.keys(f).forEach(k => ($("#" + k).value = f[k]));
            tradePreview();
            const b = $('#sheet [data-act="trade-price"]');
            if (b && np != null && F.np !== np) b.click();
            saveTrade();
            return S.txns[S.txns.length - 1].id;
          },
          [what, f, np]
        ),
      worth = n => page.evaluate(n => (assetOpen(S.assets[0].id), ($("#f-actual").value = n), saveAssetPrice()), n),
      del = ids => page.evaluate(ids => withUndo("x", () => deleteEntries(ids)), ids),
      again = () => page.evaluate(() => ((S = migrate(JSON.parse(JSON.stringify(S)))), commit())),
      lb = { ...BUY, id: "lb", asset: "l", aname: "Laptop", amount: -900, worth: 900, start: true };
    delete lb.qty;
    delete lb.unit;

    await seed(page, { assets: [LAPTOP], txns: [lb] });
    await worth("500");
    await again();
    await save("lb", { "f-amt": "850" });
    let r = await page.evaluate(() => [S.assets[0].value, balances().b]);
    ok(J(r) === "[500,4150]", "a purchase put right after its worth was typed: the worth stays: " + J(r));
    await page.evaluate(() => deleteAsk(["lb"], () => {}));
    r = await text(page, "#pop");
    ok(
      /changes the account balance(?![.s])/.test(r) && !/Laptop/.test(r),
      "… and the question is about the money: " + r
    );
    await page.evaluate(() => closePop());
    await del(["lb"]);
    r = await page.evaluate(() => [(S.assets[0] || {}).value, balances().b]);
    ok(J(r) === "[500,5000]", "deleted: the asset with the worth typed stays: " + J(r));

    /* a quantity or a unit put right by hand */
    const form = o =>
      page.evaluate(o => {
        assetForm("g");
        Object.keys(o).forEach(k => ($("#" + k).value = o[k]));
        saveAsset();
      }, o);
    await seed(page, { assets: [GOLD], txns: [BUY, SALE] });
    await form({ "f-aqty": "3" });
    await save("b1", { "f-qty": "5" });
    r = await gold();
    ok(r.qty === 3 && !("short" in r), "a quantity typed stays: " + J(r));
    await seed(page, { assets: [{ ...GOLD, unit: "oz" }], txns: [{ ...BUY, unit: "oz" }, SALE] });
    await form({ "f-aqty": "622", "f-aunit": "g" });
    await del(["b1"]);
    r = await gold();
    ok(r.qty === 622, "ounces made grams: an older buy in ounces moves no grams: " + J(r));
    await seed(page, { assets: [GOLD], txns: [BUY, SALE] });
    await page.evaluate(() => (assetForm("g"), ($("#f-aname").value = "Gold"), saveAsset()));
    await worth("120");
    await del(["b1"]);
    r = await gold();
    ok(r.qty === 10 && r.value === 1200, "a new name or price is no new quantity: " + J(r));

    /* "Use as the new price" with a mistyped amount */
    await seed(page, { assets: [GOLD] });
    let id = await save(["g", false], { "f-qty": "5", "f-amt": "5300" }, true);
    r = await gold();
    ok(r.price === 1060, "a mistyped price: " + r.price);
    await again();
    r = await page.evaluate(id => {
      tradeSheet(null, false, id);
      const b = $('#sheet [data-act="trade-price"]'),
        one = [b.hidden, b.getAttribute("aria-checked")];
      $("#f-amt").value = "";
      tradePreview();
      $("#f-amt").value = "530";
      tradePreview();
      one.push(b.getAttribute("aria-checked"), $("#np-s").textContent.replace(/\u00a0/g, " "));
      closeSheet();
      return one;
    }, id);
    ok(J(r) === J([false, "true", "true", "1 g becomes $106.00"]), "its form has the switch, on: " + J(r));
    await save(id, { "f-amt": "530" });
    r = await gold();
    ok(r.price === 106 && r.value === 1590 && r.qty === 15, "put right: the price too: " + J(r));
    await save(id, {}, false);
    r = await gold();
    ok(r.price === 109 && r.value === 1635 && r.asOf === GOLD.asOf, "switched off: the price before it: " + J(r));
    await save(id, {}, true);
    r = await gold();
    ok(r.price === 109, "an entry that set no price has no switch: " + J(r));
    await seed(page, { assets: [GOLD] });
    id = await save(["g", false], { "f-qty": "5", "f-amt": "5300" }, true);
    await del([id]);
    r = await gold();
    ok(r.price === 109 && r.value === 2180 && r.asOf === GOLD.asOf, "deleted: all as before: " + J(r));
    id = await save(["g", false], { "f-qty": "5", "f-amt": "550" }, true);
    const id2 = await save(["g", false], { "f-qty": "5", "f-amt": "600" }, true);
    for (const ids of [[id], [id2]]) await del(ids);
    r = await gold();
    ok(r.price === 109 && r.value === 2180, "two of them deleted, the older first: " + J(r));
    id = await save(["g", false], { "f-qty": "5", "f-amt": "550" }, true);
    await worth("130");
    await del([id]);
    r = await gold();
    ok(r.price === 130 && r.value === 2600, "a price typed since stays: " + J(r));
    await seed(page, { assets: [{ ...GOLD, price: 0, value: 0 }] });
    id = await save(["g", true], { "f-qty": "5", "f-amt": "500" });
    r = [(await gold()).value];
    await del([id]);
    r.push((await gold()).value, (await gold()).qty);
    ok(J(r) === "[2500,0,20]", "one without a price takes it, and gives it back: " + J(r));

    /* what goes with its entry, and what the question says */
    const ask = ids =>
      page.evaluate(ids => {
        deleteAsk(ids, () => {});
        const x = $("#pop").textContent;
        closePop();
        return x;
      }, ids);
    await seed(page, { assets: [LAPTOP], txns: [lb] });
    r = await ask(["lb"]);
    ok(/removes Laptop from your assets/.test(r), "the first buy deleted takes the asset along, said first: " + r);
    await seed(page, { assets: [GOLD], txns: [BUY, SALE] });
    r = [await ask(["b1"]), await ask(["b1", "s1"])];
    ok(/what you have of Gold 22K/.test(r[0]) && /what you have of the assets/.test(r[1]), "one, or several: " + J(r));
    await seed(page, { assets: [{ ...LAPTOP, value: 0 }] });
    id = await save(["l", true], { "f-amt": "100" });
    await del([id]);
    r = await gold();
    ok(r && r.value === 0, "one that was there before, worth nothing, stays: " + J(r));

    /* a sale of a part: what the rest is worth can be put right too */
    await seed(page, { assets: [LAPTOP] });
    id = await page.evaluate(() => {
      tradeSheet("l", false);
      F.part = true;
      tradeSync();
      $("#f-amt").value = "300";
      $("#f-rest").value = "5000";
      saveTrade();
      return S.txns[0].id;
    });
    await save(id, { "f-rest": "500" });
    r = await gold();
    ok(r.value === 500, "the rest of a part sale put right: " + J(r));
    await del([id]);
    r = await gold();
    ok(r.value === 900, "… and deleted: " + J(r));

    /* a quantity too large for its price */
    r = await page.evaluate(() => {
      hideSnack();
      assetForm("l");
      assetQtyToggle();
      $("#f-aqty").value = "1000000000000";
      saveAsset();
      return [S.assets[0].qty ?? null, $("#snack").textContent];
    });
    ok(r[0] === null && /too much/.test(r[1]), "a price that would be 0 isn't kept: " + J(r));
    await ctx.close();
  }

  // ---- 12. back to the asset's own sheet, and nothing shown there that Tally hid meanwhile
  {
    const { ctx, page } = await open();
    const hero = () => page.waitForTimeout(80).then(() => text(page, "#sheet .p"));
    await seed(page, { assets: [GOLD], txns: [BUY, SALE], settings: { hide: true } });
    for (const way of ["row", "buy"]) {
      await page.evaluate(() => closeSheet());
      await row(page, "g");
      if (way === "row") await page.evaluate(() => openEntry("s1"));
      else await act(page, "trade-buy");
      await page.evaluate(() => goBack());
      let r = await hero();
      ok(/Bought and sold/.test(r) && /2,180/.test(r), way + ": Back goes to the asset, as it was: " + r.slice(0, 60));
      if (way === "row") await page.evaluate(() => openEntry("s1"));
      else await act(page, "trade-buy");
      await page.evaluate(() => hideAgain());
      await page.evaluate(() => goBack());
      r = await hero();
      ok(/Bought and sold/.test(r) && !/2,180|20 g/.test(r), way + ": Tally left meanwhile: hidden: " + r.slice(0, 60));
    }
    await page.evaluate(() => closeSheet());
    await row(page, "g");
    await act(page, "trade-sell");
    await fill(page, { "f-qty": "20", "f-amt": "2000" });
    await page.evaluate(() => hideAgain());
    let r = await page.inputValue("#f-qty");
    ok(r === "", "all there is, filled in: gone once Tally was left: " + r);
    await page.evaluate(() => closeSheet());
    await page.waitForTimeout(50);
    await page.evaluate(() => closeSheet());
    await row(page, "g");
    await act(page, "trade-sell");
    await fill(page, { "f-qty": "5", "f-amt": "545" });
    await act(page, "trade-save");
    r = await hero();
    ok(/Sold 5 g/.test(r) && /15 g/.test(r), "saved: the asset's sheet, with the sale: " + r.slice(0, 90));

    /* a price with more to it than the currency shows */
    await seed(page, {
      assets: [{ ...GOLD, currency: "JPY", price: 2, value: 40 }],
      settings: { cur: "JPY" },
      accounts: [{ id: "b", name: "Bank", type: "bank", currency: "JPY", opening: 5000 }],
    });
    await page.evaluate(() => tradeSheet("g", true));
    await fill(page, { "f-qty": "10", "f-amt": "15" });
    ok((await preview(page)).includes("1.5 for 1 g"), "yen: " + (await preview(page)));
    await ctx.close();
  }

  // ---- 13. the release review's cases
  {
    const { ctx, page } = await open();
    /* a new asset paid from an account, sold out, bought again; its first buy and the sale deleted, then the last buy:
       sold out, with its quantity, unit and price kept, also after a reload */
    await seed(page);
    let r = await page.evaluate(() => {
      const st = () => {
        const x = S.assets[0];
        return x ? [x.qty, x.value, x.unit, x.price, !!x.sold] : "gone";
      };
      assetForm();
      $("#f-aname").value = "Gold";
      assetQtyToggle();
      $("#f-aqty").value = "10";
      $("#f-aunit").value = "g";
      $("#f-aprice").value = "100";
      assetPaidPick("b");
      saveAsset();
      const id = S.assets[0].id,
        trade = (buy, q, a) => {
          closeSheet();
          tradeSheet(id, buy);
          $("#f-qty").value = q;
          $("#f-amt").value = a;
          tradeSync();
          saveTrade();
        };
      trade(false, "10", "1000");
      trade(true, "5", "500");
      const ids = S.txns.sort((a, b) => a.ts - b.ts).map(t => t.id),
        out = [];
      ids.forEach(i => (withUndo("x", () => deleteEntries([i])), out.push(st())));
      S = migrate(JSON.parse(JSON.stringify(S)));
      out.push(st());
      return out;
    });
    ok(
      J(r.slice(-2)) ===
        J([
          [0, 0, "g", 100, true],
          [0, 0, "g", 100, true],
        ]),
      "every entry of one bought new deleted, its first buy before the rest: sold out, as it was: " + J(r)
    );

    /* a new asset without a quantity, paid in another currency: what it is worth is asked for */
    await seed(page, {
      accounts: [
        { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 5000 },
        { id: "w", name: "Wise", type: "bank", currency: "EUR", opening: 900 },
      ],
    });
    r = await page.evaluate(() => {
      assetForm();
      $("#f-aname").value = "Laptop";
      assetPaidPick("w");
      $("#f-amt").value = "500";
      saveAsset();
      return [S.assets.length, S.txns.length, $("#snack").textContent];
    });
    ok(J(r) === J([0, 0, "What it is worth now"]), "paid in euros, its worth left empty: asked for: " + J(r));

    /* balances hidden, shown with the eye, a new asset paid from Bank: once Tally is left, "Bank after this" goes */
    await seed(page, { settings: { hide: true } });
    r = await page.evaluate(() => {
      SHOW_HIDDEN = true;
      assetForm();
      $("#f-aname").value = "Laptop";
      assetPaidPick("b");
      $("#f-aval").value = "100";
      assetPaidSync();
      const before = $("#as-paidbox .preview").textContent;
      hideAgain();
      return [before, $("#as-paidbox .preview").textContent, $("#f-aval").value];
    });
    ok(
      /4,900/.test(r[0]) && !/\d/.test(r[1]) && /not spending/.test(r[1]) && r[2] === "100",
      "Tally left: the account's balance after it goes, what was typed stays: " + J(r)
    );

    /* the calculator open on "You paid", then "Already mine": it closes with its field, and Back closes the form */
    await seed(page, {
      accounts: [
        { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 5000 },
        { id: "w", name: "Wise", type: "bank", currency: "EUR", opening: 900 },
      ],
    });
    r = await page.evaluate(() => {
      assetForm();
      $("#f-aname").value = "Laptop";
      assetPaidPick("w");
      calcOpen("f-amt", calcToggleBtn("f-amt"));
      const was = !!CALC;
      assetPaidPick("");
      const now = [was, !!CALC, document.body.classList.contains("calcopen")];
      goBack();
      return [...now, !!$("#sheet").innerHTML];
    });
    ok(
      J(r) === J([true, false, false, false]),
      "its field hidden: the calculator closes, one Back closes the form: " + J(r)
    );
    await ctx.close();
  }

  ok(!errors.length, "no page errors: " + J(errors));
  await browser.close();
  process.exitCode = fails ? 1 : 0;
})();
