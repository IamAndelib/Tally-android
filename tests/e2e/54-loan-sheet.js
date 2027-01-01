// Loans and lendings, one way everywhere. Edit on a loan entry in History (or search) opens that entry's own form,
// "Edit", made like the entry form (Amount · account chips, an archived one shown ticked · Note | Date · Due for
// a draw · its add-ons · ✓ Save changes · Delete), with a preview of what the whole loan would come to; Save, Delete
// and ✕ go back to History. The loan sheet: its title the person's name, a button that renames them in place; its
// rows History's rows (the loan's emblem, a signed amount, the day and account), opening in place to "Still owed" and
// "● Bank after this" with Edit and Delete; the loan's note once, edited under the list; deletes ask what History asks
// (one entry: Delete / Cancel / Archive; the whole loan: how many entries go), the sheet stays open, drawn
// again, and Undo restores all of it. A loan's only draw deleted from History says the whole lending goes. With
// balances hidden, a loan's sheet or entry form opened any way shows its own figures. History's opened rows say
// "● Bank after this" over the balance.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const J = JSON.stringify;
const x = (id, ts, date, type, amount, account, extra) => ({ id, ts, date, type, amount, account, note: "", ...extra });
/* today is Wed, Jun 17. Maya lent you $400 (due Jun 30) and $200 (+$10 charges, due Jul 31), you paid back $250; Sam
   owes you what's left of $50 after $20 back; Rafi was lent $100 from an archived account with a $5 transfer charge
   and a $10 extra, and paid back $30; Ana's $80 was written off; Kim lent you $70, nothing paid back. */
const seed = () => ({
  v: 8,
  settings: { cur: "USD", lastCheck: "2026-06-17", week: 1, clock: "24" },
  accounts: [
    { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 1000, archived: false },
    { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 200, archived: false },
    { id: "o", name: "Old", type: "bank", currency: "USD", opening: 500, archived: true },
  ],
  loans: [
    {
      id: "L1",
      ts: 1,
      kind: "borrow",
      person: "Maya",
      account: "b",
      date: "2026-05-28",
      note: "rent help",
      status: "open",
    },
    { id: "L2", ts: 2, kind: "lend", person: "Sam", account: "c", date: "2026-06-12", note: "", status: "open" },
    { id: "L3", ts: 3, kind: "lend", person: "Rafi", account: "o", date: "2026-06-01", note: "", status: "open" },
    { id: "L4", ts: 4, kind: "lend", person: "Ana", account: "c", date: "2026-06-02", note: "", status: "writeoff" },
    { id: "L5", ts: 5, kind: "borrow", person: "Kim", account: "c", date: "2026-06-03", note: "", status: "open" },
  ],
  txns: [
    x("d1", 10, "2026-05-28", "loan", 400, "b", {
      dir: "in",
      loan: "L1",
      principal: true,
      due: "2026-06-30",
      note: "rent help",
    }),
    x("d2", 20, "2026-06-08", "loan", 200, "b", {
      dir: "in",
      loan: "L1",
      principal: true,
      due: "2026-07-31",
      onTop: 10,
    }),
    x("p1", 30, "2026-06-14", "loan", 250, "b", { dir: "out", loan: "L1", note: "first back" }),
    x("s1", 40, "2026-06-12", "loan", 50, "c", { dir: "out", loan: "L2", principal: true }),
    x("s2", 50, "2026-06-15", "loan", 20, "c", { dir: "in", loan: "L2" }),
    x("r1", 60, "2026-06-01", "loan", 100, "o", { dir: "out", loan: "L3", principal: true, feeId: "rf", onTop: 10 }),
    x("rf", 61, "2026-06-01", "loan", 5, "o", { dir: "out", loan: "L3", principal: true, feeOf: "r1" }),
    x("rp", 70, "2026-06-10", "loan", 30, "b", { dir: "in", loan: "L3" }),
    x("a1", 80, "2026-06-02", "loan", 80, "c", { dir: "out", loan: "L4", principal: true }),
    x("k1", 90, "2026-06-03", "loan", 70, "c", { dir: "in", loan: "L5", principal: true }),
    x("tr", 100, "2026-06-16", "transfer", 100, "b", { to: "c" }),
  ],
  assets: [],
});

