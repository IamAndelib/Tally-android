// Income on Home's ring (#71, part): Spent | Received under the ring. The Received side draws the same ring with what
// came in by category, always starts on Spent, and counts exactly what the "+" figure does: money received, tips on
// paybacks and the extras of lendings (its grey Extras slice).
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
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "en-US", ...o }),
      page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(appUrl);
    /* June: 3,000 income, 200 gift, 100 other; a lending of 100 with 10 agreed on top, paid back in two parts, the
       second with a tip of 5; 45 spent; a second currency with 900 income. o.plain: no income at all */
    await page.evaluate(() => {
      window.seed = (o = {}) => {
        const d = blank(),
          cats = d.cats.filter(c => c.home !== false),
          t = (id, date, type, amount, more) => ({ id, ts: 1, date, type, amount, account: "b", note: "", ...more });
        S = migrate({
          ...d,
          cats,
          settings: { ...d.settings, cur: "USD", lastCheck: today(), backupAsk: today(), home: "month", ...o.settings },
          accounts: [
            { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 5000 },
            { id: "e", name: "Euro", type: "bank", currency: "EUR", opening: 100 },
          ],
          loans: [{ id: "L", ts: 1, kind: "lend", person: "Ana", account: "b", date: "2026-06-01", status: "open" }],
          txns: [t("s1", "2026-06-03", "expense", 45, { cat: "food" })].concat(
            o.plain
              ? []
              : [
                  t("i1", "2026-06-02", "income", 3000, { cat: "income" }),
                  t("i2", "2026-06-05", "income", 200, { cat: "gift" }),
                  t("i3", "2026-06-06", "income", 100, { cat: "otherin" }),
                  t("i0", "2026-05-06", "income", 77, { cat: "gift" }),
                  t("d", "2026-06-01", "loan", 100, { dir: "out", loan: "L", principal: true, onTop: 10 }),
                  t("p1", "2026-06-08", "loan", 55, { dir: "in", loan: "L" }),
                  t("p2", "2026-06-10", "loan", 55, { dir: "in", loan: "L", feeId: "tip", ts: 2 }),
                  t("tip", "2026-06-10", "income", 5, { cat: "otherin", feeOf: "p2", ts: 3 }),
                  t("e1", "2026-06-09", "income", 900, { cat: "income", account: "e" }),
                ]
          ),
        });
        homePeriod();
        V.cur = null;
        V.screen = "home";
        commit();
      };
      window.ringNow = () => ({
        on: [...document.querySelectorAll(".ringsw button")].map(b => [b.textContent, b.getAttribute("aria-pressed")]),
        tiles: [...document.querySelectorAll("#ring .rt")].map(b => [
          b.querySelector(".cn").textContent,
          b.querySelector(".cp").textContent,
        ]),
        mid: $("#ring .dcenter").textContent,
        corner: ($("#ring .rchg") || {}).textContent || "",
        slices: document.querySelectorAll("#ring .donut g circle[stroke]").length,
        label: $("#ring .dwrap").getAttribute("aria-label"),
      });
    });
    await page.evaluate(() => seed());
    return { ctx, page };
  };
  const { ctx, page } = await open();
  const ring = () => page.evaluate(() => ringNow());
  const side = async v => {
    await page.click('.ringsw [data-v="' + v + '"]');
  };
  const pressed = async () => (await ring()).on.find(x => x[1] === "true")[0];

  // ---- 1. what counts: the same total as before, extras apart
  let r = await page.evaluate(() => {
    /* 1.5.9's own sum */
    const was = (cur, s, e) =>
      rnd(
        S.txns
          .filter(t => t.type === "income" && t.date >= s && t.date <= e && inCur(t, cur))
          .reduce((q, t) => q + t.amount, 0) +
          loanParts()
            .filter(p => p.as === "income" && p.cur === cur && p.date >= s && p.date <= e)
            .reduce((q, p) => q + p.amount, 0)
      );
    const all = [];
    for (const cur of ["USD", "EUR"])
      for (const [s, e] of [
        ["2026-06-01", "2026-06-30"],
        ["2026-05-01", "2026-05-31"],
        ["2026-06-08", "2026-06-08"],
        ["2026-06-10", "2026-06-10"],
      ])
        all.push([gotIn(cur, s, e), was(cur, s, e)]);
    const by = {};
    receivedItems("USD")
      .filter(x => x.date >= "2026-06-01")
      .forEach(x => (by[x.cat] = rnd((by[x.cat] || 0) + x.amount)));
    return { all, by };
  });
  ok(
    r.all.every(([a, b]) => a === b) && r.all[0][0] === 3315,
    "what came in is what it was, in both currencies and any period " + J(r.all)
  );
  ok(
    J(r.by) === J({ income: 3000, gift: 200, otherin: 100, _extras: 15 }),
    "by category; the lending's extra and the tip are Extras, not Other " + J(r.by)
  );

  // ---- 2. the switch, and the Received side
  r = await ring();
  ok(
    J(r.on) ===
      J([
        ["Spent", "true"],
        ["Received", "false"],
      ]) &&
      r.tiles.length === 11 &&
      r.mid === "+$3,315$45.00USD ⇄",
    "Home opens on Spent " + J([r.on, r.mid])
  );
  await side("in");
  r = await ring();
  ok(
    J(r.tiles) ===
      J([
        ["Income", "90%"],
        ["Gift", "6%"],
        ["Other", "3%"],
      ]) &&
      r.mid === "+$3,315USD ⇄" &&
      r.slices === 4,
    "Received: its categories with their shares of what came in " + J(r)
  );
  ok(
    r.corner === "Extras$15.00" && /received \$3,315\.00, of which extras \$15\.00/.test(r.label),
    "Extras are a grey slice with its label, said by TalkBack too " + J([r.corner, r.label])
  );
  ok(
    (await page.evaluate(() => $('#ring [data-v="gift"]').getAttribute("aria-label"))) ===
      "Add received: Gift, 6% of what came in",
    "a tile's label says what a tap adds"
  );
  await page.click('#ring [data-v="gift"]');
  r = await page.evaluate(() => [F.type, F.cat, $("#sheet h2").textContent]);
  ok(J(r) === '["income","gift","Received"]', "a tile opens Received with it picked " + J(r));
  await page.fill("#f-amt", "50");
  await page.click('#sheet [data-act="tx-save"]');
  r = await ring();
  ok((await pressed()) === "Received" && r.mid.startsWith("+$3,365"), "saved: still on Received " + r.mid);
  await page.click('[data-act="prev"]');
  r = await ring();
  ok((await pressed()) === "Received" && r.mid.startsWith("+$77"), "‹ keeps it: May's 77 " + r.mid);
  await page.click('[data-act="next"]');

  // ---- 3. More on this side
  await page.evaluate(() => {
    seed();
    setHome("in", ["income"]);
    commit();
  });
  await side("in");
  r = await ring();
  ok(
    J(r.tiles) ===
      J([
        ["Income", "90%"],
        ["More", "9%"],
      ]),
    "More sums the others " + J(r.tiles)
  );
  await page.click('#ring [data-act="add-more"]');
  r = await page.evaluate(() => [F.type, F.cat, F.page]);
  ok(J(r) === '["income",null,"more"]', "… and opens Received on them " + J(r));
  await page.evaluate(() => closeSheet());

  // ---- 4. nothing came in; what the middle shows
  await page.evaluate(() => seed({ plain: true }));
  await side("in");
  r = await ring();
  ok(
    r.slices === 0 && r.mid === "Tap a categoryUSD ⇄" && !r.corner,
    "nothing received: a grey ring and a hint " + J(r)
  );
  await page.evaluate(() => seed({ settings: { donut: "none" } }));
  await side("in");
  r = await ring();
  ok(r.mid === "USD ⇄" && r.slices === 4, "No stats in Settings: an empty middle here too " + J(r.mid));
  await page.evaluate(() => seed({ settings: { donut: "out" } }));
  await side("in");
  r = await ring();
  ok(r.mid.startsWith("+$3,315"), "Spending only in Settings: Received still says what came in " + r.mid);

  // ---- 5. always back on Spent
  await page.evaluate(() => seed());
  for (const [how, away] of [
    [
      "Assets and back",
      async () => {
        await page.click('[data-act="tab"][data-v="assets"]');
        await page.click('[data-act="tab"][data-v="home"]');
      },
    ],
    [
      "History and back",
      async () => {
        await page.click('[data-act="go"][data-v="history"]');
        await page.click('[data-act="home"]');
      },
    ],
    [
      "the widget's −",
      async () => {
        await page.evaluate(() => {
          window.tallyOpen("add:out");
          closeSheet();
        });
      },
    ],
    [
      "leaving Tally",
      () =>
        page.evaluate(() => {
          Object.defineProperty(document, "hidden", { get: () => true, configurable: true });
          document.dispatchEvent(new Event("visibilitychange"));
          delete document.hidden;
        }),
    ],
  ]) {
    await side("in");
    ok((await pressed()) === "Received", "on Received");
    await away();
    ok((await pressed()) === "Spent", "back on Spent after " + how);
  }
  /* under an open form: what was typed stays */
  await side("in");
  await page.click('#ring [data-v="gift"]');
  await page.fill("#f-amt", "12");
  r = await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { get: () => true, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    delete document.hidden;
    return [V.ring, $("#f-amt").value, F.type];
  });
  ok(J(r) === '["out","12","income"]', "left with a form open: the form stays as typed " + J(r));
  await page.evaluate(() => closeSheet());

  // ---- 6. two currencies: the switch in the middle changes both sides
  await page.evaluate(() => seed());
  await side("in");
  await page.evaluate(() => document.querySelector("#ring .curbtn").click());
  r = await ring();
  ok(r.mid === "+€900.00EUR ⇄" && r.tiles[0][1] === "100%", "the other currency's income " + J([r.mid, r.tiles[0]]));
  await side("out");
  r = await ring();
  ok(r.mid.includes("+€900.00") && r.mid.includes("EUR"), "Spent stays in that currency " + r.mid);

  // ---- 7. room to tap: 48 high, clear of the tiles and the balance bar
  r = await page.evaluate(() => {
    const b = [...document.querySelectorAll(".ringsw button")].map(e => e.getBoundingClientRect()),
      low = Math.max(...[...document.querySelectorAll("#ring .rt")].map(e => e.getBoundingClientRect().bottom)),
      bar = document.querySelector(".balbar").getBoundingClientRect().top;
    return {
      h: b.map(x => x.height),
      w: b.map(x => x.width),
      clear: b[0].top >= low - 0.5 && b[0].bottom <= bar + 0.5,
    };
  });
  ok(r.h.every(h => h >= 48) && r.w.every(w => w >= 48) && r.clear, "48 px to tap, clear of its neighbours " + J(r));
  await side("in");
  await page.reload();
  ok(
    (await page.evaluate(() => V.ring)) === "out" && !(await page.evaluate(() => JSON.stringify(S).includes('"ring"'))),
    "never saved: a restart opens on Spent"
  );
  await ctx.close();

  // ---- as much room from the ring's last words to the switch's track (4px inside its box) as from there to the total
  for (const [width, height] of [
    [393, 850],
    [411, 914],
    [360, 740],
  ]) {
    const { ctx, page } = await open({ viewport: { width, height } });
    const gaps = await page.evaluate(() => {
      S = migrate({ ...blank(), accounts: [{ id: "b", name: "Bank", type: "bank", currency: "USD", opening: 9000 }] });
      S.settings.cur = "USD";
      S.settings.lastCheck = S.settings.backupAsk = today();
      const at = { date: today(), type: "expense", account: "b", note: "" };
      S.txns = S.cats
        .filter(c => c.kind === "out" && c.home !== false)
        .map((c, i) => ({ ...at, id: "g" + i, ts: i + 1, cat: c.id, amount: 10 }));
      commit();
      const back = $("#app .todaychip"); // it would stand between the two
      if (back) back.click();
      const low = Math.max(
          ...[...document.querySelectorAll("#ring .cn, #ring .cp")]
            .filter(e => e.textContent)
            .map(e => e.getBoundingClientRect().bottom)
        ),
        sw = $(".ringsw").getBoundingClientRect();
      return [sw.top + 4 - low, $(".balbar").getBoundingClientRect().top - sw.bottom + 4].map(Math.round);
    });
    ok(Math.abs(gaps[0] - gaps[1]) <= 1, width + "×" + height + ": the switch stands in the middle " + gaps);
    await ctx.close();
  }

  // ---- the switch doesn't push − and + off a short phone's screen, and the names still show
  for (const [width, height, seen, two] of [
    [360, 680, 30],
    [360, 700, 50],
    [360, 760, 84],
    [393, 760, 78],
    [412, 780, 78],
    [400, 800, 80, true], // totals in two currencies
    [412, 840, 84, true],
  ]) {
    const { ctx, page } = await open({ viewport: { width, height } });
    const r = await page.evaluate(two => {
      seed({ plain: true });
      if (!two) S.accounts = S.accounts.filter(a => a.id === "b"); // one currency: the usual one-line total
      commit();
      const m = $('#app [data-act="add-out"]').getBoundingClientRect(),
        low = Math.max(
          ...[...document.querySelectorAll("#ring .cn, #ring .cp")].map(e => e.getBoundingClientRect().bottom)
        );
      return {
        seen: Math.round(Math.min(m.bottom, $("#nav").getBoundingClientRect().top) - m.top),
        names: document.querySelectorAll("#ring .cn").length,
        clear: low <= $(".ringsw button").getBoundingClientRect().top + 4,
      };
    }, two);
    ok(r.seen >= seen && r.names > 10 && r.clear, width + "×" + height + ": − in view, every name there " + J(r));
    await ctx.close();
  }

  // ---- another day: the Today chip is clear of the switch's track (4px inside its buttons) and of the ring above it
  for (const [width, height, scale, side, ui] of [
    [360, 700, 1, "out"],
    [360, 760, 1.3, "out", "de"],
    [412, 780, 1, "in"],
    [412, 915, 1, "out"],
    [412, 915, 1.3, "in", "el"],
    [800, 1280, 1, "out"],
  ]) {
    const { ctx, page } = await open({ viewport: { width, height }, screen: { width, height } });
    const r = await page.evaluate(
      ([scale, side, ui]) => {
        if (ui) LOC.ui = ui;
        document.documentElement.style.fontSize = 16 * scale + "px";
        seed({ settings: { home: "day" } });
        V.ring = side;
        V.anchor = addDays(today(), -1);
        render();
        const box = e => e.getBoundingClientRect(),
          chip = box($(".todaychip")),
          over = [...document.querySelectorAll("#ring .ci, #ring .cn, #ring .cp")].filter(e => {
            const b = box(e);
            return b.height && b.right > chip.left - 2 && b.left < chip.right && b.bottom > chip.top - 2;
          });
        return { gap: Math.round(box($(".ringsw")).top + 4 - chip.bottom), over: over.length };
      },
      [scale, side, ui]
    );
    ok(
      r.gap >= 8 && !r.over,
      [width, height, scale, side].join(" ") + ": Today clear of the switch and the ring " + J(r)
    );
    await ctx.close();
  }

  // ---- a touch lights up the half's own pill, not the button's square
  {
    const { ctx, page } = await open();
    const r = await page.evaluate(() => {
      seed();
      return [...document.querySelectorAll(".ringsw button")].map(b => {
        b.classList.add("pressed");
        const [touch, pill] = ["::before", "::after"].map(x => {
          const s = getComputedStyle(b, x);
          return [s.top, s.right, s.bottom, s.left, s.borderTopLeftRadius].join(" ");
        });
        return touch === pill && parseFloat(getComputedStyle(b, "::before").opacity) > 0;
      });
    });
    ok(J(r) === "[true,true]", "a touch fills the pill, both halves " + J(r));
    /* the balance check's days the same: the light has the day's own shape, alone or joined to the next */
    const days = await page.evaluate(() => {
      checkSheet();
      document.querySelectorAll("#sheet .wdays button")[1].click();
      return [...document.querySelectorAll("#sheet .wdays button")].map(b => {
        const s = getComputedStyle(b, "::before"),
          c = getComputedStyle(b.firstElementChild),
          p = getComputedStyle(b),
          k = ["borderTopLeftRadius", "borderTopRightRadius", "borderBottomLeftRadius", "borderBottomRightRadius"];
        return (
          k.every(x => s[x] === c[x]) &&
          [s.top, s.right, s.bottom, s.left].join() ===
            [p.paddingTop, p.paddingRight, p.paddingBottom, p.paddingLeft].join()
        );
      });
    });
    ok(days.length === 7 && days.every(Boolean), "and the day, each of the seven " + J(days));
    await ctx.close();
  }

  // ---- More looks and reads like no category beside it
  {
    const { ctx, page } = await open();
    const same = await page.evaluate(() => [CHARGES_C].concat(CATS.map(c => c.c)).filter(c => c === MORE_C));
    ok(!same.length, "More's colour is no built-in category's and not the charges' " + J(same));
    /* the palette has six colours the everyday spending ones leave free: only two of the eight rarer ones share */
    const shared = await page.evaluate(() => {
      const d = blank().cats,
        of = kind => d.filter(c => c.kind === kind).map(c => c.c);
      return ["out", "in"].map(k => of(k).length - new Set(of(k)).size);
    });
    ok(
      J(shared) === "[2,0]",
      "a new notebook's categories: two spending ones share a colour, no income ones " + J(shared)
    );
    await ctx.close();
    const fs = require("fs"),
      dir = require("path").join(__dirname, "../../l10n/web");
    const twice = fs.readdirSync(dir).filter(f => {
      const t = JSON.parse(fs.readFileSync(dir + "/" + f, "utf8")),
        stem = s => s.toLowerCase().slice(0, 3);
      return (
        [t.cat.other, t.cat.otherin].some(o => stem(o) === stem(t.home.more)) ||
        !t.home.moreCount.startsWith(t.home.more)
      );
    });
    ok(!twice.length, "in every language More isn't the word for Other, and says the same with its count " + J(twice));
  }

  // ---- the lines from the slices to their tiles: none under the donut (it would seem to belong to another slice), each
  // in one piece from its slice, no two crossing, whatever was spent
  {
    const { ctx, page } = await open();
    const r = await page.evaluate(() => {
      const all = homeCats("out").map(c => c.id),
        bad = { under: 0, cross: 0, broken: 0, rings: 0, round: 0 },
        why = [];
      let x = 7;
      const rnd01 = () => (x = (x * 16807) % 2147483647) / 2147483647;
      const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.3;
      const cross = (p, q) => {
        const o = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
        return o(p[0], p[1], q[0]) * o(p[0], p[1], q[1]) < 0 && o(q[0], q[1], p[0]) * o(q[0], q[1], p[1]) < 0;
      };
      for (let n = 0; n < 160; n++) {
        const by = n
          ? Object.fromEntries(all.filter(() => rnd01() < 0.45).map(id => [id, Math.ceil(rnd01() ** 3 * 500)]))
          : { groceries: 48, food: 26, transport: 12, fun: 18 }; // the one it was seen with
        const sum = Object.values(by).reduce((a, b) => a + b, 0);
        if (!sum) continue;
        const box = document.createElement("div");
        box.innerHTML = ringHTML(homeCats("out"), {
          mode: "home",
          kind: "out",
          by,
          sum,
          spent: sum,
          got: 0,
          cur: "USD",
          w: 369,
        });
        document.body.append(box);
        const g = box.firstElementChild.getBoundingClientRect(),
          d = box.querySelector(".donut").getBoundingClientRect(),
          c = [d.left + d.width / 2 - g.left, d.top + d.height / 2 - g.top],
          R = d.width * 0.46,
          far = p => Math.hypot(p[0] - c[0], p[1] - c[1]);
        const svg = box.querySelector(".leaders"),
          paths = [];
        bad.rings++;
        /* each leader: its path round the edge, if it has one, its line and its dot */
        let arc = null;
        for (const e of svg.children) {
          if (e.tagName === "path") {
            const L = e.getTotalLength();
            arc = Array.from({ length: 41 }, (_, i) => {
              const p = e.getPointAtLength((L * i) / 40);
              return [p.x, p.y];
            });
            bad.round++;
          } else if (e.tagName === "line") {
            const [a, b] = [1, 2].map(i => [+e.getAttribute("x" + i), +e.getAttribute("y" + i)]);
            if (arc && !near(arc[40], a)) bad.broken++;
            paths.push([
              ...(arc || [a]),
              ...Array.from({ length: 20 }, (_, i) => a.map((v, k) => v + ((b[k] - v) * (i + 1)) / 20)),
            ]);
            arc = null;
          } else if (
            !near(
              paths[paths.length - 1][0],
              ["cx", "cy"].map(k => +e.getAttribute(k))
            )
          )
            bad.broken++;
        }
        if (paths.some(p => p.some(q => far(q) < R - 0.6))) (bad.under++, why.push(by));
        for (let i = 0; i < paths.length; i++)
          for (let j = i + 1; j < paths.length; j++)
            if (
              paths[i].some(
                (_, k) =>
                  k &&
                  paths[j].some((_, m) => m && cross([paths[i][k - 1], paths[i][k]], [paths[j][m - 1], paths[j][m]]))
              )
            )
              (bad.cross++, why.push(by));
        box.remove();
      }
      return { ...bad, why: why.slice(0, 3) };
    });
    ok(
      r.rings > 150 && r.round > 0,
      "160 notebooks, some with a slice out of its tile's sight " + J([r.rings, r.round])
    );
    ok(!r.under, "no line runs under the donut " + J(r));
    ok(!r.broken, "each starts at its slice's dot and is in one piece " + r.broken);
    ok(!r.cross, "no two lines cross " + r.cross);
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
