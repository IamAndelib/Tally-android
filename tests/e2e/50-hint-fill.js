// Filling an amount from its grey hint (calculator.js, hintFill): the account sheet's "Doesn't match?" field shows the
// balance as its hint. A swipe to the right across the empty field (40% of its width or more) fills it with that
// number, the caret at the end, as Gmail's Smart Compose takes its grey text; a short, leftward or vertical drag
// doesn't (the sheet scrolls). An operator typed first (+ − × ÷, on the keypad or the keyboard) starts the sum from
// it. A field with text is left alone; with balances hidden there is no hint, so nothing fills; and on an account
// below zero, − typed first is still a minus sign.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const J = JSON.stringify;

(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({
    viewport: { width: 393, height: 852 },
    locale: "en-US",
    hasTouch: true,
    isMobile: true,
  });
  await ctx.addInitScript(() => {
    window.Android = { getColors: () => null, setBars() {}, setWidget() {}, setReminders() {} };
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, x, y) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  await page.evaluate(() => {
    S = migrate({
      v: 8,
      settings: { cur: "USD", lastCheck: today() },
      accounts: [
        { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 2443 },
        { id: "k", name: "Card", type: "card", currency: "USD", opening: -120.5 },
        { id: "o", name: "Overdrawn", type: "bank", currency: "USD", opening: -120.5 },
      ],
      txns: [],
      loans: [],
      assets: [],
    });
    commit();
    render();
  });
  /* the account's sheet, its field empty; what the field holds, its caret, whether it has the focus */
  const open = async (id = "c") => {
    await page.evaluate(id => {
      closeSheet();
      accOpen(id);
    }, id);
    await page.waitForTimeout(250);
  };
  const field = () =>
    page.evaluate(() => {
      const f = $("#f-actual");
      return {
        value: f.value,
        hint: f.placeholder,
        fill: f.dataset.fill || "",
        caret: f.selectionStart,
        focus: document.activeElement === f,
        preview: $("#fix-prev").textContent,
      };
    });
  const box = () =>
    page.evaluate(() => {
      const r = $("#f-actual").getBoundingClientRect();
      return { x: r.left, y: r.top + r.height / 2, w: r.width };
    });
  /* a drag across the field from 10px in: by the mouse, or a finger */
  const drag = async (dx, dy, how = "mouse") => {
    const b = await box(),
      x = b.x + 10,
      y = b.y;
    if (how === "mouse") {
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let i = 1; i <= 8; i++) await page.mouse.move(x + (dx * b.w * i) / 8, y + (dy * i) / 8);
      await page.mouse.up();
    } else {
      await touch("touchStart", x, y);
      for (let i = 1; i <= 8; i++) await touch("touchMove", x + (dx * b.w * i) / 8, y + (dy * i) / 8);
      await touch("touchEnd");
    }
    await page.waitForTimeout(150);
  };

  // 1. the hint is the balance, as a number the field can take
  await open();
  let f = await field();
  ok(f.hint === "2,443.00" && f.fill === "2443.00" && f.value === "", "the field's hint is the balance " + J(f));

  // 2. a swipe across the grey text fills it, the caret at the end
  await drag(0.6, 0);
  f = await field();
  ok(
    f.value === "2,443.00" && f.focus && f.caret === 8 && f.preview === "Already matches",
    "a swipe to the right fills in the balance, caret at the end " + J(f)
  );
  await open();
  await drag(0.6, 0, "touch");
  f = await field();
  ok(f.value === "2,443.00" && f.focus, "a finger's swipe too " + J(f));

  // 3. what isn't that swipe leaves it empty: short, leftward, vertical
  for (const [dx, dy, what, how] of [
    [0.25, 0, "a short drag", "mouse"],
    [0.25, 0, "a short swipe", "touch"],
    [0.02, 120, "a vertical drag (the sheet's scroll)", "touch"],
    [0.6, 140, "a mostly vertical drag", "touch"],
  ]) {
    await open();
    await drag(dx, dy, how);
    f = await field();
    ok(f.value === "", what + " fills nothing " + J(f));
  }
  await open();
  const b = await box();
  await page.mouse.move(b.x + b.w * 0.8, b.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(b.x + b.w * 0.8 - (b.w * 0.6 * i) / 8, b.y);
  await page.mouse.up();
  ok((await field()).value === "", "a leftward drag fills nothing");

  // 4. a field with text is left alone
  await open();
  await page.fill("#f-actual", "5");
  await drag(0.6, 0);
  ok((await field()).value === "5", "with text in it, a swipe changes nothing");

  // 5. an operator typed first starts from the balance: the phone's keyboard
  for (const [key, shows] of [
    ["-", "2,443.00-"],
    ["+", "2,443.00+"],
    ["*", "2,443.00×"],
    ["/", "2,443.00÷"],
  ]) {
    await open();
    await page.focus("#f-actual");
    await page.keyboard.type(key);
    f = await field();
    ok(f.value === shows && f.caret === shows.length, "the keyboard's " + key + " gives " + shows + " " + J(f));
  }
  await page.keyboard.type("43");
  f = await field();
  ok(
    f.value === "2,443.00÷43" && f.preview === "Removes $2,386.19 as a balance fix.",
    "and goes on from there " + J(f)
  );
  await open();
  await page.focus("#f-actual");
  await page.keyboard.type("-43");
  f = await field();
  ok(f.value === "2,443.00-43" && f.preview === "Removes $43.00 as a balance fix.", "2,443.00 − 43 " + J(f));
  // a digit first types itself
  await open();
  await page.focus("#f-actual");
  await page.keyboard.type("7");
  ok((await field()).value === "7", "a digit first is just the number");

  // 6. the calculator's keypad
  const key = k => page.click('#calc-f-actual [data-act="calc-key"][data-v="' + k + '"]');
  await open();
  await page.click('[data-act="calc-toggle"][data-v="f-actual"]');
  await key("−");
  await key("4");
  await key("3");
  let c = await page.evaluate(() => ({ expr: CALC && CALC.expr, value: $("#f-actual").value }));
  ok(c.expr === "2443.00−43" && c.value === "2,443.00−43", "the keypad's − starts from the balance " + J(c));
  await page.evaluate(() => calcClose("f-actual", calcToggleBtn("f-actual")));
  f = await field();
  ok(f.value === "2,400" && f.preview === "Removes $43.00 as a balance fix.", "= 2,400 " + J(f));
  await open();
  await page.click('[data-act="calc-toggle"][data-v="f-actual"]');
  await page.waitForTimeout(300); // the keypad settles, the field scrolled above it
  await drag(0.6, 0);
  c = await page.evaluate(() => ({ expr: CALC && CALC.expr, value: $("#f-actual").value }));
  ok(c.expr === "2443.00" && c.value === "2,443.00", "a swipe with the keypad open fills its sum " + J(c));
  await page.evaluate(() => calcClose("f-actual", calcToggleBtn("f-actual")));

  // 7. a card's hint is what it owes; below zero, − first is still a minus sign; + starts from the balance
  await open("k");
  f = await field();
  ok(f.hint === "120.50" && f.fill === "120.50", "a card's hint is what it owes " + J(f));
  await open("o");
  f = await field();
  ok(f.hint === "-120.50" && f.fill === "-120.50", "an overdrawn account's hint " + J(f));
  await page.focus("#f-actual");
  await page.keyboard.type("-");
  ok((await field()).value === "-", "the keyboard's − types a minus sign");
  await open("o");
  await page.click('[data-act="calc-toggle"][data-v="f-actual"]');
  await key("−");
  c = await page.evaluate(() => CALC && CALC.expr);
  ok(c === "−", "and the keypad's " + J(c));
  await key("⌫");
  await key("+");
  c = await page.evaluate(() => CALC && CALC.expr);
  ok(c === "−120.50+", "+ starts from −120.50 " + J(c));
  await page.evaluate(() => calcClose("f-actual", calcToggleBtn("f-actual")));

  // 8. balances hidden: no hint, nothing fills
  await page.evaluate(() => {
    S.settings.hide = true;
    PEEK = "";
    commit();
  });
  await open();
  f = await field();
  ok(f.hint === "" && f.fill === "", "hidden balances: no hint " + J(f));
  await drag(0.6, 0);
  ok((await field()).value === "", "a swipe fills nothing");
  await page.focus("#f-actual");
  await page.keyboard.type("+");
  ok((await field()).value === "+", "an operator is just itself");
  // shown for this account (PEEK, core.js: tapping it shows its own figures): the hint, and the fill, are back
  await page.evaluate(() => {
    closeSheet();
    PEEK = "acc:c";
    accOpen("c");
  });
  await page.waitForTimeout(250);
  f = await field();
  ok(f.fill === "2443.00", "tapped open (its own figures shown), the hint fills again " + J(f));

  ok(errors.length === 0, "no page errors " + J(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exitCode = fails ? 1 : 0;
})().catch(e => {
  console.error(e);
  process.exit(1);
});
