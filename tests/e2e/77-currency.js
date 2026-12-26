// An account in the wrong currency put right (its form's currency field): every figure stays, only the currency changes.
// Tally asks once, with the balance before and after; its loans go along, or stop it when they use another account too;
// transfers with other accounts keep both amounts; Undo brings everything back.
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
const base = {
  v: 8,
  settings: { cur: "USD", lastCheck: "2026-06-17", backupAsk: "2026-06-17", week: 1, clock: "24" },
  accounts: [
    A("b", "Bank", "USD", 5000),
    A("c", "Cash", "USD", 100),
    A("e", "Euro", "EUR", 5000),
    A("n", "New", "USD", 0),
  ],
  loans: [
    { id: "l", ts: 1, kind: "lend", person: "Samuel", account: "c", date: "2026-06-02", note: "", status: "open" },
  ],
  assets: [],
  txns: [
    x("g", 1, "expense", 12.5, "c", { cat: "food" }),
    x("d", 2, "loan", 40, "c", { loan: "l", dir: "out", principal: true }),
    x("t", 3, "transfer", 60, "b", { to: "c", feeId: "tf" }),
    x("tf", 3, "expense", 1.5, "b", { cat: "fees", feeOf: "t" }),
    x("te", 4, "transfer", 20, "c", { to: "e", toAmount: 18 }),
    x("i", 5, "income", 9.75, "c", { cat: "income" }),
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
        V.screen = "assets";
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
        window.data = () => JSON.stringify(sort({ t: S.txns, l: S.loans, a: S.accounts, x: S.assets }));
        window.txt = s => [...document.querySelectorAll(s)].map(e => e.innerText.replace(/\s+/g, " ").trim());
        window.was = data();
        window.figs = () => JSON.stringify(sort(balances()));
        window.bal = figs();
      },
      { ...base, ...o }
    );
  const tap = async s => {
    if (!s.startsWith("#snack")) await page.evaluate(() => ($("#snack").innerHTML = "")); // it may lie over a button
    await page.click(s);
    await page.waitForTimeout(60);
  };
  const change = async (id, cur) => {
    await page.evaluate(id => accForm(id), id);
    await tap("#f-cur");
    await tap('#curlist [data-v="' + cur + '"]');
    await page.waitForTimeout(500); // a tap where one just closed the list is dropped
    await tap('#sheet [data-act="acc-save"]');
  };
  const asked = () =>
    page.evaluate(() => ({ t: txt("#pop h3")[0] || "", b: txt("#pop .big")[0] || "", s: txt("#pop .hint")[0] || "" }));
  const yes = () => tap('#pop .btn:has-text("Change")');
  const same = () => page.evaluate(() => data() === was);

  // ---- the question, and what it changes
  await load();
  await change("c", "EUR");
  let r = await asked();
  ok(r.t === "Change Cash to EUR?", "asks once, on Save: " + r.t);
  ok(r.b === "$97.25 → €97.25", "the same figure, the other sign: " + r.b);
  ok(r.s === "5 entries · 1 loan · 2 transfers to check", "one short line: " + r.s);
  ok(await same(), "nothing changed yet");
  await page.evaluate(() => goBack());
  ok((await same()) && (await page.evaluate(() => !!$("#f-name"))), "Back: the form stays, nothing changed");
  await tap('#sheet [data-act="acc-save"]');
  await yes();
  r = await page.evaluate(() => ({
    cur: acc("c").currency,
    bal: figs() === bal,
    loan: [loanInfo(loan("l")).cur, loanInfo(loan("l")).left],
    t: entry("t").toAmount,
    te: entry("te").toAmount,
    main: S.settings.cur,
    keep: JSON.stringify(sort(migrate(JSON.parse(JSON.stringify(S))).txns)) === JSON.stringify(sort(S.txns)),
    amounts: S.txns.map(t => t.amount),
  }));
  ok(r.cur === "EUR" && r.main === "USD", "the account's currency, not the notebook's");
  ok(r.bal, "every balance has the same figure");
  ok(J(r.loan) === J(["EUR", 40]), "its loan goes along: " + J(r.loan));
  ok(r.t === 60 && r.te === 18, "both sides of its transfers are written down: " + J([r.t, r.te]));
  ok(J(r.amounts) === J(base.txns.map(t => t.amount)) && r.keep, "no entry's amount changed, and loading keeps it so");

  // ---- the transfer that now ends in the same currency (20 left, 18 arrived) keeps what arrived when edited
  await page.evaluate(() => trSheet("te"));
  r = await page.evaluate(() => ({
    hid: $("#recv-wrap").hidden,
    to: $("#f-toamt").value,
    prev: txt("#sheet .aoline")[0],
  }));
  ok(!r.hid && r.to === "18.00" && /18\.00/.test(r.prev), "its form shows what arrived: " + J(r));
  await page.fill("#f-note", "at the airport");
  await tap('#sheet [data-act="tr-save"]');
  r = await page.evaluate(() => [entry("te").toAmount, entry("te").note, figs() === bal]);
  ok(J(r) === J([18, "at the airport", true]), "a note saved moves nothing: " + J(r));
  r = await page.evaluate(() => {
    V.screen = "history";
    HP.period = "all";
    commit();
    return $('#app .tx[data-v="te"]').textContent;
  });
  ok(/20\.00/.test(r) && /18\.00/.test(r), "History shows both: " + r);
  await page.evaluate(() => trSheet("t"));
  await page.fill("#f-note", "x");
  await tap('#sheet [data-act="tr-save"]');
  ok(
    await page.evaluate(() => entry("t").toAmount === 60 && figs() === bal),
    "nor does one between two currencies now"
  );
  await page.evaluate(() => trSheet("te"));
  await tap('#sheet [data-act="tr-to"][data-v="n"]');
  ok(await page.evaluate(() => !$("#recv-wrap").hidden), "to an account in another currency, it asks as ever");
  await page.evaluate(() => closeSheet());

  // ---- Undo
  await load();
  await change("c", "EUR");
  await yes();
  await tap("#snack button");
  ok(await same(), "Undo: exactly as it was");

  // ---- a loan that also uses another account stops it
  await load({ txns: [...base.txns, x("p", 6, "loan", 5, "b", { loan: "l", dir: "in" })] });
  await change("c", "EUR");
  r = await page.evaluate(() => ({ t: txt("#pop h3")[0], x: txt("#pop .dlg-x")[0], b: txt("#pop .btn") }));
  ok(
    r.t === "Samuel’s loan also uses Bank" && r.x === "Move that entry first" && J(r.b) === J(["OK"]),
    "a loan on two accounts stops it: " + J(r)
  );
  await page.waitForTimeout(350); // it opens with a small zoom
  r = await page.evaluate(() => {
    const b = $("#pop .btn").getBoundingClientRect(),
      d = $("#pop .dialog").getBoundingClientRect();
    return [Math.round(d.right - b.right), Math.round(b.left - d.left), Math.round(b.height)];
  });
  ok(r[0] < 40 && r[1] > 100 && r[2] >= 48, "OK on the right: " + J(r));
  await tap("#pop .btn");
  ok(
    (await same()) && (await page.evaluate(() => !$("#pop").innerHTML && !!$("#f-name"))),
    "nothing changed, the form stays"
  );

  // ---- yen: the cents stay stored, a charge under a yen too
  await load({
    loans: [],
    txns: [
      x("g", 1, "expense", 12.5, "c", { cat: "food", feeId: "gf" }),
      x("gf", 1, "expense", 0.4, "c", { cat: "food", feeOf: "g" }),
    ],
  });
  await change("c", "JPY");
  r = await asked();
  ok(r.s === "1 entry · cents stay saved", "a currency without cents: " + r.s);
  await yes();
  await page.evaluate(() => txSheet("g"));
  await page.fill("#f-note", "lunch");
  await tap('#sheet [data-act="tx-save"]');
  r = await page.evaluate(() => [entry("g").amount, (entry("gf") || {}).amount, entry("g").note, figs() === bal]);
  ok(J(r) === J([12.5, 0.4, "lunch", true]), "a note saved keeps every cent, and the small charge: " + J(r));
  await change("c", "KWD");
  await yes();
  ok(await page.evaluate(() => figs() === bal && acc("c").currency === "KWD"), "then dinars: the same figures");

  // ---- so little left on a loan that the new currency shows none: said
  await load({
    txns: [
      x("d", 2, "loan", 40, "c", { loan: "l", dir: "out", principal: true }),
      x("p", 6, "loan", 39.7, "c", { loan: "l", dir: "in" }),
    ],
  });
  await change("c", "JPY");
  r = await asked();
  ok(r.s.includes("Samuel’s loan reads as cleared"), "a loan that will read as cleared is named: " + r.s);

  // ---- balances hidden, an unused account, an asset paid from it
  await load();
  await page.evaluate(() => ((S.settings.hide = true), render()));
  await change("c", "EUR");
  r = await asked();
  ok(!/97/.test(r.b) && /••••/.test(r.b), "balances hidden: dots: " + r.b);
  await load();
  await change("n", "EUR");
  r = await page.evaluate(() => [!$("#pop").innerHTML, acc("n").currency]);
  ok(J(r) === J([true, "EUR"]), "an account without entries changes without a question");
  await load({
    assets: [{ id: "a", name: "Ring", type: "gold", currency: "USD", value: 30, asOf: "2026-06-06" }],
    txns: [...base.txns, x("b1", 6, "adjust", -30, "c", { asset: "a", worth: 30, aname: "Ring" })],
  });
  const ring = await page.evaluate(() => JSON.stringify(sort(S.assets)));
  await change("c", "EUR");
  await yes();
  r = await page.evaluate(() => [JSON.stringify(sort(S.assets)), figs() === bal]);
  ok(r[0] === ring && r[1], "an asset bought from it keeps its currency and worth");

  /* bought in dollars for an asset kept in euros: two amounts, still two once both are euros */
  const bought = (asset, t) =>
    load({
      loans: [],
      assets: [asset],
      txns: [x("b1", 6, "adjust", -108, "c", { asset: "a", side: true, aname: "Ring", ...t })],
    });
  const noteOnly = async () => {
    await change("c", "EUR");
    await yes();
    const a = await page.evaluate(() => JSON.stringify(sort(S.assets)));
    await page.evaluate(() => txSheet("b1"));
    await page.fill("#f-note", "gift");
    await tap('#sheet [data-act="trade-save"]');
    return page.evaluate(
      a => [JSON.stringify(sort(S.assets)) === a, entry("b1").worth, entry("b1").memo, figs() === bal],
      a
    );
  };
  await bought(
    { id: "a", name: "Ring", type: "gold", currency: "EUR", value: 100, asOf: "2026-06-06" },
    { worth: 100 }
  );
  r = await noteOnly();
  ok(J(r) === J([true, 100, "gift", true]), "a note on what was bought leaves its worth alone: " + J(r));
  await bought(
    {
      id: "a",
      name: "Ring",
      type: "gold",
      currency: "USD",
      qty: 2,
      unit: "g",
      price: 54,
      value: 108,
      asOf: "2026-06-06",
    },
    { worth: 108, qty: 2, unit: "g", setPrice: 54, wasPrice: 40, wasDay: "2026-06-01" }
  );
  r = await noteOnly();
  ok(J(r) === J([true, 108, "gift", true]), "and the price it set: " + J(r));

  // ---- a loan's small amounts, and a transfer's, in yen
  await load({
    txns: [
      x("d", 2, "loan", 40, "c", { loan: "l", dir: "out", principal: true, feeId: "df", onTop: 0.3 }),
      x("df", 2, "loan", 0.4, "c", { loan: "l", dir: "out", principal: true, feeOf: "d" }),
      x("p", 6, "loan", 0.2, "c", { loan: "l", dir: "in", feeId: "pf" }),
      x("pf", 6, "income", 0.4, "c", { cat: "otherin", feeOf: "p" }),
      x("t", 7, "transfer", 0.4, "b", { to: "c" }),
    ],
  });
  await change("c", "JPY");
  await yes();
  await page.evaluate(() => (window.was2 = JSON.stringify(sort(S.txns.map(t => ({ ...t, note: "" }))))));
  for (const [id, field, act] of [
    ["d", "#ed-note", "loandraw-save"],
    ["p", "#ed-note", "loandraw-save"],
    ["t", "#f-note", "tr-save"],
  ]) {
    await page.evaluate(id => txSheet(id), id);
    await page.fill(field, "n");
    await tap('#sheet [data-act="' + act + '"]');
    r = await page.evaluate(
      id => [entry(id).note, JSON.stringify(sort(S.txns.map(t => ({ ...t, note: "" })))) === was2, figs() === bal],
      id
    );
    ok(J(r) === J(["n", true, true]), id + ": a note saved keeps amounts too small for yen: " + J(r));
    await page.evaluate(() => closeSheet());
  }
  await load({ loans: [], txns: [x("o", 7, "expense", 0.4, "c", { cat: "food" })] });
  await change("c", "JPY");
  await yes();
  await page.evaluate(() => txSheet("o"));
  await tap('#sheet [data-act="kind"]');
  await tap('#pop [data-act="kind-pick"][data-v="lent"]');
  await page.fill("#f-person", "Lou");
  await tap('#sheet [data-act="loan-save"]');
  r = await page.evaluate(() => [entry("o").type, entry("o").amount]);
  ok(J(r) === J(["loan", 0.4]), "an amount too small for yen can still become another kind: " + J(r));
  await page.evaluate(() => closeSheet());
  await load({ loans: [], txns: [x("t", 7, "transfer", 12.5, "b", { to: "c" })] });
  await change("c", "JPY");
  r = await asked();
  ok(r.s.includes("cents stay saved"), "cents that came by transfer count too: " + r.s);

  // ---- trying a change never touches the account
  await load();
  r = await page.evaluate(() => {
    tryChange(() => {
      acc("c").currency = "EUR";
    });
    return data() === was;
  });
  ok(r, "tryChange() tries on copies of the accounts too");

  // ---- narrow, large text
  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => (document.documentElement.style.fontSize = "24px"));
  await change("c", "EUR");
  r = await page.evaluate(() =>
    [...document.querySelectorAll("#pop .dialog, #pop .dialog *")]
      .filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline")
      .map(e => e.className + ":" + e.innerText)
  );
  ok(!r.length && (await asked()).t, "the question fits at 150% on 320 px " + J(r));

  ok(!errors.length, "no page errors " + J(errors));
  await browser.close();
  process.exitCode = fails ? 1 : process.exitCode;
})();
