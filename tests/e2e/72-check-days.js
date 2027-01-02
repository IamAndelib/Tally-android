// Balance check on picked weekdays (#88): Settings' row says the days, its button opens a sheet with the seven days and
// the time, the shell is told the days, and Home's card comes only on them. The evening reminder has the same sheet (#57).
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const J = x => JSON.stringify(x);

(async () => {
  const browser = await chromium.launch(launchOptions),
    errors = [];
  const open = async (o = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "en-GB", ...o }),
      page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    await ctx.addInitScript(() => {
      window.Android = {
        getColors: () => null,
        setBars() {},
        setWidget() {},
        takeActions: () => "[]",
        setReminders: j => (window.__rem = JSON.parse(j)),
      };
    });
    await page.goto(appUrl);
    await page.evaluate(() => {
      window.seed = remind => {
        const d = blank();
        S = migrate({
          ...d,
          settings: { ...d.settings, cur: "USD", backupAsk: today(), remind: { ...d.settings.remind, ...remind } },
          accounts: [{ id: "b", name: "Bank", type: "bank", currency: "USD", opening: 5000 }],
        });
        checkAsked = "";
        V.screen = "home";
        commit();
        syncReminders();
      };
      seed({});
    });
    return { ctx, page };
  };
  const { ctx, page } = await open();
  const days = () => page.evaluate(() => S.settings.remind.checkDays);
  const settings = () =>
    page.evaluate(() => {
      V.screen = "settings";
      render();
    });
  const row = () =>
    page.evaluate(() => {
      const r = $('#app [data-act="check-form"]').closest(".setrow");
      return [r.querySelector(".mid .s").textContent, r.querySelector(".tbtn span").textContent];
    });
  const sheet = () =>
    page.evaluate(() => ({
      title: ($("#sheet h2") || {}).textContent || "",
      letters: [...document.querySelectorAll("#sheet .wdays button")].map(b => b.textContent).join(""),
      names: [...document.querySelectorAll("#sheet .wdays button")].map(b => b.getAttribute("aria-label")).join(" "),
      on: [...document.querySelectorAll('#sheet .wdays [aria-pressed="true"]')].map(b => +b.dataset.v),
      says: ($("#check-says") || {}).textContent || "",
      joined: document.querySelectorAll("#sheet .wdays .jl, #sheet .wdays .jr").length,
      time: ($('#sheet [data-act="check-time"] span') || {}).textContent || "",
    }));
  const tap = d => page.click('#sheet .wdays [data-v="' + d + '"]');

  // ---- 1. what is stored
  let r = await page.evaluate(() => {
    const of = v => {
      const d = blank();
      if (v === undefined) delete d.settings.remind.checkDays;
      else d.settings.remind.checkDays = v;
      return migrate(d).settings.remind.checkDays.join("");
    };
    return [
      blank().settings.remind.checkDays.join(""),
      of(undefined),
      of([]),
      of("1"),
      of([5, 1, 1, 3, 9, -1, "2", 0.5]),
    ];
  });
  ok(
    J(r) === J(["0123456", "0123456", "0123456", "0123456", "135"]),
    "every day unless some are picked; a broken list is every day, stray ones drop out " + J(r)
  );
  r = await page.evaluate(() => window.__rem.check.days);
  ok(J(r) === "[0,1,2,3,4,5,6]", "the shell is told every day " + J(r));

  // ---- 2. the row and the sheet
  await settings();
  ok(J(await row()) === '["Every day","08:00"]', "the row: Every day, 08:00 " + J(await row()));
  await page.click('#app [data-act="check-form"]');
  r = await sheet();
  ok(
    r.title === "Balance check" &&
      r.letters === "MTWTFSS" &&
      r.names === "Monday Tuesday Wednesday Thursday Friday Saturday Sunday" &&
      r.on.length === 7 &&
      r.says === "Every day" &&
      r.time === "08:00",
    "the sheet: seven days from Monday, all on, the time " + J(r)
  );
  ok(r.joined === 7, "seven in a row are one bar");
  for (const d of [1, 2, 3, 4, 5, 6]) await tap(d);
  r = await sheet();
  ok(J(r.on) === "[0]" && r.says === "Every Sunday" && !r.joined, "only Sunday " + J(r));
  await tap(0);
  r = await sheet();
  ok(r.on.length === 0 && r.says === "Pick at least one day", "none: it says what is missing " + J(r.says));
  await page.click('#sheet [data-act="check-save"]');
  ok(
    (await sheet()).title === "Balance check" &&
      (await page.evaluate(() => $("#snack").textContent)) === "Pick at least one day",
    "Save with none stays"
  );
  for (const d of [1, 3, 5]) await tap(d);
  r = await sheet();
  ok(r.says === "Every Monday, Wednesday and Friday" && !r.joined, "three apart " + J(r.says));
  await page.click('#sheet [data-act="close"]');
  ok((await days()).length === 7, "✕ changes nothing");
  await page.click('#app [data-act="check-form"]');
  for (const d of [2, 4, 6, 0]) await tap(d);
  await page.click('#sheet [data-act="check-time"]');
  await page.evaluate(() => {
    closePop();
    F.time = "07:30"; // the wheel itself is suite 19's
    checkSheetSync();
  });
  await page.click('#sheet [data-act="check-save"]');
  r = await page.evaluate(() => [window.__rem.check.days, window.__rem.check.h, window.__rem.check.m]);
  ok(J(r) === "[[1,3,5],7,30]", "Save: the shell has the days and the time " + J(r));
  ok(J(await row()) === '["Mon, Wed, Fri","07:30"]', "the row says them " + J(await row()));
  /* the wheel's answer goes to the sheet, not to the setting */
  await page.click('#app [data-act="check-form"]');
  await page.click('#sheet [data-act="check-time"]');
  await page.waitForSelector("#pop .wheel");
  await page.evaluate(() => {
    const c = TP.cols.find(c => c.id === "h");
    $("#tp-h").scrollTop = (c.vals.length + 9) * W_ROW;
  });
  await page.waitForTimeout(250);
  await page.evaluate(() => timeOk());
  r = [(await sheet()).time, await page.evaluate(() => S.settings.remind.checkTime)];
  ok(J(r) === '["09:30","07:30"]', "the time picked shows in the sheet and is saved only with Save " + J(r));
  await page.click('#sheet [data-act="close"]');

  ok(
    (await page.getAttribute('#app [data-act="check-form"]', "aria-label")) === "Balance check, Mon, Wed, Fri, 07:30",
    "a screen reader hears what the button opens"
  );

  // ---- 3. how the days are said
  const say = (list, week) =>
    page.evaluate(
      ([list, week]) => {
        S.settings.week = week;
        return [checkDaysText(list, "long"), checkDaysText(list, "short")];
      },
      [list, week]
    );
  for (const [list, week, long, short] of [
    [[1, 2, 3, 4, 5], 1, "Mon – Fri", "Mon – Fri"],
    [[1, 2, 3, 6], 1, "Mon – Wed, Sat", "Mon – Wed, Sat"],
    [[0, 6], 1, "Every Saturday and Sunday", "Sat, Sun"],
    [[0, 5, 6], 1, "Fri – Sun", "Fri – Sun"],
    [[0, 5, 6], 0, "Every Sunday, Friday and Saturday", "Sun, Fri, Sat"],
    [[0], 1, "Every Sunday", "Every Sunday"],
    [[0, 1, 2, 3, 4, 5, 6], 6, "Every day", "Every day"],
  ]) {
    r = await say(list, week);
    ok(J(r) === J([long, short]), "week from " + week + ", " + J(list) + ": " + J(r));
  }
  await page.evaluate(() => {
    S.settings.week = 0;
    checkSheet();
  });
  ok((await sheet()).letters === "SMTWTFS", "the days follow the first day of the week");
  await page.evaluate(() => closeSheet());

  // ---- 4. Home's card, on the picked days only, once its time has come
  const card = r =>
    page.evaluate(r => {
      seed(r);
      return !!document.querySelector("#app .check");
    }, r);
  const dow = await page.evaluate(() => new Date().getDay()),
    other = [0, 1, 2, 3, 4, 5, 6].filter(d => d !== dow);
  ok(await card({ checkDays: [dow], checkTime: "00:00" }), "today picked, its time come: the card");
  ok(!(await card({ checkDays: other, checkTime: "00:00" })), "today not picked: no card");
  ok(!(await card({ checkDays: [dow], checkTime: "23:59" })), "picked, but its time still to come: no card");
  await page.evaluate(() => window.tallyOpen("check"));
  ok(await page.$("#app .check"), "its notification tapped: the card, whatever the time");
  await card({ checkDays: other, checkTime: "00:00" });
  await page.evaluate(() => window.tallyOpen("check"));
  ok(await page.$("#app .check"), "… and on a day not picked");

  await page.evaluate(() => {
    S.settings.remind.check = false;
    commit();
  });
  ok(!(await page.$("#app .check")), "switched off after that: the card goes too");
  await page.evaluate(() => (S.settings.remind.check = true));

  // ---- 5. the evening reminder: the same sheet, its own days and time
  const nudge = () =>
    page.evaluate(() => {
      const b = $('#app [data-act="nudge-form"]');
      return [b.closest(".setrow").querySelector(".mid .s").textContent, b.textContent, b.getAttribute("aria-label")];
    });
  await page.evaluate(() => {
    seed({ checkDays: [2] });
    S.settings.week = 1;
  });
  await settings();
  r = await nudge();
  ok(
    J(r) === J(["If nothing is written", "21:00", "Evening reminder, Every day, 21:00"]),
    "the evening reminder: every day unless some are picked " + J(r)
  );
  ok(J(await page.evaluate(() => window.__rem.daily.days)) === "[0,1,2,3,4,5,6]", "the shell is told so");
  await page.click('#app [data-act="nudge-form"]');
  r = await sheet();
  ok(
    r.title === "Evening reminder" &&
      r.on.length === 7 &&
      r.says === "Every day, if nothing is written that day" &&
      r.time === "21:00",
    "its sheet: its own days and time " + J(r)
  );
  for (const d of [1, 2, 3, 4, 5, 6]) await tap(d);
  r = (await sheet()).says;
  ok(r === "Every Sunday, if nothing is written that day", "only Sunday " + J(r));
  await tap(0);
  ok((await sheet()).says === "Pick at least one day", "none: it says what is missing");
  await tap(0);
  await page.click('#sheet [data-act="check-time"]');
  ok(/Evening reminder/.test(await page.textContent("#pop")), "the time's wheel says what it is for");
  await page.evaluate(() => {
    closePop();
    F.time = "20:15";
    checkSheetSync();
  });
  await page.click('#sheet [data-act="check-save"]');
  r = await page.evaluate(() => [window.__rem.daily, window.__rem.check.days, S.settings.remind.checkTime]);
  ok(
    J(r) === J([{ on: true, h: 20, m: 15, days: [0] }, [2], "08:00"]),
    "Save: the shell has them, the balance check keeps its own " + J(r)
  );
  r = await nudge();
  ok(
    J(r) === J(["Every Sunday, if nothing is written", "20:15", "Evening reminder, Every Sunday, 20:15"]),
    "the row says the day " + J(r)
  );
  r = await page.evaluate(() => {
    const of = v => migrate({ ...S, settings: { ...S.settings, remind: { ...S.settings.remind, days: v } } });
    return [[0], undefined, [], [6, 6, 9]].map(v => of(v).settings.remind.days.join(""));
  });
  ok(J(r) === J(["0", "0123456", "0123456", "6"]), "kept; none or a broken list is every day " + J(r));

  // ---- 6. what keeps them
  r = await page.evaluate(() => {
    seed({ checkDays: [2, 4] });
    const back = migrate(JSON.parse(JSON.stringify(S))).settings.remind.checkDays;
    wipeNow();
    return [back, S.settings.remind.checkDays];
  });
  ok(J(r) === "[[2,4],[2,4]]", "a backup keeps the days, Delete all data too " + J(r));
  await ctx.close();

  // ---- 7. other languages: whole, whatever the grammar
  for (const [uiLang, locale, want, says] of [
    ["de", "de-DE", "Jeden Montag und Mittwoch", "Jeden Tag, wenn "],
    ["ru", "ru-RU", "Дни: понедельник и среда", "Каждый день, если "],
    ["zh-Hans", "zh-CN", "每星期一和星期三", "每天，"],
  ]) {
    const { ctx, page } = await open({ uiLang, locale });
    const t = await page.evaluate(() => checkDaysText([1, 3], "long"));
    ok(t === want, uiLang + ": " + t);
    const s = await page.evaluate(() => (checkSheet("nudge"), $("#check-says").textContent));
    ok(s.startsWith(says), uiLang + ": " + s);
    await ctx.close();
  }

  ok(!errors.length, "no page errors " + J(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exitCode = fails ? 1 : 0;
})().catch(e => {
  console.error(e);
  process.exit(1);
});
