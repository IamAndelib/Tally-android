// An entry written as the wrong kind (the button in its form's title): spending, money received, a transfer, lent,
// borrowed, paid back or got back. The form follows with what was typed; nothing changes until Save; then each account
// moves by what the form said, charges stay counted, a loan is made, joined, paid or gone, and Undo restores it all.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const J = x => JSON.stringify(x);
const x = (id, ts, type, amount, account, extra) => ({
  id,
  ts,
  date: "2026-06-" + String(ts).padStart(2, "0"),
  type,
  amount,
  account,
  note: "",
  ...extra,
});
const A = (id, name, currency, opening) => ({ id, name, type: "bank", currency, opening });
const L = (id, kind, person, account, day) => ({
  id,
  ts: 1,
  kind,
  person,
  account,
  date: "2026-06-" + day,
  note: "",
  status: "open",
});
const lent = { dir: "out", principal: true },
  borrowed = { dir: "in", principal: true };
const base = {
  v: 8,
  settings: { cur: "USD", lastCheck: "2026-06-17", backupAsk: "2026-06-17", week: 1, clock: "24" },
  accounts: [A("b", "Bank", "USD", 5000), A("c", "Cash", "USD", 1000), A("e", "Euro", "EUR", 500)],
  assets: [],
  loans: [
    L("lm", "borrow", "Maya", "b", "02"),
    L("ls", "lend", "Rafi", "c", "03"),
    L("la", "lend", "Ann", "c", "04"),
    L("lb", "borrow", "Bob", "c", "05"),
    L("lz", "lend", "Zed", "c", "06"),
  ],
  txns: [
    x("dm", 2, "loan", 150, "b", { loan: "lm", ...borrowed }),
    x("ds", 3, "loan", 80, "c", { loan: "ls", ...lent }),
    x("da", 4, "loan", 40, "c", { loan: "la", ...lent, feeId: "daf", due: "2026-06-30", note: "till payday" }),
    x("daf", 4, "loan", 1, "c", { loan: "la", ...lent, feeOf: "da" }),
    x("db", 5, "loan", 70, "c", { loan: "lb", ...borrowed }),
    x("dz", 6, "loan", 20, "c", { loan: "lz", ...lent, onTop: 5 }),
    x("pm", 7, "loan", 50, "b", { loan: "lm", dir: "out", feeId: "pmf" }),
    x("pmf", 7, "expense", 2, "b", { cat: "fees", feeOf: "pm" }),
    x("ps", 8, "loan", 30, "c", { loan: "ls", dir: "in", feeId: "psf" }),
    x("psf", 8, "income", 5, "c", { cat: "otherin", feeOf: "ps" }),
    x("g", 9, "expense", 46, "c", { cat: "food", payee: "Sam", note: "Tickets", feeId: "gf" }),
    x("gf", 9, "expense", 1.5, "c", { cat: "food", feeOf: "g" }),
    x("i", 10, "income", 100, "c", { cat: "income", payee: "Kim" }),
    x("t", 11, "transfer", 60, "b", { to: "c", feeId: "tf" }),
    x("tf", 11, "expense", 1.5, "b", { cat: "fees", feeOf: "t" }),
    x("te", 12, "transfer", 100, "b", { to: "e", toAmount: 92 }),
    x("fx", 13, "adjust", -20, "b", { was: -30 }),
    x("k", 12, "expense", 10, "b", { cat: "food", fromFix: "fx", fixAmt: 10 }),
  ],
};

