// Summary's opened category and Home's entries sheet (1.5.6). In the Summary, an opened category's entries open in
// place as History's rows do (tap: the opened view with its figure boxes, Edit and Delete), Edit and Delete work as in
// History, Undo included, and the Summary comes back with the same category open; "Show in History" always ends the
// list; the entries, the opened band, its box and its actions span the card with the same inset on both sides. Home's
// entries sheet heads each day as History does: the date and the day's received and spent.
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
const OUT = outDir("62-summary-entries");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
(async () => {
  const browser = await chromium.launch(launchOptions);
  const errors = [];
  let page;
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
    const p = await ctx.newPage();
    p.on("pageerror", e => errors.push(e.message));
    await p.goto(appUrl);
    return p;
  };
  const settle = (ms = 150) => page.waitForTimeout(ms);
  const ev = (f, a) => page.evaluate(f, a);
  const tap = async (sel, ms) => {
    await page.click(sel);
    await settle(ms);
  };
  /* this month: Fun has 4 entries (one more archived), Food 7, an income, Cash and Bank */
  const seed = async (extra = {}) => {
    await ev(extra => {
      const t = today(),
        d = n => addDays(t, -n),
        e = (id, n, amount, c, o = {}) => ({
          id,
          ts: parseISO(d(n)).getTime() + 15 * 3600000 + 4 * 60000,
          date: d(n),
          type: "expense",
          amount,
          account: "c",
          cat: c,
          note: "",
          ...o,
        });
      const txns = [
        e("f1", 0, 12.5, "fun", { payee: "Riverside Cinema" }),
        e("f2", 1, 14, "fun", { payee: "Lucky Lanes" }),
        e("f3", 2, 18, "fun", { payee: "Riverside Cinema" }),
        e("f4", 3, 12.99, "fun", { account: "b" }),
        e("fa", 4, 9, "fun", { archived: true }),
        { ...e("in", 0, 500, "salary"), type: "income" },
      ];
      for (let i = 0; i < 7; i++) txns.push(e("g" + i, i, 20 + i, "food", { payee: "Shop " + i }));
      localStorage.setItem(
        "tally:v1",
        JSON.stringify(
          migrate(
            Object.assign(
              {
                v: 6,
                settings: { cur: "USD", clock: "12", lastCheck: t, dragTip: true },
                accounts: [
                  { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 400 },
                  { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 2000 },
                ],
                txns,
                loans: [],
                assets: [],
              },
              extra
            )
          )
        )
      );
    }, extra);
    await page.reload();
    await settle();
  };
  const smOpenPart = async (k, mode = "m") => {
    await ev(() => {
      closeSheet();
      summarySheet();
    });
    await settle();
    await tap('#sheet [data-act="sm-mode"][data-v="' + mode + '"]');
    await tap('#sm .smx[data-v="' + k + '"]');
  };
  const look = () =>
    ev(() => {
      const cl = s => s.replace(/⁠/g, "").replace(/\s+/g, " ").trim(),
        o = document.querySelector("#sm .smo");
      return {
        open: o ? o.previousElementSibling.dataset.v : null,
        sm: !!document.querySelector("#sheet #sm"),
        rows: o
          ? [...o.querySelectorAll(".tx.en")].map(r => ({
              id: r.dataset.v,
              tag: r.tagName,
              act: r.dataset.act,
              exp: r.getAttribute("aria-expanded"),
              a: cl(r.querySelector(".a").textContent),
            }))
          : [],
        txo: o ? [...o.querySelectorAll(".txo")].map(x => x.dataset.v) : [],
        acts: o ? [...o.querySelectorAll(".txo .acts .btn")].map(b => b.dataset.act + ":" + cl(b.textContent)) : [],
        boxes: o ? [...o.querySelectorAll(".txo .fbox")].map(b => cl(b.innerText)) : [],
        more: o && o.querySelector(":scope > .btn") ? cl(o.querySelector(":scope > .btn").textContent) : null,
        moreAct: o && o.querySelector(":scope > .btn") ? o.querySelector(":scope > .btn").dataset.act : null,
        vopen: V.open,
      };
    });
  const snack = async () =>
    ((await page.textContent("#snack .snack span").catch(() => "")) || "").replace(/\s+/g, " ").trim();

  page = await open();
  await seed();

  // ---- 1. the rows are History's: a tap opens them in place
  await smOpenPart("fun");
  let s = await look();
  ok(
    s.open === "fun" &&
      s.rows.map(r => r.id).join() === "f1,f2,f3,f4" &&
      s.rows.every(r => r.tag === "BUTTON" && r.act === "row-open" && r.exp === "false") &&
      !s.txo.length,
    "an opened category's entries are buttons that open in place, the archived one left out " + JSON.stringify(s.rows)
  );
  ok(
    s.more === "Show in History" && s.moreAct === "sm-all",
    "with 5 or fewer entries, Show in History ends the list: " + s.more
  );
  await tap('#sm .smo .tx.en[data-v="f2"]');
  s = await look();
  ok(
    s.txo.join() === "f2" &&
      s.rows.find(r => r.id === "f2").exp === "true" &&
      s.acts.join() === "tx-open:Edit,tx-dup:Duplicate,tx-copy:Copy,tx-del:Delete" &&
      s.boxes.some(b => /^Cash after this \$[\d,.]+$/.test(b)) &&
      s.vopen === "f2",
    "a tap opens the entry's view: its “Cash after this” box and its four buttons " + JSON.stringify([s.boxes, s.acts])
  );
  const html = await ev(() => {
    const x = document.createElement("div");
    x.innerHTML = txOpenView(entry("f2"));
    return [x.firstElementChild.innerHTML, document.querySelector("#sm .txo").innerHTML];
  });
  ok(html[0] === html[1], "… History's own opened view (txOpenView)");
  ok(
    await ev(() => document.querySelector('#sm .smx[data-v="fun"]').getAttribute("aria-expanded") === "true"),
    "… its category stays open above it"
  );
  await tap('#sm .smo .tx.en[data-v="f3"]');
  s = await look();
  ok(s.txo.join() === "f3" && s.rows.find(r => r.id === "f2").exp === "false", "another row opens, the first closes");
  await tap('#sm .smo .tx.en[data-v="f3"]');
  s = await look();
  ok(!s.txo.length && s.vopen === "", "a second tap closes it");

  // ---- 2. the width: the same inset on both sides of the card
  const geo = () =>
    ev(() => {
      const R = e => e.getBoundingClientRect(),
        q = s => document.querySelector(s),
        card = R(q('#sm .smx[data-v="fun"]')),
        em = R(q('#sm .smx[data-v="fun"] .smi .em')),
        rows = [...document.querySelectorAll("#sm .smo .tx.en")],
        txo = q("#sm .smo .txo"),
        fb = txo && R(txo.querySelector(".fbox")),
        acts = txo && R(txo.querySelector(".acts")),
        actBtns = txo ? [...txo.querySelectorAll(".acts .btn")].map(R) : [],
        orow = q('#sm .smo .tx.en[aria-expanded="true"]'),
        more = R(q("#sm .smo > .btn"));
      return {
        cardL: card.left,
        cardR: card.right,
        emL: em.left,
        dL: rows.map(r => R(r.querySelector(".d")).left),
        aR: rows.map(r => R(r.querySelector(".a")).right),
        lines: rows.map(r => {
          const d = R(r.querySelector(".d")),
            a = R(r.querySelector(".a")),
            sl = R(r.querySelector(".s"));
          return { side: a.top < d.bottom && a.bottom > d.top, under: sl.top >= d.bottom - 1 };
        }),
        band: orow ? [R(orow).left, R(orow).right, R(txo).left, R(txo).right] : null,
        box: fb ? [fb.left, fb.right] : null,
        actsC: actBtns.length ? (actBtns[0].left + actBtns[actBtns.length - 1].right) / 2 : null,
        actsW: acts ? [acts.left, acts.right] : null,
        moreC: (more.left + more.right) / 2,
        tight: !!q("#sm .smo .list.tight"),
      };
    });
  const near = (a, b, d = 1) => Math.abs(a - b) <= d;
  for (const [scale, h] of [
    [1, 780],
    [1.3, 1200],
  ]) {
    if (scale !== 1) {
      await page.context().close();
      page = await open({ scale, h });
      await seed();
    }
    await smOpenPart("fun");
    await tap('#sm .smo .tx.en[data-v="f2"]');
    const g = await geo();
    const inset = g.emL - g.cardL,
      tag = "text " + scale + ": ";
    ok(near(inset, 14, 1.5), tag + "the emblem sits 14px in from the card " + inset);
    ok(
      g.dL.every(x => near(x, g.emL)) && g.aR.every(x => near(x, g.cardR - inset)),
      tag + "entries from the emblem's left edge to as far in from the right " + JSON.stringify([g.dL, g.aR, g.cardR])
    );
    ok(
      near(g.band[0], g.cardL) && near(g.band[1], g.cardR) && near(g.band[2], g.cardL) && near(g.band[3], g.cardR),
      tag + "the opened entry's band spans the card " + JSON.stringify(g.band)
    );
    ok(
      near(g.box[0], g.cardL + inset) && near(g.box[1], g.cardR - inset),
      tag + "its box has the same inset both sides " + JSON.stringify(g.box)
    );
    const mid = (g.cardL + g.cardR) / 2;
    ok(near(g.actsC, mid, 2) && near(g.moreC, mid, 2), tag + "Edit / Delete and Show in History centred on the card");
    ok(
      !g.tight && g.lines.every(l => l.side && l.under),
      tag + "two lines per entry: title + amount, then date + account " + JSON.stringify(g.lines)
    );
    await page.screenshot({ path: OUT + "/open-" + scale + ".png" });
  }
  await page.context().close();
  page = await open();
  await seed();

  // ---- 3. Delete, then Undo: the Summary stays, with the same category open
  await smOpenPart("fun");
  await tap('#sm .smo .tx.en[data-v="f2"]');
  await tap('#sm .txo [data-act="tx-del"]', 100);
  await tap("#pop .cd-destroy", 350);
  s = await look();
  ok(
    s.sm && s.open === "fun" && s.rows.map(r => r.id).join() === "f1,f3,f4" && !s.txo.length,
    "deleted: the Summary redraws, the category still open, the entry gone " + JSON.stringify(s.rows)
  );
  ok((await snack()) === "Deleted", "… the snackbar says Deleted with Undo: " + (await snack()));
  ok(
    await ev(() => !!document.activeElement && !!document.activeElement.closest("#sheet")),
    "… the focus stays in the Summary"
  );
  await tap('#snack [data-act="undo"]', 250);
  s = await look();
  ok(
    s.sm && s.open === "fun" && s.rows.map(r => r.id).join() === "f1,f2,f3,f4",
    "Undo: the Summary comes back with Fun open, the entry back " + JSON.stringify(s)
  );
  ok((await ev(() => SM.mode)) === "m", "… on the same tab");

  // ---- 4. Edit, save, then Undo
  await tap('#sm .smo .tx.en[data-v="f2"]');
  await tap('#sm .txo [data-act="tx-open"]', 250);
  ok(!!(await page.$("#sheet #f-amt")), "Edit opens the entry's form");
  await page.fill("#f-amt", "16");
  await tap('#sheet [data-act="tx-save"]', 350);
  s = await look();
  ok(
    s.sm && s.open === "fun" && s.rows.find(r => r.id === "f2").a === "$16.00",
    "saved: back to the Summary, Fun open, the new amount " + JSON.stringify(s.rows)
  );
  await tap('#snack [data-act="undo"]', 250);
  s = await look();
  ok(
    s.sm && s.open === "fun" && s.rows.find(r => r.id === "f2").a === "$14.00",
    "Undo: the Summary again, Fun open, the old amount " + JSON.stringify(s)
  );
  /* closed without saving: back to the Summary too */
  await tap('#sm .smo .tx.en[data-v="f3"]');
  await tap('#sm .txo [data-act="tx-open"]', 250);
  await ev(() => goBack());
  await settle(250);
  s = await look();
  ok(s.sm && s.open === "fun", "the form closed without saving: back to the Summary, Fun open");

  // ---- 5. the last entry of a category
  await ev(() => {
    closeSheet();
    S.txns = S.txns.filter(t => t.cat !== "fun" || t.id === "f1");
    commit();
  });
  await smOpenPart("fun");
  await tap('#sm .smo .tx.en[data-v="f1"]');
  await tap('#sm .txo [data-act="tx-del"]', 100);
  await tap("#pop .cd-destroy", 350);
  s = await look();
  const parts = await ev(() => [...document.querySelectorAll("#sm .smx")].map(r => r.dataset.v));
  ok(s.sm && !parts.includes("fun") && s.open === null, "the last entry deleted: Fun leaves the list " + parts);
  ok(
    await ev(() => !!document.activeElement && !!document.activeElement.closest("#sheet")),
    "… the focus stays in the Summary"
  );
  await tap('#snack [data-act="undo"]', 250);
  s = await look();
  ok(s.sm && s.open === "fun" && s.rows.map(r => r.id).join() === "f1", "Undo: Fun is back, open " + JSON.stringify(s));

  // ---- 6. Show all past 5; Show in History opens History; closing leaves no row open
  await smOpenPart("food");
  s = await look();
  ok(s.rows.length === 5 && s.more === "Show all 7 in History", "past 5: Show all 7 in History " + s.more);
  await tap('#sm .smo .tx.en[data-v="g1"]');
  await ev(() => closeSheet());
  ok((await ev(() => V.open)) === "", "closing the Summary leaves no row open");
  await smOpenPart("fun");
  await tap('#sm .smo [data-act="sm-all"]', 250);
  const h = await ev(() => ({ screen: V.screen, kind: HF.kind, cat: HF.cat, sheet: !!$("#sheet").innerHTML }));
  ok(
    h.screen === "history" && h.kind === "out" && h.cat === "fun" && !h.sheet,
    "Show in History: History, Spent in Fun " + JSON.stringify(h)
  );
  await ev(() => {
    histClear();
    V.screen = "home";
    render();
  });

  // ---- 7. every tab opens rows the same way; hidden balances hide the box's figure
  for (const mode of ["d", "w", "y"]) {
    await smOpenPart("food", mode);
    const id = await ev(() => document.querySelector("#sm .smo .tx.en").dataset.v);
    await tap('#sm .smo .tx.en[data-v="' + id + '"]');
    s = await look();
    ok(s.txo.join() === id && s.acts.length === 4, mode + ": a row opens in place " + JSON.stringify(s.txo));
  }
  await ev(() => {
    closeSheet();
    S.settings.hide = true;
    commit();
  });
  await smOpenPart("fun");
  await tap('#sm .smo .tx.en[data-v="f1"]');
  s = await look();
  ok(
    s.boxes.length && s.boxes.every(b => !/\d/.test(b)),
    "hidden balances: the opened box shows no figure " + JSON.stringify(s.boxes)
  );
  await ev(() => {
    closeSheet();
    S.settings.hide = false;
    commit();
  });

  // ---- 8. two panes: the page's opened row closes when the Summary opens
  await page.setViewportSize({ width: 1000, height: 800 });
  await ev(() => {
    V.screen = "home";
    render();
  });
  await settle(250);
  const pane = await page.$('#app .tx.en[data-v="g0"]');
  if (pane) {
    await pane.click();
    await settle();
    await smOpenPart("fun");
    await tap('#sm .smo .tx.en[data-v="f1"]');
    const two = await ev(() => ({
      app: document.querySelectorAll("#app .txo").length,
      sheet: [...document.querySelectorAll("#sheet .txo")].map(x => x.dataset.v),
    }));
    ok(two.app === 0 && two.sheet.join() === "f1", "two panes: one opened row, in the Summary " + JSON.stringify(two));
    await page.screenshot({ path: OUT + "/panes.png" });
  } else ok(false, "two panes: Home lists today's rows");
  await ev(() => closeSheet());
  await page.setViewportSize({ width: 360, height: 780 });

  // ---- 9. b21: the entries sheet heads each day as History does
  await ev(() => {
    V.screen = "home";
    V.period = "month";
    V.anchor = today();
    render();
    entriesSheet();
  });
  await settle();
  const heads = () =>
    ev(box => {
      const cl = s => s.replace(/⁠/g, "").replace(/\s+/g, " ").trim();
      return [...document.querySelectorAll(box + " .day")].map(d => ({
        cls: d.className,
        role: d.getAttribute("role"),
        lvl: d.getAttribute("aria-level"),
        say: d.getAttribute("aria-label"),
        title: cl(d.firstElementChild.textContent),
        col: d.querySelector(".hcol")
          ? [...d.querySelectorAll(".hcol .hcl")].map(x => x.className.split(" ").pop() + " " + cl(x.textContent))
          : [],
      }));
    }, "#sheet");
  const sheetHeads = await heads();
  await ev(() => {
    closeSheet();
    histClear();
    V.screen = "history";
    HP.period = "month";
    HP.anchor = today();
    render();
  });
  await settle();
  const histHeads = await ev(() => {
    const cl = s => s.replace(/⁠/g, "").replace(/\s+/g, " ").trim();
    return [...document.querySelectorAll("#app .day")].map(d => ({
      cls: d.className,
      role: d.getAttribute("role"),
      lvl: d.getAttribute("aria-level"),
      say: d.getAttribute("aria-label"),
      title: cl(d.firstElementChild.textContent),
      col: d.querySelector(".hcol")
        ? [...d.querySelectorAll(".hcol .hcl")].map(x => x.className.split(" ").pop() + " " + cl(x.textContent))
        : [],
    }));
  });
  const J = JSON.stringify;
  ok(
    sheetHeads.length > 1 && J(sheetHeads) === J(histHeads),
    "the entries sheet's day headings are History's " + J([sheetHeads[0], histHeads[0]])
  );
  ok(
    J(sheetHeads[0].col) === J(["hc-in +$500.00", "hc-out −$32.50"]) && sheetHeads[0].role === "heading",
    "… today: what came in over what went out, a heading " + J(sheetHeads[0])
  );
  await ev(() => {
    V.screen = "home";
    render();
    entriesSheet();
  });
  await settle();
  await page.screenshot({ path: OUT + "/entries.png" });

  // ---- Received behind the ring: what came in, while Home shows Received
  await ev(() => {
    closeSheet();
    const t = today(),
      e = (id, date, amount, c, o = {}) => ({
        id,
        ts: 1,
        date,
        type: "income",
        amount,
        account: "c",
        cat: c,
        note: "",
        ...o,
      }),
      m0 = t.slice(0, 7) + "-01",
      last = shiftMonth(t.slice(0, 7), -1) + "-05",
      before = shiftMonth(t.slice(0, 7), -2) + "-05";
    S.loans.push({ id: "L", kind: "lend", person: "Ann", account: "c" });
    S.txns = [
      e("i1", t, 2000, "income"),
      e("i2", t, 150, "gift"),
      e("i3", last, 1000, "income"),
      e("i4", before, 800, "income"),
      { ...e("x1", t, 40, "food"), type: "expense" },
      { ...e("d", m0, 100, ""), type: "loan", loan: "L", dir: "out", principal: true },
      { ...e("p", t, 100, ""), type: "loan", loan: "L", dir: "in" },
    ];
    S = migrate(JSON.parse(JSON.stringify(S)));
    setAddOn(entry("p"), "extra", 10);
    commit();
    V.screen = "home";
    V.period = "month";
    V.anchor = m0;
    V.ring = "in";
    render();
  });
  await settle();
  const sm = () =>
    ev(() => ({
      title: $("#sheet h2").textContent,
      rows: [...document.querySelectorAll("#sm .smx")].map(r => r.dataset.v + " " + r.querySelector(".a").textContent),
      big: $("#sm .big") && $("#sm .big").textContent,
      green:
        !!$("#sm .big") &&
        getComputedStyle($("#sm .big")).color ===
          getComputedStyle(Object.assign(document.body.appendChild(document.createElement("i")), { className: "got" }))
            .color,
      small: [...document.querySelectorAll("#sm .smd .small")].map(x => x.textContent),
      none: $("#sm .empty") && $("#sm .empty").textContent,
      got: gotIn("USD", ...range()),
    }));
  await tap('#app [data-act="summary"]', 400);
  let r = await sm();
  ok(r.title.startsWith("Received"), "on Received the ring's middle opens Received " + J(r.title));
  ok(
    J(r.rows) === J(["income $2,000.00", "gift $150.00", "_extras $10.00"]) && r.big === "$2,160.00" && r.got === 2160,
    "what came in by category, the extras last, as Home counts " + J(r)
  );
  ok(r.green, "in Home's green");
  ok(!r.small.length, "a running month: no average a day, no comparison " + J(r.small));
  await page.screenshot({ path: OUT + "/received.png" });
  await tap('#sm .smx[data-v="_extras"]');
  ok(
    (await ev(() => [...document.querySelectorAll("#sm .smo .tx.en")].map(x => x.dataset.v).join())) === "p",
    "Extras opens to the payback it came with"
  );
  await tap('#sm .smx[data-v="income"]');
  ok(
    (await ev(() => [...document.querySelectorAll("#sm .smo .tx.en")].map(x => x.dataset.v).join())) === "i1",
    "a category opens to its entries"
  );
  await tap('#sm [data-act="sm-all"]', 300);
  ok(
    await ev(() => V.screen === "history" && HF.kind === "in" && HF.cat === "income"),
    "Show in History: Received, that category"
  );
  await ev(() => {
    V.screen = "home";
    V.period = "month";
    V.anchor = today();
    V.ring = "in";
    render();
    summarySheet();
  });
  await settle();
  await tap('#sm [data-act="sm-nav"][data-v="-1"]');
  r = await sm();
  ok(
    r.big === "$1,000.00" && J(r.small) === J(["↑ 25% vs last month"]),
    "a month that is over is compared, still without an average " + J(r)
  );
  for (const m of ["w", "y", "d"]) {
    await tap('#sheet [data-act="sm-mode"][data-v="' + m + '"]');
    r = await sm();
    ok(
      r.title.startsWith("Received") && !r.small.some(x => /Avg|↑|↓/.test(x)),
      m + ": still Received, no average, not compared " + J(r)
    );
  }
  ok(r.none === "Nothing received that day", "a day without any says so " + J(r.none));
  await ev(() => {
    closeSheet();
    V.ring = "out";
    V.anchor = today();
    render();
  });
  await settle();
  await tap('#app [data-act="summary"]', 400);
  r = await sm();
  ok(r.title.startsWith("Spending") && r.big === "$40.00" && !r.green, "on Spent it opens Spending, as before " + J(r));

  ok(errors.length === 0, "no page errors " + J(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exitCode = fails ? 1 : 0;
})().catch(e => {
  console.error(e);
  process.exit(1);
});
