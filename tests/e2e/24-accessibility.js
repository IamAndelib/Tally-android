// Accessibility: focus moves into sheets and dialogs and back, the page behind them is hidden from screen readers,
// expandable rows, the time wheel, the ring's currency switch and the loan bar say what they are, calendar days are read
// as dates, percentages and swatches are readable, and every control is 48px to tap (the keypad's too); the charges'
// cards, chips and overpaid dialog are named for TalkBack, and the Charges grey stands out and never stands alone;
// Settings' pinned bar and section heading never cover the focus, and its reading order stays as it was.
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
outDir("24-accessibility");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({
    viewport: { width: 393, height: 852 },
    deviceScaleFactor: 2,
    locale: "en-US",
  });
  await ctx.addInitScript(() => {
    window.Android = {
      setReminders() {},
      takeActions() {
        return "[]";
      },
      getColors() {
        return null;
      },
      setBars() {},
      requestNotifications() {},
    };
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  const settle = () => page.waitForTimeout(150);
  const t = await page.evaluate(() => today());
  const d5 = await page.evaluate(() => addDays(today(), -5));
  await page.evaluate(o => localStorage.setItem("tally:v1", JSON.stringify(o)), {
    v: 6,
    settings: { cur: "USD", clock: "24", lastCheck: t, dragTip: true },
    accounts: [
      { id: "a", name: "Bank", type: "bank", currency: "USD", opening: 1000 },
      { id: "e", name: "Euro cash", type: "cash", currency: "EUR", opening: 50 },
    ],
    txns: [
      { id: "x1", ts: 1, date: t, type: "expense", amount: 30, account: "a", cat: "food", note: "" },
      { id: "x2", ts: 2, date: t, type: "expense", amount: 20, account: "a", cat: "transport", note: "" },
      { id: "x3", ts: 3, date: t, type: "expense", amount: 10, account: "e", cat: "shopping", note: "" },
      {
        id: "d1",
        ts: 4,
        date: d5,
        type: "loan",
        amount: 100,
        account: "a",
        note: "",
        dir: "out",
        loan: "L",
        principal: true,
      },
      { id: "p1", ts: 5, date: t, type: "loan", amount: 40, account: "a", note: "", dir: "in", loan: "L" },
    ],
    loans: [{ id: "L", kind: "lend", person: "Sam", account: "a", date: d5, status: "open" }],
    assets: [],
  });
  await page.reload();
  await settle();

  // ---- 1. focus into a sheet, the page behind hidden, focus back on close
  await page.focus('[data-act="add-out"]');
  await page.keyboard.press("Enter");
  await settle();
  const inSheet = await page.evaluate(() => ({
    focus: !!document.activeElement.closest("#sheet"),
    app: $("#app").getAttribute("aria-hidden") === "true" && $("#app").inert !== false,
    nav: $("#nav").getAttribute("aria-hidden") === "true",
  }));
  ok(
    inSheet.focus && inSheet.app && inSheet.nav,
    "a sheet takes the focus and hides the page " + JSON.stringify(inSheet)
  );
  await page.evaluate(() => datePicker($("#f-date")));
  await settle();
  const inPop = await page.evaluate(() => ({
    focus: !!document.activeElement.closest("#pop"),
    sheet: $("#sheet").getAttribute("aria-hidden") === "true",
  }));
  ok(inPop.focus && inPop.sheet, "a dialog over it takes the focus and hides the sheet " + JSON.stringify(inPop));
  await page.keyboard.press("Escape");
  await settle();
  ok(
    await page.evaluate(() => !!document.activeElement.closest("#sheet") && !$("#sheet").hasAttribute("aria-hidden")),
    "closing the dialog gives the focus back to the sheet"
  );
  await page.keyboard.press("Escape");
  await settle();
  ok(
    await page.evaluate(
      () => document.activeElement.dataset.act === "add-out" && !$("#app").hasAttribute("aria-hidden")
    ),
    "closing the sheet gives it back to the button that opened it"
  );
  /* a question over the sheet whose answer closes both ("Save anyway", Archive) */
  await page.keyboard.press("Enter");
  await settle();
  await page.evaluate(() => {
    $('#sheet [data-act="tx-save"]').focus();
    askDialog("Sure?", "", "Save", () => closeSheet());
  });
  await settle();
  await page.evaluate(() => $('#pop [data-act="ask-ok"]').click());
  await settle();
  ok(
    await page.evaluate(() => !$("#sheet").innerHTML && document.activeElement.dataset.act === "add-out"),
    "both closed at once: still that button " +
      (await page.evaluate(() => document.activeElement.outerHTML.slice(0, 60)))
  );

  // ---- 2. calendar days read as dates; today and the chosen day marked
  await page.evaluate(() => txSheet(null, "expense"));
  await settle();
  await page.evaluate(() => datePicker($("#f-date")));
  await settle();
  const cal = await page.evaluate(() => {
    const now = document.querySelector('#pop [aria-current="date"]');
    return {
      label: now && now.getAttribute("aria-label"),
      pressed: now && now.getAttribute("aria-pressed"),
      all: [...document.querySelectorAll('#pop [data-act="dp-day"]')].every(b =>
        /\d{4}/.test(b.getAttribute("aria-label"))
      ),
    };
  });
  ok(
    cal.all && /\w+day, \w+ \d+, \d{4}/.test(cal.label) && cal.pressed === "true",
    "calendar days: " + JSON.stringify(cal)
  );
  await page.keyboard.press("Escape");
  await page.evaluate(() => closeSheet());
  await settle();

  // ---- 3. the ring: readable percentages, a real currency switch
  const ring = await page.evaluate(() => {
    const bg = getComputedStyle(document.documentElement).getPropertyValue("--surface").trim();
    const toHex = c =>
      "#" +
      c
        .match(/\d+/g)
        .slice(0, 3)
        .map(v => (+v).toString(16).padStart(2, "0"))
        .join("");
    return {
      ratios: [...document.querySelectorAll(".rt .cp")]
        .filter(e => e.textContent)
        .map(e => +contrast(toHex(getComputedStyle(e).color), bg).toFixed(2)),
      sw: (document.querySelector('button.vh[data-act="cur-next"]') || {}).textContent || "",
      inDonut: !!document.querySelector('.dwrap button, .dwrap [role="button"]'),
    };
  });
  ok(ring.ratios.length > 0 && ring.ratios.every(r => r >= 4.5), "percentages read at 4.5:1 or more " + ring.ratios);
  ok(/Showing USD\. Switch to EUR/.test(ring.sw) && !ring.inDonut, "currency switch: " + ring.sw);
  await page.click('button.vh[data-act="cur-next"]', { force: true });
  await settle();
  ok(/Showing EUR/.test(await page.textContent('button.vh[data-act="cur-next"]')), "and it switches");
  /* the Charges label (docs/specs/charges.md, Home): hidden from TalkBack, which hears it in the donut's label; its
     words in the muted text colour (4.5:1), the grey only for its dot (3:1), in both themes */
  for (const th of ["light", "dark"]) {
    const chg = await page.evaluate(th => {
      document.documentElement.dataset.theme = th;
      if (!S.accounts.some(a => a.id === "b"))
        S.accounts.push({ id: "b", name: "Wallet", type: "wallet", currency: "USD", opening: 0 });
      if (!S.txns.some(x => x.id === "tr")) {
        S.txns.push({
          id: "tr",
          ts: 7,
          date: today(),
          type: "transfer",
          amount: 10,
          account: "a",
          to: "b",
          feeId: "tf",
        });
        S.txns.push({
          id: "tf",
          ts: 8,
          date: today(),
          type: "expense",
          amount: 2.5,
          account: "a",
          cat: "other",
          feeOf: "tr",
        });
      }
      V.cur = "USD";
      render();
      const bg = getComputedStyle(document.documentElement).getPropertyValue("--surface").trim();
      const hex = c =>
        "#" +
        c
          .match(/\d+/g)
          .slice(0, 3)
          .map(v => (+v).toString(16).padStart(2, "0"))
          .join("");
      const lab = document.querySelector("#ring .rchg");
      return {
        hidden: lab.getAttribute("aria-hidden"),
        focusable: lab.querySelectorAll("button, [tabindex], a, input").length + (lab.tabIndex >= 0 ? 1 : 0),
        aria: document.querySelector("#ring .dwrap").getAttribute("aria-label"),
        text: [...lab.querySelectorAll("span, b")].map(e => +contrast(hex(getComputedStyle(e).color), bg).toFixed(2)),
        dot: +contrast(hex(getComputedStyle(lab.querySelector("i")).backgroundColor), bg).toFixed(2),
      };
    }, th);
    ok(
      chg.hidden === "true" && chg.focusable === 0,
      th + ": the Charges label is hidden from TalkBack and takes no focus " + JSON.stringify(chg)
    );
    ok(
      chg.aria === "Spending summary: spent $52.50, of which charges $2.50",
      th + ": the donut's button says the charges: " + chg.aria
    );
    ok(
      chg.text.length === 2 && chg.text.every(r => r >= 4.5) && chg.dot >= 3,
      th + ": its words read at 4.5:1, its grey dot at 3:1 " + JSON.stringify([chg.text, chg.dot])
    );
  }
  await page.evaluate(() => {
    delete document.documentElement.dataset.theme;
    S.txns = S.txns.filter(x => x.id !== "tr" && x.id !== "tf");
    S.accounts = S.accounts.filter(a => a.id !== "b");
    V.cur = "EUR";
    render();
  });
  for (const th of ["dark"]) {
    await page.evaluate(th => {
      S.settings.theme = th;
      applyTheme();
      render();
    }, th);
    await settle();
    const r2 = await page.evaluate(() => {
      const bg = getComputedStyle(document.documentElement).getPropertyValue("--surface").trim();
      const toHex = c =>
        "#" +
        c
          .match(/\d+/g)
          .slice(0, 3)
          .map(v => (+v).toString(16).padStart(2, "0"))
          .join("");
      return [...document.querySelectorAll(".rt .cp")]
        .filter(e => e.textContent)
        .map(e => +contrast(toHex(getComputedStyle(e).color), bg).toFixed(2));
    });
    ok(r2.length > 0 && r2.every(r => r >= 4.5), th + ": percentages read at 4.5:1 or more " + r2);
  }

  // ---- 4. loan rows: each a button that says whether it is open; the bar is a progress bar; the title renames
  await page.evaluate(() => loanOpen("L"));
  await settle();
  const head = '#sheet .lhist .tx.en[data-act="lrow-open"]';
  ok((await page.getAttribute(head, "aria-expanded")) === "false", "a loan row: aria-expanded false");
  await page.click(head);
  ok((await page.getAttribute(head, "aria-expanded")) === "true", "true once opened");
  const ren = await page.evaluate(() => {
    const b = $('#sheet .h h2 [data-act="loan-rename"]');
    return b && [b.tagName, b.getAttribute("aria-label"), b.offsetHeight, $("#sheet .p").getAttribute("aria-label")];
  });
  ok(
    ren && ren[0] === "BUTTON" && /^Rename: /.test(ren[1]) && ren[2] >= 48 && ren[1].endsWith(ren[3]),
    "the loan sheet's title is a button named Rename: <name>, 48px tall " + JSON.stringify(ren)
  );
  const bar = await page.evaluate(() => {
    const b = document.querySelector('#sheet [role="progressbar"]');
    return b && [b.getAttribute("aria-valuenow"), b.getAttribute("aria-label")];
  });
  ok(bar && bar[0] === "40" && bar[1] === "Paid back", "the bar is a progress bar at 40 " + JSON.stringify(bar));
  await page.evaluate(() => closeSheet());

  // ---- 5. the time wheel is a spin button with its value
  await page.evaluate(() => timePicker("Remind me at", "21:30", () => {}));
  await settle();
  const wheel = await page.evaluate(() =>
    [...document.querySelectorAll("#pop .wcol")].map(w => [w.getAttribute("role"), w.getAttribute("aria-valuetext")])
  );
  ok(wheel[0][0] === "spinbutton" && wheel[0][1] === "21" && wheel[1][1] === "30", "wheels: " + JSON.stringify(wheel));
  await page.focus("#tp-h");
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(500);
  ok((await page.getAttribute("#tp-h", "aria-valuetext")) === "22", "↓ steps it and the value follows");
  await page.evaluate(() => closePop());

  // ---- 6. colour swatches: named, 48px to tap; switches 48px tall
  await page.evaluate(() => catForm("food"));
  await settle();
  const dots = await page.$$eval("#f-dots .dot[data-act='f-col']", ds =>
    ds.map(d => [d.getAttribute("aria-label"), d.offsetWidth, d.offsetHeight])
  );
  ok(
    dots.every(d => !/#/.test(d[0]) && d[1] >= 48 && d[2] >= 48),
    "swatches named and 48px: " + dots.slice(0, 3)
  );
  ok(
    dots.some(d => d[0] === "Green"),
    "the palette's own names"
  );
  await page.evaluate(() => closeSheet());
  await page.evaluate(() => {
    V.screen = "settings";
    render();
  });
  await settle();
  const sw = await page.$$eval(".sw", s => s.map(x => x.getBoundingClientRect().height));
  ok(sw.length > 0 && sw.every(h => h >= 48), "switches are 48px tall: " + sw);

  // ---- 7. every control is 48px to tap, on the smallest phone width, on each screen and in each sheet and picker;
  // calendar days are 48px tall in the columns a 360px dialog has (43px), chart bars far taller than wide
  const small = await browser.newContext({ viewport: { width: 360, height: 740 }, locale: "en-US" });
  await small.addInitScript(() => {
    window.Android = {
      setReminders() {},
      takeActions: () => "[]",
      getColors: () => null,
      setBars() {},
      requestNotifications() {},
    };
  });
  const sp = await small.newPage();
  sp.on("pageerror", e => errors.push(e.message));
  await sp.goto(appUrl);
  await sp.evaluate(() => {
    const t = today();
    localStorage.setItem(
      "tally:v1",
      JSON.stringify({
        v: 6,
        settings: { cur: "USD", clock: "24", lastCheck: t, dragTip: true },
        accounts: [
          { id: "a", name: "Bank", type: "bank", currency: "USD", opening: 1000 },
          { id: "b", name: "Cash", type: "cash", currency: "USD", opening: 50 },
        ],
        txns: [
          { id: "e", ts: 1, date: t, type: "expense", amount: 5, account: "a", cat: "food", note: "" },
          {
            id: "d",
            ts: 2,
            date: t,
            type: "loan",
            amount: 9,
            account: "a",
            note: "",
            dir: "out",
            loan: "L",
            principal: true,
          },
        ],
        loans: [{ id: "L", kind: "lend", person: "Ann", account: "a", date: t, status: "open" }],
        assets: [],
      })
    );
  });
  await sp.reload();
  /* charges (docs/specs/charges.md): a loan from Bo, and a lending to Cy with a transfer charge and an extra (chips) */
  await sp.evaluate(() => {
    const t = today(),
      e = (id, amount, more) =>
        S.txns.push({ id, ts: 10 + S.txns.length, date: t, type: "loan", amount, account: "a", note: "", ...more });
    S.loans.push(
      { id: "B", kind: "borrow", person: "Bo", account: "a", date: t, status: "open" },
      { id: "C", kind: "lend", person: "Cy", account: "a", date: t, status: "open" }
    );
    e("bd", 20, { dir: "in", loan: "B", principal: true, onTop: 2 });
    e("cd", 30, { dir: "out", loan: "C", principal: true, onTop: 3, feeId: "cc" });
    e("cc", 1, { dir: "out", loan: "C", principal: true, feeOf: "cd" });
    save();
  });
  await sp.waitForTimeout(200);
  const tooSmall = () =>
    sp.evaluate(() => {
      const top = ["#pop", "#sheet2", "#sheet"].map(s => document.querySelector(s)).find(e => e && e.innerHTML.trim());
      const out = [];
      (top || document.querySelector("#app"))
        .querySelectorAll("button, a, [data-act], [role=button], [role=tab], [role=switch]")
        .forEach(e => {
          /* the layout size: a sheet or dialog still opening is drawn a little smaller (its animation's scale) */
          const b = { width: e.offsetWidth, height: e.offsetHeight };
          /* a compact chip's touch target is its ::after, reaching past the drawn chip (History's Filters sheet, the
             names offered under a field, a value in Settings) */
          if (["hfc", "nchip-pick", "nchip-x", "tbtn"].some(c => e.classList.contains(c))) {
            const q = getComputedStyle(e, "::after");
            if (q.content !== "none" && q.position === "absolute" && q.display !== "none") {
              b.width = Math.max(b.width, parseFloat(q.width) || 0);
              b.height = Math.max(b.height, parseFloat(q.height) || 0);
            }
          }
          if (!b.width || !b.height || getComputedStyle(e).visibility === "hidden") return;
          if (e.tagName === "A" && b.height < 24) return; // a link inside a sentence
          if (e.dataset.act === "calc-pos") return; // the caret's mirror over a field: the field itself, not a button
          /* the one exception (design.md): a suggestion chip is as wide as its text, 32px or more, still 48px high */
          if (["nchip-pick", "nchip-x"].some(c => e.classList.contains(c)) && b.width >= 32 && b.height >= 48) return;
          if (e.classList.contains("dd") ? b.height >= 48 && b.width >= 42 : b.width >= 48 && b.height >= 48) return;
          out.push(
            (e.dataset.act || e.className || e.tagName) + " " + Math.round(b.width) + "x" + Math.round(b.height)
          );
        });
      return [...new Set(out)];
    });
  const views = [
    ["Home", () => {}],
    ["History", () => ((V.screen = "history"), render())],
    ["Assets", () => ((V.screen = "assets"), render())],
    ["Liabilities", () => ((V.screen = "liabs"), render())],
    ["Settings", () => ((V.screen = "settings"), render())],
    ["an expense", () => ((V.screen = "home"), render(), txSheet(null, "expense", "food"))],
    ["a transfer", () => trSheet()],
    ["a transfer, its charge card", () => (trSheet(), $('#sheet [data-act="addon-add"]').click())],
    [
      "a transfer, the keypad on its charge",
      () => (trSheet(), $('#sheet [data-act="addon-add"]').click(), padOn("f-charge")),
    ],
    ["a balance fix", () => adjSheet()],
    ["an account", () => accOpen("a")],
    ["a loan", () => loanOpen("L")],
    ["a new loan", () => loanForm("borrow")],
    [
      "a new lending, its card of two rows",
      () => (
        loanForm("lend"),
        $('#sheet [data-act="addon-add"][data-v="xcharge"]').click(),
        $('#sheet [data-act="addon-add"][data-v="extra"]').click()
      ),
    ],
    [
      "a new loan, its charges card",
      () => (loanForm("borrow"), $('#sheet [data-act="addon-add"][data-v="charges"]').click()),
    ],
    [
      "an expense, its charge card",
      () => (txSheet(null, "expense", "food"), $('#sheet [data-act="addon-add"]').click()),
    ],
    [
      "an expense, the keypad on its charge",
      () => (txSheet(null, "expense", "food"), $('#sheet [data-act="addon-add"]').click(), padOn("f-charge")),
    ],
    ["a lending's payment, its extra card", () => (loanOpen("L"), $('#sheet [data-act="addon-add"]').click())],
    ["a loan's payment, its transfer charge card", () => (loanOpen("B"), $('#sheet [data-act="addon-add"]').click())],
    ["a loan with chips", () => loanOpen("C")],
    [
      "a lend's Edit, its card of two rows, the keypad on its extra",
      () => (loanOpen("C"), loanDrawEdit("cd"), padOn("ed-extra")),
    ],
    ["a borrow's Edit, its charges", () => (loanOpen("B"), loanDrawEdit("bd"))],
    ["an asset bought and sold", () => (anAsset(), assetOpen("G"), $("#sheet .trades .tx.en").click())],
    ["buying more, its charge card", () => (tradeSheet("G", true), $('#sheet [data-act="addon-add"]').click())],
    [
      "selling, its new price",
      () => (tradeSheet("G", false), ($("#f-qty").value = "1"), ($("#f-amt").value = "12"), tradePreview()),
    ],
    [
      "selling a part, the keypad on the rest",
      () => (tradeSheet("H", false), (F.part = true), tradeSync(), padOn("f-rest")),
    ],
    ["editing a sale", () => openEntry("gs")],
    ["an asset sold out", () => assetOpen("K")],
    ["a new asset, paid from an account", () => (assetForm(), assetPaidPick("a"))],
    ["Assets, the sold ones shown", () => ((V.screen = "assets"), (V.showSold = true), render())],
    ["no asset again", () => ((V.showSold = false), noAsset())],
    ["paid more than owed", () => (loanOpen("L"), ($("#f-amt").value = "50"), payLoan())],
    [
      "History, a lend row with its chips",
      () => (openHistory({ who: "Cy" }), rowToggle($('#app .tx[data-v="cd"]'), "cd")),
    ],
    ["a category", () => catForm("food")],
    ["the icons", () => iconPicker("food", "#2a78d6", () => {})],
    ["the currencies", () => curPicker("USD", () => {}, "Currency")],
    ["the time wheel", () => timePicker("Time", "21:00", () => {})],
    ["the balance check's days", () => checkSheet()],
    ["the balance check's days, some off", () => (checkSheet(), [1, 3, 4].forEach(checkDay))],
    ["the evening reminder's days", () => checkSheet("nudge")],
    ["the categories on Home", () => homeSheet("out")],
    ["the categories inside More", () => moreSheet("out")],
    ["the first use, step 1", () => homeSheet("out", { step: 1 })],
    ["the first use, step 2", () => homeSheet("in", { step: 2 })],
    ["the summary", () => summarySheet()],
    ["History, Filters", () => (openHistory(), filtersSheet())],
    ["History, Filters, Transfers", () => (openHistory({ kind: "xfer" }), filtersSheet())],
    [
      "History, From menu",
      () => (openHistory({ kind: "xfer" }), filtersSheet(), $('#sheet [data-act="hfs-from"]').click()),
    ],
    ["History, an opened row", () => (openHistory(), rowToggle($('#app .tx[data-v="e"]'), "e"))],
    ["a date picker", () => (txSheet(null, "expense", "food"), $("#sheet .datefld").click())],
    ["the period picker", () => ((V.screen = "home"), render(), $(".plabel").click())],
    ["Delete all data", () => ((V.screen = "settings"), render(), wipeAll())],
    [
      "Delete all data, final step",
      () => ((V.screen = "settings"), render(), wipeAll(), $("#pop .cd-destroy").click()),
    ],
    ["History, selecting", () => (openHistory(), (V.sel = new Set(["e"])), render())],
    /* archived entries (docs/specs/history-archive.md, B): History's icon, the Archived screen, an opened row there, the
       delete question there (Delete and Cancel), and the screen once empty */
    ["History, its archive button on the Filters line", () => (archiveEntries(["e"], true), commit(), openHistory())],
    ["Archived", () => archOpen()],
    ["Archived, an opened row", () => (archOpen(), rowToggle($('#app .tx[data-v="e"]'), "e"))],
    [
      "Archived, the delete question",
      () => (archOpen(), rowToggle($('#app .tx[data-v="e"]'), "e"), $('#app .txo [data-act="tx-del"]').click()),
    ],
    ["Archived, empty", () => (archiveEntries(["e"], false), commit(), archOpen())],
    /* archived entries in search (spec C): an archived match opened, Unarchive and Delete (search stays on: last) */
    [
      "Search, an archived match opened",
      () => (
        archiveEntries(["e"], true),
        (S.settings.searchArch = true),
        commit(),
        openFind(),
        ($("#find-q").value = HF.q = "5"),
        findDraw(),
        rowToggle($('#app .tx[data-v="e"]'), "e")
      ),
    ],
  ];
  /* the keypad opened on a field once the form has focused its first field (60ms after it opens: focusAmt), which
     would close it */
  await sp.evaluate(() => {
    window.padOn = id => new Promise(r => setTimeout(() => (calcToggle(id, calcToggleBtn(id)), r()), 120));
    /* something kept by quantity with a buy and a sale, something without, and one sold out */
    window.anAsset = () => {
      const x = { i: "diamond", c: "#c98500", currency: "USD", asOf: today() },
        e = { type: "adjust", date: today(), side: true, note: "", account: "a", asset: "G", aname: "Gold", unit: "g" };
      S.assets = [
        { ...x, id: "G", name: "Gold", qty: 5, unit: "g", price: 10, value: 50 },
        { ...x, id: "H", name: "Land", value: 900 },
        { ...x, id: "K", name: "Old phone", value: 0, sold: true },
      ];
      S.txns.push(
        { ...e, id: "gb", ts: 9001, amount: -60, worth: 60, qty: 6 },
        { ...e, id: "gs", ts: 9002, amount: 11, worth: 10, qty: 1 }
      );
    };
    window.noAsset = () => {
      S.assets = [];
      S.txns = S.txns.filter(t => !isTrade(t));
    };
  });
  for (const [name, open] of views) {
    await sp.evaluate(() => (closePop(), closeSheet2(), closeSheet()));
    await sp.waitForTimeout(150);
    await sp.evaluate(open);
    if (/keypad on/.test(name))
      ok(await sp.evaluate(() => !!CALC && !$("#calc-" + CALC.id).hidden), name + ": the keypad is open");
    await sp.waitForTimeout(350);
    const bad = await tooSmall();
    ok(bad.length === 0, "48px to tap: " + name + (bad.length ? " " + bad.join(", ") : ""));
  }
  await small.close();
  /* a phone held sideways: a whole month fits, days as tall as that allows (44px or more on a 360px-high screen) */
  const side = await browser.newContext({ viewport: { width: 740, height: 360 }, locale: "en-US" });
  await side.addInitScript(() => {
    window.Android = {
      setReminders() {},
      takeActions: () => "[]",
      getColors: () => null,
      setBars() {},
      requestNotifications() {},
      screenLand: () => true,
    };
  });
  const lp = await side.newPage();
  lp.on("pageerror", e => errors.push(e.message));
  await lp.goto(appUrl);
  await lp.evaluate(() =>
    localStorage.setItem(
      "tally:v1",
      JSON.stringify({
        v: 6,
        settings: { cur: "USD", clock: "24", lastCheck: today(), dragTip: true },
        accounts: [{ id: "a", name: "Bank", type: "bank", currency: "USD", opening: 1 }],
        txns: [],
      })
    )
  );
  await lp.reload();
  await lp.waitForTimeout(200);
  for (const [name, open, id] of [
    ["the date picker", () => (txSheet(null, "expense", "food"), $("#sheet .datefld").click()), "dp"],
    ["the period picker", () => (closePop(), closeSheet(), $(".plabel").click()), "pd"],
  ]) {
    await lp.evaluate(open);
    await lp.waitForTimeout(350);
    const m = await lp.evaluate(id => {
      const d = $("#" + id);
      if (id === "dp")
        ((DP.month = "2026-08"), dpRender()); // six weeks
      else ((PD.month = "2026-08"), pdRender());
      const days = [...d.querySelectorAll(".dd")];
      return {
        weeks: d.querySelectorAll(".wk").length,
        tall: Math.min(...days.map(x => x.offsetHeight)),
        fits: d.scrollHeight <= d.clientHeight + 1,
      };
    }, id);
    ok(m.weeks === 6 && m.tall >= 44 && m.fits, "sideways, " + name + ": six weeks fit, days " + m.tall + "px tall");
  }
  await side.close();

  // ---- 7b. the transfer charge's card for TalkBack: a group named after its field, the field named by its label, its
  // own calculator and remove buttons; the button that opens it says what it adds
  await page.evaluate(() => (closePop(), closeSheet2(), closeSheet()));
  await settle();
  await page.evaluate(() => trSheet());
  await settle();
  await page.click('#sheet [data-act="addon-add"][data-v="xcharge"]');
  await settle();
  const ao = await page.evaluate(() => {
    const card = $("#sheet .aocard"),
      inp = $("#f-charge"),
      by = inp.getAttribute("aria-labelledby");
    return {
      role: card.getAttribute("role"),
      group: card.getAttribute("aria-label"),
      field: by ? ($("#" + by) || {}).textContent : inp.getAttribute("aria-label"),
      calc: card.querySelector('[data-act="calc-toggle"]').getAttribute("aria-label"),
      expanded: card.querySelector('[data-act="calc-toggle"]').getAttribute("aria-expanded"),
      remove: card.querySelector('[data-act="addon-remove"]').getAttribute("aria-label"),
      amtCalc: $('#sheet [data-act="calc-toggle"][data-v="f-amt"]').getAttribute("aria-label"),
    };
  });
  ok(
    ao.role === "group" && ao.group === "Transfer charge" && ao.field === "Transfer charge",
    "the card is a group named Transfer charge, its field too " + JSON.stringify(ao)
  );
  ok(
    ao.calc === "Calculator for the transfer charge" &&
      ao.expanded === "false" &&
      ao.remove === "Remove the transfer charge",
    "its own calculator and remove buttons " + JSON.stringify(ao)
  );
  ok(ao.amtCalc === "Calculator", "the amount's calculator keeps its name");
  await page.evaluate(() => closeSheet());
  await settle();

  // ---- 7c. the lend form's card of two rows: a group named "Transfer charge and extra", each row's field, calculator
  // and ✕ named after it, the two buttons saying what they add; one row left: the card takes its name; Borrow's Charges
  await page.evaluate(() => loanForm("lend"));
  await settle();
  const adds = await page.evaluate(() =>
    [...document.querySelectorAll("#sheet .aoadd")].map(b => [b.dataset.v, b.textContent.trim()])
  );
  ok(
    JSON.stringify(adds) ===
      JSON.stringify([
        ["xcharge", "Add a transfer charge"],
        ["extra", "Add an extra"],
      ]),
    "lend: + Add a transfer charge and + Add an extra " + JSON.stringify(adds)
  );
  await page.click('#sheet [data-act="addon-add"][data-v="xcharge"]');
  await page.click('#sheet [data-act="addon-add"][data-v="extra"]');
  await settle();
  const rowNames = (layer = "#sheet") =>
    page.evaluate(layer => {
      const card = $(layer + " .aocard:not([hidden])") || $(layer + " .aocard");
      return {
        role: card.getAttribute("role"),
        group: card.getAttribute("aria-label"),
        rows: [...card.querySelectorAll(".aorow:not([hidden])")].map(r => {
          const inp = r.querySelector("input");
          return [
            ($("#" + inp.getAttribute("aria-labelledby")) || {}).textContent,
            r.querySelector('[data-act="calc-toggle"]').getAttribute("aria-label"),
            r.querySelector('[data-act="addon-remove"]').getAttribute("aria-label"),
          ];
        }),
        focus: document.activeElement && document.activeElement.id,
      };
    }, layer);
  let rn = await rowNames();
  ok(
    rn.role === "group" &&
      rn.group === "Transfer charge and extra" &&
      JSON.stringify(rn.rows) ===
        JSON.stringify([
          ["Transfer charge", "Calculator for the transfer charge", "Remove the transfer charge"],
          ["Extra", "Calculator for the extra", "Remove the extra"],
        ]) &&
      rn.focus === "f-extra",
    "the card of two rows is the group “Transfer charge and extra”, each row named, the focus in the new field " +
      JSON.stringify(rn)
  );
  await page.click('#sheet [data-act="addon-remove"][data-v="extra"]');
  await settle();
  rn = await rowNames();
  ok(
    rn.group === "Transfer charge" &&
      rn.rows.length === 1 &&
      (await page.evaluate(() => document.activeElement.dataset.v)) === "extra",
    "✕ on the extra: the card is “Transfer charge”, the focus back on + Add an extra " + JSON.stringify(rn)
  );
  await page.evaluate(() => (closeSheet(), loanForm("borrow")));
  await settle();
  await page.click('#sheet [data-act="addon-add"][data-v="charges"]');
  await settle();
  rn = await rowNames();
  ok(
    rn.group === "Charges" &&
      JSON.stringify(rn.rows) === JSON.stringify([["Charges", "Calculator for the charges", "Remove the charges"]]),
    "borrow: the Charges card, its field, calculator and ✕ named " + JSON.stringify(rn)
  );
  await page.evaluate(() => closeSheet());
  await settle();

  // ---- 7d. the other cards for TalkBack (docs/specs/charges.md, "Which form offers what"): Spent's charge, a lending's
  // payment's extra, a loan's payment's transfer charge, a lend's and a borrow's Edit; each a group named after its
  // rows, each row's field, calculator and ✕ named, its button saying what it adds, the focus in the new field
  const NAMES = {
    charge: ["Charge", "Calculator for the charge", "Remove the charge"],
    xcharge: ["Transfer charge", "Calculator for the transfer charge", "Remove the transfer charge"],
    extra: ["Extra", "Calculator for the extra", "Remove the extra"],
    charges: ["Charges", "Calculator for the charges", "Remove the charges"],
  };
  await page.evaluate(() => {
    const t = today();
    S.loans.push(
      { id: "M", kind: "borrow", person: "Mia", account: "a", date: t, status: "open" },
      { id: "N", kind: "lend", person: "Noor", account: "a", date: t, status: "open" }
    );
    const e = (id, amount, more) =>
      S.txns.push({ id, ts: 20 + S.txns.length, date: t, type: "loan", amount, account: "a", note: "", ...more });
    e("md", 200, { dir: "in", loan: "M", principal: true, onTop: 20 });
    e("nd", 100, { dir: "out", loan: "N", principal: true, onTop: 15, feeId: "nc" });
    e("nc", 5, { dir: "out", loan: "N", principal: true, feeOf: "nd" });
    save();
    render();
  });
  for (const [name, open, layer, kinds, group, focus] of [
    ["Spending", () => txSheet(null, "expense", "food"), "#sheet", ["charge"], "Charge", "f-charge"],
    ["a lending's payment", () => loanOpen("L"), "#sheet", ["extra"], "Extra", "f-extra"],
    ["a loan's payment", () => loanOpen("M"), "#sheet", ["xcharge"], "Transfer charge", "f-charge"],
    [
      "a lend's Edit",
      () => (loanOpen("L"), loanDrawEdit("d1")),
      "#sheet2",
      ["xcharge", "extra"],
      "Transfer charge and extra",
      "ed-extra",
    ],
    ["a borrow's Edit", () => (loanOpen("M"), loanDrawEdit("md")), "#sheet2", ["charges"], "Charges", "ed-charge"],
  ]) {
    await page.evaluate(() => (closePop(), closeSheet2(), closeSheet()));
    await settle();
    await page.evaluate(open);
    await settle();
    /* a borrow's draw with charges on top opens with its row; the others are opened by their buttons */
    const adds = await page.evaluate(
      layer =>
        [...document.querySelectorAll(layer + " .aoadd:not([hidden])")].map(b => [b.dataset.v, b.textContent.trim()]),
      layer
    );
    for (const k of kinds)
      if (adds.some(([v]) => v === k)) await page.click(layer + ' [data-act="addon-add"][data-v="' + k + '"]');
    await settle();
    const rn = await rowNames(layer);
    const want = {
      charge: "Add a charge",
      xcharge: "Add a transfer charge",
      extra: "Add an extra",
      charges: "Add charges",
    };
    ok(
      rn.role === "group" &&
        rn.group === group &&
        JSON.stringify(rn.rows) === JSON.stringify(kinds.map(k => NAMES[k])) &&
        adds.every(([v, txt]) => txt === want[v]) &&
        (name === "a borrow's Edit" || rn.focus === focus),
      name +
        ": the card is the group “" +
        group +
        "”, each row named, its button says what it adds " +
        JSON.stringify([rn, adds])
    );
  }
  await page.evaluate(() => (closePop(), closeSheet2(), closeSheet()));
  await settle();

  // ---- 7e. paid more than owed: a dialog named and described, its three answers in words, the sheet behind hidden;
  // Escape saves nothing and gives the focus back to the button that paid
  await page.evaluate(() => loanOpen("L"));
  await settle();
  await page.fill("#f-amt", "100");
  const before = await page.evaluate(() => S.txns.length);
  await page.click('#sheet [data-act="loan-pay"]');
  await settle();
  const ovp = await page.evaluate(() => {
    const d = document.querySelector("#pop .dialog"),
      name = d && document.getElementById(d.getAttribute("aria-labelledby")),
      desc = d && document.getElementById(d.getAttribute("aria-describedby"));
    return (
      d && {
        role: d.getAttribute("role"),
        name: name && name.textContent,
        desc: desc && desc.textContent,
        answers: [...d.querySelectorAll("button")].map(b => b.textContent.trim()).filter(Boolean),
        focus: d.contains(document.activeElement),
        behind: $("#sheet").getAttribute("aria-hidden") === "true" && $("#sheet").inert,
      }
    );
  });
  ok(
    ovp &&
      ovp.role === "alertdialog" &&
      ovp.name === "Sam paid $40.00 more" &&
      /Sam owed you \$60\.00/.test(ovp.desc) &&
      ovp.answers.length === 3 &&
      ovp.focus &&
      ovp.behind,
    "paid more than owed: an alertdialog named and described, three answers in words, focused, the sheet hidden " +
      JSON.stringify(ovp)
  );
  await page.keyboard.press("Escape");
  await settle();
  ok(
    await page.evaluate(
      n => !$("#pop").innerHTML && document.activeElement.dataset.act === "loan-pay" && S.txns.length === n,
      before
    ),
    "Escape saves nothing and gives the focus back to the pay button"
  );
  await page.evaluate(() => closeSheet());
  await settle();

  // the loan's sheet was opened from its row, and the loan goes: the focus lands on a button, never on the page itself
  const kept = await page.evaluate(() => {
    closeSheet();
    const s = JSON.stringify(S);
    V.screen = loan("L").kind === "lend" ? "assets" : "liabs";
    render();
    const row = /** @type {HTMLElement} */ (document.querySelector('#app [data-act="loan-open"][data-v="L"]'));
    row.focus();
    row.click();
    return s;
  });
  await settle();
  await page.click('#sheet [data-act="loan-del"]');
  await settle();
  await page.evaluate(() =>
    /** @type {HTMLElement} */ (
      [...document.querySelectorAll("#pop button")].find(b => b.textContent.trim() === "Delete")
    ).click()
  );
  await settle();
  const gone = await page.evaluate(() => [!loan("L"), $("#sheet").innerHTML, document.activeElement.tagName]);
  ok(JSON.stringify(gone) === '[true,"","BUTTON"]', "a loan deleted in its sheet: the focus is on a button " + gone);
  await page.evaluate(s => {
    S = migrate(JSON.parse(s));
    V.screen = "home";
    commit();
    render();
  }, kept);
  await settle();

  // ---- 7f. chips (a draw's parts in History's opened row and under the loan sheet's figure): each its words over its
  // figure, read as text, nothing hidden from TalkBack
  for (const [where, open, sel] of [
    ["History", () => (openHistory({ who: "Noor" }), rowToggle($('#app .tx[data-v="nd"]'), "nd")), "#app .txo"],
    ["the loan sheet", () => loanOpen("N"), "#sheet .hero"],
  ]) {
    await page.evaluate(open);
    await settle();
    const chips = await page.evaluate(
      sel =>
        [...document.querySelectorAll(sel + " .lpart")].map(c => [
          (c.querySelector(".lpc") || {}).textContent,
          (c.querySelector(".lpv") || {}).textContent,
          !!c.closest("[aria-hidden=true]"),
        ]),
      sel
    );
    ok(
      chips.length === 3 && chips.every(([w, v, h]) => w && /\$\d/.test(v) && !h),
      where + ": the chips say their words and figures " + JSON.stringify(chips)
    );
    await page.evaluate(() => (closeSheet(), (V.screen = "home"), render()));
    await settle();
  }

  // ---- 7h. a balance fix's receipt (fixes.js) is a list TalkBack steps through: one item per line, each read
  // "words, figure" (a hidden comma between them), nothing hidden from it
  const rcpt = await page.evaluate(d5 => {
    S.txns.push(
      {
        id: "fzl",
        ts: 50,
        date: d5,
        type: "expense",
        amount: 12.4,
        account: "a",
        cat: "food",
        note: "",
        payee: "Market",
      },
      { id: "fz", ts: 51, date: today(), type: "adjust", amount: -7.6, was: -20, account: "a", note: "" }
    );
    Object.assign(entry("fzl"), { fromFix: "fz", fixAmt: 12.4 });
    commit();
    openHistory();
    rowToggle($('#app .tx[data-v="fz"]'), "fz");
    const r = $("#app .txo .rcpt"),
      out = r && {
        list: r.tagName + " " + r.getAttribute("role"),
        items: [...r.children].map(l => l.tagName + " " + l.textContent.replace(/\u2060/g, "")),
        hidden: !!r.closest("[aria-hidden=true]") || !!r.querySelector("[aria-hidden=true], [role=img]"),
      };
    S.txns = S.txns.filter(x => x.id !== "fz" && x.id !== "fzl");
    commit();
    V.screen = "home";
    render();
    return out;
  }, d5);
  ok(
    !!rcpt &&
      rcpt.list === "UL list" &&
      JSON.stringify(rcpt.items) ===
        JSON.stringify([
          "LI Balance fix, −$20.00",
          "LI Market · " + (await page.evaluate(d => shortDay(d), d5)) + ", −$12.40",
          "LI Not found yet, −$7.60",
        ]) &&
      !rcpt.hidden,
    "a balance fix's receipt is a list read line by line " + JSON.stringify(rcpt)
  );

  // ---- 7i. the entry form's fix option (sheets.js): the whole card is one switch named after the fix, its line read as
  // its description; 56px tall; Space flips it and the focus stays on it
  await page.evaluate(d5 => {
    S.txns.push({ id: "fz", ts: 51, date: today(), type: "adjust", amount: -20, account: "a", note: "" });
    commit();
    txSheet(null, "expense", "food");
    pickAccount("a");
    $("#f-amt").value = "5";
    setDateField($("#f-date"), d5);
    formPreview();
  }, d5);
  await settle(); // the form has put the focus in its amount (focusAmt)
  await page.focus("#fx-opts .fxo");
  const fxo = () =>
    page.evaluate(() => {
      const b = $("#fx-opts .fxo");
      return {
        tag: b.tagName + " " + b.getAttribute("role"),
        on: b.getAttribute("aria-checked"),
        name: b.getAttribute("aria-label"),
        desc: (document.getElementById(b.getAttribute("aria-describedby")) || {}).textContent,
        h: b.getBoundingClientRect().height,
        focus: document.activeElement === b,
        sw: b.querySelector(".sw").getAttribute("aria-hidden"),
      };
    });
  const fo1 = await fxo();
  await page.keyboard.press("Space");
  await settle();
  const fo2 = await fxo();
  ok(
    fo1.tag === "BUTTON switch" &&
      fo1.on === "false" &&
      fo1.name === "Part of today’s fix" &&
      /^Bank becomes \$[\d,.]+$/.test(fo1.desc) &&
      fo1.h >= 56 &&
      fo1.sw === "true" &&
      fo2.on === "true" &&
      /^Bank stays \$[\d,.]+$/.test(fo2.desc) &&
      fo2.focus,
    "the fix option is one switch, named and described, 56px, flipped by Space " + JSON.stringify([fo1, fo2])
  );
  await page.evaluate(() => {
    closeSheet();
    S.txns = S.txns.filter(x => x.id !== "fz");
    commit();
  });
  await settle();

  // ---- 7g. the Charges grey (CHARGES_C) carries meaning as a part of a drawing: Home's ring slice, the Summary pie's
  // slice and the dot on its Charges line each stand out 3:1 against what lies behind them, in light and dark; and
  // never by colour alone: the slice has its label, the line its word
  for (const th of ["light", "dark"]) {
    const g = await page.evaluate(th => {
      S.settings.theme = th;
      applyTheme();
      if (!S.accounts.some(a => a.id === "b"))
        S.accounts.push({ id: "b", name: "Wallet", type: "wallet", currency: "USD", opening: 0 });
      if (!S.txns.some(x => x.id === "tr"))
        S.txns.push(
          { id: "tr", ts: 7, date: today(), type: "transfer", amount: 10, account: "a", to: "b", feeId: "tf" },
          { id: "tf", ts: 8, date: today(), type: "expense", amount: 2.5, account: "a", cat: "other", feeOf: "tr" }
        );
      V.cur = "USD";
      V.screen = "home";
      render();
      const hex = c =>
        "#" +
        c
          .match(/[\d.]+/g)
          .slice(0, 3)
          .map(v => (+v).toString(16).padStart(2, "0"))
          .join("");
      /* the colour behind e: the first ancestor with a background */
      const behind = e => {
        for (let p = e.parentElement; p; p = p.parentElement) {
          const b = getComputedStyle(p).backgroundColor;
          if (!/rgba\(.*, 0\)$|transparent/.test(b)) return hex(b);
        }
        return hex(getComputedStyle(document.body).backgroundColor);
      };
      const slice = document.querySelector('#ring circle[stroke="' + CHARGES_C + '"]'),
        out = {
          ring: slice ? +contrast(CHARGES_C, behind(slice.closest("svg"))).toFixed(2) : 0,
          label: (document.querySelector("#ring .rchg") || {}).textContent || "",
        };
      summarySheet();
      $('#sheet [data-act="sm-mode"][data-v="m"]').click();
      const pie = [...document.querySelectorAll("#sm .smpie path")].find(p => p.getAttribute("fill") === CHARGES_C),
        dot = document.querySelector("#sm .smtop .chdot");
      out.pie = pie ? +contrast(CHARGES_C, behind(pie.closest("svg"))).toFixed(2) : 0;
      out.dot = dot ? +contrast(hex(getComputedStyle(dot).backgroundColor), behind(dot)).toFixed(2) : 0;
      out.line = dot ? dot.closest(".tx").getAttribute("aria-label") + " | " + dot.closest(".tx").textContent : "";
      out.pieHidden = document.querySelector("#sm .smpie svg").getAttribute("aria-hidden") === "true";
      closeSheet();
      return out;
    }, th);
    ok(
      g.ring >= 3 && g.pie >= 3 && g.dot >= 3,
      th + ": the Charges grey stands out 3:1 as the ring's slice, the pie's and the line's dot " + JSON.stringify(g)
    );
    ok(
      /^Charges\$2\.50$/.test(g.label) && /^Charges, \$2\.50/.test(g.line) && /Charges/.test(g.line.split(" | ")[1]),
      th + ": the grey is never alone: the slice has its label, the line its word " + JSON.stringify(g)
    );
    ok(g.pieHidden, th + ": the pie is a drawing, its names in the list under it");
  }
  await page.evaluate(() => {
    S.settings.theme = "light";
    applyTheme();
    S.txns = S.txns.filter(x => x.id !== "tr" && x.id !== "tf");
    S.accounts = S.accounts.filter(a => a.id !== "b");
    render();
  });

  // ---- 8. the stacked-button dialogs: named and described for TalkBack, focus inside, back where it was
  await page.evaluate(() => (closePop(), closeSheet2(), closeSheet()));
  await page.evaluate(() => ((V.screen = "settings"), render()));
  await settle();
  await page.focus('[data-act="wipe"]');
  await page.evaluate(() => wipeAll());
  await settle();
  const cdA = await page.evaluate(() => {
    const d = document.querySelector("#pop .dialog"),
      name = document.getElementById(d.getAttribute("aria-labelledby")),
      desc = document.getElementById(d.getAttribute("aria-describedby"));
    return {
      role: d.getAttribute("role"),
      name: name && name.textContent,
      desc: desc && desc.textContent,
      focus: d.contains(document.activeElement) || d === document.activeElement,
      behind: $("#app").inert && $("#app").getAttribute("aria-hidden") === "true",
      labelled: [...d.querySelectorAll("button")].every(b => b.textContent.trim()),
    };
  });
  ok(
    cdA.role === "alertdialog" && cdA.name && cdA.desc && cdA.focus && cdA.behind && cdA.labelled,
    "a stacked-button dialog is an alertdialog with a name and a description, focused, the page behind hidden " +
      JSON.stringify(cdA)
  );
  await page.click("#pop .cd-destroy");
  await settle();
  ok(
    await page.evaluate(() => {
      const d = document.querySelector("#pop .dialog");
      return !!d && (d.contains(document.activeElement) || d === document.activeElement);
    }),
    "its second step takes the focus too"
  );
  await page.keyboard.press("Escape");
  await settle();
  ok(
    await page.evaluate(() => !$("#pop").innerHTML && document.activeElement.dataset.act === "wipe"),
    "Escape closes both steps and the focus is back on Delete all data"
  );
  /* an account's Delete: the question, its switch (a named switch, its line as the description) and the Move picker */
  const del = await page.evaluate(() => {
    const was = [S.txns, S.accounts];
    S.accounts = S.accounts.concat(
      ["da", "db"].map(id => ({
        id,
        name: "Acc " + id,
        type: "cash",
        currency: S.accounts[0].currency,
        opening: 0,
        archived: false,
      }))
    );
    const e = { ts: 1, date: today(), amount: 5, note: "" };
    S.txns = S.txns.concat([
      { ...e, id: "d1", type: "transfer", account: "da", to: "db" },
      { ...e, id: "d2", type: "expense", cat: "food", account: "db" },
    ]);
    const look = () => {
      const d = $("#pop .dialog"),
        by = (n, a) => (document.getElementById(n.getAttribute(a) || "") || {}).textContent,
        sw = d.querySelector('[role="switch"]');
      return {
        role: d.getAttribute("role"),
        name: d.getAttribute("aria-label") || by(d, "aria-labelledby"),
        desc: by(d, "aria-describedby"),
        sw: sw && [sw.querySelector(".t").textContent, by(sw, "aria-describedby"), sw.getAttribute("aria-checked")],
        labelled: [...d.querySelectorAll("button")].every(b => b.textContent.trim()),
        low: Math.round(Math.min(...[...d.querySelectorAll(".cd-btns .btn, .cdsw")].map(b => b.offsetHeight))),
        pressed: [...d.querySelectorAll("[aria-pressed]")].map(b => b.getAttribute("aria-pressed")),
        icons: [...d.querySelectorAll("svg")].every(
          x => x.getAttribute("aria-hidden") === "true" || x.closest("[aria-hidden]")
        ),
      };
    };
    accOpen("db");
    deleteAccount("db");
    const q = look();
    $("#pop .cd-keep").click();
    const m = look();
    closePop();
    closeSheet();
    [S.txns, S.accounts] = was;
    return { q, m };
  });
  ok(
    del.q.role === "alertdialog" &&
      del.q.name === "Delete Acc db?" &&
      /2 entries/.test(del.q.desc) &&
      del.q.sw[2] === "true" &&
      /^Keep/.test(del.q.sw[0]) &&
      !!del.q.sw[1] &&
      del.q.low >= 48 &&
      del.q.labelled &&
      del.q.icons,
    "an account's Delete asks in a named dialog, its switch says what it keeps " + JSON.stringify(del.q)
  );
  ok(
    del.m.role === "alertdialog" && !!del.m.name && !!del.m.desc && del.m.labelled && del.m.pressed.length > 0,
    "its Move picker says which account is picked " + JSON.stringify(del.m)
  );

  // ---- design round, task 9: the emblem is its own 48dp button; the net worth card; History's Select icon
  {
    await page.evaluate(() => {
      render();
      catForm("food", "out");
    });
    await settle();
    const e = await page.evaluate(() => {
      const b = $('#sheet .cprevbtn[data-act="f-icon"]'),
        r = b.getBoundingClientRect(),
        pen = b.querySelector(":scope > .ic");
      const veil = getComputedStyle(b, "::after").backgroundColor;
      return {
        name: b.getAttribute("aria-label"),
        w: r.width,
        h: r.height,
        pen: !!pen && getComputedStyle(pen).color,
        veil,
        textBtn: !!$('#sheet .btn.text[data-act="f-icon"]'),
        count: document.querySelectorAll('#sheet [data-act="f-icon"]').length,
      };
    });
    ok(e.name === "Change emblem", "the emblem button is called Change emblem for TalkBack");
    ok(e.w >= 48 && e.h >= 48, "the emblem button is at least 48px: " + e.w + "x" + e.h);
    ok(
      e.pen === "rgb(255, 255, 255)" && /rgba\(0, 0, 0, 0\.5\)/.test(e.veil),
      "a white pen over a 50% dark veil: " + e.pen + " " + e.veil
    );
    ok(!e.textBtn && e.count === 1, "the 'Change emblem' text button is gone");
    await page.click('#sheet .cprevbtn[data-act="f-icon"]');
    await settle();
    ok(await page.evaluate(() => !!$("#ic-q") || !!$("#sheet2 .icgrid, #sheet .icgrid")), "it opens the emblem picker");
    await page.evaluate(() => {
      closeSheet();
      closeSheet();
    });
    await settle();

    // net worth: no explaining line, the same soft container as You owe, both themes; still named
    for (const scheme of ["light", "dark"]) {
      await page.evaluate(th => {
        S.settings.theme = th;
        applyTheme();
        V.screen = "assets";
        render();
      }, scheme);
      await settle();
      const n = await page.evaluate(() => {
        const c = $(".sumcard.soft"),
          cs = getComputedStyle(c),
          sc = getComputedStyle(document.documentElement).getPropertyValue("--secondary-container").trim();
        const probe = document.createElement("i");
        probe.style.background = sc;
        document.body.append(probe);
        const want = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return { text: c.textContent, bg: cs.backgroundColor, want, small: !!c.querySelector(".small"), fg: cs.color };
      });
      ok(
        /^Net worth/.test(n.text) && !n.small && !/minus what you owe/.test(n.text),
        scheme + ": net worth has its title and no explaining line: " + n.text
      );
      ok(n.bg === n.want, scheme + ": net worth uses the soft container " + n.bg);
      const rgb = x =>
        x
          .match(/[\d.]+/g)
          .slice(0, 3)
          .map(Number);
      const lum = c => {
        const f = v => ((v /= 255) <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
        return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
      };
      const a = lum(rgb(n.bg)),
        b = lum(rgb(n.fg));
      ok((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5, scheme + ": net worth text passes AA");
    }
    await page.evaluate(() => {
      S.settings.theme = "light";
      applyTheme();
    });

    // History's Select icon is the outlined checklist (not the old checked box), 48px, still named Select
    await page.evaluate(() => {
      V.screen = "history";
      render();
    });
    await settle();
    const sel = await page.evaluate(() => {
      const b = $('[data-act="sel-start"]');
      return (
        b && {
          name: b.getAttribute("aria-label"),
          same: b.querySelector("path").getAttribute("d") === P.checklist,
          old: "checkbox" in P,
          w: b.getBoundingClientRect().width,
        }
      );
    });
    ok(
      sel && sel.name === "Select entries" && sel.same && sel.w >= 48 && !sel.old,
      "History's Select icon is the checklist: " + (sel && sel.name)
    );
    ok(
      !(await page.evaluate(() => Object.keys(window.TALLY_ICONS).some(k => /checklist|deselect/i.test(k)))),
      "the checklist is not offered as a category emblem"
    );

    // archived entries (docs/specs/history-archive.md, B): History's archive button and Archive selected are named and
    // 48px; the Archived screen's headings are headings, its opened row says so, and Back gives the focus to the icon
    const named = sel =>
      page.evaluate(sel => {
        const b = $(sel),
          r = b && b.getBoundingClientRect();
        return (
          b && {
            name: b.getAttribute("aria-label"),
            tap: r.width >= 48 && r.height >= 48,
            mute: [...b.querySelectorAll("svg")].every(s => s.getAttribute("aria-hidden") === "true"),
          }
        );
      }, sel);
    const id = await page.evaluate(() => {
      const t = histRows(S.txns)[0];
      archiveEntries([t.id], true);
      commit();
      V.screen = "history";
      render();
      return t.id;
    });
    await settle();
    const icon = await named('#app .hbar [data-act="arch-open"]');
    ok(
      icon && icon.name === "Archived entries" && icon.tap && icon.mute,
      "History's archive button, on the Filters line, is called “Archived entries”, 48px: " + JSON.stringify(icon)
    );
    await page.evaluate(() => {
      V.sel = new Set([histRows(S.txns)[0].id]);
      render();
    });
    const sa = await named('#app [data-act="sel-arch"]');
    ok(
      sa && sa.name === "Archive selected" && sa.tap && sa.mute,
      "Archive selected is named, 48px: " + JSON.stringify(sa)
    );
    await page.evaluate(() => {
      V.sel = null;
      render();
    });
    await page.click('#app [data-act="arch-open"]');
    await settle();
    await page.click('#app .tx[data-v="' + id + '"]');
    await settle();
    const ar = await page.evaluate(id => {
      const row = $('#app .tx[data-v="' + id + '"]');
      return {
        back: $("#app .appbar button").getAttribute("aria-label"),
        title: $("#app .appbar h1").textContent,
        month: [...document.querySelectorAll("#app .hmon")].map(
          h => h.getAttribute("role") + h.getAttribute("aria-level")
        ),
        day: [...document.querySelectorAll("#app .dayh")].map(
          h => h.getAttribute("role") + h.getAttribute("aria-level")
        ),
        open: row.getAttribute("aria-expanded"),
        acts: [...document.querySelectorAll("#app .txo .acts button")].map(b => b.textContent),
      };
    }, id);
    ok(
      ar.back === "Back" &&
        ar.title === "Archived" &&
        ar.month.length === 1 &&
        ar.month.every(m => m === "heading2") &&
        ar.day.length === 1 &&
        ar.day.every(d => d === "heading3") &&
        ar.open === "true" &&
        JSON.stringify(ar.acts) === JSON.stringify(["Unarchive", "Copy", "Delete"]),
      "the Archived screen: Back, its title, month and day headings, the opened row and its actions " +
        JSON.stringify(ar)
    );
    await page.click('#app [data-act="arch-back"]');
    await settle();
    ok(
      (await page.evaluate(() => [V.screen, document.activeElement.dataset.act].join())) === "history,arch-open",
      "Back gives the focus to the archive button"
    );
    // archived entries in search (spec C): Settings' switch is a named switch, 48px; an archived match says
    // "Archived" in words (its box is hidden from TalkBack), in its line's own colour: not colour alone
    await page.evaluate(() => {
      V.screen = "settings";
      render();
    });
    await settle();
    const sw = await page.evaluate(() => {
      const b = $('#app [data-act="search-arch"]'),
        r = b && b.getBoundingClientRect();
      return (
        b && {
          role: b.getAttribute("role"),
          name: b.getAttribute("aria-label"),
          on: b.getAttribute("aria-checked"),
          w: r.width,
          h: r.height,
        }
      );
    });
    ok(
      sw &&
        sw.role === "switch" &&
        sw.name === "Archived entries in search" &&
        sw.on === "false" &&
        sw.w >= 48 &&
        sw.h >= 48,
      "Settings → History: the switch is named “Archived entries in search”, a switch, 48px " + JSON.stringify(sw)
    );
    await page.click('#app [data-act="search-arch"]');
    await settle();
    ok(
      (await page.evaluate(() => $('#app [data-act="search-arch"]').getAttribute("aria-checked"))) === "true" &&
        (await page.evaluate(() => document.activeElement.dataset.act)) === "search-arch",
      "tapped, it says it is on and keeps the focus"
    );
    const mk = await page.evaluate(id => {
      const t = entry(id),
        words = (t.payee || catName(cat(t.cat)) || "").split(/\s+/)[0];
      openFind();
      $("#find-q").value = HF.q = words;
      findDraw();
      const r = $('#app .tx[data-v="' + id + '"]'),
        m = r && r.querySelector(".s .tarch"),
        s = r && r.querySelector(".s");
      const out = r && {
        name: r.textContent,
        word: m && m.textContent,
        mute: !!m && [...m.querySelectorAll("svg")].every(x => x.getAttribute("aria-hidden") === "true"),
        colour: !!m && getComputedStyle(m).color === getComputedStyle(s).color,
        others: [...document.querySelectorAll("#app .tx[data-v] .tarch")].map(e => e.closest(".tx").dataset.v),
      };
      /* selecting in that search: the archived match can't be selected, and says so (Ruling O) */
      V.sel = new Set();
      render();
      const q = $('#app .tx[data-v="' + id + '"]');
      if (out)
        out.sel = q && {
          disabled: q.getAttribute("aria-disabled"),
          pressed: q.getAttribute("aria-pressed"),
          act: q.dataset.act || "",
          same: q.textContent === out.name,
        };
      V.sel = null;
      findEnd();
      V.screen = "settings";
      render();
      return out;
    }, id);
    ok(
      mk &&
        /Archived/.test(mk.name) &&
        mk.word === "Archived" &&
        mk.mute &&
        mk.colour &&
        JSON.stringify(mk.others) === JSON.stringify([id]),
      "an archived match says “Archived” in words, its box hidden, in its line's colour " + JSON.stringify(mk)
    );
    ok(
      mk && mk.sel && mk.sel.disabled === "true" && mk.sel.pressed === null && !mk.sel.act && mk.sel.same,
      "while selecting, an archived match is read as unavailable (aria-disabled), its name unchanged " +
        JSON.stringify(mk && mk.sel)
    );
    await page.click('#app [data-act="search-arch"]');
    await settle();
    await page.evaluate(id => {
      archiveEntries([id], false);
      commit();
    }, id);
    await page.evaluate(() => {
      V.screen = "home";
      render();
    });
  }

  // ---- Settings' pinned header (docs/specs/history-archive.md, D): the bar and the heading of the section in view
  // stay at the top, the next heading pushes the old one up, a thin line under the held heading only; the same
  // sideways and on tablets; a control the focus moves to is never left under them; TalkBack's order is unchanged
  for (const sz of [
    { id: "phone", w: 393, h: 852, s: 1 },
    { id: "small 1.3x", w: 320, h: 640, s: 1.3 },
    { id: "sideways", w: 800, h: 360, s: 1 },
    { id: "sideways 1.3x", w: 740, h: 360, s: 1.3 },
    { id: "tablet", w: 800, h: 1280, s: 1 },
    { id: "tablet sideways", w: 1280, h: 800, s: 1.3 },
  ]) {
    const c = await browser.newContext({
      viewport: { width: sz.w, height: sz.h },
      screen: { width: sz.w, height: sz.h },
      isMobile: true,
      hasTouch: true,
      locale: "en-US",
    });
    await c.addInitScript(s => {
      window.Android = {
        setReminders() {},
        takeActions: () => "[]",
        getColors: () => null,
        setBars() {},
        requestNotifications() {},
        fontScale: () => s,
      };
    }, sz.s);
    const sp = await c.newPage();
    sp.on("pageerror", e => errors.push(e.message));
    await sp.goto(appUrl);
    await sp.evaluate(() =>
      localStorage.setItem(
        "tally:v1",
        JSON.stringify({
          v: 6,
          settings: { cur: "USD", clock: "24", lastCheck: today(), dragTip: true },
          accounts: [{ id: "a", name: "Bank", type: "bank", currency: "USD", opening: 1 }],
          txns: [],
        })
      )
    );
    await sp.reload();
    await sp.evaluate(() => {
      V.screen = "settings";
      render();
    });
    const frame = () => sp.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    await frame();
    const tag = sz.id + ": ";
    /* the reading order before anything scrolls: the accessibility tree of the screen */
    const tree = await sp.locator("#app").ariaSnapshot();
    /* what the window shows at the top: the bar, the heading under it and its line, and whatever else is in view */
    const look = () =>
      sp.evaluate(() => {
        const box = e => e.getBoundingClientRect(),
          bar = box($("#app .appbar")),
          cx = bar.left + bar.width / 2,
          at = (x, y) => document.elementFromPoint(x, y) || { closest: () => null },
          heads = [...document.querySelectorAll("#app .sec")],
          probe = document.createElement("div");
        probe.style.color = "var(--outline-variant)";
        document.body.appendChild(probe);
        const outline = getComputedStyle(probe).color;
        probe.remove();
        const line = h =>
          parseFloat(getComputedStyle(h).borderBottomWidth) > 0 &&
          getComputedStyle(h).borderBottomColor !== "rgba(0, 0, 0, 0)"
            ? getComputedStyle(h).borderBottomWidth + " " + getComputedStyle(h).borderBottomColor
            : "";
        /* the heading at the top: the one right under the bar, or the one cut by it */
        const head = heads.find(h => box(h).bottom > bar.bottom + 1 && box(h).top < bar.bottom + 12),
          hb = head && box(head);
        /* nothing of a section shows between the bar and the held heading's bottom */
        let leak = "";
        if (hb)
          for (let y = 2; y < hb.bottom - 1; y += 3) {
            const e = at(cx, y);
            if (!e.closest(".appbar, .sec") && !e.closest(".hpin")) leak = leak || e.className || e.tagName;
          }
        return {
          y: scrollY,
          barTop: bar.top,
          barBottom: bar.bottom,
          barHit: !!at(cx, bar.top + bar.height / 2).closest(".appbar"),
          head: head ? head.textContent.trim() : "",
          headTop: hb ? hb.top : -1,
          headBottom: hb ? hb.bottom : -1,
          headHit: !!hb && at(cx, hb.top + hb.height / 2) === head,
          line: head ? line(head) : "",
          outline: "1px " + outline,
          /* the headings in view that aren't held: no line */
          others: heads
            .filter(h => h !== head && box(h).top > (hb ? hb.bottom : bar.bottom) && box(h).top < innerHeight)
            .map(h => [h.textContent.trim(), line(h)]),
          leak,
        };
      });
    const headY = name =>
      sp.evaluate(name => {
        const h = [...document.querySelectorAll("#app .sec")].find(x => x.textContent.trim() === name);
        return h.getBoundingClientRect().top + scrollY;
      }, name);
    /* at the top: the first heading isn't held, so no line under any heading */
    let L = await look();
    ok(
      L.y === 0 && L.others.every(o => o[1] === "") && (L.head === "" || L.line === ""),
      tag + "unscrolled, no heading has the line " + JSON.stringify(L)
    );
    /* halfway through Region (the next section is Privacy) */
    const reg = await headY("Region"),
      priv = await headY("Privacy");
    await sp.evaluate(y => scrollTo(0, y), Math.round(reg + (priv - reg) / 2));
    await frame();
    L = await look();
    ok(L.y > 0, tag + "scrolled halfway through Region: " + L.y);
    ok(Math.abs(L.barTop) < 1 && L.barHit, tag + "the bar stays at the top " + JSON.stringify(L));
    ok(
      L.head === "Region" && L.headHit && L.headTop >= L.barBottom - 0.5 && L.headTop <= L.barBottom + 6,
      tag + "Region's heading stays right under it " + JSON.stringify(L)
    );
    ok(L.line === L.outline, tag + "a thin line in the outline-variant colour under it " + JSON.stringify(L));
    ok(
      L.others.every(o => o[1] === ""),
      tag + "the headings below have no line " + JSON.stringify(L.others)
    );
    ok(!L.leak, tag + "nothing of the section shows above the heading's bottom: " + L.leak);
    const pinnedTop = L.headTop;
    /* the hand-over: the next heading (Privacy's) reaches Region's and pushes it up */
    const nextNow = await sp.evaluate(
      () =>
        [...document.querySelectorAll("#app .sec")]
          .find(x => x.textContent.trim() === "Privacy")
          .getBoundingClientRect().top
    );
    await sp.evaluate(d => scrollBy(0, d), Math.round(nextNow - L.headBottom + 12));
    await frame();
    const hand = await sp.evaluate(() => {
      const r = n =>
        [...document.querySelectorAll("#app .sec")].find(x => x.textContent.trim() === n).getBoundingClientRect();
      return { reg: r("Region"), next: r("Privacy") };
    });
    ok(
      hand.reg.top < pinnedTop - 4 && hand.reg.bottom <= hand.next.top + 0.5 && hand.next.top - hand.reg.bottom < 30,
      tag + "the next heading (Privacy's) pushes Region's up " + JSON.stringify(hand)
    );
    /* then takes its place, halfway through Reminders */
    const rem2 = await headY("Reminders"),
      hist = await headY("History");
    await sp.evaluate(y => scrollTo(0, y), Math.round(rem2 + (hist - rem2) / 2));
    await frame();
    L = await look();
    ok(
      L.head === "Reminders" && L.headHit && Math.abs(L.headTop - pinnedTop) < 1 && L.line === L.outline,
      tag + "then Reminders' heading takes its place, with the line " + JSON.stringify(L)
    );
    ok(Math.abs(L.barTop) < 1 && L.barHit && !L.leak, tag + "the bar still above it " + JSON.stringify(L));
    /* the focus moved (TalkBack, a keyboard) to a control under the pinned part: it comes out below it */
    const below = () =>
      sp.evaluate(() => {
        /* the whole 48px box, a switch's clear bands above and below its track too (its scroll-margin) */
        const e = document.activeElement,
          r = e.getBoundingClientRect(),
          bar = $("#app .appbar").getBoundingClientRect(),
          held = [...document.querySelectorAll("#app .sec")]
            .map(h => h.getBoundingClientRect())
            .filter(h => h.top <= bar.bottom + 6 && h.bottom > bar.bottom),
          top = Math.max(bar.bottom, ...held.map(h => h.bottom)),
          hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return {
          act: e.dataset.act + (e.dataset.v ? ":" + e.dataset.v : ""),
          top: r.top,
          under: top,
          ok: r.top >= top - 0.5 && r.bottom <= innerHeight + 0.5 && !!hit && (hit === e || e.contains(hit)),
        };
      });
    /* keyboard: Shift+Tab back to the nudge's switch, scrolled under the pinned part */
    await sp.evaluate(() => {
      $('#app [data-act="check-form"]').focus({ preventScroll: true });
      const s = $('#app [data-act="rem-daily"]').getBoundingClientRect();
      scrollBy(0, s.top - $("#app .appbar").getBoundingClientRect().bottom - 2);
    });
    await frame();
    await sp.keyboard.press("Shift+Tab");
    await frame();
    let F = await below();
    ok(
      F.act === "rem-daily" && F.ok && F.under >= 60,
      tag + "Shift+Tab to a control under the pinned part brings it out " + JSON.stringify(F)
    );
    /* focus() (TalkBack's focus moves the input focus too) to a control of the section above, behind the bar */
    await sp.evaluate(() => {
      const s = $('#app [data-v="week"]').getBoundingClientRect();
      scrollBy(0, s.top - $("#app .appbar").getBoundingClientRect().bottom + 4);
      $('#app [data-v="week"]').focus();
    });
    await frame();
    F = await below();
    ok(
      F.act === "choices:week" && F.ok && F.under >= 60,
      tag + "focus() on a control under the pinned part brings it out " + JSON.stringify(F)
    );
    /* TalkBack's order: the same tree scrolled as at the top; the bar first, then each heading before its section */
    ok((await sp.locator("#app").ariaSnapshot()) === tree, tag + "the accessibility tree is unchanged by scrolling");
    const order = await sp.evaluate(() => {
      const all = [...document.querySelectorAll("#app *")],
        heads = [...document.querySelectorAll("#app .sec")];
      return {
        first: (all.find(e => e.matches("header, h1, button, a, .sec")) || {}).tagName,
        h1: $("#app h1").textContent,
        heads: heads.map(h => h.textContent.trim()),
        roles: heads.filter(h => h.getAttribute("role") || h.getAttribute("aria-level")).length,
        hidden: document.querySelectorAll("#app [aria-hidden=true]:not(svg):not(.ic)").length,
      };
    });
    ok(
      order.first === "HEADER" &&
        order.h1 === "Settings" &&
        JSON.stringify(order.heads) ===
          JSON.stringify([
            "Look and feel",
            "Region",
            "Privacy",
            "Reminders",
            "History",
            "Spending categories",
            "Received categories",
            "Your data",
            "About",
          ]) &&
        order.roles === 0,
      tag + "the bar first, then the section headings in order, as before " + JSON.stringify(order)
    );
    /* a long heading (a long word in another language, large text): it wraps, whole, and the room kept above a
       control scrolled to grows with it */
    if (sz.w === 320) {
      const lw = await sp.evaluate(() => {
        const h = [...document.querySelectorAll("#app .sec")].find(x => x.textContent.trim() === "Region");
        h.textContent = "Region, Sprache und Zahlenformat für Beträge und Datumsangaben";
        histPinSet();
        const r = h.getBoundingClientRect(),
          bar = $("#app .appbar").getBoundingClientRect();
        return {
          cut: h.scrollWidth > h.clientWidth + 1,
          lines: Math.round(r.height / parseFloat(getComputedStyle(h).lineHeight || "20")),
          pad: parseFloat(document.documentElement.style.scrollPaddingTop) || 0,
          need: bar.bottom + r.height,
        };
      });
      ok(
        !lw.cut && lw.lines > 1 && lw.need > 64 && lw.pad >= lw.need - 1,
        tag + "a long heading wraps, and the room above the focus grows " + JSON.stringify(lw)
      );
      await sp.evaluate(() => render());
    }
    /* dragging a category up towards a ring whose top is hidden under the pinned part: the page scrolls along (the
       drag's top edge counts from the pinned part's bottom, not the window's top) */
    if (sz.id === "phone") {
      await sp.evaluate(() => render());
      const cdp = await c.newCDPSession(sp);
      const T = (type, x, y) =>
        cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
      const at = await sp.evaluate(() => {
        const pad = parseFloat(document.documentElement.style.scrollPaddingTop) || 0,
          ring = $("#app .ring.edit");
        scrollBy(0, ring.getBoundingClientRect().top - (pad - 30));
        /* the lowest tile in view, to lift */
        const t = [...ring.querySelectorAll(".tile")]
          .map(e => e.getBoundingClientRect())
          .filter(r => r.bottom < innerHeight - 10)
          .sort((a, b) => b.top - a.top)[0];
        return { x: t.left + t.width / 2, y: t.top + t.height / 2, pad, ring: ring.getBoundingClientRect().top };
      });
      const y0 = await sp.evaluate(() => scrollY);
      await sp.waitForTimeout(200); // at rest: a touch that stops a rolling list lifts nothing
      await T("touchStart", at.x, at.y);
      await sp.waitForTimeout(450);
      for (let k = 1; k <= 6; k++) {
        await T("touchMove", at.x, at.y + ((at.pad + 30 - at.y) * k) / 6);
        await sp.waitForTimeout(16);
      }
      for (let k = 0; k < 6; k++) {
        await T("touchMove", at.x + (k % 2), at.pad + 30);
        await sp.waitForTimeout(16);
      }
      const drag = await sp.evaluate(y0 => ({ lifted: !!document.querySelector(".ghost"), up: y0 - scrollY }), y0);
      await T("touchEnd");
      await sp.waitForTimeout(400);
      ok(
        drag.lifted && drag.up >= 20 && at.ring < at.pad && at.ring > 0,
        tag + "a category dragged up to a ring under the pinned part scrolls the page " + JSON.stringify([at, drag])
      );
    }
    await c.close();
  }

  /* Home's ring in another currency: its button keeps the focus, for a screen reader and a keyboard */
  {
    const c = await browser.newContext({ viewport: { width: 360, height: 740 }, locale: "en-US" }),
      p = await c.newPage();
    p.on("pageerror", e => errors.push(e.message));
    await p.goto(appUrl);
    const said = await p.evaluate(() => {
      S.settings.cur = "USD";
      S.accounts = ["USD", "EUR"].map(cur => ({ id: cur, name: cur, type: "cash", currency: cur, opening: 50 }));
      S.txns = ["USD", "EUR"].map((account, i) => ({
        id: "t" + i,
        ts: i,
        date: today(),
        type: "expense",
        amount: 5,
        account,
        cat: "food",
        note: "",
      }));
      V.screen = "home";
      render();
      const b = /** @type {HTMLElement} */ ($('#ring button[data-act="cur-next"]'));
      b.focus();
      const was = b.textContent;
      b.click();
      const at = document.activeElement;
      return [was, at.tagName, at.textContent];
    });
    ok(
      said[1] === "BUTTON" && said[2] !== said[0] && /Switch to/.test(said[2]),
      "the ring's currency switched: the focus stays on its button " + JSON.stringify(said.map(x => x.slice(0, 50)))
    );
    await c.close();
  }

  /* Settings' small buttons say what they are for: a time, Change and Allow say nothing on their own. And the chip back
     to today can be tapped 48px high */
  {
    const c = await browser.newContext({ viewport: { width: 360, height: 740 }, locale: "en-US", hasTouch: true }),
      p = await c.newPage();
    p.on("pageerror", e => errors.push(e.message));
    await p.goto(appUrl);
    const said = await p.evaluate(() => {
      S.settings.cur = "USD";
      S.settings.clock = "24";
      const box = document.createElement("div");
      box.innerHTML = permRow(["notif"], false) + permRow(["battery"], false);
      const bk = document.createElement("div");
      S.settings.backup = { on: true, time: "23:00" };
      window["backupStatus"] = () => ({ usable: true, folder: "Notes" });
      bk.innerHTML = autoBackupHtml();
      window["backupStatus"] = () => null;
      V.screen = "settings";
      render();
      const say = l => [...l].map(b => b.getAttribute("aria-label") || b.textContent);
      return {
        allow: say(box.querySelectorAll("button")),
        backup: say(bk.querySelectorAll('[data-act="pick-time"], [data-act="bk-folder"]')),
        times: say(document.querySelectorAll('#app [data-act="nudge-form"], #app [data-act="pick-time"]')),
      };
    });
    ok(
      new Set(said.allow).size === 2 && said.allow.every(x => /, Allow$/.test(x) && x.length > 12),
      "each Allow says what it allows " + JSON.stringify(said.allow)
    );
    ok(
      /backup.*23:00/i.test(said.backup[0]) && /Tally backup.*Notes.*Change/.test(said.backup[1]),
      "auto backup's time and folder say so " + JSON.stringify(said.backup)
    );
    ok(
      said.times.length === 2 && said.times.every(x => x.length > 12),
      "the reminders' times too " + JSON.stringify(said.times)
    );
    const chip = await p.evaluate(async () => {
      S.settings.home = "day";
      S.accounts = [{ id: "a", name: "Cash", type: "cash", currency: "USD", opening: 50 }];
      V.screen = "home";
      render();
      $('#app [data-act="prev"]').click();
      await new Promise(f => setTimeout(f, 700));
      const b = $("#app .todaychip"),
        r = b.getBoundingClientRect(),
        x = r.left + r.width / 2,
        hit = [];
      for (let y = Math.floor(r.top) - 20; y < r.bottom + 20; y++)
        if (b.contains(document.elementFromPoint(x, y))) hit.push(y);
      return { high: Math.round(r.height), tap: hit.length, row: hit[hit.length - 1] - hit[0] + 1 };
    });
    ok(chip.tap >= 47 && chip.tap === chip.row, "the chip back to today: 48px to tap " + JSON.stringify(chip));
    await c.close();
  }

  /* Settings' ring: a tile without room for its name still says it */
  {
    const c = await browser.newContext({ viewport: { width: 320, height: 640 }, locale: "en-US" }),
      p = await c.newPage();
    p.on("pageerror", e => errors.push(e.message));
    await p.goto(appUrl);
    const r = await p.evaluate(() => {
      S.settings.cur = "USD";
      for (let i = 0; S.cats.filter(c => c.kind !== "in" && !c.hidden && c.home !== false).length < 24 && i < 40; i++)
        S.cats.push({ ...S.cats[0], id: "x" + i, name: "Added " + i });
      V.screen = "settings";
      render();
      const all = [...document.querySelectorAll('#app .ring.edit .tile[data-act="cat-edit"]')],
        shown = b => [...b.querySelectorAll(".cn")].some(n => /** @type {HTMLElement} */ (n).offsetWidth > 0);
      return {
        all: all.length,
        bare: all.filter(b => !shown(b)).length,
        said: all.every(b => shown(b) || b.getAttribute("aria-label")),
      };
    });
    ok(r.bare > 0 && r.said, "Settings' ring, too full for names: every tile still says its own " + JSON.stringify(r));
    await c.close();
  }

  ok(errors.length === 0, "no page errors " + JSON.stringify(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exitCode = fails ? 1 : 0;
})().catch(e => {
  console.error(e);
  process.exit(1);
});