(async () => {
  const browser = await chromium.launch(launchOptions),
    errors = [];
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "en-US" });
  const page = await ctx.newPage();
  page.setDefaultTimeout(4000);
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  const load = (o = {}) =>
    page.evaluate(
      s => {
        closeSheet();
        closePop();
        $("#snack").innerHTML = "";
        S = migrate(s);
        V.screen = "history";
        HP.period = "all";
        commit();
        window.sort = v =>
          Array.isArray(v)
            ? v.map(sort)
            : v && typeof v === "object"
              ? Object.fromEntries(
                  Object.keys(v)
                    .sort()
                    .map(k => [k, sort(v[k])])
                )
              : v;
        window.data = (s = S) => JSON.stringify(sort({ t: s.txns, l: s.loans, a: s.accounts }));
        window.txt = s => [...document.querySelectorAll(s)].map(e => e.innerText.replace(/\s+/g, " ").trim());
        window.was = data();
        window.b0 = balances();
        window.moved = () => {
          const b = balances(),
            o = {};
          for (const k in b) if (rnd(b[k] - b0[k])) o[k] = rnd(b[k] - b0[k]);
          return o;
        };
      },
      { ...base, ...o }
    );
  const tap = async s => {
    if (!s.startsWith("#snack")) await page.evaluate(() => ($("#snack").innerHTML = "")); // it may lie over a button
    await page.click(s);
    await page.waitForTimeout(40);
  };
  const same = () => page.evaluate(() => data() === was);
  const top = () => page.evaluate(() => ($("#sheet2").innerHTML ? "#sheet2" : "#sheet"));
  const open = id => page.evaluate(id => txSheet(id), id);
  const kinds = async () => {
    await tap((await top()) + ' [data-act="kind"]');
    const r = await page.evaluate(() =>
      [...document.querySelectorAll('#pop [data-act="kind-pick"]')].map(b => b.dataset.v)
    );
    return r.join(" ");
  };
  const pick = async k => {
    if (!(await page.$('#pop [data-act="kind-pick"]'))) await kinds();
    await page.waitForTimeout(400); // a tap where one just closed a layer is dropped
    await tap('#pop [data-v="' + k + '"]');
    await page.waitForTimeout(320); // the form of that kind slides in: a click could aim at a button still on its way
  };
  const save = () => tap("#sheet .efoot .btn:not(.danger)");
  const snack = () => page.evaluate(() => $("#snack").innerText.replace(/\s+/g, " ").trim());
  const hint = () => page.evaluate(() => (txt("#f-kindhint")[0] || "").replace(/\u2060/g, ""));

  // ---- what each entry can be
  await load();
  const offered = {};
  for (const id of ["g", "i", "t", "da", "db", "pm", "ps"]) {
    await open(id);
    offered[id] = await kinds();
    await page.evaluate(() => (closePop(), closeSheet()));
  }
  ok(
    J(offered) ===
      J({
        g: "out in tr lent paid",
        i: "in out tr borrowed got",
        t: "tr out in",
        da: "lent out in borrowed",
        db: "borrowed out in lent",
        pm: "paid out in",
        ps: "got out in",
      }),
    "the kinds offered: " + J(offered)
  );
  const plain = {};
  for (const id of ["dm", "fx"]) {
    await open(id);
    plain[id] = await page.evaluate(() => [!!$('#sheet [data-act="kind"]'), txt("#sheet h2")[0]]);
    await page.evaluate(() => closeSheet());
  }
  ok(
    J(plain) === J({ dm: [false, "Edit entry"], fx: [false, "Edit balance fix"] }),
    "a loan already paid back in part, and a fix, stay what they are: " + J(plain)
  );
  await load({ loans: [], txns: [base.txns[10], base.txns[11]] });
  await open("g");
  ok((await kinds()) === "out in tr lent", "Paid back only with a loan to pay");
  await page.evaluate(() => (closePop(), closeSheet()));

  // ---- the title and the foot
  await load();
  await open("g");
  let r = await page.evaluate(() => {
    const b = $('#sheet [data-act="kind"]'),
      f = [...document.querySelectorAll("#sheet .efoot .btn")].map(e => e.getBoundingClientRect());
    return [
      txt("#sheet h2")[0],
      b.innerText.trim(),
      b.getAttribute("aria-label"),
      f.length,
      f[0].top === f[1].top,
      f[0].height >= 48,
    ];
  });
  ok(
    J(r) === J(["Edit", "Spending", "Kind: Spending, change", 2, true, true]),
    "Edit [Spending], and Delete and Save on one line: " + J(r)
  );

  // ---- every pair: what is filled in, then what it does
  const person = n => () => page.fill("#f-person", n);
  const toAcc = a => () => tap('#sheet [data-act="tr-to"][data-v="' + a + '"]');
  const fromAcc = a => () => tap('#sheet [data-act="tr-from"][data-v="' + a + '"]');
  const cat = c => () => tap('#sheet [data-act="f-cat"][data-v="' + c + '"]');
  const pay = l => () => tap('#sheet [data-act="pay-loan"][data-v="' + l + '"]');
  const all = [
    ["g", "in", cat("income"), { c: 92 }, "Cash +$46.00 · The $1.50 charge stays"],
    ["g", "tr", toAcc("b"), { b: 46 }],
    ["g", "lent", null, {}],
    ["g", "paid", pay("lm"), {}],
    ["i", "out", cat("food"), { c: -200 }, "Cash −$100.00"],
    ["i", "tr", fromAcc("b"), { b: -100 }],
    ["i", "borrowed", null, {}],
    ["i", "got", async () => (await pay("ls")(), await page.fill("#f-amt", "50")), { c: -50 }],
    ["t", "out", cat("food"), { c: -60 }],
    ["t", "in", cat("income"), { b: 60 }, "Cash +$60.00 · The $1.50 charge stays"],
    ["te", "in", cat("income"), { b: 100 }, "Euro +€92.00"],
    ["te", "out", cat("food"), { e: -92 }],
    ["da", "out", cat("food"), {}, "Cash −$41.00 · Ann no longer owes you $41.00"],
    ["da", "in", cat("income"), { c: 80 }, "Cash +$40.00 · Ann no longer owes you $41.00 · The $1.00 charge stays"],
    ["da", "borrowed", null, { c: 80 }, "Ann no longer owes you $41.00 · The $1.00 charge stays"],
    ["db", "out", cat("food"), { c: -140 }, "Cash −$70.00 · You no longer owe Bob $70.00"],
    ["db", "in", cat("income"), {}, "Cash +$70.00 · You no longer owe Bob $70.00"],
    ["db", "lent", null, { c: -140 }, "You no longer owe Bob $70.00"],
    ["pm", "out", cat("food"), {}, "Bank −$52.00 · You owe Maya $150.00 again"],
    ["pm", "in", cat("income"), { b: 100 }, "Bank +$50.00 · You owe Maya $150.00 again · The $2.00 charge stays"],
    ["ps", "in", cat("income"), {}, "Cash +$30.00 · Rafi owes you $80.00 again · The $5.00 extra stays"],
    ["ps", "out", cat("food"), { c: -60 }, "Cash −$30.00 · Rafi owes you $80.00 again · The $5.00 extra stays"],
  ];
  const after = {};
  for (const [id, kind, fill, want, line] of all) {
    await load();
    await open(id);
    await pick(kind);
    const quiet = await same();
    if (fill) await fill();
    const h = await hint();
    await save();
    const o = await page.evaluate(
      ({ id, kind }) => {
        const t = entry(id),
          a = addOnOf(t),
          l = t.type === "loan" && loan(t.loan);
        return {
          moved: moved(),
          kind: kindOf(t) === kind && !$("#sheet").innerHTML,
          keep: data() === data(migrate(JSON.parse(JSON.stringify(S)))),
          t,
          a,
          l,
          left: l && loanInfo(l).left,
          loans: S.loans.length,
          freed: (S.txns.find(t => t.cat === FREE_CHARGE) || {}).note,
          n: S.txns.length,
        };
      },
      { id, kind }
    );
    after[id + kind] = o;
    const first = base.txns.find(t => t.id === id);
    await tap("#snack button");
    const back = await same();
    ok(
      quiet && o.kind && o.keep && back && o.t.ts === first.ts && o.t.date === first.date && J(o.moved) === J(want),
      id + " → " + kind + ": " + J([quiet, o.kind, o.keep, back, o.moved])
    );
    if (line != null) ok(h === line, "said before Save: " + h);
  }
  const g = after;
  ok(
    g.gin.n === 18 && !g.gin.t.feeId && g.gin.t.payee === "Sam",
    "a purchase's charge stays as a charge of its own once it is money received"
  );
  ok(
    g.gin.freed === "Charge" && g.dain.freed === "Transfer charge",
    "named for what it was: " + J([g.gin.freed, g.dain.freed])
  );
  ok(
    g.gtr.a.cat === "fees" && g.gtr.a.amount === 1.5 && g.gtr.t.note === "Tickets · Sam" && !("cat" in g.gtr.t),
    "a transfer keeps the charge as its own, and who was paid in the note: " + J(g.gtr.t)
  );
  ok(
    g.glent.l.person === "Sam" && g.glent.left === 47.5 && g.glent.loans === 6 && g.glent.a.type === "loan",
    "lent: who was paid is who owes it, the charge owed too: " + J([g.glent.l.person, g.glent.left])
  );
  ok(
    g.gpaid.left === 54 && g.gpaid.a.type === "expense",
    "paid back: the loan goes down, the charge on it: " + g.gpaid.left
  );
  ok(g.iborrowed.l.person === "Kim" && g.iborrowed.left === 100, "borrowed from who it came from");
  ok(g.igot.left === 0, "got back: the lending is cleared");
  ok(g.tout.a.amount === 1.5 && g.tout.t.account === "b", "a transfer as spending: from its From, with its charge");
  ok(
    g.tein.t.amount === 92 && g.tein.t.account === "e" && !("toAmount" in g.tein.t),
    "as received: what arrived, into its To"
  );
  ok(
    g.daout.loans === 4 && g.daout.t.payee === "Ann" && g.daout.a.type === "expense" && !("due" in g.daout.t),
    "a lending turned into spending is gone, its charge the purchase's"
  );
  ok(
    g.daborrowed.loans === 5 && g.daborrowed.l.id === "la" && g.daborrowed.l.kind === "borrow",
    "lent ↔ borrowed: the same loan"
  );

  // ---- there and back in the form: nothing lost, nothing changed
  await load();
  await open("g");
  for (const k of ["tr", "in", "lent", "paid", "out"]) await pick(k);
  r = await page.evaluate(() => [
    F.cat,
    $("#f-amt").value,
    $("#f-note").value,
    $("#f-payee").value,
    $("#f-charge").value,
    F.account,
  ]);
  ok(
    J(r) === J(["food", "46.00", "Tickets", "Sam", "1.50", "c"]),
    "through every kind and back: all as it was " + J(r)
  );
  await save();
  ok(await same(), "and saving that changes nothing");
  await load();
  await open("da");
  await pick("out");
  await pick("lent");
  r = await page.evaluate(() => [
    $("#ed-amt").value,
    $("#ed-note").value,
    $("#ed-charge").value,
    $("#ed-due").dataset.v,
  ]);
  ok(J(r) === J(["40.00", "till payday", "1.00", "2026-06-30"]), "a lending there and back: " + J(r));
  await save();
  ok(await same(), "saved: as it was");
  await load();
  await open("te");
  await pick("in");
  await pick("tr");
  await save();
  ok(await same(), "a transfer between two currencies there and back: as it was");

  // ---- several kinds and back: each side of the money stays where it was
  const two = { accounts: base.accounts.slice(0, 2), txns: base.txns.filter(t => t.account !== "e" && t.to !== "e") };
  for (const [id, via, o] of [
    ["g", ["tr", "in", "out"], two], // To fills itself in: that is no account the person picked
    ["t", ["in", "out", "tr"], {}],
    ["t", ["out", "in", "tr"], {}],
    ["te", ["in", "out", "tr"], {}],
    ["te", ["out", "in", "out", "tr"], {}],
    ["i", ["tr", "out", "in"], two],
    ["ps", ["out", "in", "got"], {}],
  ]) {
    await load(o);
    await open(id);
    for (const k of via) await pick(k);
    await save();
    ok(
      (await same()) && (await page.evaluate(() => !$("#sheet").innerHTML)),
      id + " through " + via.join(", ") + ", saved: as it was " + J(await page.evaluate(() => moved()))
    );
  }
  await load();
  await open("t");
  await pick("in");
  await page.fill("#f-amt", "55");
  await pick("tr");
  r = await page.evaluate(() => [F.from, F.to, $("#f-amt").value]);
  ok(J(r) === J(["b", "c", "55"]), "an amount changed on the way goes along, the two sides stay: " + J(r));
  await page.evaluate(() => closeSheet());

  await load();
  await open("t");
  await pick("out");
  await page.evaluate(() => ($("#f-payee").value = "Bob"));
  await page.fill("#f-note", "coffee");
  for (const k of ["tr", "out"]) await pick(k);
  r = await page.evaluate(() => [$("#f-payee").value, $("#f-note").value]);
  ok(J(r) === J(["Bob", "coffee"]), "a payee typed on the way comes back out of the note: " + J(r));
  await page.evaluate(() => closeSheet());

  // ---- a lending's figures count its transfer charge at once
  await load();
  await open("g");
  await pick("lent");
  await page.fill("#f-person", "Lou");
  await save();
  r = await page.evaluate(() => [loanInfo(loan(entry("g").loan)).left, loanEntries(entry("g").loan).length]);
  ok(J(r) === "[47.5,2]", "a new lending has its charge right after Save: " + J(r));

  // ---- there, saved, and back, saved: the same balances
  await load();
  await open("g");
  await pick("tr");
  await toAcc("b")();
  await save();
  await open("g");
  await pick("out");
  await cat("food")();
  await save();
  ok(J(await page.evaluate(() => moved())) === "{}", "saved as a transfer, then as spending again: the same balances");

  // ---- money received as a transfer: what is typed is what arrived, also once it was typed over with the money still
  //      coming from an account in the same currency; turned round, it is what was sent
  const amounts = () =>
    page.evaluate(() => {
      const v = q => /** @type {HTMLInputElement} */ ($(q)).value;
      return [v("#f-amt"), $("#recv-wrap").hidden ? "-" : v("#f-toamt")];
    });
  await load();
  await open("i");
  await pick("tr");
  r = [await amounts()];
  await tap('#sheet [data-act="tr-from"][data-v="b"]');
  await page.fill("#f-amt", "250");
  await tap('#sheet [data-act="tr-from"][data-v="e"]');
  r.push(await amounts());
  ok(
    J(r) ===
      J([
        ["100.00", "-"],
        ["", "250"],
      ]),
    "typed over, then from another currency: that much arrived " + J(r)
  );
  await load();
  await open("i");
  await pick("tr");
  await tap('#sheet [data-act="tr-from"][data-v="b"]');
  await tap('#sheet [data-act="tr-swap"]');
  await page.fill("#f-amt", "250");
  await tap('#sheet [data-act="tr-to"][data-v="e"]');
  r = await amounts();
  ok(J(r) === J(["250", ""]), "turned round: that much was sent, what arrived is asked " + J(r));
  await load();
  await open("i");
  await pick("tr");
  await tap('#sheet [data-act="tr-from"][data-v="b"]');
  await tap('#sheet [data-act="tr-swap"]');
  await tap('#sheet [data-act="tr-swap"]');
  await page.fill("#f-amt", "250");
  await tap('#sheet [data-act="tr-from"][data-v="e"]');
  r = await amounts();
  ok(J(r) === J(["", "250"]), "turned round and back: that much arrived again " + J(r));
  await load();
  await open("i");
  await pick("tr");
  await page.fill("#f-amt", "250");
  await pick("in");
  await pick("tr");
  await tap('#sheet [data-act="tr-from"][data-v="e"]');
  r = await amounts();
  ok(J(r) === J(["", "250"]), "to received and back to a transfer: still what arrived " + J(r));

  // ---- a transfer whose From isn't picked yet: the entry's own account (To) still counts, for the kinds and the next form
  await load();
  await open("i");
  await pick("tr");
  r = await page.evaluate(() => [F.from, F.to, kindsFor(kindId(), kindAcc()).includes("got")]);
  ok(J(r) === J(["", "c", true]), "From not picked: Got back is offered as before " + J(r));
  await page.fill("#f-amt", "150");
  await pick("out");
  r = await page.evaluate(() => [F.account, $("#f-amt").value]);
  ok(J(r) === J(["c", "150"]), "From not picked, then spending: its account, and what was typed " + J(r));
  await load();
  await open("g");
  await pick("tr");
  await tap('#sheet [data-act="tr-swap"]'); // now From is the side not picked
  await pick("lent");
  r = await page.evaluate(() => [F.kind, F.account]);
  ok(J(r) === J(["loanf", "c"]), "spending, a transfer turned round, then lent: its account " + J(r));

  // ---- received on Bank as part of its fix, really a transfer into Bank, and back: Bank gets the same, so it stays part
  const fx = {
    ...base,
    txns: [
      x("r", 10, "income", 100, "b", { cat: "income", fromFix: "fy", fixAmt: 80 }),
      x("fy", 13, "adjust", 20, "b", { was: 100 }),
    ],
  };
  await page.evaluate(s => {
    closeSheet();
    S = migrate(s);
    commit();
    b0 = balances();
  }, fx);
  const part = () =>
    page.evaluate(() => [
      moved(),
      entry("r").type,
      entry("r").fromFix || entry("r").fromFix2,
      entry("r").fixAmt || entry("r").fixAmt2,
      entry("fy").amount,
    ]);
  await open("r");
  await pick("tr");
  await tap('#sheet [data-act="tr-from"][data-v="c"]');
  await save();
  r = await part();
  ok(J(r) === J([{ c: -100 }, "transfer", "fy", 80, 20]), "received to a transfer: still part of the fix " + J(r));
  await open("r");
  await pick("in");
  await tap('#sheet [data-act="f-cat"][data-v="income"]');
  await save();
  r = await part();
  ok(J(r) === J([{}, "income", "fy", 80, 20]), "and back to received " + J(r));

  // ---- every account archived: an entry on one can still become a loan
  await load({ accounts: base.accounts.map(a => ({ ...a, archived: true })) });
  await open("g");
  await pick("lent");
  r = await page.evaluate(() => [F.kind, F.id, F.account, !!$("#sheet #f-person")]);
  ok(
    J(r) === J(["loanf", "g", "c", true]),
    "every account archived: the Lend form, on the entry's own account " + J(r)
  );

  // ---- out of a balance fix, and archived
  await load();
  await open("k");
  await pick("tr");
  await toAcc("c")();
  await save();
  r = await page.evaluate(() => [moved(), entry("fx").amount]);
  ok(J(r) === J([{ c: 10 }, -20]), "part of a fix as spending, part of it as a transfer: " + J(r));
  await load();
  await open("k");
  await pick("lent");
  await person("Lou")();
  r = await hint();
  ok(/Out of the fix · Bank is now \$4,896\.50$/.test(r), "a loan can't be part of a fix: said with the balance: " + r);
  await save();
  r = await page.evaluate(() => [moved(), entry("fx").amount, "was" in entry("fx")]);
  ok(J(r) === J([{ b: -10 }, -30, false]), "and the fix gets it back: " + J(r));
  await load({
    txns: base.txns.map(t =>
      t.id === "k"
        ? { ...t, type: "income", cat: "income", amount: 10 }
        : t.id === "fx"
          ? { ...t, amount: 20, was: 30 }
          : t
    ),
  });
  await page.evaluate(() => {
    S.loans.push({
      id: "lq",
      ts: 1,
      kind: "lend",
      person: "Lou",
      account: "b",
      date: "2026-06-01",
      note: "",
      status: "open",
    });
    S.txns.push({
      id: "dq",
      ts: 1,
      date: "2026-06-01",
      type: "loan",
      amount: 90,
      account: "b",
      note: "",
      loan: "lq",
      dir: "out",
      principal: true,
    });
    commit();
  });
  await open("k");
  await pick("got");
  await pay("lq")();
  await tap('#sheet .aoadds [data-v="extra"]');
  await page.fill("#f-extra", "5");
  r = [await hint()];
  await save();
  r.push(await snack());
  ok(
    /^Out of the fix · Bank is now \$[\d,.]+$/.test(r[0].split(" · ").slice(-2).join(" · ")) && r[1].startsWith(r[0]),
    "the balance said counts the extra: " + J(r)
  );
  await load({ txns: base.txns.map(t => (t.id === "g" || t.id === "gf" ? { ...t, archived: true } : t)) });
  await open("g");
  await pick("lent");
  await save();
  r = await page.evaluate(() => [entry("g").archived, addOnOf(entry("g")).archived]);
  ok(J(r) === J([true, true]), "an archived entry stays archived");

  // ---- refusals, in words
  await load();
  await open("dz");
  await pick("out");
  ok((await snack()) === "Take off the extra first" && (await same()), "an extra on top: " + (await snack()));
  await page.evaluate(() => closeSheet());
  await open("g");
  await pick("paid");
  r = await page.evaluate(() => [txt('#sheet [data-act="pay-loan"]'), txt("#sheet .lbl")[0]]);
  ok(J(r) === J([["Maya · $100.00", "Bob · $70.00"], "Who did you pay back?"]), "asks who, none picked: " + J(r));
  await save();
  ok((await snack()) === "Who did you pay back?" && (await same()), "not saved without: " + (await snack()));
  await pay("lm")();
  await page.fill("#f-amt", "120");
  await save();
  ok((await snack()) === "Only $100.00 is left" && (await same()), "more than is left: " + (await snack()));
  await page.evaluate(() => closeSheet());
  await load({ txns: base.txns.map(t => (t.id === "g" ? { ...t, date: "2026-06-01" } : t)) });
  await open("g");
  await pick("paid");
  await pay("lm")();
  await save();
  ok(
    /^Maya: a payment on .* before the first entry$/.test(await snack()),
    "before the loan was made: " + (await snack())
  );
  await page.evaluate(() => closeSheet());
  await open("g");
  await pick("tr");
  await save();
  ok((await snack()) === "Pick both accounts" && (await same()), "a transfer asks where to");
  await page.evaluate(() => closeSheet());

  await load();
  await open("ps");
  await pick("in");
  await page.evaluate(() => setDateField($("#f-date"), "2026-06-01"));
  await pick("got");
  await save();
  ok(/^Rafi: a payment on .* before the first entry$/.test(await snack()), "nor back to a payment: " + (await snack()));
  await page.evaluate(() => closeSheet());
  await load({ loans: base.loans.map(l => (l.id === "ls" ? { ...l, status: "writeoff" } : l)) });
  await open("ps");
  ok(await page.evaluate(() => !$('#sheet [data-act="kind"]')), "a payment on a loan written off stays one");
  await page.evaluate(() => closeSheet());

  // ---- two accounts: To is the other one; joining a tab that is open
  await load({ accounts: base.accounts.slice(0, 2), txns: base.txns.filter(t => t.account !== "e" && t.to !== "e") });
  await open("g");
  await pick("tr");
  ok((await page.evaluate(() => F.to)) === "b", "with two accounts, To is the other one");
  await page.evaluate(() => closeSheet());
  await load();
  await open("g");
  await pick("lent");
  await person("rafi")();
  await save();
  r = await page.evaluate(() => [entry("g").loan, S.loans.length, loanInfo(loan("ls")).left]);
  ok(J(r) === J(["ls", 5, 97.5]), "a name with an open lending joins it: " + J(r));

  // ---- from the loan's own sheet
  await load();
  await page.evaluate(() => ((V.screen = "assets"), commit(), loanOpen("la"), loanDrawEdit("da")));
  await pick("out");
  ok(
    await page.evaluate(() => !$("#sheet2").innerHTML && F.kind === "tx"),
    "over a loan's sheet: the new form takes its place"
  );
  await cat("food")();
  await save();
  await page.waitForTimeout(80);
  r = await page.evaluate(() => [$("#sheet").innerHTML, !!loan("la")]);
  ok(J(r) === J(["", false]) && /^Saved/.test(await snack()), "the loan is gone, its sheet too: " + (await snack()));
  await load();
  await page.evaluate(() => ((V.screen = "assets"), commit(), loanOpen("ls"), loanDrawEdit("ps")));
  await pick("in");
  await tap('#sheet [data-act="close"]');
  await page.waitForTimeout(80);
  ok((await page.evaluate(() => loanSheetOn("ls"))) && (await same()), "closed: back to the loan, nothing changed");

  // ---- Delete from the form of another kind deletes the entry
  await load();
  await open("pm");
  await pick("out");
  await tap("#sheet .efoot .danger");
  await tap('#pop .btn:has-text("Delete")');
  r = await page.evaluate(() => [!!entry("pm"), !!entry("pmf"), loanInfo(loan("lm")).left, $("#sheet").innerHTML]);
  ok(J(r) === J([false, false, 150, ""]), "Delete: the payment as it is, with its charge: " + J(r));

  // ---- a new account or category on the way keeps the kind
  await load();
  await open("g");
  await pick("in");
  await tap('#sheet [data-act="f-acc-new"]');
  await page.fill("#f-name", "Tin");
  await tap('#sheet [data-act="acc-save"]');
  r = await page.evaluate(() => [F.as, F.type, acc(F.account).name, txt('#sheet [data-act="kind"]')[0]]);
  ok(J(r) === J(["in", "income", "Tin", "Received"]), "a new account on the way: still the kind picked: " + J(r));
  await page.evaluate(() => ((BACKTO = null), closeSheet()));

  // ---- balances hidden; the menu by keyboard and size
  await load();
  await page.evaluate(() => ((S.settings.hide = true), render()));
  await open("g");
  await pick("paid");
  r = await page.evaluate(() => txt('#sheet [data-act="pay-loan"]')[0]);
  ok(r === "Maya · ••••", "balances hidden: what is owed stays hidden: " + r);
  await page.evaluate(() => closeSheet());
  await load();
  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => (document.documentElement.style.fontSize = "24px"));
  await open("g");
  await kinds();
  r = await page.evaluate(() => {
    const m = $("#pop .hmenu").getBoundingClientRect(),
      wide = [...document.querySelectorAll("#pop .hmenu *, #sheet .h *, #sheet .efoot *")].filter(
        e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline"
      );
    return [
      m.left >= 0 && m.right <= innerWidth && m.top >= 0 && m.bottom <= innerHeight,
      [...document.querySelectorAll("#pop .hmi")].every(b => b.offsetHeight >= 48),
      wide.map(e => e.innerText),
    ];
  });
  ok(J(r) === J([true, true, []]), "narrow with large text: the menu, title and foot fit " + J(r));

  await page.evaluate(() => (closePop(), closeSheet()));
  r = await page.evaluate(() => {
    const bad = [];
    for (const [edit, kind] of [
      ["Bearbeiten", "Zurückgezahlt"],
      ["Επεξεργασία", "Επιστροφή"],
      ["Изменить", "Возвращено"],
    ]) {
      txSheet("g");
      $("#sheet .kindh h2").textContent = edit;
      $("#sheet .kindb span").firstChild.textContent = kind;
      const box = $("#sheet .kindh"),
        lines = $("#sheet .kindh h2").getClientRects().length && $("#sheet .kindh h2").offsetHeight;
      if (
        box.scrollWidth > box.clientWidth + 1 ||
        $("#sheet .kindb").scrollWidth > $("#sheet .kindb").clientWidth + 1 ||
        lines > 60
      )
        bad.push([edit, lines]);
    }
    return bad;
  });
  ok(J(r) === "[]", "long words in the title stay whole " + J(r));

  ok(!errors.length, "no page errors " + J(errors));
  await browser.close();
  process.exitCode = fails ? 1 : process.exitCode;
})();
