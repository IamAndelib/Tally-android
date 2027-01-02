// Several entries changed at once from History's selection: the bar at the bottom, Category and Account for all of them,
// what stays as it is, the balances shown before a move, the below-zero question on any day, and Undo.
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
    page.setDefaultTimeout(4000);
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(appUrl);
    await page.evaluate(() => {
      const d = blank(),
        ago = n => addDays(today(), -n),
        x = (id, n, type, amount, account, o) => ({
          id,
          ts: Date.parse(ago(n) + "T10:00:00"),
          date: ago(n),
          type,
          amount,
          account,
          note: "",
          ...o,
        });
      S = migrate({
        ...d,
        settings: { ...d.settings, cur: "USD", lastCheck: today(), backupAsk: today() },
        accounts: [
          { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 500 },
          { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 900 },
          { id: "e", name: "Euro", type: "bank", currency: "EUR", opening: 900 },
          { id: "old", name: "Old", type: "bank", currency: "USD", opening: 500, archived: true },
        ],
        loans: [{ id: "l1", kind: "lend", person: "Sam", account: "c", date: ago(9), note: "", status: "open" }],
        txns: [
          x("g1", 2, "expense", 10, "c", { cat: "food", payee: "Green Market" }),
          x("g2", 3, "expense", 20, "c", { cat: "food", payee: "Green Market", feeId: "g2f" }),
          x("g2f", 3, "expense", 1.5, "c", { cat: "food", feeOf: "g2" }),
          x("g3", 4, "expense", 30, "b", { cat: "shopping" }),
          x("i1", 4, "income", 100, "c", { cat: "income" }),
          x("t1", 5, "transfer", 60, "b", { to: "c" }),
          x("e1", 5, "expense", 5, "e", { cat: "food" }),
          x("l", 9, "loan", 46, "c", { loan: "l1", dir: "out", principal: true }),
          x("fx", 1, "adjust", -7, "c"),
        ],
      });
      commit();
      window.pick = (...ids) => {
        V.screen = "history";
        V.sel = new Set(ids);
        render();
      };
      window.data = () => J2({ t: S.txns, l: S.loans, a: S.accounts, c: S.cats });
      window.J2 = v =>
        JSON.stringify(v, (k, y) =>
          y && typeof y === "object" && !Array.isArray(y)
            ? Object.fromEntries(
                Object.keys(y)
                  .sort()
                  .map(n => [n, y[n]])
              )
            : y
        );
      window.txt = s => [...document.querySelectorAll(s)].map(e => e.innerText.replace(/\s+/g, " ").trim());
    });
    return { ctx, page };
  };
  const tap = async (page, s) => {
    await page.click(s);
    await page.waitForTimeout(60);
  };
  const undo = page => tap(page, "#snack button");

  const { ctx, page } = await open();
  // ---- the bar
  let r = await page.evaluate(() => {
    pick("g1", "g2", "g3", "t1");
    const bar = document.querySelector("#app .selbar"),
      b = bar && bar.getBoundingClientRect();
    return {
      words: txt("#app .selbar button"),
      acts: [...document.querySelectorAll("#app .selbar button")].map(x => x.dataset.act),
      top: [...document.querySelectorAll("#app .appbar button")].map(x => x.dataset.act),
      low: b && Math.round(innerHeight - b.bottom),
      tall: Math.min(...[...document.querySelectorAll("#app .selbar button")].map(x => x.offsetHeight)),
      off: [...document.querySelectorAll("#app .selbar button")].filter(x => x.getAttribute("aria-disabled") === "true")
        .length,
    };
  });
  ok(J(r.words) === J(["Category", "Account", "Archive", "Delete"]), "four actions at the bottom: " + J(r.words));
  ok(J(r.acts) === J(["sel-cat", "sel-acc", "sel-arch", "sel-del"]), "in that order: " + J(r.acts));
  ok(J(r.top) === J(["sel-cancel", "sel-all"]), "the top bar keeps ✕ and Select all: " + J(r.top));
  ok(r.low === 0 && r.tall >= 48 && !r.off, "at the bottom edge, 48 px or more, all on: " + J(r));
  r = await page.evaluate(() => {
    const out = {};
    pick();
    out.none = [...document.querySelectorAll("#app .selbar button")].map(
      x => x.getAttribute("aria-disabled") === "true"
    );
    pick("t1", "l", "fx");
    out.stay = [...document.querySelectorAll("#app .selbar button")].map(
      x => x.getAttribute("aria-disabled") === "true"
    );
    document.querySelector('#app .tx.en[data-v="g1"]').click();
    out.one = [...document.querySelectorAll("#app .selbar button")].map(
      x => x.getAttribute("aria-disabled") === "true"
    );
    return out;
  });
  ok(r.none.every(Boolean), "nothing selected: all off");
  ok(J(r.stay) === J([true, true, false, false]), "only a transfer, a loan and a fix: no Category or Account");
  ok(
    r.one.every(x => !x),
    "a tap on a row that can change turns them on"
  );
  r = await page.evaluate(() => {
    pick(...S.txns.filter(t => t.type !== "loan" && !t.feeOf).map(t => t.id));
    scrollTo(0, 1e6);
    const rows = [...document.querySelectorAll("#app .tx.en")],
      last = rows[rows.length - 1].getBoundingClientRect(),
      bar = document.querySelector("#app .selbar").getBoundingClientRect();
    return { last: last.bottom, bar: bar.top };
  });
  ok(r.last <= r.bar, "scrolled to the end, the last row is above the bar: " + J(r));

  // ---- a category for several
  await page.evaluate(() => {
    pick("g1", "g2", "g3", "t1");
    window.was = data();
    window.bal = J2(balances());
  });
  await tap(page, '[data-act="sel-cat"]');
  r = await page.evaluate(() => ({
    title: txt("#sheet .h h2")[0],
    stay: txt("#sheet .chsum")[0],
    on: document.querySelectorAll('#sheet [data-act="f-cat"][aria-pressed="true"]').length,
    kinds: [...document.querySelectorAll('#sheet [data-act="f-cat"]')].every(b => cat(b.dataset.v).kind === "out"),
  }));
  ok(r.title === "Category for 3 entries", "the sheet says how many: " + r.title);
  ok(r.stay === "The transfer stays as it is", "and what stays: " + r.stay);
  ok(r.on === 0 && r.kinds, "nothing picked while they differ; spending's categories only");
  await tap(page, '#sheet [data-act="f-cat"][data-v="groceries"]');
  r = await page.evaluate(() => ({
    cats: ["g1", "g2", "g2f", "g3"].map(i => entry(i).cat),
    t: entry("t1").cat,
    same: J2(balances()) === bal,
    open: !!$("#sheet").innerHTML,
    sel: V.sel && [...V.sel],
    say: txt("#snack .snack span")[0],
    focus: document.activeElement && document.activeElement.dataset.act,
  }));
  ok(
    J(r.cats) === J(["groceries", "groceries", "groceries", "groceries"]),
    "one tap: all three, the charge too " + J(r)
  );
  ok(!r.t && r.same, "the transfer has none, balances are the same");
  ok(!r.open && r.sel.length === 4 && r.say === "Changed 3 entries", "closed, still selected, said: " + r.say);
  ok(r.focus === "sel-cat", "the focus is back on Category: " + r.focus);
  await undo(page);
  ok(await page.evaluate(() => data() === was), "Undo: the notebook is exactly as it was");

  // the same category for all is shown, and picking it again changes nothing
  await page.evaluate(() => {
    document.querySelector("#snack").innerHTML = "";
    pick("g1", "g2");
  });
  await tap(page, '[data-act="sel-cat"]');
  ok(
    await page.evaluate(() => $('#sheet [data-act="f-cat"][data-v="food"]').getAttribute("aria-pressed") === "true"),
    "the category they share is marked"
  );
  await tap(page, '#sheet [data-act="f-cat"][data-v="food"]');
  r = await page.evaluate(() => ({ open: !!$("#sheet").innerHTML, say: $("#snack").innerText, same: data() === was }));
  ok(!r.open && !r.say && r.same, "picking it again closes the sheet and changes nothing: " + J(r));

  // the More page, and a new category
  await tap(page, '[data-act="sel-cat"]');
  await tap(page, '#sheet [data-act="f-catpage"]');
  ok(await page.evaluate(() => F.page === "more"), "More opens in place");
  await page.evaluate(() => goBack());
  ok(await page.evaluate(() => F && F.page === "home"), "Back goes to the first page");
  await tap(page, '#sheet [data-act="f-cat-new"]');
  await page.evaluate(() => goBack());
  await page.waitForTimeout(80);
  ok((await page.evaluate(() => txt("#sheet .h h2")[0])) === "Category for 2 entries", "not adding one goes back");
  await tap(page, '#sheet [data-act="f-cat-new"]');
  await page.fill("#f-cname", "Market");
  await tap(page, '#sheet [data-act="cat-save"]');
  await page.waitForTimeout(80);
  r = await page.evaluate(() => ({
    c: ["g1", "g2", "g2f"].map(i => cat(entry(i).cat).name),
    open: !!$("#sheet").innerHTML,
  }));
  ok(J(r.c) === J(["Market", "Market", "Market"]) && !r.open, "a new category is made and used at once: " + J(r));
  await undo(page);
  ok(
    await page.evaluate(() => entry("g1").cat === "food" && S.cats.some(c => c.name === "Market")),
    "Undo takes the entries back, the new category stays"
  );

  // received has its own categories
  await page.evaluate(() => pick("i1", "t1"));
  await tap(page, '[data-act="sel-cat"]');
  r = await page.evaluate(() => ({
    title: txt("#sheet .h h2")[0],
    k: [...document.querySelectorAll('#sheet [data-act="f-cat"]')].every(b => cat(b.dataset.v).kind === "in"),
  }));
  ok(r.title === "Category for 1 entry" && r.k, "received: its own categories " + J(r));
  await page.evaluate(() => closeSheet());

  // spending and received together: a switch, each with its count and its own categories
  await page.evaluate(() => {
    document.querySelector("#snack").innerHTML = "";
    pick("g1", "g2", "i1", "t1");
    window.mixWas = data();
  });
  await tap(page, '[data-act="sel-cat"]');
  const side = () =>
    page.evaluate(() => ({
      sw: [...document.querySelectorAll('#sheet [data-act="many-side"]')].map(b => [
        b.innerText.replace(/\s+/g, " ").trim(),
        b.getAttribute("aria-pressed"),
      ]),
      h: Math.min(...[...document.querySelectorAll('#sheet [data-act="many-side"]')].map(b => b.offsetHeight)),
      title: txt("#sheet .h h2")[0],
      stay: txt("#sheet .chsum")[0],
      kinds: [
        ...new Set([...document.querySelectorAll('#sheet [data-act="f-cat"]')].map(b => cat(b.dataset.v).kind)),
      ].join(),
      focus: document.activeElement.dataset.v,
    }));
  r = await side();
  ok(
    J(r.sw) ===
      J([
        ["Spending · 2", "true"],
        ["Received · 1", "false"],
      ]) &&
      r.h >= 48 &&
      r.kinds === "out",
    "both kinds picked: a switch, on spending first: " + J(r)
  );
  ok(r.title === "Category for 2 entries" && r.stay === "The transfer stays as it is", "for the two: " + J(r));
  await page.click('#sheet [data-act="many-side"][data-v="income"]');
  await page.waitForTimeout(80);
  r = await side();
  ok(
    r.sw[1][1] === "true" && r.kinds === "in" && r.title === "Category for 1 entry" && r.focus === "income",
    "Received: its categories, the focus stays on the switch: " + J(r)
  );
  const other = await page.evaluate(
    () => document.querySelector('#sheet [data-act="f-cat"][aria-pressed="false"]').dataset.v
  );
  await tap(page, '#sheet [data-act="f-cat"][data-v="' + other + '"]');
  r = await page.evaluate(() => [entry("i1").cat, entry("g1").cat, entry("g2").cat]);
  ok(J(r) === J([other, "food", "food"]), "only the received one changes: " + J(r));
  await undo(page);
  ok(await page.evaluate(() => data() === mixWas), "Undo: as it was");

  // a filter hides what no longer fits: it leaves the selection
  await page.evaluate(() => {
    pick("g1", "g2");
    HF.cat = "food";
    render();
  });
  await tap(page, '[data-act="sel-cat"]');
  await tap(page, '#sheet [data-act="f-cat"][data-v="fun"]');
  ok(await page.evaluate(() => !V.sel), "all of them out of the filtered list: the selection ends");
  await undo(page);
  await page.evaluate(() => {
    HF = histBlank();
    S.cats = S.cats.filter(c => c.name !== "Market");
    render();
  });
  ok(await page.evaluate(() => data() === was), "and back as it was");

  // ---- an account for several
  await page.evaluate(() => {
    document.querySelector("#snack").innerHTML = "";
    pick("g1", "g2", "g3", "t1", "l");
  });
  await tap(page, '[data-act="sel-acc"]');
  r = await page.evaluate(() => ({
    title: txt("#sheet .h h2")[0],
    accs: [...document.querySelectorAll('#sheet [data-act="f-acc"]')].map(b => b.dataset.v),
    on: document.querySelectorAll('#sheet [data-act="f-acc"][aria-pressed="true"]').length,
    btn: txt('#sheet [data-act="many-move"]')[0],
    off: $('#sheet [data-act="many-move"]').disabled,
    stay: txt("#sheet .chsum")[0],
  }));
  ok(r.title === "Account for 3 entries" && J(r.accs) === J(["b", "c"]), "open accounts in their currency: " + J(r));
  ok(r.on === 0 && r.off && r.btn === "Pick an account", "none picked while they differ: " + J(r));
  ok(r.stay === "2 entries stay as they are", "what stays: " + r.stay);
  await tap(page, '#sheet [data-act="f-acc"][data-v="b"]');
  r = await page.evaluate(() => ({ sum: txt("#sheet .chsum")[0], btn: txt('#sheet [data-act="many-move"]')[0] }));
  ok(r.btn === "Move 2 entries to Bank", "only those that move are counted: " + r.btn);
  ok(
    r.sum === "Cash $975.50 → $1,007.00 Bank $410.00 → $378.50 2 entries stay as they are",
    "both balances, before and after: " + r.sum
  );
  await tap(page, '#sheet [data-act="many-move"]');
  r = await page.evaluate(() => ({
    acc: ["g1", "g2", "g2f", "g3"].map(i => entry(i).account),
    b: balances().b,
    c: balances().c,
    sel: V.sel && V.sel.size,
    say: txt("#snack .snack span")[0],
  }));
  ok(J(r.acc) === J(["b", "b", "b", "b"]), "moved, the charge with its purchase: " + J(r.acc));
  ok(r.c === 1007 && r.b === 378.5, "the balances are the ones shown: " + J(r));
  ok(r.sel === 5 && r.say === "Changed 2 entries", "still selected: " + J(r));
  await undo(page);
  ok(await page.evaluate(() => data() === was), "Undo: exactly as it was");

  // hidden balances stay hidden
  await page.evaluate(() => {
    S.settings.hide = true;
    pick("g1", "g2");
  });
  await tap(page, '[data-act="sel-acc"]');
  await tap(page, '#sheet [data-act="f-acc"][data-v="b"]');
  r = await page.evaluate(() => $("#sheet .chsum").innerText);
  ok(!/\d{2}/.test(r) && r.includes("••••"), "balances hidden: dots, no figures " + J(r));
  await page.evaluate(() => {
    S.settings.hide = false;
    closeSheet();
  });

  // two currencies
  await page.evaluate(() => {
    document.querySelector("#snack").innerHTML = "";
    pick("g1", "e1");
  });
  r = await page.evaluate(() => $('[data-act="sel-acc"]').getAttribute("aria-disabled"));
  await page.evaluate(() => $('[data-act="sel-acc"]').click());
  const cur = await page.evaluate(() => ({ s: !!$("#sheet").innerHTML, say: txt("#snack .snack span")[0] }));
  ok(
    r === "true" && !cur.s && cur.say === "Select entries of one currency",
    "two currencies: off, and it says why " + J(cur)
  );
  await tap(page, '[data-act="sel-cat"]');
  ok((await page.evaluate(() => txt("#sheet .h h2")[0])) === "Category for 2 entries", "their category still changes");
  await page.evaluate(() => closeSheet());

  // ---- a balance fix gets back what an entry took out of it
  r = await page.evaluate(() => {
    fixApply(entry("g1"), entry("fx"));
    commit();
    window.was2 = data();
    const before = [entry("fx").amount, balances().c, balances().b];
    pick("g1");
    changeMany(["g1"], { cat: "fun" });
    const link = entry("g1").fromFix;
    changeMany(["g1"], { account: "b" });
    return { before, link, after: [entry("fx").amount, balances().c, balances().b], left: entry("g1").fromFix || null };
  });
  ok(r.link === "fx", "a category leaves the link to the fix alone");
  ok(r.after[0] === -7 && r.left === null, "another account: the fix is whole again, the link ends " + J(r));
  ok(
    r.after[2] === r.before[2] - 10 && r.after[1] === Math.round((r.before[1] + 10 - 7) * 1000) / 1000,
    "each account by what moved: " + J(r)
  );

  // ---- below zero on a day in the middle, though not that day nor now
  await page.evaluate(() => {
    const ago = n => addDays(today(), -n),
      d = blank();
    S = migrate({
      ...d,
      settings: { ...d.settings, cur: "USD", lastCheck: today(), backupAsk: today() },
      accounts: [
        { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 100 },
        { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 500 },
        { id: "k", name: "Card", type: "card", currency: "USD", opening: 0 },
      ],
      txns: [
        { id: "a1", ts: 1, date: ago(9), type: "expense", amount: 60, account: "c", cat: "food", note: "" },
        { id: "a2", ts: 2, date: ago(6), type: "expense", amount: 70, account: "b", cat: "food", note: "" },
        { id: "a3", ts: 3, date: ago(3), type: "income", amount: 900, account: "b", cat: "income", note: "" },
      ],
    });
    commit();
    window.was = data();
    pick("a1");
  });
  await tap(page, '[data-act="sel-acc"]');
  ok(
    await page.evaluate(() => $('#sheet [data-act="f-acc"][data-v="c"]').getAttribute("aria-pressed") === "true"),
    "the account they share is marked"
  );
  ok(await page.evaluate(() => $('#sheet [data-act="many-move"]').disabled), "nothing to move to it");
  await tap(page, '#sheet [data-act="f-acc"][data-v="b"]');
  await tap(page, '#sheet [data-act="many-move"]');
  r = await page.evaluate(() => ({ t: txt("#pop h3")[0], x: txt("#pop p")[0], day: dayLabel(addDays(today(), -6)) }));
  ok(r.t === "Not enough in Bank" && r.x.includes(r.day), "asked, with the day it dips: " + J(r));
  await tap(page, '#pop [data-act="pd-close"]');
  ok(await page.evaluate(() => data() === was && !!$("#sheet").innerHTML), "Go back: nothing changed, the sheet stays");
  await tap(page, '#sheet [data-act="many-move"]');
  await tap(page, '#pop [data-act="ask-ok"]');
  ok(await page.evaluate(() => entry("a1").account === "b" && !$("#sheet").innerHTML), "Save anyway moves it");
  await undo(page);
  await page.evaluate(() => pick("a1"));
  await tap(page, '[data-act="sel-acc"]');
  await tap(page, '#sheet [data-act="f-acc"][data-v="k"]');
  await tap(page, '#sheet [data-act="many-move"]');
  ok(await page.evaluate(() => entry("a1").account === "k"), "a card below zero is its debt: not asked");
  await ctx.close();

  // ---- long words, large text, sideways and wide
  for (const [n, o, size] of [
    ["Russian, 360 px, 130%", { viewport: { width: 360, height: 640 }, uiLang: "ru", locale: "ru" }, 20.8],
    ["German, 320 px", { viewport: { width: 320, height: 568 }, uiLang: "de", locale: "de" }, 16],
    ["Greek, sideways", { viewport: { width: 740, height: 360 }, uiLang: "el", locale: "el" }, 16],
    ["Turkish, tablet", { viewport: { width: 1280, height: 800 }, uiLang: "tr", locale: "tr" }, 16],
  ]) {
    const { ctx, page } = await open(o);
    r = await page.evaluate(size => {
      document.documentElement.style.fontSize = size + "px";
      pick("g1", "g2");
      const bar = document.querySelector("#app .selbar"),
        b = bar.getBoundingClientRect(),
        list = document.querySelector("#app .list").getBoundingClientRect();
      document.querySelector('#app .tx.en[data-v="g3"]').click();
      const cut = [...document.querySelectorAll("#app .selbar button")].filter(
        x => x.scrollWidth > x.clientWidth + 1
      ).length;
      snack("x", () => {});
      return {
        cut,
        in: b.left >= 0 && b.right <= innerWidth && Math.abs(b.bottom - innerHeight) < 1,
        over: Math.round(b.left) <= Math.round(list.left) && Math.round(b.right) >= Math.round(list.right),
      };
    }, size);
    await page.waitForTimeout(300); // the message has slid in
    r.snack = await page.evaluate(
      () =>
        document.querySelector("#snack .snack").getBoundingClientRect().bottom <=
        document.querySelector("#app .selbar").getBoundingClientRect().top
    );
    ok(!r.cut && r.in && r.over && r.snack, n + ": every word whole, under the list, the message above it " + J(r));
    await ctx.close();
  }

  ok(!errors.length, "no errors: " + errors.join(" | "));
  await browser.close();
  process.exitCode = fails ? 1 : process.exitCode;
})();
