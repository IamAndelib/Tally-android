// "+ Add account" after the account chips of every form that picks one (Lend, Borrow, Buy, Sell, a new asset), as the
// entry form and Transfer have: the new account's form, then back to the form with all that was typed, opened and scrolled
// to, the new account picked. And "(archived)" on an account that is only offered because the entry is on it.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const J = x => JSON.stringify(x);

(async () => {
  const browser = await chromium.launch(launchOptions),
    errors = [],
    ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "en-US" }),
    page = await ctx.newPage();
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  await page.evaluate(() => {
    window.seed = () => {
      BACKTO = null;
      closeSheet();
      closePop();
      hideSnack();
      const d = blank();
      S = migrate({
        ...d,
        settings: { ...d.settings, cur: "USD", lastCheck: today(), backupAsk: today() },
        accounts: [
          { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 5000 },
          { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 800 },
          { id: "old", name: "Old", type: "bank", currency: "USD", opening: 0, archived: true },
        ],
        assets: [{ id: "g", name: "Gold", currency: "USD", qty: 4, unit: "g", price: 80, value: 320, asOf: today() }],
        loans: [{ id: "l1", kind: "lend", person: "Rafi", note: "", status: "open" }],
        txns: [
          {
            id: "d1",
            ts: 1,
            date: addDays(today(), -9),
            type: "loan",
            dir: "out",
            principal: true,
            loan: "l1",
            amount: 60,
            account: "old",
          },
          {
            id: "e1",
            ts: 2,
            date: addDays(today(), -9),
            type: "expense",
            cat: "food",
            amount: 6,
            account: "old",
            note: "",
          },
        ],
      });
      V.screen = "home";
      commit();
    };
  });
  const wait = (n = 340) => page.waitForTimeout(n),
    click = async s => {
      await page.click(s);
      await wait();
    },
    /* what a form holds: every field, the picked account, its open cards and switches */
    held = () =>
      page.evaluate(() => ({
        title: $("#sheet h2").textContent,
        fields: [...document.querySelectorAll("#sheet input")].map(x => x.id + "=" + x.value),
        dates: [...document.querySelectorAll("#sheet .datebtn, #sheet [data-v][id^=f-d]")].map(
          x => x.id + "=" + x.dataset.v
        ),
        on: [...document.querySelectorAll('#sheet [role="switch"]')].map(x => x.getAttribute("aria-checked")),
        kind: F.kind,
      })),
    picked = () =>
      page.evaluate(() => {
        const l = [...document.querySelectorAll('#sheet .acchip[aria-pressed="true"]')].map(x => x.textContent),
          chips = [...document.querySelectorAll("#sheet .acchip")].map(x => x.textContent);
        return { on: l, last: chips.pop(), add: !!$("#sheet .acchip + .addnew") };
      });
  const add = '#sheet .chip.addnew[data-act$="acc-new"]';

  /* [what, how it opens, what is typed (selector → text), taps before] */
  for (const [name, open, typed, taps] of [
    [
      "Lend",
      () => loanForm("lend"),
      { "#f-person": "Zed", "#f-amt": "12.50", "#f-note": "tools" },
      ['#sheet [data-act="ao-add"]'],
    ],
    ["Borrow", () => loanForm("borrow"), { "#f-person": "Kim", "#f-amt": "40", "#f-note": "rent" }, []],
    ["Buy", () => (assetOpen("g"), tradeFrom(true)), { "#f-qty": "2", "#f-amt": "150", "#f-note": "ring" }, []],
    ["Sell", () => (assetOpen("g"), tradeFrom(false)), { "#f-qty": "1", "#f-amt": "90", "#f-note": "" }, []],
  ]) {
    await page.evaluate(() => seed());
    await page.evaluate(open);
    await wait(120);
    for (const t of taps) if (await page.$(t)) await page.click(t);
    for (const s in typed) await page.fill(s, typed[s]);
    await page.evaluate(() => document.activeElement.blur());
    if (!(await page.$(add))) {
      ok(false, name + ": has + Add account after its accounts");
      continue;
    }
    const was = await held(),
      p0 = await picked();
    await click(add);
    const there = await page.evaluate(() => F.kind);
    await click('#sheet [data-act="close"]');
    const shut = await held(),
      p1 = await picked();
    ok(
      there === "accf" && J(shut) === J(was) && J(p1) === J(p0),
      name + ": + and closed: the form as it was " + J([shut, p1])
    );
    await click(add);
    await page.fill("#f-name", "Wallet");
    await click('#sheet [data-act="acc-save"]');
    const back = await held(),
      p2 = await picked();
    ok(
      J(back) === J(was) && J(p2.on) === J(["Wallet"]) && p2.last === "Wallet" && p2.add,
      name + ": + and saved: all that was typed, the new account picked " + J([back, p2])
    );
    const n = await page.evaluate(() => S.txns.length);
    await page.evaluate(() => $("#sheet .p").querySelector('[data-act$="-save"]').click());
    await wait();
    if (await page.$('#pop [data-act="ask-ok"]')) await click('#pop [data-act="ask-ok"]'); // the new account goes below zero
    const e = await page.evaluate(k => S.txns.slice(k).map(t => (acc(t.account) || {}).name), n);
    ok(e.length && e.every(x => x === "Wallet"), name + ": saved on the new account " + J(e));
  }

  // a new asset's Paid from
  await page.evaluate(() => seed());
  await page.evaluate(() => assetForm());
  await wait(120);
  await page.fill("#f-aname", "Silver");
  await page.fill("#f-aval", "120");
  if (await page.$(add)) {
    const was = await held();
    await click(add);
    await click('#sheet [data-act="close"]');
    let r = await page.evaluate(() => [
      F.kind,
      F.paid,
      $('#sheet [data-act="as-paid"][data-v=""]').getAttribute("aria-pressed"),
    ]);
    ok(
      J(r) === J(["assetf", "", "true"]) && J(await held()) === J(was),
      "a new asset: + and closed: Already mine still picked " + J(r)
    );
    await click(add);
    await page.fill("#f-name", "Wallet");
    await click('#sheet [data-act="acc-save"]');
    r = [
      await picked(),
      await page.evaluate(() => [!$("#as-paidbox").hidden, $("#f-aname").value, $("#f-aval").value]),
    ];
    ok(
      J(r[0].on) === J(["Wallet"]) && J(r[1]) === J([true, "Silver", "120"]),
      "a new asset: + and saved: paid from the new account " + J(r)
    );
    await click('#sheet [data-act="asset-save"]');
    if (await page.$('#pop [data-act="ask-ok"]')) await click('#pop [data-act="ask-ok"]');
    r = await page.evaluate(() => {
      const x = S.assets.find(a => a.name === "Silver"),
        t = x && S.txns.find(e => e.asset === x.id);
      return t && [acc(t.account).name, t.amount];
    });
    ok(J(r) === J(["Wallet", -120]), "a new asset: bought from it " + J(r));
  } else ok(false, "a new asset: has + Add account in Paid from");

  // a buy left for a new account still leads back to the asset it came from
  await page.evaluate(() => seed());
  await page.evaluate(() => (assetOpen("g"), tradeFrom(true)));
  await wait(120);
  if (await page.$(add)) {
    await click(add);
    await click('#sheet [data-act="close"]');
    await click('#sheet [data-act="close"]');
    const r = await page.evaluate(() => F && F.kind + ":" + F.id);
    ok(r === "asset:g", "Buy, + closed, Buy closed: the asset's own sheet " + J(r));
    await page.evaluate(() => tradeFrom(true));
    await wait();
    /* its sum: a keypad left open is worked out first, as when any form is left */
    await page.click('#sheet [data-act="calc-toggle"]');
    await page.evaluate(() => {
      for (const k of ["2", "+", "3"]) {
        const b = [...document.querySelectorAll("#sheet .calc button")].find(
          x => x.dataset.v === k || x.textContent.trim() === k
        );
        b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
        b.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
        b.click();
      }
    });
    await wait(120);
    await page.evaluate(s => $(s).click(), add);
    await wait();
    await click('#sheet [data-act="close"]');
    const v = await page.evaluate(() => [
      F && F.kind,
      !CALC,
      [...document.querySelectorAll("#sheet input")].map(x => x.value).filter(Boolean),
    ]);
    ok(v[0] === "trade" && v[1] && v[2].includes("5"), "the keypad was open: its sum is worked out and kept " + J(v));
  }

  // ---- "(archived)" on an account that isn't in use any more
  const chips = open =>
    page
      .evaluate(open)
      .then(() =>
        page.evaluate(() => [...document.querySelectorAll("#sheet .acchip, #sheet2 .acchip")].map(x => x.textContent))
      );
  await page.evaluate(() => seed());
  let r = await chips(() => txSheet("e1"));
  ok(
    J(r) === J(["Bank", "Cash", "Old (archived)"]),
    "editing an entry on an archived account: its chip says so " + J(r)
  );
  await page.evaluate(() => closeSheet());
  r = await chips(() => (loanOpen("l1"), loanDrawEdit("d1")));
  ok(r.includes("Old (archived)") && !r.includes("Old"), "a loan's entry too " + J(r));

  // ---- an account made on its own can be undone; the first one, or one made for a form, not
  await page.evaluate(() => (closeSheet(), seed()));
  await page.evaluate(() => accForm());
  await page.fill("#f-name", "Trip");
  await page.click('#sheet [data-act="acc-save"]');
  await wait();
  r = await page.evaluate(() => [S.accounts.length, $("#snack").textContent, !!$('#snack [data-act="undo"]')]);
  ok(r[0] === 4 && r[1].includes("Trip added") && r[2], "a new account: “Trip added” with Undo " + J(r));
  if (r[2]) {
    await click('#snack [data-act="undo"]');
    ok((await page.evaluate(() => S.accounts.length)) === 3, "Undo: it is gone again");
  }
  await page.evaluate(() => (seed(), txSheet(null, "expense", "food")));
  await wait();
  await click(add);
  await page.fill("#f-name", "Trip");
  await click('#sheet [data-act="acc-save"]');
  ok(
    await page.evaluate(() => F.kind === "tx" && !$('#snack [data-act="undo"]')),
    "one made for an entry has none: the entry is on it"
  );
  await page.evaluate(() => (closeSheet(), seed(), catForm(null, "out")));
  await page.fill("#f-cname", "Books");
  await page.click('#sheet [data-act="cat-save"]');
  await wait();
  r = await page.evaluate(() => [
    S.cats.some(c => c.name === "Books"),
    $("#snack").textContent,
    !!$('#snack [data-act="undo"]'),
  ]);
  ok(r[0] && r[1].includes("Books added") && r[2], "a new category: “Books added” with Undo " + J(r));
  if (r[2]) {
    await click('#snack [data-act="undo"]');
    ok(await page.evaluate(() => !S.cats.some(c => c.name === "Books")), "Undo: it is gone again");
  }

  ok(!errors.length, "no page errors " + J(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "all passed");
  process.exit(fails ? 1 : 0);
})();
