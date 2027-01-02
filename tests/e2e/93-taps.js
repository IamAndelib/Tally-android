// Fingers that do what people's do: a second tap on the same spot lands on nothing new, a tap that leaves the loan's name
// field still does its own part, a finger that stops a rolling list holds nothing, what is held goes when the page is drawn
// anew or the system takes the touch away, the phone turned with a finger down, Back to the top of Home. Real touches,
// Wed, Jun 17, 2026.
const { chromium, appUrl, launchOptions } = require("./harness");
const J = JSON.stringify;
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const entry = (n, day) => ({
  id: "t" + n,
  ts: n,
  date: day,
  type: "expense",
  amount: 5 + (n % 30),
  account: "b",
  cat: "groceries",
  note: "entry " + n,
});
/* two people: a loan's name field then has the other names under it */
const LOANS = new Map([
  ["l", "Rafi"],
  ["m", "Maya"],
]);
const base = () => ({
  v: 9,
  settings: { cur: "USD", lastCheck: "2026-06-17" },
  accounts: [
    { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 9000 },
    { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 100 },
  ],
  txns: [
    ...[...LOANS].map(([loan], i) => ({
      id: loan + "0",
      ts: 1 + i,
      date: "2026-06-01",
      type: "loan",
      dir: "out",
      principal: true,
      amount: 50,
      account: "b",
      loan,
    })),
    ...Array.from({ length: 90 }, (_, i) =>
      entry(i + 10, "2026-0" + (i % 2 ? 5 : 6) + "-" + String((i % 16) + 1).padStart(2, "0"))
    ),
  ],
  loans: [...LOANS].map(([id, person], i) => ({
    id,
    ts: 1 + i,
    kind: "lend",
    person,
    account: "b",
    date: "2026-06-01",
    note: "",
    status: "open",
  })),
  assets: [],
});
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch(launchOptions),
    ctx = await browser.newContext({
      viewport: { width: 393, height: 852 },
      hasTouch: true,
      isMobile: true,
      locale: "en-US",
    }),
    page = await ctx.newPage(),
    errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.goto(appUrl);
  const load = st =>
    page.evaluate(o => {
      BACKTO = null; // an account's form goes back to its sheet
      closeSheet();
      closePop();
      S = migrate(o);
      commit();
    }, st);
  const cdp = await page.context().newCDPSession(page),
    send = (type, ...pts) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const spot = sel =>
    page.evaluate(s => {
      const e = document.querySelector(s);
      if (!e) throw new Error("no " + s);
      e.scrollIntoView({ block: "nearest" });
      const r = e.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2];
    }, sel);
  const tap = async p => {
    await send("touchStart", p);
    await send("touchEnd");
  };
  const twice = async sel => {
    const p = await spot(sel);
    await tap(p);
    await wait(110);
    await tap(p);
    await page.waitForTimeout(500);
  };
  const on = async (screen, then = "") => {
    await load(base());
    await page.evaluate(
      ([s, js]) => {
        V.sel = null;
        V.screen = s;
        render();
        scrollTo(0, 0);
        (0, eval)(js);
      },
      [screen, then]
    );
    await page.waitForTimeout(450);
  };

  /* 1. two taps on one spot */
  await on("settings");
  await twice('[data-act="pick-maincur"]');
  ok(
    J(await page.evaluate(() => [S.settings.cur, !!$("#sheet2").innerHTML])) === J(["USD", true]),
    "Main currency tapped twice: its list is open, nothing picked"
  );
  await on("home", "txSheet(null, 'expense', 'groceries'); $('#f-amt').blur()");
  await twice("#f-date");
  ok(
    J(await page.evaluate(() => [$("#f-date").dataset.v, !!$("#pop").innerHTML])) === J(["2026-06-17", true]),
    "a new entry's date tapped twice: the calendar is open, the day as it was"
  );
  await on("history");
  await twice('[data-act="home"]');
  ok(
    J(await page.evaluate(() => [V.screen, V.anchor])) === J(["home", "2026-06-17"]),
    "the back arrow tapped twice: Home, still on today " + J(await page.evaluate(() => [V.screen, V.anchor]))
  );
  await on("assets", "accOpen('b')");
  await twice('#sheet [data-act="acc-form"]');
  ok(!!(await page.evaluate(() => $("#sheet #f-open"))), "an account's Edit tapped twice: its form is open");
  await on("history");
  await twice('[data-act="sel-start"]');
  ok((await page.evaluate(() => V.sel && V.sel.size)) === 0, "Select tapped twice: nothing is selected yet");
  await on("home", "txSheet(null, 'expense', 'groceries'); calcToggle('f-amt', calcToggleBtn('f-amt'))");
  await twice('.calc [data-v="7"]');
  ok((await page.evaluate(() => CALC && CALC.expr)) === "77", "a key tapped twice still types twice");

  /* 2. held while the page is drawn anew */
  const ghosts = () => page.evaluate(() => document.querySelectorAll("body > .ghost, .placeholder").length);
  await on("assets");
  let p = await spot('.tx[data-drag="acc:b"]');
  await send("touchStart", p);
  await wait(450);
  await send("touchMove", [p[0], p[1] + 20]);
  ok((await ghosts()) === 2, "an account held: lifted");
  await page.evaluate(() => render());
  ok((await ghosts()) === 0, "the page drawn anew under it: put down");
  await send("touchMove", [p[0], p[1] + 60]);
  await send("touchEnd");
  await page.waitForTimeout(300);
  ok((await ghosts()) === 0 && (await page.evaluate(() => LP === null)), "and nothing is left once the finger lifts");
  await page.evaluate(() => S.accounts.map(a => a.id).join()).then(v => ok(v === "b,c", "the order as it was " + v));
  /* drawn anew before it is lifted: nothing lifts */
  p = await spot('.tx[data-drag="acc:b"]');
  await send("touchStart", p);
  await wait(100);
  await page.evaluate(() => render());
  await wait(450);
  ok((await ghosts()) === 0, "drawn anew before it lifts: nothing lifts");
  await send("touchEnd");

  /* 3. a tap that leaves the loan's name field */
  for (const typed of ["", "Rafique"])
    for (const [sel, did] of [
      ['[data-act="pick-date"]', () => !!$("#pop").innerHTML],
      ['[data-act="calc-toggle"]', () => !!CALC],
      ['[data-act="f-acc"][data-v="c"]', () => F.account === "c"],
      ['[data-act="close"]', () => !$("#sheet").innerHTML],
    ]) {
      await on("assets", "loanOpen('l'); loanRename()");
      if (typed) await page.keyboard.type(typed);
      const at = await spot("#sheet " + sel);
      await send("touchStart", at);
      await wait(60);
      await send("touchEnd");
      await page.waitForTimeout(500);
      ok(
        (await page.evaluate(did)) &&
          (await page.evaluate(() => S.loans[0].person)) === (typed || "Rafi") &&
          !(await page.evaluate(() => $("#l-person") || $("#sheet .joinrow"))),
        "the name " + (typed ? "typed" : "left") + ", then a tap on " + sel + ": the tap counts, the name is kept"
      );
    }
  /* the same with a mouse, which is held down a while, and with Tab */
  await on("assets", "loanOpen('l'); loanRename()");
  await page.keyboard.type("Rafique");
  const at = await spot('#sheet [data-act="pick-date"]');
  await wait(900); // no longer a touch
  await page.mouse.move(at[0], at[1]);
  await page.mouse.down();
  await wait(120);
  await page.mouse.up();
  await page.waitForTimeout(400);
  ok(
    J(await page.evaluate(() => [S.loans[0].person, !!$("#pop").innerHTML, !!$("#sheet .lname")])) ===
      J(["Rafique", true, true]),
    "with a mouse too"
  );
  await on("assets", "loanOpen('l'); loanRename()");
  await page.keyboard.type("Rafa");
  await page.keyboard.press("Tab");
  await page.waitForTimeout(300);
  ok(
    J(await page.evaluate(() => [S.loans[0].person, !!$("#sheet .lname")])) === J(["Rafa", true]),
    "with Tab: saved, and the title is back"
  );

  /* 4. Back shows Home from its top */
  await page.setViewportSize({ width: 360, height: 640 });
  for (const s of ["history", "settings", "assets"]) {
    await on(s);
    await page.evaluate(() => scrollTo(0, 1e6));
    await page.evaluate(() => goBack());
    await page.waitForTimeout(200);
    ok(
      J(await page.evaluate(() => [V.screen, scrollY])) === J(["home", 0]),
      "Back from " + s + ", scrolled down: Home's top"
    );
  }
  await page.setViewportSize({ width: 393, height: 852 });

  /* 5. a finger that stops a rolling list */
  await on("history");
  await page.evaluate(() => {
    window.__roll = setInterval(() => scrollBy(0, 6), 16); // it still rolls when the finger lands
  });
  await wait(200);
  await send("touchStart", [200, 500]);
  await page.evaluate(() => clearInterval(window.__roll));
  await wait(650);
  await send("touchEnd");
  ok((await page.evaluate(() => V.sel)) === null, "a finger that stops the list selects nothing");
  await wait(300);
  const still = await page.evaluate(() => {
    const r = [...document.querySelectorAll('.tx[data-act="row-open"]')]
      .map(e => e.getBoundingClientRect())
      .find(r => r.top > innerHeight / 3);
    return [r.left + r.width / 2, r.top + r.height / 2];
  });
  await send("touchStart", still);
  await wait(650);
  await send("touchEnd");
  ok((await page.evaluate(() => V.sel && V.sel.size)) === 1, "on a list at rest, a hold selects the row");

  /* 6. a range drawn on the calendar */
  for (const [how, want] of [
    ["lifted", ["range", "2026-06-08", "2026-06-11", false]],
    ["taken away by the system", ["day", "", "", true]],
    ["joined by a second finger", ["day", "", "", true]],
  ]) {
    await on(
      "home",
      "V.period = 'day'; V.anchor = today(); render(); periodDialog(V); PD.tab = 'range'; pdRender(true)"
    );
    const a = await spot('#pd .dd[data-v="2026-06-08"]'),
      b = await spot('#pd .dd[data-v="2026-06-11"]');
    const painted = () => page.evaluate(() => $("#pd").innerHTML);
    const was = await painted();
    await send("touchStart", a);
    for (let i = 1; i <= 8; i++) {
      await send("touchMove", [a[0] + ((b[0] - a[0]) * i) / 8, a[1] + ((b[1] - a[1]) * i) / 8]);
      await wait(16);
    }
    const drawn = await painted();
    if (how === "lifted") await send("touchEnd");
    else if (/system/.test(how)) await send("touchCancel");
    else {
      await send("touchStart", b, [60, 700]);
      await send("touchEnd");
    }
    await page.waitForTimeout(300);
    const got = await page.evaluate(() => [
      V.period,
      V.period === "range" ? V.rs : "",
      V.period === "range" ? V.re : "",
    ]);
    const up = await page.evaluate(() => !!$("#pd"));
    ok(J([...got, up]) === J(want), "a range drawn, then " + how + ": " + J([...got, up]));
    if (up) ok(drawn !== was && (await painted()) === was, "and the calendar looks as before");
  }

  /* 7. the phone turned */
  await on("assets");
  p = await spot('.tx[data-drag="acc:b"]');
  await send("touchStart", p);
  await wait(60);
  await page.setViewportSize({ width: 852, height: 393 });
  await wait(200);
  await send("touchEnd");
  await page.waitForTimeout(500);
  ok(
    await page.evaluate(() => document.body.classList.contains("land")),
    "turned with a finger on a row: laid out sideways"
  );
  await page.setViewportSize({ width: 393, height: 852 });
  await page.waitForTimeout(300);
  await on("home", "txSheet('t10', 'expense')");
  await page.click('#sheet [data-act="kind"]');
  await page.waitForTimeout(300);
  const menu = await page.evaluate(() => !!$("#pop .hmenu"));
  await page.setViewportSize({ width: 852, height: 393 });
  await page.waitForTimeout(400);
  ok(
    menu && (await page.evaluate(() => !$("#pop").innerHTML && !!$("#sheet").innerHTML)),
    "turned with a menu open: the menu goes, the form stays"
  );

  ok(!errors.length, "no page errors " + J(errors));
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
