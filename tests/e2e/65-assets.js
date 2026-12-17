// Assets by quantity (#60, #72): a quantity, a unit and the price of one beside an asset's worth, kept to 8 decimals and
// read and shown the phone's way; what an odd or damaged save becomes; the form, the list's line and the asset's own
// sheet with its new price; units of the person's own, offered as chips; Undo; hidden balances.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const J = x => JSON.stringify(x);

(async () => {
  const browser = await chromium.launch(launchOptions),
    errors = [];
  const open = async (locale = "en-US") => {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale }),
      page = await ctx.newPage();
    page.on("pageerror", e => errors.push(locale + ": " + e.message));
    await page.goto(appUrl);
    return { ctx, page };
  };

  // ---- 1. reading and writing a quantity or a price: 8 decimals, never "1e-8"
  {
    const { ctx, page } = await open();
    const r = await page.evaluate(() => ({
      eight: [evalAmt("0.00012345", 8), evalAmt("1,234.00000001", 8), evalAmt("0.00012345×2", 8)],
      three: [evalAmt("0.00012345"), evalAmt("12.3456"), evalAmt("-0.0005"), calcEval("10÷3")],
      calc: [calcEval("0.00012345×2", 8), calcEval("10÷3", 8)],
      bad: [evalAmt("abc", 8), evalAmt("", 8), evalAmt("9999999999999", 8)],
      text: [1e-8, 20, -0, 1234.5, 0.1 + 0.2, 123456789.123, 8999999999999.5, -0.025, 1e-12].map(n => numText(n)),
      worth: [assetWorth(20, 109), assetWorth(0.025, 64000), assetWorth(0.00012345, 64000), assetWorth(9e9, 9e9)],
    }));
    ok(J(r.eight) === "[0.00012345,1234.00000001,0.0002469]", "8 decimals are read: " + J(r.eight));
    ok(J(r.three) === J([0, 12.346, 0, 3.333]), "amounts still keep 3: " + J(r.three));
    ok(J(r.calc) === "[0.0002469,3.33333333]", "the calculator at 8: " + J(r.calc));
    ok(J(r.bad) === "[null,null,null]", "not a number, or too big: " + J(r.bad));
    ok(
      J(r.text) === J(["0.00000001", "20", "0", "1234.5", "0.3", "123456789.123", "8999999999999.5", "-0.025", "0"]),
      "a number as plain text: " + J(r.text)
    );
    ok(J(r.worth) === "[2180,1600,7.901,null]", "quantity × price: " + J(r.worth));
    /* a worth split over a quantity is still itself at the next start, however big (a flat in Iranian rial), and a
       figure changed by hand is still noticed */
    const big = await page.evaluate(() => {
      const lost = [],
        one = (qty, value) =>
          migrate({
            ...blank(),
            assets: [{ id: "a", name: "Flat", currency: "IRR", value, qty, price: keepDp(value / qty, 8) }],
          }).assets[0];
      for (const value of [1e3, 1e8, 123456789012, 1e12, 5e12, 8999999999999])
        for (const qty of [3, 7, 85, 700, 0.3, 1234.56789]) {
          if (amtOk(value / qty) == null) continue; // the form says it's too much
          const x = one(qty, value);
          if (x.qty !== qty || x.value !== value) lost.push([qty, value]);
        }
      const off = migrate({
        ...blank(),
        assets: [{ id: "a", name: "Flat", currency: "IRR", value: 1e12 + 1, qty: 100, price: 1e10 }],
      }).assets[0];
      return { lost, off: "qty" in off };
    });
    ok(!big.lost.length, "a big worth split up keeps its quantity at the next start: " + J(big.lost));
    ok(!big.off, "one rial off in a trillion is still noticed");
    await ctx.close();
  }
  for (const [locale, want] of [
    ["en-US", ["20 g", "1,234.5 oz", "0.025 BTC", "3", "0.00000001 BTC", "123,456,789.123 g"]],
    ["de-DE", ["20 g", "1.234,5 oz", "0,025 BTC", "3", "0,00000001 BTC", "123.456.789,123 g"]],
  ]) {
    const { ctx, page } = await open(locale);
    const r = await page.evaluate(() => ({
      figs: [
        [20, "g"],
        [1234.5, "oz"],
        [0.025, "BTC"],
        [3, ""],
        [1e-8, "BTC"],
        [123456789.123, "g"],
      ].map(([qty, unit]) => qtyFig({ qty, unit })),
      none: qtyFig({ value: 5 }),
      price: [
        priceFig(109, "USD") === money(109, "USD"),
        priceFig(0.00001234, "USD"),
        priceFig(1.23456, "JPY"),
        priceFig(2, "XQZ"),
      ],
      back: [1234.5, 0.00012345, 1e-8, 1234567.00000001, 20].map(n => evalAmt(groupDigits(numText(n)), 8) === n),
    }));
    ok(J(r.figs) === J(want.map(x => x.replace(/ (\S+)$/, " $1"))), locale + ": quantities: " + J(r.figs));
    ok(r.none === "", locale + ": none without a quantity");
    ok(
      r.price[0] && /0[.,]00001234/.test(r.price[1]) && /1[.,]23456/.test(r.price[2]) && /2/.test(r.price[3]),
      locale + ": prices show every decimal they have: " + J(r.price)
    );
    ok(r.back.every(Boolean), locale + ": a saved number reopens as itself: " + J(r.back));
    await ctx.close();
  }

  // ---- 2. what a save or a backup holds
  {
    const { ctx, page } = await open();
    const r = await page.evaluate(() => {
      const one = x => {
        const a = migrate({
          ...blank(),
          settings: { ...blank().settings, cur: "USD" },
          assets: [{ id: "g", name: "Gold", i: "diamond", e: "", c: "#c98500", currency: "USD", ...x }],
        }).assets[0];
        return { value: a.value, qty: a.qty, unit: a.unit, price: a.price, asOf: a.asOf, keys: Object.keys(a).length };
      };
      const g = { value: 2180, qty: 20, unit: "g", price: 109, asOf: "2026-05-28" };
      return {
        plain: one({ value: 900 }),
        good: one(g),
        again: JSON.stringify(
          migrate(JSON.parse(JSON.stringify(migrate({ ...blank(), assets: [{ id: "g", ...g }] }))))
        ),
        first: JSON.stringify(migrate({ ...blank(), assets: [{ id: "g", ...g }] })),
        coin: one({ value: 7.901, qty: 0.00012345, unit: "BTC", price: 64000 }),
        /* a worth split into a price that doesn't end (1000 ÷ 3), and a big quantity whose price is cut at 8 decimals */
        third: one({ value: 1000, qty: 3, price: 333.33333333 }),
        many: one({ value: 5000, qty: 123456.789, price: 0.0405 }),
        bad: ["x", 0, -1, 1e400, null, "20"].map(qty => one({ ...g, qty })),
        noPrice: one({ ...g, price: undefined }),
        oddPrice: one({ ...g, price: "109" }),
        differ: one({ ...g, value: 2500 }),
        day: one({ ...g, asOf: "2024-13-40" }),
        tag: one({ ...g, unit: "<b>" }),
        long: one({ ...g, unit: "k".repeat(40) }),
        emoji: one({ ...g, unit: "🪙".repeat(20) }),
        noUnit: one({ ...g, unit: undefined }),
        owed: one({ value: -500 }),
        units: [
          migrate({ ...blank(), settings: { ...blank().settings, hiddenUnits: ["G", "g", 5, "", "BTC"] } }).settings
            .hiddenUnits,
          migrate({ ...blank(), settings: { cur: "USD" } }).settings.hiddenUnits,
        ],
      };
    });
    ok(J(r.plain) === J({ value: 900, keys: 7 }), "an asset without a quantity gets nothing new: " + J(r.plain));
    ok(
      J(r.good) === J({ value: 2180, qty: 20, unit: "g", price: 109, asOf: "2026-05-28", keys: 11 }),
      "a quantity is kept whole: " + J(r.good)
    );
    ok(r.again === r.first, "read again, nothing changes");
    ok(r.coin.qty === 0.00012345 && r.coin.value === 7.901, "a small coin quantity: " + J(r.coin));
    ok(r.third.qty === 3 && r.third.value === 1000, "1000 ÷ 3 keeps its quantity and worth: " + J(r.third));
    ok(
      r.many.value === 5000 && r.many.qty === 123456.789,
      "a price cut at 8 decimals keeps its quantity and worth: " + J(r.many)
    );
    for (const x of [...r.bad, r.noPrice, r.oddPrice])
      ok(
        J(x) === J({ value: 2180, asOf: "2026-05-28", keys: 8 }),
        "a quantity or price that isn't one goes, the worth stays: " + J(x)
      );
    ok(
      r.differ.value === 2500 && r.differ.qty === undefined && r.differ.price === undefined,
      "a worth that isn't quantity × price wins: " + J(r.differ)
    );
    ok(r.day.asOf === undefined && r.day.qty === 20, "an impossible day goes: " + J(r.day));
    ok(
      r.tag.unit === "<b>" &&
        r.long.unit === "k".repeat(12) &&
        r.emoji.unit === "🪙".repeat(6) &&
        r.noUnit.unit === undefined &&
        r.noUnit.qty === 20,
      "units: text, 12 long at most, or none: " + J([r.tag.unit, r.long.unit, r.emoji.unit, r.noUnit])
    );
    ok(r.owed.value === -500, "a worth below zero stays");
    ok(J(r.units) === '[["g","btc"],[]]', "units taken out of the suggestions: " + J(r.units));
    await ctx.close();
  }

  // ---- 3. the form, the list and the asset's own sheet
  const seed = (page, o = {}) =>
    page.evaluate(o => {
      S = migrate({
        ...blank(),
        settings: {
          ...blank().settings,
          cur: "USD",
          lastCheck: today(),
          backupAsk: today(),
          dragTip: true,
          ...o.settings,
        },
        accounts: [{ id: "b", name: "Bank", type: "bank", currency: "USD", opening: 100 }],
        assets: o.assets || [],
      });
      SHOW_HIDDEN = false;
      closeSheet();
      closePop();
      V.screen = "assets";
      commit();
    }, o);
  /* past the moment in which a second tap at the same spot is dropped as a double tap */
  const tap = async (page, sel) => {
    await page.waitForTimeout(350);
    await page.click(sel);
  };
  const sheet = (page, act) => tap(page, `#sheet [data-act="${act}"]`);
  const rowTap = (page, id) => tap(page, `#app [data-act="asset-open"][data-v="${id}"]`);
  const type = async (page, sel, text) => {
    await page.fill(sel, "");
    await page.locator(sel).pressSequentially(text);
  };
  const asset = (page, name) => page.evaluate(n => S.assets.find(x => x.name === n) || null, name);
  const text = (page, sel) => page.evaluate(q => ($(q) || { textContent: "" }).textContent, sel);
  const val = (page, id) => page.evaluate(q => [$(q).value, $(q).placeholder], id);
  const chips = page =>
    page.evaluate(() =>
      $("#f-aunit-sug").hidden ? "" : [...document.querySelectorAll("#f-aunit-sug .chn")].map(c => c.textContent).join()
    );
  const GOLD = {
      id: "g",
      name: "Gold",
      i: "diamond",
      c: "#c98500",
      currency: "USD",
      value: 2180,
      qty: 20,
      unit: "g",
      price: 109,
      asOf: "2026-05-28",
    },
    LAPTOP = { id: "l", name: "Laptop", i: "computer", c: "#4b5fd6", currency: "USD", value: 900 };
  {
    const { ctx, page } = await open(),
      today = await page.evaluate(() => iso(new Date()));
    let r;

    // a new asset with a quantity
    await seed(page);
    await tap(page, '#app [data-act="asset-edit"]');
    ok(
      (await page.$("#f-aval")) && !(await page.$("#f-aqty")),
      "a new asset asks for its worth, the quantity behind its button"
    );
    await page.fill("#f-aname", "Gold");
    await sheet(page, "asset-qty");
    ok((await page.inputValue("#f-aname")) === "Gold", "the name typed stays");
    ok((await text(page, "#f-aprice-l")) === "Price of 1", "the price's label without a unit");
    await type(page, "#f-aqty", "20");
    await type(page, "#f-aunit", "g");
    await type(page, "#f-aprice", "109");
    ok(
      (await text(page, "#f-aprice-l")) === "Price of 1 g",
      "the label follows the unit: " + (await text(page, "#f-aprice-l"))
    );
    ok((await text(page, "#as-prev")) === "Worth $2,180.00", "what it comes to: " + (await text(page, "#as-prev")));
    await sheet(page, "asset-save");
    let a = await asset(page, "Gold");
    ok(
      a.value === 2180 && a.qty === 20 && a.unit === "g" && a.price === 109 && a.asOf === today,
      "saved with its worth and today's day: " + J(a)
    );
    r = await text(page, '#app [data-src="assets"] .tx');
    ok(/Gold20 g\$2,180\.00/.test(r), "its row says how much: " + r);
    ok((await page.evaluate(() => netWorth().USD)) === 2280, "and net worth has it");

    // units of the person's own, as chips
    await tap(page, '#app [data-act="asset-edit"]');
    await page.fill("#f-aname", "Silver");
    await sheet(page, "asset-qty");
    ok((await chips(page)) === "g", "the unit used before is offered: " + (await chips(page)));
    await tap(page, "#f-aunit-sug .nchip-pick");
    ok((await page.inputValue("#f-aunit")) === "g" && (await chips(page)) === "", "picked: filled in, the chip gone");
    ok((await text(page, "#f-aprice-l")) === "Price of 1 g", "and the label has it");
    await page.fill("#f-aunit", "");
    await tap(page, "#f-aunit-sug .nchip-x");
    ok(
      (await chips(page)) === "" && /Removed “g”/.test(await text(page, "#snack")),
      "✕ takes it out of the suggestions"
    );
    ok(J(await page.evaluate(() => S.settings.hiddenUnits)) === '["g"]', "kept in the settings");
    await tap(page, '#snack [data-act="undo"]');
    ok((await chips(page)) === "g" && !!(await page.$("#f-aunit")), "Undo brings it back, the form stays");
    await tap(page, "#f-aunit-sug .nchip-x");
    await type(page, "#f-aqty", "3");
    await type(page, "#f-aunit", "G");
    await sheet(page, "asset-save");
    ok(J(await page.evaluate(() => S.settings.hiddenUnits)) === "[]", "used again, it is offered again");
    await page.evaluate(() => {
      S.assets.push(
        ...["btc", "BTC", "oz", "share", "kg", "m²", "'"].map((unit, n) => ({
          ...S.assets[0],
          id: "n" + n,
          name: "N" + n,
          unit,
        }))
      );
      assetForm();
    });
    await sheet(page, "asset-qty");
    ok((await chips(page)) === "m²,kg,share,oz", "four at most, newest first: " + (await chips(page)));
    await type(page, "#f-aunit", "b");
    ok((await chips(page)) === "BTC", "once whatever its case: " + (await chips(page)));
    await type(page, "#f-aunit", "btc");
    ok((await chips(page)) === "", "gone once typed in full");

    // what can't be saved
    await seed(page);
    await page.evaluate(() => assetForm());
    await page.fill("#f-aname", "Coin");
    await sheet(page, "asset-qty");
    for (const [q, p, want] of [
      ["", "5", "Type how much"],
      ["0", "5", "Type how much"],
      ["-2", "5", "Type how much"],
      ["9000000000", "9000000000", "That’s too much"],
    ]) {
      await type(page, "#f-aqty", q);
      await type(page, "#f-aprice", p);
      await sheet(page, "asset-save");
      const said = await text(page, "#snack");
      ok(
        said === want && (await page.evaluate(() => S.assets.length)) === 0,
        `“${q}” × “${p}”: ${said}, nothing saved`
      );
    }
    await type(page, "#f-aqty", "2");
    await page.fill("#f-aprice", "");
    await sheet(page, "asset-save");
    a = await asset(page, "Coin");
    ok(a.value === 0 && a.qty === 2 && a.price === 0, "no price on a new one: 0, as an empty worth: " + J(a));

    // a quantity given to an asset that has a worth never changes the worth
    await seed(page, { assets: [LAPTOP, GOLD] });
    await page.evaluate(() => assetForm("l"));
    await sheet(page, "asset-qty");
    await type(page, "#f-aqty", "7");
    ok(
      (await val(page, "#f-aprice"))[1] === "128.57142857",
      "the price it comes to, in grey: " + J(await val(page, "#f-aprice"))
    );
    ok((await text(page, "#as-prev")) === "Worth $900.00", "the worth as it was: " + (await text(page, "#as-prev")));
    await sheet(page, "asset-save");
    a = await asset(page, "Laptop");
    ok(
      a.value === 900 && a.qty === 7 && a.price === 128.57142857 && !("asOf" in a) && !("unit" in a),
      "saved: " + J(a)
    );
    await page.evaluate(() => assetForm("l"));
    await page.fill("#f-aname", "Laptops");
    await sheet(page, "asset-save");
    ok((await asset(page, "Laptops")).value === 900, "renamed, still 900");

    // quantity off again
    await page.evaluate(() => assetForm("g"));
    ok(
      (await page.inputValue("#f-aprice")) === "109.00",
      "its price in the form: " + (await page.inputValue("#f-aprice"))
    );
    await sheet(page, "asset-qty");
    ok(
      (await page.inputValue("#f-aval")) === "2,180",
      "Remove quantity: the worth it came to: " + (await page.inputValue("#f-aval"))
    );
    await sheet(page, "asset-qty");
    r = [await page.inputValue("#f-aqty"), await page.inputValue("#f-aunit"), await page.inputValue("#f-aprice")];
    ok(J(r) === '["20","g","109.00"]', "and back on: as it was: " + J(r));
    await sheet(page, "asset-qty");
    await type(page, "#f-aval", "3000");
    await sheet(page, "asset-qty");
    ok(
      J(await val(page, "#f-aprice")) === '["","150.00"]',
      "another worth typed: the price follows it: " + J(await val(page, "#f-aprice"))
    );
    await sheet(page, "asset-qty");
    await type(page, "#f-aval", "2180");
    await sheet(page, "asset-save");
    a = await asset(page, "Gold");
    ok(
      a.value === 2180 && !["qty", "unit", "price"].some(k => k in a) && a.asOf === "2026-05-28",
      "saved without it: " + J(a)
    );
    await tap(page, '#snack [data-act="undo"]');
    ok((await asset(page, "Gold")).qty === 20, "Undo brings the quantity back");

    // a rename or another quantity leaves the price's day; another price doesn't
    await page.evaluate(() => assetForm("g"));
    await page.fill("#f-aname", "Gold 22K");
    await type(page, "#f-aqty", "25");
    await sheet(page, "asset-save");
    a = await asset(page, "Gold 22K");
    ok(a.value === 2725 && a.asOf === "2026-05-28", "more of it at the same price: " + J(a));
    await page.evaluate(() => assetForm("g"));
    await type(page, "#f-aprice", "110");
    await sheet(page, "asset-save");
    a = await asset(page, "Gold 22K");
    ok(a.value === 2750 && a.asOf === today, "another price is today's: " + J(a));

    // its own sheet, and a new price
    await seed(page, { assets: [GOLD, LAPTOP] });
    await rowTap(page, "g");
    r = await text(page, "#sheet .hero");
    ok(
      /^20 g × \$109\.00\$2,180\.00Price from May 28(, 2026)?$/.test(r),
      "the sheet: how much, the worth, the price's day: " + r
    );
    r = await text(page, "#sheet .card");
    ok(/^New price\?What 1 g is worth now/.test(r) && /Update price$/.test(r), "New price?: " + r);
    ok((await val(page, "#f-actual"))[1] === "109.00", "the price now in grey");
    await sheet(page, "asset-price");
    ok(!!(await page.$("#sheet .hero")) && (await asset(page, "Gold")).price === 109, "nothing typed: nothing changes");
    await type(page, "#f-actual", "110");
    await page.press("#f-actual", "Enter");
    a = await asset(page, "Gold");
    ok(
      a.value === 2200 && a.price === 110 && a.asOf === today && !(await page.$("#sheet .hero")),
      "Enter saves it: " + J(a)
    );
    ok((await text(page, "#snack")) === "SavedUndo", "Saved, with Undo: " + (await text(page, "#snack")));
    await tap(page, '#snack [data-act="undo"]');
    a = await asset(page, "Gold");
    ok(a.value === 2180 && a.price === 109 && a.asOf === "2026-05-28", "Undo: the old price and its day: " + J(a));
    await rowTap(page, "l");
    r = (await text(page, "#sheet .hero")) + "|" + (await text(page, "#sheet .card"));
    ok(
      /^Asset · USD\$900\.00\|Worth changed\?What it is worth now.*Update worth$/.test(r),
      "an asset without a quantity: " + r
    );
    await type(page, "#f-actual", "850.50");
    await sheet(page, "asset-price");
    a = await asset(page, "Laptop");
    ok(a.value === 850.5 && a.asOf === today && !("qty" in a), "its new worth: " + J(a));
    // the calculator keeps 8 decimals here
    await rowTap(page, "g");
    await tap(page, '[data-act="calc-toggle"][data-v="f-actual"]');
    for (const k of ["0", ".", "0", "0", "0", "0", "1", "2", "3", "4", "×", "2"])
      await page.click(`#calc-f-actual [data-act="calc-key"][data-v="${k}"]`);
    ok(
      (await text(page, "#cr-f-actual")).endsWith("= 0.00002468"),
      "the keypad shows it: " + (await text(page, "#cr-f-actual"))
    );
    await tap(page, '[data-act="calc-kbd"][data-v="f-actual"]');
    ok(
      (await page.inputValue("#f-actual")) === "0.00002468",
      "and puts it in: " + (await page.inputValue("#f-actual"))
    );
    // Edit and Delete
    await sheet(page, "asset-edit");
    ok(
      (await page.inputValue("#f-aname")) === "Gold" && !(await page.$('#sheet [data-act="asset-del"]')),
      "Edit asset opens the form, without Delete"
    );
    for (const close of ['#sheet [data-act="close"]', "back", "outside"]) {
      await page.evaluate(() => (closeSheet(), (PEEK = "asset:g"), assetOpen("g")));
      await page.waitForTimeout(400);
      if (close === "back") await page.evaluate(() => goBack());
      else if (close === "outside") await page.mouse.click(190, 20);
      else await page.click(close);
      ok(await page.evaluate(() => !$("#sheet").innerHTML && PEEK === ""), "closed: " + close);
    }
    await rowTap(page, "g");
    await sheet(page, "asset-del");
    ok((await asset(page, "Gold")) === null && /^Deleted/.test(await text(page, "#snack")), "Delete, from the sheet");
    await tap(page, '#snack [data-act="undo"]');
    ok((await asset(page, "Gold")).qty === 20, "Undo brings it back whole");

    // a worth below zero
    await page.evaluate(() => assetForm("l"));
    await type(page, "#f-aval", "-500");
    await sheet(page, "asset-save");
    ok((await asset(page, "Laptop")).value === -500, "a worth below zero still saves");

    // names are text, never markup
    await seed(page, { assets: [{ ...GOLD, name: "<i>x</i>", unit: "<b>q</b>" }] });
    await rowTap(page, "g");
    ok(
      (await page.evaluate(
        () => document.querySelectorAll("#app .tx i, #app .tx .s b, #sheet i, #sheet .t b, #sheet .card b").length
      )) === 0 && /<b>q<\/b>/.test(await text(page, "#sheet .hero")),
      "a unit with markup is shown as typed"
    );

    // hidden balances: dots in the list; its own sheet shows its figures until Tally is left
    await seed(page, { assets: [GOLD, LAPTOP], settings: { hide: true } });
    r = await text(page, '#app [data-act="asset-open"][data-v="g"]');
    ok(!/\d/.test(r.replace("22K", "")), "hidden: no figure in the row: " + r);
    await rowTap(page, "g");
    ok(/20 g × \$109\.00/.test(await text(page, "#sheet .hero")), "tapped: its own sheet shows them");
    await page.fill("#f-actual", "115");
    await page.evaluate(() => hideAgain());
    r = (await text(page, "#sheet .hero")) + J(await val(page, "#f-actual"));
    ok(!/20|109|2,180/.test(r) && /115/.test(r), "left and back: hidden, what was typed stays: " + r);
    await page.fill("#f-actual", "");
    await sheet(page, "asset-price");
    ok((await asset(page, "Gold")).price === 109, "nothing typed: nothing changes");
    const was = J(await page.evaluate(() => S.assets));
    await page.evaluate(() => closeSheet());
    await rowTap(page, "g");
    await sheet(page, "asset-edit");
    ok((await page.inputValue("#f-aqty")) === "20", "Edit from there shows them too");
    await page.evaluate(() => hideAgain());
    r = J([await val(page, "#f-aqty"), await val(page, "#f-aprice"), await text(page, "#as-prev")]);
    ok(!/\d/.test(r), "the form hides them when Tally is left: " + r);
    await sheet(page, "asset-save");
    ok(J(await page.evaluate(() => S.assets)) === was, "saved untouched, all stays");
    await page.evaluate(() => assetForm("g"));
    ok(!/\d/.test(J([await val(page, "#f-aqty"), await val(page, "#f-aprice")])), "a hidden form starts empty");
    await page.fill("#f-aqty", "30");
    ok(
      !/\d/.test(J([await val(page, "#f-aprice"), await text(page, "#as-prev")])),
      "another quantity tells nothing of the price"
    );
    await sheet(page, "asset-save");
    a = await asset(page, "Gold");
    ok(
      a.qty === 30 && a.price === 109 && a.value === 3270 && a.asOf === "2026-05-28",
      "only the quantity changed: " + J(a)
    );
    /* a worth typed after the figures left the fields wins over the price they had */
    const before = J(await page.evaluate(() => S.assets));
    await page.evaluate(() => assetForm("g"));
    await sheet(page, "asset-qty");
    await page.fill("#f-aval", "2500");
    await sheet(page, "asset-qty");
    await page.fill("#f-aqty", "10");
    await sheet(page, "asset-save");
    a = await asset(page, "Gold");
    ok(a.value === 2500 && a.qty === 10 && a.price === 250, "hidden: a worth typed is the worth saved: " + J(a));
    await page.evaluate(was => {
      S.assets = JSON.parse(was);
      commit();
    }, before);
    await page.evaluate(() => assetForm("l"));
    await sheet(page, "asset-qty");
    await page.fill("#f-aqty", "2");
    ok(
      !/\d/.test(J([await val(page, "#f-aprice"), await text(page, "#as-prev")])),
      "a quantity on a hidden worth tells nothing"
    );
    await sheet(page, "asset-save");
    a = await asset(page, "Laptop");
    ok(a.value === 900 && a.qty === 2 && a.price === 450, "and keeps the worth: " + J(a));
    await page.evaluate(() => assetForm("g"));
    await sheet(page, "asset-qty");
    ok(!/\d/.test(J(await val(page, "#f-aval"))), "Remove quantity shows no worth");
    await sheet(page, "asset-save");
    a = await asset(page, "Gold");
    ok(a.value === 3270 && !("qty" in a), "and keeps it: " + J(a));
    await ctx.close();
  }
  // a small coin quantity and a tiny price, typed, saved, reopened and saved again, on phones that write 1,234.5 and 1.234,5
  for (const [locale, q, p] of [
    ["en-US", "0.00012345", "0.00001234"],
    ["de-DE", "0,00012345", "0,00001234"],
  ]) {
    const { ctx, page } = await open(locale);
    await seed(page);
    await page.evaluate(() => assetForm());
    await page.fill("#f-aname", "Coin");
    await sheet(page, "asset-qty");
    await type(page, "#f-aqty", q);
    await type(page, "#f-aunit", "BTC");
    await type(page, "#f-aprice", p);
    await sheet(page, "asset-save");
    const a = J(await asset(page, "Coin"));
    ok(/"qty":0.00012345,/.test(a) && /"price":0.00001234[,}]/.test(a), locale + ": kept: " + a);
    const seen = [];
    await page.evaluate(() => assetForm(S.assets[0].id));
    seen.push(await page.inputValue("#f-aqty"), await page.inputValue("#f-aprice"));
    await sheet(page, "asset-save");
    ok(
      J(seen) === J([q, p]) && J(await asset(page, "Coin")) === a,
      locale + ": reopened and saved, the same: " + J(seen)
    );
    /* pasted from an exchange's page */
    await page.evaluate(() => {
      assetForm(S.assets[0].id);
      const i = $("#f-aqty");
      i.value = "0.00054321 BTC";
      i.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" }));
    });
    await sheet(page, "asset-save");
    ok(
      (await asset(page, "Coin")).qty === 0.00054321,
      locale + ": a pasted quantity: " + (await asset(page, "Coin")).qty
    );
    await ctx.close();
  }

  ok(!errors.length, "no page errors: " + J(errors));
  await browser.close();
  process.exitCode = fails ? 1 : 0;
})();
