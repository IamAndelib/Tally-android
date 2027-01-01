// Changes to what is already written, on many made-up notebooks: another kind, another category or account for several,
// two names joined, an account's currency put right. After each: every balance is what the rule says, loading the
// notebook again repairs nothing, and Undo gives back exactly what was there. (The same notebooks every run: SEED.)
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const RUNS = +process.env.RUNS || 900,
  SEED = +process.env.SEED || 1511;

(async () => {
  const browser = await chromium.launch(launchOptions),
    errors = [];
  const page = await (await browser.newContext({ locale: "en-US" })).newPage();
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  const out = await page.evaluate(
    ({ RUNS, SEED }) => {
      let seed = SEED;
      const rnd01 = () => {
        seed = (seed * 48271) % 2147483647;
        return seed / 2147483647;
      };
      const int = n => Math.floor(rnd01() * n),
        one = l => l[int(l.length)],
        maybe = p => rnd01() < p,
        sort = v =>
          Array.isArray(v)
            ? v.map(sort)
            : v && typeof v === "object"
              ? Object.fromEntries(
                  Object.keys(v)
                    .sort()
                    .map(k => [k, sort(v[k])])
                )
              : v,
        data = (s = S) => JSON.stringify(sort({ t: s.txns, l: s.loans, a: s.accounts, x: s.assets })),
        sum = o => JSON.stringify(sort(o)),
        amt = () => rnd(1 + int(20000) / 100),
        done = {},
        bad = [];
      const SIGN = { out: -1, in: 1, lent: -1, borrowed: 1, paid: -1, got: 1 };
      const book = () => {
        const accounts = [
            { id: "a", name: "Bank", type: "bank", currency: "USD", opening: 9000 },
            { id: "b", name: "Cash", type: "cash", currency: "USD", opening: 9000 },
            { id: "c", name: "Euro", type: "bank", currency: "EUR", opening: 9000 },
          ],
          txns = [],
          loans = [];
        let n = 0;
        const day = i => "2026-0" + (3 + Math.floor(i / 28)) + "-" + String(1 + (i % 28)).padStart(2, "0"),
          add = (d, type, amount, account, o) => {
            const t = {
              id: "t" + ++n,
              ts: n * 10,
              date: day(d),
              type,
              amount,
              account,
              note: maybe(0.3) ? "n" + n : "",
              ...o,
            };
            txns.push(t);
            return t;
          },
          charge = (t, o) => {
            const f = add(0, "expense", rnd(int(300) / 100 + 0.01), t.account, {
              cat: "fees",
              date: t.date,
              feeOf: t.id,
              ...o,
            });
            t.feeId = f.id;
          };
        for (let i = 0; i < 4; i++) {
          const kind = one(["lend", "borrow"]),
            account = one(["a", "b", "c"]),
            l = {
              id: "l" + i,
              ts: i,
              kind,
              person: one(["Ann", "Bob", "Cy"]),
              account,
              date: day(i),
              note: "",
              status: "open",
            };
          loans.push(l);
          let owed = 0;
          for (let k = 0; k < (maybe(0.6) ? 1 : 2); k++) {
            const t = add(i + k, "loan", amt(), account, {
              loan: l.id,
              dir: kind === "lend" ? "out" : "in",
              principal: true,
            });
            owed += t.amount;
            if (maybe(0.2)) owed += t.onTop = amt();
            if (maybe(0.3)) t.due = day(40 + int(20));
            if (kind === "lend" && maybe(0.3)) {
              charge(t, { type: "loan", loan: l.id, dir: "out", principal: true });
              delete txns[txns.length - 1].cat;
              owed += txns[txns.length - 1].amount;
            }
          }
          for (let k = 0, m = maybe(0.6) ? 0 : 1 + int(2); k < m; k++) {
            const t = add(8 + k, "loan", rnd(owed * (0.1 + rnd01() * 0.4)), account, {
              loan: l.id,
              dir: kind === "lend" ? "in" : "out",
            });
            if (maybe(0.4)) charge(t, kind === "lend" ? { type: "income", cat: "otherin" } : {});
          }
        }
        for (let i = 0; i < 10; i++) {
          const account = one(["a", "b", "c"]),
            d = 12 + int(50);
          if (maybe(0.4)) {
            const t = add(d, "expense", amt(), account, { cat: one(["food", "transport"]) });
            if (maybe(0.4)) t.payee = "Shop";
            if (maybe(0.4)) charge(t, { cat: t.cat });
          } else if (maybe(0.5)) add(d, "income", amt(), account, { cat: "income" });
          else {
            const to = one(["a", "b", "c"].filter(x => x !== account)),
              t = add(d, "transfer", amt(), account, { to });
            if (account === "c" || to === "c") t.toAmount = amt();
            if (maybe(0.3)) charge(t);
          }
        }
        /* a balance fix some entry was taken out of */
        const e = txns.find(t => t.type === "expense" && !t.feeOf && !t.feeId);
        if (e) {
          add(80, "adjust", -20, e.account, { was: rnd(-20 - e.amount), note: "" });
          Object.assign(e, { fromFix: txns[txns.length - 1].id, fixAmt: e.amount });
        }
        if (maybe(0.3))
          txns
            .filter(t => !t.feeOf && maybe(0.2))
            .forEach(t => {
              t.archived = true;
              const f = txns.find(x => x.id === t.feeId);
              if (f) f.archived = true;
            });
        return migrate({ v: 8, settings: { cur: "USD", lastCheck: "2026-06-17" }, accounts, loans, txns, assets: [] });
      };
      const owedAll = () => {
        const o = {};
        S.loans.forEach(l => {
          const i = loanInfo(l),
            k = l.kind + i.cur;
          if (i.open) o[k] = rnd((o[k] || 0) + i.left);
        });
        return o;
      };
      /* each gives {name, change, want: every balance after, same: what else must stay} or null when there is none */
      const OPS = [
        () => {
          const from = one(Object.keys(KINDS)),
            t = one(S.txns.filter(t => kindOf(t) === from && kindsFor(t.id, t.account).length > 1 && !t.onTop));
          if (!t) return null;
          const was = kindOf(t),
            to = one(kindsFor(t.id, t.account).slice(1)),
            a = addOnOf(t),
            want = balances(),
            move = (id, n) => (want[id] = rnd(want[id] + n)),
            v = {
              amount: t.amount,
              account: t.account,
              date: "2026-06-01",
              note: t.note,
              person: "Dee",
              cat: "food",
              charge: 0,
            };
          if (was === "tr" && to === "in")
            Object.assign(v, { account: t.to, amount: t.toAmount != null ? t.toAmount : t.amount });
          if (to === "in") v.cat = "income";
          if (a && a.type !== "income") v.charge = a.amount; // the form holds it; where it can't, the charge stays on its own
          if (KINDS[to].loan && !KINDS[to].draw) {
            const l = payLoans(KINDS[to].loan, acc(t.account).currency)[0];
            v.loan = l.id;
            v.amount = Math.min(v.amount, loanInfo(l).left);
          }
          if (was === "tr") {
            move(t.account, t.amount);
            move(t.to, -(t.toAmount != null ? t.toAmount : t.amount));
          } else move(t.account, -SIGN[was] * t.amount);
          if (t.fromFix) move(t.account, -t.fixAmt); // the fix takes back what the entry explained
          if (to === "tr") {
            v.to = one(["a", "b", "c"].filter(x => x !== v.account));
            if (acc(v.to).currency !== acc(v.account).currency) v.toAmount = 7;
            move(v.account, -v.amount);
            move(v.to, v.toAmount != null ? v.toAmount : v.amount);
          } else move(v.account, SIGN[to] * v.amount);
          return { name: was + ">" + to, change: () => toKind(t.id, to, { ...v, lid: "new" }), want };
        },
        () => {
          const ids = S.txns.filter(t => !t.feeOf && maybe(0.5)).map(t => t.id);
          return {
            name: "category",
            change: () => changeMany(ids, { cat: one(["food", "bills", "income"]) }),
            want: balances(),
          };
        },
        () => {
          const ids = S.txns.filter(t => !t.feeOf && t.account !== "c" && maybe(0.5)).map(t => t.id),
            want = balances(),
            move = (id, n) => (want[id] = rnd(want[id] + n));
          selCan(ids).list.forEach(t => {
            if (t.account === "b") return;
            const f = addOnOf(t),
              n = (t.type === "income" ? t.amount : -t.amount) - (f ? f.amount : 0);
            move("a", -n - (t.fixAmt || 0));
            move("b", n);
          });
          return { name: "account", change: () => changeMany(ids, { account: "b" }), want };
        },
        () => {
          const l = one(S.loans),
            name = one(["Ann", "Bob", "Cy"].filter(x => x !== l.person));
          return { name: "join", change: () => joinPeople(l.id, name), want: balances(), same: owedAll };
        },
        () => {
          const id = one(["a", "b", "c"]);
          if (relabelStop(id)) return null;
          return { name: "currency", change: () => relabel(id, one(["JPY", "KWD", "EUR", "USD"])), want: balances() };
        },
      ];
      for (let r = 0; r < RUNS; r++) {
        const at = seed;
        S = book();
        commit();
        const op = one([OPS[0], OPS[0], ...OPS])();
        if (!op) continue;
        const was = data(),
          keep = op.same && sum(op.same());
        let res;
        withUndo("x", () => (res = op.change()));
        const wrong = [];
        if (res === false) wrong.push("refused");
        if (sum(balances()) !== sum(op.want)) wrong.push("balances " + sum(balances()) + " not " + sum(op.want));
        if (op.same && sum(op.same()) !== keep) wrong.push("owed " + keep + " → " + sum(op.same()));
        const now = data();
        if (data(migrate(JSON.parse(JSON.stringify(S)))) !== now) wrong.push("loading changes it");
        if (S.loans.some(l => !loanEntries(l.id).length)) wrong.push("a loan without entries");
        $("#snack button").click();
        if (data() !== was) wrong.push("Undo");
        done[op.name] = (done[op.name] || 0) + 1;
        if (wrong.length) bad.push(op.name + " (seed " + at + "): " + wrong.join(", "));
      }
      return { done, bad };
    },
    { RUNS, SEED }
  );
  const kinds = Object.keys(out.done).filter(k => k.includes(">"));
  ok(
    kinds.length === 20 && Object.keys(out.done).length === kinds.length + 4,
    "each change came up: " + JSON.stringify(out.done)
  );
  ok(!out.bad.length, "balances, loading and Undo right after each " + JSON.stringify(out.bad.slice(0, 5)));
  ok(!errors.length, "no page errors " + JSON.stringify(errors.slice(0, 3)));
  await browser.close();
  process.exitCode = fails ? 1 : process.exitCode;
})();
