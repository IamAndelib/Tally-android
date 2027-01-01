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
      r.t.filter(t => t.type === "adjust" && !t.movedFrom).length === 1 &&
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
    J(by(r, "t1")) ===
      J(x("t1", 100, "2026-06-01", "adjust", -100, "b", { note: "To Old wallet (deleted)", side: true })),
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

  // ---- 7. Delete on the account's panel: the questions, word for word, by taps
  const tap = async sel => {
    await page.click(sel);
    await page.waitForTimeout(260);
  };
  const cd = label => page.locator("#pop .cd-btns .btn", { hasText: label }).first();
  const panel = async id => {
    await page.evaluate(id => accOpen(id), id);
    await page.waitForTimeout(260);
  };
  const del = async id => {
    await panel(id);
    await tap('#sheet [data-act="acc-del"]');
  };
  const pop = () =>
    page.evaluate(() => {
      const d = $("#pop .dialog"),
        sw = d && d.querySelector(".cdsw");
      return (
        d && {
          t: d.querySelector(".dlg-t").textContent,
          x: (d.querySelector(".dlg-x") || {}).textContent || "",
          sw: sw && [
            sw.querySelector(".t").textContent,
            sw.querySelector(".s").textContent,
            sw.getAttribute("aria-checked"),
          ],
          b: [...d.querySelectorAll(".cd-btns .btn")].map(b => b.textContent),
        }
      );
    });
  const same = async (want, what) => {
    const got = await pop();
    ok(J(got) === J(want), what + " " + J(got));
  };
  const snackText = () => page.evaluate(() => ($("#snack .snack span") || $("#snack")).textContent);
  const all = () =>
    page.evaluate(() => JSON.stringify({ t: S.txns, l: S.loans, a: S.accounts, c: S.cats, s: S.settings }));
  const focused = () =>
    page.evaluate(() => (document.activeElement.dataset.act || "") + ":" + (document.activeElement.dataset.v || ""));
  /* Undo gives everything back and the focus returns to the account */
  const undo = async (was, what, id = "o") => {
    await tap('#snack [data-act="undo"]');
    ok((await all()) === was, what + ": Undo restores everything");
    ok((await focused()) === "acc-open:" + id, what + ": the focus is on the account again " + (await focused()));
  };
  const B5 = ["Move its entries to…", "Delete it and its 5 entries", "Cancel", "Archive"];
  const USES5 = "5 entries use it. Deleting them changes past spending.";

  await load(wallet());
  let was = await all();
  await panel("o");
  let foot = await page.evaluate(() => {
    const [a, b] = ["acc-form", "acc-del"].map(x => $('#sheet [data-act="' + x + '"]')),
      [p, q] = [a, b].map(n => n.getBoundingClientRect());
    return {
      t: [a.textContent, b.textContent],
      row: p.top === q.top && p.right <= q.left + 1,
      tall: Math.min(p.height, q.height) >= 40,
      icons: [a, b].every(n => n.querySelector("svg.ic")),
      red: getComputedStyle(b).color !== getComputedStyle(a).color,
    };
  });
  ok(
    J(foot) === J({ t: ["Edit account", "Delete"], row: true, tall: true, icons: true, red: true }),
    "Edit account | Delete " + J(foot)
  );
  await tap('#sheet [data-act="acc-del"]');
  const ON = {
    t: "Delete Old wallet?",
    x: USES5,
    sw: ["Keep Bank’s balance", "Bank stays at $1,658.00", "true"],
    b: B5,
  };
  await same(ON, "the question, the switch on");
  const line = await page.evaluate(() =>
    ["#pop .dlg-x", "#pop .cdsw .t"].map(q => {
      const r = document.createRange();
      r.selectNodeContents($(q));
      return Math.round(r.getBoundingClientRect().left);
    })
  );
  ok(Math.abs(line[0] - line[1]) <= 1, "the switch's words start where the question's do " + J(line));
  await tap("#pop .cdsw");
  const OFF = { ...ON, sw: [ON.sw[0], "Bank goes back to $1,758.00", "false"] };
  await same(OFF, "the switch off");
  await page.focus("#pop .cdsw");
  await page.keyboard.press("Space");
  await same(ON, "Space turns it on again");
  ok(await page.evaluate(() => document.activeElement.matches("#pop .cdsw")), "the focus stays on the switch");
  await cd("Cancel").click();
  await page.waitForTimeout(260);
  ok(
    !(await pop()) && (await all()) === was && !!(await page.$("#sheet .p")),
    "Cancel changes nothing, the panel is still there"
  );
  await tap('#sheet [data-act="acc-del"]');
  await page.evaluate(() => goBack());
  ok(!(await pop()) && (await all()) === was, "Back changes nothing");

  for (const [on, want] of [
    [true, 1658],
    [false, 1758],
  ]) {
    await del("o");
    if (!on) await tap("#pop .cdsw");
    await cd("Delete it").click();
    await page.waitForTimeout(260);
    const b = await bal();
    ok(
      near(b, { b: want, c: 120 }) && !("o" in b) && !(await page.$("#sheet .p")),
      "deleted, the switch " + on + ": " + J(b)
    );
    ok((await snackText()).includes("Old wallet and 5 entries deleted"), "it says so: " + (await snackText()));
    await undo(was, "deleted, the switch " + on);
  }

  // moving
  await del("o");
  await cd("Move its").click();
  await page.waitForTimeout(260);
  const picker = () =>
    page.evaluate(() => ({
      t: $("#pop .dlg-t").textContent,
      x: $("#pop .dlg-x").textContent,
      chips: [...document.querySelectorAll('#pop [data-act="acc-mv"]')].map(
        b => b.textContent + ":" + b.getAttribute("aria-pressed")
      ),
      ok: $('#pop [data-act="ask-ok"]').textContent + ":" + !$('#pop [data-act="ask-ok"]').disabled,
    }));
  let pk = await picker();
  const PICK = {
    t: "Move 5 entries to",
    x: "The $24.00 in Old wallet moves too, then Old wallet is deleted",
    chips: ["Bank:false", "Cash:false"],
    ok: "Move:false",
  };
  ok(J(pk) === J(PICK), "Move: the accounts in its currency, none picked " + J(pk));
  await tap('#pop [data-act="acc-mv"][data-v="c"]');
  pk = await picker();
  ok(J(pk.chips) === J(["Bank:false", "Cash:true"]) && pk.ok === "Move:true", "Cash picked: Move is on " + J(pk));
  await tap('#pop [data-act="ask-ok"]');
  ok(near(await bal(), { b: 1658, c: 144 }), "Cash is $144 " + J(await bal()));
  ok((await page.textContent("#app")).includes("$1,802.00"), "net worth stays $1,802.00");
  ok((await snackText()).includes("Old wallet deleted · 5 entries moved"), "it says so: " + (await snackText()));
  await undo(was, "moved");

  // Archive in the question: asks, as it holds money
  await del("o");
  await cd("Archive").click();
  await page.waitForTimeout(260);
  ok(/Archive Old wallet\?/.test((await pop()).t), "Archive asks as before: " + (await pop()).t);
  await page.waitForTimeout(700);
  await tap('#pop [data-act="ask-ok"]');
  ok(await page.evaluate(() => acc("o").archived), "archived");
  await del("o");
  ok(J((await pop()).b) === J(B5.slice(0, 3)), "an archived account: no Archive button " + J(await pop()));
  await page.evaluate(() => closePop());

  // no transfers, one entry, only received or neither
  await load(wallet(null));
  await del("o");
  await same(
    {
      t: "Delete Old wallet?",
      x: "4 entries use it. Deleting them changes past spending.",
      sw: null,
      b: ["Move its entries to…", "Delete it and its 4 entries", "Cancel", "Archive"],
    },
    "no transfers: no switch"
  );
  await load([SPENT[0]]);
  await del("o");
  ok(
    J([(await pop()).x, (await pop()).b.slice(0, 2)]) ===
      J(["1 entry uses it. Deleting it changes past spending.", ["Move its entry to…", "Delete it and its 1 entry"]]),
    "one entry " + J(await pop())
  );
  await load([x("i1", 1, "2026-06-02", "income", 9, "o", { cat: "salary" }), T1]);
  await del("o");
  ok(
    (await pop()).x === "2 entries use it. Deleting them changes what you received.",
    "received only: " + (await pop()).x
  );
  await load([SPENT[0], x("i1", 1, "2026-06-02", "income", 9, "o", { cat: "salary" })]);
  await del("o");
  ok(
    (await pop()).x === "2 entries use it. Deleting them changes past spending and what you received.",
    "spent and received: both are named: " + (await pop()).x
  );
  await load([T1]);
  await del("o");
  ok(
    (await pop()).x === "1 entry uses it." && (await pop()).sw[0] === "Keep Bank’s balance",
    "a transfer alone " + J(await pop())
  );

  // several accounts
  const C1 = x("t2", 110, "2026-06-03", "transfer", 10, "c", { to: "o" }),
    C2 = x("t3", 120, "2026-06-03", "transfer", 5, "o", { to: "c" }),
    E1 = x("t4", 130, "2026-06-03", "transfer", 5, "o", { to: "e", toAmount: 4 });
  await load(wallet(T1, [C1, C2]));
  await del("o");
  await same(
    {
      t: "Delete Old wallet?",
      x: USES5.replace("5", "7"),
      sw: ["Keep other balances", "Bank and Cash stay as they are", "true"],
      b: B5.map(b => b.replace("5", "7")),
    },
    "two other accounts"
  );
  await tap("#pop .cdsw");
  ok((await pop()).sw[1] === "Bank and Cash change", "off: " + (await pop()).sw[1]);
  await load(wallet(T1, [C1, E1]));
  await del("o");
  const on3 = (await pop()).sw[1];
  await tap("#pop .cdsw");
  ok(
    J([on3, (await pop()).sw[1]]) === J(["3 accounts stay as they are", "3 accounts change"]),
    "three: " + J([on3, (await pop()).sw])
  );

  // Review: transfers that cancel out leave nothing to choose
  await load(wallet(T1, [x("t9", 150, "2026-06-03", "transfer", 100, "o", { to: "b" })]));
  await del("o");
  ok((await pop()).sw === null, "$100 in and $100 out: no switch " + J(await pop()));
  await cd("Delete it").click();
  await page.waitForTimeout(260);
  ok(near(await bal(), { b: 1758 }) && (await page.evaluate(() => S.txns.length)) === 1, "and both transfers go");

  // a card on the other side speaks in what it owes
  await load(wallet({ ...T1, account: "c" }), { c: { type: "card", opening: -20 } });
  await del("o");
  const c1 = (await pop()).sw[1];
  await tap("#pop .cdsw");
  ok(
    J([c1, (await pop()).sw[1]]) === J(["Cash stays at $120.00", "Cash goes back to $20.00"]),
    "a card: " + J([c1, (await pop()).sw])
  );

  // a loan or a lending: move or archive only
  await load(wallet(T1, lent), {}, lend);
  await del("o");
  await same(
    {
      t: "Delete Old wallet?",
      x: "Maya’s lending uses it, so its entries can’t be deleted",
      sw: null,
      b: ["Move its entries to…", "Cancel", "Archive"],
    },
    "a lending"
  );
  await page.evaluate(() => {
    S.loans[0].kind = "borrow";
    closePop();
    deleteAccount("o");
  });
  ok((await pop()).x === "Maya’s loan uses it, so its entries can’t be deleted", "a loan: " + (await pop()).x);
  await page.evaluate(() => {
    S.loans.push({ ...S.loans[0], id: "M" });
    S.txns.push({ ...S.txns.find(t => t.id === "l1"), id: "l9", loan: "M" });
    S.txns = S.txns.slice();
    closePop();
    deleteAccount("o");
  });
  ok((await pop()).x === "2 loans use it, so its entries can’t be deleted", "two: " + (await pop()).x);

  // a hand-made file: a loan filed under an account none of its entries use: the loan follows its entries
  await load(
    wallet(null, [{ ...lent[0], account: "b" }]).filter(t => t.account === "b"),
    {},
    lend
  );
  await page.evaluate(() => deleteAccount("o"));
  ok(
    J(await page.evaluate(() => [S.accounts.some(a => a.id === "o"), S.loans[0].account])) === J([false, "b"]),
    "a loan without entries on it goes back to its entries' account"
  );

  // unused: at once; the only one in its currency: no Move; one to move to: picked already
  await load(wallet());
  was = await all();
  await del("e");
  ok(!(await pop()) && !("e" in (await bal())), "an unused account goes at once");
  await undo(was, "unused", "e");
  await load(wallet(T1, [E1]));
  await del("e");
  ok(
    J((await pop()).b) === J(["Delete it and its 1 entry", "Cancel", "Archive"]),
    "nowhere to move: no Move " + J(await pop())
  );
  await load(wallet(), { c: { archived: true } });
  await del("o");
  await cd("Move its").click();
  await page.waitForTimeout(260);
  pk = await picker();
  ok(J([pk.chips, pk.ok]) === J([["Bank:true"], "Move:true"]), "one account to move to: picked already " + J(pk));

  // Review: a card that owes, moved into Cash: below zero, so it asks; a card takes it without asking
  await load([x("e1", 200, "2026-06-02", "expense", 200, "o", { cat: "food" })], {
    o: { type: "card" },
    b: { type: "card" },
  });
  was = await all();
  const toIt = async v => {
    await page.evaluate(() => {
      closePop();
      closeSheet();
      V.screen = "liabs";
      render();
      accOpen("o");
      deleteAccount("o");
    });
    await page.waitForTimeout(260);
    await cd("Move its").click();
    await page.waitForTimeout(260);
    const t = await picker();
    await tap('#pop [data-act="acc-mv"][data-v="' + v + '"]');
    await tap('#pop [data-act="ask-ok"]');
    return t;
  };
  pk = await toIt("c");
  ok(pk.x === "The $200.00 Old wallet owes moves too, then Old wallet is deleted", "what it owes moves: " + pk.x);
  ok(
    (await pop()).t === "Not enough in Cash" &&
      (await pop()).x === "Cash has $120.00. This would make it −\u2060$80.00." &&
      (await all()) === was,
    "below zero asks first " + J(await pop())
  );
  await page.waitForTimeout(700);
  await tap('#pop [data-act="pd-close"]');
  ok(!(await pop()) && (await all()) === was, "Go back: nothing moved");
  await toIt("c");
  await page.waitForTimeout(700);
  await tap('#pop [data-act="ask-ok"]');
  ok(near(await bal(), { c: -80 }), "Save anyway: moved " + J(await bal()));
  await undo(was, "moved below zero");
  await toIt("b");
  ok(!(await pop()) && near(await bal(), { b: 1600 }), "into a card: no question " + J(await bal()));

  // Review: balances hidden: no figure, no hint of one
  await load(wallet());
  await page.evaluate(() => {
    S.settings.hide = true;
    commit();
  });
  await del("o");
  const h1 = await pop();
  await tap("#pop .cdsw");
  const h2 = await pop();
  ok(J([h1.sw[1], h2.sw[1]]) === J(["Bank stays as it is", "Bank goes up"]), "hidden: the switch " + J([h1.sw, h2.sw]));
  ok(!/[$\d]/.test([h1.x, h1.sw, h2.sw].join(" ").replace("5 entries", "")), "hidden: no figure in the question");
  await cd("Move its").click();
  await page.waitForTimeout(260);
  ok((await picker()).x === "Then Old wallet is deleted", "hidden: the Move text " + (await picker()).x);
  await page.evaluate(() => closePop());

  // Review: History filtered by it: the filter goes with it
  for (const f of [{ acc: "o" }, { kind: "xfer", from: "b", to: "o" }, { kind: "xfer", from: "o" }]) {
    await load(wallet());
    await page.evaluate(f => {
      openHistory(f);
      accOpen("o");
    }, f);
    await page.waitForTimeout(260);
    await tap('#sheet [data-act="acc-del"]');
    await cd("Delete it").click();
    await page.waitForTimeout(260);
    const left = await page.evaluate(() => [HF.acc, HF.from, HF.to].includes("o"));
    ok(!left, "History's filter on it is dropped " + J(f));
  }

  // ---- 8. the archive icon on every Archive button, and Unarchive's own
  const archButtons = what =>
    page
      .evaluate(() => {
        const path = h => h.match(/ d="([^"]+)"/)[1],
          [A, U] = [path(icArchive()), path(icUnarchive())],
          top = $("#pop .dialog") || $("#sheet .p") || $("#app");
        return [...top.querySelectorAll("button")]
          .filter(b => /archive/i.test(b.textContent) && b.getClientRects().length && !b.matches(".row, .tx, .acc"))
          .map(b => {
            const d = [...b.querySelectorAll("svg.ic path")].map(x => x.getAttribute("d"));
            return [b.textContent.trim(), d.includes(/unarchive/i.test(b.textContent) ? U : A)];
          });
      })
      .then(r => ok(r.length > 0 && r.every(x => x[1]), what + ": its icon on " + J(r)));
  await load(wallet());
  await panel("o");
  await archButtons("an account's panel");
  await tap('#sheet [data-act="acc-del"]');
  await archButtons("its Delete");
  await cd("Archive").click();
  await page.waitForTimeout(260);
  await archButtons("archiving one that holds money");
  await page.evaluate(() => {
    closePop();
    closeSheet();
    deleteAsk(["e5"], () => {});
  });
  await archButtons("deleting an entry");
  const order = await page.evaluate(() =>
    [...document.querySelectorAll("#pop .cd-btns .btn")].map(b => [
      b.textContent,
      Math.round(b.getBoundingClientRect().top),
    ])
  );
  ok(
    J(order.map(x => x[0])) === J(["Delete", "Cancel", "Archive"]) && order[1][1] === order[2][1],
    "Delete, then Cancel | Archive " + J(order)
  );
  await page.evaluate(() => {
    closePop();
    deleteAsk(["e5", "e1"], () => {});
  });
  await archButtons("deleting several");
  await page.evaluate(() => {
    closePop();
    acc("o").archived = true;
    commit();
  });
  await archButtons("Assets, Show archived");
  await tap('#app [data-act="toggle-arch"]');
  await archButtons("Assets, Hide archived");
  await panel("o");
  await archButtons("an archived account's panel");
  await page.evaluate(() => {
    closeSheet();
    acc("o").type = "card";
    commit();
    V.screen = "liabs";
    V.showArchCards = false;
    render();
  });
  await archButtons("Liabilities, Show archived");
  await tap('#app [data-act="toggle-arch"]');
  await archButtons("Liabilities, Hide archived");
  await page.evaluate(() => {
    S.accounts.forEach(a => (a.archived = true));
    commit();
    V.screen = "home";
    render();
  });
  await archButtons("Home with every account archived");

  // ---- 9. from the review: what comes after a delete or a move
  /* an entry taken out of a later balance fix stays in it when only its note is edited, whatever now lies between the
     two: the other side of a transfer, or a fix that came over with a moved account */
  const EX = x("ex", 10, "2026-06-03", "expense", 20, "b", { cat: "food", fromFix: "fx", fixAmt: 20 }),
    FX = x("fx", 900, "2026-06-15", "adjust", -30, "b", { was: -50 }),
    T5 = { ...T1, date: "2026-06-05" },
    S5 = { ...SPENT[0], date: "2026-06-06" },
    GX = amount => x("gx", 300, "2026-06-08", "adjust", amount, "o");
  const saveNote = async () => {
    await page.evaluate(() => {
      hideSnack();
      txSheet("ex");
    });
    await page.waitForTimeout(260);
    await page.fill("#f-note", "lunch");
    await tap('#sheet [data-act="tx-save"]');
    return page.evaluate(() => [entry("ex").note, entry("ex").fromFix, entry("fx").amount]);
  };
  for (const [what, txns, change] of [
    ["deleted, the switch on", [EX, FX, T5, S5], ["dropAccount", "o", true]],
    ["moved, a fix of its own between", [EX, FX, S5, GX(-5)], ["moveAccount", "o", "b"]],
    ["moved, that fix the other way", [EX, FX, S5, GX(5)], ["moveAccount", "o", "b"]],
  ]) {
    await load(txns);
    await page.evaluate(([f, ...a]) => withUndo("x", () => window.eval(f)(...a)), change);
    const b0 = await bal(),
      kept = await saveNote();
    ok(
      J(kept) === J(["lunch", "fx", -30]) && J(await bal()) === J(b0),
      what + ": a note edit moves no money " + J([kept, b0.b, (await bal()).b])
    );
  }
  await load([FX, T5, S5]);
  const offered = () =>
    page.evaluate(() => (fixFor({ id: "n", type: "expense", amount: 20, account: "b", date: "2026-06-03" }) || {}).id);
  await page.evaluate(() => withUndo("x", () => dropAccount("o", true)));
  ok(
    (await offered()) === "fx",
    "a forgotten entry is offered the real fix, not the transfer's other side: " + (await offered())
  );
  await load([{ ...FX, note: "Counted the drawer" }]);
  ok((await offered()) === "fx", "a real fix with a note of the person's own is still offered: " + (await offered()));
  await load([FX, T5, S5]);
  await page.evaluate(() => withUndo("x", () => dropAccount("o", true)));
  await page.evaluate(() => adjSheet("t1"));
  ok(!(await page.$('#sheet [data-act="adj-add"]')), "which has no “Add what it was”");
  await page.evaluate(() => adjSheet("fx"));
  ok(!!(await page.$('#sheet [data-act="adj-add"]')), "the real fix still has it");
  await page.evaluate(() => closeSheet());

  /* a charge whose transfer is gone still counts in Charges, even where an old Fees category has another name now */
  const O9 = x("o9", 610, "2026-06-14", "expense", 9, "b", { cat: "other" });
  for (const fees of [false, true])
    for (const change of [
      ["dropAccount", "o", true],
      ["moveAccount", "o", "b"],
    ]) {
      const what = change[0] + (fees ? ", Fees renamed Pets" : "");
      await load([fee, charge, O9]);
      const r = await page.evaluate(
        ([fees, [f, ...a]]) => {
          if (fees)
            S.cats.push({ id: "fees", name: "Pets", e: "", i: "pets", c: "#00897b", kind: "out", hidden: false });
          const by = () => {
            const m = {};
            spendItems("USD").forEach(q => (m[q.cat] = (m[q.cat] || 0) + q.amount));
            return JSON.stringify(Object.entries(m).sort());
          };
          const was = by();
          withUndo("x", () => window.eval(f)(...a));
          const now = by();
          S = migrate(JSON.parse(JSON.stringify(S)));
          RBC = LPC = null;
          const again = by();
          openHistory({ kind: "charges" });
          return {
            was,
            now,
            again,
            word: catName(cat(entry("f1").cat)),
            hist: histList().map(t => t.id),
            other: S.txns
              .filter(t => histMatch(t, histNorm({ ...histBlank(), kind: "out", cat: "other" })))
              .map(t => t.id),
          };
        },
        [fees, change]
      );
      ok(
        r.was === r.now && r.now === r.again,
        what + ": every part of spending stays as it was, after a reload too " + J(r)
      );
      ok(
        r.word === "Charges" && J(r.hist) === J(["f1"]) && J(r.other) === J(["o9"]),
        what + ": it says Charges, and History's Charges lists it " + J(r)
      );
    }
  await page.evaluate(() => txSheet("f1"));
  await page.waitForTimeout(260);
  ok((await page.textContent("#f-catchip")).includes("Charges"), "its form shows Charges");
  await page.fill("#f-note", "ATM");
  await tap('#sheet [data-act="tx-save"]');
  ok(
    J(await page.evaluate(() => [entry("f1").note, spendCat(entry("f1"))])) === J(["ATM", "_charges"]),
    "an edit keeps it there"
  );

  /* a double tap on Delete never answers the question it opened (sideways, Archive lands under the finger) */
  await page.setViewportSize({ width: 852, height: 393 });
  await load([x("a1", 1, "2026-06-02", "expense", 5, "o", { cat: "food" })], { o: { opening: 5 } });
  await panel("o");
  const at = await page.evaluate(() => {
    const b = $('#sheet [data-act="acc-del"]');
    b.scrollIntoView({ block: "nearest" });
    const r = b.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  });
  await page.mouse.click(...at);
  await page.waitForTimeout(60);
  const under = await page.evaluate(([x, y]) => document.elementFromPoint(x, y).textContent, at);
  await page.mouse.click(...at);
  await page.waitForTimeout(260);
  ok(
    !!(await pop()) && !(await page.evaluate(() => acc("o").archived)),
    "a double tap on Delete only asks (under it: " + under.slice(0, 20) + ")"
  );
  await page.setViewportSize({ width: 393, height: 852 });

  // ---- 10. a move leaves its own line in History, on the day it happened: a record, which moves no money
  const rec = t => t.filter(x => x.movedFrom);
  await load(wallet());
  r = await move("its record", "o", "c");
  const m = rec(r.t)[0] || {};
  ok(
    rec(r.t).length === 1 &&
      J([m.type, m.amount, m.account, m.date, m.movedFrom, m.moved, m.came, m.note]) ===
        J(["adjust", 0, "c", "2026-06-17", "Old wallet", 5, 24, "From Old wallet (deleted)"]),
    "one line on Cash, today, at 0 (an older version reads a fix of 0 with a note): " + J(m)
  );
  ok(near(r.b, { b: 1658, c: 144 }) && r.spent === 0, "the money isn't added twice " + J(r.b));
  await load(wallet(T1, [fix("x2", 910, 7, "c")]).map(t => (t.id === "x2" ? { ...t, date: "2026-06-17" } : t)));
  r = await move("its record beside a fix of today", "o", "c");
  ok(rec(r.t).length === 1 && by(r, "x2").amount === 7 && !by(r, "x2").steps, "it never folds into that day's fix");
  for (const bad of [
    { movedFrom: 5 },
    { movedFrom: "" },
    { movedFrom: "X", came: "y", moved: 2 },
    { movedFrom: "X", came: 4, moved: -1 },
    { movedFrom: "X", came: 4, moved: 1, amount: 3 },
  ]) {
    await load([x("h", 1, "2026-06-03", "adjust", 0, "b", { note: "n", ...bad })]);
    const h = await page.evaluate(() => [entry("h").movedFrom, balances().b]);
    ok(h[0] === undefined && h[1] === 1800 + (bad.amount || 0), "a broken record is a plain fix " + J([bad, h]));
  }

  await load(wallet());
  await page.evaluate(() => {
    withUndo("x", () => moveAccount("o", "c"));
    hideSnack();
    openHistory({});
  });
  const mrow = () =>
    page.evaluate(() => {
      const b = document.querySelector("#app .tx.en"),
        t = (b && entry(b.dataset.v)) || {},
        q = s => (b.querySelector(s) || {}).textContent,
        o = document.querySelector("#app .txo");
      return {
        rec: !!t.movedFrom,
        d: q(".d"),
        a: q(".a").replace(/\u2060/g, ""),
        s: q(".s"),
        o: o && [...o.querySelectorAll(".added, .bcap, .bval, .onote")].map(e => e.textContent.trim()),
        acts: o && [...o.querySelectorAll(".acts button")].map(e => e.dataset.act),
      };
    });
  let mr = await mrow();
  ok(
    mr.rec && mr.d === "From Old wallet" && mr.a === "+$24.00" && mr.s === "Cash · 5 entries moved",
    "its row, first: " + J(mr)
  );
  await tap("#app .tx.en");
  mr = await mrow();
  ok(
    /^Moved at /.test(mr.o[0]) && J(mr.o.slice(1)) === J(["Before", "$120.00", "After", "$144.00"]),
    "opened: when, and Cash before and after " + J(mr.o)
  );
  ok(J(mr.acts) === J(["tx-copy", "tx-del"]), "Copy and Delete: there is nothing to edit " + J(mr.acts));
  await page.evaluate(() => {
    S.settings.hide = true;
    render();
  });
  mr = await mrow();
  ok(mr.o.length === 1, "balances hidden: no before and after " + J(mr.o));
  await page.evaluate(() => {
    delete S.settings.hide;
    render();
  });
  await tap('#app .txo [data-act="tx-del"]');
  ok(
    (await page.textContent("#pop .dialog")).includes("Only this line goes. Balances and entries stay."),
    "Delete says what goes: " + (await page.textContent("#pop .dialog"))
  );
  await cd("Delete").click();
  await page.waitForTimeout(260);
  ok(
    near(await bal(), { c: 144 }) && (await page.evaluate(() => S.txns.filter(t => t.movedFrom).length)) === 0,
    "deleted: Cash stays at $144 " + J(await bal())
  );

  await load(wallet(T1, [fix("x2", 910, 7, "c")]));
  const kinds = await page.evaluate(() => {
    moveAccount("o", "c");
    commit();
    const t = S.txns.find(x => x.movedFrom),
      hit = q => srEntryHit(t, [srFold(q)], false);
    return {
      k: [histKind(t), histKind(entry("x2"))],
      sum: histLines([t], "", null, []).concat(histLines([t], "xfer", null, [])).length,
      find: [hit("wallet"), hit("24"), hit("99")],
      fix: fixFor(x("n", 1, "2026-06-02", "expense", 5, "c"), false) === t,
    };
    function x(id, ts, date, type, amount, account) {
      return { id, ts, date, type, amount, account, note: "" };
    }
  });
  ok(J(kinds.k) === J(["xfer", "fix"]), "Filters: with the transfers, not the balance fixes " + J(kinds.k));
  ok(kinds.sum === 0, "it counts in no heading " + kinds.sum);
  ok(J(kinds.find) === J([true, true, false]), "search finds it by its name and its amount " + J(kinds.find));
  ok(!kinds.fix, "no entry is ever taken out of it");

  await load([x("a1", 1, "2026-06-02", "expense", 30, "o", { cat: "food" })], { c: { type: "card", opening: -50 } });
  r = await move("its record, a debt", "o", "c");
  ok(rec(r.t)[0].came === -30 && rec(r.t)[0].moved === 1, "money owed comes as −$30 " + J(rec(r.t)));
  await page.evaluate(() => {
    moveAccount("o", "c");
    commit();
    openHistory({});
  });
  mr = await mrow();
  ok(mr.a === "\u2212$30.00" && mr.s === "Cash · 1 entry moved", "its row: " + J(mr));

  ok(errors.length === 0, "no page errors " + J(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exitCode = fails ? 1 : 0;
})().catch(e => {
  console.error(e);
  process.exit(1);
});
