// The dates in Summary: the title between ‹ and › is Home's own (the same button, the same look and answer to a touch) and
// opens Home's own calendar, without its row of tabs, as Summary's Day | Weeks | Month | Year is right above. Day, Month and
// Year take what is picked; Weeks takes any day's week. Today keeps the tab. In Year a month's bar is a button: that month
// alone, as the Month tab says it, and tapped again the whole year. Today is Wed, Jun 17, 2026.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const J = JSON.stringify;
const x = (id, date, amount, cat, o = {}) => ({ id, ts: 1, date, type: "expense", amount, account: "a", cat, ...o });
const notebook = (settings = {}) => ({
  v: 9,
  settings: {
    cur: "USD",
    week: 1,
    clock: "24",
    lastCheck: "2026-06-17",
    backupAsk: "2026-06-17",
    homeAsked: true,
    ...settings,
  },
  accounts: [{ id: "a", name: "Bank", type: "bank", currency: "USD", opening: 9000 }],
  txns: [
    x("d25", "2025-12-10", 310, "food"),
    x("j", "2026-01-31", 62, "food"),
    x("m1", "2026-03-04", 310, "housing"),
    x("a1", "2026-04-01", 300, "housing"),
    x("a2", "2026-04-20", 150, "food"),
    x("a3", "2026-04-30", 60, "fun"),
    x("y1", "2026-05-12", 124, "food"),
    x("u1", "2026-06-10", 40, "food"),
    x("u2", "2026-06-17", 11, "fun"),
    { id: "in", ts: 1, date: "2026-04-05", type: "income", amount: 900, account: "a", cat: "salary" },
  ],
  loans: [],
  assets: [],
});
(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "en-US" });
  await ctx.addInitScript(() => {
    window.Android = {
      getColors: () => null,
      setBars() {},
      setWidget() {},
      takeActions: () => "[]",
      fontScale: () => 1,
    };
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  const load = st =>
    page.evaluate(o => {
      closeSheet();
      closePop();
      S = migrate(o);
      commit();
      V.screen = "home";
      render();
    }, st);
  const ev = (f, a) => page.evaluate(f, a);
  const settle = (ms = 120) => page.waitForTimeout(ms);
  const tap = async sel => {
    await page.click(sel);
    await settle();
  };
  const TITLE = '#sm .cal-h [data-act="sm-dates"]';
  const title = async () => (await page.textContent(TITLE)).trim();
  const open = async (mode, o) => {
    await load(notebook(o));
    await ev(m => {
      V.period = "day";
      V.anchor = today();
      render();
      summarySheet();
      document.querySelector('#sheet [data-act="sm-mode"][data-v="' + m + '"]').click();
    }, mode);
    await settle();
  };
  const cal = () => tap(TITLE);
  const up = () => ev(() => [!!$("#pd"), !!$("#sm")]);

  /* ---- the title is Home's */
  await open("d");
  const looks = await ev(() => {
    const of = b => {
      const c = getComputedStyle(b),
        i = getComputedStyle(b.querySelector(".ic"));
      return [
        ...["fontSize", "fontWeight", "letterSpacing", "borderRadius", "minHeight", "color", "gap"].map(k => c[k]),
        ...["width", "height", "color"].map(k => i[k]),
        b.querySelector(".ic").innerHTML,
        b.getAttribute("aria-haspopup"),
      ];
    };
    const down = b => {
      b.style.transition = "none";
      b.classList.add("pressed");
      const c = getComputedStyle(b),
        r = [c.transform, c.backgroundImage, c.boxShadow, getComputedStyle(b, "::before").opacity];
      b.classList.remove("pressed");
      return r;
    };
    const home = document.querySelector("#app .pnav .plabel"),
      mine = document.querySelector('#sm .cal-h [data-act="sm-dates"]');
    return { home: of(home), mine: of(mine), homeDown: down(home), mineDown: down(mine) };
  });
  ok(J(looks.home) === J(looks.mine), "the title looks as Home's " + J([looks.home, looks.mine]));
  ok(
    J(looks.homeDown) === J(looks.mineDown) && looks.mineDown[3] === "0.1",
    "and answers a touch as Home's " + J([looks.homeDown, looks.mineDown])
  );

  /* ---- the calendar is Home's, but for its tabs */
  for (const [mode, period] of [
    ["d", "day"],
    ["m", "month"],
    ["y", "year"],
  ]) {
    await open(mode, { monthTip: true });
    await cal();
    const mine = await ev(() => {
      const pd = $("#pd");
      return {
        tabs: !!pd.querySelector(".seg"),
        role: [pd.getAttribute("role"), pd.getAttribute("aria-modal"), pd.getAttribute("aria-label"), pd.className],
        html: pd.innerHTML,
        wide: pd.offsetWidth,
      };
    });
    const home = await ev(p => {
      closePop();
      periodDialog({ period: p, anchor: today(), rs: null, re: null });
      const pd = $("#pd"),
        role = [pd.getAttribute("role"), pd.getAttribute("aria-modal"), pd.getAttribute("aria-label"), pd.className],
        wide = pd.offsetWidth;
      pd.querySelector(".seg").remove();
      return { role, html: pd.innerHTML, wide };
    }, period);
    ok(!mine.tabs, mode + ": no second row of tabs");
    ok(
      mine.html === home.html && mine.wide === home.wide && J(mine.role) === J(home.role),
      mode + ": Home's calendar otherwise"
    );
    await ev(() => closePop());
  }
  await open("m");
  await cal();
  ok(!(await page.$("#pd .mstip")), "the tip about payday, which opens Settings' sheet over Summary, stays on Home");

  /* ---- its dots: the days with something Summary shows; on Home every day with an entry to see */
  const dots = () =>
    ev(() => {
      PD.month = "2026-04";
      pdRender();
      const marked = [...document.querySelectorAll("#pd .dd:not(.other)")].filter(b => b.querySelector(".dt")),
        told = [...document.querySelectorAll("#pd .dd:not(.other)")].filter(b => /has entries/.test(b.ariaLabel));
      const days = l => l.map(b => +b.dataset.v.slice(8)).join(" ");
      return days(marked) === days(told) ? days(marked) : "said " + days(told) + ", shown " + days(marked);
    });
  const kinds = side =>
    ev(side => {
      const one = (id, day, o) => ({ id, ts: 1, date: "2026-04-" + day, amount: 5, account: "a", cat: "", ...o });
      closePop();
      closeSheet();
      S.txns.push(
        one("k1", "07", { type: "adjust", was: 5 }),
        one("k2", "10", { type: "adjust", was: 5, archived: true }),
        one("k3", "12", { type: "expense", cat: "food", archived: true }),
        one("k4", "14", { type: "income", cat: "income", archived: true }),
        { ...one("k5", "14", { type: "adjust", was: 5 }), date: "2024-04-14" }
      );
      commit();
      V.ring = side;
      V.anchor = "2026-04-20";
      render();
    }, side);
  const yearFaded = () =>
    ev(() => {
      PD.tab = PD.p.period = "year";
      pdRender();
      return ["2024", "2025", "2026"].filter(y => $('#pd [data-v="' + y + '"]').classList.contains("dim")).join(" ");
    });
  for (const [side, days, faded] of [
    ["out", "1 12 20 30", "2024"],
    ["in", "5 14", "2024 2025"],
  ]) {
    await open("d");
    await kinds(side);
    await ev(() => {
      summarySheet();
      smDates();
    });
    const is = await dots();
    ok(is === days, "Summary's calendar, " + side + ": dots on its own days only: " + is);
    ok((await yearFaded()) === faded, "and the years without any are faded: " + (await yearFaded()));
  }
  await ev(() => {
    closePop();
    closeSheet();
    periodDialog(V);
  });
  const all = await dots();
  ok(all === "1 5 7 12 14 20 30", "Home's: every day with an entry to see, not one with only an archived fix: " + all);
  await ev(() => {
    closePop();
    V.ring = "out";
  });

  /* ---- Day */
  await open("d");
  ok((await title()) === "Today", "Day: " + (await title()));
  await cal();
  await tap('#pd [data-act="pd-mon"][data-v="-1"]');
  await tap('#pd [data-v="2026-05-12"]');
  ok(J(await up()) === "[false,true]", "a pick closes the calendar, not Summary");
  ok(
    (await title()).includes("May 12") && (await page.textContent("#sm .smd")).includes("$124.00"),
    "a day picked: " + (await title())
  );
  ok(
    await ev(() => V.period === "day" && V.anchor === today() && SM.mode === "d"),
    "Home behind it stays where it was, and so does the tab"
  );
  await cal();
  ok(
    await ev(() => document.querySelector("#pd .dd.sel").dataset.v === "2026-05-12"),
    "opened again it is on the day shown"
  );
  await tap('#pd [data-act="pd-today"]');
  ok((await title()) === "Today", "Today: back to now");
  await cal();
  await tap('#pd [data-act="pd-close"]');
  ok(J(await up()) === "[false,true]" && (await title()) === "Today", "Cancel changes nothing");
  await cal();
  await ev(() => goBack());
  await settle();
  ok(J(await up()) === "[false,true]", "Back closes the calendar first");

  /* ---- Month, with the keyboard: the focus comes back to the title; an opened part closes */
  await open("m");
  await tap("#sm .smx");
  await page.focus(TITLE);
  await page.keyboard.press("Enter");
  await settle();
  await page.focus('#pd [data-v="2026-04"]');
  await page.keyboard.press("Enter");
  await settle(200);
  ok(
    (await title()) === "April 2026" && (await page.textContent("#sm .smd")).includes("$510.00"),
    "a month picked: " + (await title())
  );
  ok(await ev(() => document.activeElement.dataset.act === "sm-dates"), "the focus is on the title again");
  ok(await ev(() => !SM.open && !$("#sm .smo")), "the part that was open has closed");
  await cal();
  await tap('#pd [data-act="pd-today"]');
  ok((await title()) === "June 2026" && (await ev(() => SM.mode)) === "m", "Today in Month: this month");

  /* ---- Weeks: any day, its whole week */
  await open("w");
  const weeks = () =>
    ev(() => ({
      span: document.querySelector("#sm .cal-h .plabel").textContent.trim(),
      on: [...document.querySelectorAll("#sm .smrow")].findIndex(r => r.getAttribute("aria-pressed") === "true"),
      total: document.querySelector("#sm .smd .big").textContent,
    }));
  const w0 = await weeks();
  ok(w0.on === 7, "Weeks: this week is picked " + J(w0));
  await cal();
  const band = () =>
    ev(() => [
      ...[...document.querySelectorAll("#pd .dd.rs, #pd .dd.re")].map(d => d.dataset.v),
      document.querySelectorAll("#pd .dd.in").length,
      $("#pd").classList.contains("rg"),
    ]);
  ok(J(await band()) === J(["2026-06-15", "2026-06-21", 5, false]), "its seven days are a band " + J(await band()));
  /* today is its Wednesday: the days still to come fade their number alone, so the band is whole, as any other week's */
  const faded = () =>
    ev(() => {
      const days = [...document.querySelectorAll("#pd .dd")],
        see = e => +getComputedStyle(e).opacity,
        num = d => see(d) * see(d.querySelector("span") || d),
        of = list => list.filter(d => num(d) < 1).map(d => +d.dataset.v.slice(8));
      return {
        boxes: days.filter(d => see(d) < 1).length,
        band: of(days.filter(d => d.matches(".in, .rs, .re"))),
        after: of(days.filter(d => d.dataset.v > "2026-06-21")).length,
        off: days.filter(d => d.disabled).length,
      };
    });
  const f = await faded();
  ok(f.boxes === 0 && J(f.band) === "[18,19,20]", "the band of a week still running is in one piece " + J(f));
  ok(f.after === 14 && f.off === 18, "the days to come are faint, and not to be picked " + J(f));
  await tap('#pd [data-act="pd-mon"][data-v="-1"]');
  await tap('#pd [data-v="2026-05-14"]');
  const w1 = await weeks();
  ok(w1.span === w0.span && w1.on === 2 && w1.total === "$124.00", "a week on screen is picked where it is " + J(w1));
  await cal();
  ok(J(await band()) === J(["2026-05-11", "2026-05-17", 5, false]), "opened again: that week " + J(await band()));
  await tap('#pd [data-act="pd-mon"][data-v="-1"]');
  await tap('#pd [data-act="pd-mon"][data-v="-1"]');
  await tap('#pd [data-v="2026-03-04"]');
  const w2 = await weeks();
  ok(
    w2.on === 7 && w2.span.includes("Mar 8") && w2.total === "$310.00",
    "an earlier one: the eight that end with it " + J(w2)
  );
  await cal();
  await tap('#pd [data-act="pd-today"]');
  ok(J(await weeks()) === J(w0), "Today in Weeks: this week " + J(await weeks()));

  /* ---- Year: the calendar, and a month's bar */
  await open("y");
  await cal();
  await tap('#pd [data-v="2025"]');
  ok(
    (await title()) === "2025" && (await page.textContent("#sm .smd")).includes("$310.00"),
    "a year picked: " + (await title())
  );
  await cal();
  await tap('#pd [data-act="pd-today"]');
  ok((await title()) === "2026", "Today in Year: this year");
  const year = () =>
    ev(() => {
      const cols = [...document.querySelectorAll("#smy .smcol")];
      return {
        bright: cols.filter(c => getComputedStyle(c.querySelector(".b")).opacity === "1").length,
        pressed: cols.flatMap((c, i) => (c.getAttribute("aria-pressed") === "true" ? [i] : [])),
        off: cols.filter(c => /** @type {any} */ (c).disabled).length,
        head: document
          .querySelector("#sm .smd")
          .innerText.replace(/\s*\n\s*/g, " | ")
          .replace(/[^\S ]/g, " "),
        cats: [...document.querySelectorAll("#sm .smx .d")].map(d => d.textContent.replace(/\s+/g, " ").trim()),
        btn: (document.querySelector('#sm [data-act="sm-open"]') || { textContent: "" }).textContent,
        at: Math.round($("#smy").scrollLeft),
      };
    });
  const y0 = await year();
  ok(
    y0.bright === 12 && !y0.pressed.length && y0.off === 6 && y0.head.startsWith("2026 so far | $1,057.00"),
    "the whole year: every bar bright, the months still to come can't be picked " + J(y0)
  );
  const APR = '#smy [data-v="3"]';
  await tap(APR);
  const y1 = await year();
  ok(y1.bright === 1 && J(y1.pressed) === "[3]", "a tap on April: only its bar is bright " + J(y1));
  ok(
    y1.head === "April 2026 | $510.00 | Avg $17.00 a day | ↑ 65% vs last month",
    "its total, a day and against the month before: " + y1.head
  );
  ok(J(y1.cats) === J(["Rent 59%", "Eating out 29%", "Fun 12%"]), "its parts " + J(y1.cats));
  ok(y1.at === y0.at, "the bars stay where they were " + J([y0.at, y1.at]));
  ok(y1.btn === "Open this month on Home", y1.btn);
  const same = await ev(() => {
    const one = () => [...document.querySelectorAll("#sm .smx")].map(r => r.getAttribute("aria-label"));
    const got = one();
    SM.mode = "m";
    SM.end = "2026-04-30";
    smRender();
    const m = [one(), $("#sm .smd").innerText.replace(/\s*\n\s*/g, " | ")];
    SM.mode = "y";
    SM.sel = 3;
    smRender();
    return [J(got) === J(m[0]), m[1]];
    function J(v) {
      return JSON.stringify(v);
    }
  });
  ok(same[0] && y1.head === "April 2026 | " + same[1], "as the Month tab has it " + J(same));
  await tap("#sm .smx");
  ok(
    await ev(
      () => $("#sm .smo").textContent.includes("Apr 1") && document.querySelectorAll("#sm .smo .tx").length === 1
    ),
    "a part's entries are that month's"
  );
  /* an entry's form and back: the same month, where it was */
  const kept = await ev(() => {
    const k = smKeep();
    closeSheet();
    smBack(k);
    const c = document.querySelector('#smy [aria-pressed="true"]').getBoundingClientRect(),
      b = $("#smy").getBoundingClientRect();
    return [SM.sel, SM.open, c.left >= b.left - 1 && c.right <= b.right + 1];
  });
  ok(J(kept) === J([3, "housing", true]), "back from an entry: the same month and part, its bar in view " + J(kept));
  await settle(400); // the sheet has arrived: a click on its way scrolls the bars to reach one
  await tap(APR);
  ok(J(await year()) === J(y0), "tapped again: the whole year " + J(await year()));
  await tap(APR);
  await cal();
  await tap('#pd [data-v="2026"]');
  ok(J((await year()).pressed) === "[]", "the year picked in the calendar: the whole of it");
  await tap(APR);
  await tap('#sm [data-act="sm-nav"][data-v="-1"]');
  ok(J((await year()).pressed) === "[]", "another year: nothing picked");
  await tap('#sm [data-act="sm-nav"][data-v="1"]');
  await ev(() => ($("#smy").scrollLeft = 0));
  await tap('#smy [data-v="1"]');
  ok(
    (await year()).head === "February 2026 | $0.00 | There is nothing to compare" &&
      (await page.textContent("#sm .empty")) === "Nothing spent in February",
    "a month with nothing spent says so: " + (await year()).head
  );
  await tap('#smy [data-v="0"]');
  ok((await year()).head.endsWith("↓ 80% vs last month"), "January is against December: " + (await year()).head);
  await tap('#smy [data-v="3"]');
  await tap('#sm [data-act="sm-open"]');
  ok(
    await ev(() => V.period === "month" && V.anchor.slice(0, 7) === "2026-04" && !$("#sheet").innerHTML),
    "Open this month on Home: April"
  );
  await ev(() => {
    summarySheet();
    document.querySelector('#sheet [data-act="sm-mode"][data-v="y"]').click();
  });
  await tap(APR);
  await tap('#sm .smx[data-v="food"]');
  await tap('#sm [data-act="sm-all"]');
  ok(
    await ev(() => V.screen === "history" && HP.period === "month" && HP.anchor.slice(0, 7) === "2026-04"),
    "Show in History: April"
  );

  /* ---- what came in */
  await open("y");
  await ev(() => {
    SM.kind = "in";
    smRender();
  });
  await tap(APR);
  ok(
    (await year()).head === "April 2026 | $900.00",
    "Received: a month without an average or a comparison " + (await year()).head
  );

  /* ---- small phones and large text: the title wraps, it isn't cut, and the arrows keep their size */
  for (const [w, scale] of [
    [320, 1],
    [360, 1.5],
    [360, 2],
  ]) {
    await page.setViewportSize({ width: w, height: 780 });
    for (const m of ["d", "w", "m", "y"]) {
      await open(m);
      const cut = await ev(s => {
        document.documentElement.style.fontSize = 16 * s + "px";
        smRender();
        const b = /** @type {HTMLElement} */ (document.querySelector('#sm [data-act="sm-dates"]')),
          t = b.querySelector("span"),
          h = b.closest(".cal-h").getBoundingClientRect();
        const arrows = [...b.parentElement.querySelectorAll(".icon")].map(i =>
          Math.round(i.getBoundingClientRect().width)
        );
        const r = [t.scrollWidth - t.clientWidth, b.scrollHeight - b.clientHeight, b.offsetHeight >= 48];
        const over = [...b.parentElement.children].some(c => c.getBoundingClientRect().right > h.right + 1);
        document.documentElement.style.fontSize = "";
        return [...r, over, ...arrows];
      }, scale);
      ok(
        cut[0] <= 1 && cut[1] <= 1 && cut[2] && !cut[3] && cut[4] === 48 && cut[5] === 48,
        w + " " + scale + " " + m + " " + J(cut)
      );
    }
  }
  ok(errors.length === 0, "no page errors " + J(errors));
  await browser.close();
  process.exitCode = fails ? 1 : 0;
})().catch(e => {
  console.error(e);
  process.exit(1);
});
