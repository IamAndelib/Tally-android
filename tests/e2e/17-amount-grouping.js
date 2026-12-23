// Amounts get thousands commas as they are typed, in every amount field; saved numbers are unaffected.
const { chromium, appUrl, launchOptions, outDir, skipFirstUse } = require("./harness");
const OUT = outDir("17-amount-grouping");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const today = () => {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
};

(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({
    viewport: { width: 393, height: 852 },
    deviceScaleFactor: 2,
    locale: "en-CA",
  });
  await ctx.addInitScript(() => {
    window.Android = {
      setReminders() {},
      requestNotifications() {},
      takeActions() {
        return "[]";
      },
      getColors() {
        return null;
      },
      setBars() {},
      saveFile() {},
    };
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const act = (a, v) => page.click(v === undefined ? `[data-act="${a}"]` : `[data-act="${a}"][data-v="${v}"]`);
  const settle = () => page.waitForTimeout(150);
  const state = () => page.evaluate(() => JSON.parse(localStorage.getItem("tally:v1")));
  const seed = async o => {
    await page.evaluate(s => localStorage.setItem("tally:v1", s), JSON.stringify(o));
    await page.reload();
    await settle();
  };
  const typeInto = async (sel, text) => {
    await page.click(sel);
    await page.keyboard.type(text);
  };

  await page.goto(appUrl);

  // ---- 1. groupDigits
  const g = await page.evaluate(() =>
    ["1234567", "1234.5678", "-1500", "12+3456", "", "999", "1,2,3,4", ".5"].map(s => groupDigits(amtCanon(s)))
  );
  ok(
    JSON.stringify(g) === JSON.stringify(["1,234,567", "1,234.5678", "-1,500", "12+3,456", "", "999", "1,234", ".5"]),
    "groupDigits: " + JSON.stringify(g)
  );

  // ---- 2. Balance right now (the user's example)
  await seed({ v: 6, settings: { cur: "CAD" }, accounts: [], txns: [], loans: [], assets: [] });
  await act("acc-form");
  await settle();
  await page.fill("#f-name", "City Bank");
  await typeInto("#f-open", "123986");
  ok(
    (await page.inputValue("#f-open")) === "123,986",
    "Balance right now reads 123,986: " + (await page.inputValue("#f-open"))
  );
  await page.screenshot({ path: OUT + "/account-form.png" });
  await page.click('[data-act="acc-save"]');
  await settle();
  let S = await state();
  ok(S.accounts[0] && S.accounts[0].opening === 123986, "saved opening balance is 123986");
  await skipFirstUse(page);

  // ---- 3. quick add: grouping, the "," key as a decimal point, caret, backspace
  await page.click("#ring .cat");
  await settle();
  await typeInto("#f-amt", "1234567");
  ok((await page.inputValue("#f-amt")) === "1,234,567", "quick add groups: " + (await page.inputValue("#f-amt")));
  // caret after "1,234" → type 0
  await page.evaluate(() => document.getElementById("f-amt").setSelectionRange(5, 5));
  await page.keyboard.type("0");
  const mid = await page.evaluate(() => {
    const i = document.getElementById("f-amt");
    return { v: i.value, c: i.selectionStart };
  });
  ok(
    mid.v === "12,340,567" && mid.c === 6,
    "typing mid-number regroups and keeps the caret after the digit: " + JSON.stringify(mid)
  );
  await page.keyboard.press("Backspace");
  const back = await page.evaluate(() => {
    const i = document.getElementById("f-amt");
    return { v: i.value, c: i.selectionStart };
  });
  ok(back.v === "1,234,567" && back.c === 5, "backspace regroups: " + JSON.stringify(back));
  await page.fill("#f-amt", "");
  await typeInto("#f-amt", "1250,5");
  ok(
    (await page.inputValue("#f-amt")) === "1,250.5",
    "the ',' key becomes the decimal point: " + (await page.inputValue("#f-amt"))
  );
  await page.keyboard.type(",7");
  ok((await page.inputValue("#f-amt")) === "1,250.57", "a second ',' is ignored: " + (await page.inputValue("#f-amt")));
  await page.click('[data-act="tx-save"]');
  await settle();
  S = await state();
  ok(S.txns[0] && S.txns[0].amount === 1250.57, "saved amount 1250.57: " + (S.txns[0] || {}).amount);

  // ---- 4. editing an entry opens grouped
  await seed({
    v: 6,
    settings: { cur: "CAD" },
    accounts: [
      { id: "a", name: "Chequing", type: "bank", currency: "CAD", opening: 50000 },
      { id: "b", name: "bKash", type: "wallet", currency: "BDT", opening: 90000 },
    ],
    txns: [{ id: "t1", ts: 1, type: "expense", amount: 3500, account: "a", cat: "food", date: today(), note: "" }],
    loans: [],
    assets: [],
  });
  await page.evaluate(() => txSheet("t1"));
  await settle();
  ok(
    (await page.inputValue("#f-amt")) === "3,500.00",
    "an existing 3500 opens as 3,500.00: " + (await page.inputValue("#f-amt"))
  );
  await page.click('[data-act="tx-save"]');
  await settle();
  S = await state();
  ok(S.txns[0].amount === 3500, "saving it unchanged keeps 3500");

  // ---- 5. transfer's received amount and fee
  await act("tr-new");
  await settle();
  await page.click('[data-act="tr-to"][data-v="b"]');
  await settle();
  await typeInto("#f-amt", "1000");
  await typeInto("#f-toamt", "86500");
  await page.click('[data-act="addon-add"][data-v="xcharge"]');
  await typeInto("#f-charge", "1500");
  ok(
    (await page.inputValue("#f-amt")) === "1,000" &&
      (await page.inputValue("#f-toamt")) === "86,500" &&
      (await page.inputValue("#f-charge")) === "1,500",
    "transfer amount, received and charge group"
  );
  ok(/86,500/.test(await page.textContent("#sheet")), "preview still reads the grouped amounts");
  await page.click('[data-act="tr-save"]');
  await settle();
  S = await state();
  const tr = S.txns.find(t => t.type === "transfer"),
    fee = S.txns.find(t => t.feeOf);
  ok(
    tr && tr.amount === 1000 && tr.toAmount === 86500 && fee && fee.amount === 1500,
    "transfer saved with raw numbers"
  );

  // ---- 6. asset value
  await act("tab", "assets");
  await settle();
  await page.evaluate(() => assetForm());
  await settle();
  await page.fill("#f-aname", "Laptop");
  await typeInto("#f-aval", "245000");
  ok((await page.inputValue("#f-aval")) === "245,000", "asset value groups");
  await page.click('[data-act="asset-save"]');
  await settle();
  S = await state();
  ok(S.assets[0] && S.assets[0].value === 245000, "asset saved as 245000");

  // ---- 7. calculator: each number is grouped as it is typed, the result lands grouped
  await act("tab", "home");
  await settle();
  await page.click("#ring .cat");
  await settle();
  await page.click('[data-act="calc-toggle"][data-v="f-amt"]');
  for (const k of ["6", "5", "0", "+", "5", "8", "9", "3", "+", "6", "5", "3"])
    await page.click(`.calc [data-act="calc-key"][data-v="${k}"]`);
  ok((await page.textContent("#cm-f-amt")) === "650+5,893+653", "calculator display groups each number as it is typed");
  ok((await page.inputValue("#f-amt")) === "650+5,893+653", "and so does the field behind it");
  /* the caret stays beside the same digit: back four keys, ⌫ takes the 8 (not the comma), then 7 goes in its place */
  await page.evaluate(() => {
    CALC.pos = 6; // 650+58|93+653
    calcMirrorSync("f-amt");
  });
  await page.click('.calc [data-act="calc-key"][data-v="⌫"]');
  ok(
    (await page.textContent("#cm-f-amt")) === "650+593+653",
    "⌫ takes a digit, the grouping follows: " + (await page.textContent("#cm-f-amt"))
  );
  await page.click('.calc [data-act="calc-key"][data-v="7"]');
  await page.click('.calc [data-act="calc-key"][data-v="8"]');
  const shown = await page.evaluate(() => {
    const m = document.getElementById("cm-f-amt");
    return { text: m.textContent, before: m.firstChild.textContent, expr: CALC.expr };
  });
  ok(
    shown.text === "650+57,893+653" && shown.before === "650+57,8" && shown.expr === "650+57893+653",
    "typing in the middle keeps the caret after the typed digit: " + JSON.stringify(shown)
  );
  /* a tap on the display lands in CALC.expr's terms, whatever separators are shown */
  const tapped = await page.evaluate(() => {
    const m = document.getElementById("cm-f-amt"),
      t = m.firstChild,
      r = document.createRange();
    r.setStart(t, 7); // just after "650+57," (the comma itself)
    r.setEnd(t, 8);
    const b = r.getBoundingClientRect();
    calcTapCaret("f-amt", m, b.left + 1, b.top + b.height / 2);
    return CALC.pos;
  });
  ok(tapped === 6, "a tap after the comma puts the caret after 650+57 in the expression: " + tapped);
  await page.evaluate(() => {
    CALC.expr = "650+5893+653"; // back to the sum the rest of this part checks
    CALC.pos = CALC.expr.length;
    calcMirrorSync("f-amt");
  });
  await page.click('#calc-f-amt [data-act="calc-kbd"]');
  await settle();
  ok(
    (await page.inputValue("#f-amt")) === "7,196",
    "calculator result shows as 7,196: " + (await page.inputValue("#f-amt"))
  );
  await page.keyboard.type("0");
  ok(
    (await page.inputValue("#f-amt")) === "71,960",
    "typing after it keeps grouping: " + (await page.inputValue("#f-amt"))
  );

  /* the phone's own separators: German groups with "." and has "," as the decimal point; Indian English groups lakhs */
  for (const [locale, keys, want] of [
    ["de-DE", ["1", "2", "5", "0", ".", "5", "+", "3", "0", "0"], "1.250,5+300"],
    ["en-IN", ["1", "2", "5", "0", "0", "0", "0", "×", "2"], "12,50,000×2"],
  ]) {
    const c2 = await browser.newContext({ viewport: { width: 393, height: 852 }, locale });
    const p2 = await c2.newPage();
    p2.on("pageerror", e => errors.push(e.message));
    await p2.goto(appUrl);
    await p2.evaluate(() => {
      S = blank();
      S.settings.cur = "EUR";
      S.settings.lastCheck = today();
      S.accounts.push({ id: "a", name: "Bank", type: "bank", currency: "EUR", opening: 1, archived: false });
      save();
      render();
      txSheet(null, "expense", "food");
    });
    await p2.click('[data-act="calc-toggle"][data-v="f-amt"]');
    for (const k of keys) await p2.click(`.calc [data-act="calc-key"][data-v="${k}"]`);
    ok(
      (await p2.textContent("#cm-f-amt")) === want,
      locale + ": the keypad shows " + want + ": " + (await p2.textContent("#cm-f-amt"))
    );
    await c2.close();
  }

  ok(errors.length === 0, "no page errors: " + JSON.stringify(errors));
  await browser.close();
  process.exitCode = fails ? 1 : 0;
})();
