// Found by a sweep for bugs of daily use: a charge typed before "Add account" or "Add category" comes back as typed on
// phones that write 12.500; a pasted amount loses the dot of a currency sign ("Rs.500"); a day picked as Today stops
// being called Today after midnight; the charge a deleted account left keeps its Charges part through the form.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};

(async () => {
  const browser = await chromium.launch(launchOptions),
    errors = [];
  const open = async locale => {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale }),
      page = await ctx.newPage();
    page.on("pageerror", e => errors.push(locale + ": " + e.message));
    await page.goto(appUrl);
    await page.evaluate(() => {
      const o = blank();
      S = migrate({
        ...o,
        settings: { ...o.settings, cur: "IDR", lastCheck: today(), backupAsk: today() },
        accounts: [
          { id: "b", name: "Bank", type: "bank", currency: "IDR", opening: 9000000 },
          { id: "c", name: "Cash", type: "cash", currency: "IDR", opening: 100000 },
        ],
      });
      commit();
      V.screen = "home";
      render();
    });
    return { ctx, page };
  };
  const tap = (page, sel) => page.click("#sheet " + sel);
  /* past the moment in which a second tap at the same spot is dropped as a double tap */
  const settle = page => page.waitForTimeout(350);

  // ---- 1. the charge survives Add account and Add category, closed or saved
  for (const [locale, shown] of [
    ["id-ID", "12.500"],
    ["de-DE", "12.500"],
    ["en-US", "12,500"],
    ["fr-CH", null],
  ]) {
    const { ctx, page } = await open(locale);
    for (const [form, add, save] of [
      ["spending", '[data-act="f-acc-new"]', "tx-save"],
      ["category", '[data-act="f-cat-new"]', "tx-save"],
      ["transfer", '[data-act="tr-to-new"]', "tr-save"],
    ]) {
      await page.evaluate(f => {
        S.txns = [];
        commit();
        if (f === "transfer") trSheet();
        else txSheet(null, "expense", "food");
      }, form);
      await page.locator("#f-amt").pressSequentially("250000");
      await page.locator("#sheet .aoadd:visible").click();
      await page.locator("#f-charge").pressSequentially("12500");
      const typed = await page.inputValue("#f-charge");
      if (form === "category") await tap(page, "#f-catchip");
      await tap(page, add);
      await settle(page);
      await tap(page, '[data-act="close"]');
      await settle(page);
      const back = await page.inputValue("#f-charge");
      if (form === "transfer")
        await page.evaluate(() => {
          if (F.from === F.to || !F.to) trPickTo(F.from === "b" ? "c" : "b");
        });
      await tap(page, `[data-act="${save}"]`);
      await settle(page);
      const got = await page.evaluate(() => (S.txns.find(t => t.feeOf) || {}).amount);
      ok(
        back === typed && (!shown || typed === shown) && got === 12500,
        `${locale}, ${form}: the charge comes back as typed and saves 12500: ${typed} → ${back} → ${got}`
      );
    }
    await ctx.close();
  }

  // ---- 2. pasted amounts: a currency sign's own dot is not the decimal point
  for (const [locale, text, want] of [
    ["en-IN", "Rs.500", 500],
    ["en-IN", "Rs. 500", 500],
    ["en-IN", "Rs.1,500", 1500],
    ["en-IN", "Rs. 1,500.00", 1500],
    ["en-IN", "Rs.12.50", 12.5],
    ["en-US", "kr. 500", 500],
    ["en-US", "Fr. 120", 120],
    ["en-US", "Bs. 500", 500],
    ["en-US", ".50", 0.5],
    ["en-US", "$.50", 0.5],
    ["en-US", "12.50 Rs.", 12.5],
    ["pl-PL", "Rs.500", 500],
    ["pl-PL", "Rp.50.000", 50000],
    ["de-DE", "Fr. 1.250,50", 1250.5],
  ]) {
    const { ctx, page } = await open(locale),
      got = await page.evaluate(t => {
        S.accounts[0].currency = "USD";
        txSheet(null, "expense", "food");
        const i = $("#f-amt");
        i.value = t;
        i.setSelectionRange(t.length, t.length);
        i.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" }));
        return [evalAmt(i.value), i.value];
      }, text);
    ok(got[0] === want, `${locale}: pasted "${text}" is ${want}: ${got.join(" from ")}`);
    await ctx.close();
  }

  const { ctx, page } = await open("en-US");
  // ---- 3. Today, picked by hand or an entry's own day, is yesterday once midnight has passed
  const names = await page.evaluate(() => {
    const was = today(),
      R = Date,
      day = 864e5;
    S.txns.push({ id: "t", ts: 1, date: was, type: "expense", amount: 5, account: "b", cat: "food", note: "" });
    commit();
    txSheet("t");
    const before = $("#f-date").textContent;
    window.Date = class extends R {
      constructor(...a) {
        if (a.length) super(...a);
        else super(R.now() + day);
      }
      static now() {
        return R.now() + day;
      }
    };
    catchUpToday();
    const r = { before, after: $("#f-date").textContent, want: shortDay(was), day: $("#f-date").dataset.v === was };
    closeSheet();
    window.Date = R;
    catchUpToday();
    return r;
  });
  ok(
    names.after === names.want && names.after !== names.before && names.day,
    "past midnight an entry's day keeps its date and is no longer called Today: " + JSON.stringify(names)
  );

  // ---- 4. the charge a deleted account left stays in Charges when the form goes through Add account
  await page.evaluate(() => {
    S.txns = [
      {
        id: "g",
        ts: 1,
        date: today(),
        type: "expense",
        amount: 7,
        account: "b",
        cat: "charges",
        note: "Transfer charge",
      },
    ];
    S = migrate(S);
    commit();
    txSheet("g");
  });
  await tap(page, '[data-act="f-acc-new"]');
  await settle(page);
  await tap(page, '[data-act="close"]');
  await settle(page);
  ok(
    (await page.evaluate(() => F.cat)) === "charges" && (await page.isVisible("#f-catchip")),
    "a freed charge is still in Charges after Add account is closed"
  );
  await ctx.close();

  ok(!errors.length, "no page errors: " + JSON.stringify(errors));
  await browser.close();
  process.exitCode = fails ? 1 : 0;
})();
