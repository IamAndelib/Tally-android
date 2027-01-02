// Going back leads to where one was: ← and Back from History and Settings to the tab they were opened from, scrolled as
// it was; Edit on an account's or asset's sheet back to that sheet; Undo after Write off to the loan; from a loan's entry
// in History to the loan and back. And typing a note: Back and the keyboard's Enter leave the field, never the page.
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
    ctx = await browser.newContext({ viewport: { width: 393, height: 700 }, locale: "en-US" }),
    page = await ctx.newPage();
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  await page.evaluate(() => {
    window.seed = (screen = "home") => {
      BACKTO = null;
      closeSheet();
      closePop();
      hideSnack();
      const d = blank(),
        day = n => addDays(today(), -n);
      S = migrate({
        ...d,
        settings: { ...d.settings, cur: "USD", lastCheck: today(), backupAsk: today(), home: "month" },
        accounts: [
          ...Array.from({ length: 14 }, (_, i) => ({
            id: "a" + i,
            name: "Pocket " + i,
            type: "bank",
            currency: "USD",
            opening: 5000 + i,
          })),
        ],
        assets: [{ id: "gold", name: "Gold", i: "diamond", c: "#a646c9", currency: "USD", value: 900, asOf: day(3) }],
        loans: [
          { id: "l1", kind: "lend", person: "Rafi", note: "for the roof", status: "open" },
          { id: "l2", kind: "borrow", person: "Mina", note: "", status: "open" },
        ],
        txns: [
          ...Array.from({ length: 30 }, (_, i) => ({
            id: "t" + i,
            ts: i + 1,
            date: day(1 + (i % 12)),
            type: "expense",
            cat: "food",
            amount: 3 + i,
            account: "a0",
            note: "n" + i,
          })),
          {
            id: "d1",
            ts: 100,
            date: day(0),
            type: "loan",
            dir: "out",
            principal: true,
            loan: "l1",
            amount: 60,
            account: "a0",
          },
          { id: "p1", ts: 101, date: day(0), type: "loan", dir: "in", loan: "l1", amount: 20, account: "a0" },
          {
            id: "d2",
            ts: 102,
            date: day(0),
            type: "loan",
            dir: "in",
            principal: true,
            loan: "l2",
            amount: 40,
            account: "a0",
          },
        ],
      });
      homePeriod();
      V.screen = screen;
      V.open = "";
      commit();
      scrollTo(0, 0);
    };
  });
  const seed = s => page.evaluate(x => seed(x), s),
    wait = (n = 340) => page.waitForTimeout(n), // sooner, a tap where the last one was is the second of a double tap
    tap = async (act, v) => {
      await page.evaluate(
        ([a, b]) => {
          const el = [...document.querySelectorAll('[data-act="' + a + '"]')].filter(
            x => (b == null || x.dataset.v === b) && x.offsetParent && !x.closest("[inert], .leaving")
          )[0];
          if (!el) throw Error("nothing to tap: " + a + " " + b);
          el.scrollIntoView({ block: "nearest" });
          el.click();
        },
        [act, v]
      );
      await wait();
    },
    back = async () => {
      const r = await page.evaluate(() => goBack());
      await wait();
      return r;
    },
    at = () =>
      page.evaluate(() => ({
        screen: V.screen,
        y: Math.round(scrollY),
        sheet: F ? F.kind + ":" + (F.id || "") : "",
      }));

  // ---- 1. ← and Back from History and Settings: the tab they were opened from, where it was scrolled to
  for (const [from, to, how] of [
    ["assets", "history", "arrow"],
    ["liabs", "settings", "arrow"],
    ["assets", "settings", "back"],
    ["home", "history", "back"],
  ]) {
    await seed(from);
    const y = await page.evaluate(() => {
      scrollTo(0, 120);
      return Math.round(scrollY);
    });
    await page.evaluate(x => {
      const b = document.createElement("button"); // the app bar's own button, wherever it is drawn
      b.dataset.act = "go";
      b.dataset.v = x;
      $("#app").append(b);
      b.click();
    }, to);
    await wait();
    const there = await at();
    if (how === "arrow") await tap("home");
    else await back();
    const r = await at();
    ok(
      there.screen === to && there.y === 0 && r.screen === from && Math.abs(r.y - y) < 2,
      from + " → " + to + " → " + how + ": the tab again, where it was " + J([y, there, r])
    );
  }
  await seed("assets");
  await tap("acc-open", "a9");
  await tap("hist-acc", "a9");
  let r = [await at()];
  await tap("home");
  r.push(await at());
  await back();
  r.push(await at());
  ok(
    r[0].screen === "history" && r[1].screen === "assets" && !r[1].sheet && r[2].screen === "home",
    "an account's Entries, then ←: Assets; Back there goes Home " + J(r)
  );
  await seed("assets");
  r = await page.evaluate(() => {
    scrollTo(0, 150);
    openFromNative("tx:t3");
    const a = V.screen;
    goBack();
    return [a, V.screen, scrollY];
  });
  ok(
    J(r) === J(["history", "home", 0]),
    "an entry opened from a widget: ← leads to Home, not to where Tally was left " + J(r)
  );

  // ---- 2. Edit on an account's or asset's own sheet leads back to it
  await seed("assets");
  await tap("acc-open", "a2");
  await tap("acc-form", "a2");
  r = [await at()];
  await tap("close");
  r.push(await at());
  await tap("acc-form", "a2");
  await page.fill("#f-name", "Rainy day");
  await tap("acc-save");
  r.push(await at());
  let t = await page.evaluate(() => [$("#sheet h2").textContent, acc("a2").name]);
  ok(
    r[0].sheet === "accf:a2" &&
      r[1].sheet === "acc:a2" &&
      r[2].sheet === "acc:a2" &&
      J(t) === J(["Rainy day", "Rainy day"]),
    "an account's Edit, closed or saved: its sheet again " + J([r, t])
  );
  await page.click('#snack [data-act="undo"]');
  await wait();
  t = await page.evaluate(() => [
    acc("a2").name,
    F && F.kind + ":" + F.id,
    $("#sheet h2") && $("#sheet h2").textContent,
  ]);
  ok(J(t) === J(["Pocket 2", "acc:a2", "Pocket 2"]), "its Undo: the sheet again, as it was " + J(t));
  await seed("assets");
  await page.evaluate(() => {
    S.settings.hide = true;
    render();
  });
  await tap("acc-open", "a2");
  await tap("acc-form", "a2");
  await tap("close");
  t = await page.evaluate(() => [F && F.kind, !hidden("acc:a2"), hidden("acc:a3")]);
  ok(J(t) === J(["acc", true, true]), "with balances hidden the sheet still shows its own " + J(t));
  await seed("assets");
  await tap("asset-open", "gold");
  await tap("asset-edit", "gold");
  r = [await at()];
  await tap("close");
  r.push(await at());
  await tap("asset-edit", "gold");
  await page.fill("#f-aname", "Ring");
  await tap("asset-save");
  r.push(await at());
  t = await page.evaluate(() => S.assets[0].name);
  ok(
    r[0].sheet === "assetf:gold" && r[1].sheet === "asset:gold" && r[2].sheet === "asset:gold" && t === "Ring",
    "an asset's Edit, closed or saved: its sheet again " + J([r, t])
  );
  await page.click('#snack [data-act="undo"]');
  await wait();
  t = await page.evaluate(() => [S.assets[0].name, F && F.kind + ":" + F.id]);
  ok(J(t) === J(["Gold", "asset:gold"]), "its Undo: the sheet again, as it was " + J(t));
  await seed("assets");
  await tap("asset-edit");
  await tap("close");
  ok(!(await at()).sheet, "a new asset's form, closed: nothing behind it opens");

  // ---- 3. Undo after Write off, Reopen: the loan again
  await seed("assets");
  await tap("loan-open", "l1");
  await tap("loan-writeoff");
  r = [await at()];
  await page.click('#snack [data-act="undo"]');
  await wait();
  r.push(await at(), await page.evaluate(() => loan("l1").status));
  ok(!r[0].sheet && r[1].sheet === "loan:l1" && r[2] === "open", "Write off, Undo: the loan's sheet again " + J(r));
  await tap("loan-writeoff");
  await page.evaluate(() => {
    hideSnack();
    loanOpen("l1");
  });
  await wait();
  await tap("loan-writeoff"); // now "Owed again"
  r = [await at(), await page.evaluate(() => loan("l1").status)];
  await page.click('#snack [data-act="undo"]');
  await wait();
  r.push(await at(), await page.evaluate(() => loan("l1").status));
  ok(
    !r[0].sheet && r[1] === "open" && r[2].sheet === "loan:l1" && r[3] === "writeoff",
    "owed again, Undo: the loan's sheet again " + J(r)
  );

  // ---- 4. from a loan's entry in History to the loan, and back
  await seed("history");
  await page.evaluate(() => openHistory());
  await wait();
  await tap("row-open", "p1");
  t = await page.evaluate(() => {
    const b = $("#app .txo .lbox"),
      box = b && b.getBoundingClientRect();
    return (
      b && [b.tagName, b.dataset.act, !!b.querySelector(".lhead svg"), box.height >= 48, b.textContent.includes("$40")]
    );
  });
  ok(
    J(t) === J(["BUTTON", "loan-see", true, true, true]),
    "the box on what is still owed is a button with an arrow " + J(t)
  );
  await tap("loan-see");
  r = [await at()];
  await tap("close");
  r.push(await at(), await page.evaluate(() => V.open));
  ok(
    r[0].sheet === "loan:l1" && r[1].screen === "history" && !r[1].sheet && r[2] === "p1",
    "it opens the loan; closed, History with that entry still open " + J(r)
  );
  await seed("home");
  await page.evaluate(() => entriesSheet());
  await wait();
  if (await page.$('#sheet [data-act="row-open"][data-v="p1"]')) {
    await page.click('#sheet [data-act="row-open"][data-v="p1"]');
    await wait();
    await tap("loan-see");
    r = [await at()];
    await tap("close");
    r.push(await page.evaluate(() => !!$("#sheet #ent-list")));
    ok(r[0].sheet === "loan:l1" && r[1], "from the entries sheet: closed, that sheet again " + J(r));
  } else ok(false, "the entries sheet lists the payment");
  await seed("assets");
  await tap("loan-open", "l1");
  await tap("lrow-open", "p1");
  ok(await page.evaluate(() => !$("#sheet .txo .lbox")), "on the loan's own sheet a row has no box to its loan");

  // ---- 5. a loan's note and name: Back leaves the field and the loan stays
  await seed("assets");
  await tap("loan-open", "l1");
  await page.focus("#l-note");
  await page.fill("#l-note", "for the new roof");
  await back();
  t = await page.evaluate(() => [
    F && F.kind + ":" + F.id,
    loan("l1").note,
    document.activeElement.id,
    $("#snack").textContent.includes("Saved"),
  ]);
  ok(
    J(t) === J(["loan:l1", "for the new roof", "", true]),
    "a note typed, then Back: saved, the loan stays open " + J(t)
  );
  await back();
  ok(!(await at()).sheet, "Back once more closes the loan");
  await tap("loan-open", "l1");
  await page.focus("#l-note");
  await back();
  ok(!(await at()).sheet, "a note only looked at: Back closes the loan at once");
  await tap("loan-open", "l1");
  await tap("loan-rename");
  await page.fill("#l-person", "Rafi K.");
  await back();
  t = await page.evaluate(() => [
    F && F.kind + ":" + F.id,
    loan("l1").person,
    !!$("#l-person"),
    $("#sheet h2").textContent,
  ]);
  ok(
    J(t) === J(["loan:l1", "Rafi K.", false, "Rafi K."]),
    "a name typed, then Back: saved, the loan stays open " + J(t)
  );
  await tap("loan-rename");
  await page.fill("#l-person", " ");
  await back();
  t = await page.evaluate(() => [F && F.kind + ":" + F.id, loan("l1").person, !!$("#l-person")]);
  ok(J(t) === J(["loan:l1", "Rafi K.", false]), "an empty name, then Back: the name as it was, never stuck " + J(t));

  // ---- 6. the keyboard's Enter in a note is done with the note: nothing is saved, nothing closes
  const enter = async (name, open, sel) => {
    await seed("home");
    const n = await page.evaluate(() => S.txns.length);
    await page.evaluate(open);
    await wait();
    await page.fill(sel, "typed");
    const hint = await page.getAttribute(sel, "enterkeyhint");
    await page.press(sel, "Enter");
    await wait(120);
    const x = await page.evaluate(s => [!!$(s) && $(s).value, document.activeElement !== $(s), S.txns.length], sel);
    ok(
      hint === "done" && J(x) === J(["typed", true, n]),
      name + ": Enter leaves the note, the form stays " + J([hint, x])
    );
  };
  await enter("a new spending", () => (txSheet(null, "expense", "food"), ($("#f-amt").value = "5")), "#f-note");
  await enter("an entry edited", () => txSheet("t1"), "#f-note");
  await enter("a transfer", () => (trSheet(), ($("#f-amt").value = "5")), "#f-note");
  await enter(
    "a new lending",
    () => (loanForm("lend"), ($("#f-amt").value = "5"), ($("#f-person").value = "Zed")),
    "#f-note"
  );
  await enter("a buy", () => (assetOpen("gold"), tradeFrom(true), ($("#f-amt").value = "5")), "#f-note");
  await enter("a loan's entry", () => (loanOpen("l1"), loanDrawEdit("p1")), "#ed-note");
  await seed("assets");
  await tap("loan-open", "l1");
  ok(
    (await page.getAttribute("#l-note", "enterkeyhint")) === "done",
    "the loan's own note says Done on the keyboard too"
  );
  await seed("home");
  await page.evaluate(() => txSheet(null, "expense", "food"));
  await wait();
  await page.fill("#f-amt", "5");
  await page.press("#f-amt", "Enter");
  await wait();
  ok(
    await page.evaluate(() => !$("#sheet").innerHTML && S.txns.length === 34),
    "Enter in the amount still saves, as before"
  );

  ok(!errors.length, "no page errors " + J(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "all passed");
  process.exit(fails ? 1 : 0);
})();
