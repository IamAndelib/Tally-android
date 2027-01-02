// Restoring an earlier day (1.5.8): auto backup keeps the last seven days beside "Tally backup.json", and Restore offers
// them: its question, the list of days, a day's own question, what happens when the main file or a day is damaged or
// gone, and a new folder that holds only days.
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
    ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, locale: "en-US" });
  /* the shell's folder: __main (the main file's text, or null), __days ({day: text}), __when (its last backup) */
  await ctx.addInitScript(() => {
    const say = (id, o) => setTimeout(() => window.tallyAutoBackup(o, id), 10);
    window.__days = {};
    window.__main = null;
    window.__when = 0;
    window.__asked = [];
    window.Android = {
      getColors: () => null,
      setBars() {},
      setReminders() {},
      takeActions: () => "[]",
      setBackup: j => (window.__bk = JSON.parse(j)),
      setBackupData() {},
      backupStatus: () =>
        JSON.stringify({ on: true, folder: "Documents", usable: true, last: window.__when, error: "" }),
      pickRestoreFile: () => window.__asked.push("picker"),
      pickBackupFolder() {},
      readAutoBackup: id => {
        const days = Object.keys(window.__days).sort().reverse();
        if (window.__err) return say(id, { error: window.__err });
        say(
          id,
          window.__main == null
            ? { days, none: true, error: "no_file" }
            : { days, text: window.__main, when: window.__when }
        );
      },
      readBackupDay: (id, day) => {
        window.__asked.push(day);
        const t = window.__days[day];
        say(id, t == null ? { error: "no_file" } : t === "unreadable" ? { error: "read_failed" } : { text: t, day });
      },
    };
  });
  const page = await ctx.newPage();
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  /* a notebook today with 3 entries, and the folder: main (today's) and days before today, each with fewer entries */
  const seed = (o = {}) =>
    page.evaluate(o => {
      const book = n => ({
        ...blank(),
        settings: { ...blank().settings, cur: "USD", lastCheck: today(), backupAsk: today() },
        accounts: [{ id: "b", name: "Bank", type: "bank", currency: "USD", opening: 100 }],
        txns: Array.from({ length: n }, (_, i) => ({
          id: "t" + i,
          ts: i + 1,
          date: today(),
          type: "expense",
          amount: 1,
          account: "b",
          cat: "food",
          note: "",
        })),
      });
      closeSheet();
      closePop();
      hideSnack();
      S = migrate(book(3));
      S.settings.backup = { on: true, time: "21:30" };
      Object.assign(S.settings, o.settings);
      window.__asked = [];
      window.__err = o.err || "";
      window.__when = o.when === 0 ? 0 : Date.now();
      window.__main = o.main === undefined ? JSON.stringify(book(3)) : o.main;
      window.__days = {};
      (o.days || []).forEach(([ago, n]) => {
        window.__days[addDays(today(), -ago)] = typeof n === "number" ? JSON.stringify(book(n)) : n;
      });
      V.screen = "settings";
      commit();
    }, o);
  const wait = () => page.waitForTimeout(400);
  const restore = async () => {
    await page.evaluate(() => restoreStart());
    await wait();
  };
  const buttons = () =>
    page.evaluate(() => [...document.querySelectorAll("#pop .cd-btns button")].map(b => b.textContent));
  const dialog = () =>
    page.evaluate(() => [...document.querySelectorAll("#pop .dlg-t, #pop .dlg-x")].map(x => x.textContent).join(" | "));
  const rows = () =>
    page.evaluate(() => [...document.querySelectorAll('#sheet [data-act="bk-day"]')].map(b => b.textContent));
  const snack = () => page.evaluate(() => $("#snack").textContent);
  const press = async label => {
    await page.click(`#pop .cd-btns button:text-is("${label}")`);
    await wait();
  };
  const n = () => page.evaluate(() => S.txns.length);

  // ---- 1. the question offers the earlier days, only when there are any
  await seed();
  await restore();
  ok(
    J(await buttons()) === J(["Restore", "Pick another file", "Cancel"]),
    "no earlier day: as before: " + J(await buttons())
  );
  await seed({ days: [[0, 3]] });
  await restore();
  ok(!(await buttons()).includes("Pick an earlier day"), "only today's, which is the main file: as before");
  await seed({
    days: [
      [0, 3],
      [1, 2],
      [2, 1],
      [5, 0],
    ],
  });
  await restore();
  ok(
    J(await buttons()) === J(["Restore", "Pick an earlier day", "Pick another file", "Cancel"]),
    "with earlier days: " + J(await buttons())
  );

  // ---- 2. the list, a day's own question, Restore and Undo
  await press("Pick an earlier day");
  const want = await page.evaluate(() => [
    dayName(addDays(today(), -1)),
    dayName(addDays(today(), -2)),
    dayName(addDays(today(), -5)),
  ]);
  ok(
    J(await rows()) === J(want) && want[0] === "Yesterday",
    "the days, newest first, without the main file's own: " + J(await rows())
  );
  ok(
    /Earlier days.*Tally keeps the last 7 days it backed up\./.test(await page.textContent("#sheet")),
    "said in a line: " + (await page.textContent("#sheet")).slice(0, 80)
  );
  ok(
    await page.evaluate(() =>
      [...document.querySelectorAll('#sheet [data-act="bk-day"]')].every(b => b.offsetHeight >= 48)
    ),
    "each 48px or more to tap"
  );
  await page.click('#sheet [data-act="bk-day"] >> nth=1');
  await wait();
  const md = await page.evaluate(() => monthDay(addDays(today(), -2)));
  ok(
    (await dialog()).startsWith(`Restore the backup from ${md}? | `) &&
      /1 account and 1 entry(?!\.)/.test(await dialog()),
    "its question, with what that day holds: " + (await dialog())
  );
  ok(J(await buttons()) === J(["Cancel", "Restore"]), "Cancel | Restore");
  await press("Cancel");
  ok((await n()) === 3 && (await rows()).length === 3, "Cancel: nothing changes, the list stays");
  /* a slow folder answers once the list is closed: nothing pops up any more */
  const late = await page.evaluate(async () => {
    const days = [...document.querySelectorAll('#sheet [data-act="bk-day"]')].map(b => b.dataset.v),
      after = F.after;
    restoreDay(days[1]);
    closeSheet();
    await new Promise(r => setTimeout(r, 60));
    const asked = $("#pop").innerHTML;
    if (asked) closePop();
    daysSheet(days, after);
    return asked;
  });
  ok(!late, "a day answered after its list was closed asks nothing " + late.slice(0, 60));
  await page.click('#sheet [data-act="bk-day"] >> nth=1');
  await wait();
  await press("Restore");
  ok(
    (await n()) === 1 && !(await rows()).length && /Backup restored/.test(await snack()),
    "restored: that day's entries"
  );
  ok(
    await page.evaluate(() => S.settings.backup.on && S.settings.backup.time === "21:30"),
    "auto backup stays as it is here"
  );
  await page.click('#snack [data-act="undo"]');
  await wait();
  ok((await n()) === 3, "Undo brings back what was here");

  // ---- 3. hidden balances stay hidden
  await seed({ days: [[1, 2]], settings: { hide: true } });
  await restore();
  await press("Pick an earlier day");
  await page.click('#sheet [data-act="bk-day"]');
  await wait();
  await press("Restore");
  ok(
    (await n()) === 2 && (await page.evaluate(() => S.settings.hide)),
    "a backup with balances shown never shows them"
  );

  // ---- 4. the main file damaged, gone or not readable
  for (const [what, main] of [
    ["damaged", '{"accounts":[{"id'],
    ["gone", null],
  ]) {
    await seed({
      main,
      days: [
        [0, 3],
        [1, 2],
      ],
    });
    await restore();
    ok(
      (await rows()).length === 2 && !(await buttons()).length,
      what + ": the days are offered, today's too: " + J(await rows())
    );
    ok(J(await page.evaluate(() => window.__asked)) === "[]", what + ": no file picker on top");
    await page.click('#sheet [data-act="bk-file"]');
    await wait();
    ok(J(await page.evaluate(() => window.__asked)) === '["picker"]', what + ": Pick another file is still there");
    await seed({ main });
    await restore();
    ok(
      J(await page.evaluate(() => window.__asked)) === '["picker"]' && !(await rows()).length,
      what + ", no days: the file picker, as before"
    );
  }
  await seed({ err: "no_access", days: [[1, 2]] });
  await restore();
  ok(J(await page.evaluate(() => window.__asked)) === '["picker"]', "a folder that can't be opened: the picker");

  // ---- 5. a day that can't be read says so, and the list stays
  await seed({
    days: [
      [1, "unreadable"],
      [2, "{not a backup"],
      [3, 1],
    ],
  });
  await restore();
  await press("Pick an earlier day");
  for (const i of [0, 1]) {
    await page.evaluate(() => hideSnack());
    await page.click(`#sheet [data-act="bk-day"] >> nth=${i}`);
    await wait();
    ok(
      !!(await snack()) && !(await buttons()).length && (await rows()).length === 3,
      `a bad day: “${await snack()}”, the list stays`
    );
  }
  await page.click('#sheet [data-act="bk-day"] >> nth=2');
  await wait();
  await press("Restore");
  ok((await n()) === 1, "another day still restores");

  // ---- 6. reinstalled: when the main file was written isn't known, so no day is left out
  await seed({
    when: 0,
    days: [
      [1, 2],
      [2, 1],
    ],
  });
  await restore();
  await press("Pick an earlier day");
  ok((await rows()).length === 2, "every day is listed: " + J(await rows()));

  // ---- 7. a folder picked for auto backup that holds only days isn't an empty one
  const pick = async () => {
    await page.evaluate(() => {
      S.settings.backup.on = false;
      folderCheck();
    });
    await wait();
  };
  await seed({ main: null });
  await pick();
  ok(await page.evaluate(() => S.settings.backup.on && !$("#pop").innerHTML), "an empty folder: auto backup is on");
  await seed({
    main: null,
    days: [
      [3, 2],
      [4, 1],
    ],
  });
  await pick();
  ok(
    (await page.evaluate(() => !S.settings.backup.on)) && (await buttons()).includes("Restore"),
    "only days: asked first: " + J(await buttons())
  );
  await press("Restore");
  await press("Restore");
  ok(
    (await n()) === 2 && (await page.evaluate(() => S.settings.backup.on)),
    "Restore takes the newest of them, then auto backup is on"
  );
  /* the backup there can't be read, or the newest day can't: the good days are offered before Overwrite */
  for (const [what, o] of [
    [
      "the main file damaged",
      {
        main: '{"accounts":[{"id',
        days: [
          [3, 2],
          [4, 1],
        ],
      },
    ],
    [
      "the main file gone, the newest day damaged",
      {
        main: null,
        days: [
          [2, "{not a backup"],
          [3, 2],
          [4, 1],
        ],
      },
    ],
  ]) {
    await seed(o);
    await pick();
    ok(
      J(await buttons()) === J(["Pick an earlier day", "Pick another folder", "Overwrite", "Cancel"]),
      what + ": " + J(await buttons())
    );
    if (!(await buttons()).includes("Pick an earlier day")) continue;
    await press("Pick an earlier day");
    ok((await rows()).length === 2 && !(await page.evaluate(() => S.settings.backup.on)), what + ": the days to pick");
    await page.click('#sheet [data-act="bk-day"] >> nth=0');
    await wait();
    await press("Restore");
    ok(
      (await n()) === 2 && (await page.evaluate(() => S.settings.backup.on)) && !(await rows()).length,
      what + ": the day is restored, and auto backup goes on in that folder"
    );
  }
  /* "Pick another file" under those days: the file takes the backup's place, so auto backup goes on in that folder as it
     does after a day; a picker closed, or a file that isn't a backup, leaves nothing behind for a later Restore */
  const damaged = { main: '{"accounts":[{"id', days: [[3, 2]] },
    isOn = () => page.evaluate(() => S.settings.backup.on),
    other = async () => {
      await seed(damaged);
      await pick();
      await press("Pick an earlier day");
      await page.click('#sheet [data-act="bk-file"]');
      await wait();
    },
    file = async () => {
      await page.evaluate(() => window.tallyRestore(JSON.stringify({ ...S, txns: S.txns.slice(0, 1) }), null));
      await wait();
      await press("Restore");
    };
  await other();
  await file();
  ok((await n()) === 1 && (await isOn()), "another file instead of a day: restored, and auto backup goes on");
  for (const [what, args] of [
    ["the picker closed", [null, null]],
    ["a file that isn't a backup", ["hello", null]],
    ["a file that can't be read", [null, "cant_read"]],
  ]) {
    await other();
    await page.evaluate(a => window.tallyRestore(a[0], a[1]), args);
    await wait();
    await file();
    ok((await n()) === 1 && !(await isOn()), what + ", then a file from Settings: auto backup stays off");
  }
  await seed({ main: '{"accounts":[{"id' });
  await pick();
  ok(!(await buttons()).includes("Pick an earlier day"), "damaged, no days: as before: " + J(await buttons()));
  await press("Cancel");
  await seed({ days: [[1, 1]] });
  await pick();
  ok((await buttons()).includes("Restore"), "a backup there still asks");

  ok(!errors.length, "no page errors: " + J(errors));
  await browser.close();
  process.exitCode = fails ? 1 : 0;
})();
