// A backdated entry and a balance fix (docs/specs/plan-limits-cards.md §6.2, §10.5; issue #65). Saving an entry dated
// before a later balance fix on its account, that moves money the same way as the fix, asks whether it was part of
// it: Yes takes it out of the fix (the fix's amount is lowered, its first amount kept in `was`, the entry linked by
// `fromFix` and `fixAmt`), so the balance stays as the person set it; No keeps the fix; Go back saves nothing. An
// entry bigger than the fix takes the fix to 0 and the rest moves the balance. Editing or deleting a linked entry
// gives the money back first; deleting a fix clears its links. One Undo covers everything, migrate() sanitises the
// new fields, and an older Tally, which only reads `amount`, shows the same balances.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const J = JSON.stringify;
const rnd2 = n => Math.round(n * 1000) / 1000 + 0;
const x = (id, ts, date, type, amount, account, extra) => ({ id, ts, date, type, amount, account, note: "", ...extra });
/* today is Wed, Jun 17: Cash was fixed by −$20.00 on Sun, Jun 14 and holds $94.50 */
const seed = more => ({
  v: 8,
  settings: { cur: "USD", lastCheck: "2026-06-17", week: 1, clock: "24" },
  accounts: [
    { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 114.5, archived: false },
    { id: "e", name: "Everyday", type: "bank", currency: "USD", opening: 4120, archived: false },
  ],
  loans: [],
  txns: [x("fx", 100, "2026-06-14", "adjust", -20, "c"), ...(more || [])],
  assets: [],
});
/* 1.5.2's balances(), copied: an older Tally reads only each entry's amount */
function oldBalances(S) {
  const b = {};
  S.accounts.forEach(a => (b[a.id] = +a.opening || 0));
  const rnd = n => Math.round(n * 1000) / 1000 + 0;
  S.txns.forEach(t => {
    if (!(t.account in b)) return;
    if (t.type === "expense") b[t.account] -= t.amount;
    else if (t.type === "income" || t.type === "adjust") b[t.account] += t.amount;
    else if (t.type === "transfer") {
      b[t.account] -= t.amount;
      if (t.to in b) b[t.to] += t.toAmount != null ? t.toAmount : t.amount;
    } else if (t.type === "loan") b[t.account] += t.dir === "in" ? t.amount : -t.amount;
  });
  for (const k in b) b[k] = rnd(b[k]);
  return b;
}

