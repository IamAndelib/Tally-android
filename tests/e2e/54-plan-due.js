// What's due, worked out (plan.js, payday() and planDue(), spec §10.1, §10.9, §12): per currency, payday is the next
// date of the person's pay (the largest repeating money in, or the one they chose), or the end of the month without
// one; a pay not ticked off runs to its date after. Due holds every open date before payday, the oldest overdue one
// first, an item once with all its dates; after payday, each item once at its next date; undated ones apart. Paid and
// skipped dates, paused and ended items, other currencies and a repeat's start and count are respected. Loans with a
// due date are in it too. The test clock is Wed, Jun 17, 2026.
const { launch, ok, failures } = require("./harness");

const acc = (id, type, cur = "USD", opening = 1000) => ({ id, name: id, type, currency: cur, opening });
const rep = o =>
  Object.assign(
    {
      id: "r" + Math.random().toString(36).slice(2, 7),
      ts: 1,
      type: "expense",
      account: "b",
      amount: 10,
      cat: "bills",
      name: "",
      note: "",
      every: 1,
      unit: "m",
      first: "2026-06-01",
      skip: [],
      off: false,
      remind: true,
    },
    o
  );
const base = (repeats, extra = {}) =>
  Object.assign(
    {
      v: 9,
      settings: { cur: "USD", lastCheck: "2026-06-17" },
      accounts: [acc("b", "bank"), acc("e", "bank", "EUR"), acc("s", "savings")],
      txns: [],
      loans: [],
      assets: [],
      repeats,
    },
    extra
  );

