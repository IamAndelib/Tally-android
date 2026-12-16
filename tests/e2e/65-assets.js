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

  ok(!errors.length, "no page errors: " + J(errors));
  await browser.close();
  process.exitCode = fails ? 1 : 0;
})();
