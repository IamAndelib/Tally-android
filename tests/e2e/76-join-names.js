// One person written two ways: the loan sheet's rename offers the other names ("Same person as"), and a name that is
// already there asks to join. Every loan of the old name takes the new one; open ones of the same direction and
// currency become one list. What is owed and every account balance stay the same; what changes in the Extras or charges
// counted so far is said first; Undo brings both lists back exactly.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const J = x => JSON.stringify(x);
const x = (id, ts, date, type, amount, account, extra) => ({ id, ts, date, type, amount, account, note: "", ...extra });
const L = (id, kind, person, o) => ({
  id,
  ts: 1,
  kind,
  person,
  account: "c",
  date: "2026-06-01",
  note: "",
  status: "open",
  ...o,
});
const lent = (id, ts, day, n, l, o) => x(id, ts, day, "loan", n, "c", { loan: l, dir: "out", principal: true, ...o });
const back = (id, ts, day, n, l, o) => x(id, ts, day, "loan", n, "c", { loan: l, dir: "in", ...o });
const base = {
  v: 8,
  settings: { cur: "USD", lastCheck: "2026-06-17", backupAsk: "2026-06-17", week: 1, clock: "24" },
  accounts: [
    { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 5000 },
    { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 5000 },
    { id: "e", name: "Euro", type: "bank", currency: "EUR", opening: 5000 },
  ],
  assets: [],
};

