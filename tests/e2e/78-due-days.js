// What the shell gets to remind of every amount due (DueDays.java): each due day with its amount, what is left, and how
// to write a sum the way the page does, in every currency Tally offers. The Java tests compare
// with figures.tsv in app/src/test/resources; FIGURES_UPDATE=<file> writes it anew.
const fs = require("fs"),
  path = require("path");
const { chromium, appUrl, launchOptions } = require("./harness");
const FILE = path.join(__dirname, "../../app/src/test/resources/figures.tsv");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const J = x => JSON.stringify(x);
/* DueDays.figure(), as the shell writes a sum */
const figure = (n, f) => {
  const [w, c] = (Math.round(n * 10 ** f.dp + 1e-7) / 10 ** f.dp).toFixed(f.dp).split("."),
    zero = f.zero.codePointAt(0),
    dig = s => [...s].map(d => String.fromCodePoint(zero + +d)).join("");
  let out = "";
  for (let i = 0; i < w.length; i++) {
    const left = w.length - i;
    if (f.grp && w.length >= f.g1 + f.min && i && left >= f.g1 && (left - f.g1) % f.g2 === 0) out += f.grp;
    out += dig(w[i]);
  }
  return f.pre + out + (c ? f.dec + dig(c) : "") + f.suf;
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
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);

  // ---- the days
  const r = await page.evaluate(() => {
    const ago = n => addDays(today(), -n),
      d = blank(),
      out = {};
    const draw = (id, n, amount, due, o) => ({
      id,
      ts: n,
      date: ago(30),
      type: "loan",
      amount,
      account: "c",
      loan: "l",
      dir: "out",
      principal: true,
      note: "",
      ...(due ? { due } : {}),
      ...o,
    });
    S = migrate({
      ...d,
      settings: { ...d.settings, cur: "USD", lastCheck: today(), backupAsk: today() },
      accounts: [{ id: "c", name: "Cash", type: "cash", currency: "USD", opening: 900 }],
      loans: [{ id: "l", kind: "lend", person: "Maya", account: "c", date: ago(30), note: "", status: "open" }],
      txns: [
        draw("a", 1, 50, ago(14)),
        draw("b", 2, 25, ago(7)),
        draw("b2", 3, 15, ago(7)),
        draw("e", 4, 30, today()),
        draw("f", 5, 80, addDays(today(), 3)),
        draw("g", 6, 20, ""),
      ],
    });
    commit();
    const send = () => {
      syncReminders();
      return window.REM.dues[0];
    };
    out.all = send();
    out.want = [ago(14), ago(7), today(), addDays(today(), 3)];
    /* +1 day: the page moves every draw that has come, and nothing else */
    extendLoan(loan("l"), 1);
    out.day = send();
    out.wantDay = [addDays(today(), 1), addDays(today(), 3)];
    extendLoan(loan("l"), 7, addDays(today(), 1));
    out.week = send();
    out.wantWeek = [addDays(today(), 3), addDays(today(), 8)];
    S.txns.push({ ...draw("p", 9, 90, ""), dir: "in", principal: false, date: today() });
    commit();
    out.paid = send();
    S.settings.hide = true;
    out.hid = send();
    S.settings.hide = false;
    return out;
  });
  const has = (x, dates, amounts) => J(x.days) === J(dates.map((date, i) => ({ date, amount: amounts[i] })));
  ok(
    has(r.all, r.want, [50, 40, 30, 80]) && r.all.left === 220 && r.all.date === r.want[0],
    "each due day once, with all due on it: " + J(r.all)
  );
  ok(has(r.day, r.wantDay, [120, 80]), "+1 day: those that came, together, tomorrow: " + J(r.day.days));
  ok(has(r.week, r.wantWeek, [80, 120]), "then +1 week from that day: past the other one: " + J(r.week.days));
  ok(has(r.paid, [r.wantWeek[1]], [110]) && r.paid.left === 130, "a payment takes the first: " + J(r.paid));
  ok(
    J(Object.keys(r.hid).sort()) === J(["date", "days", "id", "kind", "who"]) &&
      J(r.hid.days) === J([{ date: r.wantWeek[1] }]),
    "balances hidden: no figure leaves the page: " + J(r.hid)
  );

  // ---- a figure as the page writes it, everywhere
  const LOCALES =
    "en-US en-IN en-GB de de-CH de-AT el es es-MX fr id pt-BR pt-PT ru tr zh-Hans pl nl sv hi bn ar-EG fa".split(" ");
  const NUMS = [0.4, 5, 999.995, 1234, 12345.678, 100000, 9876543.21];
  const got = await page.evaluate(
    ({ LOCALES, NUMS }) => {
      const was = LOC.fmt,
        out = [];
      for (const l of LOCALES) {
        LOC.fmt = l;
        NF.clear();
        for (const c of allCurs()) out.push([l, c, moneyFmt(c), NUMS.map(n => money(n, c))]);
      }
      LOC.fmt = was;
      NF.clear();
      return out;
    },
    { LOCALES, NUMS }
  );
  const bad = [];
  got.forEach(([l, c, f, says]) =>
    NUMS.forEach((n, i) => figure(n, f) !== says[i] && bad.push([l, c, n, says[i], figure(n, f), f]))
  );
  ok(
    got.length > 1000 && !bad.length,
    got.length * NUMS.length + " figures the same, wrong: " + bad.length + " " + J(bad.slice(0, 3))
  );

  // ---- the ones the Java tests read
  const pick = ["USD", "EUR", "JPY", "INR", "KWD", "BDT"];
  const text = got
    .filter(x => pick.includes(x[1]))
    .flatMap(([l, c, f, says]) =>
      NUMS.map((n, i) =>
        [l + " " + c, f.pre, f.suf, f.dec, f.grp, f.g1, f.g2, f.min, f.dp, f.zero, n, says[i]].join("\t")
      )
    )
    .join("\n");
  if (process.env.FIGURES_UPDATE) fs.writeFileSync(process.env.FIGURES_UPDATE, text + "\n");
  /* another version of the web view may write a currency another way: the file only has to be what figure() gives */
  const kept = fs.existsSync(FILE) ? fs.readFileSync(FILE, "utf8").trimEnd().split("\n") : [],
    off = kept.filter(line => {
      const [, pre, suf, dec, grp, g1, g2, min, dp, zero, n, says] = line.split("\t");
      return figure(+n, { pre, suf, dec, grp, g1: +g1, g2: +g2, min: +min, dp: +dp, zero }) !== says;
    });
  ok(
    kept.length > 100 && !off.length,
    kept.length + " kept for the Java tests; not so any more: " + J(off.slice(0, 2))
  );

  ok(!errors.length, "no page errors " + J(errors));
  await browser.close();
  process.exitCode = fails ? 1 : process.exitCode;
})();
