// What the home-screen widgets are sent (js/widgets.js): the accounts in Home's order with their balance and what was
// spent from each today, the first categories on Home, this month's two rings, and a small picture for each circle.
// And what a tap on a widget opens (openFromNative).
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
    const { shell = "full", ...more } = o;
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "en-US", ...more });
    await ctx.addInitScript(shell => {
      window.__w = [];
      window.__i = [];
      window.__have = [];
      window.__kept = [];
      window.Android = {
        setWidget(j) {
          window.__w.push(j);
          /* the shell drops the pictures the data no longer names */
          const d = JSON.parse(j),
            named = new Set(
              [...(d.accs || []), ...(d.cats || []), ...(d.last || []), ...(d.accs || []).flatMap(a => a.last)].map(
                x => x.icon
              )
            );
          window.__kept = window.__kept.filter(k => named.has(k));
        },
        setReminders() {},
        takeActions() {
          return "[]";
        },
        getColors() {
          return null;
        },
        setBars() {},
        requestNotifications() {},
      };
      if (shell === "full")
        Object.assign(window.Android, {
          widgetIcons() {
            return JSON.stringify(window.__have);
          },
          setWidgetIcon(key, png) {
            /* sent before the data that names it */
            window.__i.push({ key, png, before: window.__w.length });
            window.__kept.push(key);
          },
        });
      if (shell === "locked")
        Object.assign(window.Android, {
          lockState() {
            return '{"on":true,"after":0,"can":true}';
          },
        });
    }, shell);
    const page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(appUrl);
    await page.evaluate(() => {
      /* a notebook of its own: two accounts in dollars, one in euros, nothing under More */
      window.seed = (o = {}) => {
        BACKTO = null;
        closeSheet();
        closePop();
        hideSnack();
        const d = blank();
        S = migrate({
          ...d,
          settings: { ...d.settings, cur: "USD", lastCheck: today(), backupAsk: today(), ...o.settings },
          accounts: o.accounts || [
            { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 5000 },
            { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 200 },
            { id: "e", name: "Euros", type: "savings", currency: "EUR", opening: 900 },
          ],
          cats: o.cats || d.cats.filter(c => c.home !== false),
          loans: o.loans || [],
          txns: (o.txns || []).map((t, i) => ({
            id: "t" + i,
            ts: i + 1,
            date: today(),
            type: "expense",
            account: "b",
            cat: "food",
            note: "",
            ...t,
          })),
        });
        commit();
      };
      window.w = () => JSON.parse(window.__w[window.__w.length - 1]);
    });
    return { ctx, page };
  };

  // ---- 1. the accounts
  {
    const { ctx, page } = await open();
    const sent = f => page.evaluate(f);
    let r = await sent(() => {
      seed({
        txns: [
          { amount: 12.5 },
          { amount: 3, account: "c" },
          { amount: 7, account: "e" },
          { amount: 99, date: addDays(today(), -1) },
        ],
      });
      return w();
    });
    ok(
      r.v === 2 && r.balance === "$5,085.50" && r.spent === "$15.50" && r.zero === "$0.00" && !("said" in r),
      "the old keys stay as they were, next to v: 2: " + J([r.v, r.balance, r.spent, r.zero])
    );
    ok(
      J((r.accs || []).map(a => [a.id, a.name, a.bal, a.spent, a.zero])) ===
        J([
          ["b", "Bank", "$4,888.50", "$12.50", "$0.00"],
          ["c", "Cash", "$197.00", "$3.00", "$0.00"],
          ["e", "Euros", "€893.00", "€7.00", "€0.00"],
        ]),
      "each account: its balance and what was spent from it today, in its own currency " + J(r.accs)
    );
    ok(
      (r.accs || []).every(a => a.icon && /^#[0-9a-f]{6}$/.test(a.c) && !("said" in a)),
      "with its picture and colour"
    );
    r = await sent(() => {
      S.settings.chipOrder = ["e", "c", "b"];
      commit();
      return w().accs.map(a => a.id);
    });
    ok(J(r) === J(["e", "c", "b"]), "in Home's order, dragged there: " + J(r));
    r = await sent(() => {
      const out = {};
      acc("c").name = "Wallet";
      acc("c").c = "#0a91b8";
      commit();
      out.renamed = w().accs.find(a => a.id === "c");
      acc("c").archived = true;
      commit();
      out.archived = w().accs.map(a => a.id);
      delete acc("c").archived;
      commit();
      out.back = w().accs.map(a => a.id);
      return out;
    });
    ok(r.renamed.name === "Wallet" && r.renamed.c === "#0a91b8", "renamed, in a new colour: at once");
    ok(J(r.archived) === J(["e", "b"]) && J(r.back) === J(["e", "c", "b"]), "archived: gone; unarchived: back");
    /* what was spent from an account is counted by the one rule: a charge, a loan's part */
    r = await sent(() => {
      seed({
        loans: [
          { id: "l", ts: 1, kind: "borrow", person: "Sam", account: "c", date: today(), note: "", status: "open" },
        ],
        txns: [
          { id: "tr", type: "transfer", amount: 100, account: "b", to: "c", cat: undefined, feeId: "fe" },
          { id: "fe", amount: 2, account: "b", cat: "fees", feeOf: "tr" },
          { id: "dr", type: "loan", amount: 50, account: "c", loan: "l", dir: "in", principal: true, onTop: 5 },
          { id: "pa", type: "loan", amount: 55, account: "c", loan: "l", dir: "out" },
        ],
      });
      return { a: w().accs, day: spentOn(today(), "USD"), all: w().spent };
    });
    ok(
      r.a[0].spent === "$2.00" && r.a[1].spent === "$5.00" && r.day === 7 && r.all === "$7.00",
      "a transfer's charge and a loan's charges paid back count from the account they left: " +
        J([r.a[0].spent, r.a[1].spent, r.all])
    );
    await ctx.close();
  }

  // ---- 2. hidden or locked: no balance leaves the page
  for (const shell of ["hide", "locked"]) {
    const { ctx, page } = await open({ shell });
    const r = await page.evaluate(shell => {
      seed({ settings: { hide: shell === "hide" }, txns: [{ amount: 12.5 }] });
      return { o: w(), raw: window.__w[window.__w.length - 1] };
    }, shell);
    ok(
      r.o.accs.length === 3 && r.o.accs.every(a => a.bal === "••••" && a.said === "balance hidden" && a.name),
      shell + ": every account's balance is dots, with words for a screen reader " + J(r.o.accs[0])
    );
    ok(!/4,987\.50|5,187\.50|200\.00|900\.00/.test(r.raw), shell + ": no balance anywhere in what is sent");
    ok(r.o.accs[0].spent === "$12.50" && r.o.out.sum === "$12.50", shell + ": what was spent and the ring stay");
    await ctx.close();
  }

  // ---- 3. the categories
  {
    const { ctx, page } = await open();
    let r = await page.evaluate(() => {
      seed();
      const out = { first: w().cats, home: homeCats("out").map(c => c.id) };
      const ids = () => w().cats.map(c => c.id);
      const [a, b, c, d] = out.home;
      cat(a).name = "Snacks";
      commit();
      out.renamed = w().cats[0].name;
      cat(b).hidden = true;
      commit();
      out.hidden = ids();
      cat(c).home = false;
      commit();
      out.more = ids();
      delete cat(b).hidden;
      commit();
      out.back = ids();
      S.cats = S.cats.filter(x => x.id !== d);
      commit();
      out.gone = ids();
      out.abcd = [a, b, c, d];
      return out;
    });
    const [a, b, c, d] = r.abcd;
    ok(
      J(r.first.map(x => x.id)) === J(r.home.slice(0, 12)) && r.first.every(x => x.name && x.icon && x.c),
      "the first twelve spending categories on Home, in its order"
    );
    ok(r.renamed === "Snacks", "a renamed one: its new name");
    ok(r.hidden[0] === a && r.hidden[1] === c && !r.hidden.includes(b), "archived: gone, the next one moves up");
    ok(r.more[1] === d && !r.more.includes(c), "moved to More: gone from the widget");
    ok(r.back[1] === b, "unarchived: back in its place");
    ok(!r.gone.includes(d), "deleted: gone");
    await ctx.close();
  }

  // ---- 4. the month's rings
  {
    const { ctx, page } = await open();
    let r = await page.evaluate(() => {
      const m = today().slice(0, 7);
      seed({
        loans: [{ id: "l", ts: 1, kind: "lend", person: "Sam", account: "b", date: today(), note: "", status: "open" }],
        txns: [
          { amount: 700, cat: "bills", date: m + "-01" },
          { amount: 200.4, cat: "food" },
          { amount: 60, cat: "fun" },
          { amount: 30, cat: "health" },
          { amount: 5, cat: "food", account: "e" },
          { amount: 1000, cat: "food", date: addDays(m + "-01", -1) },
          { id: "tr", type: "transfer", amount: 100, account: "b", to: "c", cat: undefined, feeId: "fe" },
          { id: "fe", amount: 9.6, account: "b", cat: "fees", feeOf: "tr" },
          { type: "income", amount: 2500, cat: "income" },
          { id: "dr", type: "loan", amount: 50, account: "b", loan: "l", dir: "out", principal: true, onTop: 10 },
          { id: "pa", type: "loan", amount: 60, account: "b", loan: "l", dir: "in" },
        ],
      });
      cat("fun").home = false;
      cat("health").home = false;
      commit();
      V.period = "month";
      V.anchor = today();
      const o = w();
      return { o, home: periodSums("out", "USD"), homeIn: periodSums("in", "USD"), month: m };
    });
    const { out, in: inn } = r.o;
    ok(out.m === r.month && inn.m === r.month, "each says which month it is of: " + out.m);
    ok(
      out.sum === "$1,000" && r.home.sum === 1000 && out.zero === "$0.00",
      "Spent: the month's sum, as Home's ring " + J(out.sum)
    );
    ok(
      J(out.parts.map(p => [p.name, p.fig, p.share])) ===
        J([
          ["Bills", "$700.00", 0.7],
          ["Eating out", "$200.40", 0.2004],
          ["More", "$90.00", 0.09],
          ["Charges", "$9.60", 0.0096],
        ]),
      "the biggest first, the ones under More together, the charges on their own: " + J(out.parts)
    );
    ok(
      out.parts.every(p => /^#[0-9a-f]{6}$/.test(p.c)) && out.parts[2].c === "#706050" && out.parts[3].c === "#7a8190",
      "each in its colour"
    );
    ok(
      inn.sum.replace(/\u2060/g, "") === "+$2,510" && J(inn.parts.map(p => p.name)) === J(["Income", "Extras"]),
      "Received: with an extra paid back on top " + J([inn.sum, inn.parts])
    );
    r = await page.evaluate(() => {
      const d = blank().cats.find(c => c.id === "food"),
        cats = Array.from({ length: 40 }, (_, i) => ({
          ...d,
          id: "k" + i,
          name: "K" + i,
          ...(i < 30 ? { hidden: true } : {}),
        }));
      seed({ cats, txns: cats.map((c, i) => ({ cat: c.id, amount: 100 - i })) });
      const p = w().out.parts;
      return { n: p.length, sum: p.reduce((q, x) => q + x.share, 0), last: p[p.length - 1].name };
    });
    ok(
      r.n === 25 && Math.abs(r.sum - 1) < 0.01 && r.last === "More",
      "never more than 25 parts, the smallest together: " + J(r)
    );
    r = await page.evaluate(() => {
      seed({
        accounts: [{ id: "e", name: "Euros", type: "bank", currency: "EUR", opening: 9 }],
        txns: [{ account: "e", amount: 4 }],
      });
      return [w().out.sum, w().balance];
    });
    ok(J(r) === J(["€4.00", "€5.00"]), "no account in the main currency: the ring follows the total's " + J(r));
    r = await page.evaluate(() => {
      seed({ accounts: [], settings: { cur: "" } });
      return w();
    });
    ok(
      r.v === 2 &&
        !r.accs.length &&
        r.cats.length > 4 &&
        !r.out.parts.length &&
        /0/.test(r.out.sum) &&
        !("balance" in r),
      "a new notebook: categories to add with, an empty ring, no balance " + J([r.out, r.balance])
    );
    await ctx.close();
  }

  // ---- 5. the pictures
  {
    const { ctx, page } = await open();
    let r = await page.evaluate(async () => {
      seed();
      const o = {},
        o1 = w(),
        keys = [...new Set([...o1.accs, ...o1.cats].map(x => x.icon))];
      o.all = keys.every(k => window.__i.some(i => i.key === k));
      o.safe = keys.every(k => /^[a-z0-9_-]{1,80}$/.test(k));
      o.before = window.__i.every(i => i.before < window.__w.length);
      o.twice = new Set(window.__i.map(i => i.key)).size === window.__i.length;
      const n = window.__i.length;
      S.accounts[0].name = "Bank 2";
      commit();
      o.again = window.__i.length - n;
      S.accounts[0].c = "#e0504f";
      commit();
      o.colour = window.__i.length - n;
      S.accounts[1].i = "";
      S.accounts[1].e = "🐷";
      commit();
      o.emoji = window.__i.length - n;
      o.emojiKey = w().accs[1].icon;
      const bitmap = png => createImageBitmap(new Blob([Uint8Array.from(atob(png), x => x.charCodeAt(0))]));
      const img = await bitmap(window.__i[0].png);
      o.size = [img.width, img.height];
      const g = document.createElement("canvas").getContext("2d");
      g.canvas.width = g.canvas.height = 144;
      const at = async (png, x, y) => {
        const m = await bitmap(png);
        g.clearRect(0, 0, 144, 144);
        g.drawImage(m, 0, 0);
        return [...g.getImageData(x, y, 1, 1).data];
      };
      const red = window.__i.find(i => /e0504f/.test(i.key)).png;
      o.corner = await at(red, 1, 1);
      o.edge = await at(red, 72, 5);
      const ink = async png => {
        await at(png, 0, 0);
        const d = g.getImageData(36, 36, 72, 72).data;
        const s = new Set();
        for (let i = 0; i < d.length; i += 4) s.add(d[i] + "," + d[i + 1] + "," + d[i + 2]);
        return s.size;
      };
      o.glyph = await ink(red);
      o.pig = await ink(window.__i[window.__i.length - 1].png);
      return o;
    });
    ok(r.all && r.safe && r.before, "a picture for every circle, sent before the data that names it");
    ok(r.twice && r.again === 0, "each sent once, not again when a name changes");
    ok(
      r.colour === 1 && r.emoji === 2,
      "a new colour or an emoji is a new picture " + J([r.colour, r.emoji, r.emojiKey])
    );
    ok(J(r.size) === J([144, 144]) && r.corner[3] === 0, "144 px, clear round the circle " + J([r.size, r.corner]));
    ok(
      J(r.edge.slice(0, 3)) === J([224, 80, 79]) && r.glyph > 1 && r.pig > 2,
      "the colour, and the symbol or emoji on it " + J([r.edge, r.glyph, r.pig])
    );
    r = await page.evaluate(() => {
      seed();
      const lack = () => w().accs.filter(a => !window.__kept.includes(a.icon)).length,
        at = [lack()];
      acc("c").archived = true;
      commit();
      at.push(lack());
      delete acc("c").archived;
      commit();
      at.push(lack());
      return at;
    });
    ok(J(r) === "[0,0,0]", "archived and back: its picture is sent again " + J(r));
    await ctx.close();
    /* the shell already has some: only the others are sent */
    const two = await open();
    const s = await two.page.evaluate(() => {
      seed();
      const all = [...new Set([...w().accs, ...w().cats].map(x => x.icon))];
      window.__have = all.slice(1);
      window.__i = [];
      WIDGET_ICONS = null; // as on the next start
      lastWidget = "";
      syncWidget();
      return { sent: window.__i.map(i => i.key), first: all[0] };
    });
    ok(J(s.sent) === J([s.first]), "after a restart only what the shell lacks: " + J(s));
    await two.ctx.close();
  }

  // ---- 6. the latest entries, for a taller balance widget
  {
    const { ctx, page } = await open();
    let r = await page.evaluate(() => {
      const y = addDays(today(), -1),
        old = addDays(today(), -9);
      seed({
        txns: [
          { amount: 7, account: "e", cat: "bills", date: old },
          { amount: 12.5, payee: "Corner shop", note: "milk & <b>eggs</b>", date: y },
          { type: "income", amount: 300, cat: "income" },
          { type: "transfer", amount: 100, to: "e", toAmount: 90, cat: "", account: "c" },
          { type: "adjust", amount: -2, cat: "", account: "c" },
          { amount: 5, archived: true },
        ],
      });
      return {
        w: w(),
        old,
        y,
        oldDay: dayLabel(old),
        t: today(),
        lack: w().last.filter(x => !window.__kept.includes(x.icon)),
      };
    });
    ok(
      J(r.w.last.map(x => [x.id, x.name, x.fig.replace(/\u2060/g, ""), x.k])) ===
        J([
          ["t4", "Balance fix", "−$2.00", "out"],
          ["t3", "Transfer", "$100.00", ""],
          ["t2", "Income", "+$300.00", "in"],
          ["t1", "Corner shop · milk & <b>eggs</b>", "−$12.50", "out"],
          ["t0", "Bills", "−€7.00", "out"],
        ]),
      "newest first, as History's rows say them, without the archived " + J(r.w.last)
    );
    ok(
      r.w.last[4].date === r.old && r.w.last[4].day === r.oldDay && r.w.last[3].date === r.y,
      "each with its day " + J(r.w.last[4])
    );
    ok(J(r.w.words) === J({ today: "Today", yesterday: "Yesterday" }), "and the words for the shell's two days");
    ok(!r.lack.length, "and its picture " + J(r.lack));
    ok(
      J(r.w.accs.map(a => a.last.map(x => x.id + " " + x.fig.replace(/\u2060/g, "")))) ===
        J([
          ["t2 +$300.00", "t1 −$12.50"],
          ["t4 −$2.00", "t3 $100.00"],
          ["t3 €90.00", "t0 −€7.00"],
        ]),
      "each account's own, a transfer by what arrived in it " + J(r.w.accs.map(a => a.last))
    );
    r = await page.evaluate(() => {
      seed({ txns: Array.from({ length: 20 }, (_, i) => ({ amount: i + 1 })) });
      const n = w().last.length;
      S.settings.hide = true;
      commit();
      return [n, w().last.length, w().accs.reduce((q, a) => q + a.last.length, 0), w().cats.length > 0];
    });
    ok(J(r) === "[8,0,0,true]", "eight at most, none while balances are hidden; the categories stay " + J(r));
    await ctx.close();
    const lock = await open({ shell: "locked" });
    r = await lock.page.evaluate(() => {
      seed({ txns: [{ amount: 3 }] });
      return [w().last.length, w().accs[0].last.length];
    });
    ok(J(r) === "[0,0]", "… nor while Tally is locked " + J(r));
    await lock.ctx.close();
  }

  // ---- 7. what a tap opens
  {
    const { ctx, page } = await open();
    const at = (word, before = "") =>
      page.evaluate(
        ([word, before]) => {
          seed({ txns: [{ amount: 12.5 }, { amount: 40, date: addDays(today(), -1) }] });
          (0, eval)(before);
          openFromNative(word);
          const h = $("#sheet .sh h3, #sheet h2, #sheet h3");
          return {
            kind: F && F.kind,
            cat: F && F.cat,
            type: F && F.type,
            id: F && F.id,
            sheet: !!$("#sheet").innerHTML,
            title: h && h.textContent,
            screen: V.screen,
            period: V.period,
            anchor: V.anchor === today(),
            ring: V.ring,
            sm: $("#sm") ? [SM.mode, SM.cur, SM.end === today()] : null,
            side: $("#sm") && SM.kind,
            pop: !!$("#pop").innerHTML,
            text: $("#sheet").textContent.replace(/\u2060/g, ""),
          };
        },
        [word, before]
      );
    /* wherever Tally was left: another screen, period and currency, a sheet or a dialog open */
    const places = {
      home: "",
      history: 'V.screen="history";render()',
      "last year, in euros, on Received": 'V.period="year";V.anchor="2025-01-01";V.cur="EUR";V.ring="in";render()',
      "a form open": 'txSheet(null,"income")',
      "a dialog open": 'accOpen("b");askDialog("T","t","ok",()=>{})',
    };
    for (const [name, before] of Object.entries(places)) {
      const a = await at("add:out:bills", before);
      ok(
        a.type === "expense" && a.cat === "bills" && a.screen === "home" && a.period === "day" && a.anchor && !a.pop,
        name + ": a category opens the spending form with it picked " + J([a.type, a.cat, a.screen, a.period])
      );
      const s = await at("sum:out", before);
      ok(
        J(s.sm) === J(["m", "USD", true]) && s.screen === "home" && !s.pop,
        name + ": the ring opens this month's Summary, in the main currency " + J([s.sm, s.screen])
      );
      const i = await at("sum:in", before);
      ok(
        J(i.sm) === J(["m", "USD", true]) && i.side === "in" && i.ring === "in" && i.screen === "home" && !i.pop,
        name + ": on Received, this month's Summary of what came in " + J([i.sm, i.side, i.ring, i.screen])
      );
      const c = await at("acc:c", before);
      ok(
        c.kind === "acc" && c.id === "c" && c.sheet && !c.pop,
        name + ": an account opens its own sheet " + J([c.kind, c.id])
      );
    }
    let r = await at("add:out:gone");
    ok(
      r.sheet && r.type === "expense" && !r.cat,
      "a deleted category: the form with nothing picked " + J([r.type, r.cat])
    );
    r = await at("add:out:bills", 'cat("bills").hidden=true;commit()');
    ok(r.sheet && !r.cat, "an archived one: the same " + J(r.cat));
    r = await at("add:out:bills", 'cat("bills").home=false;commit()');
    ok(r.cat === "bills", "one moved to More meanwhile: still picked");
    r = await at("add:out:income");
    ok(r.type === "expense" && !r.cat, "never a received category on a spending form");
    r = await page.evaluate(() => {
      const out = [],
        from = word => {
          openFromNative(word);
          out.push(F && F.account);
        };
      seed();
      S.settings.lastAcc = "b";
      from("add:out:bills:e");
      from("add:out:bills:gone");
      from("add:out:bills");
      acc("e").archived = true;
      from("add:out:bills:e");
      return out;
    });
    ok(J(r) === '["e","b","b","b"]', "from one account's widget the form starts with it, while it is open " + J(r));
    /* an entry on the balance widget: History, with its row opened */
    for (const [name, before] of Object.entries(places)) {
      r = await page.evaluate(
        ([before]) => {
          seed({
            txns: [
              { amount: 9, account: "c", date: addDays(today(), -40) },
              ...Array.from({ length: 150 }, (_, i) => ({ amount: i + 1 })),
            ],
          });
          (0, eval)(before);
          const look = word => {
            openFromNative(word);
            const row = $('#app [aria-expanded="true"][data-act="row-open"]'),
              b = row && row.getBoundingClientRect();
            return [
              V.screen,
              V.open,
              row && row.dataset.v,
              HF.acc,
              !!b && b.top >= 0 && b.bottom <= innerHeight,
              !!$("#sheet").innerHTML,
              !!$("#pop").innerHTML,
            ];
          };
          return [look("tx:t150"), look("tx:t0:c"), look("tx:gone"), look("tx:t0:gone")];
        },
        [before]
      );
      ok(
        J(r[0]) === J(["history", "t150", "t150", "", true, false, false]),
        name + ": an entry opens in History, in sight " + J(r[0])
      );
      ok(
        J(r[1]) === J(["history", "t0", "t0", "c", true, false, false]),
        name + ": from one account's widget, in that account's History " + J(r[1])
      );
      ok(r[2][0] === "history" && !r[2][1] && !r[2][2] && !r[2][3], name + ": a deleted one: just History " + J(r[2]));
    }
    r = await at("add:out");
    ok(r.sheet && r.type === "expense" && !r.cat, "the plain word still opens the plain form");
    r = await at("acc:gone", 'V.screen="history";render()');
    ok(!r.sheet && r.screen === "home", "a deleted account: Home");
    r = await at("acc:b", "S.settings.hide=true;commit()");
    ok(/4,947\.50/.test(r.text), "with Hide balances on, the account tapped shows its figure, as in Tally");
    r = await page.evaluate(() => [PEEK, !!closeSheet(), PEEK]);
    ok(r[0] === "acc:b" && r[2] === "", "and hides it again with its sheet");
    /* dollars only on an archived account that spent this month: Tally's own view would open on them */
    r = await at(
      "sum:out",
      'S.txns=[{id:"q",ts:1,date:today(),type:"expense",cat:"food",amount:5,account:"b",note:""}];acc("b").archived=true;acc("c").archived=true;commit()'
    );
    ok(r.sm[1] === "EUR", "the ring opens the currency it shows " + J(r.sm));
    r = await at("add:out:food", "S.accounts=[];S.txns=[];commit()");
    ok(r.sheet && /account/i.test(r.title || r.text), "no account yet: New account first " + J(r.title));
    r = await at("sum:out", "S.accounts=[];S.txns=[];commit()");
    ok(!r.sheet && r.screen === "home", "… and the ring just opens Tally");
    /* the first-open permissions stay up behind it */
    r = await page.evaluate(() => {
      const out = [];
      for (const word of ["add:out:food", "sum:out", "sum:in", "acc:b"]) {
        seed();
        $("#pop").innerHTML =
          '<div class="pop scrim"><div class="dialog" role="dialog"><div id="pp-rows"></div></div></div>';
        openFromNative(word);
        out.push(!!$("#pp-rows"));
      }
      return out;
    });
    ok(r.every(Boolean), "the permissions dialog stays up " + J(r));
    await ctx.close();
  }

  ok(!errors.length, "no page errors " + errors.join(" | "));
  await browser.close();
  process.exit(fails ? 1 : 0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