(async () => {
  const browser = await chromium.launch(launchOptions),
    errors = [];
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "en-US" });
  await ctx.addInitScript(() => {
    window.Android = {
      getColors: () => null,
      setBars() {},
      setWidget() {},
      setReminders: s => (window.REM = JSON.parse(s)),
      takeActions: () => "[]",
    };
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(4000);
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  const load = (loans, txns) =>
    page.evaluate(
      s => {
        closeSheet();
        $("#snack").innerHTML = "";
        S = migrate(s);
        V.screen = "assets";
        commit();
        window.data = () => {
          const sort = v =>
            Array.isArray(v)
              ? v.map(sort)
              : v && typeof v === "object"
                ? Object.fromEntries(
                    Object.keys(v)
                      .sort()
                      .map(k => [k, sort(v[k])])
                  )
                : v;
          return JSON.stringify(sort({ t: S.txns, l: S.loans, a: S.accounts }));
        };
        window.sums = () => {
          const o = {};
          S.loans.forEach(l => {
            const i = loanInfo(l),
              k = l.kind + " " + i.cur;
            if (i.open) o[k] = rnd((o[k] || 0) + i.left);
          });
          return JSON.stringify([o, balances(), S.txns.length]);
        };
        window.txt = s => [...document.querySelectorAll(s)].map(e => e.innerText.replace(/\s+/g, " ").trim());
        window.was = data();
        window.sum = sums();
      },
      { ...base, loans, txns }
    );
  const tap = async s => {
    await page.click(s);
    await page.waitForTimeout(60);
  };
  const rename = async (id, to) => {
    await page.evaluate(id => loanOpen(id), id);
    await tap('#sheet [data-act="loan-rename"]');
    if (to != null) {
      await page.fill("#l-person", to);
      await page.press("#l-person", "Enter");
      await page.waitForTimeout(60);
    }
  };
  const asked = () => page.evaluate(() => ({ t: txt("#pop h3")[0] || "", x: txt("#pop .dlg-x")[0] || "" }));
  const undo = () => tap("#snack button");
  const two = [
    L("l1", "lend", "Sam", { note: "for the car" }),
    L("l2", "lend", "Samuel", { date: "2026-06-09", note: "tickets" }),
    L("l3", "borrow", "Maya", { account: "b" }),
  ];
  const twoT = [
    lent("d1", 10, "2026-06-01", 80, "l1", { due: "2026-06-25", note: "first" }),
    lent("d2", 20, "2026-06-09", 46, "l2", { due: "2026-06-20" }),
    x("d3", 5, "2026-06-04", "loan", 150, "b", { loan: "l3", dir: "in", principal: true }),
    back("p2", 30, "2026-06-10", 6, "l2"),
  ];

  // ---- the names to pick from
  await load(two, twoT);
  await rename("l2");
  let r = await page.evaluate(() => ({
    lbl: txt("#sheet .joinrow .lbl")[0],
    names: txt("#sheet .joinrow .chip"),
    /* drawn lower than what can be tapped: how far up and down a tap still lands on it */
    h: Math.min(
      ...[...document.querySelectorAll("#sheet .joinrow .chip")].map(b => {
        const q = b.getBoundingClientRect(),
          on = y => document.elementFromPoint(q.x + q.width / 2, y) === b;
        let n = 0;
        for (let y = q.top - 20; y < q.bottom + 20; y++) if (on(y)) n++;
        return n;
      })
    ),
    focus: document.activeElement.id,
  }));
  ok(
    r.lbl === "Same person as" && J(r.names) === J(["Sam", "Maya"]),
    "the other names, the newest first, not its own: " + J(r)
  );
  ok(r.focus === "l-person" && r.h >= 48, "still typing in the name; 48 px to tap " + J(r));
  await tap('#sheet .joinrow .chip:has-text("Sam")');
  r = await asked();
  ok(r.t === "Join Samuel and Sam?", "a tap on a name asks: " + J(r));
  ok(r.x === "Sam owes you $120.00 in all", "one line: what will be owed: " + r.x);
  r = await page.evaluate(() => ({
    b: txt("#pop .cd-btns .btn"),
    line: new Set([...document.querySelectorAll("#pop .cd-btns .btn")].map(b => b.offsetTop)).size,
    x: ($("#pop .qx") || { getAttribute() {} }).getAttribute("aria-label"),
  }));
  ok(J(r.b) === J(["Keep both", "Join"]) && r.line === 1 && r.x === "Cancel", "two answers and the cross " + J(r));
  await tap("#pop .qx");
  ok(
    await page.evaluate(() => data() === was && !$("#pop").innerHTML && txt("#sheet .lname")[0] === "Samuel"),
    "the cross: nothing changed, the name is back"
  );

  // ---- joined
  await rename("l2", "sam");
  ok((await asked()).t === "Join Samuel and Sam?", "typed in another case it is the same person, as written there");
  await tap('#pop .btn:has-text("Join")');
  r = await page.evaluate(() => ({
    loans: S.loans.map(l => [l.id, l.person, l.note, l.date]),
    of: S.txns.map(t => t.loan),
    due: [entry("d1").due, entry("d2").due],
    note: entry("d1").note,
    same: sums() === sum,
    title: txt("#sheet .lname")[0],
    left: loanInfo(loan(F.id)).left,
    say: txt("#snack .snack span")[0],
    rem: window.REM.dues.map(d => d.who),
  }));
  ok(
    r.loans.length === 2 &&
      r.loans.some(l => l[1] === "Sam" && l[2] === "tickets · for the car" && l[3] === "2026-06-01"),
    "one list, both notes, from the first day: " + J(r.loans)
  );
  ok(J(r.due) === J(["2026-06-25", "2026-06-20"]) && r.note === "first", "due days and the entries' notes stay");
  ok(r.same && r.left === 120, "owed in all, every balance and the number of entries are the same: " + J(r));
  ok(r.title === "Sam" && r.say === "Saved", "the sheet shows the joined list: " + J(r));
  ok(J(r.rem.sort()) === J(["Maya", "Sam"]), "one reminder for Sam, not two: " + J(r.rem));
  await undo();
  ok(await page.evaluate(() => data() === was), "Undo: both lists exactly as they were");
  r = await page.evaluate(() => txt("#sheet .lname")[0]);
  ok(r === "Samuel", "and the sheet it was on is back: " + r);

  // ---- two lists kept, and a name nobody has
  await rename("l2", "Sam");
  await tap('#pop .btn:has-text("Keep both")');
  r = await page.evaluate(() => S.loans.map(l => l.person));
  ok(J(r) === J(["Sam", "Sam", "Maya"]), "Keep both only renames this one " + J(r));
  await undo();
  await rename("l2", "Zoe");
  ok(
    await page.evaluate(() => !$("#pop").innerHTML && loan("l2").person === "Zoe" && S.loans.length === 3),
    "a new name asks nothing, as before"
  );
  await undo();
  await rename("l2", "SAMUEL");
  ok(
    await page.evaluate(() => !$("#pop").innerHTML && loan("l2").person === "SAMUEL"),
    "its own name in capitals is only spelling"
  );
  // leaving the field with a known name asks too
  await load(two, twoT);
  await rename("l2");
  await page.fill("#l-person", "Sam");
  await page.evaluate(() => $("#l-person").blur());
  await page.waitForTimeout(60);
  ok((await asked()).t === "Join Samuel and Sam?", "leaving the field asks as well");
  await page.evaluate(() => goBack());
  ok(await page.evaluate(() => data() === was && !!$("#sheet").innerHTML), "Back closes only the question");

  // ---- accents, a lending and a loan, two currencies, cleared and written off, three of one name
  await load(
    [
      L("a1", "lend", "José"),
      L("a2", "lend", "Jose M"),
      L("a3", "borrow", "José"),
      L("a4", "lend", "José", { account: "e" }),
      L("a5", "lend", "Jose M", { status: "writeoff" }),
      L("a6", "lend", "José"),
      L("a7", "lend", "Jose M"),
    ],
    [
      lent("q1", 1, "2026-06-01", 10, "a1"),
      lent("q2", 2, "2026-06-02", 20, "a2"),
      x("q3", 3, "2026-06-03", "loan", 30, "c", { loan: "a3", dir: "in", principal: true }),
      x("q4", 4, "2026-06-04", "loan", 40, "e", { loan: "a4", dir: "out", principal: true }),
      lent("q5", 5, "2026-06-05", 50, "a5"),
      lent("q6", 6, "2026-06-06", 60, "a6"),
      back("q6b", 7, "2026-06-07", 60, "a6"),
      lent("q7", 8, "2026-06-08", 70, "a7"),
    ]
  );
  await rename("a2", "jose");
  r = await asked();
  ok(r.t === "Join Jose M and José?", "without its accent it is the same name: " + r.t);
  ok(r.x.startsWith("José owes you $100.00 in all"), "all three open ones: " + r.x);
  await tap('#pop .btn:has-text("Join")');
  r = await page.evaluate(() => ({
    n: S.loans.map(l => l.id + ":" + l.person + ":" + loanInfo(l).st),
    same: sums() === sum,
  }));
  ok(
    J(r.n.sort()) ===
      J(["a2:José:active", "a3:José:active", "a4:José:active", "a5:José:writeoff", "a6:José:cleared"]) && r.same,
    "only open ones of one direction and currency join, the others take the name: " + J(r)
  );
  await undo();
  ok(await page.evaluate(() => data() === was), "Undo brings all of it back");

  // nothing to put together: only a rename; with more under the old name, it all goes along
  const kim = [L("k1", "borrow", "Kim"), L("k2", "lend", "Lee")],
    kimT = [
      x("n1", 1, "2026-06-01", "loan", 30, "c", { loan: "k1", dir: "in", principal: true }),
      lent("n2", 2, "2026-06-02", 40, "k2"),
    ];
  await load(kim, kimT);
  await rename("k1", "Lee");
  ok(
    await page.evaluate(() => !$("#pop").innerHTML && loan("k1").person === "Lee" && S.loans.length === 2),
    "a loan and a lending: nothing to join, no question"
  );
  await load([...kim, L("k3", "lend", "Kim", { status: "writeoff" })], [...kimT, lent("n3", 3, "2026-06-03", 5, "k3")]);
  await rename("k1", "Lee");
  r = await asked();
  ok(r.x === "Kim becomes Lee everywhere", "more under Kim: " + r.x);
  await tap('#pop .btn:has-text("Join")');
  r = await page.evaluate(() => [S.loans.map(l => l.person), sums() === sum]);
  ok(J(r) === J([["Lee", "Lee", "Lee"], true]), "the name only, everywhere: " + J(r));

  // ---- an Extra counted so far can change
  const extra = (day, due) => [
    [L("m1", "lend", "Ann"), L("m2", "lend", "Anna")],
    [
      lent("e1", 1, "2026-05-01", 100, "m1", { onTop: 20 }),
      lent("e2", 2, "2026-05-02", 100, "m2", due ? { due } : {}),
      back("e3", 3, day, 110, "m1"),
    ],
  ];
  for (const day of ["2026-05-20", "2026-06-10"]) {
    await load(...extra(day, "2026-06-20"));
    await rename("m1", "Anna");
    r = await asked();
    ok(r.x.includes("Extras: $10.00 → $0.00"), day + ": what changes is said: " + r.x);
    await tap('#pop .btn:has-text("Join")');
    ok(
      await page.evaluate(() => sums() === sum && loanParts().length === 0),
      "and it is so; owed and balances the same"
    );
    await undo();
    ok(
      await page.evaluate(
        () => data() === was && loanParts()[0].amount === 10 && loanParts()[0].date === entry("e3").date
      ),
      "Undo: the past month counts it again"
    );
  }
  // the same for a loan's charges
  await load(
    [L("m1", "borrow", "Ann"), L("m2", "borrow", "Anna")],
    [
      x("e1", 1, "2026-05-01", "loan", 100, "c", { loan: "m1", dir: "in", principal: true, onTop: 20 }),
      x("e2", 2, "2026-05-02", "loan", 100, "c", { loan: "m2", dir: "in", principal: true, due: "2026-06-20" }),
      x("e3", 3, "2026-06-10", "loan", 110, "c", { loan: "m1", dir: "out" }),
    ]
  );
  await rename("m1", "Anna");
  r = await asked();
  ok(
    r.x.startsWith("You owe Anna $110.00 in all") && r.x.includes("Charges: $10.00 → $0.00"),
    "a loan's charges: " + r.x
  );
  await page.evaluate(() => goBack());
  // only the days change
  await load(
    [L("m1", "lend", "Ann"), L("m2", "lend", "Anna")],
    [
      lent("e1", 1, "2026-05-01", 100, "m1", { onTop: 20 }),
      back("e2", 2, "2026-05-10", 110, "m1"),
      lent("e3", 3, "2026-05-02", 10, "m2", { due: "2026-05-05" }),
      back("e4", 4, "2026-05-12", 5, "m2"),
    ]
  );
  r = await page.evaluate(() => loanParts().map(p => [p.date, p.amount]));
  await rename("m1", "Anna");
  const q = await asked();
  ok(
    q.x.includes("Extras: $10.00 → $5.00") || q.x.includes("Extras move to other days"),
    "days or sums, it is said: " + J(r) + " " + q.x
  );
  await page.evaluate(() => goBack());
  await load(
    [L("m1", "lend", "Ann"), L("m2", "lend", "Anna")],
    [
      lent("e1", 1, "2026-05-01", 100, "m1", { onTop: 20 }),
      back("e2", 2, "2026-05-10", 110, "m1"),
      lent("e3", 3, "2026-05-02", 20, "m2", { due: "2026-05-05" }),
      back("e4", 4, "2026-05-12", 10, "m2"),
      lent("e5", 5, "2026-05-14", 1, "m2"),
    ]
  );
  await rename("m1", "Anna");
  r = await asked();
  const how = await page.evaluate(() => {
    const p = () => loanParts().map(z => [z.date, z.amount]);
    return p();
  });
  ok(/Extras( move to other days|:)/.test(r.x), J(how) + " " + r.x);
  await page.evaluate(() => goBack());

  // an amount on top is untouched when nothing about it changes: not said
  await load(...extra("2026-06-10", ""));
  await rename("m1", "Anna");
  r = await asked();
  ok(!r.x.includes("Extras"), "nothing changes for them: nothing said: " + r.x);
  await page.evaluate(() => goBack());

  // ---- long names, large text
  await load(
    [L("l1", "lend", "Maximiliane Oberhauser-Friedrichs"), L("l2", "lend", "Maxi"), ...two.slice(2)],
    [lent("d1", 1, "2026-06-01", 5, "l1"), lent("d2", 2, "2026-06-02", 5, "l2"), twoT[2]]
  );
  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => (document.documentElement.style.fontSize = "24px"));
  await rename("l2");
  const wide = () =>
    page.evaluate(() =>
      [...document.querySelectorAll("#sheet .joinrow *, #pop .dialog *")]
        .filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline")
        .map(e => e.className + ":" + e.innerText)
    );
  r = await wide();
  ok(!r.length, "names fit at 150% on 320 px " + J(r));
  await tap('#sheet .joinrow .chip:has-text("Maximiliane")');
  r = await wide();
  ok(!r.length && (await asked()).t, "and the question " + J(r));

  // two loans without a name may be two people: a name given to one is only that one's
  await load(
    [L("l1", "lend", "", {}), L("l2", "lend", "", {}), L("l3", "lend", "Sam", {})],
    [
      lent("d1", 1, "2026-06-01", 50, "l1"),
      lent("d2", 2, "2026-06-01", 70, "l2"),
      lent("d3", 3, "2026-06-01", 10, "l3"),
    ]
  );
  ok((await page.evaluate(() => joinName(loan("l1"), "Sam"))) === "", "no question for a loan that had no name");
  // balances hidden: the open loan's figure shows, another list's doesn't
  await load(
    [
      L("l1", "lend", "Samuel", {}),
      L("l2", "lend", "Sam", {}),
      L("b1", "borrow", "Samuel", {}),
      L("b2", "borrow", "Sam", {}),
    ],
    [
      lent("d1", 1, "2026-06-01", 50, "l1"),
      lent("d2", 2, "2026-06-01", 70, "l2"),
      { ...lent("d3", 3, "2026-06-01", 31, "b1"), dir: "in" },
      { ...lent("d4", 4, "2026-06-01", 11, "b2"), dir: "in" },
    ]
  );
  const hid = await page.evaluate(() => {
    S.settings.hide = true;
    loanOpen("l1");
    joinAsk("l1", "Sam");
    const t = $("#pop").innerText;
    closePop();
    closeSheet();
    S.settings.hide = false;
    return t;
  });
  ok(/120/.test(hid) && !/42/.test(hid), "balances hidden: only the open loan's own figure: " + J(hid));

  ok(!errors.length, "no page errors " + J(errors));
  await browser.close();
  process.exitCode = fails ? 1 : process.exitCode;
})();
