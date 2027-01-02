// A month that starts on payday (settings.monthStart; period.js monthOf, monthSpan; docs/specs/plan-limits-cards.md §5.2):
// every day belongs to one month, months have no gaps, and none shares its name; Settings → Region and its sheet; Home,
// the period dialog, History, search, the Summary and the widget follow; a year stays a calendar year; the choice is
// checked in a backup. Wed, Jun 17, 2026.
const H = require("./harness");
const { ok } = H;
const J = JSON.stringify;
const e = (id, date, amount, more = {}) => ({
  id,
  ts: Date.parse(date + "T10:00:00Z"),
  type: "expense",
  cat: "groceries",
  amount,
  account: "b",
  date,
  payee: id,
  note: "",
  ...more,
});
const base = (settings = {}) => ({
  v: 8,
  settings: { cur: "USD", lastCheck: "2026-06-17", week: 1, clock: "24", ...settings },
  accounts: [{ id: "b", name: "Bank", type: "bank", currency: "USD", opening: 5000 }],
  txns: [
    e("today", "2026-06-17", 10),
    e("first", "2026-06-15", 20),
    e("before", "2026-06-14", 40),
    e("may", "2026-05-15", 80),
    e("april", "2026-05-14", 160),
  ],
  loans: [],
  assets: [],
});
(async () => {
  const { page, browser, errors, load } = await H.launch();
  await page.setViewportSize({ width: 360, height: 780 });
  const act = async (a, v) => {
    await page.click(`[data-act="${a}"]` + (v === undefined ? "" : `[data-v="${v}"]`));
    await page.waitForTimeout(80);
  };
  const text = sel => page.evaluate(s => document.querySelector(s)?.innerText.replace(/\s+/g, " ").trim(), sel);

  /* the rule */
  await load(base());
  const rule = await page.evaluate(() => {
    const bad = [];
    for (const start of [1, 2, 15, 16, 25, 28, 29, 30, 31, "last"]) {
      S.settings.monthStart = start;
      for (let m = "2023-11", i = 0; i < 30; i++, m = shiftMonth(m, 1)) {
        const [s, x] = monthSpan(m),
          next = monthSpan(shiftMonth(m, 1))[0];
        if (addDays(x, 1) !== next) bad.push([start, m, "gap"]);
        if (monthOf(s) !== m || monthOf(x) !== m) bad.push([start, m, s, x, "name"]);
        const len = daysBetween(s, x) + 1;
        if (len < 28 || len > 34) bad.push([start, m, len]);
      }
    }
    const at = (start, m) => ((S.settings.monthStart = start), monthSpan(m).join(" "));
    return {
      bad,
      one: at(1, "2026-06"),
      mid: at(15, "2026-06"),
      late: at(25, "2026-02"),
      last: at("last", "2026-06"),
      feb: at(31, "2028-03"),
      thirty: at(30, "2027-03"),
    };
  });
  ok(!rule.bad.length, "months follow each other without a gap, each with its own name " + J(rule.bad.slice(0, 4)));
  ok(rule.one === "2026-06-01 2026-06-30", "from the 1st: the calendar's");
  ok(rule.mid === "2026-06-15 2026-07-14", "from the 15th: named after the month it starts in " + rule.mid);
  ok(rule.late === "2026-01-25 2026-02-24", "from the 25th: after the month it ends in " + rule.late);
  ok(rule.last === "2026-05-31 2026-06-29", "from the last day " + rule.last);
  ok(rule.feb === "2028-02-29 2028-03-30", "the 31st in a leap February: its last day " + rule.feb);
  ok(rule.thirty === "2027-02-28 2027-03-29", "the 30th in February: its last day " + rule.thirty);

  /* Settings → Region */
  await load(base());
  await page.evaluate(() => ((V.screen = "settings"), render()));
  const row = () =>
    page.evaluate(() => $('#app [data-act="ms-open"]').closest(".setrow").innerText.replace(/\s+/g, " ").trim());
  ok((await row()) === "Month starts on The 1st", "Settings says the 1st, on one line: " + (await row()));
  ok(
    await page.evaluate(() =>
      ["day", "month", "year"].every(k => {
        S.settings.home = k;
        render();
        const at = q => document.querySelector(q).getBoundingClientRect().top;
        return (
          at('[data-v="week"]') < at('[data-act="ms-open"]') && at('[data-act="ms-open"]') < at('[data-act="clock"]')
        );
      })
    ),
    "there whatever Home opens on, after the first day of the week"
  );
  await act("ms-open");
  ok((await page.$$('#sheet [role="radio"]')).length === 3, "three choices");
  ok(!(await page.$('#sheet [data-act="ms-days"]')), "no day to pick for the 1st");
  await act("ms-pick", "pay");
  ok(/The 1st June: Jun 1 – Jun 30|The 1st June: Jun 1 – 30/.test(await text("#sheet")), "the 1st with its dates");
  ok((await text("#sheet")).includes("June: Jun 15 – Jul 14"), "Payday with its dates: " + (await text("#sheet")));
  ok(/The last day \w+: May 31 – Jun 29/.test(await text("#sheet")), "the last day with its dates");
  ok(await page.evaluate(() => S.settings.monthStart === 1), "nothing changes before Done");
  await act("ms-days");
  ok((await page.$$('#pop [data-act="ms-day"]')).length === 31, "31 days to pick from");
  await act("ms-day", "25");
  ok((await text("#sheet")).includes("June: May 25 – Jun 24"), "the dates follow the day");
  await act("ms-days");
  await act("ms-day", "15");
  await act("ms-done");
  ok((await page.evaluate(() => S.settings.monthStart)) === 15, "Done keeps it");
  ok(
    /^Month starts on June: Jun 15 – Jul 14 Payday, the 15th$/.test((await row()).replace(/\u2060/g, "")),
    "Settings shows it, with this month's dates: " + (await row())
  );

  /* Home */
  await page.evaluate(() => ((V.screen = "home"), (V.period = "month"), (V.anchor = today()), render()));
  ok(
    (await text("#app .plabel")) === "June Jun 15 – Jul 14",
    "Home: the name and its dates " + (await text("#app .plabel"))
  );
  ok((await page.evaluate(() => periodSums("out", "USD").sum)) === 30, "only what was spent since the 15th");
  await act("prev");
  /* the letters themselves: between the tail of a "g" in the name and the figures under it, and from the tails of the dates to
     where their box cuts */
  const air = (sel, cut) =>
    page.evaluate(
      ([sel, cut]) => {
        const small = document.querySelector(sel),
          name = small.parentElement,
          c = document.createElement("canvas").getContext("2d");
        const line = (el, put) => {
          const i = document.createElement("i");
          i.style.cssText = "display:inline-block;width:0;height:0";
          put(i);
          const y = i.getBoundingClientRect().bottom; // where its letters stand
          i.remove();
          const s = getComputedStyle(el);
          c.font = s.fontWeight + " " + s.fontSize + " " + s.fontFamily;
          return {
            up: y - c.measureText("15").actualBoundingBoxAscent,
            down: y + c.measureText("gp").actualBoundingBoxDescent,
          };
        };
        const a = line(name, i => name.prepend(i)),
          b = line(small, i => small.prepend(i)),
          em = parseFloat(getComputedStyle(small).fontSize);
        return [(b.up - a.down) / em, (small.closest(cut).getBoundingClientRect().bottom - b.down) / em].map(
          n => Math.round(n * 100) / 100
        );
      },
      [sel, cut]
    );
  for (const px of ["16px", "20.8px", "26px"]) {
    await page.evaluate(px => (document.documentElement.style.fontSize = px), px);
    const [gap, tail] = await air("#app .plabel small", "span");
    ok(
      gap >= 0.3 && gap <= 0.6 && tail >= 0,
      "Home's date at " + px + ": air between its lines, no tail cut off " + J([gap, tail])
    );
  }
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "";
    periodDialog(V);
  });
  const [grid] = await air('#pd [data-v="2026-08"] small', "button");
  ok(grid >= 0.3 && grid <= 0.6, "and between a month's name and dates in the calendar " + grid);
  await page.evaluate(() => closePop());
  ok((await text("#app .plabel")) === "May May 15 – Jun 14", "‹ goes to the month before");
  ok((await page.evaluate(() => periodSums("out", "USD").sum)) === 120, "with its own sum");
  ok((await page.evaluate(() => entryDate())) === "2026-06-14", "a new entry there gets its last day");
  await act("next");
  ok(!(await page.evaluate(() => canNext())), "› stops at this month");

  /* the period dialog */
  await act("period-open");
  ok((await page.getAttribute('#pd [data-v="2026-06"]', "class")) === "sel now", "June picked and ringed");
  ok(
    (await page.getAttribute('#pd [data-v="2026-05"]', "aria-label")).replace(/\s/g, " ") === "May: May 15 – Jun 14",
    "each month says its dates"
  );
  ok(!(await page.$('#pd [data-act="ms-open"]')), "no tip once it is chosen");
  await act("pd-month", "2026-05");
  ok((await page.evaluate(() => range().join(" "))) === "2026-05-15 2026-06-14", "a month picked there");

  /* the Summary */
  await page.evaluate(() => ((V.anchor = today()), render(), summarySheet()));
  let sm = await text("#sm");
  ok(sm.startsWith("June 2026 Jun 15 – Jul 14 $30.00"), "the Summary's month: " + sm.slice(0, 60));
  await act("sm-nav", "-1");
  sm = await text("#sm");
  ok(sm.startsWith("May 2026 May 15 – Jun 14 $120.00"), "and the one before: " + sm.slice(0, 60));
  await act("sm-open");
  ok((await page.evaluate(() => V.period + range().join(" "))) === "month2026-05-15 2026-06-14", "Home opens on it");
  await page.evaluate(() => ((V.period = "year"), (V.anchor = today()), summarySheet()));
  ok((await page.evaluate(() => SM.span.join(" "))) === "2026-01-01 2026-12-31", "a year stays a calendar year");
  await page.evaluate(() => $('#smy [data-act="sm-pick"][data-v="4"]').click());
  sm = await text("#sm");
  ok(
    /May 1 – 31(, 2026)? \$240\.00/.test(sm),
    "its bars are calendar months, a picked one says its dates: " + sm.slice(-180)
  );
  ok(
    J(await page.evaluate(() => smPeriod())) ===
      J({ period: "range", anchor: "2026-05-01", rs: "2026-05-01", re: "2026-05-31" }),
    "and opens on those days " + J(await page.evaluate(() => smPeriod()))
  );
  await page.evaluate(() => closeSheet());

  /* History and search */
  await page.evaluate(() => openHistory({}));
  const heads = () =>
    page.evaluate(() =>
      [...document.querySelectorAll("#app .hmon")].map(x => x.getAttribute("aria-label").replace(/\s/g, " "))
    );
  let hs = await heads();
  ok(
    hs.length === 3 &&
      hs[0].startsWith("June 2026 · Jun 15 – Jul 14") &&
      hs[1].startsWith("May 2026 · May 15 – Jun 14"),
    "History's headings " + J(hs)
  );
  ok(/\$120/.test(hs[1]), "with the month's own total");
  const sug = await page.evaluate(() => {
    const s = sugFind(sugTokens("may")).find(x => JSON.stringify(x).includes("May 2026"));
    return s && JSON.stringify(s.to ? s.to(HF).p : s);
  });
  ok(!!sug, "search offers May 2026");

  /* the widget */
  await page.evaluate(() => (closeSheet(), (V.screen = "home"), render()));
  const w = await page.evaluate(() => widgetRing("out", "USD"));
  ok(w.m === "2026-06" && w.start === 15 && /30/.test(w.sum), "the ring widget " + J([w.m, w.start, w.sum]));

  /* the month in view keeps its name when the start changes */
  await page.evaluate(() => {
    Object.assign(HP, { period: "month", anchor: "2026-05-15" });
    setMonthStart(1);
  });
  ok((await page.evaluate(() => range(HP).join(" "))) === "2026-05-01 2026-05-31", "History stays on May");
  await page.evaluate(() => setMonthStart("last"));
  ok((await page.evaluate(() => range(HP).join(" "))) === "2026-04-30 2026-05-30", "from the last day too");

  /* a month that ends in the next year */
  ok(
    await page.evaluate(() => {
      S.settings.monthStart = 25;
      return (
        monthOf("2026-12-28") === "2027-01" &&
        !/20/.test(monthDates("2027-01")) &&
        monthDates("2027-01") === "Dec 25 – Jan 24"
      );
    }),
    "January from Dec 25, its dates without years"
  );

  /* early January, before payday: the month is still December's, so the Month tab opens on its year */
  const jan = await page.evaluate(() => {
    const Real = Date;
    globalThis.Date = /** @type {any} */ (
      class extends Real {
        constructor(...a) {
          super(...(a.length ? a : ["2026-01-05T10:00:00"]));
        }
      }
    );
    try {
      S.settings.monthStart = 10;
      periodDialog({ period: "year", anchor: "2026-01-05" });
      PD.tab = "month";
      pdRender();
      return [PD.year, document.querySelectorAll('#pd [data-act="pd-month"]:not([disabled])').length];
    } finally {
      globalThis.Date = Real;
      closePop();
    }
  });
  ok(J(jan) === "[2025,12]", "before January's payday the Month tab has months to pick " + J(jan));

  /* the tip, the first time Month is picked */
  await load(base());
  await page.evaluate(() => ((V.screen = "home"), render(), periodDialog(V)));
  await act("pd-tab", "month");
  ok(await page.$('#pd [data-act="ms-open"]'), "a line about payday the first time");
  ok(
    !(await page.$("#pd .mgrid small, #app .plabel small")) && !(await page.$("#pd .mgrid.two")),
    "from the 1st: the plain months, no dates anywhere"
  );
  await act("pd-month", "2026-06");
  await act("period-open");
  ok(!(await page.$('#pd [data-act="ms-open"]')), "not again once a month was picked");
  await load(base());
  await page.evaluate(() => ((V.screen = "home"), render(), periodDialog(V)));
  await act("pd-tab", "month");
  await act("ms-open");
  ok((await text("#sheet")).startsWith("Month starts on"), "it opens the choice");
  await page.evaluate(() => closeSheet());

  /* a backup */
  const read = await page.evaluate(b => {
    const at = v => migrate({ ...b, settings: { ...b.settings, monthStart: v } }).settings.monthStart;
    return [15, "last", 31, 0, 32, 1.5, "15", null, {}, undefined].map(at);
  }, base());
  ok(
    J(read) === J([15, "last", 31, 1, 1, 1, 1, 1, 1, 1]),
    "a backup's choice is kept, anything else is the 1st " + J(read)
  );

  /* Delete all data: a choice like the week's first day, so it stays */
  const wiped = await page.evaluate(() => {
    Object.assign(S.settings, { monthStart: 25, week: 0 });
    wipeNow();
    return [S.settings.monthStart, S.settings.week, S.txns.length];
  });
  ok(J(wiped) === J([25, 0, 0]), "Delete all data keeps the day a month starts on " + J(wiped));
  await load(base());

  // ---- large text: the month's dates under "Month starts on" are never broken in two
  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 640 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "20.8px";
      closeSheet();
      S.settings.monthStart = 15;
      V.screen = "settings";
      render();
    });
    const dates = await page.evaluate(() => {
      const s = $('[data-act="ms-open"]').closest(".setrow").querySelector(".s"),
        t = s.firstChild,
        r = document.createRange();
      r.setStart(t, t.textContent.indexOf("15"));
      r.setEnd(t, t.textContent.length);
      return [s.textContent, new Set([...r.getClientRects()].map(x => Math.round(x.top))).size];
    });
    ok(dates[1] === 1, "large text, " + width + "px: its dates stay on one line " + J(dates));
  }

  ok(!errors.length, "no errors " + J(errors));
  await browser.close();
  process.exit(H.failures() ? 1 : 0);
})();