(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "en-US" });
  await ctx.addInitScript(() => {
    window.Android = { getColors: () => null, setBars() {}, setWidget() {}, setReminders() {} };
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  const cl = s => String(s).replace(/⁠/g, "").replace(/\s+/g, " ").trim();
  const tap = async sel => {
    await page.click(sel);
    await page.waitForTimeout(320);
  };
  const load = o =>
    page.evaluate(o => {
      closeSheet2();
      closeSheet();
      closePop();
      S = migrate(o);
      RBC = LPC = null;
      commit();
      V.screen = "home";
      V.open = "";
      render();
    }, o);
  const db = () =>
    page.evaluate(() => JSON.parse(JSON.stringify({ txns: S.txns, bal: balances(), sheet: !!$("#sheet").innerHTML })));
  const txnsJson = () => page.evaluate(() => JSON.stringify(S.txns));
  const byId = (d, id) => d.txns.find(t => t.id === id) || {};
  const newest = d => d.txns.filter(t => t.type !== "adjust").sort((a, b) => b.ts - a.ts)[0] || {};
  const dlg = () =>
    page
      .evaluate(() => {
        const d = document.querySelector("#pop .dialog"),
          c = s => (s ? s.textContent : "");
        if (!d) return null;
        return {
          title: c(d.querySelector(".dlg-t")),
          text: c(d.querySelector(".dlg-x")),
          btns: [...d.querySelectorAll(".cd-btns button")].map(b => [b.textContent, b.className.replace(/^btn /, "")]),
        };
      })
      .then(d => d && { title: cl(d.title), text: cl(d.text), btns: d.btns.map(([t, c]) => [cl(t), c]) });
  const answer = async start => {
    const i = await page.evaluate(
      l => [...document.querySelectorAll("#pop .cd-btns button")].findIndex(b => b.textContent.trim().startsWith(l)),
      start
    );
    if (i < 0) throw new Error("no answer " + start);
    await tap('#pop [data-act="cd"][data-v="' + i + '"]');
  };
  /* the Spent (or Received) form: an amount on an account and day, with a payee; or an edit of entry id */
  const entryForm = async (o = {}) => {
    await page.evaluate(
      ([id, type]) => txSheet(id || null, type, type === "income" ? "income" : "groceries"),
      [o.id, o.type || "expense"]
    );
    await page.waitForTimeout(200);
    if (o.acc) await tap('#sheet [data-act="f-acc"][data-v="' + o.acc + '"]');
    if (o.amount != null) await page.fill("#sheet #f-amt", o.amount);
    if (o.payee != null) await page.fill("#sheet #f-payee", o.payee);
    if (o.charge) {
      await tap('#sheet [data-act="addon-add"][data-v="charge"]');
      await page.fill("#sheet #f-charge", o.charge);
    }
    if (o.date) await page.evaluate(d => setDateField($("#f-date"), d), o.date);
    await tap('#sheet [data-act="tx-save"]');
  };
  const snackText = () => page.evaluate(() => $("#snack").textContent).then(cl);

  // 1. the question, then Yes: the balance stays, the fix is lowered and keeps its first amount, the entry is linked
  await load(seed());
  let before = await txnsJson();
  await entryForm({ acc: "c", amount: "12.40", payee: "Farmers market", date: "2026-06-12" });
  let q = await dlg();
  ok(
    !!q &&
      q.title === "Was this part of the balance fix?" &&
      q.text === "Cash was fixed by −$20.00 on Sun, Jun 14." &&
      J(q.btns) ===
        J([
          ["Yes · Cash stays $94.50", "cd-main"],
          ["No · Cash becomes $82.10", "cd-alt"],
          ["Go back", "cd-out"],
        ]),
    "a 12.40 expense dated before the fix asks, with both answers " + J(q)
  );
  ok((await txnsJson()) === before, "nothing is saved while the question is open");
  await answer("Yes");
  let d = await db(),
    t = newest(d),
    f = byId(d, "fx");
  ok(
    d.bal.c === 94.5 && f.amount === -7.6 && f.was === -20 && t.fromFix === "fx" && t.fixAmt === 12.4 && !d.sheet,
    "Yes: Cash stays $94.50, the fix is −7.60 (was −20), the entry is linked " + J({ bal: d.bal, f, t })
  );
  /* an older Tally reads the same balances, from the saved data as it is and without the fields it doesn't know */
  const old = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("tally:v1"));
    return { s, now: balances() };
  });
  const bare = JSON.parse(J(old.s), (k, v) =>
    ["was", "fromFix", "fixAmt", "fromFix2", "fixAmt2"].includes(k) ? undefined : v
  );
  ok(
    J(oldBalances(old.s)) === J(old.now) && J(oldBalances(bare)) === J(old.now),
    "1.5.2's balances() on the saved data equal 1.5.3's " + J(old.now)
  );
  // the fix's opened row: a receipt of what was taken out of it, then the balance before and after it
  const toHistory = () =>
    page.evaluate(() => {
      V.screen = "history";
      V.open = "";
      HF = histBlank();
      histAllTime();
      render();
    });
  /* the opened fix's receipt as [words, figure] lines, how TalkBack meets it, and its boxes as "label figure" */
  const opened = id =>
    page
      .evaluate(id => {
        const o = $('.txo[data-v="' + id + '"]'),
          r = o && o.querySelector(".rcpt");
        return {
          lines: r
            ? [...r.querySelectorAll(".rl")].map(l => [
                l.className.replace("rl ", ""),
                [...l.firstChild.childNodes]
                  .filter(n => !(n.classList && n.classList.contains("vh")))
                  .map(n => n.textContent)
                  .join(""),
                l.querySelector("b") ? l.querySelector("b").textContent : "",
              ])
            : null,
          /* for TalkBack: a list (its tag and role), each line one item read "words, figure" */
          role: r && r.tagName + " " + r.getAttribute("role"),
          items: r ? [...r.children].map(l => l.tagName + " " + l.textContent) : null,
          day: r && r.querySelector(".rd") ? getComputedStyle(r.querySelector(".rd")).whiteSpace : "",
          boxes: o ? [...o.querySelectorAll(".fbox")].map(b => b.textContent) : null,
        };
      }, id)
      .then(o => ({
        ...o,
        lines: o.lines && o.lines.map(l => l.map(cl)),
        items: o.items && o.items.map(cl),
        boxes: o.boxes && o.boxes.map(cl),
      }));
  await toHistory();
  await tap('.tx.en[data-v="fx"]');
  let rc = await opened("fx");
  ok(
    J(rc.lines) ===
      J([
        ["top", "Fixed by", "−$20.00"],
        ["sub", "Farmers market · Jun 12", "−$12.40"],
        ["rest", "Not found yet", "−$7.60"],
      ]) && rc.day === "nowrap",
    "the fix's opened row is a receipt: the fix, the entry with what it took, what is not found yet " + J(rc)
  );
  ok(
    rc.role === "UL list" &&
      J(rc.items) === J(["LI Fixed by, −$20.00", "LI Farmers market · Jun 12, −$12.40", "LI Not found yet, −$7.60"]) &&
      J(rc.boxes) === J(["Before$102.10", "After$94.50"]),
    "a list TalkBack reads line by line, then Before | After " + J(rc)
  );
  // hidden balances: the receipt stays (entry amounts), the balance boxes are left out
  await page.evaluate(() => {
    S.settings.hide = true;
    V.open = "fx";
    render();
  });
  rc = await opened("fx");
  ok(rc.lines && rc.lines.length === 3 && J(rc.boxes) === "[]", "hidden balances: the receipt, no boxes " + J(rc));
  await page.evaluate(() => {
    S.settings.hide = false;
    V.open = "";
    render();
  });
  // the entry says which fix it is part of
  const linked = await page.evaluate(() => {
    const t = S.txns.find(x => x.fromFix === "fx");
    V.open = t.id;
    render();
    const o = $('.txo[data-v="' + t.id + '"]');
    return o ? [...o.querySelectorAll(".added")].map(a => a.textContent) : null;
  });
  ok(
    !!linked && linked.map(cl).includes("Part of the fix on Jun 14"),
    "the linked entry's opened row says it is part of the fix " + J(linked)
  );
  await toHistory();
  await toHistory();
  // Undo: everything exactly as before the save
  await tap('#snack [data-act="undo"]');
  ok((await txnsJson()) === before, "Undo after Yes restores the fix to −20 and removes the entry, exactly");

  // 2. No: the fix stays, the balance moves
  await load(seed());
  await entryForm({ acc: "c", amount: "12.40", date: "2026-06-12" });
  await answer("No");
  d = await db();
  t = newest(d);
  f = byId(d, "fx");
  ok(
    d.bal.c === 82.1 && f.amount === -20 && !("was" in f) && !("fromFix" in t) && !("fixAmt" in t),
    "No: Cash becomes $82.10 and the fix is left alone " + J({ bal: d.bal, f, t })
  );

  // 3. Go back saves nothing and leaves the form open
  await load(seed());
  before = await txnsJson();
  await entryForm({ acc: "c", amount: "12.40", date: "2026-06-12" });
  await answer("Go back");
  d = await db();
  ok((await txnsJson()) === before && d.sheet && !(await dlg()), "Go back saves nothing; the form stays open");

  // 4. deleting a linked entry gives the money back to the fix
  await load(seed());
  await entryForm({ acc: "c", amount: "12.40", date: "2026-06-12" });
  await answer("Yes");
  let id = newest(await db()).id;
  await page.evaluate(id => rowDelete(id), id);
  await page.waitForTimeout(200);
  await answer("Delete");
  d = await db();
  f = byId(d, "fx");
  ok(
    !d.txns.some(x => x.id === id) && f.amount === -20 && !("was" in f) && d.bal.c === 94.5,
    "deleting the linked entry brings the fix back to −20; Cash stays $94.50 " + J({ f, bal: d.bal })
  );

  // 5. editing its amount gives the money back and asks again
  await load(seed());
  await entryForm({ acc: "c", amount: "12.40", date: "2026-06-12" });
  await answer("Yes");
  id = newest(await db()).id;
  before = await txnsJson();
  await entryForm({ id, amount: "5" });
  q = await dlg();
  ok(
    !!q && q.text === "Cash was fixed by −$20.00 on Sun, Jun 14." && q.btns[0][0] === "Yes · Cash stays $94.50",
    "an edit of a linked entry gives back 12.40 first, then asks again " + J(q)
  );
  await answer("Yes");
  d = await db();
  t = byId(d, id);
  f = byId(d, "fx");
  ok(
    f.amount === -15 && f.was === -20 && t.fixAmt === 5 && t.fromFix === "fx" && d.bal.c === 94.5,
    "Yes: the fix is −15, the entry takes 5, Cash stays $94.50 " + J({ f, t, bal: d.bal })
  );
  await tap('#snack [data-act="undo"]');
  ok((await txnsJson()) === before, "Undo after the edit restores the fix and the entry exactly");
  // an edit that changes nothing the fix depends on keeps the link without asking
  await entryForm({ id, payee: "Bakery" });
  d = await db();
  t = byId(d, id);
  f = byId(d, "fx");
  ok(
    !(await dlg()) && t.payee === "Bakery" && t.fixAmt === 12.4 && f.amount === -7.6 && f.was === -20,
    "a new payee keeps the link as it was, with no question " + J({ f, t })
  );
  // moving it after the fix's day ends the link: the balance moves, the snackbar says so
  await entryForm({ id, date: "2026-06-15" });
  d = await db();
  t = byId(d, id);
  f = byId(d, "fx");
  const said = await snackText();
  ok(
    !(await dlg()) && !("fromFix" in t) && f.amount === -20 && !("was" in f) && d.bal.c === 82.1,
    "dated after the fix: the link ends, the fix is −20 again and Cash $82.10 " + J({ f, t, bal: d.bal })
  );
  ok(said.startsWith("Out of the fix · Cash now $82.10"), "the snackbar says so: " + said);

  // 6. bigger than the fix: the fix goes to 0 and the rest moves the balance
  await load(seed());
  await entryForm({ acc: "c", amount: "30", date: "2026-06-12" });
  q = await dlg();
  ok(!!q && q.btns[0][0] === "Yes · fix to 0, Cash −$10.00", "a 30.00 expense offers the fix to 0 " + J(q));
  await answer("Yes");
  d = await db();
  t = newest(d);
  f = byId(d, "fx");
  ok(
    f.amount === 0 && f.was === -20 && t.fixAmt === 20 && d.bal.c === 84.5,
    "the fix is 0 (was −20), the entry takes 20, Cash moves by −10.00 " + J({ f, t, bal: d.bal })
  );
  // a fully explained fix: dim in History, saying so
  await page.evaluate(() => {
    V.screen = "history";
    V.open = "";
    HF = histBlank();
    histAllTime();
    render();
  });
  const row = await page.evaluate(() => {
    const r = $('.tx.en[data-v="fx"]');
    return r ? { cls: r.className, text: r.textContent } : null;
  });
  ok(
    !!row && / dim\b/.test(row.cls) && cl(row.text).includes("Fully explained"),
    "a fix at 0 is dim and says Fully explained " + J(row)
  );
  await tap('.tx.en[data-v="fx"]');
  rc = await opened("fx");
  ok(
    J(rc.lines) ===
      J([
        ["top", "Fixed by", "−$20.00"],
        ["sub", "Groceries · Jun 12", "−$20.00"],
        ["rest", "Fully explained", ""],
      ]) && J(rc.boxes) === "[]",
    "a fully explained fix: its receipt ends in Fully explained, with no Before | After (the same balance twice) " +
      J(rc)
  );

  // 7. no question when the entry can't explain the fix
  await load(seed());
  await entryForm({ type: "income", acc: "c", amount: "5", date: "2026-06-12" });
  d = await db();
  ok(!(await dlg()) && d.bal.c === 99.5 && !d.sheet, "income before a fix that took money off: no question");
  await load(seed());
  await entryForm({ acc: "c", amount: "5", date: "2026-06-15" });
  d = await db();
  ok(!(await dlg()) && d.bal.c === 89.5, "an expense after the fix's day: no question");
  await load(seed());
  await entryForm({ acc: "c", amount: "5", date: "2026-06-14" });
  ok(!!(await dlg()), "an expense on the fix's own day asks too (the same day counts)");
  await answer("No");
  await load(seed());
  await entryForm({ acc: "e", amount: "5", date: "2026-06-12" });
  d = await db();
  ok(!(await dlg()) && d.bal.e === 4115, "an expense on another account: no question");
  await load(seed([x("old", 50, "2026-06-10", "expense", 4, "c", { cat: "groceries" })]));
  await entryForm({ id: "old", amount: "6" });
  d = await db();
  ok(!(await dlg()) && d.bal.c === 88.5, "an edit of an entry that was never linked: no question " + J(d.bal));

  // 8. a transfer touching two fixes asks once, naming both
  const two = () =>
    seed([x("fx2", 101, "2026-06-15", "adjust", 50, "e")]); /* Everyday was fixed by +$50.00 on Mon, Jun 15 */
  await load(two());
  before = await txnsJson();
  const bal0 = (await db()).bal;
  await page.evaluate(() => trSheet());
  await page.waitForTimeout(200);
  await page.fill("#sheet #f-amt", "10");
  await page.evaluate(d => setDateField($("#f-date"), d), "2026-06-10");
  await tap('#sheet [data-act="tr-save"]');
  q = await dlg();
  ok(
    !!q &&
      q.text === "Cash was fixed by −$20.00 on Sun, Jun 14. Everyday was fixed by +$50.00 on Mon, Jun 15." &&
      J(q.btns.map(b => b[0])) === J(["Yes · from both fixes", "No · keep both fixes", "Go back"]),
    "a transfer Cash → Everyday asks once and names both fixes " + J(q)
  );
  await answer("Yes");
  d = await db();
  t = newest(d);
  ok(
    byId(d, "fx").amount === -10 &&
      byId(d, "fx2").amount === 40 &&
      t.fromFix === "fx" &&
      t.fixAmt === 10 &&
      t.fromFix2 === "fx2" &&
      t.fixAmt2 === 10 &&
      J(d.bal) === J(bal0),
    "Yes: both fixes give 10, both balances stay " + J({ t, bal: d.bal })
  );
  const both = await page.evaluate(id => {
    V.screen = "history";
    HF = histBlank();
    histAllTime();
    render();
    V.open = id;
    render();
    const o = $('.txo[data-v="' + id + '"]');
    return o ? [...o.querySelectorAll(".added")].map(a => a.textContent).slice(1) : null;
  }, t.id);
  ok(
    J((both || []).map(cl)) === J(["Part of the fix on Jun 14", "Part of the fix on Jun 15"]),
    "the transfer's opened row names each fix it is part of, one line each " + J(both)
  );
  await page.evaluate(id => rowDelete(id), t.id);
  await page.waitForTimeout(200);
  await answer("Delete");
  d = await db();
  ok(
    byId(d, "fx").amount === -20 && byId(d, "fx2").amount === 50 && J(d.bal) === J(bal0),
    "deleting the transfer gives both fixes their money back " + J(d.txns)
  );
  ok((await txnsJson()) === before, "the notebook is exactly as before the transfer");

  // 8b. an add-on's charge was missing too: it comes out of the fix with its entry, so the balance really stays
  await load(seed());
  before = await txnsJson();
  await entryForm({ acc: "c", amount: "12.40", charge: "0.50", date: "2026-06-12" });
  q = await dlg();
  ok(
    !!q && q.btns[0][0] === "Yes · Cash stays $94.50" && q.btns[1][0] === "No · Cash becomes $81.60",
    "a 12.40 purchase with a 0.50 charge: Yes keeps Cash at $94.50 " + J(q)
  );
  await answer("Yes");
  d = await db();
  t = d.txns.find(x => x.type === "expense" && !x.feeOf) || {};
  f = byId(d, "fx");
  ok(
    d.bal.c === 94.5 && f.amount === -7.1 && f.was === -20 && t.fixAmt === 12.9 && !!t.feeId,
    "Yes: the fix takes 12.90 (purchase and charge), Cash stays exactly " + J({ f, t, bal: d.bal })
  );
  await tap('#snack [data-act="undo"]');
  ok((await txnsJson()) === before, "Undo after a purchase with its charge restores everything exactly");
  await entryForm({ acc: "c", amount: "12.40", charge: "0.50", date: "2026-06-12" });
  await answer("Yes");
  t = (await db()).txns.find(x => x.type === "expense" && !x.feeOf) || {};
  await page.evaluate(id => rowDelete(id), t.id);
  await page.waitForTimeout(200);
  await answer("Delete");
  d = await db();
  ok(
    byId(d, "fx").amount === -20 && !("was" in byId(d, "fx")) && d.bal.c === 94.5 && d.txns.length === 1,
    "deleting it (with its charge) gives the fix all 12.90 back " + J(d)
  );
  // a transfer's charge on From comes out of From's fix
  await load(two());
  before = await txnsJson();
  await page.evaluate(() => trSheet());
  await page.waitForTimeout(200);
  await page.fill("#sheet #f-amt", "10");
  await tap('#sheet [data-act="addon-add"][data-v="xcharge"]');
  await page.fill("#sheet #f-charge", "1");
  await page.evaluate(d => setDateField($("#f-date"), d), "2026-06-10");
  await tap('#sheet [data-act="tr-save"]');
  await answer("Yes");
  d = await db();
  t = d.txns.find(x => x.type === "transfer") || {};
  ok(
    byId(d, "fx").amount === -9 &&
      byId(d, "fx2").amount === 40 &&
      t.fixAmt === 11 &&
      t.fixAmt2 === 10 &&
      J(d.bal) === J(bal0),
    "a transfer with a 1.00 charge: From's fix takes 11, To's 10, both balances stay " + J({ t, bal: d.bal })
  );
  await tap('#snack [data-act="undo"]');
  ok((await txnsJson()) === before, "Undo after the transfer with its charge restores everything exactly");

  // 9. deleting a fix with linked entries warns, and clears their links
  await load(seed());
  await entryForm({ acc: "c", amount: "12.40", date: "2026-06-12" });
  await answer("Yes");
  await entryForm({ acc: "c", amount: "3", date: "2026-06-13" });
  await answer("Yes");
  await page.evaluate(() => adjSheet("fx"));
  await page.waitForTimeout(200);
  await tap('#sheet [data-act="adj-del"]');
  q = await dlg();
  ok(!!q && q.text.endsWith("Its 2 linked entries stay."), "deleting the fix warns about its linked entries " + J(q));
  await answer("Delete");
  d = await db();
  ok(
    !d.txns.some(x => x.id === "fx") &&
      d.txns.every(x => !("fromFix" in x) && !("fixAmt" in x)) &&
      d.txns.length === 2 &&
      d.bal.c === 99.1,
    "the fix goes, its entries stay without links " + J(d)
  );

  // 10. migrate() keeps valid links, drops broken ones, and keeps `was` only on fixes
  const m = await page.evaluate(
    ([o]) => migrate(o).txns,
    [
      {
        ...seed(),
        txns: [
          x("fx", 100, "2026-06-14", "adjust", -7.6, "c", { was: -20 }),
          x("ok", 101, "2026-06-12", "expense", 12.4, "c", { cat: "groceries", fromFix: "fx", fixAmt: 12.4 }),
          x("gone", 102, "2026-06-12", "expense", 5, "c", { cat: "groceries", fromFix: "nope", fixAmt: 5 }),
          x("late", 103, "2026-06-15", "expense", 5, "c", { cat: "groceries", fromFix: "fx", fixAmt: 5 }),
          x("bad", 104, "2026-06-12", "expense", 5, "c", { cat: "groceries", fromFix: "fx", fixAmt: "x" }),
          x("big", 105, "2026-06-12", "expense", 5, "c", { cat: "groceries", fromFix: "fx", fixAmt: 9 }),
          x("w", 106, "2026-06-12", "expense", 1, "c", { cat: "groceries", was: 3 }),
          x("other", 107, "2026-06-12", "expense", 2, "e", { cat: "groceries", fromFix: "fx", fixAmt: 2 }),
          x("chg", 108, "2026-06-11", "expense", 1, "c", {
            cat: "groceries",
            feeId: "chgf",
            fromFix: "fx",
            fixAmt: 1.5,
          }),
          x("chgf", 109, "2026-06-11", "expense", 0.5, "c", { cat: "groceries", feeOf: "chg" }),
        ],
      },
    ]
  );
  const mi = id => m.find(t => t.id === id) || {};
  ok(mi("fx").was === -20 && mi("ok").fromFix === "fx" && mi("ok").fixAmt === 12.4, "migrate() keeps a valid link");
  ok(mi("chg").fixAmt === 1.5, "migrate() counts a purchase's charge in what it may take from its fix " + J(mi("chg")));
  ok(
    ["gone", "late", "bad", "big", "other"].every(k => !("fromFix" in mi(k)) && !("fixAmt" in mi(k))),
    "migrate() drops a link to no fix, a later entry, a bad or too big amount, another account " + J(m)
  );
  ok(!("was" in mi("w")), "migrate() keeps `was` only on fixes");

  // 11. one balance fix per account per day: a second save that day folds into the first, each save a step
  const setBal = async (acc, v) => {
    await page.evaluate(a => accOpen(a), acc);
    await page.waitForTimeout(200);
    await page.fill("#sheet #f-actual", v);
    await tap('#sheet [data-act="fix-save"]');
  };
  const fixesOn = (d, acc) => d.txns.filter(t => t.type === "adjust" && t.account === acc && t.date === "2026-06-17");
  await load(seed());
  await setBal("c", "90");
  before = await txnsJson();
  await setBal("c", "85");
  d = await db();
  let fz = fixesOn(d, "c");
  ok(
    fz.length === 1 &&
      fz[0].amount === -9.5 &&
      !("was" in fz[0]) &&
      J(fz[0].steps.map(x => x.amount)) === J([-4.5, -5]) &&
      fz[0].steps[0].ts === fz[0].ts &&
      fz[0].steps[1].ts >= fz[0].ts &&
      d.bal.c === 85,
    "a second fix today folds into the first: −9.50 in two steps, Cash $85.00 " + J(fz)
  );
  await tap('#snack [data-act="undo"]');
  ok((await txnsJson()) === before, "one Undo takes the second step back exactly");
  // a fix entries were taken out of: its first amount grows too, its links stay
  const at = (h, m) => page.evaluate(([h, m]) => new Date(2026, 5, 17, h, m).getTime(), [h, m]);
  const t1406 = await at(14, 6),
    t1830 = await at(18, 30);
  const linkedToday = () =>
    seed([
      x("fy", t1406, "2026-06-17", "adjust", -7.6, "c", { was: -20 }),
      x("lk", 50, "2026-06-12", "expense", 12.4, "c", {
        cat: "groceries",
        payee: "Farmers market",
        fromFix: "fy",
        fixAmt: 12.4,
      }),
    ]);
  await load(linkedToday());
  let bal = (await db()).bal.c;
  await setBal("c", String(bal - 3));
  d = await db();
  f = byId(d, "fy");
  ok(
    fixesOn(d, "c").length === 1 &&
      f.amount === -10.6 &&
      f.was === -23 &&
      J(f.steps.map(x => x.amount)) === J([-20, -3]) &&
      byId(d, "lk").fromFix === "fy" &&
      d.bal.c === rnd2(bal - 3),
    "folded into a fix with a linked entry: −10.60 of −23.00, the link kept " + J({ f, bal: d.bal })
  );
  // its receipt: each save with its time, then the entries, then what is not found yet
  await page.evaluate(ts => {
    const f = entry("fy");
    f.steps = [f.steps[0], { ts, amount: -3 }];
    commit();
  }, t1830);
  await toHistory();
  await tap('.tx.en[data-v="fy"]');
  rc = await opened("fy");
  ok(
    J(rc.lines) ===
      J([
        ["top", "Fixed at 14:06", "−$20.00"],
        ["top", "Fixed at 18:30", "−$3.00"],
        ["sub", "Farmers market · Jun 12", "−$12.40"],
        ["rest", "Not found yet", "−$10.60"],
      ]) && J(rc.items.slice(0, 2)) === J(["LI Fixed at 14:06, −$20.00", "LI Fixed at 18:30, −$3.00"]),
    "the folded fix's receipt lists each save with its time " + J(rc)
  );
  // deleting it deletes the whole day's fix (its entries stay, unlinked); one Undo brings it back
  before = await txnsJson();
  await page.evaluate(() => adjSheet("fy"));
  await page.waitForTimeout(200);
  await tap('#sheet [data-act="adj-del"]');
  await answer("Delete");
  d = await db();
  ok(
    fixesOn(d, "c").length === 0 && !("fromFix" in byId(d, "lk")) && !!byId(d, "lk").id,
    "Delete takes the whole day's fix; its entry stays without its link " + J(d.txns)
  );
  await tap('#snack [data-act="undo"]');
  ok((await txnsJson()) === before, "Undo brings the folded fix back exactly");
  // a save that takes it the other way: its links end (they no longer explain it), the balance is as typed
  await load(linkedToday());
  bal = (await db()).bal.c;
  await setBal("c", String(bal + 30));
  d = await db();
  f = byId(d, "fy");
  ok(
    f.amount === 22.4 &&
      !("was" in f) &&
      J(f.steps.map(x => x.amount)) === J([-7.6, 30]) &&
      !("fromFix" in byId(d, "lk")) &&
      d.bal.c === rnd2(bal + 30),
    "a fold to the other side of 0 ends the links; the steps still add up " + J({ f, lk: byId(d, "lk") })
  );
  // folded back to 0: the fix stays, dim, fully explained
  await load(seed());
  await setBal("c", "90");
  await setBal("c", "94.5");
  d = await db();
  fz = fixesOn(d, "c");
  ok(fz.length === 1 && fz[0].amount === 0 && fz[0].steps.length === 2, "two saves that cancel out leave a fix at 0");
  await toHistory();
  const z = await page.evaluate(id => {
    const r = $('.tx.en[data-v="' + id + '"]');
    return r ? { cls: r.className, text: r.textContent } : null;
  }, fz[0].id);
  ok(!!z && / dim\b/.test(z.cls) && cl(z.text).includes("Fully explained"), "it is dim, Fully explained " + J(z));

  // 12. migrate() folds a day's fixes into the first (its id and time), moving links; no balance changes a cent
  const many = {
    ...seed(),
    txns: [
      x("fa", 100, "2026-06-14", "adjust", -7.6, "c", { was: -20 }),
      x("fb", 300, "2026-06-14", "adjust", -5, "c", { was: -8 }),
      x("fc", 50, "2026-06-15", "adjust", 3, "c"),
      x("fd", 200, "2026-06-14", "adjust", 10.25, "e"),
      x("fe", 400, "2026-06-14", "adjust", 0.1, "e", { note: "Coins" }),
      x("L", 60, "2026-06-12", "expense", 12.4, "c", { cat: "groceries", fromFix: "fa", fixAmt: 12.4 }),
      x("M", 70, "2026-06-13", "expense", 3, "c", { cat: "groceries", fromFix: "fb", fixAmt: 3 }),
      x("st", 80, "2026-06-10", "adjust", -9, "e", {
        steps: [
          { ts: 1, amount: -4 },
          { ts: 2, amount: -4 },
        ],
      }),
      x("s1", 90, "2026-06-09", "adjust", -9, "e", { steps: [{ ts: 1, amount: -9 }] }),
    ],
  };
  const mig = await page.evaluate(o => {
    const s = migrate(JSON.parse(JSON.stringify(o)));
    const was = S;
    S = s;
    const b = balances();
    S = was;
    return { txns: s.txns, bal: b };
  }, many);
  const mg = id => mig.txns.find(t => t.id === id) || {};
  ok(
    J(oldBalances(many)) === J(mig.bal) && J(oldBalances({ ...many, txns: mig.txns })) === J(mig.bal),
    "folding changes no balance, in 1.5.3 or an older Tally " + J(mig.bal)
  );
  ok(
    !mig.txns.some(t => t.id === "fb" || t.id === "fe") &&
      mg("fa").amount === -12.6 &&
      mg("fa").was === -28 &&
      mg("fa").ts === 100 &&
      J(mg("fa").steps) ===
        J([
          { ts: 100, amount: -20 },
          { ts: 300, amount: -8 },
        ]) &&
      mg("L").fromFix === "fa" &&
      mg("M").fromFix === "fa" &&
      mg("M").fixAmt === 3,
    "Cash's two Jun 14 fixes are one, −12.60 of −28.00, both links on it " + J([mg("fa"), mg("L"), mg("M")])
  );
  ok(
    mg("fc").amount === 3 &&
      !("steps" in mg("fc")) &&
      mg("fd").amount === 10.35 &&
      mg("fd").note === "Coins" &&
      J(mg("fd").steps.map(x => x.amount)) === J([10.25, 0.1]),
    "another day's fix stays apart; another account's fold on its own, keeping a note " + J([mg("fc"), mg("fd")])
  );
  ok(!("steps" in mg("st")) && !("steps" in mg("s1")), "steps that don't add up, or only one, are dropped");
  const again = await page.evaluate(o => migrate(JSON.parse(JSON.stringify(o))).txns, { ...many, txns: mig.txns });
  ok(J(again) === J(mig.txns), "read again (a backup of it), it stays as it is");

  ok(errors.length === 0, "no page errors " + J(errors));

  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exitCode = fails ? 1 : 0;
})().catch(e => {
  console.error(e);
  process.exit(1);
});
