// Editing a balance fix. Edit on a fix (History's opened row, search, an account's entries) opens "Edit balance fix":
// its account and day on a line, a two-way switch Adds | Removes set from its sign, the amount field holding the fix's
// own amount (what it was set to, `was`, not what is left once entries were taken out of it), and a live line "● Cash:
// $114.50 → $94.50" (the balance it started from → what it sets). Save rewrites the fix (its amount, `was`, its steps)
// with "Saved · Undo", and the balance follows; Undo restores it exactly. An amount below what entries already took out
// of it, or the other way while they hold, is refused with a line under the field, and 0 points to Delete. "+ Add what
// it was" opens the Spending form (Received for a fix that added money) on the fix's account and day with "Part of the
// fix" on; once saved, the fix sheet is back with the entry under "Balance fix". Search finds a fix by its figure without
// its sign.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const J = JSON.stringify;
const x = (id, ts, date, type, amount, account, extra) => ({ id, ts, date, type, amount, account, note: "", ...extra });
/* today is Wed, Jun 17: Cash was fixed by −$20.00 on Sun, Jun 14 and holds $94.50; Everyday was fixed by +$30.00 on
   Tue, Jun 16 and holds $4,150.00 */
const seed = more => ({
  v: 8,
  settings: { cur: "USD", lastCheck: "2026-06-17", week: 1, clock: "24" },
  accounts: [
    { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 114.5, archived: false },
    { id: "e", name: "Everyday", type: "bank", currency: "USD", opening: 4120, archived: false },
  ],
  loans: [],
  txns: [
    x("fx", 100, "2026-06-14", "adjust", -20, "c"),
    x("fa", 200, "2026-06-16", "adjust", 30, "e"),
    ...(more || []),
  ],
  assets: [],
});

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
      hideSnack();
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
  const snackText = () => page.evaluate(() => $("#snack").textContent).then(cl);
  const open = async id => {
    await page.evaluate(id => adjSheet(id), id);
    await page.waitForTimeout(200);
  };
  /* what the fix sheet shows */
  const sheet = () =>
    page
      .evaluate(() => {
        const sc = $("#sheet .p"),
          q = s => sc && sc.querySelector(s),
          c = s => (q(s) ? q(s).textContent : null);
        if (!sc) return null;
        return {
          title: c(".h h2"),
          line: c(".hero .t"),
          seg: [...sc.querySelectorAll('[data-act="adj-way"]')].map(b => [
            b.textContent,
            b.getAttribute("aria-pressed"),
          ]),
          group: (q(".seg") || { getAttribute: () => null }).getAttribute("aria-label"),
          amt: ($("#f-amt") || {}).value,
          cur: c(".amtwrap .cur"),
          prev: c("#adj-prev"),
          hint: q("#adj-hint") && !q("#adj-hint").hidden ? c("#adj-hint") : "",
          rcpt: q(".rcpt") ? [...sc.querySelectorAll(".rcpt li")].map(l => l.textContent) : null,
          add: q('[data-act="adj-add"]') ? c('[data-act="adj-add"]') : null,
          save: c('[data-act="adj-save"]'),
          del: c('[data-act="adj-del"]'),
          delCls: (q('[data-act="adj-del"]') || {}).className,
          order: [...sc.querySelectorAll("[data-act]")].map(b => b.dataset.act).filter(a => /^adj-(save|del)$/.test(a)),
        };
      })
      .then(
        s =>
          s && {
            ...s,
            title: cl(s.title),
            line: cl(s.line),
            seg: s.seg.map(([t, p]) => [cl(t), p]),
            prev: cl(s.prev || ""),
            hint: cl(s.hint),
            rcpt: s.rcpt && s.rcpt.map(cl),
            add: s.add && cl(s.add),
            save: cl(s.save),
            del: cl(s.del),
          }
      );
  const type = async v => {
    await page.fill("#sheet #f-amt", v);
    await page.waitForTimeout(80);
  };

  // 1. the sheet: its line, the switch, the fix's own amount, the live line, Save changes then Delete
  await load(seed());
  await open("fx");
  let s = await sheet();
  ok(s.title === "Edit balance fix", "the sheet is “Edit balance fix” " + J(s.title));
  ok(s.line === "Cash · Sun, Jun 14", "its account and day on a line " + J(s.line));
  ok(
    J(s.seg) ===
      J([
        ["Adds", "false"],
        ["Removes", "true"],
      ]) && !!s.group,
    "a two-way switch, set to Removes for a fix below 0, named for TalkBack " + J(s.seg) + " " + s.group
  );
  ok(
    s.amt === "20.00" && s.cur === "USD",
    "the amount field holds the fix's amount, in the account's currency " + J(s)
  );
  ok(s.prev === "Cash: $114.50 → $94.50", "the live line: the balance it started from → what it sets " + J(s.prev));
  ok(s.hint === "", "no line under the field");
  ok(
    s.save === "Save changes" &&
      s.del === "Delete" &&
      /danger/.test(s.delCls) &&
      J(s.order) === J(["adj-save", "adj-del"]),
    "✓ Save changes, then Delete (red) " + J(s)
  );
  ok(s.add === "Add what it was" && s.rcpt === null, "“Add what it was”, and no receipt yet " + J(s));
  await type("15");
  s = await sheet();
  ok(s.prev === "Cash: $114.50 → $99.50", "typing: the line follows " + J(s.prev));
  await tap('#sheet [data-act="adj-way"][data-v="1"]');
  s = await sheet();
  ok(
    s.prev === "Cash: $114.50 → $129.50" && s.seg[0][1] === "true" && s.seg[1][1] === "false",
    "Adds: the line follows " + J(s)
  );
  await tap('#sheet [data-act="adj-way"][data-v="-1"]');

  // 2. Save: the fix's amount, the balance, "Saved · Undo"; Undo restores it exactly
  let before = await txnsJson();
  await tap('#sheet [data-act="adj-save"]');
  let d = await db();
  ok(!d.sheet && byId(d, "fx").amount === -15 && d.bal.c === 99.5, "Save: the fix is −15.00, Cash $99.50 " + J(d.bal));
  ok(!("was" in byId(d, "fx")) && !("steps" in byId(d, "fx")), "no `was` nor steps on a fix nothing took from");
  ok(
    byId(d, "fx").ts === 100 && byId(d, "fx").date === "2026-06-14" && byId(d, "fx").account === "c",
    "its time, day and account stay"
  );
  ok(/^Saved/.test(await snackText()) && !!(await page.$('#snack [data-act="undo"]')), "“Saved” with Undo");
  await tap('#snack [data-act="undo"]');
  ok((await txnsJson()) === before, "Undo restores the fix exactly");

  // 3. the other way: a fix that removed now adds, and one that added now removes
  await open("fx");
  await tap('#sheet [data-act="adj-way"][data-v="1"]');
  await tap('#sheet [data-act="adj-save"]');
  d = await db();
  ok(byId(d, "fx").amount === 20 && d.bal.c === 134.5, "Removes → Adds: +20.00, Cash $134.50 " + J(d.bal));
  await open("fa");
  s = await sheet();
  ok(
    s.seg[0][1] === "true" && s.amt === "30.00" && s.prev === "Everyday: $4,120.00 → $4,150.00",
    "a fix that added: Adds, 30.00 " + J(s)
  );
  await tap('#sheet [data-act="adj-way"][data-v="-1"]');
  await type("5");
  await tap('#sheet [data-act="adj-save"]');
  d = await db();
  ok(byId(d, "fa").amount === -5 && d.bal.e === 4115, "Adds → Removes 5: −5.00, Everyday $4,115.00 " + J(d.bal));

  // 4. 0 or nothing is refused, pointing to Delete
  await load(seed());
  before = await txnsJson();
  await open("fx");
  await type("0");
  s = await sheet();
  ok(s.hint === "Use Delete to remove the fix", "0: the line under the field points to Delete " + J(s.hint));
  await tap('#sheet [data-act="adj-save"]');
  ok((await txnsJson()) === before && (await db()).sheet, "0: Save changes nothing, the sheet stays");
  await type("");
  await tap('#sheet [data-act="adj-save"]');
  ok((await txnsJson()) === before && (await db()).sheet, "nothing typed: Save changes nothing");
  await type("20");
  s = await sheet();
  ok(s.hint === "", "an amount again: the line goes");
  // the calculator's sum counts
  await type("10+5");
  s = await sheet();
  ok(s.prev === "Cash: $114.50 → $99.50", "a sum: the line follows " + J(s.prev));

  // 5. a fix entries were taken out of: its whole amount, the receipt, nothing below what they took
  const linked = seed([
    x("m", 300, "2026-06-12", "expense", 12.4, "c", { cat: "groceries", payee: "Market", fromFix: "fx", fixAmt: 12.4 }),
  ]);
  linked.txns[0] = x("fx", 100, "2026-06-14", "adjust", -7.6, "c", { was: -20 });
  await load(linked);
  d = await db();
  ok(d.bal.c === 94.5, "seed: Cash $94.50 with the market's 12.40 taken out of the fix " + J(d.bal));
  await open("fx");
  s = await sheet();
  ok(s.amt === "20.00", "the field holds what the fix was set to, not what is left " + J(s.amt));
  ok(s.prev === "Cash: $114.50 → $94.50", "the line: what it started from → what it sets " + J(s.prev));
  ok(
    !!s.rcpt &&
      s.rcpt.length === 3 &&
      /Balance fix/.test(s.rcpt[0]) &&
      /Market/.test(s.rcpt[1]) &&
      /Not found yet/.test(s.rcpt[2]),
    "the receipt shows under the field " + J(s.rcpt)
  );
  before = await txnsJson();
  await type("10");
  s = await sheet();
  ok(
    s.hint === "Removes at least $12.40: entries already took that from it",
    "below what the entries took: refused, said under the field " + J(s.hint)
  );
  await tap('#sheet [data-act="adj-save"]');
  ok((await txnsJson()) === before && (await db()).sheet, "Save refuses it");
  await type("30");
  await tap('#sheet [data-act="adj-way"][data-v="1"]');
  s = await sheet();
  ok(
    s.hint === "Removes at least $12.40: entries already took that from it",
    "the other way while entries hold: refused " + J(s.hint)
  );
  await tap('#sheet [data-act="adj-save"]');
  ok((await txnsJson()) === before, "Save refuses it");
  await tap('#sheet [data-act="adj-way"][data-v="-1"]');
  s = await sheet();
  ok(s.hint === "" && s.prev === "Cash: $114.50 → $84.50", "30 removed: fine " + J(s));
  await tap('#sheet [data-act="adj-save"]');
  d = await db();
  ok(
    byId(d, "fx").amount === -17.6 &&
      byId(d, "fx").was === -30 &&
      byId(d, "m").fromFix === "fx" &&
      byId(d, "m").fixAmt === 12.4 &&
      d.bal.c === 84.5,
    "above what they took: the fix's first amount is 30, the market stays linked, Cash $84.50 " + J(d)
  );
  await tap('#snack [data-act="undo"]');
  ok((await txnsJson()) === before, "Undo restores the fix and its links exactly");
  // exactly what they took: fully explained, nothing left to find
  await open("fx");
  await type("12.40");
  await tap('#sheet [data-act="adj-save"]');
  d = await db();
  ok(
    byId(d, "fx").amount === 0 && byId(d, "fx").was === -12.4 && d.bal.c === 102.1,
    "exactly what they took: the fix is fully explained " + J(byId(d, "fx"))
  );
  await open("fx");
  s = await sheet();
  ok(
    s.add === null && !!s.rcpt && /Fully explained/.test(s.rcpt[s.rcpt.length - 1]),
    "nothing left to find: no Add what it was"
  );
  // what migrate() makes of it: the same
  const m = await page.evaluate(() => JSON.stringify(migrate(JSON.parse(JSON.stringify(S))).txns));
  ok(m === (await txnsJson()), "migrate() keeps the edited fix and its links as they are");

  // 6. a fix of several saves: its steps go, the whole amount set once
  await load(seed());
  await page.evaluate(() => {
    entry("fx").steps = [
      { ts: 100, amount: -15 },
      { ts: 150, amount: -5 },
    ];
    commit();
  });
  await open("fx");
  s = await sheet();
  ok(s.amt === "20.00", "steps: the field holds their sum");
  await type("18");
  await tap('#sheet [data-act="adj-save"]');
  d = await db();
  ok(
    byId(d, "fx").amount === -18 && !("steps" in byId(d, "fx")) && d.bal.c === 96.5,
    "set once: −18.00 " + J(byId(d, "fx"))
  );
  const m2 = await page.evaluate(() => JSON.stringify(migrate(JSON.parse(JSON.stringify(S))).txns));
  ok(m2 === (await txnsJson()), "migrate() keeps it as it is");

  // 7. + Add what it was: the Spending form on the fix's account and day, Part of the fix on; back to the fix sheet
  await load(seed());
  await open("fx");
  await tap('#sheet [data-act="adj-add"]');
  let f = await page.evaluate(() => ({
    title: $("#sheet .h h2").textContent,
    acc: ($('#sheet [data-act="f-acc"][aria-pressed="true"]') || { dataset: {} }).dataset.v,
    date: $("#f-date").dataset.v,
    kind: F.kind,
    type: F.type,
  }));
  ok(
    f.kind === "tx" && f.type === "expense" && f.title === "Spending" && f.acc === "c" && f.date === "2026-06-14",
    "the Spending form, on Cash and the fix's day " + J(f)
  );
  await tap('#sheet [data-act="f-cat"][data-v="groceries"]');
  await page.fill("#sheet #f-amt", "4.50");
  await page.fill("#sheet #f-payee", "Corner Café");
  await page.waitForTimeout(150);
  const card = await page.evaluate(() => {
    const b = $("#fx-opts .fxo");
    return b && { on: b.getAttribute("aria-checked"), line: b.querySelector(".s").textContent };
  });
  ok(!!card && card.on === "true" && /stays \$94\.50/.test(card.line), "“Part of the fix” is on " + J(card));
  await tap('#sheet [data-act="tx-save"]');
  await page.waitForTimeout(200);
  s = await sheet();
  d = await db();
  const t = d.txns.find(t => t.type === "expense");
  ok(
    !!t && t.fromFix === "fx" && t.fixAmt === 4.5 && byId(d, "fx").amount === -15.5 && byId(d, "fx").was === -20,
    "saved: the entry is taken out of the fix " + J(d.txns)
  );
  ok(d.bal.c === 94.5, "Cash stays $94.50 " + J(d.bal));
  ok(
    !!s && s.title === "Edit balance fix" && !!s.rcpt && s.rcpt.some(l => /Corner Café/.test(l)) && s.amt === "20.00",
    "back on the fix sheet, the entry under Balance fix " + J(s)
  );
  ok(s.add === "Add what it was", "something still to find: the button stays");
  // closed without saving: back to the fix sheet too
  await tap('#sheet [data-act="adj-add"]');
  await tap('#sheet [data-act="close"]');
  await page.waitForTimeout(200);
  s = await sheet();
  ok(!!s && s.title === "Edit balance fix", "the form closed without saving: back on the fix sheet");
  await page.evaluate(() => closeSheet());
  await page.waitForTimeout(100);
  ok(!(await db()).sheet, "and closing that closes it");
  // a fix that added: Received
  await open("fa");
  await tap('#sheet [data-act="adj-add"]');
  f = await page.evaluate(() => ({ title: $("#sheet .h h2").textContent, type: F.type, acc: F.account }));
  ok(f.type === "income" && f.title === "Received" && f.acc === "e", "a fix that added: the Received form " + J(f));
  await page.evaluate(() => closeSheet());
  await page.waitForTimeout(100);
  await page.evaluate(() => closeSheet());

  // 8. History's opened row: Edit opens the sheet
  await load(seed());
  await page.evaluate(() => openHistory());
  await page.waitForTimeout(250);
  await tap('.tx.en[data-v="fx"]');
  await tap('.txo [data-act="tx-open"][data-v="fx"]');
  s = await sheet();
  ok(!!s && s.title === "Edit balance fix", "History's Edit on a fix opens Edit balance fix");
  await type("25");
  await tap('#sheet [data-act="adj-save"]');
  const row = await page.evaluate(() => $('.tx.en[data-v="fx"]').textContent);
  ok(/25\.00/.test(row), "History's row shows the new amount " + cl(row));
  await page.evaluate(() => {
    V.screen = "home";
    render();
  });

  // 9. balances hidden: the fix's own figure shows, the balances don't
  await load(seed());
  await page.evaluate(() => {
    S.settings.hide = true;
    commit();
  });
  await open("fx");
  s = await sheet();
  ok(
    s.amt === "20.00" && !/\$/.test(s.prev) && s.prev === "Cash stays as it is",
    "hidden: its amount, no balance " + J(s)
  );
  await type("25");
  s = await sheet();
  ok(s.prev === "Cash goes down", "hidden: only which way it goes " + J(s.prev));
  await page.evaluate(() => closeSheet());

  // 10. on an archived account: editable, nothing new added to it
  await load(seed());
  await page.evaluate(() => {
    acc("c").archived = true;
    commit();
  });
  await open("fx");
  s = await sheet();
  ok(s.add === null && s.save === "Save changes", "an archived account: no Add what it was, Save stays " + J(s));
  await type("10");
  await tap('#sheet [data-act="adj-save"]');
  d = await db();
  ok(byId(d, "fx").amount === -10, "and it saves");

  // 11. Delete: as before, the button says Delete
  await load(seed());
  await open("fx");
  await tap('#sheet [data-act="adj-del"]');
  const q = await page.evaluate(() => !!$("#pop .dialog"));
  ok(q, "Delete asks first, as before");
  await page.evaluate(() => closePop());

  // 12. b9: search finds a −12.50 fix by "12.50"
  await load(seed([x("fs", 400, "2026-06-15", "adjust", -12.5, "c")]));
  await tap('#app [data-act="search-open"]');
  await page.keyboard.type("12.50");
  await page.waitForTimeout(350);
  const hits = await page.evaluate(() => [...document.querySelectorAll("#hbody .tx.en")].map(r => r.dataset.v));
  ok(hits.includes("fs"), "search “12.50” finds the −$12.50 fix " + J(hits));
  const gt = await page.evaluate(() => S.txns.filter(t => srAmtHit(t, "gt:12")).map(t => t.id));
  ok(gt.includes("fx") && gt.includes("fs"), "more than 12: the fixes of −20.00 and −12.50 " + J(gt));

  // 13. An entry bigger than what its fix had left took a part of it, and the fix has grown since: saved with nothing but
  //     a note typed, it takes what it took, and no balance moves. Another amount is a new sum: as much as fits
  const grown = x("k", 50, "2026-06-10", "expense", 100, "c", { cat: "food", fromFix: "fx", fixAmt: 50 });
  for (const [what, field, text, took] of [
    ["a note", "#f-note", "milk", 50],
    ["another amount", "#f-amt", "70", 70],
  ]) {
    const st = seed([grown]);
    Object.assign(st.txns[0], { amount: -30, was: -80 });
    await load(st);
    const b0 = (await db()).bal.c;
    await page.evaluate(() => txSheet("k"));
    await page.fill(field, text);
    await tap("#sheet .efoot .btn:not(.danger)");
    const d = await db(),
      got = [d.sheet, d.bal.c, byId(d, "k").fixAmt, byId(d, "fx").amount];
    ok(
      J(got) === J([false, took === 50 ? b0 : 114.5 - 80, took, took - 80]),
      "an entry with a part of a fix that grew, " + what + ": " + J([b0, ...got])
    );
  }

  ok(errors.length === 0, "no page errors " + J(errors));

  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exitCode = fails ? 1 : 0;
})().catch(e => {
  console.error(e);
  process.exit(1);
});