(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "en-US" });
  await ctx.addInitScript(() => {
    window.Android = {
      getColors: () => null,
      setBars() {},
      setWidget() {},
      setReminders() {},
      takeActions: () => "[]",
    };
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  const cl = s => String(s).replace(/⁠/g, "").replace(/\s+/g, " ").trim();
  const wait = (n = 320) => page.waitForTimeout(n);
  const tap = async sel => {
    await page.click(sel);
    await wait();
  };
  const load = (hide = false) =>
    page.evaluate(hide => {
      closeSheet2();
      closeSheet();
      closePop();
      hideSnack();
      S = migrate(JSON.parse(JSON.stringify(o)));
      S.settings.hide = hide;
      RBC = LPC = null;
      commit();
      V.screen = "home";
      V.open = "";
      PEEK = "";
      SHOW_HIDDEN = false;
      render();
    }, hide);
  await page.evaluate(o => (window.o = o), seed());
  const state = () => page.evaluate(() => JSON.stringify({ txns: S.txns, loans: S.loans }));
  const snackText = () => page.evaluate(() => $("#snack").textContent).then(cl);
  const undo = async () => {
    await page.click('#snack [data-act="undo"]');
    await wait();
  };
  const history = async () => {
    await page.evaluate(() => openHistory());
    await wait(200);
  };
  /* History's row of entry id, opened, then one of its buttons */
  const histAct = async (id, act) => {
    await tap(`#app .tx.en[data-v="${id}"]`);
    await tap(`#app .txo[data-v="${id}"] [data-act="${act}"]`);
  };
  const dialog = () =>
    page.evaluate(() =>
      $("#pop .dialog")
        ? {
            title: $("#pop .dlg-t").textContent,
            text: ($("#pop .dlg-x") || {}).textContent || "",
            btns: [...document.querySelectorAll("#pop .dialog button")].map(b => b.textContent + "|" + b.className),
          }
        : null
    );
  const choose = async label => {
    await page.evaluate(
      l => [...document.querySelectorAll("#pop .dialog button")].find(b => b.textContent === l).click(),
      label
    );
    await wait();
  };
  /* the entry form, wherever it is */
  const form = layer =>
    page.evaluate(layer => {
      const sc = $(layer + " .p");
      if (!sc) return null;
      const q = s => sc.querySelector(s);
      return {
        title: q(".h h2").textContent,
        amt: (q("#ed-amt") || {}).value,
        note: (q("#ed-note") || {}).value,
        noteRow: !!q(".row.notedate #ed-note") && !!q(".row.notedate #ed-date"),
        due: !!q("#ed-due"),
        accs: [...sc.querySelectorAll('[data-act="ed-acc"]')].map(
          b => b.textContent + ":" + b.getAttribute("aria-pressed")
        ),
        prev: (q(".aoprev") || q("[id$=-prev]") || {}).textContent || "",
        text: sc.textContent,
        order: [...sc.querySelectorAll("[data-act]")]
          .map(b => b.dataset.act)
          .filter(a => a === "loandraw-save" || a === "loanpay-del"),
        save: (q('[data-act="loandraw-save"]') || {}).textContent,
        del: (q('[data-act="loanpay-del"]') || {}).textContent,
      };
    }, layer);
  const type = async (sel, v) => {
    await page.fill(sel, v);
    await wait(120);
  };
  const sheetOpen = () => page.evaluate(() => !!$("#sheet .lhist"));
  const rows = () =>
    page.evaluate(() =>
      [...document.querySelectorAll("#sheet .lhist .tx.en")].map(r => ({
        id: r.dataset.v,
        act: r.dataset.act,
        d: r.querySelector(".d").textContent,
        a: r.querySelector(".a").firstChild.textContent,
        s: r.querySelector(".s").textContent,
        em: r.querySelector(".em").outerHTML,
      }))
    );
  const opened = () =>
    page.evaluate(() => {
      const o = $("#sheet .lhist .txo");
      return o
        ? {
            id: o.dataset.v,
            boxes: [...o.querySelectorAll(".fbox")].map(b => [
              b.querySelector(".bcap").textContent,
              b.querySelector(".bval").textContent,
            ]),
            dot: !!o.querySelector(".fbox .bcap .dot, .fbox .bcap [class*=dot]") || /●|dot/.test(o.innerHTML),
            note: (o.querySelector(".onote") || {}).textContent || "",
            acts: [...o.querySelectorAll(".acts button")].map(b => b.dataset.act + ":" + b.textContent),
          }
        : null;
    });

  // 1. History's Edit on a payment: its own form, over History
  await load();
  await history();
  await histAct("p1", "tx-open");
  let f = await form("#sheet");
  ok(
    f &&
      f.title === "Edit" &&
      f.amt === "250.00" &&
      f.note === "first back" &&
      f.noteRow &&
      !f.due &&
      !(await page.evaluate(() => $("#sheet2").innerHTML)) &&
      !(await sheetOpen()),
    "History → Edit on a payment opens Edit entry (amount, Note | Date row, no Due), not the loan " + J(f)
  );
  ok(
    J(f.order) === J(["loanpay-del", "loandraw-save"]) && cl(f.save) === "Save changes" && cl(f.del) === "Delete",
    "the form's foot: Delete and ✓ Save changes " + J([f.order, f.save, f.del])
  );
  ok(
    !(await page.evaluate(() => !!$('#sheet [data-act="loan-pay"]'))),
    "no payment card on the form (no second payment to record by mistake)"
  );
  let before = await state();
  await type("#ed-amt", "260");
  await type("#ed-note", "late");
  await tap('#sheet [data-act="loandraw-save"]');
  let s = await page.evaluate(() => ({
    p: entry("p1"),
    sheet: !!$("#sheet").innerHTML,
    screen: V.screen,
  }));
  ok(
    s.p.amount === 260 &&
      s.p.note === "late" &&
      !s.sheet &&
      s.screen === "history" &&
      (await snackText()).startsWith("Saved"),
    "Save changes saves amount and note on the entry, back on History, Saved · Undo " + J(s)
  );
  await undo();
  ok((await state()) === before, "Undo restores the payment exactly");

  // 2. a draw's form: Due, and what the whole loan would come to
  await histAct("d1", "tx-open");
  f = await form("#sheet");
  ok(f.due && f.note === "rent help", "a draw's form has its Due field and its note " + J(f));
  await type("#ed-amt", "410");
  f = await form("#sheet");
  ok(/You’d owe Maya \$370\.00 in all/.test(cl(f.text)), "borrow draw preview: the whole loan, in all " + cl(f.text));
  await page.evaluate(() => closeSheet());
  await wait(200);
  await histAct("s1", "tx-open");
  await type("#ed-amt", "60");
  f = await form("#sheet");
  ok(
    /Sam would owe you \$40\.00 in all/.test(cl(f.text)),
    "lend draw preview: Sam would owe you … in all " + cl(f.text)
  );
  await page.evaluate(() => closeSheet());
  await wait(200);

  // 3. a lending on an archived account, with a transfer charge and an extra: ticked, and kept by an edit
  await histAct("r1", "tx-open");
  f = await form("#sheet");
  ok(f.accs.includes("Old:true"), "the archived account the entry is on is shown ticked " + J(f.accs));
  await type("#ed-amt", "120");
  f = await form("#sheet");
  ok(/Rafi would owe you \$105\.00 in all/.test(cl(f.text)), "with its charge and extra: $105.00 in all " + cl(f.text));
  before = await state();
  await tap('#sheet [data-act="loandraw-save"]');
  s = await page.evaluate(() => ({ r: entry("r1"), fee: entry("rf") }));
  ok(
    s.r.amount === 120 && s.r.account === "o" && s.r.onTop === 10 && s.r.feeId === "rf" && s.fee && s.fee.amount === 5,
    "the edit keeps the archived account, the transfer charge and the extra " + J(s)
  );
  await undo();
  ok((await state()) === before, "Undo restores it exactly");

  // 3b. a lending's day moved back: it can be due from that day on; next to nothing left is Cleared
  await page.evaluate(() => {
    closeSheet();
    entry("r1").due = "2026-06-20";
    const at = entry("r1").date;
    loanDrawEdit("r1");
    DP = /** @type {any} */ ({ id: "ed-date" });
    dpSet(addDays(at, -5));
  });
  s = await page.evaluate(() => {
    const due = /** @type {HTMLElement} */ ($("#ed-due"));
    return [due.dataset.min === addDays(entry("r1").date, -5), due.getAttribute("aria-label")];
  });
  ok(s[0], "a lending moved to an earlier day: due from that day on");
  ok(/^Due\b/.test(s[1]), "its due day is called that for TalkBack: " + s[1]);
  s = await page.evaluate(() => {
    closeSheet();
    const was = JSON.stringify(S.txns);
    entry("r1").amount = 33.333;
    delete entry("r1").onTop;
    S.txns = S.txns.filter(t => t.id !== "rf" && (t.id === "r1" || t.loan !== entry("r1").loan));
    delete entry("r1").feeId;
    S.txns.push({
      ...entry("r1"),
      id: "rp",
      ts: entry("r1").ts + 1,
      amount: 33.33,
      dir: "in",
      principal: undefined,
      due: undefined,
    });
    LOANIX = null;
    loanDrawEdit("r1");
    const out = $("#sheet .p").textContent;
    closeSheet();
    S.txns = JSON.parse(was);
    delete entry("r1").due;
    LOANIX = null;
    return out;
  });
  ok(
    /Cleared/.test(cl(s)) && !/0\.00 in all/.test(cl(s)),
    "a third of a cent left: Cleared, never $0.00 in all " + cl(s).slice(-160)
  );

  // 4. the loan sheet: title, hero, History's rows
  await page.evaluate(() => {
    V.screen = "liabs";
    render();
  });
  await tap('[data-act="loan-open"][data-v="L1"]');
  s = await page.evaluate(() => ({
    title: $("#sheet .h h2").textContent,
    btn: ($('#sheet .h [data-act="loan-rename"]') || { getAttribute: () => null }).getAttribute("aria-label"),
    centred: $("#sheet .h").classList.contains("lhead") && getComputedStyle($("#sheet .h h2")).textAlign,
    hero: $("#sheet .hero .t").textContent,
    dateLbl: ($("#sheet #f-date") || { closest: () => null }).closest(".field")
      ? $("#sheet #f-date").closest(".field").querySelector("span").textContent
      : "",
    note: ($("#l-note") || {}).value,
    notes: [...document.querySelectorAll("#sheet .p")].map(p => p.textContent.split("rent help").length - 1)[0],
  }));
  ok(
    cl(s.title) === "Maya" && s.btn === "Rename: Maya" && s.centred === "center",
    "the title is the name, centred, a button labelled Rename: Maya " + J(s)
  );
  ok(cl(s.hero) === "Borrowed 2 times since Thu, May 28", "hero: Borrowed 2 times since … " + s.hero);
  ok(s.dateLbl === "Date", "the payment card's date has its Date label " + J(s.dateLbl));
  ok(s.note === "rent help", "the loan's note is in its field under the list " + J(s.note));
  let r = await rows();
  ok(
    J(r.map(x => [x.id, x.act, x.d, cl(x.a)])) ===
      J([
        ["p1", "lrow-open", "Paid back", "−$250.00"],
        ["d2", "lrow-open", "Borrowed", "+$200.00"],
        ["d1", "lrow-open", "Borrowed", "+$400.00"],
      ]) &&
      r.every(x => x.em === r[0].em) &&
      /Sun, Jun 14 · .*Bank/.test(cl(r[0].s)),
    "rows: History's rows, signed, the loan's emblem on every row, day · account " + J(r.map(x => [x.d, x.a, x.s]))
  );
  await tap('#sheet .lhist .tx.en[data-v="p1"]');
  let op = await opened();
  ok(
    op &&
      J(op.boxes.map(b => [b[0], cl(b[1])])) ===
        J([
          ["Still owed", "$360.00"],
          ["Bank after this", "$1,380.00"],
        ]) &&
      J(op.acts) === J(["loandraw-edit:Edit", "tx-copy:Copy", "loanpay-del:Delete"]),
    "an opened row: Still owed | ● Bank after this, Edit, Copy and Delete " + J(op)
  );
  await tap('#sheet .lhist .tx.en[data-v="d1"]');
  op = await opened();
  ok(
    op.id === "d1" && op.note === "" && op.boxes[op.boxes.length - 2][0] === "Still owed" && /Due/.test(J(op.boxes)),
    "a draw's opened row: Due, Still owed; its note (the loan's) not repeated " + J(op)
  );
  await tap('#sheet .lhist .tx.en[data-v="d2"]');
  op = await opened();
  ok(
    op.id === "d2" && cl(op.boxes.find(b => b[0] === "Still owed")[1]) === "$610.00",
    "Still owed after the draw, its charges included " + J(op)
  );

  // 5. Edit from the loan sheet: over it, then back to it, drawn again
  await tap('#sheet .lhist .txo [data-act="loandraw-edit"]');
  f = await form("#sheet2");
  ok(
    f && f.title === "Edit entry" && f.amt === "200.00",
    "the row's Edit opens the form over the loan sheet " + J(f && f.title)
  );
  before = await state();
  await type("#sheet2 #ed-amt", "300");
  await tap('#sheet2 [data-act="loandraw-save"]');
  s = await page.evaluate(() => ({
    two: !!$("#sheet2").innerHTML,
    on: !!$("#sheet .lhist"),
    hero: $("#sheet .hero .v").textContent,
    open: ($("#sheet .lhist .txo") || {}).dataset,
  }));
  ok(
    !s.two && s.on && cl(s.hero) === "$460.00" && s.open && s.open.v === "d2",
    "saved: the loan sheet stays open, drawn again, the row still opened " + J(s)
  );
  await undo();
  ok((await state()) === before && (await sheetOpen()), "Undo restores the draw and brings the loan sheet back");

  // 6. deletes on the loan sheet ask, and the sheet stays
  await tap('#sheet .lhist .tx.en[data-v="p1"]');
  before = await state();
  await tap('#sheet .lhist .txo [data-act="loanpay-del"]');
  let d = await dialog();
  ok(
    d && d.title === "Delete this entry?" && J(d.btns.map(b => b.split("|")[0])) === J(["Delete", "Cancel", "Archive"]),
    "a row's Delete asks History's question " + J(d)
  );
  await choose("Delete");
  s = await page.evaluate(() => ({
    on: !!$("#sheet .lhist"),
    n: $("#sheet .lhist").querySelectorAll(".tx.en").length,
    p: !!entry("p1"),
  }));
  ok(
    s.on && s.n === 2 && !s.p && (await snackText()).startsWith("Deleted"),
    "deleted: the sheet stays, redrawn " + J(s)
  );
  await undo();
  ok((await state()) === before && (await sheetOpen()), "Undo restores the payment, the sheet back");
  await tap('#sheet .lhist .tx.en[data-v="p1"]');
  await tap('#sheet .lhist .txo [data-act="loanpay-del"]');
  await choose("Archive");
  s = await page.evaluate(() => ({
    on: !!$("#sheet .lhist"),
    arch: entry("p1").archived,
    row: $('#sheet .lhist .tx.en[data-v="p1"]').textContent,
  }));
  ok(s.on && s.arch === true && /Archived/.test(s.row), "Archive: archived, still listed on its loan, marked " + J(s));
  await undo();

  // 7. the whole loan
  before = await state();
  await tap('#sheet [data-act="loan-del"]');
  d = await dialog();
  ok(
    d &&
      d.title === "Delete the loan from Maya?" &&
      d.text === "Its 3 entries go too." &&
      J(d.btns.map(b => b.split("|")[0])) === J(["Cancel", "Delete"]) &&
      /cd-destroy/.test(d.btns[1]),
    "Delete loan asks, saying how many entries go: Cancel · Delete (red) " + J(d)
  );
  await choose("Delete");
  s = await page.evaluate(() => ({
    l: !!loan("L1"),
    n: S.txns.filter(t => t.loan === "L1").length,
    sheet: !!$("#sheet").innerHTML,
  }));
  ok(!s.l && !s.n && !s.sheet && (await snackText()).startsWith("Deleted"), "the loan and its entries go " + J(s));
  await undo();
  ok((await state()) === before && (await sheetOpen()), "Undo restores the whole loan, and its sheet");
  await page.evaluate(() => closeSheet());
  await wait(200);

  // 8. a loan's only draw from History
  await history();
  before = await state();
  await histAct("s1", "tx-del");
  d = await dialog();
  ok(
    d &&
      d.title === "Delete Sam’s lending?" &&
      d.text === "It’s its only entry: the lending and its 1 payment go." &&
      J(d.btns.map(b => b.split("|")[0])) === J(["Cancel", "Delete"]),
    "the only draw: Delete Sam’s lending? / what goes / Cancel · Delete " + J(d)
  );
  await choose("Delete");
  s = await page.evaluate(() => ({ l: !!loan("L2"), n: S.txns.filter(t => t.loan === "L2").length }));
  ok(
    !s.l && !s.n && (await snackText()) === "Deleted 2 entriesUndo",
    "the lending and its payment go, Deleted 2 entries · Undo " + J([s, await snackText()])
  );
  await undo();
  ok((await state()) === before, "Undo restores the lending and its payment exactly");
  await page.evaluate(() => {
    V.screen = "liabs";
    render();
  });
  await tap('[data-act="loan-open"][data-v="L5"]');
  await tap('#sheet .lhist .tx.en[data-v="k1"]');
  await tap('#sheet .lhist .txo [data-act="loanpay-del"]');
  d = await dialog();
  ok(
    d && d.title === "Delete the loan from Kim?" && d.text === "It’s its only entry: the loan goes.",
    "a loan's only draw on its sheet: the same question " + J(d)
  );
  await choose("Delete");
  ok(!(await page.evaluate(() => !!loan("L5") || !!$("#sheet").innerHTML)), "the loan goes, its sheet closes");
  await undo();

  // 9. renaming in place
  await page.evaluate(() => {
    closeSheet();
    V.screen = "liabs";
    render();
  });
  await wait(200);
  await tap('[data-act="loan-open"][data-v="L1"]');
  before = await state();
  await tap('#sheet [data-act="loan-rename"]');
  s = await page.evaluate(() => ({ v: ($("#l-person") || {}).value, f: document.activeElement.id }));
  ok(s.v === "Maya" && s.f === "l-person", "tapping the title puts the name in a field, in its place " + J(s));
  await type("#l-person", "  ");
  await page.press("#l-person", "Enter");
  await wait(200);
  s = await page.evaluate(() => ({ field: !!$("#l-person"), p: loan("L1").person }));
  ok(
    s.field && s.p === "Maya" && (await snackText()) === "Who lent you the money?",
    "an empty name is refused " + J(s)
  );
  await page.press("#l-person", "Escape");
  await wait(200);
  s = await page.evaluate(() => ({
    field: !!$("#l-person"),
    t: $("#sheet .h h2").textContent,
    sheet: !!$("#sheet .lhist"),
  }));
  ok(!s.field && s.t === "Maya" && s.sheet, "Escape keeps the name, the sheet stays " + J(s));
  await tap('#sheet [data-act="loan-rename"]');
  await type("#l-person", "Maya K");
  await page.press("#l-person", "Enter");
  await wait(250);
  s = await page.evaluate(() => ({
    p: loan("L1").person,
    t: $("#sheet .h h2").textContent,
    lbl: $('#sheet [data-act="loan-rename"]').getAttribute("aria-label"),
    row: (() => {
      V.screen = "history";
      render();
      return $('#app .tx.en[data-v="d2"] .d').textContent;
    })(),
  }));
  ok(
    s.p === "Maya K" &&
      s.t === "Maya K" &&
      s.lbl === "Rename: Maya K" &&
      s.row === "Borrowed from Maya K" &&
      (await snackText()).startsWith("Saved"),
    "renamed: the loan, its title and History's rows say the new name " + J(s)
  );
  await undo();
  ok((await state()) === before, "Undo restores the name");

  // 10. the note, edited under the list (a draw that held it follows)
  await page.evaluate(() => {
    closeSheet();
    loanOpen("L1");
  });
  await wait(200);
  before = await state();
  await type("#l-note", "for the deposit");
  await page.evaluate(() => $("#l-note").blur());
  await wait(200);
  s = await page.evaluate(() => ({
    l: loan("L1").note,
    d1: entry("d1").note,
    d2: entry("d2").note,
    on: !!$("#sheet .lhist"),
  }));
  ok(
    s.l === "for the deposit" && s.d1 === "for the deposit" && s.d2 === "" && s.on,
    "the note saves when left " + J(s)
  );
  await page.evaluate(() => $("#l-note").focus());
  await page.press("#l-note", "Enter");
  await wait(200);
  ok(
    (await page.evaluate(() => S.txns.filter(t => t.loan === "L1").length)) === 3,
    "Enter in the note records no payment"
  );
  await undo();
  ok((await state()) === before, "Undo restores the note");

  // 11. reopening a written-off lending from its sheet
  await page.evaluate(() => {
    closeSheet();
    loanOpen("L4");
  });
  await wait(200);
  await tap('#sheet [data-act="loan-writeoff"]');
  ok(
    (await snackText()) === "Ana owes you $80.00 againUndo" &&
      (await page.evaluate(() => loan("L4").status)) === "open",
    "Reopen on the sheet says Ana owes you $80.00 again, as the drag does " + (await snackText())
  );
  await undo();
  await page.evaluate(() => {
    closeSheet();
    loanOpen("L2");
  });
  await wait(200);
  s = await page.evaluate(() => $("#sheet .hero .t").textContent);
  ok(/^Lent from .*Cash on Fri, Jun 12$/.test(cl(s)), "one draw: Lent from ● Cash on … " + cl(s));

  // what a payment leaves, and what is written off or forgiven, by name
  const said = async (id, amt) => {
    await load();
    await page.evaluate(v => loanOpen(v), id);
    await wait(200);
    if (!amt) await tap('#sheet [data-act="loan-writeoff"]');
    else {
      await type("#f-amt", amt);
      await tap('#sheet [data-act="loan-pay"]');
    }
    return (await snackText()).replace(/Undo$/, "");
  };
  ok((s = await said("L2", "10")) === "Got back $10.00 · Sam owes you $20.00", "part of a lending back: " + s);
  ok((s = await said("L2", "30")) === "Got back $30.00 · all cleared", "all of it: " + s);
  ok((s = await said("L1", "60")) === "Paid back $60.00 · you owe Maya $300.00", "part of a loan paid: " + s);
  ok((s = await said("L2")) === "$30.00 to Sam written off", "written off: " + s);
  /* amounts finer than a cent: the message says what the loan itself says */
  for (const [owed, paid, says] of [
    [30.006, "30.004", "all cleared"],
    [30.004, "29.996", "Sam owes you $0.01"],
  ]) {
    await load();
    await page.evaluate(n => {
      const t = S.txns.find(x => x.loan === "L2" && x.principal);
      t.amount = rnd(t.amount + n - loanInfo(loan("L2")).left);
      LOANIX = null;
      loanOpen("L2");
    }, owed);
    await wait(200);
    await type("#f-amt", paid);
    await tap('#sheet [data-act="loan-pay"]');
    s = (await snackText()).replace(/Undo$/, "");
    const left = await page.evaluate(() => money(loanInfo(loan("L2")).left, "USD"));
    ok(s === "Got back $30.00 \u00b7 " + says, owed + " owed, " + paid + " paid (" + left + " left): " + s);
  }
  ok((s = await said("L5")) === "$70.00 from Kim forgiven", "forgiven: " + s);

  // 12. balances hidden: opened from a reminder, or History's Edit, the loan's own figures show
  await load(true);
  await page.evaluate(() => window.tallyOpen("loan:L1"));
  await wait(300);
  s = await page.evaluate(() => ({ v: $("#sheet .hero .v").textContent, amt: $("#sheet #f-amt").value }));
  ok(s.v === "$360.00" && s.amt === "360.00", "hidden: a reminder's loan sheet shows its figures " + J(s));
  await page.evaluate(() => closeSheet());
  await history();
  await histAct("d1", "tx-open");
  await type("#ed-amt", "410");
  f = await form("#sheet");
  ok(
    /You’d owe Maya \$370\.00 in all/.test(cl(f.text)),
    "hidden: History's Edit shows the loan's figure " + cl(f.text)
  );
  await page.evaluate(() => closeSheet());
  await wait(200);

  // 13. History's opened rows: "● Bank after this"; a transfer: one per account
  await load();
  await history();
  await tap('#app .tx.en[data-v="tr"]');
  s = await page.evaluate(() =>
    [...document.querySelectorAll('#app .txo[data-v="tr"] .fbox')].map(b => [
      b.querySelector(".bcap").textContent,
      b.querySelector(".bval").textContent,
      !!b.querySelector(".bin"),
    ])
  );
  ok(
    J(s.map(b => [cl(b[0]), cl(b[1]), b[2]])) ===
      J([
        ["Bank after this", "$1,280.00", false],
        ["Cash after this", "$260.00", false],
      ]),
    "History's transfer: ● Bank after this | ● Cash after this, nothing under the figures " + J(s)
  );

  // 14. a payment being typed (its amount, account and day) stays while one of the loan's entries is edited; one left as
  // it opened follows the new figures
  const pay = () =>
    page.evaluate(() => ({
      amt: $("#sheet #f-amt").value,
      acc: $('#sheet [data-act="f-acc"][aria-pressed="true"]').dataset.v,
      day: $("#sheet #f-date").dataset.v,
    }));
  const editP1 = async amt => {
    await tap('#sheet .lhist .tx.en[data-v="p1"]');
    await tap('#sheet .txo[data-v="p1"] [data-act="loandraw-edit"]');
    await type("#ed-amt", amt);
    await tap('#sheet2 [data-act="loandraw-save"]');
  };
  await load();
  await page.evaluate(() => loanOpen("L1"));
  await wait(200);
  const first = await pay();
  await editP1("240");
  ok((await pay()).amt === "370.00", "an untouched payment follows the new figure " + J([first, await pay()]));
  await load();
  await page.evaluate(() => loanOpen("L1"));
  await wait(200);
  await type("#sheet #f-amt", "55");
  await tap('#sheet [data-act="f-acc"][data-v="c"]');
  await page.evaluate(() => {
    setDateField($("#sheet #f-date"), "2026-06-16");
    formPreview();
  });
  await editP1("240");
  s = await pay();
  ok(
    first.acc === "b" && J(s) === J({ amt: "55", acc: "c", day: "2026-06-16" }),
    "a typed payment keeps its amount, account and day when an entry is edited " + J(s)
  );
  await tap('#sheet [data-act="loan-pay"]');
  s = await page.evaluate(() => S.txns.filter(t => t.loan === "L1" && t.amount === 55).map(t => [t.account, t.date]));
  ok(J(s) === J([["c", "2026-06-16"]]), "and Record payment records it " + J(s));

  // 15. Delete on an archived entry doesn't offer to archive it; a loan's note that reads as one of Tally's own shows
  await load();
  await page.evaluate(() => {
    entry("p1").archived = true;
    entry("p1").note = "Transfer charge";
    commit();
    loanOpen("L1");
  });
  await wait(200);
  await tap('#sheet .lhist .tx.en[data-v="p1"]');
  ok((await opened()).note === "Transfer charge", "a typed “Transfer charge” is shown " + J(await opened()));
  await tap('#sheet .txo[data-v="p1"] [data-act="loanpay-del"]');
  s = await dialog();
  ok(
    s && J(s.btns.map(b => b.split("|")[0]).sort()) === J(["Cancel", "Delete"]),
    "an archived entry: Delete or Cancel, no Archive " + J(s)
  );
  await choose("Cancel");

  // 16. A due day picked on the loan's card: a message says the new one, as the card shows it; the same day again says nothing
  await load();
  const due = v =>
    page.evaluate(d => {
      $("#snack").innerHTML = "";
      loanOpen("L1");
      datePicker($("#f-due2"));
      dpSet(d);
      return [($("#snack .snack span") || {}).textContent || "", loanInfo(loan("L1")).nextDue || ""];
    }, v);
  s = [await due("2026-07-05"), await due("2026-07-05"), await due("")];
  ok(
    J(s) ===
      J([
        ["Due Sun, Jul 5", "2026-07-05"],
        ["", "2026-07-05"],
        ["No due date", ""],
      ]),
    "a new due day is said, the same one isn't " + J(s)
  );

  ok(!errors.length, "no page errors " + J(errors));
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
