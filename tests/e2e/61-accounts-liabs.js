// Accounts and Liabilities (1.5.6). A credit card is typed as what you owe: its "Doesn't match?" asks the amount owed
// and its forms the amount owed at the start (a number below zero: the card is in credit), switching an account to or
// from a card keeps its balance; Liabilities always has a Credit cards section, cards shown as what you owe, "+ Add
// credit card" and the archived cards behind "Show archived"; an unused account is deleted at once with Undo; no
// figures before a currency is chosen; an empty section on Assets or Liabilities shows a starter card in its colour; the
// "Actual balance" hint shrinks to fit at a large text size; the widget's quick add with every account archived says
// to add one; saving says "… added" for something new and "Saved" for a change.
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
const OUT = outDir("61-accounts-liabs");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
(async () => {
  const browser = await chromium.launch(launchOptions);
  const errors = [];
  const open = async (o = {}) => {
    const ctx = await browser.newContext({
      viewport: { width: o.w || 360, height: o.h || 780 },
      locale: "en-US",
      colorScheme: o.dark ? "dark" : "light",
    });
    await ctx.addInitScript(s => {
      window.Android = {
        getColors: () => null,
        setBars() {},
        setWidget() {},
        takeActions: () => "[]",
        fontScale: () => s,
      };
    }, o.scale || 1);
    const page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(appUrl);
    return page;
  };
  let page = await open();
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
                    { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 2000 },
                    { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 100 },
                    { id: "k", name: "Visa", type: "card", currency: "USD", opening: -350 },
                  ],
                  txns: [{ id: "t1", ts: 1, date: y, type: "expense", amount: 5, account: "c", cat: "food", note: "" }],
                  loans: [],
                  assets: [],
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
  const ev = (f, a) => page.evaluate(f, a);
  const snack = async () =>
    ((await page.textContent("#snack .snack span")) || "")
      .replace(/\u2060/g, "")
      .replace(/\s+/g, " ")
      .trim();
  const bal = id => ev(id => balances()[id], id);
  const opening = id =>
    ev(id => JSON.parse(localStorage.getItem("tally:v1")).accounts.find(a => a.id === id).opening, id);
  const go = async screen => {
    await ev(s => {
      closeSheet();
      V.screen = s;
      render();
      scrollTo(0, 0);
    }, screen);
    await settle();
  };
  const text = sel =>
    ev(s => [...document.querySelectorAll(s)].map(e => e.textContent.replace(/\s+/g, " ").trim()), sel);

  // ---- 1. b10: a card's "Doesn't match?" asks what you owe
  await seed();
  await ev(() => accOpen("k"));
  await settle();
  let f = await ev(() => ({
    label: $("#f-actual").getAttribute("aria-label"),
    ph: $("#f-actual").placeholder,
    hint: $("#sheet .card p").textContent,
    btn: $('#sheet [data-act="fix-save"]').textContent.trim(),
    tag: $("#sheet .hero .t").textContent,
    fig: $("#sheet .hero .v").textContent.replace(/\u2060/g, ""),
    cap: ($("#sheet .hero .hcap") || {}).textContent,
  }));
  ok(
    f.fig === "$350.00" && f.cap === "Owed",
    "a card's sheet shows what it owes, captioned Owed: " + JSON.stringify(f)
  );
  ok(f.label === "Amount owed", "a card's field asks the amount owed: " + f.label);
  ok(f.ph === "350.00", "its hint is what you owe now, without a minus: " + f.ph);
  ok(/what you owe now/.test(f.hint), "its line says to type what you owe: " + f.hint);
  ok(f.btn === "Fix balance", "the button says Fix balance: " + f.btn);
  await page.fill("#f-actual", "250");
  await settle();
  ok(
    (await page.textContent("#fix-prev")) === "Takes $100.00 off what you owe",
    "250 owed: the preview takes $100.00 off: " + (await page.textContent("#fix-prev"))
  );
  await page.fill("#f-actual", "400");
  await settle();
  ok(
    (await page.textContent("#fix-prev")) === "Adds $50.00 to what you owe",
    "400 owed: the preview adds $50.00: " + (await page.textContent("#fix-prev"))
  );
  await page.fill("#f-actual", "350");
  await settle();
  ok((await page.textContent("#fix-prev")) === "Already matches", "350 owed already matches");
  await page.fill("#f-actual", "250");
  await act("fix-save");
  ok((await bal("k")) === -250, "saved: the card owes 250 (balance −250): " + (await bal("k")));
  ok((await ev(() => S.txns.find(t => t.type === "adjust").amount)) === 100, "the fix is +100 on the card's balance");
  ok((await snack()) === "Visa fixed: you owe $250.00", "the snackbar: " + (await snack()));
  /* in credit: −20 owed is 20 in your favour */
  await ev(() => accOpen("k"));
  await settle();
  await page.fill("#f-actual", "-20");
  await settle();
  ok(
    (await page.textContent("#fix-prev")) === "Takes $270.00 off what you owe",
    "−20 owed (in credit): takes the whole 250 and 20 more off: " + (await page.textContent("#fix-prev"))
  );
  await act("fix-save");
  ok((await bal("k")) === 20, "the card is 20 in credit: " + (await bal("k")));
  ok((await snack()) === "Visa fixed: $20.00 in credit", "the snackbar in credit: " + (await snack()));
  await ev(() => accOpen("k"));
  await settle();
  ok((await ev(() => $("#f-actual").placeholder)) === "-20.00", "in credit, its hint owes −20.00");
  f = await ev(() => ({
    fig: $("#sheet .hero .v").textContent.replace(/\u2060/g, ""),
    cap: ($("#sheet .hero .hcap") || {}).textContent,
  }));
  ok(f.fig === "+$20.00" && f.cap === "In credit", "in credit: +$20.00, captioned In credit: " + JSON.stringify(f));
  /* balances hidden: the dots, and no caption that would tell which way it goes */
  await ev(() => {
    S.settings.hide = true;
    PEEK = "";
    accOpen("k");
  });
  await settle();
  f = await ev(() => ({ fig: $("#sheet .hero .v").textContent, cap: !!$("#sheet .hero .hcap") }));
  ok(f.fig.includes("••••") && !f.cap, "hidden: dots and no caption " + JSON.stringify(f));
  await ev(() => {
    S.settings.hide = false;
    closeSheet();
  });
  /* the bank's sheet: its balance as it is, no caption */
  await ev(() => accOpen("b"));
  await settle();
  ok(!(await page.$("#sheet .hero .hcap")), "an account that isn't a card has no caption");
  await ev(() => closeSheet());
  /* an account that isn't a card: unchanged */
  await ev(() => accOpen("b"));
  await settle();
  f = await ev(() => ({ label: $("#f-actual").getAttribute("aria-label"), ph: $("#f-actual").placeholder }));
  ok(f.label === "Actual balance" && f.ph === "2,000.00", "a bank asks its actual balance: " + JSON.stringify(f));
  await page.fill("#f-actual", "1900");
  await settle();
  ok(/^Removes \$100\.00 as a balance fix/.test(await page.textContent("#fix-prev")), "a bank's preview as before");
  await act("fix-save");
  ok((await snack()) === "Bank fixed at $1,900.00", "its snackbar: " + (await snack()));
  /* hidden balances: only which way it goes */
  await ev(() => {
    S.settings.hide = true;
    save();
    render();
    PEEK = "";
    accOpen("k");
    PEEK = "";
  });
  await settle();
  await page.fill("#f-actual", "100");
  await settle();
  ok(
    (await page.textContent("#fix-prev")) === "You’ll owe more",
    "hidden: only that you'll owe more: " + (await page.textContent("#fix-prev"))
  );
  await ev(() => {
    closeSheet();
    S.settings.hide = false;
    save();
    render();
  });

  // ---- 2. New account: a card takes what you owe
  await seed();
  await act("tab", "liabs");
  await act("card-new");
  f = await ev(() => ({
    type: F.type,
    pressed: $('#sheet [data-act="f-type"][aria-pressed="true"]').dataset.v,
    label: $("#f-open-l").textContent,
    hint: $("#f-open-h").textContent,
  }));
  ok(f.type === "card" && f.pressed === "card", "+ Add credit card opens New account set to Credit card");
  ok(f.label === "Amount owed", "its field: Amount owed: " + f.label);
  ok(f.hint === "What the card says you owe now", "its hint: " + f.hint);
  await page.fill("#f-name", "Travel card");
  await page.fill("#f-open", "250");
  await act("acc-save");
  let k2 = await ev(() => S.accounts.find(a => a.name === "Travel card"));
  ok(k2 && k2.opening === -250 && k2.type === "card", "saved owing 250 (opening −250): " + JSON.stringify(k2));
  ok((await snack()) === "Travel card added", "the snackbar: " + (await snack()));
  /* a negative number owed: in credit, no question */
  await ev(() => accForm(null, null, "card"));
  await settle();
  await page.fill("#f-name", "Store card");
  await page.fill("#f-open", "-20");
  await act("acc-save");
  k2 = await ev(() => S.accounts.find(a => a.name === "Store card"));
  ok(k2 && k2.opening === 20 && !(await page.$("#pop .dialog")), "−20 owed: saved 20 in credit, without asking");
  /* a number typed before the type changes keeps its meaning: 250 in a bank is 250 the card holds */
  await ev(() => accForm());
  await settle();
  await page.fill("#f-name", "Flip");
  await page.fill("#f-open", "250");
  await page.click('#sheet [data-act="f-type"][data-v="card"]');
  await settle();
  ok(
    (await page.inputValue("#f-open")) === "-250",
    "bank → card: the field flips to −250 owed: " + (await page.inputValue("#f-open"))
  );
  ok((await page.textContent("#f-open-l")) === "Amount owed", "and its label to Amount owed");
  await page.click('#sheet [data-act="f-type"][data-v="bank"]');
  await settle();
  ok((await page.inputValue("#f-open")) === "250", "and back: 250 " + (await page.inputValue("#f-open")));
  ok((await page.textContent("#f-open-l")) === "Balance right now", "Balance right now again");
  await ev(() => closeSheet());

  // ---- 3. Edit account: the card's opening as owed; changing the type keeps the balance
  await seed();
  await ev(() => accForm("k"));
  await settle();
  ok(
    (await page.inputValue("#f-open")) === "350",
    "a card's edit form shows 350 owed: " + (await page.inputValue("#f-open"))
  );
  ok((await page.textContent("#f-open-l")) === "Owed at the start", "labelled Owed at the start");
  await page.click('#sheet [data-act="f-type"][data-v="bank"]');
  await settle();
  ok((await page.inputValue("#f-open")) === "-350", "card → bank: −350: " + (await page.inputValue("#f-open")));
  ok((await page.textContent("#f-open-l")) === "Starting balance", "labelled Starting balance");
  await act("acc-save");
  ok(!(await page.$("#pop .dialog")), "the same opening below zero: no question");
  ok((await opening("k")) === -350 && (await bal("k")) === -350, "the balance stays −350 as a bank");
  ok((await snack()) === "Saved", "an edit says Saved: " + (await snack()));
  await ev(() => accForm("k"));
  await settle();
  await page.click('#sheet [data-act="f-type"][data-v="card"]');
  await settle();
  ok((await page.inputValue("#f-open")) === "350", "bank → card again: 350 owed");
  await act("acc-save");
  ok((await opening("k")) === -350, "the balance stays −350 as a card");
  /* a bank turned into a card */
  await ev(() => accForm("c"));
  await settle();
  await page.click('#sheet [data-act="f-type"][data-v="card"]');
  await settle();
  ok((await page.inputValue("#f-open")) === "-100", "a bank with 100 → card: −100 owed");
  await act("acc-save");
  ok((await opening("c")) === 100, "its opening stays 100");
  /* hidden balances: the field stays empty and the opening as it was, whatever the type */
  await ev(() => {
    S.settings.hide = true;
    save();
    accForm("k");
  });
  await settle();
  await page.click('#sheet [data-act="f-type"][data-v="bank"]');
  await settle();
  ok((await page.inputValue("#f-open")) === "", "hidden: the field stays empty after a type change");
  await act("acc-save");
  ok((await opening("k")) === -350, "hidden: the opening is kept as it was");
  await ev(() => {
    S.settings.hide = false;
    S.accounts.find(a => a.id === "k").type = "card";
    save();
  });

  // ---- 4. b11/b12: Liabilities
  await seed({
    accounts: [
      { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 2000 },
      { id: "k", name: "Visa", type: "card", currency: "USD", opening: -350 },
      { id: "m", name: "Store card", type: "card", currency: "USD", opening: 20 },
      { id: "o", name: "Old card", type: "card", currency: "USD", opening: 0, archived: true },
      { id: "x", name: "Old bank", type: "bank", currency: "USD", opening: 0, archived: true },
    ],
    loans: [{ id: "L1", kind: "borrow", person: "Maya", account: "b", date: y, note: "", status: "open" }],
    txns: [
      { id: "d1", ts: 1, date: y, type: "loan", dir: "in", loan: "L1", amount: 200, account: "b", principal: true },
    ],
  });
  await go("liabs");
  ok(
    JSON.stringify(await text("#app .sec")) === JSON.stringify(["Loans", "Credit cards"]),
    "Liabilities: Loans, then Credit cards: " + (await text("#app .sec"))
  );
  ok(
    (await text(".sumcard .big"))[0] === "$550.00",
    "You owe: the loan's 200 and the card's 350: " + (await text(".sumcard .big"))
  );
  ok(
    (await text('[data-src="cards"] [data-v="k"] .a'))[0] === "$350.00",
    "a card shows what you owe, without a minus: " + (await text('[data-src="cards"] [data-v="k"] .a'))
  );
  const credit = await ev(() => {
    const a = $('[data-src="cards"] [data-v="m"] .a');
    return {
      t: a.textContent.replace(/\u2060/g, ""),
      word: a.querySelector("small").textContent,
      col: getComputedStyle(a.querySelector("small")).color,
    };
  });
  ok(
    /^\+\$20\.00/.test(credit.t) && credit.word === "In credit",
    "a card in credit: +$20.00 and the words In credit: " + JSON.stringify(credit)
  );
  ok(
    (await text('#app [data-act="card-new"]'))[0] === "Add credit card",
    "+ Add credit card under the cards: " + (await text('#app [data-act="card-new"]'))
  );
  ok(
    (await text('#app [data-act="toggle-arch"][data-v="cards"]'))[0] === "Show archived (1)",
    "Show archived (1): the archived card: " + (await text('#app [data-act="toggle-arch"]'))
  );
  ok(!(await page.$('[data-src="card-arch"]')), "the archived card is folded away");
  await act("toggle-arch", "cards");
  ok(
    JSON.stringify(
      await ev(() => [...document.querySelectorAll('[data-src="card-arch"] .tx')].map(r => r.dataset.v))
    ) === '["o"]',
    "shown: the archived card on Liabilities"
  );
  ok((await text('#app [data-act="toggle-arch"]'))[0] === "Hide archived (1)", "Hide archived (1)");
  await go("assets");
  ok(
    (await text('#app [data-act="toggle-arch"]'))[0] === "Show archived (1)",
    "Assets' Show archived counts only the bank: " + (await text('#app [data-act="toggle-arch"]'))
  );
  await act("toggle-arch");
  ok(
    JSON.stringify(await ev(() => [...document.querySelectorAll('[data-src="arch"] .tx')].map(r => r.dataset.v))) ===
      '["x"]',
    "Assets → archived: only the bank, no card"
  );
  ok((await text(".sumcard .big"))[0] === "$1,670.00", "net worth unchanged: " + (await text(".sumcard .big")));
  /* drag a card onto Liabilities' archive box */
  await go("liabs");
  {
    const cdp = await page.context().newCDPSession(page);
    const T = (type, x, y) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    const mid = sel =>
      page.evaluate(sel => {
        const r = document.querySelector(sel).getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2, r.height];
      }, sel);
    const from = '[data-src="cards"] [data-v="m"]';
    await page.evaluate(s => document.querySelector(s).scrollIntoView({ block: "center" }), from);
    const [x, yy] = await mid(from);
    await T("touchStart", x, yy);
    await page.waitForTimeout(450);
    const box = await ev(() => {
      const d = $('.dropbox[data-zone="card-arch"]');
      return !!d && getComputedStyle(d).display !== "none";
    });
    ok(box, "holding a card shows Liabilities' archive box");
    const [tx, ty] = await mid('.dropbox[data-zone="card-arch"]');
    for (let i = 1; i <= 8; i++) {
      await T("touchMove", x + ((tx - x) * i) / 8, yy + ((ty - yy) * i) / 8);
      await page.waitForTimeout(16);
    }
    await T("touchEnd");
    await page.waitForTimeout(300);
    ok(
      /left out of your totals/.test(await page.textContent("#pop .dialog")),
      "a card in credit asks before it's archived"
    );
    await page.waitForTimeout(1000); // the tap after a drag is dropped for a moment (swallowNextClick)
    await page.click('#pop [data-act="ask-ok"]');
    await settle();
    ok(await ev(() => S.accounts.find(a => a.id === "m").archived), "dropped there: the card is archived");
  }
  await page.screenshot({ path: OUT + "/liabilities.png", fullPage: true });

  // ---- 5. b13: deleting an unused account: at once, with Undo
  await seed({
    accounts: [
      { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 2000 },
      { id: "n", name: "Unused", type: "bank", currency: "USD", opening: 10 },
      { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 100 },
    ],
  });
  await go("assets");
  await ev(() => accOpen("n"));
  await settle();
  await act("acc-del");
  ok(!(await page.$("#pop .dialog")), "no question");
  ok(!(await ev(() => S.accounts.some(a => a.id === "n"))), "the account is gone at once");
  ok((await snack()) === "Deleted", "the snackbar says Deleted: " + (await snack()));
  ok(!(await page.$("#sheet .p")), "its panel is closed");
  /* the focus goes to the next account, not to the page (TalkBack), and back to the account on Undo */
  const focused = () =>
    ev(() => {
      const a = document.activeElement;
      return a && a !== document.body ? (a.dataset.act || "") + ":" + (a.dataset.v || "") : "body";
    });
  ok((await focused()) === "acc-open:c", "after Delete the focus is on the next account " + (await focused()));
  await page.click('#snack [data-act="undo"]');
  await settle();
  ok((await focused()) === "acc-open:n", "after Undo it is on the account again " + (await focused()));
  ok(
    (await ev(() => S.accounts.map(a => a.id).join())) === "b,n,c",
    "Undo brings it back in its place: " + (await ev(() => S.accounts.map(a => a.id).join()))
  );
  ok(
    !(await ev(() => (accForm("n"), !!$('#sheet [data-act="acc-del"]')))),
    "Edit account has no Delete: it is on the panel"
  );
  await ev(() => closeSheet());

  // ---- 6. c6: before a currency is chosen, no figures
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await settle();
  for (const s of ["assets", "liabs"]) {
    await go(s);
    ok(!(await page.$("#app .sumcard")), s + ": no total before a currency is chosen");
  }
  await go("home");
  ok((await text('#app .welcome [data-act="acc-form"]'))[0] === "Add account", "the welcome button: Add account");

  // ---- 7. q14e: starter cards for empty sections
  for (const dark of [false, true]) {
    if (dark) {
      await page.context().close();
      page = await open({ dark: true });
    }
    await seed({ accounts: [{ id: "b", name: "Bank", type: "bank", currency: "USD", opening: 2000 }], txns: [] });
    const starters = () =>
      ev(() =>
        [...document.querySelectorAll("#app .starter")].map(c => {
          const p = c.querySelector("p"),
            b = c.querySelector("button");
          return {
            text: p.textContent,
            btn: b.textContent.trim(),
            act: b.dataset.act + ":" + (b.dataset.v || ""),
            bg: getComputedStyle(c).backgroundColor,
            fg: getComputedStyle(p).color,
            emb: !!c.querySelector(".emb"),
          };
        })
      );
    await go("assets");
    let st = await starters();
    ok(
      JSON.stringify(st.map(s => [s.text, s.btn, s.act])) ===
        JSON.stringify([
          ["Money people owe you", "Lend", "loan-new:lend"],
          ["Things you own, like a car or gold", "Add asset", "asset-edit:"],
        ]),
      (dark ? "dark " : "") +
        "Assets: starter cards for Owed to you and Other assets: " +
        JSON.stringify(st.map(s => [s.text, s.btn, s.act]))
    );
    ok(
      st.every(s => s.emb),
      "each with its emblem"
    );
    const ratio = (a, b) => {
      const L = c => {
        const [r, g, bb] = c
          .match(/[\d.]+/g)
          .map(Number)
          .map(v => v / 255)
          .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * bb;
      };
      const x = L(a),
        z = L(b);
      return (Math.max(x, z) + 0.05) / (Math.min(x, z) + 0.05);
    };
    /* the tint over the page: its colour as seen (alpha over the surface) */
    const seen = async () =>
      ev(() =>
        [...document.querySelectorAll("#app .starter")].map(c => {
          const m = getComputedStyle(c)
              .backgroundColor.match(/[\d.]+/g)
              .map(Number),
            s = getComputedStyle(document.body)
              .backgroundColor.match(/[\d.]+/g)
              .map(Number),
            a = m.length > 3 ? m[3] : 1;
          const mix = [0, 1, 2].map(i => Math.round(m[i] * a + s[i] * (1 - a)));
          return { bg: "rgb(" + mix.join(",") + ")", fg: getComputedStyle(c.querySelector("p")).color };
        })
      );
    let cs = await seen();
    ok(
      cs.every(c => ratio(c.bg, c.fg) >= 4.5),
      (dark ? "dark" : "light") + ": the starter text passes AA: " + cs.map(c => ratio(c.bg, c.fg).toFixed(1))
    );
    await page.screenshot({ path: OUT + "/assets-starters" + (dark ? "-dark" : "") + ".png", fullPage: true });
    await go("liabs");
    st = await starters();
    ok(
      JSON.stringify(st.map(s => [s.text, s.btn, s.act])) ===
        JSON.stringify([
          ["Money you borrowed", "Borrow", "loan-new:borrow"],
          ["Cards you pay off later", "Add credit card", "card-new:"],
        ]),
      (dark ? "dark " : "") +
        "Liabilities: starter cards for Loans and Credit cards: " +
        JSON.stringify(st.map(s => [s.text, s.btn, s.act]))
    );
    ok(
      !(await page.$('#app > .btn.text[data-act="loan-new"], #app .btn.text[data-act="card-new"]')),
      "the sections' own add buttons moved into the cards"
    );
    cs = await seen();
    ok(
      cs.every(c => ratio(c.bg, c.fg) >= 4.5),
      (dark ? "dark" : "light") + ": Liabilities' starter text passes AA: " + cs.map(c => ratio(c.bg, c.fg).toFixed(1))
    );
    await page.screenshot({ path: OUT + "/liabilities-starters" + (dark ? "-dark" : "") + ".png", fullPage: true });
  }
  await page.click('#app .starter [data-act="card-new"]');
  await settle();
  ok(
    (await ev(() => F && F.kind === "accf" && F.type)) === "card",
    "the card starter's button opens New account as a card"
  );
  await ev(() => closeSheet());
  /* a section with a row has no starter card */
  await seed();
  await go("liabs");
  ok(
    (await ev(() => document.querySelectorAll("#app .starter").length)) === 1,
    "with a card: only Loans' starter card"
  );

  // ---- 8. d16: "Archived" in an archived account's sheet
  await seed({
    accounts: [
      { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 2000 },
      { id: "x", name: "Old", type: "bank", currency: "USD", opening: 0, archived: true },
    ],
    txns: [],
  });
  await ev(() => accOpen("x"));
  await settle();
  ok(
    /· Archived$/.test(await page.textContent("#sheet .hero .t")),
    "the sheet says Archived: " + (await page.textContent("#sheet .hero .t"))
  );
  await ev(() => closeSheet());

  // ---- 9. b16: quick add with every account archived
  await seed({
    accounts: [{ id: "x", name: "Old", type: "bank", currency: "USD", opening: 0, archived: true }],
    txns: [],
  });
  await ev(() => openFromNative("add:out"));
  await settle();
  ok((await snack()) === "Add an account first", "quick add says Add an account first: " + (await snack()));
  ok((await ev(() => F && F.kind)) === "accf", "and opens New account");
  await ev(() => closeSheet());
  ok(
    (await text('#app .welcome [data-act="acc-form"]'))[0] === "Add account",
    "every account archived: the button says Add account"
  );

  // ---- 10. b14: assets say "… added" and "Saved"
  await seed();
  await ev(() => assetForm());
  await settle();
  await page.fill("#f-aname", "Gold");
  await page.fill("#f-aval", "300");
  await act("asset-save");
  ok((await snack()) === "Gold added", "a new asset: Gold added: " + (await snack()));
  await ev(() => assetForm(S.assets[0].id));
  await settle();
  await page.fill("#f-aval", "320");
  await act("asset-save");
  ok((await snack()) === "Saved", "an asset changed: Saved: " + (await snack()));

  // ---- 11. Home's balance check: Fix balance
  await ev(() => {
    S.settings.lastCheck = "";
    S.settings.remind.check = true;
    S.settings.remind.checkTime = "00:00";
    V.screen = "home";
    render();
  });
  await settle();
  ok((await text("#app .ckrow .fx"))[0] === "Fix balance", "the check card's rows say Fix balance");

  // ---- 12. c5: at a large text size the hint of a long balance fits its field
  await page.context().close();
  page = await open({ scale: 1.3 });
  await seed({ accounts: [{ id: "b", name: "Bank", type: "bank", currency: "USD", opening: 4800.04 }], txns: [] });
  await ev(() => accOpen("b"));
  await settle();
  const fit = await ev(() => {
    const inp = $("#f-actual"),
      cs = getComputedStyle(inp, "::placeholder"),
      c = document.createElement("canvas").getContext("2d");
    c.font = cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
    return { w: c.measureText(inp.placeholder).width, room: inp.clientWidth, ph: inp.placeholder };
  });
  ok(fit.w <= fit.room, "the hint " + fit.ph + " fits its field: " + JSON.stringify(fit));
  await page.screenshot({ path: OUT + "/fix-large.png" });

  ok(!errors.length, "no page errors " + JSON.stringify(errors));
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
