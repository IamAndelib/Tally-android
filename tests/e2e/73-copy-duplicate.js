// An opened entry's Copy (its details as text) and Duplicate (the same entry again, for today): what is copied for each
// kind, what a duplicate starts from and saves, where neither is offered, and the four buttons in every language.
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
  const open = async (o = {}, own = 2) => {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "en-US", ...o }),
      page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    await page.addInitScript(own => {
      window.COPIED = [];
      window.Android = {
        copyText(s) {
          window.COPIED.push(s);
          return own;
        },
      };
    }, own);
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
          { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 5000 },
          { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 900 },
          { id: "e", name: "Euro", type: "bank", currency: "EUR", opening: 900 },
          { id: "old", name: "Old", type: "bank", currency: "USD", opening: 500, archived: true },
        ],
        assets: [{ id: "g", name: "Gold", i: "diamond", e: "", c: "#c98500", currency: "USD", value: 100 }],
        loans: [
          { id: "l1", kind: "lend", person: "Sam", account: "c", date: ago(9), note: "", status: "open" },
          { id: "l2", kind: "borrow", person: "Maya", account: "b", date: ago(9), note: "", status: "open" },
        ],
        txns: [
          x("s", 3, "expense", 12.5, "c", { cat: "food", payee: "Corner Café", note: "Lunch with Ana" }),
          x("p", 3, "expense", 118, "b", { cat: "shopping", feeId: "pf" }),
          x("pf", 3, "expense", 3.5, "b", { cat: "shopping", feeOf: "p" }),
          x("i", 4, "income", 2750, "b", { cat: "income", payee: "Northwind" }),
          x("t", 5, "transfer", 100, "b", { to: "e", toAmount: 92, feeId: "tf" }),
          x("tf", 5, "expense", 2, "b", { cat: "fees", feeOf: "t" }),
          x("d1", 9, "loan", 50, "c", { loan: "l1", dir: "out", principal: true, due: addDays(today(), 9), onTop: 5 }),
          x("p1", 2, "loan", 20, "c", { loan: "l1", dir: "in" }),
          x("d2", 9, "loan", 80, "b", { loan: "l2", dir: "in", principal: true }),
          x("fx", 1, "adjust", -24, "c"),
          x("fc", 6, "expense", 4, "b", { cat: "charges" }),
          x("o", 7, "expense", 9, "old", { cat: "food" }),
          x("ar", 8, "expense", 7, "b", { cat: "food", archived: true }),
          x("tr", 6, "adjust", -40, "b", { side: true, asset: "g", aname: "Gold", worth: 40, note: "Bought Gold" }),
        ],
      });
      V.screen = "history";
      commit();
    });
    return { ctx, page };
  };
  const row = async (page, id) => {
    await page.evaluate(id => {
      if (V.open !== id) rowToggle($('#app .tx.en[data-v="' + id + '"]'), id);
    }, id);
  };
  const acts = page =>
    page.evaluate(() => [...document.querySelectorAll("#app .txo .acts .btn")].map(b => b.dataset.act));

  // ---- 1. the text of each kind
  {
    const { ctx, page } = await open();
    const text = id =>
      page.evaluate(id => {
        COPIED.length = 0;
        copyEntry(id);
        return COPIED[0];
      }, id);
    // days before (or after) today, as English writes them
    const day = n =>
      new Date(new Date().setHours(12, 0, 0, 0) + n * 864e5).toLocaleDateString("en-US", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      });
    const want = {
      s: "Amount: −$12.50\nCategory: Eating out\nPaid to: Corner Café\nDate: " + day(-3) + "\nNote: Lunch with Ana",
      p: "Amount: −$121.50 · incl. $3.50 charge\nCategory: Shopping\nDate: " + day(-3),
      i: "Amount: +$2,750.00\nCategory: Income\nReceived from: Northwind\nDate: " + day(-4),
      t: "Transfer\nAmount: $100.00 → €92.00 · + $2.00 transfer charge\nFrom: Bank\nTo: Euro\nDate: " + day(-5),
      d1: "Lent to Sam\nAmount: −$50.00 · + $5.00 extra\nDate: " + day(-9) + "\nDue: " + day(9),
      p1: "Sam paid back\nAmount: +$20.00\nDate: " + day(-2),
      d2: "Borrowed from Maya\nAmount: +$80.00\nDate: " + day(-9),
      fx: "Balance fix\nAmount: −$24.00\nDate: " + day(-1),
      tr: "Bought Gold\nAmount: −$40.00\nDate: " + day(-6),
    };
    for (const id in want) {
      const got = await text(id);
      ok(got === want[id], "copy " + id + (got === want[id] ? "" : ": " + J(got)));
    }
    ok(
      await page.evaluate(() => {
        S.settings.hide = true;
        const x = entryText(entry("s"));
        S.settings.hide = false;
        return /12\.50/.test(x);
      }),
      "an entry's own amount is copied while balances are hidden, as its row shows it"
    );
    /* a deleted account's record: its amount is a whole balance, so it is never copied */
    ok(
      await page.evaluate(() => {
        const t = { ...entry("fx"), id: "mv", amount: 0, movedFrom: "Old wallet", moved: 3, came: 777, note: "" };
        return !/777/.test(entryText(t)) && /Old wallet/.test(entryText(t));
      }),
      "a move's record is copied without the balance that came"
    );
    ok(!(await page.$("#snack .snack")), "Android said it was copied: Tally says nothing");
    await ctx.close();
  }
  {
    const { ctx, page } = await open({}, 1); // before Android 13 nothing is said by the phone
    await row(page, "s");
    await page.click('#app .txo [data-act="tx-copy"]');
    ok((await page.textContent("#snack .snack")).includes("Copied"), "an older Android: Tally says Copied");
    ok((await page.evaluate(() => COPIED.length)) === 1, "Copy in an opened entry copies once");
    await ctx.close();
  }
  {
    const { ctx, page } = await open({}, 0);
    await page.evaluate(() => copyEntry("s"));
    ok((await page.textContent("#snack .snack")).includes("Couldn’t copy"), "a phone that refused: Tally says so");
    await ctx.close();
  }
  {
    const { ctx, page } = await open({ uiLang: "el", locale: "el-GR" });
    const x = await page.evaluate(() => entryText(entry("s")));
    ok(/^Ποσό: /.test(x) && x.includes("Corner Café") && x.includes("12,50"), "copied in Greek: " + J(x));
    await ctx.close();
  }

  // ---- 2. which entries offer what
  {
    const { ctx, page } = await open();
    const full = ["tx-open", "tx-dup", "tx-copy", "tx-del"],
      noDup = ["tx-open", "tx-copy", "tx-del"];
    for (const [id, want] of [
      ["s", full],
      ["i", full],
      ["t", full],
      ["d1", full],
      ["d2", full],
      ["p1", noDup],
      ["fx", noDup],
      ["fc", noDup],
      ["tr", noDup],
    ]) {
      await row(page, id);
      const got = await acts(page);
      ok(J(got) === J(want), "buttons of " + id + " " + J(got));
    }
    ok(
      J(
        await page.evaluate(() => {
          const d = document.createElement("div");
          d.innerHTML = txOpenView(entry("ar"));
          return [...d.querySelectorAll(".acts .btn")].map(b => b.dataset.act);
        })
      ) === J(["unarchive", "tx-copy", "tx-del"]),
      "an archived entry: Unarchive, Copy, Delete"
    );
    await ctx.close();
  }

  // ---- 3. a duplicate: the form filled in for today, a second entry when saved, the first untouched
  {
    const { ctx, page } = await open();
    const dup = async (id, save) => {
      const before = await page.evaluate(id => {
        hideSnack();
        V.screen = "history";
        commit();
        return { t: J2(entry(id)), n: S.txns.length, ids: S.txns.map(t => t.id) };
      }, id);
      await row(page, id);
      await page.waitForTimeout(330);
      await page.click('#app .txo [data-act="tx-dup"]');
      await page.waitForTimeout(120);
      const form = await page.evaluate(() => ({
        amt: $("#f-amt").value,
        sel:
          String(window.getSelection()) ||
          $("#f-amt").value.slice($("#f-amt").selectionStart, $("#f-amt").selectionEnd),
        date: $("#f-date").dataset.v,
        focus: document.activeElement.id,
      }));
      await page.waitForTimeout(330);
      await page.click('#sheet [data-act="' + save + '"]');
      await page.waitForTimeout(100);
      const after = await page.evaluate(
        ({ id, ids }) => ({
          t: J2(entry(id)),
          made: S.txns.filter(t => !ids.includes(t.id)),
          loans: S.loans.length,
        }),
        { id, ids: before.ids }
      );
      return { before, form, after };
    };
    await page.evaluate(() => {
      window.J2 = x => JSON.stringify(x);
    });
    let r = await dup("s", "tx-save");
    const t0 = await page.evaluate(() => today());
    ok(
      r.form.amt === "12.50" && r.form.sel === "12.50" && r.form.focus === "f-amt",
      "the amount is ready to type over " + J(r.form)
    );
    ok(r.form.date === t0, "the day is today");
    const m = r.after.made[0] || {};
    ok(
      r.after.made.length === 1 &&
        m.date === t0 &&
        m.amount === 12.5 &&
        m.cat === "food" &&
        m.payee === "Corner Café" &&
        m.note === "Lunch with Ana" &&
        m.account === "c",
      "a second entry like it " + J(r.after.made)
    );
    ok(r.before.t === r.after.t, "the first one is as it was");
    await page.click('#snack [data-act="undo"]');
    ok((await page.evaluate(() => S.txns.length)) === r.before.n, "Undo removes only the new one");

    r = await dup("p", "tx-save");
    ok(
      r.after.made.length === 2 && r.after.made.some(t => t.feeOf && t.amount === 3.5 && t.cat === "shopping"),
      "its charge comes along " + J(r.after.made.map(t => t.amount))
    );
    r = await dup("t", "tr-save");
    const tr = r.after.made.find(t => t.type === "transfer") || {};
    ok(
      tr.amount === 100 && tr.toAmount === 92 && tr.to === "e" && r.after.made.length === 2,
      "a transfer between two currencies, with its charge"
    );
    /* Home left on an earlier day: a new entry there is for that day, a duplicate is for today all the same */
    const days = await page.evaluate(async () => {
      const got = [];
      V.period = "day";
      V.anchor = addDays(today(), -3);
      for (const id of ["s", "t", "d1"]) {
        dupEntry(id);
        got.push($("#f-date").dataset.v === today());
        closeSheet();
      }
      txSheet(null, "expense");
      got.push($("#f-date").dataset.v === V.anchor);
      closeSheet();
      homePeriod();
      return got;
    });
    ok(J(days) === "[true,true,true,true]", "today also while Home shows another day " + J(days));
    r = await dup("d1", "loan-save");
    const d = r.after.made[0] || {};
    ok(
      r.after.made.length === 1 && d.loan === "l1" && d.principal && d.onTop === 5 && !d.due && d.date === t0,
      "lent again adds to the person's open list, without the due day " + J(d)
    );
    r = await dup("o", "tx-save");
    ok(
      (r.after.made[0] || {}).account === "c",
      "an archived account gives way to an open one in its currency, the one used last"
    );
    /* closed without saving: nothing */
    await page.evaluate(() => {
      hideSnack();
      commit();
      window.N = S.txns.length;
    });
    await row(page, "s");
    await page.waitForTimeout(330);
    await page.click('#app .txo [data-act="tx-dup"]');
    await page.waitForTimeout(330);
    await page.click('#sheet [data-act="close"]');
    ok(await page.evaluate(() => S.txns.length === N), "closed without saving, nothing is added");
    /* a hidden category takes no new entries */
    ok(
      await page.evaluate(() => {
        cat("food").hidden = true;
        dupEntry("s");
        return F.cat === null;
      }),
      "a hidden category: one has to be picked"
    );
    await ctx.close();
  }

  // ---- 4. from the loan's own sheet, and back to it
  {
    const { ctx, page } = await open();
    await page.evaluate(() => {
      V.screen = "liabs";
      commit();
      loanOpen("l1");
      loanRowToggle($('#sheet .lhist .tx[data-v="d1"]'), "d1");
    });
    ok(
      J(await page.evaluate(() => [...document.querySelectorAll("#sheet .txo .acts .btn")].map(b => b.dataset.act))) ===
        J(["loandraw-edit", "tx-dup", "tx-copy", "loanpay-del"]),
      "the loan sheet's rows have them too"
    );
    await page.waitForTimeout(330);
    await page.click('#sheet .txo [data-act="tx-dup"]');
    await page.waitForTimeout(400);
    ok((await page.inputValue("#f-person")) === "Sam", "Lend opens for the same person");
    await page.click('#sheet [data-act="close"]');
    await page.waitForTimeout(100);
    ok(!!(await page.$("#sheet .lhist")), "closed: back on the loan's sheet");
    await ctx.close();
  }

  // ---- 5. the buttons in every language: no word cut, in one row or two by two
  for (const [width, scale, spacing] of [
    [360, 1, ""],
    [360, 1.3, ""],
    [320, 1.3, ""],
    [320, 1.3, "0.12em"], // a phone's own font (Greek, Chinese) can be wider than this computer's
  ])
    for (const uiLang of ["en", "de", "el", "es", "fr", "id", "pt-BR", "ru", "tr", "zh-Hans"]) {
      const { ctx, page } = await open({ viewport: { width, height: 780 }, uiLang });
      await page.evaluate(s => (document.documentElement.style.fontSize = 16 * s + "px"), scale);
      if (spacing) await page.addStyleTag({ content: "#app .txo .acts .btn { letter-spacing: " + spacing + " }" });
      await row(page, "s");
      await page.waitForTimeout(60);
      const r = await page.evaluate(() => {
        fitFigures($("#app"));
        const b = [...document.querySelectorAll("#app .txo .acts .btn")],
          tops = new Set(b.map(x => Math.round(x.getBoundingClientRect().top)));
        return {
          n: b.length,
          rows: tops.size,
          cut: b
            .filter(x => x.scrollWidth > x.clientWidth + 1 || x.getBoundingClientRect().height < 47.5)
            .map(x => x.textContent),
          wide: document.documentElement.scrollWidth - innerWidth,
        };
      });
      ok(r.n === 4 && r.rows <= 2 && !r.cut.length && r.wide <= 0, [uiLang, width, scale, spacing, J(r)].join(" "));
      await ctx.close();
    }

  // From is archived and To is the account used last: From is another one, never To itself
  const { ctx: ctx3, page: page3 } = await open();
  const sides = await page3.evaluate(() => {
    closeSheet();
    const A = (id, archived) => ({
      id,
      name: id,
      type: "bank",
      currency: "USD",
      opening: 100,
      ...(archived ? { archived } : {}),
    });
    S = migrate({
      ...JSON.parse(JSON.stringify(S)),
      accounts: [A("x", true), A("y"), A("z")],
      loans: [],
      txns: [{ id: "q", ts: 1, date: "2026-06-01", type: "transfer", amount: 5, account: "x", to: "y", note: "" }],
    });
    S.settings.lastAcc = "y";
    commit();
    dupEntry("q");
    const r = [F.from, F.to];
    closeSheet();
    return r;
  });
  await ctx3.close();
  ok(
    JSON.stringify(sides) === '["z","y"]',
    "a copy of a transfer never goes to its own account: " + JSON.stringify(sides)
  );

  /* too few open accounts: the account form first, and once it is saved the copy is there, whole */
  const few = async (id, name) => {
    const c = await browser.newContext({ viewport: { width: 380, height: 844 } }),
      q = await c.newPage();
    q.on("pageerror", e => errors.push(String(e)));
    await q.goto(appUrl);
    await q.evaluate(
      ([id]) => {
        const A = (id, archived) => ({ id, name: id, type: "bank", currency: "USD", opening: 100, archived });
        const T = (id, type, amount, more) => ({
          id,
          ts: 1,
          date: "2026-06-01",
          type,
          amount,
          account: "x",
          note: "",
          ...more,
        });
        S = migrate({
          ...JSON.parse(JSON.stringify(S)),
          settings: { ...S.settings, cur: "USD" },
          accounts: [A("x", id !== "tr"), A("y", true)],
          loans: [
            { id: "L", ts: 1, kind: "lend", person: "Sam", account: "x", date: "2026-06-01", note: "", status: "open" },
          ],
          txns: [
            T("tr", "transfer", 5, { to: "y", note: "savings" }),
            T("sp", "expense", 7, { cat: "food", payee: "Cafe", note: "lunch" }),
            T("le", "loan", 9, { loan: "L", principal: true, dir: "out", note: "taxi" }),
          ],
        });
        commit();
        dupEntry(id);
      },
      [id]
    );
    await q.fill("#f-name", name);
    await q.evaluate(() => $('#sheet [data-act="acc-save"]').click());
    await q.waitForTimeout(450);
    const r = await q.evaluate(() => {
      const v = s => ($(s) || {}).value || "";
      const n = id => (acc(id) || {}).name || "";
      return [
        F && F.kind,
        v("#f-amt"),
        v("#f-note"),
        F && n(F.from || F.account),
        F && n(F.to),
        v("#f-payee") + v("#f-person"),
      ];
    });
    await c.close();
    return r;
  };
  for (const [id, want] of [
    ["tr", ["tr", "5.00", "savings", "x", "New", ""]],
    ["sp", ["tx", "7.00", "lunch", "New", "", "Cafe"]],
    ["le", ["loanf", "9.00", "taxi", "New", "", "Sam"]],
  ]) {
    const r = await few(id, "New");
    ok(J(r) === J(want), "an account added for a copy: the copy is filled in all the same " + J(r));
  }

  ok(!errors.length, "no page errors " + J(errors));
  await browser.close();
  process.exitCode = fails ? 1 : process.exitCode;
})();
