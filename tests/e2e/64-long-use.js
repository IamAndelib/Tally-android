// Found by a sweep for bugs of daily use: a charge typed before "Add account" or "Add category" comes back as typed on
// phones that write 12.500; a pasted amount loses the dot of a currency sign ("Rs.500"); a day picked as Today stops
// being called Today after midnight; the charge a deleted account left keeps its Charges part through the form; days
// keep their names when the phone flies east; search finds names with a hyphen or dot and amounts as a row shows them; a
// moved account's balance hides with the others; a lending typed name first still joins that person's tab; a due day put
// off from a notification is neither added to a picked day nor put back; a tap right after a note is not lost; and
// dead ends of long use: a closed account's currency, a payment into it, a removed name typed again.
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
    ["en-US", "B/. 500", 500],
    ["en-US", "S/. 1,500.50", 1500.5],
    ["es-PE", "S/.12.50", 12.5],
    ["en-US", "500/month", 500],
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

  // ---- 5. an entry's words: a name is found as it is written, a figure as its row shows it
  const find = (page, list, figs) =>
    page.evaluate(
      ([list, figs]) => {
        S.txns = list.map(([payee, note], i) => ({
          id: "s" + i,
          ts: i + 1,
          date: today(),
          type: "expense",
          amount: figs ? figs[i] : 1000 + i,
          account: "b",
          cat: "food",
          payee,
          note,
        }));
        commit();
      },
      [list, figs]
    );
  const hits = (page, q) =>
    page.evaluate(q => S.txns.filter(t => srEntryHit(t, srTerms(q), false)).map(t => t.payee || t.note), q);
  const sugs = (page, q) => page.evaluate(q => sugFind(sugTokens(q)).map(s => s.title), q);
  await find(page, [
    ["Coca-Cola", ""],
    ["7-Eleven", ""],
    ["Amazon.com", ""],
    ["", "24/7 gym"],
    ["", "bill #42"],
    ["Cola Museum", ""],
  ]);
  for (const [q, want] of [
    ["Coca-Cola", "Coca-Cola"],
    ["coca cola", "Coca-Cola"],
    ["coca-co", "Coca-Cola"],
    ["7-Eleven", "7-Eleven"],
    ["amazon.com", "Amazon.com"],
    ["24/7", "24/7 gym"],
    ["#42", "bill #42"],
    ["42", "bill #42"],
  ]) {
    const got = await hits(page, q);
    ok(got.join() === want, `search "${q}" finds ${want}: ${got.join()}`);
  }
  for (const q of ["Coca-Cola", "Amazon.com"])
    ok((await sugs(page, q)).includes(q), `"${q}" is suggested as a payee: ${(await sugs(page, q)).join()}`);
  for (const [locale, q] of [
    ["fr-FR", "1 250,50"],
    ["fr-FR", "1\u202f250,50"],
    ["fr-FR", "1 250"],
    ["fr-FR", ">1 000"],
    ["ru-RU", "1 250,50"],
    ["de-DE", "1.250,50"],
    ["bn-BD", "১২৫০"],
    ["ar-EG", "١٢٥٠٫٥"],
  ]) {
    const x = await open(locale);
    await find(
      x.page,
      [
        ["Big", ""],
        ["Small", ""],
      ],
      [1250.5, 45]
    );
    const got = await hits(x.page, q);
    ok(got.join() === "Big", `${locale}: "${q}" finds 1250.50: ${got.join()}`);
    await x.ctx.close();
  }

  // ---- 6. the line a moved account leaves: its balance hides with the others
  const moved = await page.evaluate(() => {
    const row = () => txLine(S.txns.find(isMoved));
    S.settings.hide = false;
    S.txns = [{ id: "e", ts: 1, date: today(), type: "expense", amount: 1000, account: "c", cat: "food", note: "" }];
    commit();
    moveAccount("c", "b");
    commit();
    const open = row();
    S.settings.hide = true;
    const shut = row(),
      found = S.txns.filter(t => isMoved(t) && srEntryHit(t, srTerms("99000"), false)).length;
    S.settings.hide = false;
    return { open: /99,000/.test(open), shut: /99,000/.test(shut), found };
  });
  ok(
    moved.open && !moved.shut && moved.found === 0,
    "hidden balances hide what came with a moved account: " + JSON.stringify(moved)
  );

  // ---- 7. Lend: the name first, then the account whose currency that person's tab is in
  const lend = await page.evaluate(() => {
    const o = blank(),
      draw = (id, l, amount, ts) => ({
        id,
        ts,
        date: today(),
        type: "loan",
        dir: "out",
        principal: true,
        loan: l,
        amount,
        account: "u",
        note: "",
      }),
      people = ["Rafi", "Ann", "Anna", "Anne", "Annie", "Annika", "Annabel", "Annette"];
    S = migrate({
      ...o,
      settings: { ...o.settings, cur: "USD", lastCheck: today(), backupAsk: today() },
      accounts: [
        { id: "e", name: "Euro", type: "bank", currency: "EUR", opening: 900 },
        { id: "u", name: "Bank", type: "bank", currency: "USD", opening: 900 },
      ],
      loans: people.map((person, i) => ({
        id: "L" + i,
        ts: i + 1,
        kind: "lend",
        person,
        account: "u",
        date: today(),
        note: "",
        status: "open",
      })),
      txns: people.map((p, i) => draw("d" + i, "L" + i, 100, i + 1)),
    });
    commit();
    loanForm("lend");
    const type = name => {
        const i = $("#f-person");
        i.value = name;
        i.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: name.slice(-1) }));
      },
      out = {};
    pickAccount("e");
    type("Rafi");
    out.other = F.merge;
    pickAccount("u");
    out.back = F.merge;
    pickAccount("e");
    out.away = F.merge;
    pickAccount("u");
    type("Ann");
    out.cut = F.merge;
    closeSheet();
    return out;
  });
  ok(
    lend.other === null && lend.back === "L0" && lend.away === null,
    "the tab is found again when the account changes after the name: " + JSON.stringify(lend)
  );
  ok(lend.cut === "L1", "a name typed in full is matched behind six longer ones: " + lend.cut);

  // ---- 8. +1 week tapped on a notification while a day is being picked, or an entry edited
  const put = await page.evaluate(async () => {
    const q = [],
      out = {},
      sent = [];
    window.Android = { takeActions: () => JSON.stringify(q.splice(0)), setReminders: j => sent.push(JSON.parse(j)) };
    const ext = () => q.push({ type: "extend", id: "L0", days: 7, on: today() }),
      d = () => entry("d0").due;
    entry("d0").due = today();
    commit();
    loanOpen("L0");
    ext();
    $("#f-due2").click();
    dpSet(addDays(today(), 3));
    out.picked = daysBetween(today(), d());
    closeSheet();
    entry("d0").due = today();
    commit();
    loanDrawEdit("d0");
    $("#ed-note").value = "lunch";
    ext();
    saveLoanDraw();
    out.kept = daysBetween(today(), d());
    out.note = entry("d0").note;
    closeSheet();
    /* back in the app: the open sheet shows the day as it is now */
    entry("d0").due = today();
    commit();
    loanOpen("L0");
    ext();
    onAppResume();
    out.sheet = daysBetween(today(), $("#f-due2").dataset.v);
    closeSheet();
    /* two due days on one tab: the shell is told the second too */
    S.txns.push({ ...entry("d0"), id: "d0b", ts: 99, amount: 300, due: addDays(today(), 9) });
    commit();
    syncReminders();
    out.next = sent.pop().dues.find(x => x.id === "L0");
    delete window.Android;
    return out;
  });
  ok(put.picked === 3, "the day picked by hand is the one saved: in " + put.picked + " days");
  ok(put.kept === 7 && put.note === "lunch", "a note saved leaves the due day put off: in " + put.kept + " days");
  ok(put.sheet === 7, "the open loan shows the day put off: in " + put.sheet + " days");
  ok(
    put.next.amount === "$100.00" &&
      put.next.total === "$400.00" &&
      put.next.next.amount === "$300.00" &&
      put.next.next.total === "$400.00" &&
      put.next.next.both === "$400.00" &&
      put.next.next.bothTotal === "",
    "a reminder carries the due day after it: " + JSON.stringify(put.next)
  );

  // ---- 9. a note typed on the loan sheet, then Write off tapped once
  for (const touch of [false, true]) {
    const c = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "en-US", hasTouch: touch }),
      p = await c.newPage();
    p.on("pageerror", e => errors.push(e.message));
    await p.goto(appUrl);
    await p.evaluate(() => {
      const o = blank();
      S = migrate({
        ...o,
        settings: { ...o.settings, cur: "USD", lastCheck: today(), backupAsk: today() },
        accounts: [{ id: "u", name: "Bank", type: "bank", currency: "USD", opening: 900 }],
        loans: [
          { id: "L", ts: 1, kind: "lend", person: "Rafi", account: "u", date: today(), note: "", status: "open" },
        ],
        txns: [
          {
            id: "d",
            ts: 1,
            date: today(),
            type: "loan",
            dir: "out",
            principal: true,
            loan: "L",
            amount: 100,
            account: "u",
            note: "",
          },
        ],
      });
      commit();
      loanOpen("L");
    });
    await settle(p);
    await p.locator("#l-note").fill("for the trip");
    const b = await p.evaluate(() => {
      const b = [...document.querySelectorAll("#sheet button")].find(b => /Write off/.test(b.textContent));
      b.scrollIntoView({ block: "end" });
      const r = b.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    await settle(p);
    if (touch) await p.touchscreen.tap(b.x, b.y);
    else await p.mouse.click(b.x, b.y);
    await settle(p);
    const r = await p.evaluate(() => ({ status: loanInfo(loan("L")).st, note: loan("L").note }));
    ok(
      r.status === "writeoff" && r.note === "for the trip",
      (touch ? "touch" : "mouse") + ": the first tap on Write off counts, the note is saved: " + JSON.stringify(r)
    );
    await c.close();
  }

  // ---- 10. the phone flies east with Tally open: every day keeps its name
  {
    /* the browser itself: the harness's own pages already have a time zone set, which can't be changed under them */
    const raw = await require("playwright").chromium.launch(launchOptions),
      c = await raw.newContext({ viewport: { width: 393, height: 852 } }),
      p = await c.newPage(),
      cdp = await c.newCDPSession(p),
      zoneTo = async timezoneId => {
        await cdp.send("Emulation.setTimezoneOverride", { timezoneId: "" });
        await cdp.send("Emulation.setTimezoneOverride", { timezoneId });
      };
    await zoneTo("America/New_York");
    await p.goto(appUrl);
    const names = () => p.evaluate(() => [dayLabel("2026-06-14"), dayLabel("2025-01-01"), dayFull("2026-06-14")]);
    const home = await names();
    await zoneTo("Asia/Dhaka");
    const zone = await p.evaluate(() => new Date(2026, 5, 14).getTimezoneOffset()),
      away = await names();
    ok(
      zone === -360 && home.join() === away.join() && /14/.test(home[0]) && /14/.test(home[2]),
      "in another time zone: " + home.join(" | ") + " → " + away.join(" | ") + " (" + zone + ")"
    );
    await raw.close();
  }
  // ---- 11. two accounts fixed on one day in opposite ways, entries taken out of both fixes, then one moved into the
  // other: whatever is done to those entries next, the balance stays as each question promises
  for (const then of [
    "note on the income",
    "income deleted",
    "restart, expense deleted",
    "restart, note on the expense",
  ]) {
    const got = await page.evaluate(then => {
      const o = blank(),
        add = (type, account, amount, id) => {
          const t = { id, ts: Date.now(), date: today(), type, amount, account, cat: "food", note: "" };
          S.txns.push(t);
          fixApply(t, fixFor(t));
        },
        fix = (account, amount, id) =>
          S.txns.push({ id, ts: Date.now(), date: today(), type: "adjust", amount, account, note: "" });
      S = migrate({
        ...o,
        settings: { ...o.settings, cur: "USD", lastCheck: today(), backupAsk: today() },
        accounts: [
          { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 200 },
          { id: "o", name: "Old wallet", type: "cash", currency: "USD", opening: 50 },
        ],
      });
      fix("c", -100, "f1");
      add("expense", "c", 80, "out");
      fix("o", 30, "f2");
      add("income", "o", 29, "in");
      moveAccount("o", "c");
      commit();
      const before = balances().c;
      if (/^restart/.test(then)) S = migrate(JSON.parse(JSON.stringify(S)));
      const id = /income/.test(then) ? "in" : "out";
      if (/deleted/.test(then)) deleteEntries([id]);
      else {
        txSheet(id);
        $("#f-note").value = "from Sam";
        saveTx();
        if ($("#pop").innerHTML) $('#pop [data-act="ask-ok"]').click();
      }
      const kept = S.txns.filter(t => t.fromFix).length;
      closePop();
      closeSheet();
      return { before, after: balances().c, kept };
    }, then);
    const loose = got.kept === 0; // its links ended with the move, so a deleted entry's own amount goes back
    const want = /deleted/.test(then) && loose ? (/income/.test(then) ? 151 : 260) : 180;
    ok(got.before === 180 && got.after === want, `after a move, ${then}: ${JSON.stringify(got)}, ${want} expected`);
  }

  // ---- 12. after a move, a later fix still takes in a receipt dated before the move
  const late = await page.evaluate(() => {
    const o = blank();
    S = migrate({
      ...o,
      settings: { ...o.settings, cur: "USD", lastCheck: today(), backupAsk: today() },
      accounts: [
        { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 100 },
        { id: "o", name: "Old wallet", type: "cash", currency: "USD", opening: 7 },
      ],
    });
    moveAccount("o", "c");
    S.txns.push({ id: "f", ts: Date.now() + 1, date: today(), type: "adjust", amount: -12, account: "c", note: "" });
    commit();
    const f = fixFor({ type: "expense", amount: 12, account: "c", date: addDays(today(), -3), cat: "food" });
    return f && f.id;
  });
  ok(late === "f", "a receipt from before a move is offered the fix made after it: " + late);

  // ---- 13. restoring an old backup with two fixes on one day: folded into one, not "can't be read"
  const old = await page.evaluate(() => {
    const fix = (id, amount, e) => ({
        id,
        ts: +id.slice(1),
        date: "2026-05-02",
        type: "adjust",
        amount,
        account: "c",
        note: "",
        ...e,
      }),
      back = txns =>
        restorePlan(
          JSON.stringify({
            v: 5,
            settings: { cur: "USD" },
            accounts: [{ id: "c", name: "Cash", type: "cash", currency: "USD", opening: 100 }],
            txns,
            loans: [],
            assets: [],
          })
        );
    const a = back([fix("f1", -5), fix("f2", -3)]),
      b = back([fix("f1", -5), fix("f2", -3), fix("f3", -3, { account: "gone" })]);
    return { n: a.n.txns.length, notes: a.notes.filter(Boolean), lost: b.notes.filter(Boolean).length };
  });
  ok(
    old.n === 1 && !old.notes.length && old.lost === 1,
    "two fixes of one day fold without a warning, a lost one still warns: " + JSON.stringify(old)
  );

  // ---- 14. moving an account with many transfers to the other one looks each up once, not the whole notebook each time
  const many = await page.evaluate(() => {
    const o = blank(),
      txns = [];
    for (let i = 0; i < 4000; i++)
      txns.push({ id: "e" + i, ts: i, date: today(), type: "expense", amount: 1, account: "c", cat: "food", note: "" });
    for (let i = 0; i < 400; i++)
      txns.push(
        {
          id: "t" + i,
          ts: i,
          date: today(),
          type: "transfer",
          amount: 4,
          account: "o",
          to: "c",
          note: "",
          feeId: "c" + i,
        },
        {
          id: "c" + i,
          ts: i,
          date: today(),
          type: "expense",
          amount: 1,
          account: "o",
          cat: "fees",
          note: "",
          feeOf: "t" + i,
        }
      );
    S = migrate({
      ...o,
      settings: { ...o.settings, cur: "USD", lastCheck: today(), backupAsk: today() },
      accounts: [
        { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 9000 },
        { id: "o", name: "Old wallet", type: "cash", currency: "USD", opening: 9000 },
      ],
      txns,
    });
    const was = balances().c + balances().o;
    let maps = 0;
    const M = Map;
    window.Map = class extends M {
      constructor(a) {
        super(a);
        if (a && a.length > 3000) maps++;
      }
    };
    moveAccount("o", "c");
    window.Map = M;
    return { maps, same: balances().c === was, left: S.txns.filter(t => t.type === "transfer").length };
  });
  ok(many.maps < 10 && many.same && !many.left, "a move indexes the notebook once: " + JSON.stringify(many));

  await ctx.close();

  // ---- 15. dead ends of long use: a closed account's currency, a payment into it, a removed name typed again
  {
    const { ctx: c, page: p } = await open("en-US");
    /* Bank and Cash in dollars; the euro account, archived, with a day's spending and what Jo and Max left open there */
    const seed = extra =>
      p.evaluate(x => {
        closePop();
        closeSheet();
        const o = blank(),
          d = n => addDays(today(), n),
          tx = (id, type, amount, account, date, more) => ({
            id,
            ts: 1,
            date,
            type,
            amount,
            account,
            note: "",
            ...more,
          }),
          lent = (loan, dir, more) => ({ dir, loan, principal: !more, ...more });
        S = migrate({
          ...o,
          settings: { ...o.settings, cur: "USD", lastCheck: today(), backupAsk: today() },
          accounts: [
            { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 500 },
            { id: "e", name: "Euro account", type: "bank", currency: "EUR", opening: 300, archived: true },
            { id: "e2", name: "Old euros", type: "cash", currency: "EUR", opening: 5, archived: true },
            ...(x.accounts || []),
          ],
          loans: [
            { id: "J", ts: 1, kind: "lend", person: "Jo", account: "e", date: d(-9), note: "", status: "open" },
            { id: "M", ts: 1, kind: "borrow", person: "Max", account: "e", date: d(-9), note: "", status: "open" },
          ],
          txns: [
            tx("u1", "expense", 12, "b", d(0), { cat: "food", payee: "City Vet" }),
            tx("e1", "expense", 20, "e", d(-1), { cat: "food", payee: "Boulangerie" }),
            tx("l1", "loan", 150, "e", d(-9), lent("J", "out")),
            tx("l2", "loan", 900, "e", d(-9), lent("M", "in")),
            tx("e3", "expense", 1000, "e", d(-9), { cat: "bills" }),
          ],
        });
        V.cur = null;
        V.screen = "home";
        V.period = "day";
        V.anchor = today();
        commit();
        render();
      }, extra || {});
    const home = () =>
      p.evaluate(() => ({
        ring: $(".dcenter .s").textContent,
        btn: ($(".curbtn") || { textContent: "" }).textContent,
        said: ($('button.vh[data-act="cur-next"]') || { textContent: "" }).textContent,
        bar: $(".balbar").getAttribute("aria-label"),
      }));
    await seed();
    let h = await home();
    ok(h.btn === "" && /12/.test(h.ring), "a day without euros offers no other currency: " + JSON.stringify(h));
    await p.click('[data-act="prev"]');
    h = await home();
    ok(
      /^USD/.test(h.btn) && /EUR/.test(h.said),
      "a day with spending in a closed account's currency offers it: " + h.said
    );
    await p.click(".curbtn");
    h = await home();
    ok(/€20/.test(h.ring) && /^EUR/.test(h.btn), "a tap shows what was spent there: " + JSON.stringify(h));
    ok(/Total in USD/.test(h.bar) && !/€/.test(h.bar), "the total stays the open accounts' own: " + h.bar);
    await p.click(".dwrap", { position: { x: 12, y: 60 } });
    await settle(p);
    const sum = await p.evaluate(() => ({ t: $("#sheet h2").textContent, b: $("#sm").textContent }));
    ok(sum.t === "Spending · EUR" && /€20/.test(sum.b), "Summary opens on it and names it: " + sum.t);
    await p.evaluate(() => closeSheet());
    await settle(p);
    await p.click('[data-act="next"]');
    h = await home();
    ok(h.btn === "" && /\$12/.test(h.ring), "a day without it is back in dollars: " + JSON.stringify(h));

    // a payment into the archived account: offered by name, brought back with it, all undone together
    const now = () =>
      p.evaluate(() => ({
        off: acc("e").archived,
        off2: acc("e2").archived,
        e: balances().e,
        J: loanInfo(loan("J")).st,
        M: loanInfo(loan("M")).st,
        snack: $("#snack").textContent,
        pop: $("#pop").textContent,
      }));
    const chips = () =>
      p.evaluate(() => [...document.querySelectorAll('#sheet [data-act="f-acc"]')].map(x => x.textContent));
    await p.evaluate(() => loanOpen("J"));
    ok(
      (await chips()).join() === "Use Euro account (archived),Use Old euros (archived)",
      "no open account in euros: the archived ones are offered, the loan's own first: " + (await chips())
    );
    await tap(p, '[data-act="loan-pay"]');
    let n = await now();
    ok(/Pick an account/.test(n.snack) && n.off && n.J !== "cleared", "none picked: it asks for one: " + n.snack);
    await tap(p, '[data-act="f-acc"][data-v="e"]');
    ok(
      await p.evaluate(() => $('#sheet [data-act="f-acc"][data-v="e"]').getAttribute("aria-pressed") === "true"),
      "a tap picks it"
    );
    ok((await now()).off, "picked only, it is still archived");
    await tap(p, '[data-act="loan-pay"]');
    n = await now();
    ok(
      !n.off && n.off2 && n.J === "cleared" && n.e === 180,
      "recorded: the account is open again, only that one, with the money: " + JSON.stringify(n)
    );
    ok(/Euro account is back/.test(n.snack), "the message says the account is back: " + n.snack);
    await p.click('#snack [data-act="undo"]');
    n = await now();
    ok(n.off && n.J !== "cleared" && n.e === 30, "Undo archives it again and takes the payment back");

    // paying someone back out of it: the low-balance question answered with Go back changes nothing
    await settle(p);
    await p.evaluate(() => loanOpen("M"));
    await tap(p, '[data-act="f-acc"][data-v="e"]');
    await tap(p, '[data-act="loan-pay"]');
    n = await now();
    ok(
      n.pop !== "" && n.off && n.M !== "cleared",
      "not enough there: it asks first, nothing changed: " + n.pop.slice(0, 60)
    );
    await p.evaluate(() => closePop());
    n = await now();
    ok(n.off && n.M !== "cleared", "closed, the account is still archived");

    // paid over, and dragged to Cleared
    await seed();
    await p.evaluate(() => loanOpen("J"));
    await tap(p, '[data-act="f-acc"][data-v="e"]');
    await p.fill("#f-amt", "160");
    await tap(p, '[data-act="loan-pay"]');
    n = await now();
    ok(n.off && /10/.test(n.pop), "paid more than owed: it asks, the account still archived: " + n.pop.slice(0, 60));
    await p.evaluate(() => [...document.querySelectorAll("#pop button")][0].click());
    n = await now();
    ok(
      !n.off && n.J === "cleared" && n.e === 190,
      "the answer records it and brings the account back: " + JSON.stringify(n)
    );
    await seed();
    await p.evaluate(() => clearLoan("J"));
    n = await now();
    ok(
      /Euro account \(archived\)/.test(n.pop) && !/No account/.test(n.pop),
      "dragged to Cleared: into it, by name: " + n.pop
    );
    await settle(p);
    await p.evaluate(() => $('#pop [data-act="ask-ok"]').click());
    n = await now();
    ok(!n.off && n.J === "cleared" && n.e === 180, "and it is recorded there: " + JSON.stringify(n));
    await seed({ accounts: [{ id: "e3", name: "New euros", type: "bank", currency: "EUR", opening: 0 }] });
    await p.evaluate(() => loanOpen("J"));
    ok(
      (await chips()).join() === "New euros",
      "with an open account in euros only that is offered: " + (await chips())
    );

    // a name taken out of the suggestions comes back once an entry is saved with it, typed in full
    await seed();
    const offered = () =>
      p.evaluate(() => {
        txSheet(null, "expense", "food");
        payeeSuggest("city");
        const r = [...document.querySelectorAll("#f-payee-sug .nchip-pick")].map(x => x.textContent);
        closeSheet();
        return r.join();
      });
    const save = async (id, payee) => {
      await p.evaluate(x => txSheet(x || null, "expense", "food"), id);
      if (!id) await p.fill("#f-amt", "5");
      if (payee != null) await p.fill("#f-payee", payee);
      await tap(p, '[data-act="tx-save"]');
      await settle(p);
    };
    ok((await offered()) === "City Vet", "offered at first");
    await p.evaluate(() => hideName("payees", "City Vet"));
    ok((await offered()) === "", "removed: not offered");
    await save("u1", null);
    ok((await offered()) === "", "an old entry saved without touching the name leaves it out");
    await save("", "City Bakery");
    ok((await offered()) === "City Bakery", "another name leaves it out: " + (await offered()));
    await save("", "city vet");
    ok(/city vet/i.test(await offered()), "typed again and saved, it is offered again: " + (await offered()));
    await p.evaluate(() => {
      S.accounts.find(a => a.id === "e").archived = false;
      hideName("people", "Jo");
      loanForm("lend");
      pickAccount("e");
    });
    const people = () =>
      p.evaluate(() =>
        personCandidates("lend", "EUR", "", true)
          .map(l => l.person)
          .join()
      );
    ok((await people()) === "", "a person removed isn't offered");
    await p.fill("#f-person", "Jo");
    await p.fill("#f-amt", "5");
    await tap(p, '[data-act="loan-save"]');
    await settle(p);
    ok((await people()) === "Jo", "lent to again by name, they are: " + (await people()));
    await c.close();
  }

  ok(!errors.length, "no page errors: " + JSON.stringify(errors));
  await browser.close();
  process.exitCode = fails ? 1 : 0;
})();
