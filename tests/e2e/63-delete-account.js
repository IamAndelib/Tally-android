// Deleting an account that has entries. Its Delete, on the account's panel, asks: Move its entries to… (another account
// in its currency: no money is lost, the two become one), Delete it and its N entries, Cancel or Archive. A switch in
// the question keeps the other accounts' balances where transfers linked them: the other side of each transfer stays as
// a balance fix, "To Old wallet (deleted)". An account with a loan's entries can only be moved or archived. Undo
// restores everything. And the archive icon on every Archive button.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const J = JSON.stringify;
const x = (id, ts, date, type, amount, account, extra) => ({ id, ts, date, type, amount, account, note: "", ...extra });
/* today is Wed, Jun 17. Bank sent Old wallet $100 on Jun 1 and Old wallet spent $76 of it: Bank $1,658, Cash $120,
   Old wallet $24 */
const T1 = x("t1", 100, "2026-06-01", "transfer", 100, "b", { to: "o" });
const SPENT = [
  x("e1", 200, "2026-06-02", "expense", 18.5, "o", { cat: "groceries" }),
  x("e2", 300, "2026-06-04", "expense", 12, "o", { cat: "transport" }),
  x("e3", 400, "2026-06-09", "expense", 25.5, "o", { cat: "groceries" }),
  x("e4", 500, "2026-06-12", "expense", 20, "o", { cat: "food" }),
];
const E5 = x("e5", 600, "2026-06-14", "expense", 42, "b", { cat: "groceries" });
const wallet = (t1 = T1, more = []) => [t1, ...SPENT, E5, ...more].filter(Boolean);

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
  /* a notebook with Bank, Cash and Old wallet (USD) and Euro (EUR), the entries given; acc: changes to an account by id,
     more: other parts of the state (loans) */
  const load = (txns, acc = {}, more = {}) =>
    page.evaluate(
      ([txns, acc, more]) => {
        closeSheet2();
        closeSheet();
        closePop();
        hideSnack();
        const o = blank();
        S = migrate({
          ...o,
          settings: { ...o.settings, cur: "USD", lastCheck: "2026-06-17", week: 1, clock: "24" },
          accounts: [
            { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 1800, archived: false },
            { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 120, archived: false },
            { id: "o", name: "Old wallet", type: "cash", currency: "USD", opening: 0, archived: false },
            { id: "e", name: "Euro", type: "bank", currency: "EUR", opening: 500, archived: false },
          ].map(a => ({ ...a, ...(acc[a.id] || {}) })),
          txns,
          ...more,
        });
        RBC = LPC = null;
        histClear();
        commit();
        V.screen = "assets";
        V.open = "";
        render();
      },
      [txns, acc, more]
    );
  const bal = () => page.evaluate(() => balances());

  /* Runs one change inside withUndo() and checks what must hold after any of them: no trace of the account, a reload
     (migrate) that gives the same balances and entries, and an Undo that gives back the state exactly. Returns the
     state after the change. */
  const run = async (what, fn, args) => {
    const r = await page.evaluate(
      ([fn, args]) => {
        const all = () => JSON.stringify({ t: S.txns, l: S.loans, a: S.accounts }),
          spent = () => rnd(S.txns.filter(t => t.type === "expense").reduce((s, t) => s + t.amount, 0)),
          was = all(),
          spent0 = spent();
        withUndo("x", () => window.eval(fn)(...args));
        RBC = LPC = null;
        const after = JSON.parse(all()),
          b = balances(),
          sp = spent(),
          keep = S;
        S = migrate(JSON.parse(JSON.stringify(S)));
        const again = { b: balances(), t: JSON.stringify(S.txns), l: JSON.stringify(S.loans) };
        S = keep;
        $('#snack [data-act="undo"]').click();
        return {
          b,
          t: after.t,
          l: after.l,
          a: after.a,
          spent: sp - spent0,
          same: JSON.stringify(again.b) === JSON.stringify(b),
          kept: [again.t === JSON.stringify(after.t), again.l === JSON.stringify(after.l)],
          undone: all() === was,
        };
      },
      [fn, args]
    );
    const gone = args[0];
    ok(!r.a.some(a => a.id === gone), what + ": the account is gone");
    ok(!r.t.some(t => t.account === gone || t.to === gone), what + ": no entry names it any more");
    ok(r.same && r.kept.every(Boolean), what + ": a reload gives the same balances, entries and loans " + J(r.kept));
    ok(r.undone, what + ": Undo gives everything back exactly");
    return r;
  };
  const move = (what, from, to) => run(what, "moveAccount", [from, to]);
  const drop = (what, id, keep) => run(what, "dropAccount", [id, keep]);
  const near = (b, want) => Object.keys(want).every(k => Math.abs(b[k] - want[k]) < 0.0005);
  const by = (r, id) => r.t.find(t => t.id === id);

  // ---- 1. Move: the two accounts become one
  await load(wallet());
  ok(near(await bal(), { b: 1658, c: 120, o: 24 }), "the notebook: " + J(await bal()));
  let r = await move("to Cash", "o", "c");
  ok(near(r.b, { b: 1658, c: 144 }), "Cash takes Old wallet's $24: " + J(r.b));
  ok(r.spent === 0 && by(r, "t1").to === "c" && by(r, "e1").account === "c", "its spending and transfer are Cash's");

  r = await move("to Bank", "o", "b");
  ok(near(r.b, { b: 1682, c: 120 }) && !by(r, "t1"), "to Bank: the transfer between the two goes " + J(r.b));

  const fee = { ...T1, feeId: "f1" },
    charge = x("f1", 101, "2026-06-01", "expense", 2, "b", { cat: "fees", feeOf: "t1" });
  await load(wallet(fee, [charge]));
  r = await move("to Bank, with a charge", "o", "b");
  ok(near(r.b, { b: 1680 }) && r.spent === 0, "the charge is still spent " + J(r.b));
  ok(
    J(by(r, "f1")) === J({ ...by(r, "f1"), note: "Transfer charge" }) && !by(r, "f1").feeOf,
    "on its own: " + J(by(r, "f1"))
  );

  await load(wallet(), { o: { opening: 10 } });
  r = await move("with a starting balance", "o", "c");
  ok(near(r.b, { c: 154 }) && r.a.find(a => a.id === "c").opening === 130, "the starting balances add up " + J(r.b));

  const lend = {
    loans: [
      { id: "L", ts: 700, kind: "lend", person: "Maya", account: "o", date: "2026-06-10", note: "", status: "open" },
    ],
  };
  const lent = [
    x("l1", 700, "2026-06-10", "loan", 15, "o", { loan: "L", dir: "out", principal: true, onTop: 1 }),
    x("l2", 800, "2026-06-13", "loan", 5, "b", { loan: "L", dir: "in" }),
  ];
  await load(wallet(T1, lent), {}, lend);
  const owed = await page.evaluate(() => loanInfo(S.loans[0]).left);
  r = await page.evaluate(() => {
    const l = JSON.stringify(S);
    moveAccount("o", "c");
    RBC = LPC = null;
    const i = { left: loanInfo(S.loans[0]).left, account: S.loans[0].account, b: balances() };
    S = JSON.parse(l);
    RBC = LPC = null;
    return i;
  });
  ok(r.left === owed && r.account === "c" && near(r.b, { c: 129 }), "a lending moves with its draw " + J(r));
  await move("with a lending", "o", "c");

  const fix = (id, ts, amount, account, more) => x(id, ts, "2026-06-15", "adjust", amount, account, more);
  await load(wallet(T1, [fix("x1", 900, -4, "o"), fix("x2", 910, 7, "c")]));
  r = await move("a fix on each, the same day", "o", "c");
  ok(
    near(r.b, { c: 120 + 24 - 4 + 7 }) &&
      r.t.filter(t => t.type === "adjust").length === 1 &&
      by(r, "x1").steps.length === 2,
    "they fold into one fix with both saves " + J(r.t.filter(t => t.type === "adjust"))
  );

  await load(wallet({ ...T1, toAmount: 97 }));
  r = await move("a transfer that lost $3 on the way (a hand-made file)", "o", "b");
  ok(near(r.b, { b: 1658 + 21 }), "the sum of the two holds " + J(r.b));

  // ---- 2. Delete, keeping the other balances: a transfer's other side stays as a balance fix
  await load(wallet());
  r = await drop("kept", "o", true);
  ok(near(r.b, { b: 1658, c: 120 }) && r.t.length === 2, "Bank stays at $1,658 " + J(r.b));
  ok(
    J(by(r, "t1")) === J(x("t1", 100, "2026-06-01", "adjust", -100, "b", { note: "To Old wallet (deleted)" })),
    "the transfer is a balance fix on Bank, the same day: " + J(by(r, "t1"))
  );
  const back = { ...T1, account: "o", to: "b" };
  await load(wallet(back));
  r = await drop("kept, money that came in", "o", true);
  ok(
    by(r, "t1").amount === 100 && by(r, "t1").note === "From Old wallet (deleted)" && near(r.b, { b: 1858 }),
    "adds $100, “From Old wallet (deleted)” " + J(by(r, "t1"))
  );
  await load(wallet({ ...back, note: "Rent", archived: true }));
  r = await drop("kept, with a note, archived", "o", true);
  ok(by(r, "t1").note === "Rent · From Old wallet (deleted)", "the person's note stays first: " + by(r, "t1").note);
  ok(by(r, "t1").archived === true, "an archived transfer stays archived");
  await load(wallet({ ...back, to: "e", toAmount: 90 }));
  r = await drop("kept, between currencies", "o", true);
  ok(near(r.b, { e: 590 }) && by(r, "t1").amount === 90, "Euro keeps the €90 that arrived " + J(r.b));
  await load(wallet(fee, [charge]));
  r = await drop("kept, with a charge Bank paid", "o", true);
  ok(
    near(r.b, { b: 1656 }) && by(r, "f1").note === "Transfer charge" && !by(r, "f1").feeOf,
    "the charge stays as spending " + J(r.b)
  );
  await load(wallet({ ...back, feeId: "f1" }, [{ ...charge, account: "o" }]));
  r = await drop("kept, with a charge it paid itself", "o", true);
  ok(!by(r, "f1") && near(r.b, { b: 1858 }), "its own charge goes with it");
  await load(wallet(T1, [fix("x1", 900, -8, "b")]).map(t => (t.id === "t1" ? { ...t, date: "2026-06-15" } : t)));
  r = await drop("kept, on the day of a real fix", "o", true);
  ok(r.t.filter(t => t.type === "adjust").length === 2, "the two stay apart: one is a transfer's other side");

  // ---- 3. Delete with its transfers: the other accounts as if they had never happened
  await load(wallet());
  r = await drop("not kept", "o", false);
  ok(near(r.b, { b: 1758, c: 120 }) && J(r.t.map(t => t.id)) === J(["e5"]), "Bank goes back to $1,758 " + J(r.b));
  await load(wallet(fee, [charge]));
  r = await drop("not kept, with a charge", "o", false);
  ok(near(r.b, { b: 1758 }) && !by(r, "f1"), "the charge goes too " + J(r.b));

  // ---- 4. A balance fix that took the transfer in: nobody moves by the fix's share
  const took = (amount, was) => wallet({ ...T1, fromFix: "x1", fixAmt: 100 }, [fix("x1", 900, amount, "b", { was })]);
  for (const [amount, was, left] of [
    [-50, -150, true],
    [0, -100, false],
  ]) {
    await load(took(amount, was));
    const b0 = await bal();
    r = await drop("kept, part of a fix of " + was, "o", true);
    ok(near(r.b, { b: b0.b }), "Bank doesn't move " + J([b0.b, r.b.b]));
    ok(left ? by(r, "x1").amount === -50 && !("was" in by(r, "x1")) : !by(r, "x1"), "the fix: " + J(by(r, "x1")));
    r = await move("to Bank, part of a fix of " + was, "o", "b");
    ok(near(r.b, { b: b0.b + b0.o }), "Bank is the two together " + J([b0.b, b0.o, r.b.b]));
    ok(left ? by(r, "x1").amount === -50 && !("was" in by(r, "x1")) : !by(r, "x1"), "the fix: " + J(by(r, "x1")));
  }

  // ---- 5. what is counted as its entries, and the loans that hold it
  await load(wallet({ ...back, feeId: "f1" }, [{ ...charge, account: "o", archived: true }, ...lent]), {}, lend);
  const used = await page.evaluate(() => ({
    o: accUsers("o").map(t => t.id),
    b: accUsers("b").map(t => t.id),
    c: accUsers("c").length,
    lo: accLoans("o").map(l => l.id),
    lb: accLoans("b").map(l => l.id),
    lc: accLoans("c").length,
  }));
  ok(
    J(used.o.sort()) === J(["e1", "e2", "e3", "e4", "l1", "t1"]),
    "its entries, a charge inside its transfer: " + J(used.o)
  );
  ok(used.b.includes("t1") && used.b.includes("l2") && used.c === 0, "both sides of a transfer count it");
  ok(J([used.lo, used.lb, used.lc]) === J([["L"], ["L"], 0]), "the lending holds both accounts it used " + J(used));

  // ---- 6. the dialog: an icon on a button, the last two side by side (stacked when a word doesn't fit), a switch
  const ask = () =>
    page.evaluate(() =>
      choiceDialog(
        "Delete Old wallet?",
        "5 entries use it.",
        [
          { role: "destroy", label: "Delete it and its 5 entries" },
          { role: "out", label: T("common.cancel") },
          { role: "alt", label: T("account.archive"), icon: icArchive() },
        ],
        { pair: true, html: '<button class="fxo cdsw" role="switch" aria-checked="true">x</button>' }
      )
    );
  const pair = async (width, scale, lang) => {
    await page.setViewportSize({ width, height: 780 });
    await page.evaluate(
      ([scale, lang]) => {
        document.documentElement.style.fontSize = 16 * scale + "px";
        LOC.ui = lang;
      },
      [scale, lang || "en"]
    );
    await ask();
    await page.waitForTimeout(300); // it grows as it opens
    return page.evaluate(() => {
      const d = $("#pop .dialog"),
        btns = [...d.querySelectorAll(".cd-btns .btn")],
        at = btns.map(b => b.getBoundingClientRect()),
        inner = at[0];
      return {
        words: btns.map(b => b.textContent),
        icons: btns.map(b => b.querySelectorAll("svg.ic").length),
        top: at.slice(1).map(q => Math.round(q.top)),
        wide: at.slice(1).map(q => Math.round(q.width)),
        low: Math.min(...at.map(q => q.height)),
        out: btns.filter((b, i) => b.scrollWidth > b.clientWidth + 1 || at[i].right > inner.right + 1).length,
        gaps: at[1].top > at[0].bottom,
        sw: !!d.querySelector(".dlg-x ~ .cdsw ~ .cd-btns") && d.querySelector(".cdsw").getBoundingClientRect().height,
        order: !!(btns[1].compareDocumentPosition(btns[2]) & 4),
      };
    });
  };
  let p = await pair(360, 1);
  ok(
    J(p.words) === J(["Delete it and its 5 entries", "Cancel", "Archive"]) && J(p.icons) === J([0, 0, 1]),
    "the icon is Archive's " + J(p)
  );
  ok(
    p.top[0] === p.top[1] && Math.abs(p.wide[0] - p.wide[1]) <= 1 && !p.out,
    "Cancel | Archive, side by side, as wide " + J(p)
  );
  ok(p.low >= 48 && p.sw >= 48 && p.order, "48px to tap, the switch between the text and the buttons " + J(p));
  p = await pair(360, 1, "de");
  ok(p.top[0] === p.top[1] && !p.out, "German: side by side, no word cut " + J(p));
  p = await pair(320, 2, "de");
  ok(p.top[1] < p.top[0] && !p.out && p.gaps, "no room: Archive above Cancel, no word cut " + J(p));
  await page.evaluate(() => {
    LOC.ui = "en";
    document.documentElement.style.fontSize = "";
    closePop();
    askDialog("Archive Cash?", "x", "Archive", () => {}, { icon: icArchive() });
  });
  ok(
    await page.evaluate(() => !!$('#pop [data-act="ask-ok"] svg.ic') && !$('#pop [data-act="pd-close"] svg')),
    "askDialog: the icon on its OK button alone"
  );
  await page.evaluate(() => closePop());
  await page.setViewportSize({ width: 393, height: 852 });

  ok(errors.length === 0, "no page errors " + J(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exitCode = fails ? 1 : 0;
})().catch(e => {
  console.error(e);
  process.exit(1);
});
