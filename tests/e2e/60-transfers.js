// The transfer form (1.5.6): what arrived between two currencies is a real amount field (the To account's code, the
// calculator, the phone's separators); Swap swaps both amounts with the accounts; "+ Add account" under From and To
// comes back to the form with the new account picked on that side; a new transfer starts from the last one's From and
// To while they are open; deleting one says both balances change; "+ Add a transfer charge"; the snackbar names the
// charge as a loan payment's does. Old notes Tally wrote itself ("Transfer fee", "Payment fee", in any language) stay
// automatic once the texts say "charge", and an add-on met on its own is named for what it is.
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
const OUT = outDir("60-transfers");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, locale: "en-US" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  const settle = () => page.waitForTimeout(150);
  const y = await page.evaluate(() => addDays(today(), -1));
  const seed = async (extra = {}) => {
    await page.evaluate(
      ([y, extra]) => {
        localStorage.setItem(
          "tally:v1",
          JSON.stringify(
            migrate(
              Object.assign(
                {
                  v: 6,
                  settings: { cur: "USD", clock: "24", lastCheck: y, dragTip: true },
                  accounts: [
                    { id: "a", name: "Cash", type: "cash", currency: "USD", opening: 500 },
                    { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 2000 },
                    { id: "c", name: "Savings", type: "bank", currency: "USD", opening: 1000 },
                    { id: "e", name: "Euro card", type: "bank", currency: "EUR", opening: 300 },
                  ],
                  txns: [],
                },
                extra
              )
            )
          )
        );
      },
      [y, extra]
    );
    await page.reload();
    await settle();
  };
  const act = async (a, v) => {
    await page.click('[data-act="' + a + '"]' + (v ? '[data-v="' + v + '"]' : ""));
    await settle();
  };
  const sact = (a, v) => act(a, v).catch(() => page.click('#sheet [data-act="' + a + '"][data-v="' + v + '"]'));
  const form = () =>
    page.evaluate(() => ({
      from: F && F.from,
      to: F && F.to,
      amt: ($("#f-amt") || {}).value,
      toamt: ($("#f-toamt") || {}).value,
      charge: ($("#f-charge") || {}).value,
      note: ($("#f-note") || {}).value,
      pressedFrom: [...document.querySelectorAll('#sheet [data-act="tr-from"][aria-pressed="true"]')].map(
        b => b.dataset.v
      ),
      pressedTo: [...document.querySelectorAll('#sheet [data-act="tr-to"][aria-pressed="true"]')].map(b => b.dataset.v),
    }));
  const snack = async () => ((await page.textContent("#snack")) || "").replace(/\s+/g, " ").trim();

  // ---- 1. b3: "Amount that arrived" is an amount field like the one above it
  await seed();
  await act("tr-new");
  await page.click('#sheet [data-act="tr-to"][data-v="e"]');
  await settle();
  const rf = await page.evaluate(() => {
    const inp = $("#f-toamt"),
      w = inp && inp.closest(".amtwrap"),
      by = inp && inp.getAttribute("aria-labelledby");
    return {
      shown: !!(inp && inp.offsetParent),
      wrap: !!w,
      cur: w ? w.querySelector(".cur").textContent : "",
      calc: !!$('#sheet [data-act="calc-toggle"][data-v="f-toamt"]'),
      label: by ? ($("#" + by) || {}).textContent : inp && inp.getAttribute("aria-label"),
    };
  });
  ok(
    rf.shown && rf.wrap && rf.cur === "EUR" && rf.calc && /^Amount that arrived in\s*Euro card$/.test(rf.label.trim()),
    "what arrived: an amount field with EUR before it, its calculator, named for the To account " + JSON.stringify(rf)
  );
  await page.click("#f-toamt");
  await page.keyboard.type("1234.5");
  ok(
    (await page.inputValue("#f-toamt")) === "1,234.5",
    "typed with the phone's separators: " + (await page.inputValue("#f-toamt"))
  );
  await page.fill("#f-toamt", "");
  await page.click('[data-act="calc-toggle"][data-v="f-toamt"]');
  for (const k of ["9", "0", "+", "5"]) await page.click('#calc-f-toamt [data-act="calc-key"][data-v="' + k + '"]');
  await page.click('#calc-f-toamt [data-act="calc-kbd"]');
  await settle();
  ok(
    (await page.inputValue("#f-toamt")) === "95",
    "its calculator works it out: " + (await page.inputValue("#f-toamt"))
  );

  // ---- 2. b4: Swap between two currencies swaps both amounts and the accounts
  await page.fill("#f-amt", "110");
  await page.fill("#f-toamt", "100");
  await sact("tr-swap");
  let f = await form();
  ok(
    f.from === "e" && f.to === "a" && f.amt === "100" && f.toamt === "110",
    "swap: Euro card → Cash, 100 sent and 110 arrived " + JSON.stringify(f)
  );
  ok(
    (await page.textContent("#tr-cur")) === "EUR" &&
      (await page.evaluate(() => $("#f-toamt").closest(".amtwrap").querySelector(".cur").textContent)) === "USD",
    "the codes follow: EUR sent, USD arrived"
  );
  await sact("tr-swap");
  f = await form();
  ok(f.from === "a" && f.to === "e" && f.amt === "110" && f.toamt === "100", "swapped back " + JSON.stringify(f));
  /* with a charge: it stays, in the new From's currency */
  await sact("addon-add", "xcharge");
  await page.fill("#f-charge", "2");
  await sact("tr-swap");
  f = await form();
  ok(
    f.charge === "2" && (await page.textContent("#sheet .aocard .aocur")) === "EUR",
    "the charge stays, with the new From's code " + JSON.stringify(f)
  );
  await sact("addon-remove", "xcharge");
  /* the same currency: no arrived field, the amount stays */
  await page.click('#sheet [data-act="tr-from"][data-v="b"]');
  await settle();
  await page.click('#sheet [data-act="tr-to"][data-v="c"]');
  await settle();
  await page.fill("#f-amt", "40");
  await sact("tr-swap");
  f = await form();
  ok(
    f.from === "c" && f.to === "b" && f.amt === "40" && !(await page.isVisible("#f-toamt")),
    "same currency: swapped, the amount kept, no arrived field " + JSON.stringify(f)
  );
  await act("close");

  // ---- 3. d6, d15: "+ Add a transfer charge"; the snackbar names the charge
  await seed();
  await act("tr-new");
  ok(
    (await page.textContent('#sheet [data-act="addon-add"][data-v="xcharge"]')).trim() === "Add a transfer charge",
    "the button: + Add a transfer charge"
  );
  await page.click('#sheet [data-act="tr-from"][data-v="b"]');
  await page.click('#sheet [data-act="tr-to"][data-v="c"]');
  await page.fill("#f-amt", "200");
  await sact("addon-add", "xcharge");
  await page.fill("#f-charge", "1.5");
  await sact("tr-save");
  ok(
    (await snack()).startsWith("Transferred $200.00 to Savings + $1.50 transfer charge"),
    "snackbar: Transferred $200.00 to Savings + $1.50 transfer charge: " + (await snack())
  );
  let st = await page.evaluate(() => ({ n: S.txns.length, b: balances().b, c: balances().c }));
  ok(st.n === 2 && st.b === 1798.5 && st.c === 1200, "saved: the transfer and its charge " + JSON.stringify(st));
  await page.click('#snack [data-act="undo"]');
  await settle();
  st = await page.evaluate(() => ({ n: S.txns.length, b: balances().b, c: balances().c }));
  ok(st.n === 0 && st.b === 2000 && st.c === 1000, "Undo takes the transfer and its charge back " + JSON.stringify(st));
  /* without a charge: as before (after the Undo, no transfer is left to start from) */
  await act("tr-new");
  f = await form();
  ok(f.from === "a" && f.to === "b", "after the Undo: Cash → Bank, as with no transfer " + JSON.stringify(f));
  await page.click('#sheet [data-act="tr-from"][data-v="b"]');
  await page.click('#sheet [data-act="tr-to"][data-v="c"]');
  await page.fill("#f-amt", "20");
  await sact("tr-save");
  ok(
    (await snack()).startsWith("Transferred $20.00 to Savings"),
    "no charge: Transferred $20.00 to Savings: " + (await snack())
  );
  ok(!(await snack()).includes("charge"), "… and no charge named");

  // ---- 4. b6: a new transfer starts from the last one's From and To
  await act("tr-new");
  f = await form();
  ok(
    f.from === "b" && f.to === "c" && f.pressedFrom.join() === "b" && f.pressedTo.join() === "c",
    "a new transfer starts from Bank → Savings, as the last one " + JSON.stringify(f)
  );
  await act("close");
  /* an edit of an older transfer doesn't move it; the newest saved does */
  await act("tr-new");
  await page.click('#sheet [data-act="tr-from"][data-v="c"]');
  await page.click('#sheet [data-act="tr-to"][data-v="a"]');
  await page.fill("#f-amt", "5");
  await sact("tr-save");
  await act("tr-new");
  f = await form();
  ok(f.from === "c" && f.to === "a", "after Savings → Cash, the next starts there " + JSON.stringify(f));
  await act("close");
  /* an archived To falls back to the first other open account; an archived From to the first open one */
  await page.evaluate(() => {
    acc("a").archived = true;
    save();
  });
  await act("tr-new");
  f = await form();
  ok(f.from === "c" && f.to === "b", "To archived: Savings → Bank " + JSON.stringify(f));
  await act("close");
  await page.evaluate(() => {
    acc("a").archived = false;
    acc("c").archived = true;
    save();
  });
  await act("tr-new");
  f = await form();
  ok(
    f.from === "a" && f.to === "b",
    "From archived: Cash (the first open) → Bank (the next, as Cash was its To) " + JSON.stringify(f)
  );
  await act("close");
  /* the last one deleted: the one before it */
  await page.evaluate(() => {
    acc("c").archived = false;
    deleteEntries([S.txns.filter(t => t.type === "transfer").pop().id]);
  });
  await act("tr-new");
  f = await form();
  ok(f.from === "b" && f.to === "c", "the last deleted: the one before it, Bank → Savings " + JSON.stringify(f));
  await act("close");
  /* a notebook without transfers: the first account and the next */
  await seed();
  await act("tr-new");
  f = await form();
  ok(f.from === "a" && f.to === "b", "no transfer yet: Cash → Bank " + JSON.stringify(f));
  await act("close");

  // ---- 5. b5: "+ Add account" under From and under To
  await seed();
  await act("tr-new");
  const adds = await page.evaluate(() =>
    [...document.querySelectorAll("#sheet .chips .addnew")].map(b => [b.dataset.act, b.textContent.trim()])
  );
  ok(
    JSON.stringify(adds) ===
      JSON.stringify([
        ["tr-from-new", "Add account"],
        ["tr-to-new", "Add account"],
      ]),
    "an Add account chip under From and under To " + JSON.stringify(adds)
  );
  await page.click('#sheet [data-act="tr-to"][data-v="e"]');
  await page.fill("#f-amt", "50");
  await page.fill("#f-toamt", "46");
  await sact("addon-add", "xcharge");
  await page.fill("#f-charge", "1");
  await page.fill("#f-note", "rent share");
  await sact("tr-to-new");
  ok(await page.evaluate(() => F.kind === "accf" && !!$("#f-name")), "the account form opens");
  await page.fill("#f-name", "Wallet");
  await sact("acc-save");
  await settle();
  f = await form();
  let nid = await page.evaluate(() => S.accounts.find(a => a.name === "Wallet").id);
  ok(
    f.from === "a" &&
      f.to === nid &&
      f.pressedTo.join() === nid &&
      f.amt === "50" &&
      f.charge === "1" &&
      f.note === "rent share",
    "back on the transfer, Wallet picked as To, the rest as it was " + JSON.stringify(f)
  );
  /* From: the new one picked there, To kept */
  await sact("tr-from-new");
  await page.fill("#f-name", "Coins");
  await sact("acc-save");
  await settle();
  f = await form();
  const cid = await page.evaluate(() => S.accounts.find(a => a.name === "Coins").id);
  ok(f.from === cid && f.to === nid && f.amt === "50", "Coins picked as From, Wallet kept as To " + JSON.stringify(f));
  /* closed without saving: back to the form as it was */
  await sact("tr-to-new");
  await page.click('#sheet [data-act="close"]');
  await settle();
  f = await form();
  ok(
    f.from === cid && f.to === nid && f.amt === "50" && f.charge === "1",
    "closed without saving: the transfer as it was " + JSON.stringify(f)
  );
  /* the arrived amount comes back too */
  await page.click('#sheet [data-act="tr-to"][data-v="e"]');
  await settle();
  await page.fill("#f-toamt", "46");
  await sact("tr-from-new");
  await page.fill("#f-name", "Pocket");
  await sact("acc-save");
  await settle();
  f = await form();
  ok(f.to === "e" && f.toamt === "46", "what arrived comes back with the form " + JSON.stringify(f));
  await sact("tr-save");
  if (await page.isVisible('#pop [data-act="ask-ok"]')) await act("ask-ok"); // Pocket has nothing: Save anyway
  st = await page.evaluate(() =>
    S.txns
      .filter(t => t.type === "transfer")
      .map(t => [acc(t.account).name, acc(t.to).name, t.amount, t.toAmount, t.note])
  );
  ok(
    JSON.stringify(st) === JSON.stringify([["Pocket", "Euro card", 50, 46, "rent share"]]),
    "saved from the new account " + JSON.stringify(st)
  );

  // ---- 6. d4: deleting a transfer says both balances change
  const ask = async ids => {
    await page.evaluate(ids => deleteAsk(ids, () => {}), ids);
    await settle();
    const t = await page.textContent("#pop .dialog p, #pop #cd-x");
    await page.click("#pop .cd-out");
    await settle();
    return t.trim();
  };
  const tr = await page.evaluate(() => S.txns.find(t => t.type === "transfer").id);
  ok((await ask([tr])) === "Deleting changes both accounts’ balances.", "a transfer: both accounts’ balances");
  await page.evaluate(() => {
    S.txns.push({ id: "sp", ts: 1, date: today(), type: "expense", amount: 5, account: "a", cat: "food", note: "" });
  });
  ok((await ask(["sp"])) === "Deleting changes the account balance.", "Spending: the account balance");

  // ---- 7. an edit of a transfer with a charge
  await page.evaluate(id => trSheet(id), tr);
  await settle();
  f = await form();
  ok(
    f.charge === "1.00" && f.toamt === "46.00",
    "the edit opens with its charge and what arrived " + JSON.stringify(f)
  );
  await page.fill("#f-charge", "3");
  await page.fill("#f-toamt", "45");
  await sact("tr-save");
  if (await page.isVisible('#pop [data-act="ask-ok"]')) await act("ask-ok");
  st = await page.evaluate(id => {
    const t = entry(id);
    return [t.toAmount, entry(t.feeId).amount, entry(t.feeId).account];
  }, tr);
  ok(
    JSON.stringify(st) === JSON.stringify([45, 3, st[2]]) && (await snack()).startsWith("Saved"),
    "edited: 45 arrived, charge 3 " + JSON.stringify(st)
  );

  // ---- 8. D1: old notes stay automatic; an add-on met on its own named for what it is
  const words = await page.evaluate(() => ({
    t: T("transfer.feeNote"),
    l: T("loan.feeNote"),
    auto: [
      "Transfer fee",
      "Payment fee",
      "Balance fix",
      "Umbuchungsgebühr",
      "Zahlungsgebühr",
      "Korrektur",
      "转账手续费",
      T("transfer.feeNote"),
      T("loan.feeNote"),
    ].map(autoNote),
    mine: autoNote("Bus fare"),
    swap: [T("transfer.swap"), T("history.swap")],
  }));
  ok(
    words.t === "Transfer charge" && words.l === "Payment charge",
    "the words: Transfer charge, Payment charge " + JSON.stringify(words)
  );
  ok(
    words.auto.every(Boolean) && !words.mine,
    "old notes (English, German, Chinese) and today's stay automatic " + JSON.stringify(words.auto)
  );
  ok(
    words.swap[0] === "Swap from and to" && words.swap[1] === words.swap[0],
    "Swap from and to, both places " + JSON.stringify(words.swap)
  );
  await seed({
    loans: [{ id: "L", kind: "lend", person: "Sam", note: "" }],
    txns: [
      { id: "x1", ts: 1, date: y, type: "transfer", amount: 100, account: "a", to: "b", note: "", feeId: "x1f" },
      {
        id: "x1f",
        ts: 2,
        date: y,
        type: "expense",
        amount: 2,
        account: "a",
        cat: "fees",
        note: "Transfer fee",
        feeOf: "x1",
      },
      { id: "p1", ts: 3, date: y, type: "expense", amount: 40, account: "a", cat: "food", note: "", feeId: "p1f" },
      { id: "p1f", ts: 4, date: y, type: "expense", amount: 1, account: "a", cat: "food", note: "", feeOf: "p1" },
      {
        id: "d1",
        ts: 5,
        date: y,
        type: "loan",
        amount: 300,
        account: "b",
        loan: "L",
        dir: "out",
        principal: true,
        note: "",
      },
      {
        id: "r1",
        ts: 6,
        date: y,
        type: "loan",
        amount: 100,
        account: "b",
        loan: "L",
        dir: "in",
        note: "",
        feeId: "r1f",
      },
      { id: "r1f", ts: 7, date: y, type: "income", amount: 5, account: "b", cat: "otherin", note: "", feeOf: "r1" },
      { id: "x2", ts: 8, date: y, type: "transfer", amount: 10, account: "b", to: "a", note: "", feeId: "x2f" },
      {
        id: "x2f",
        ts: 9,
        date: y,
        type: "expense",
        amount: 1,
        account: "b",
        cat: "fees",
        note: "Umbuchungsgebühr",
        feeOf: "x2",
      },
    ],
  });
  const titles = await page.evaluate(() => ["x1f", "p1f", "r1f", "x2f"].map(id => txTitle(entry(id))));
  ok(
    JSON.stringify(titles) === JSON.stringify(["Transfer charge", "Charge", "Extra", "Transfer charge"]),
    "an add-on on its own: a transfer’s Transfer charge, a purchase’s Charge, a tip Extra; old notes in any language read as today’s word " +
      JSON.stringify(titles)
  );

  // ---- 9. large text: the arrived field fits at 360px
  await page.evaluate(() => {
    document.documentElement.style.fontSize = 16 * 1.3 + "px";
  });
  await act("tr-new");
  await page.click('#sheet [data-act="tr-to"][data-v="e"]');
  await page.fill("#f-amt", "1234567.89");
  await page.fill("#f-toamt", "1134567.89");
  await settle();
  const fit = await page.evaluate(() => {
    const out = [];
    ["#f-amt", "#f-toamt"].forEach(s => {
      const w = $(s).closest(".amtwrap"),
        r = w.getBoundingClientRect();
      if (r.right > innerWidth + 0.5 || r.left < -0.5) out.push(s + " out of the screen");
      [...w.children].forEach(c => {
        const q = c.getBoundingClientRect();
        if (c.offsetParent && (q.right > r.right + 0.5 || q.left < r.left - 0.5))
          out.push(s + " " + c.className + " sticks out");
      });
    });
    return out;
  });
  ok(!fit.length, "at text 1.3 on 360px both amount lines fit " + JSON.stringify(fit));
  await page.screenshot({ path: OUT + "/transfer-two-currencies-large.png" });
  await act("close");

  ok(!errors.length, "no page errors " + JSON.stringify(errors));
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