(async () => {
  const { browser, page, errors, load } = await launch();
  const due = async (st, cur = "USD") => {
    await load(st);
    return page.evaluate(c => {
      const p = planDue(c);
      const k = x => (x.kind === "loan" ? x.l.id : x.r.name);
      return {
        until: p.pay.until,
        end: p.pay.end,
        late: p.pay.late,
        pay: p.pay.r ? p.pay.r.name : "",
        due: p.due.map(x => k(x) + ":" + x.dates.join(",")),
        after: p.after.map(x => k(x) + ":" + x.date),
        undated: p.undated.map(k),
      };
    }, cur);
  };
  const J = JSON.stringify;

  /* no pay: until the month's end */
  let d = await due(base([rep({ name: "Rent", first: "2026-06-25" })]));
  ok(d.until === "2026-07-01" && d.end && !d.pay, "no pay planned: payday is the day after June ends " + J(d));
  ok(J(d.due) === J(["Rent:2026-06-25"]), "a bill before the month's end is due " + J(d.due));

  /* the pay: the largest repeating money in; Due before it, the rest after */
  const pay = rep({ name: "Pay", type: "income", cat: "income", amount: 3250, first: "2026-05-01" });
  const side = rep({ name: "Side", type: "income", cat: "income", amount: 200, first: "2026-06-20" });
  const phone = rep({ name: "Phone", first: "2026-04-10" }); // Apr 10, May 10, Jun 10 open: three missed
  const net = rep({ name: "Net", first: "2026-06-17" });
  const gym = rep({ name: "Gym", unit: "w", first: "2026-06-19" }); // Fri 19, 26, then Jul 3
  const rent = rep({ name: "Rent", first: "2026-07-09" });
  const laptop = rep({ name: "Laptop", first: "", times: 1 });
  const st = base([pay, side, phone, net, gym, rent, laptop]);
  st.txns = [
    {
      id: "t1",
      type: "income",
      account: "b",
      amount: 3250,
      cat: "income",
      date: "2026-05-01",
      ts: 1,
      rep: pay.id,
      due: "2026-05-01",
    },
    {
      id: "t2",
      type: "income",
      account: "b",
      amount: 3250,
      cat: "income",
      date: "2026-06-01",
      ts: 2,
      rep: pay.id,
      due: "2026-06-01",
    },
  ];
  d = await due(st);
  ok(
    d.pay === "Pay" && d.until === "2026-07-01" && !d.end && !d.late,
    "payday: the largest repeating money in, Jul 1 " + J(d)
  );
  ok(
    J(d.due) ===
      J(["Phone:2026-04-10,2026-05-10,2026-06-10", "Net:2026-06-17", "Gym:2026-06-19,2026-06-26", "Side:2026-06-20"]),
    "Due: every open date before payday, the oldest first, one item with all its dates " + J(d.due)
  );
  ok(
    J(d.after) === J(["Rent:2026-07-09"]),
    "after payday: an item once, at its next date (the pay is the payday line) " + J(d.after)
  );
  ok(J(d.undated) === J(["Laptop"]), "no date yet: apart " + J(d.undated));

  /* paid and skipped dates leave Due; a skipped one stays gone */
  const st2 = JSON.parse(J(st));
  st2.repeats[2].skip = ["2026-04-10"];
  st2.txns.push({
    id: "t3",
    type: "expense",
    account: "b",
    amount: 10,
    cat: "bills",
    date: "2026-05-11",
    ts: 3,
    rep: phone.id,
    due: "2026-05-10",
  });
  d = await due(st2);
  ok(d.due[0] === "Phone:2026-06-10", "a paid and a skipped date are out of Due " + d.due[0]);

  /* the person's own pick; and the end of the month */
  st2.settings.payday = { USD: side.id };
  d = await due(st2);
  ok(d.pay === "Side" && d.until === "2026-06-20", "the pay they chose: payday Jun 20 " + J(d));
  ok(
    d.due.includes("Gym:2026-06-19") && !d.after.some(x => x.startsWith("Gym")),
    "Gym: only its 19th is before that payday, and an item in Due isn't listed again after it " + J(d)
  );
  st2.settings.payday = { USD: "end" };
  d = await due(st2);
  ok(d.end && d.until === "2026-07-01" && !d.pay, "chose the end of the month " + J(d));

  /* a pay not ticked off: overdue, and payday runs to its date after */
  const st3 = base([rep({ name: "Pay", type: "income", cat: "income", amount: 3250, first: "2026-05-15" })]);
  st3.txns = [
    {
      id: "t1",
      type: "income",
      account: "b",
      amount: 3250,
      cat: "income",
      date: "2026-05-15",
      ts: 1,
      rep: st3.repeats[0].id,
      due: "2026-05-15",
    },
  ];
  d = await due(st3);
  ok(
    d.late === "2026-06-15" && d.until === "2026-07-15" && J(d.due) === J(["Pay:2026-06-15"]),
    "Jun 15's pay not ticked off: overdue, payday Jul 15 " + J(d)
  );

  /* paused, ended, counted out, started later, other currency */
  const st4 = base([
    rep({ name: "Paused", off: true, first: "2026-06-20" }),
    rep({ name: "Done", first: "2026-03-01", times: 2, skip: ["2026-03-01", "2026-04-01"] }),
    rep({ name: "Later", first: "2026-01-20", from: "2026-06-18" }),
    rep({ name: "Euro", account: "e", first: "2026-06-22" }),
  ]);
  d = await due(st4);
  ok(
    J(d.due) === J(["Later:2026-06-20"]),
    "paused and ended items aren't due; a repeat counts from its start; euros aren't dollars " + J(d.due)
  );
  d = await due(st4, "EUR");
  ok(J(d.due) === J(["Euro:2026-06-22"]) && d.until === "2026-07-01", "the euro list, with its own payday " + J(d));

  /* loans with a due date */
  const st5 = base([]);
  st5.loans = [
    { id: "L1", kind: "borrow", person: "Maya", account: "b", date: "2026-05-01", note: "", status: "open" },
    { id: "L2", kind: "lend", person: "Sam", account: "b", date: "2026-05-01", note: "", status: "open" },
  ];
  const draw = (id, loan, dir, amount, due) => ({
    id,
    ts: 9,
    date: "2026-05-01",
    type: "loan",
    dir,
    loan,
    amount,
    account: "b",
    principal: true,
    due,
  });
  st5.txns = [draw("d1", "L1", "in", 150, "2026-06-30"), draw("d2", "L2", "out", 50, "2026-07-20")];
  d = await due(st5);
  ok(
    d.due.includes("L1:2026-06-30") && d.after.includes("L2:2026-07-20"),
    "loans: due before payday in Due, later after it " + J(d)
  );

  /* the list: Due's groups with their totals, the payday line, a month after it, No date yet, the repeats line */
  const view = async st => {
    await load(st);
    return page.evaluate(() => {
      V.screen = "plan";
      render();
      const q = s => [...document.querySelectorAll("#app " + s)];
      return {
        heads: q("[role=heading]").map(h => h.getAttribute("aria-label") || h.textContent),
        secs: q(".sec").map(h => h.textContent),
        sum: (document.querySelector("#app .plsum") || {}).textContent || "",
        say: (document.querySelector("#app .plsum") || { getAttribute: () => "" }).getAttribute("aria-label"),
      };
    });
  };
  let v = await view(st);
  ok(
    J(v.heads) ===
      J([
        "Overdue, $30.00 to pay",
        "Today, $10.00 to pay",
        "This week, $200.00 coming in, $20.00 to pay",
        "Payday · Wed, Jul 1",
        "July, $10.00 to pay",
        "No date yet",
      ]),
    "groups, payday line, months, no date yet, each heading said with its totals " + J(v.heads)
  );
  ok(
    v.sum.includes("6 repeats") && v.sum.replace(/\u2060/g, "").includes("+$3,450.00−$73.33"),
    "the repeats line: how many, money in and out a month (a weekly one × 52 / 12) " + v.sum
  );
  ok(v.say === "6 repeats, $3,450.00 coming in a month, $73.33 going out a month", "and said in words: " + v.say);
  v = await view(
    base([rep({ name: "Rent", first: "2026-06-25" }), rep({ name: "Euro", account: "e", first: "2026-06-22" })])
  );
  ok(J(v.secs) === J(["USD", "EUR"]), "two currencies: each its own part, the main one first " + J(v.secs));
  ok(v.heads.filter(h => h === "End of June").length === 2, "no pay planned: the line reads End of June " + J(v.heads));
  await page.evaluate(() => {
    closeSheet();
    planReps();
  });
  const reps = await page.$$eval("#sheet [data-act=rep-edit]", l => l.length);
  ok(reps === 2, "the repeats line opens the list of repeats " + reps);

  /* the choice, as saved: kept when it names a pay or the month's end, else dropped */
  const st6 = base([pay]);
  st6.settings.payday = { USD: pay.id, EUR: "end", GBP: "gone", x: "end" };
  await load(st6);
  let kept = await page.evaluate(() => JSON.stringify(S.settings.payday));
  ok(kept === J({ USD: pay.id, EUR: "end" }), "a saved payday choice is cleaned on load " + kept);
  st6.settings.payday = ["end"];
  await load(st6);
  kept = await page.evaluate(() => "payday" in S.settings);
  ok(!kept, "a payday choice that isn't a list of currencies is dropped");

  ok(!errors.length, "no page errors " + errors.join(" | "));
  await browser.close();
  process.exit(failures() ? 1 : 0);
})();
