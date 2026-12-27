// Where Tally used to say nothing: a grey button in History's selection says why it can't be used, Settings says how
// Received's categories are changed, the account and category forms say how one's own types and colours are removed. A
// save vibrates once, by the tap itself. A question of one sentence has no full stop; counts after a dot; search shows the
// balances again and finds what is owned.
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
      const d = blank(),
        tx = (id, o) => ({ id, ts: +id.slice(1), date: today(), account: "b", note: "", amount: 5, ...o });
      S = migrate({
        ...d,
        settings: { ...d.settings, cur: "USD", lastCheck: today(), backupAsk: today(), haptics: true },
        accounts: [
          { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 5000 },
          { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 800 },
          { id: "e", name: "Euro", type: "bank", currency: "EUR", opening: 800 },
        ],
        txns: [
          tx("t1", { type: "expense", cat: "food" }),
          tx("t2", { type: "transfer", to: "c" }),
          tx("t3", { type: "adjust" }),
          tx("t4", { type: "expense", cat: "food", account: "e" }),
        ],
      });
      V.sel = null;
      V.screen = "home";
      commit();
    };
    seed();
  });
  const wait = (n = 340) => page.waitForTimeout(n);

  // ---- 1. the selection's grey buttons say why
  const why = async (ids, act) => {
    await page.evaluate(l => {
      seed();
      openHistory();
      V.sel = new Set(l);
      render();
    }, ids);
    await wait();
    await page.click('.selbar [data-act="' + act + '"]', { force: true });
    await wait(80);
    return page.evaluate(a => {
      const b = $('.selbar [data-act="' + a + '"]');
      return [
        b.disabled,
        b.getAttribute("aria-disabled"),
        $("#snack").textContent,
        !!$("#sheet").innerHTML,
        V.sel ? V.sel.size : -1,
      ];
    }, act);
  };
  for (const [ids, act, text, name] of [
    [[], "sel-cat", "Select an entry first", "nothing selected, Category"],
    [[], "sel-acc", "Select an entry first", "nothing selected, Account"],
    [[], "sel-arch", "Select an entry first", "nothing selected, Archive"],
    [[], "sel-del", "Select an entry first", "nothing selected, Delete"],
    [["t2", "t3"], "sel-cat", "Only spending and received entries have a category", "a transfer and a fix, Category"],
    [["t2"], "sel-acc", "Only spending and received entries can change account", "a transfer, Account"],
    [["t4"], "sel-acc", "No other account in EUR", "the only account of its currency, Account"],
    [["t1", "t4"], "sel-acc", "Select entries of one currency", "two currencies, Account"],
  ]) {
    const r = await why(ids, act);
    ok(!r[0] && r[1] === "true" && r[2].includes(text) && !r[3] && r[4] === ids.length, name + ": says why " + J(r));
  }
  let r = await why(["t1"], "sel-cat");
  ok(!r[0] && r[1] === null && r[3], "one that can change: its sheet opens " + J(r));

  // ---- 2. hints
  await page.evaluate(() => {
    seed();
    V.screen = "settings";
    render();
  });
  r = await page.evaluate(() => {
    const secs = [...document.querySelectorAll("#app .sec")];
    return ["Spending categories", "Received categories"].map(n => {
      const s = secs.find(x => x.textContent === n);
      return s && s.nextElementSibling.textContent;
    });
  });
  ok(
    J(r) === J(["Tap to edit, hold to move", "Tap to edit, hold to move"]),
    "both lists of categories say how they are changed " + J(r)
  );
  const own = "Hold one of your own to remove it",
    hints = open =>
      page
        .evaluate(open)
        .then(() =>
          page.evaluate(
            t =>
              [...document.querySelectorAll("#sheet .hint")]
                .filter(x => x.offsetParent && x.textContent === t)
                .map(x => x.previousElementSibling.id),
            own
          )
        );
  r = await hints(() => (seed(), accForm()));
  ok(!r.length, "no types or colours of one's own: nothing about them " + J(r));
  r = await hints(() => {
    S.types = [{ id: "ty1", name: "Prepaid", i: "sell", c: "#123456" }];
    S.settings.customCols = ["#123456"];
    accForm();
  });
  ok(J(r) === J(["f-dots", "f-types"]), "own ones: a line under the colours and one under the types " + J(r));
  r = await hints(() => (closeSheet(), catForm(null, "out")));
  ok(J(r) === J(["f-dots"]), "in a category's form under the colours " + J(r));
  r = await hints(() => {
    closeSheet();
    S.types = [];
    S.settings.customCols = [];
    accForm();
    hexDialog();
    $("#hx-in").value = "0a7f55";
    useHex();
  });
  ok(J(r) === J(["f-dots"]), "the first colour of one's own brings it " + J(r));

  // ---- 3. one vibration on Save
  const buzzes = async (open, act) => {
    await page.evaluate(open);
    await wait();
    await page.evaluate(() => {
      window.BZ = 0;
      Object.defineProperty(navigator, "vibrate", { configurable: true, value: () => ++BZ }); // no shell here: buzz() uses this
    });
    await page.click('#sheet [data-act="' + act + '"]');
    await wait(120);
    return page.evaluate(() => BZ);
  };
  for (const [name, open, act] of [
    ["Spending", () => (seed(), txSheet(null, "expense", "food"), ($("#f-amt").value = "5")), "tx-save"],
    ["Received", () => (seed(), txSheet(null, "income", "salary"), ($("#f-amt").value = "5")), "tx-save"],
    [
      "Transfer",
      () => (seed(), trSheet(), (F.from = "b"), (F.to = "c"), trSync(), ($("#f-amt").value = "5")),
      "tr-save",
    ],
  ]) {
    const b = await buzzes(open, act);
    ok(b === 1, name + " saved: one vibration " + J(b));
  }

  // ---- 3b. a question's words: one sentence without its full stop, in every language; two keep theirs
  const asked = await page.evaluate(async () => {
    seed();
    const out = {},
      say = () => ($("#pop .dlg-x") || {}).textContent;
    const ask = text => {
      askDialog("Sure?", text, "OK", () => {});
      const a = say();
      choiceDialog("Sure?", text, [{ role: "out", label: "Cancel" }]);
      const b = say();
      closePop();
      return a === b ? a : [a, b];
    };
    out.texts = [
      T("wipe.body"),
      T("account.uses", { count: 3 }) + " " + T("account.delSpend"),
      "昨天的记录会丢失。",
      "先存一份。再删除。",
      "Takes $1,200.50 from Bank.",
      "Is it gone? Not yet.",
      "",
    ].map(ask);
    return out;
  });
  ok(
    J(asked.texts) ===
      J([
        "Every account and entry on this phone will be lost",
        "3 entries use it. Deleting them changes past spending.",
        "昨天的记录会丢失",
        "先存一份。再删除。",
        "Takes $1,200.50 from Bank",
        "Is it gone? Not yet.",
        null,
      ]),
    "a question of one sentence has no full stop, one of two keeps them " + J(asked.texts)
  );

  // ---- 3c. search: the eye while balances are hidden, with what was typed and opened kept; what is owned is found
  const find = q =>
    page.evaluate(w => {
      findType(w);
      findDraw();
      return [...document.querySelectorAll("#hbody .sug")].map(b => [
        b.querySelector(".sgt").textContent,
        b.querySelector(".s").textContent, // hidden: the dots, then what TalkBack says for them
      ]);
    }, q);
  await page.evaluate(() => {
    seed();
    S.settings.hide = true;
    S.txns[0].note = "Car wash";
    S.txns[0].payee = "Garage";
    S.assets = [
      { id: "a1", name: "Car", i: "directions_car", c: "#2a78d6", currency: "USD", value: 8500, asOf: today() },
      { id: "a2", name: "Old car", i: "directions_car", c: "#2a78d6", currency: "USD", value: 0, qty: 0, sold: true },
      { id: "a3", name: "Gold ring", i: "diamond", c: "#c98500", currency: "USD", value: 1635 },
    ];
    commit();
    openFind();
  });
  await wait();
  r = await find("car");
  ok(
    J(r) ===
      J([
        ["Car", "Asset · ••••balance hidden"],
        ["Old car", "Asset · Sold"],
      ]),
    "an asset is suggested by its name, its worth hidden with the balances, one sold after it " + J(r)
  );
  await page.click('#hbody .tx[data-act="row-open"]');
  await wait(80);
  r = await page.evaluate(() => [
    !!$('#app .appbar [data-act="eye"]'),
    $("#find-q").getBoundingClientRect().width > 100,
    document.documentElement.scrollWidth <= innerWidth,
  ]);
  ok(J(r) === J([true, true, true]), "the eye stands in the search bar, with room for the field " + J(r));
  await page.click('#app .appbar [data-act="eye"]');
  await wait(80);
  r = await page.evaluate(() => [
    $("#find-q").value,
    !!V.open && !!document.querySelector("#hbody .txo"),
    document.querySelector("#hbody .sug .s").textContent,
    document.querySelector("#hbody .txo").textContent.includes("••••"),
  ]);
  ok(
    J(r) === J(["car", true, "Asset · $8,500.00", false]),
    "a tap on it shows them, the words and the opened entry staying " + J(r)
  );
  await page.click("#hbody .sug");
  await wait();
  r = await page.evaluate(() => [$("#sheet h2").textContent, recentLoad()]);
  ok(J(r) === J(["Car", ["car"]]), "a tap opens the asset, and the words are kept as a recent search " + J(r));
  await page.click('#sheet [data-act="close"]');
  await wait();
  r = await page.evaluate(() => [!!V.find, $("#find-q").value, SUGS.length]);
  ok(J(r) === J([true, "car", 2]), "closed: the search as it was " + J(r));
  r = await find("old car");
  ok(J(r.map(x => x[0])) === J(["Old car"]), "every word typed is in the name " + J(r));
  r = await find("gold");
  const said = await page.evaluate(() => [
    $("#find-live").textContent,
    !!document.querySelector("#hbody .empty"),
    !!document.querySelector("#hbody .hclear"),
  ]);
  ok(
    r.length === 1 && J(said) === J(["1 suggestion", false, false]),
    "no entry but an asset: it is the answer, and TalkBack hears of it " + J([r, said])
  );
  await page.evaluate(() => {
    findBack();
    S.settings.hide = false;
    commit();
    openFind();
  });
  ok(!(await page.$('#app .appbar [data-act="eye"]')), "balances not hidden: no eye");
  await page.evaluate(() => findBack());

  // ---- 3d. a day, week, month or year without spending: said so, never "100% less"
  const cmpOf = (mode, dates) =>
    page.evaluate(
      ([m, ds]) => {
        seed();
        const t = S.txns[0];
        S.txns = ds.map((d, i) => ({ ...t, id: "n" + i, date: addDays(today(), -d) }));
        commit();
        summarySheet();
        SM.mode = m;
        SM.sel = null;
        smRender();
        const out = [
          $("#sm .big, #sm .smpie") ? $("#sm .smd .big").textContent : "",
          [...document.querySelectorAll("#sm .smd .muted.small")].map(x => x.textContent),
        ];
        closeSheet();
        return out;
      },
      [mode, dates]
    );
  for (const [m, dates, name] of [
    ["d", [1], "a day after one with spending"],
    ["d", [5], "a day after an empty one"],
    ["w", [8], "a week"],
    ["m", [45], "a month"],
    ["y", [400], "a year"],
  ]) {
    r = await cmpOf(m, dates);
    ok(
      r[0] === "$0.00" && r[1].includes("There is nothing to compare") && !/%|Same/.test(J(r[1])),
      name + " without spending: nothing to compare " + J(r)
    );
  }
  r = await cmpOf("d", [0, 1, 1]);
  ok(J(r[1]) === J(["↓ 50% vs the day before"]), "a day with spending is compared as before " + J(r));

  // ---- 4. large text: the day beside a note keeps its icon; a loan's figure in an opened entry keeps its size
  const big = await browser.newContext({ viewport: { width: 384, height: 800 }, locale: "en-US" });
  await big.addInitScript(() => {
    window.Android = {
      getColors: () => null,
      setBars() {},
      setReminders() {},
      takeActions: () => "[]",
      fontScale: () => 1.6,
    };
  });
  const p2 = await big.newPage();
  p2.on("pageerror", e => errors.push(e.message));
  await p2.goto(appUrl);
  r = await p2.evaluate(() => {
    const d = blank(),
      day = n => addDays(today(), -n);
    S = migrate({
      ...d,
      settings: { ...d.settings, cur: "USD", lastCheck: today(), backupAsk: today() },
      accounts: [{ id: "b", name: "Bank", type: "bank", currency: "USD", opening: 5000 }],
      loans: [{ id: "l1", kind: "lend", person: "Rafi", note: "", status: "open" }],
      txns: [
        { id: "e1", ts: 1, date: day(1), type: "expense", cat: "food", amount: 5, account: "b", note: "Lunch" },
        {
          id: "d1",
          ts: 2,
          date: day(1),
          type: "loan",
          dir: "out",
          principal: true,
          loan: "l1",
          amount: 60,
          account: "b",
        },
      ],
    });
    commit();
    txSheet("e1");
    const b = $("#sheet .nd-date button"),
      out = [b.textContent, b.scrollWidth <= b.clientWidth, $("#sheet .p").scrollWidth <= $("#sheet .p").clientWidth];
    closeSheet();
    openHistory();
    V.open = "d1";
    render();
    return [...out, $("#app .lbox .lhead b").style.fontSize];
  });
  ok(J(r) === J(["Yesterday", true, true, ""]), "large text: nothing cut or set smaller " + J(r));

  ok(!errors.length, "no page errors " + J(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "all passed");
  process.exit(fails ? 1 : 0);
})();
