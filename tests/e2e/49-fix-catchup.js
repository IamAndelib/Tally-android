// A backdated entry and a balance fix (docs/specs/plan-limits-cards.md §6.2, §10.5; issue #65). The entry form shows a
// switch, "Part of the fix on Jun 14", when the entry's account has a balance fix dated on or after its day that moves
// money the same way: on, Save takes the entry out of the fix (the fix's amount is lowered, its first amount kept in
// `was`, the entry linked by `fromFix` and `fixAmt`), so the balance stays as the person set it; off, the balance
// moves. Its line says what Save leaves. Off for a new entry, on while catching up on a fix that already took one in
// (entries dated before its day), on for an edit of a linked entry. An entry bigger than the fix takes the fix to 0
// and the rest moves the balance. Editing or deleting a linked entry gives the money back first; deleting a fix clears
// its links. One fix per account per day: a second save folds in as a step. One Undo covers everything, migrate()
// sanitises and folds, and an older Tally, which only reads `amount`, shows the same balances.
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
  /* the Spent (or Received) form: an amount on an account and day, with a payee; or an edit of entry id (not saved) */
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
    if (o.date) await setDay(o.date);
  };
  /* the transfer form: From, To, an amount, a day, a transfer charge */
  const transferForm = async (o = {}) => {
    await page.evaluate(id => trSheet(id || null), o.id);
    await page.waitForTimeout(200);
    if (o.from) await tap('#sheet [data-act="tr-from"][data-v="' + o.from + '"]');
    if (o.to) await tap('#sheet [data-act="tr-to"][data-v="' + o.to + '"]');
    if (o.amount != null) await page.fill("#sheet #f-amt", o.amount);
    if (o.charge) {
      await tap('#sheet [data-act="addon-add"][data-v="xcharge"]');
      await page.fill("#sheet #f-charge", o.charge);
    }
    if (o.date) await setDay(o.date);
  };
  /* the day picked, as the date picker does it */
  const setDay = d =>
    page.evaluate(d => {
      setDateField($("#f-date"), d);
      formPreview();
    }, d);
  const save = () => tap('#sheet [data-act="tx-save"], #sheet [data-act="tr-save"]');
  /* the form's fix option: one card per side, its state, its name, its line, and what TalkBack hears */
  const cards = () =>
    page
      .evaluate(() =>
        [...document.querySelectorAll("#fx-opts .fxo")].map(b => ({
          side: +b.dataset.side,
          on: b.getAttribute("aria-checked"),
          role: b.tagName + " " + b.getAttribute("role"),
          label: b.getAttribute("aria-label"),
          title: b.querySelector(".t").textContent,
          line: b.querySelector(".s").textContent,
          desc: (document.getElementById(b.getAttribute("aria-describedby")) || {}).textContent,
          h: Math.round(b.getBoundingClientRect().height),
        }))
      )
      .then(l => l.map(c => ({ ...c, title: cl(c.title), line: cl(c.line), desc: cl(c.desc || "") })));
  const card = async (side = 0) => (await cards()).find(c => c.side === side) || null;
  const flip = (side = 0) => tap('#fx-opts .fxo[data-side="' + side + '"]');
  const snackText = () => page.evaluate(() => $("#snack").textContent).then(cl);

  // 1. the switch: shown for an entry dated before the fix (or on its day), off for a new entry, its line live
  await load(seed());
  let before = await txnsJson();
  await entryForm({ acc: "c", amount: "12.40", payee: "Farmers market", date: "2026-06-12" });
  let c = await card();
  ok(
    !!c &&
      c.role === "BUTTON switch" &&
      c.on === "false" &&
      c.title === "Part of the fix on Jun 14" &&
      c.label === "Part of the fix on Jun 14" &&
      c.line === "Cash becomes $82.10" &&
      c.desc === c.line &&
      c.h >= 56,
    "a 12.40 expense dated before the fix shows the switch, off, saying what Save leaves " + J(c)
  );
  await flip();
  c = await card();
  ok(c.on === "true" && c.line === "Cash stays $94.50", "switched on: Cash stays $94.50 " + J(c));
  ok((await txnsJson()) === before, "nothing is saved while switching");
  await page.fill("#sheet #f-amt", "5");
  ok((await card()).line === "Cash stays $94.50", "the line follows the amount, the switch stays on");
  await page.fill("#sheet #f-amt", "");
  c = await card();
  ok(!!c && c.line === "" && c.on === "true", "no amount yet: the name alone " + J(c));
  await page.fill("#sheet #f-amt", "12.40");
  // the day and the account decide whether it shows
  await setDay("2026-06-15");
  ok(!(await card()), "dated after the fix: no switch");
  await setDay("2026-06-12");
  ok((await card()).on === "true", "back before the fix: the switch as it was");
  await setDay("2026-06-14");
  c = await card();
  ok(!!c && c.on === "true", "on the fix's own day too (the same day counts) " + J(c));
  await setDay("2026-06-12");
  await tap('#sheet [data-act="f-acc"][data-v="e"]');
  ok(!(await card()), "another account, with no fix: no switch");
  await tap('#sheet [data-act="f-acc"][data-v="c"]');
  ok((await card()).on === "true", "Cash again: the switch as it was for that fix");
  await save();
  let d = await db(),
    t = newest(d),
    f = byId(d, "fx");
  ok(
    d.bal.c === 94.5 && f.amount === -7.6 && f.was === -20 && t.fromFix === "fx" && t.fixAmt === 12.4 && !d.sheet,
    "saved on: Cash stays $94.50, the fix is −7.60 (was −20), the entry is linked " + J({ bal: d.bal, f, t })
  );
  /* an older Tally reads the same balances, from the saved data as it is and without the fields it doesn't know */
  const old = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("tally:v1"));
    return { s, now: balances() };
  });
  const bare = JSON.parse(J(old.s), (k, v) =>
    ["was", "fromFix", "fixAmt", "fromFix2", "fixAmt2", "steps"].includes(k) ? undefined : v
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
        ["top", "Balance fix", "−$20.00"],
        ["sub", "Farmers market · Jun 12", "−$12.40"],
        ["rest", "Not found yet", "−$7.60"],
      ]) && rc.day === "nowrap",
    "the fix's opened row is a receipt: the fix, the entry with what it took, what is not found yet " + J(rc)
  );
  ok(
    rc.role === "UL list" &&
      J(rc.items) ===
        J(["LI Balance fix, −$20.00", "LI Farmers market · Jun 12, −$12.40", "LI Not found yet, −$7.60"]) &&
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
  // Undo: everything exactly as before the save
  await tap('#snack [data-act="undo"]');
  ok((await txnsJson()) === before, "Undo after saving on restores the fix to −20 and removes the entry, exactly");

  // 2. saved off: the fix stays, the balance moves
  await load(seed());
  await entryForm({ acc: "c", amount: "12.40", date: "2026-06-12" });
  await save();
  d = await db();
  t = newest(d);
  f = byId(d, "fx");
  ok(
    d.bal.c === 82.1 && f.amount === -20 && !("was" in f) && !("fromFix" in t) && !("fixAmt" in t),
    "saved off: Cash becomes $82.10 and the fix is left alone " + J({ bal: d.bal, f, t })
  );

  // 3. catching up: once the fix took one entry in, the next one dated before its day starts on; one on its day off
  await load(seed());
  await entryForm({ acc: "c", amount: "2", date: "2026-06-11" });
  await flip();
  await save();
  await entryForm({ acc: "c", amount: "3", date: "2026-06-13" });
  c = await card();
  ok(!!c && c.on === "true" && c.line === "Cash stays $94.50", "the second receipt starts on " + J(c));
  await setDay("2026-06-14");
  c = await card();
  ok(!!c && c.on === "false" && c.line === "Cash becomes $91.50", "dated the fix's own day, it starts off " + J(c));
  await page.evaluate(() => closeSheet());
  // a fix set today: same day counts, off by default
  await load(seed([x("ft", 300, "2026-06-17", "adjust", -4, "c")]));
  await entryForm({ acc: "c", amount: "1" });
  c = await card();
  ok(
    !!c && c.title === "Part of today’s fix" && c.on === "false" && c.line === "Cash becomes $89.50",
    "an entry today, with a fix set today: Part of today's fix, off " + J(c)
  );
  await page.evaluate(() => closeSheet());

  // 4. editing a linked entry: on; off gives the money back, with a snackbar saying so
  await load(seed());
  await entryForm({ acc: "c", amount: "12.40", date: "2026-06-12" });
  await flip();
  await save();
  let id = newest(await db()).id;
  before = await txnsJson();
  await entryForm({ id, amount: "5" });
  c = await card();
  ok(!!c && c.on === "true" && c.line === "Cash stays $94.50", "an edit of a linked entry: on, Cash stays " + J(c));
  await save();
  d = await db();
  t = byId(d, id);
  f = byId(d, "fx");
  ok(
    f.amount === -15 && f.was === -20 && t.fixAmt === 5 && t.fromFix === "fx" && d.bal.c === 94.5,
    "a new amount: the fix is −15, the entry takes 5, Cash stays $94.50 " + J({ f, t, bal: d.bal })
  );
  await tap('#snack [data-act="undo"]');
  ok((await txnsJson()) === before, "Undo after the edit restores the fix and the entry exactly");
  // an edit that changes nothing the fix depends on keeps the link
  await entryForm({ id, payee: "Bakery" });
  await save();
  d = await db();
  t = byId(d, id);
  f = byId(d, "fx");
  ok(
    t.payee === "Bakery" && t.fixAmt === 12.4 && f.amount === -7.6 && f.was === -20,
    "a new payee keeps the link as it was " + J({ f, t })
  );
  // switched off: the money goes back to the fix, the balance moves, the snackbar says so
  before = await txnsJson();
  await entryForm({ id });
  await flip();
  c = await card();
  ok(c.on === "false" && c.line === "Cash becomes $82.10", "switched off, it says Cash becomes $82.10 " + J(c));
  await save();
  d = await db();
  t = byId(d, id);
  f = byId(d, "fx");
  let said = await snackText();
  ok(
    !("fromFix" in t) &&
      f.amount === -20 &&
      !("was" in f) &&
      d.bal.c === 82.1 &&
      said.startsWith("Out of the fix · Cash is now $82.10"),
    "saved off: out of the fix, the fix −20 again, Cash $82.10, and the snackbar says so " + J({ f, t, said })
  );
  await tap('#snack [data-act="undo"]');
  ok((await txnsJson()) === before, "Undo puts the link back");
  // moving it after the fix's day: no switch, and saving ends the link
  await entryForm({ id, date: "2026-06-15" });
  ok(!(await card()), "dated after the fix: no switch");
  await save();
  d = await db();
  t = byId(d, id);
  f = byId(d, "fx");
  said = await snackText();
  ok(
    !("fromFix" in t) && f.amount === -20 && !("was" in f) && d.bal.c === 82.1,
    "dated after the fix: the link ends, the fix is −20 again and Cash $82.10 " + J({ f, t, bal: d.bal })
  );
  ok(said.startsWith("Out of the fix · Cash is now $82.10"), "the snackbar says so: " + said);
  // deleting a linked entry gives the money back to the fix
  await load(seed());
  await entryForm({ acc: "c", amount: "12.40", date: "2026-06-12" });
  await flip();
  await save();
  id = newest(await db()).id;
  await page.evaluate(id => rowDelete(id), id);
  await page.waitForTimeout(200);
  await answer("Delete");
  d = await db();
  f = byId(d, "fx");
  ok(
    !d.txns.some(x => x.id === id) && f.amount === -20 && !("was" in f) && d.bal.c === 94.5,
    "deleting the linked entry brings the fix back to −20; Cash stays $94.50 " + J({ f, bal: d.bal })
  );
  // an edit of an entry that was never linked: the switch, off (it was in the balance the fix set)
  await load(seed([x("old", 50, "2026-06-10", "expense", 4, "c", { cat: "groceries" })]));
  await entryForm({ id: "old", amount: "6" });
  c = await card();
  ok(!!c && c.on === "false" && c.line === "Cash becomes $88.50", "an edit of an unlinked entry: off " + J(c));
  await save();
  ok((await db()).bal.c === 88.5, "saved off: the balance moves by the change only");
  // an edit of its payee once the fix already took in a receipt: still off (catching up starts on for new entries only)
  {
    const st = seed([
      x("rc", 101, "2026-06-12", "expense", 12.4, "c", { cat: "groceries", fromFix: "fx", fixAmt: 12.4 }),
      x("old", 50, "2026-06-10", "expense", 4, "c", { cat: "groceries" }),
    ]);
    st.txns[0] = x("fx", 100, "2026-06-14", "adjust", -7.6, "c", { was: -20 });
    await load(st);
  }
  await entryForm({ id: "old", payee: "Corner shop" });
  c = await card();
  ok(!!c && c.on === "false", "an edit of an unlinked entry, the fix holding a receipt: off " + J(c));
  await save();
  d = await db();
  ok(
    d.bal.c === 90.5 && byId(d, "fx").amount === -7.6 && !("fromFix" in byId(d, "old")),
    "a payee's edit moves no balance and leaves the fix as it was " + J({ bal: d.bal, f: byId(d, "fx") })
  );
  // the switch, flipped, comes back as it was after Add category (closed without saving)
  await load(seed());
  await entryForm({ acc: "c", amount: "5", date: "2026-06-12" });
  await flip();
  await page.evaluate(() => txQuickAdd("cat"));
  await page.evaluate(() => goBack());
  await page.waitForTimeout(100);
  c = await card();
  ok(!!c && c.on === "true", "Add category and back: the switch is still on " + J(c));

  // 5. bigger than the fix: on, the fix goes to 0 and the rest moves the balance
  await load(seed());
  await entryForm({ acc: "c", amount: "30", date: "2026-06-12" });
  await flip();
  c = await card();
  ok(c.line === "Fix covers $20.00 · Cash becomes $84.50", "a 30.00 expense: the fix covers 20.00 " + J(c));
  await save();
  d = await db();
  t = newest(d);
  f = byId(d, "fx");
  ok(
    f.amount === 0 && f.was === -20 && t.fixAmt === 20 && d.bal.c === 84.5,
    "the fix is 0 (was −20), the entry takes 20, Cash moves by −10.00 " + J({ f, t, bal: d.bal })
  );
  // a fully explained fix: dim in History, saying so; no switch for it any more
  await toHistory();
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
        ["top", "Balance fix", "−$20.00"],
        ["sub", "Groceries · Jun 12", "−$20.00"],
        ["rest", "Fully explained", ""],
      ]) && J(rc.boxes) === "[]",
    "a fully explained fix: its receipt ends in Fully explained, with no Before | After (the same balance twice) " +
      J(rc)
  );
  await entryForm({ acc: "c", amount: "1", date: "2026-06-11" });
  ok(!(await card()), "nothing left to find: no switch");
  await page.evaluate(() => closeSheet());

  // 6. no switch when the entry can't explain the fix
  await load(seed());
  await entryForm({ type: "income", acc: "c", amount: "5", date: "2026-06-12" });
  ok(!(await card()), "income before a fix that took money off: no switch");
  await page.evaluate(() => closeSheet());
  // income against a fix that raised the balance
  await load(seed([x("fp", 101, "2026-06-15", "adjust", 30, "e")]));
  await entryForm({ type: "income", acc: "e", amount: "10", date: "2026-06-12" });
  c = await card();
  ok(
    !!c && c.title === "Part of the fix on Jun 15" && c.line === "Everyday becomes $4,160.00",
    "money in: its own fix " + J(c)
  );
  await flip();
  ok((await card()).line === "Everyday stays $4,150.00", "on: Everyday stays " + J(await card()));
  await page.evaluate(() => closeSheet());

  // 7. a transfer: one switch per side, each its own
  const two = () =>
    seed([x("fx2", 101, "2026-06-15", "adjust", 50, "e")]); /* Everyday was fixed by +$50.00 on Mon, Jun 15 */
  await load(two());
  before = await txnsJson();
  const bal0 = (await db()).bal;
  await transferForm({ from: "c", to: "e", amount: "10", date: "2026-06-10" });
  let cs = await cards();
  ok(
    cs.length === 2 &&
      cs[0].title === "Part of the fix on Jun 14" &&
      cs[0].line === "Cash becomes $84.50" &&
      cs[1].title === "Part of the fix on Jun 15" &&
      cs[1].line === "Everyday becomes $4,180.00" &&
      cs.every(c => c.on === "false"),
    "a transfer Cash → Everyday: one switch for each side's fix, both off " + J(cs)
  );
  await flip(1);
  cs = await cards();
  ok(
    cs[0].on === "false" && cs[1].on === "true" && cs[1].line === "Everyday stays $4,170.00",
    "To's switch alone " + J(cs)
  );
  await flip(0);
  await save();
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
    "both on: both fixes give 10, both balances stay " + J({ t, bal: d.bal })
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
  // only To's side on
  await transferForm({ from: "c", to: "e", amount: "10", date: "2026-06-10" });
  await flip(1);
  await save();
  d = await db();
  t = newest(d);
  ok(
    !("fromFix" in t) && t.fromFix2 === "fx2" && byId(d, "fx").amount === -20 && d.bal.c === 84.5 && d.bal.e === bal0.e,
    "To's switch alone: only Everyday's fix gives, Cash moves " + J({ t, bal: d.bal })
  );

  // 8. an add-on's charge was missing too: it comes out of the fix with its entry, so the balance really stays
  await load(seed());
  before = await txnsJson();
  await entryForm({ acc: "c", amount: "12.40", charge: "0.50", date: "2026-06-12" });
  c = await card();
  ok(c.line === "Cash becomes $81.60", "a 12.40 purchase with a 0.50 charge: off, Cash becomes $81.60 " + J(c));
  await flip();
  ok((await card()).line === "Cash stays $94.50", "on: Cash stays $94.50");
  await save();
  d = await db();
  t = d.txns.find(x => x.type === "expense" && !x.feeOf) || {};
  f = byId(d, "fx");
  ok(
    d.bal.c === 94.5 && f.amount === -7.1 && f.was === -20 && t.fixAmt === 12.9 && !!t.feeId,
    "the fix takes 12.90 (purchase and charge), Cash stays exactly " + J({ f, t, bal: d.bal })
  );
  await tap('#snack [data-act="undo"]');
  ok((await txnsJson()) === before, "Undo after a purchase with its charge restores everything exactly");
  await entryForm({ acc: "c", amount: "12.40", charge: "0.50", date: "2026-06-12" });
  await flip();
  await save();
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
  await transferForm({ from: "c", to: "e", amount: "10", charge: "1", date: "2026-06-10" });
  await flip(0);
  await flip(1);
  await save();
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

  // 8b. the overdraw question judges the balance as the switch leaves it
  await load(seed());
  await entryForm({ acc: "c", amount: "100", date: "2026-06-12" });
  await save();
  let q = await dlg();
  ok(
    !!q && q.text === "Cash has $94.50. This would make it −$5.50.",
    "off: 100.00 takes Cash below zero, so Tally asks " + J(q)
  );
  await page.evaluate(() => closePop()); // Go back
  await flip();
  await save();
  d = await db();
  ok(
    !(await dlg()) && d.bal.c === 14.5 && !d.sheet,
    "on: the fix covers 20.00, Cash stays above zero, no question " + J(d.bal)
  );

  // 9. deleting a fix with linked entries warns, and clears their links
  await load(seed());
  await entryForm({ acc: "c", amount: "12.40", date: "2026-06-12" });
  await flip();
  await save();
  await entryForm({ acc: "c", amount: "3", date: "2026-06-13" });
  await save(); // on already: catching up
  await page.evaluate(() => adjSheet("fx"));
  await page.waitForTimeout(200);
  await tap('#sheet [data-act="adj-del"]');
  q = await dlg();
  ok(!!q && q.text.endsWith("2 linked entries stay."), "deleting the fix warns about its linked entries " + J(q));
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
          x("same", 110, "2026-06-14", "expense", 1, "c", { cat: "groceries", fromFix: "fx", fixAmt: 1 }),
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
  ok(mi("same").fromFix === "fx", "migrate() keeps a link to a fix on the entry's own day (the same day counts)");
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
    !mig.txns.some(t => t.id === "fb") &&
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
      mg("fd").amount === 10.25 &&
      !("steps" in mg("fd")) &&
      mg("fe").amount === 0.1 &&
      mg("fe").note === "Coins",
    "another day's fix stays apart; a row with a note Tally never writes on a fix (a version 1 transfer's) stays its own " +
      J([mg("fc"), mg("fd"), mg("fe")])
  );
  ok(!("steps" in mg("st")) && !("steps" in mg("s1")), "steps that don't add up, or only one, are dropped");
  const again = await page.evaluate(o => migrate(JSON.parse(JSON.stringify(o))).txns, { ...many, txns: mig.txns });
  ok(J(again) === J(mig.txns), "read again (a backup of it), it stays as it is");
  // a long balance on the card's line at 320 px and the largest text: set smaller, never cut
  {
    const big = seed();
    big.accounts[0].opening = 123456789012.5;
    await load(big);
    await page.setViewportSize({ width: 320, height: 700 });
    await page.evaluate(() => (document.documentElement.style.fontSize = 16 * TEXT_MAX + "px")); // the largest text
    await entryForm({ acc: "c", amount: "5", date: "2026-06-12" });
    const fit = await page.evaluate(() => {
      const s = $('#fx-opts .fxo[data-side="0"] .s');
      return { w: s.scrollWidth, c: s.clientWidth, f: [...s.querySelectorAll("b")].map(b => b.style.fontSize) };
    });
    ok(fit.w <= fit.c + 1 && fit.f.some(Boolean), "a long figure on the card is set smaller to fit " + J(fit));
    await page.evaluate(() => applyTextScale());
    await page.setViewportSize({ width: 393, height: 852 });
  }
  // a backup's step without a time is kept (its receipt line reads "Balance fix"); version 1's untracked transfers, one
  // fix row each, stay apart
  const t1100 = new Date(2026, 5, 11, 11, 0).getTime();
  const v1 = {
    ...seed(),
    txns: [
      x("u0", t1100, "2026-06-11", "adjust", -5, "c", {
        steps: [
          { ts: 0, amount: -4 },
          { ts: t1100, amount: -1 },
        ],
      }),
      x("tu", t1100 + 1, "2026-06-11", "adjust", 500, "c", { note: "Transfer (not tracked)" }),
      x("tv", t1100 + 2, "2026-06-11", "adjust", -500, "c", { note: "Transfer (not tracked)" }),
    ],
  };
  const om = await page.evaluate(o => migrate(JSON.parse(JSON.stringify(o))).txns, v1);
  const oa = await page.evaluate(o => migrate(JSON.parse(JSON.stringify(o))).txns, { ...v1, txns: om });
  const og = id => om.find(t => t.id === id) || {};
  ok(
    J(og("u0").steps) === J(v1.txns[0].steps) &&
      og("u0").amount === -5 &&
      og("tu").amount === 500 &&
      og("tv").amount === -500 &&
      !("steps" in og("tu")) &&
      J(oa) === J(om) &&
      J(oldBalances(v1)) === J(oldBalances({ ...v1, txns: om })),
    "a step without a time is kept, read again too; untracked transfers stay their own rows " + J(om)
  );
  await load({ ...v1, txns: om });
  await toHistory();
  await tap('.tx.en[data-v="u0"]');
  rc = await opened("u0");
  ok(
    J(rc.lines.slice(0, 2)) ===
      J([
        ["top", "Balance fix", "−$4.00"],
        ["top", "Fixed at 11:00", "−$1.00"],
      ]),
    "its receipt: the step without a time reads Balance fix " + J(rc.lines)
  );

  // pre-release review: migrate() folds only fixes Tally saved, each with others archived alike; a version 1 one-sided
  // transfer with its own note stays its own row
  const mf = await page.evaluate(
    o => migrate(o).txns.map(t => [t.id, t.amount, t.note, !!t.archived, (t.steps || []).length]),
    {
      ...seed([
        x("v1n", 101, "2026-06-14", "expense", 30, "c", { cat: "transfer", note: "To savings" }),
        x("a1", 102, "2026-06-13", "adjust", -20, "e", { archived: true }),
        x("a2", 103, "2026-06-13", "adjust", -5, "e"),
        x("a3", 104, "2026-06-13", "adjust", -1, "e", { archived: true }),
      ]),
    }
  );
  ok(
    J(mf) ===
      J([
        ["fx", -20, "", false, 0],
        ["v1n", -30, "To savings", false, 0],
        ["a1", -21, "", true, 2],
        ["a2", -5, "", false, 0],
      ]),
    "a noted version 1 transfer stays apart; archived fixes fold only with archived ones " + J(mf)
  );
  // a fix its entries fully explained, then set again that day: the receipt leaves out the step at 0
  const now = Date.now();
  await load({
    ...seed(),
    settings: { cur: "USD", lastCheck: "2026-06-17", week: 1, clock: "24" },
    txns: [
      x("fx", now - 3600e3, "2026-06-17", "adjust", 0, "c", { was: -20 }),
      x("r1", 10, "2026-06-12", "expense", 12.4, "c", { cat: "groceries", fromFix: "fx", fixAmt: 12.4 }),
      x("r2", 11, "2026-06-13", "expense", 7.6, "c", { cat: "groceries", fromFix: "fx", fixAmt: 7.6 }),
    ],
  });
  const st = await page.evaluate(() => {
    accOpen("c");
    $("#f-actual").value = String(balances().c + 5);
    saveFix();
    const f = entry("fx");
    return { amount: f.amount, rc: fixReceipt(f), bal: balances().c };
  });
  ok(st.amount === 5 && st.rc === null, "the fully explained step at 0 is left out: one plain fix of +5 " + J(st));
  // deleting an entry its fix fully covers: the balance stays, and the question says so
  await load(seed());
  await entryForm({ acc: "c", amount: "12.40", date: "2026-06-12" });
  await flip();
  await save();
  await entryForm({ acc: "c", amount: "30", date: "2026-06-13" });
  await save(); // on: the fix takes the 7.60 left
  const asks = await page.evaluate(() => {
    const ids = S.txns.filter(t => t.type === "expense").map(t => t.id),
      say = sel => {
        deleteAsk(sel, () => {});
        const x = $("#pop .dlg-x").textContent;
        closePop();
        return x;
      };
    return [say([ids[0]]), say([ids[1]]), say(ids)];
  });
  ok(
    J(asks) ===
      J([
        "The balance stays: the amount goes back into the fix.",
        "Deleting changes the account balance.",
        "Deleting changes the account balances.",
      ]),
    "the delete question: the balance stays for an entry the fix covers, else it changes " + J(asks)
  );
  // a transfer with a fix on each side and no amount yet: each card names its account
  await load(two());
  await transferForm({ from: "c", to: "e", date: "2026-06-10" });
  cs = await cards();
  ok(
    cs.length === 2 && cs[0].line === "Cash" && cs[1].line === "Everyday",
    "no amount yet: each card names its account " + J(cs)
  );
  await page.evaluate(() => closeSheet());

  ok(errors.length === 0, "no page errors " + J(errors));

  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exitCode = fails ? 1 : 0;
})().catch(e => {
  console.error(e);
  process.exit(1);
});
