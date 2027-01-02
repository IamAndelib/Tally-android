// Categories on Home and under More (#69): any number of categories, up to 24 of each kind on Home and the rest under
// "More", still in the entry form. What is stored (`home: false`, only on a category that is off Home), what migrate()
// makes of any save, the ring's More tile and its places, the entry form's two pages, and Settings.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const J = x => JSON.stringify(x);
/* the rarer built-ins, which a new notebook starts with under More */
const RARE = ["travel", "carrepair", "vet", "insurance", "taxes", "haircut", "furniture", "charity"],
  RARE_IN = ["freelance", "interest", "refund", "sold"];

(async () => {
  const browser = await chromium.launch(launchOptions),
    errors = [];
  const open = async (o = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "en-US", ...o }),
      page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(appUrl);
    /* a notebook of its own, with nothing under More: o.cats goes over the starting ones ({id: fields}), o.more adds that many spending (or
       o.moreIn received) categories named X1, X2, … */
    await page.evaluate(() => {
      window.seed = (o = {}) => {
        BACKTO = null;
        closeSheet();
        closePop();
        hideSnack();
        const d = blank(),
          cats = d.cats.filter(c => c.home !== false).map(c => ({ ...c, ...(o.cats || {})[c.id] }));
        for (const [n, kind] of [
          [o.more || 0, "out"],
          [o.moreIn || 0, "in"],
        ])
          for (let i = 1; i <= n; i++)
            cats.push({ id: "x" + kind + i, name: "X" + i, e: "", i: "label", c: "#2a78d6", kind, ...o.extra });
        S = migrate({
          ...d,
          settings: { ...d.settings, cur: "USD", lastCheck: today(), backupAsk: today(), home: "month" },
          accounts: [{ id: "b", name: "Bank", type: "bank", currency: "USD", opening: 5000 }],
          cats,
          txns: (o.txns || []).map((t, i) => ({
            id: "t" + i,
            ts: i + 1,
            date: "2026-06-10",
            type: "expense",
            account: "b",
            note: "",
            ...t,
          })),
        });
        homePeriod();
        V.screen = o.screen || "home";
        commit();
        return S.cats.length;
      };
      window.ids = l => l.map(c => c.id);
    });
    return { ctx, page };
  };

  // ---- 1. what is stored, and what migrate() makes of any save
  {
    const { ctx, page } = await open();
    let r = await page.evaluate(() => {
      seed({ cats: { fun: { home: false }, food: { home: true }, bills: { home: "no" }, health: { home: 0 } } });
      const a = S.cats.map(c => [c.id, c.home, "home" in c]).filter(x => x[2]);
      save();
      loadState();
      return { a, b: S.cats.filter(c => "home" in c).map(c => c.id), more: ids(moreCats("out")), v: S.v };
    });
    ok(J(r.a) === '[["fun",false,true]]', "only exactly false is off Home, and only that is stored " + J(r.a));
    ok(
      J(r.b) === '["fun"]' && J(r.more) === '["fun"]' && r.v === 8,
      "it stays so after a reload, still data v8 " + J(r)
    );

    r = await page.evaluate(() => {
      const n = blank().cats.filter(c => c.kind === "out" && c.home !== false).length;
      seed({ more: 30 - n });
      const all = ids(shownCats("out")),
        home = ids(homeCats("out")),
        more = ids(moreCats("out"));
      return {
        n: all.length,
        home: home.length,
        more: more.length,
        same: JSON.stringify(home.concat(more)) === JSON.stringify(all),
      };
    });
    ok(J(r) === J({ n: 30, home: 24, more: 6, same: true }), "30 on Home at once: the first 24 stay, in order " + J(r));
    r = await page.evaluate(() => {
      const n = blank().cats.filter(c => c.kind === "in" && c.home !== false).length;
      seed({ moreIn: 26 - n });
      return [homeCats("in").length, moreCats("in").length, homeFull("in"), homeFull("out")];
    });
    ok(J(r) === "[24,2,true,false]", "the same for received ones: 24 and 2 " + J(r));
    r = await page.evaluate(() => {
      const off = Object.fromEntries(blank().cats.map(c => [c.id, { home: false }]));
      off.groceries.hidden = true;
      seed({ cats: off });
      return {
        home: ids(homeCats("out")),
        inn: homeCats("in").length,
        hidden: shownCats("out").some(c => c.id === "groceries"),
      };
    });
    ok(
      J(r) === J({ home: ["food"], inn: 1, hidden: false }),
      "all off Home: the first shown one of each kind is on it; hidden ones never count " + J(r)
    );

    // nothing about entries or balances depends on it, and an older version reads the save
    r = await page.evaluate(() => {
      const n = blank().cats.filter(c => c.kind === "out" && c.home !== false).length;
      seed({ more: 30 - n });
      const txns = S.cats.map((c, i) => ({
        type: c.kind === "in" ? "income" : "expense",
        cat: c.id,
        amount: i + 1.5,
      }));
      seed({ more: 30 - n, txns });
      const before = JSON.stringify([S.txns, balances()]),
        names = S.cats.map(c => [c.id, c.name, c.hidden]);
      setHome("out", ["food", "xout20"]);
      const kept = JSON.stringify([S.txns, balances()]) === before;
      /* 1.5.9 keeps no field it doesn't know: its save is this one without `home` */
      const old = JSON.parse(JSON.stringify(S));
      old.cats.forEach(c => delete c.home);
      const back = migrate(old);
      S = back;
      RBC = null;
      return {
        kept,
        n: back.cats.length,
        home: homeCats("out").length,
        more: moreCats("out").length,
        same: JSON.stringify([S.txns, balances()]) === before,
        names: JSON.stringify(back.cats.map(c => [c.id, c.name, c.hidden])) === JSON.stringify(names),
      };
    });
    ok(r.kept, "off Home: no entry and no balance changes");
    ok(
      r.same && r.names && r.home === 24 && r.more === 6,
      "saved again by an older version and back: every entry, balance and name, 24 on Home and 6 under More " + J(r)
    );
    r = await page.evaluate(() => {
      seed();
      setHome("out", ["fun", "food", "nothing", "income"]);
      return {
        home: ids(homeCats("out")),
        more: ids(moreCats("out")),
        inn: homeCats("in").length,
        stored: S.cats.filter(c => c.home !== undefined && c.home !== false).length,
      };
    });
    ok(
      J(r.home) === '["food","fun"]' && r.more.length === 9 && r.inn === 3 && !r.stored,
      "setHome: exactly those of that kind, in their own order; the rest under More " + J(r)
    );
    r = await page.evaluate(() => {
      seed();
      setHome("out", ["fun", "food", "bills"]);
      S.cats.find(c => c.id === "health").hidden = true;
      const at = () => S.cats.map(c => c.id);
      const before = at();
      S.cats = keepOrder(S.cats, ["bills", "food", "fun"]);
      const after = at();
      return {
        moved: ids(homeCats("out")),
        rest: before.every((id, i) => ["fun", "food", "bills"].includes(id) || after[i] === id),
        n: after.length,
      };
    });
    ok(
      J(r.moved) === '["bills","food","fun"]' && r.rest,
      "dragged ones take each other's places; More's and hidden ones keep theirs " + J(r)
    );
    await ctx.close();
  }

  // ---- 2. the ring: a More tile that sums the ones off Home, and where few circles go
  {
    const { ctx, page } = await open({ hasTouch: true, isMobile: true });
    const vet = [
        { cat: "vet", amount: 85 },
        { cat: "carrepair", amount: 140 },
        { cat: "housing", amount: 1384.3 },
      ],
      off = [
        { id: "vet", name: "Vet", i: "pets", c: "#a646c9", kind: "out", home: false },
        { id: "carrepair", name: "Car repair", i: "car_repair", c: "#b0671f", kind: "out", home: false },
      ];
    const ring = () =>
      page.evaluate(() => ({
        tiles: [...document.querySelectorAll("#ring .rt")].map(b => b.dataset.v),
        more: (b =>
          b && {
            name: b.querySelector(".cn").textContent,
            share: b.querySelector(".cp").textContent,
            label: b.getAttribute("aria-label"),
            act: b.dataset.act,
          })($('#ring [data-v="__more"]')),
        slices: [...document.querySelectorAll("#ring .donut g circle[stroke]")].map(c => c.getAttribute("stroke")),
      }));
    const put = (txns, cats, hide) =>
      page.evaluate(
        ([txns, cats, hide]) => {
          seed({ txns });
          S.cats = S.cats
            .filter(c => !cats.some(x => x.id === c.id))
            .concat(cats.map(c => ({ e: "", hidden: false, ...c })));
          (hide || []).forEach(id => (S.cats.find(c => c.id === id).hidden = true));
          S.txns.forEach((t, i) => (t.cat = txns[i].cat));
          commit();
        },
        [txns, cats, hide]
      );
    await put(vet, off);
    let r = await ring();
    ok(
      r.more &&
        r.more.name === "More" &&
        r.more.share === "14%" &&
        r.more.label === "Add spending under More, 14% of spending" &&
        r.tiles.at(-1) === "__more" &&
        !r.tiles.includes("vet") &&
        !r.tiles.includes("carrepair"),
      "Vet and Car repair are one More tile, last, with their share " + J(r)
    );
    ok(
      J(r.slices.slice().sort()) === J(["#706050", "#7c9a0d"]),
      "one slice for both, in More's own colour " + J(r.slices)
    );
    await put(vet.slice(1), off);
    ok((await ring()).more.share === "9%", "only one of them spent: More still says More");
    await put([], off);
    r = await ring();
    ok(
      r.more && r.more.share === "" && r.more.label === "Add spending under More",
      "nothing spent there: no share " + J(r.more)
    );
    await put(vet, off, ["housing"]);
    r = await ring();
    ok(
      J(r.slices.slice().sort()) === J(["#706050", "#7c9a0d"]) && !r.tiles.includes("housing"),
      "a hidden category's spending is still a slice of its own " + J(r.slices)
    );
    await page.evaluate(() => {
      seed();
      setHome("out", ids(shownCats("out")));
      S.cats = S.cats.filter(c => c.home !== false);
      commit();
    });
    ok(!(await ring()).more, "nothing under More: no More tile");

    /* a saved entry pops the tile that counts it */
    r = await page.evaluate(() => {
      seed();
      setHome("out", ["food"]);
      commit();
      withUndo("x", () => {}, { cat: "fun" });
      return [...document.querySelectorAll("#ring .rt.saved")].map(b => b.dataset.v);
    });
    ok(J(r) === '["__more"]', "saved in one under More: the More tile answers " + J(r));

    /* where one to four circles go: the corners, and the third at the bottom middle */
    r = await page.evaluate(() =>
      [1, 2, 3, 4, 5].map(n => {
        const L = ringLayout(n, 336);
        return L.slots.map(s => {
          const x = Math.round(s.x - L.cx),
            y = Math.round(s.y - L.cy);
          return (y < 0 ? "t" : y > 0 ? "b" : "m") + (x < 0 ? "l" : x > 0 ? "r" : "m");
        });
      })
    );
    ok(
      J(r.slice(0, 4)) === J([["tl"], ["tl", "tr"], ["tl", "tr", "bm"], ["tl", "tr", "br", "bl"]]),
      "one to four circles: the corners, the third at the bottom " + J(r)
    );
    /* 24 and More on the smallest phone: no circle touches another */
    r = await page.evaluate(() => {
      const L = ringLayout(25, 336),
        d = L.slots.map((s, i) => {
          const t = L.slots[(i + 1) % 25];
          return Math.hypot(s.x - t.x, s.y - t.y);
        });
      return [L.u, Math.min(...d)];
    });
    ok(r[0] >= 36 && r[1] >= r[0] * 0.95, "25 circles on a 360px phone stay clear of each other " + J(r));

    /* dragging: a circle reaches every place, whatever the gaps */
    const cdp = await ctx.newCDPSession(page),
      T = (type, x, y) =>
        cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    for (const n of [2, 3, 4, 11])
      for (const k of n < 11 ? Array.from({ length: n - 1 }, (_, i) => i + 1) : [1, 5, 10]) {
        await page.evaluate(n => {
          seed({ screen: "settings" });
          setHome("out", ids(shownCats("out")).slice(0, n));
          commit();
          document.querySelector(".ring.edit").scrollIntoView({ block: "center" });
        }, n);
        const p = await page.evaluate(k => {
          const at = i => {
            const b = document.querySelectorAll(".ring.edit .tile")[i].getBoundingClientRect();
            return [b.left + b.width / 2, b.top + b.height / 2];
          };
          return { from: at(0), to: at(k), id: RE.order[0], order: RE.order.slice() };
        }, k);
        await T("touchStart", ...p.from);
        await page.waitForTimeout(430);
        const c = await page.evaluate(() => {
          const b = document.querySelector(".ring.edit").getBoundingClientRect();
          return [b.left + b.width / 2, b.top + b.height / 2];
        });
        /* round the circle, not across it */
        const ang = q => Math.atan2(q[1] - c[1], q[0] - c[0]),
          rad = Math.hypot(p.to[0] - c[0], p.to[1] - c[1]);
        let d = ang(p.to) - ang(p.from);
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d <= -Math.PI) d += 2 * Math.PI;
        for (let i = 1; i <= 10; i++) {
          const a = ang(p.from) + (d * i) / 10;
          await T("touchMove", c[0] + rad * Math.cos(a), c[1] + rad * Math.sin(a));
        }
        await T("touchEnd");
        await page.waitForTimeout(260);
        const o = await page.evaluate(() => ids(ringCats("out", true)));
        ok(
          o.indexOf(p.id) === k && o.length === p.order.length && J(o.slice().sort()) === J(p.order.slice().sort()),
          "of " + n + ", the first dragged to place " + (k + 1) + " " + J(o.slice(0, 4))
        );
      }
    await ctx.close();
  }

  // ---- 3. the entry form: Home's categories first, the rest one tap away
  {
    const { ctx, page } = await open();
    const off = ["fun", "family", "health"];
    const form = () =>
      page.evaluate(() => {
        const g = $("#f-catgrid"),
          b = [...g.querySelectorAll("button")];
        return {
          shown: !g.hidden,
          cats: b.filter(x => x.dataset.act === "f-cat").map(x => x.dataset.v),
          rest: b.filter(x => x.dataset.act !== "f-cat").map(x => x.querySelector(".cn").textContent),
          labels: b.filter(x => x.dataset.act === "f-catpage").map(x => x.getAttribute("aria-label")),
          pressed: b.filter(x => x.getAttribute("aria-pressed") === "true").map(x => x.dataset.v),
          chip: $("#f-catrow").hidden ? "" : $("#f-catchip").textContent,
          focus: (document.activeElement.dataset || {}).v,
          title: $("#sheet h2").textContent,
        };
      });
    const start = (o = {}) =>
      page.evaluate(
        ([off, o]) => {
          seed(o);
          if (!o.all)
            setHome(
              "out",
              ids(shownCats("out")).filter(id => !off.includes(id))
            );
          commit();
        },
        [off, o]
      );
    await start();
    await page.click('[data-act="add-out"]');
    let f = await form();
    ok(
      f.cats.length === 8 && !f.cats.some(c => off.includes(c)) && J(f.rest) === '["More · 3","Add"]',
      "from −: Home's categories, then More · 3, then Add " + J(f)
    );
    ok(J(f.labels) === '["More, 3 categories"]', "More says how many to TalkBack " + J(f.labels));
    await page.click('#sheet [data-act="f-catpage"]');
    f = await form();
    ok(
      J(f.cats) === J(["health", "fun", "family"]) && J(f.rest) === '["Back","Add"]' && f.focus === "health",
      "More: Back, the others in their order, then Add; the focus on the first category " + J(f)
    );
    await page.click('#sheet [data-act="f-catpage"]');
    f = await form();
    ok(f.cats.length === 8 && f.focus === "groceries", "Back goes to the first page");
    // Android's Back turns the page too, and only then closes the form; what was typed stays; spending and received
    for (const [from, act] of [
      ["out", '[data-act="add-out"]'],
      ["in", '[data-act="add-in"]'],
      ["Home's More", '[data-act="add-more"]'],
    ]) {
      await page.evaluate(() => {
        closeSheet();
        if (moreCats("in").length) return;
        setHome("in", ["income"]);
        commit();
      });
      await page.waitForTimeout(350);
      await page.click(act);
      await page.fill("#f-amt", "12");
      if (from !== "Home's More") await page.click('#sheet [data-act="f-catpage"]');
      const b = await page.evaluate(() => {
        const g = $("#f-catgrid"),
          first = g.querySelector(".cat").dataset.act === "f-catpage",
          one = goBack(),
          st = [F && F.page, ($("#f-amt") || {}).value];
        return { first, one, st, two: goBack(), left: $("#sheet").innerHTML === "" };
      });
      ok(
        b.first && b.one && J(b.st) === '["home","12"]' && b.two && b.left,
        from + ": Back is the first tile; Android's Back turns the page, then closes " + J(b)
      );
    }
    await page.waitForTimeout(350);
    await page.click('[data-act="add-out"]');
    await page.click('#sheet [data-act="f-catpage"]');
    await page.click('#sheet [data-v="fun"]');
    f = await form();
    ok(!f.shown && f.chip === "Fun", "a pick folds into the category button " + J(f.chip));
    await page.click("#f-catchip");
    f = await form();
    ok(f.shown && f.cats.includes("fun") && J(f.pressed) === '["fun"]', "its button opens the page that holds it");
    await page.click('#sheet [data-act="f-catpage"]');
    await page.click("#f-catchip"); // folded on the other page
    await page.click("#f-catchip");
    f = await form();
    ok(f.cats.includes("fun"), "… also after looking at the other page " + J(f.cats));
    await page.evaluate(() => closeSheet());

    // from Home's More tile, and back to Home once saved
    await page.click('#ring [data-act="add-more"]');
    f = await form();
    ok(
      f.title === "Spending" && f.shown && f.cats.length === 3 && !f.pressed.length && !f.chip,
      "Home's More opens on them, nothing picked " + J(f)
    );
    await page.click('#sheet [data-v="health"]');
    await page.fill("#f-amt", "12.5");
    await page.click('#sheet [data-act="tx-save"]');
    let r = await page.evaluate(() => S.txns.map(t => [t.cat, t.amount]));
    ok(J(r) === '[["health",12.5]]', "saved under its own category " + J(r));

    // an entry already there: the page of its category, hidden or gone ones listed too
    r = await page.evaluate(() => S.txns[0].id);
    await page.evaluate(id => txSheet(id), r);
    f = await form();
    ok(
      f.chip === "Health" && f.cats.length === 3 && J(f.pressed) === '["health"]',
      "Edit: on More, still picked " + J(f)
    );
    await page.evaluate(id => {
      closeSheet();
      S.cats.find(c => c.id === "health").hidden = true;
      commit();
      txSheet(id);
    }, r);
    f = await form();
    ok(
      f.cats.at(-1) === "health" && J(f.pressed) === '["health"]',
      "a hidden one is listed for its own entry " + J(f.cats)
    );

    // Add on the More page
    await start();
    await page.click('#ring [data-act="add-more"]');
    await page.fill("#f-amt", "30");
    await page.click('#sheet [data-act="f-cat-new"]');
    await page.fill("#f-cname", "Vet");
    await page.click('#sheet [data-act="cat-save"]');
    f = await form();
    r = await page.evaluate(() => ({
      home: S.cats.find(c => c.name === "Vet").home,
      snack: $("#snack").textContent,
      amt: $("#f-amt").value,
    }));
    ok(
      J(r) === J({ home: false, snack: "Vet added under More", amt: "30" }) && f.chip === "Vet" && f.cats.length === 4,
      "Add there: under More, picked, the amount kept " + J([r, f.chip, f.cats.length])
    );
    await page.click("#f-catchip");
    await page.click('#sheet [data-act="f-catpage"]');
    await page.click('#sheet [data-act="f-cat-new"]');
    await page.click('#sheet [data-act="close"]');
    await page.waitForSelector("#f-catgrid", { state: "attached" }); // back a moment after ✕
    f = await form();
    ok(f.chip === "Vet", "Add closed without saving: back with the pick " + J(f.chip));

    // Received has the same two pages; without any under More, the form is as before
    r = await page.evaluate(() => {
      closeSheet();
      setHome("in", ["income"]);
      commit();
      txSheet(null, "income");
      const g = () => [...$("#f-catgrid").querySelectorAll(".cn")].map(e => e.textContent);
      const a = g();
      $('#sheet [data-act="f-catpage"]').click();
      return [a, g()];
    });
    ok(
      J(r) ===
        J([
          ["Income", "More · 2", "Add"],
          ["Back", "Gift", "Other", "Add"],
        ]),
      "Received: the same " + J(r)
    );
    await start({ all: true });
    await page.click('[data-act="add-out"]');
    f = await form();
    ok(f.cats.length === 11 && J(f.rest) === '["Add"]', "nothing under More: no More in the form " + J(f.rest));
    // moving entries before a delete still offers all of them
    r = await page.evaluate(() => {
      closeSheet();
      seed({ txns: [{ cat: "food", amount: 5 }] });
      setHome("out", ["food", "bills"]);
      commit();
      catForm("food");
      deleteCat();
      $("#pop .cd-keep").click();
      return document.querySelectorAll("#pop .mvgrid .cat").length;
    });
    ok(r === 10, "Move its entries to… lists the ones under More too " + r);
    await ctx.close();
  }

  // ---- 3b. More has a place of its own in each ring, moved in Settings like a category
  {
    const { ctx, page } = await open();
    const cdp = await ctx.newCDPSession(page),
      T = (type, x, y) =>
        cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    const drag = async (from, to) => {
      const at = sel =>
        page.evaluate(sel => {
          const b = document.querySelector(sel + " .ci").getBoundingClientRect();
          return [b.left + b.width / 2, b.top + b.height / 2];
        }, sel);
      await page.evaluate(sel => document.querySelector(sel).scrollIntoView({ block: "center" }), from);
      const a = await at(from),
        b = await at(to);
      await T("touchStart", ...a);
      await page.waitForTimeout(430);
      for (let i = 1; i <= 10; i++)
        await T("touchMove", a[0] + ((b[0] - a[0]) * i) / 10, a[1] + ((b[1] - a[1]) * i) / 10);
      await T("touchEnd");
      await page.waitForTimeout(300);
    };
    const now = () =>
      page.evaluate(() => {
        const was = V.screen,
          tiles = sel => [...document.querySelectorAll(sel)].map(b => b.dataset.v);
        V.screen = "settings";
        render();
        const set = tiles(".ring.edit .tile"),
          grid = tiles('.cgrid[data-kind="in"] .tile');
        V.screen = "home";
        V.ring = "out";
        render();
        const out = tiles("#ring .rt");
        V.ring = "in";
        render();
        const inn = tiles("#ring .rt");
        V.ring = "out";
        V.screen = was;
        render();
        return { set, grid, out, inn, at: S.settings.moreAt, cats: ids(S.cats).includes("__more") };
      });
    await page.evaluate(() => {
      seed({ screen: "settings" });
      setHome("out", ["groceries", "food", "transport", "housing", "bills", "shopping"]);
      setHome("in", ["income", "gift"]);
      commit();
    });
    let r = await now();
    ok(
      r.set[6] === "__more" && J(r.set) === J(r.out) && r.grid[2] === "__more" && !r.at,
      "More is in Settings' ring as on Home, last until it is moved " + J(r)
    );
    ok(
      (await page.getAttribute('.ring.edit [data-v="__more"]', "aria-label")) === "More, 5 categories",
      "TalkBack hears what it holds"
    );
    await drag('.ring.edit [data-v="__more"]', '.ring.edit [data-v="transport"]');
    r = await now();
    ok(
      r.out.indexOf("__more") === 2 && J(r.set) === J(r.out) && J(r.at) === '{"out":2}' && !r.cats,
      "held and dragged: Home has it there too, and it is still no category " + J(r)
    );
    ok(r.inn[2] === "__more", "Received's own More stays where it was " + J(r.inn));
    await drag('.cgrid[data-kind="in"] [data-v="__more"]', '.cgrid[data-kind="in"] [data-v="income"]');
    r = await now();
    ok(
      J(r.inn) === '["__more","income","gift"]' && r.at.out === 2,
      "Received's moves on its own " + J(r.inn) + J(r.at)
    );

    // dragging a category past it, a restart, a backup, nothing under More, more or fewer on Home
    const kept = r.out;
    await page.reload();
    await page.evaluate(() => {
      window.ids = l => l.map(c => c.id);
    });
    r = await now();
    ok(J(r.out) === J(kept) && r.inn[0] === "__more", "a restart keeps both " + J(r.at));
    r = await page.evaluate(() => {
      const m = at =>
        migrate({ ...JSON.parse(JSON.stringify(S)), settings: { ...S.settings, moreAt: at } }).settings.moreAt;
      return [{ out: 2, in: 0 }, { out: -1, in: 1.5 }, { out: "2" }, { out: 1, x: 3 }, [1], null, 5].map(m);
    });
    ok(
      J(r) === J([{ out: 2, in: 0 }, null, null, { out: 1 }, null, null, null]),
      "a broken place in a save is dropped, a good one kept " + J(r)
    );
    r = await page.evaluate(() => {
      const at = () => ids(ringCats("out")).indexOf("__more");
      S.settings.moreAt = { out: 5 };
      setHome("out", ["groceries", "food"]);
      const few = [at(), ringCats("out").length];
      setHome("out", ids(shownCats("out")));
      const none = at();
      return { few, none };
    });
    ok(J(r) === '{"few":[2,3],"none":-1}', "fewer on Home: last; nothing under More: no More " + J(r));

    // a tap on it: Inside More, of its own kind
    await page.evaluate(() => {
      V.screen = "settings";
      setHome("out", ["groceries", "food"]);
      setHome("in", ["income"]);
      commit();
    });
    for (const [sel, kind] of [
      [".ring.edit", "out"],
      ['.cgrid[data-kind="in"]', "in"],
    ]) {
      await page.click(sel + ' [data-v="__more"]');
      const k = await page.evaluate(() => [F && F.kind, F && F.ck]);
      ok(J(k) === J(["moref", kind]), "a tap on it opens Inside More: " + J(k));
      await page.evaluate(() => closeSheet());
      await page.waitForTimeout(350);
    }
    await ctx.close();
  }

  // ---- 4. Settings: Add beside each heading, a new category's own switch, and For Home
  {
    const { ctx, page } = await open();
    const start = (off = [], o = {}) =>
      page.evaluate(
        ([off, o]) => {
          seed({ screen: "settings", ...o });
          if (off.length)
            setHome(
              "out",
              ids(shownCats("out")).filter(id => !off.includes(id))
            );
          commit();
        },
        [off, o]
      );
    const snack = () => page.evaluate(() => $("#snack").textContent);
    const home = (kind = "out") => page.evaluate(k => ids(homeCats(k)), kind);
    const sw = () => page.evaluate(() => $('#sheet [data-act="cat-home"]').getAttribute("aria-checked"));
    const parts = () =>
      page.evaluate(() => ({
        ring: document.querySelectorAll("#app .ring.edit .tile").length,
        add: [...document.querySelectorAll("#app .catbar")].map(g =>
          [...g.children].map(b => [b.dataset.act, b.dataset.v, b.textContent, b.getAttribute("aria-label")])
        ),
        adds: document.querySelectorAll('#app [data-act="cat-new"]').length,
        choose: [...document.querySelectorAll('#app [data-act="home-choose"]')].map(b => [b.dataset.v, b.textContent]),
        grids: [...document.querySelectorAll("#app .cgrid")].map(g => [
          g.dataset.kind,
          [...g.querySelectorAll(".tile")].map(t => t.dataset.v),
        ]),
        hints: [...document.querySelectorAll("#app p.hint")].map(p => p.textContent),
      }));

    await start();
    let p = await parts();
    ok(
      p.ring === 12 && J(p.grids) === J([["in", ["income", "gift", "otherin", "__more"]]]),
      "nothing under More: Settings shows an empty More all the same " + J(p)
    );
    const LINES = [
      "Tap to edit, hold to move",
      "Tap “More” on the ring to choose or edit more categories",
      "Tap to edit, hold to move",
      "Tap “More” above to choose or edit more categories",
    ];
    ok(J(p.hints.slice(0, 4)) === J(LINES), "the ring's hint, and where the rest are, for both kinds " + J(p.hints));
    ok(
      J(p.add) ===
        J([
          [
            ["home-choose", "out", "For Home", null],
            ["cat-new", "out", "Add new", "Add new spending category"],
          ],
          [
            ["home-choose", "in", "For Home", null],
            ["cat-new", "in", "Add new", "Add new received category"],
          ],
        ]) && p.adds === 2,
      "For Home and Add new side by side, the same for both kinds " + J([p.add, p.adds])
    );

    // editing one has no switch: For Home and Inside More say where it is
    await page.click('#app [data-act="cat-edit"][data-v="fun"]');
    ok(!(await page.$('#sheet [data-act="cat-home"]')), "Edit: no Show on Home");
    await page.fill("#f-cname", "Games");
    await page.click('#sheet [data-act="cat-save"]');
    ok((await home()).includes("fun"), "saved, it stays on Home");
    await start(["fun"]);
    await page.evaluate(() => catForm("fun"));
    await page.click('#sheet [data-act="cat-save"]');
    ok(!(await home()).includes("fun"), "one under More, saved, stays under More");
    p = await parts();
    ok(
      p.ring === 11 && // ten and More
        p.choose.length === 2 &&
        J(p.grids.map(g => g[0])) === '["in"]' &&
        J(p.hints.slice(0, 4)) === J(LINES),
      "Settings: the ring with More instead of it, For Home, the line, no list of what is under More " + J(p)
    );

    // a new one from Settings: on Home, or under More with the switch off
    let r;
    const made = name => page.evaluate(n => S.cats.find(c => c.name === n), name);
    for (const kind of ["out", "in"]) {
      await start();
      await page.click('#app [data-act="cat-new"][data-v="' + kind + '"]');
      r = await page.evaluate(() => $("#sheet .setrow").textContent);
      ok(
        r === "Show on HomeOff: it goes under More" && (await sw()) === "true",
        "New " + kind + ": Show on Home, on " + J(r)
      );
      await page.fill("#f-cname", "Here");
      await page.click('#sheet [data-act="cat-save"]');
      r = await made("Here");
      ok(r.kind === kind && !("home" in r) && (await snack()).startsWith("Here added"), "left on: on Home " + J(r));
      await page.click('#app [data-act="cat-new"][data-v="' + kind + '"]');
      await page.click('#sheet [data-act="cat-home"]');
      ok((await sw()) === "false", "off");
      await page.fill("#f-cname", "There");
      await page.click('#sheet [data-act="cat-save"]');
      r = await made("There");
      ok(
        r.home === false && !r.hidden && (await snack()).startsWith("There added under More"),
        "off: under More " + J(r)
      );
      r = await page.evaluate(
        ([k, id]) => {
          moreSheet(k);
          return $('#sheet [data-act="more-pick"][data-v="' + id + '"]').getAttribute("aria-pressed");
        },
        [kind, r.id]
      );
      ok(r === "true", "… and ticked in Inside More");
    }
    await start([], { more: 13 });
    await page.click('#app [data-act="cat-new"][data-v="out"]');
    ok((await sw()) === "false", "with 24 on Home it starts off");
    await page.click('#sheet [data-act="cat-home"]');
    ok(
      (await sw()) === "false" && (await snack()) === "Home holds up to 24 categories",
      "and can't go on " + J(await snack())
    );
    await page.evaluate(() => (moreSheet("out"), homeNew()));
    ok(!(await page.$('#sheet [data-act="cat-home"]')), "added from Inside More: no switch, it goes under More");

    // For Home
    await start(["fun", "family"]);
    const sheet = () =>
      page.evaluate(() => ({
        title: $("#sheet h2").textContent,
        on: [...document.querySelectorAll('#sheet [data-act="home-pick"][aria-pressed="true"]')].map(b => b.dataset.v),
        off: [...document.querySelectorAll('#sheet [data-act="home-pick"][aria-pressed="false"]')].map(
          b => b.dataset.v
        ),
        ticks: document.querySelectorAll("#sheet .pickgrid .tk").length,
        seen: [...document.querySelectorAll("#sheet .pickgrid .tk")].filter(e => getComputedStyle(e).display !== "none")
          .length,
        done: $('#sheet [data-act="home-done"]').textContent,
      }));
    await page.click('#app [data-act="home-choose"]');
    let c = await sheet();
    ok(
      c.title === "Your everyday spending" &&
        c.on.length === 9 &&
        J(c.off) === '["fun","family"]' &&
        c.seen === 9 &&
        c.done === "Done · 9 on Home",
      "the chooser: every category, Home's ticked, the count " + J(c)
    );
    await page.click('#sheet [data-act="home-pick"][data-v="fun"]');
    await page.click('#sheet [data-act="home-pick"][data-v="food"]');
    await page.click('#sheet [data-act="home-pick"][data-v="bills"]');
    c = await sheet();
    ok(c.done === "Done · 8 on Home" && c.on.includes("fun") && !c.on.includes("food"), "ticks and the count follow");
    await page.click('#sheet [data-act="close"]');
    ok((await home()).length === 9 && (await home()).includes("food"), "✕ changes nothing");
    await page.click('#app [data-act="home-choose"]');
    await page.click('#sheet [data-act="home-pick"][data-v="food"]');
    await page.click('#sheet [data-act="home-new"]');
    await page.fill("#f-cname", "Vet");
    await page.click('#sheet [data-act="cat-save"]');
    c = await sheet();
    r = await page.evaluate(() => S.cats.find(c => c.name === "Vet").id);
    ok(
      c.on.includes(r) && !c.on.includes("food") && c.done === "Done · 9 on Home",
      "Add: back with the ticks as they were and the new one ticked " + J(c)
    );
    await page.click('#sheet [data-act="home-new"]');
    await page.click('#sheet [data-act="close"]');
    await page.waitForSelector("#sheet .pickgrid");
    ok((await sheet()).done === "Done · 9 on Home", "Add closed without saving: the ticks are still there");
    await page.click('#sheet [data-act="home-done"]');
    let h = await home();
    ok(h.length === 9 && h.includes(r) && !h.includes("food"), "Done: exactly those on Home " + J(h));
    await page.click('#snack [data-act="undo"]');
    h = await home();
    ok(h.includes("food"), "… with Undo");
    // the first and the last tick
    await start(["fun", "family"]);
    await page.evaluate(() => {
      homeSheet("out");
      document.querySelectorAll('#sheet [data-act="home-pick"][aria-pressed="true"]').forEach(b => b.click());
    });
    c = await sheet();
    ok(
      c.on.length === 1 && (await snack()) === "Keep at least one category on Home",
      "the last tick stays " + J([c.on, await snack()])
    );
    await start([], { more: 20 });
    await page.evaluate(() => {
      homeSheet("out");
      $('#sheet [data-act="home-pick"][aria-pressed="false"]').click();
    });
    c = await sheet();
    ok(
      c.on.length === 24 && c.off.length === 7 && (await snack()) === "Home holds up to 24 categories",
      "a 25th tick is refused " + J([c.on.length, c.off.length, await snack()])
    );
    await page.click('#sheet [data-act="home-new"]');
    await page.fill("#f-cname", "Vet");
    await page.click('#sheet [data-act="cat-save"]');
    c = await sheet();
    ok(c.on.length === 24 && c.off.length === 8, "one added while full isn't ticked " + J([c.on.length, c.off.length]));

    // Received the same, under its own grid
    await start();
    await page.evaluate(() => {
      setHome("in", ["income", "gift"]);
      commit();
    });
    p = await parts();
    ok(
      p.choose.length === 2 && J(p.grids) === J([["in", ["income", "gift", "__more"]]]),
      "Received: Home's grid and For Home " + J(p)
    );
    await page.click('#app [data-act="home-choose"][data-v="in"]');
    c = await sheet();
    ok(c.title === "Your usual income" && c.on.length === 2 && c.off.length === 1, "its chooser " + J(c));
    await ctx.close();
  }

  // ---- 5. a new notebook starts with rarer categories under More; an older one never gets them
  {
    const { ctx, page } = await open();
    let r = await page.evaluate(() => {
      S = blank();
      const now = ["out", "in"].map(k => [ids(homeCats(k)).length, ids(moreCats(k))]);
      const again = migrate(JSON.parse(JSON.stringify(blank())));
      return {
        now,
        same: JSON.stringify(again.cats) === JSON.stringify(blank().cats),
        marks: S.cats.every(c => ICONS[c.i] && c.c && !("retired" in c)),
        extra: S.cats.filter(c => c.name === "Charges" || c.id.startsWith("_")).length,
      };
    });
    ok(
      J(r.now) ===
        J([
          [11, RARE],
          [3, RARE_IN],
        ]),
      "new: 11 on Home and 8 under More, received 3 and 4 " + J(r.now)
    );
    ok(r.same && r.marks && !r.extra, "each with its emblem, kept as they are when read back, none called Charges");
    r = await page.evaluate(
      rare => {
        const old = blank();
        old.cats = old.cats.filter(c => c.home !== false);
        const v1 = { settings: { cur: "USD" }, accounts: [], cats: [{ id: "food", name: "Food", e: "x" }], txns: [] };
        const has = s => migrate(s).cats.filter(c => rare.includes(c.id)).length;
        const less = blank();
        less.cats = less.cats.filter(c => c.id !== "vet");
        return [has(old), has(v1), has({ ...v1, v: 5 }), migrate(less).cats.some(c => c.id === "vet")];
      },
      [...RARE, ...RARE_IN]
    );
    ok(J(r) === "[0,0,0,false]", "saves from 1.5.9, version 1 and 5 get none; a deleted one stays deleted " + J(r));
    await page.evaluate(() => {
      S = blank();
      S.settings.cur = "USD";
      S.accounts = [{ id: "b", name: "Bank", type: "bank", currency: "USD", opening: 9 }];
      S = migrate(S);
      commit();
      catForm("vet");
    });
    await page.click('#sheet [data-act="cat-save"]');
    r = await page.evaluate(() => S.cats.find(c => c.id === "vet").name);
    ok(r === "Vet", "saved untouched, it keeps its built-in name " + r);
    await page.evaluate(() => catForm("vet"));
    await page.click('#sheet [data-act="cat-del"]');
    await page.reload();
    r = await page.evaluate(() => [S.cats.some(c => c.id === "vet"), S.settings.goneCats]);
    ok(
      r[0] === false && J(r[1]) === '["vet"]',
      "deleted: gone after a restart, and remembered, so it isn't suggested " + J(r)
    );
    await ctx.close();
    const de = await open({ uiLang: "de" });
    r = await de.page.evaluate(() => {
      S = blank();
      S.cats.find(c => c.id === "taxes").name = "Finanzamt";
      return ["vet", "taxes", "refund"].map(id => catName(S.cats.find(c => c.id === id)));
    });
    ok(J(r) === '["Tierarzt","Finanzamt","Erstattung"]', "named in Tally's language, a renamed one as typed " + J(r));
    await de.ctx.close();
  }

  // ---- 6. Inside More: ticked = under More, unticked = shown nowhere, Home's in a part of their own
  {
    const { ctx, page } = await open();
    const more = () =>
      page.evaluate(() => {
        const g = [...document.querySelectorAll("#sheet .pickgrid")].map(x =>
          [...x.querySelectorAll('[data-act="more-pick"]')].map(b => [
            b.dataset.v,
            b.getAttribute("aria-pressed") === "true",
          ])
        );
        return {
          title: $("#sheet h2").textContent,
          top: g[0].map(x => x[0]),
          home: g[1].map(x => x[0]),
          on: g
            .flat()
            .filter(x => x[1])
            .map(x => x[0]),
          done: $('#sheet [data-act="home-done"]').textContent,
          add: !!$('#sheet .pickgrid [data-act="home-new"]'),
        };
      });
    const tick = (...l) =>
      page.evaluate(l => l.forEach(id => $('#sheet [data-act="more-pick"][data-v="' + id + '"]').click()), l);
    const done = () => page.click('#sheet [data-act="home-done"]');
    const snack = () => page.evaluate(() => $("#snack").textContent);
    const where = id =>
      page.evaluate(id => {
        const c = S.cats.find(c => c.id === id);
        return !c ? "none" : c.hidden ? "hidden" : c.home === false ? "more" : "home";
      }, id);
    const start = o =>
      page.evaluate(o => {
        seed({ screen: "settings", ...o });
        window.saved = JSON.stringify(S.cats);
      }, o || {});

    // an updated notebook: a hidden category, nothing under More
    await start({ cats: { family: { hidden: true }, gift: { hidden: true } }, txns: [{ cat: "family", amount: 7 }] });
    ok(
      await page.evaluate(() => !$('#app [data-act="cat-back"]') && !/bring back/.test($("#app").textContent)),
      "Settings has no list of hidden ones any more"
    );
    await page.click('#app .ring.edit [data-v="__more"]');
    let r = await more();
    ok(
      r.title === "Inside More" && r.done === "Done · 0 in More" && !r.on.length && r.add,
      "an updated notebook: nothing ticked " + J(r)
    );
    ok(J(r.top) === J(["family", ...RARE]), "its own hidden one first, then the rarer ones it never had " + J(r.top));
    ok(r.home.length === 10 && !r.home.includes("family"), "Home's in their own part " + J(r.home));
    ok(
      await page.evaluate(() => {
        const l = $("#sheet .pickgrid[aria-labelledby]");
        return (
          document.getElementById(l.getAttribute("aria-labelledby")).textContent === "On Home · tick to move to More"
        );
      }),
      "that part is named, to TalkBack too"
    );
    await done();
    ok(
      (await page.evaluate(() => JSON.stringify(S.cats) === window.saved)) && !/Undo/.test(await snack()),
      "Done with nothing changed stores nothing"
    );
    await page.click('#app .ring.edit [data-v="__more"]');
    await tick("family", "travel", "fun");
    r = await more();
    ok(
      r.done === "Done · 3 in More" && r.home.includes("fun"),
      "ticks count; a ticked one of Home's stays in its place " + J(r)
    );
    ok((await where("travel")) === "none" && (await where("fun")) === "home", "nothing changes before Done");
    await done();
    ok(
      (await where("family")) === "more" &&
        (await where("travel")) === "more" &&
        (await where("fun")) === "more" &&
        (await where("vet")) === "none",
      "Done: brought back, taken in, moved from Home; an unticked suggestion is not stored"
    );
    ok(
      await page.evaluate(
        () => S.txns.length === 1 && S.txns[0].cat === "family" && catName(cat("travel")) === "Travel"
      ),
      "its entries as they were, and the new one has its name"
    );
    ok(/Undo/.test(await snack()), "with Undo");
    await page.click('#snack [data-act="undo"]');
    ok(await page.evaluate(() => JSON.stringify(S.cats) === window.saved), "Undo puts every one back exactly");

    // unticked: shown nowhere, its entries stay
    await start({ cats: { fun: { home: false }, family: { home: false } }, txns: [{ cat: "fun", amount: 7 }] });
    await page.click('#app .ring.edit [data-v="__more"]');
    r = await more();
    ok(J(r.on) === '["family","fun"]' || J(r.on) === '["fun","family"]', "the ones under More are ticked " + J(r.on));
    await tick("fun");
    await done();
    r = await page.evaluate(() => {
      txSheet(null, "expense", MORE);
      const f = !!$('#sheet [data-act="f-cat"][data-v="fun"]');
      closeSheet();
      return [f, S.txns[0].cat];
    });
    ok(
      (await where("fun")) === "hidden" && J(r) === '[false,"fun"]',
      "unticked: out of the form, its entry stays " + J(r)
    );
    await page.evaluate(() => (save(), loadState()));
    ok((await where("fun")) === "hidden" && (await where("family")) === "more", "so after a restart");

    // the last one on Home stays there; 24 on Home is no limit here
    await start({});
    await page.evaluate(() => {
      setHome("in", ["income"]);
      commit();
    });
    await page.click('#app .cgrid[data-kind="in"] [data-v="__more"]');
    r = await more();
    ok(J(r.home) === '["income"]' && J(r.top) === J(["gift", "otherin", ...RARE_IN]), "Received the same " + J(r));
    await tick("income");
    r = await more();
    ok(
      !r.on.includes("income") && (await snack()) === "Keep at least one category on Home",
      "the last one on Home can't be ticked"
    );
    await page.click('#sheet [data-act="close"]');

    // Add: under More, ticked, the other ticks kept
    await start({});
    await page.click('#app .ring.edit [data-v="__more"]');
    await tick("fun");
    await page.click('#sheet [data-act="home-new"]');
    await page.fill("#f-cname", "Garden");
    await page.click('#sheet [data-act="cat-save"]');
    r = await more();
    const garden = await page.evaluate(() => S.cats.find(c => c.name === "Garden").id);
    ok(
      r.on.includes(garden) && r.on.includes("fun") && r.done === "Done · 2 in More",
      "Add: back, ticked, the others kept " + J(r)
    );
    await page.click('#sheet [data-act="home-new"]');
    await page.click('#sheet [data-act="close"]');
    await page.waitForSelector("#sheet .pickgrid");
    ok((await more()).done === "Done · 2 in More", "Add closed without saving: the ticks are still there");
    await done();
    ok((await where(garden)) === "more", "it is under More");

    // which of ours are suggested: not one it has, deleted, or has under the same name
    const offered = (kind = "out") => page.evaluate(k => rareFor(k).map(c => c.id), kind);
    await start({});
    ok(J(await offered()) === J(RARE) && J(await offered("in")) === J(RARE_IN), "all of them at first");
    await page.evaluate(() => {
      const add = (name, kind, o) =>
        S.cats.push({ id: "q" + S.cats.length, name, e: "", i: "label", c: "#2a78d6", kind, ...o });
      add("  TRAVEL ", "out");
      add("car   Repair", "out", { hidden: true });
      add("Trips", "out");
      add("Refund", "out");
      add("Vet", "in");
    });
    ok(
      J(await offered()) === J(RARE.filter(id => id !== "travel" && id !== "carrepair")) &&
        J(await offered("in")) === J(RARE_IN),
      "one with the same name, whatever its capitals and spaces, hidden too, of the same kind only " +
        J(await offered())
    );
    await page.evaluate(() => {
      const d = blank();
      d.settings.cur = "USD";
      d.settings.goneCats = ["vet"];
      d.cats = d.cats.filter(c => c.id !== "vet" && c.id !== "taxes");
      S = migrate(d);
    });
    ok(J(await offered()) === '["taxes"]', "one deleted isn't suggested again " + J(await offered()));
    await ctx.close();
    const de = await open({ uiLang: "de" });
    r = await de.page.evaluate(() => {
      seed();
      S.cats.push({ id: "q", name: "Tierarzt", e: "", i: "label", c: "#2a78d6", kind: "out" });
      S.cats.push({ id: "w", name: "Travel", e: "", i: "label", c: "#2a78d6", kind: "out" });
      return rareFor("out").map(c => c.id);
    });
    ok(!r.includes("vet") && !r.includes("travel"), "by its name in Tally's language and in English " + J(r));
    await de.ctx.close();
  }

  // ---- 6b. Inside More's pencil: the same ones to edit, move or delete, and back to the ticks
  {
    const { ctx, page } = await open();
    const start = (cats, o = {}) => page.evaluate(([c, o]) => seed({ screen: "settings", cats: c, ...o }), [cats, o]);
    const OFF = { home: false };
    const go = async () => {
      await page.click('#app .ring.edit [data-v="__more"]');
      await page.waitForTimeout(350);
    };
    const pen = () => page.click('#sheet [data-act="more-edit"]');
    const now = () =>
      page.evaluate(() => ({
        title: $("#sheet h2") && $("#sheet h2").textContent,
        hint: $("#sheet .hint") && $("#sheet .hint").textContent,
        pen: $('#sheet [data-act="more-edit"]') && $('#sheet [data-act="more-edit"]').getAttribute("aria-label"),
        tiles: [...document.querySelectorAll("#sheet .cgrid .tile")].map(b => b.dataset.v),
        faded: [...document.querySelectorAll("#sheet .cgrid .tile.off")].map(b => b.dataset.v),
        on: [...document.querySelectorAll('#sheet [data-act="more-pick"][aria-pressed="true"]')].map(b => b.dataset.v),
        done: !!$('#sheet [data-act="home-done"]'),
        more: ids(moreCats("out")),
        home: ids(homeCats("out")),
        hid: ids(S.cats.filter(c => c.hidden)),
      }));

    /* a notebook that deleted every rarer one: none is offered */
    const noRare = () => page.evaluate(() => ((S.settings.goneCats = RARE_CATS.map(c => c.id)), commit()));
    await start({});
    await noRare();
    await go();
    ok((await now()).pen === null, "all on Home and nothing offered: no pencil, as there is nothing to edit");
    await start({ family: OFF, fun: OFF, health: OFF, education: { hidden: true } });
    await go();
    let r = await now();
    ok(r.pen === "Edit" && r.done, "a pencil, called Edit " + J(r));
    await page.click('#sheet [data-act="more-pick"][data-v="health"]'); // unticked, not saved yet
    await pen();
    r = await now();
    ok(
      r.title === "Inside More" &&
        r.hint === "Tap to edit, hold to move" &&
        r.pen === "Done" &&
        !r.done &&
        !r.on.length,
      "the pencil turns it to editing " + J(r)
    );
    const rare = await page.evaluate(() => rareFor("out").map(c => c.id));
    ok(
      rare.length > 3 && J([...r.tiles].sort()) === J(["education", "family", "fun", "health", ...rare].sort()),
      "the same ones as before the pencil, hidden and offered ones too " + J(r.tiles)
    );
    ok(
      J([...r.faded].sort()) === J(["education", "health", ...rare].sort()),
      "those without a tick are faded " + J(r.faded)
    );
    ok(
      await page.evaluate(() => {
        const of = id => $('#sheet .cgrid [data-v="' + id + '"]'),
          look = id => getComputedStyle(of(id).querySelector(".ci"));
        return (
          +look("education").opacity < 0.6 &&
          /grayscale/.test(look("education").filter) &&
          look("fun").opacity === "1" &&
          getComputedStyle(of("education").querySelector(".cn")).opacity === "1" &&
          of("education").getAttribute("aria-label") === "Study, hidden" &&
          !of("fun").hasAttribute("aria-label")
        );
      }),
      "grey like on the page before, its name as clear as the others', and TalkBack hears it is hidden"
    );

    // rename one, closed or saved: back here
    await page.click('#sheet [data-act="cat-edit"][data-v="fun"]');
    await page.click('#sheet [data-act="close"]');
    await page.waitForSelector("#sheet .cgrid");
    await page.click('#sheet [data-act="cat-edit"][data-v="fun"]');
    await page.fill("#f-cname", "Games");
    await page.click('#sheet [data-act="cat-save"]');
    await page.waitForSelector("#sheet .cgrid");
    ok(/Games/.test(await page.textContent("#sheet .cgrid")), "renamed, and back in Inside More");

    // held and dragged
    const at = id =>
      page.evaluate(id => {
        const b = document.querySelector('#sheet .cgrid [data-v="' + id + '"]').getBoundingClientRect();
        return [b.left + b.width / 2, b.top + 25];
      }, id);
    r = await now();
    const from = r.tiles[3],
      to = r.tiles[0],
      home = r.home;
    await page.waitForTimeout(350);
    await page.mouse.move(...(await at(from)));
    await page.mouse.down();
    await page.waitForTimeout(450);
    await page.mouse.move(...(await at(to)), { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(250);
    r = await now();
    ok(
      r.tiles[0] === from && r.title === "Inside More",
      "held and moved: first now, the sheet still open " + J(r.tiles)
    );
    ok(
      J(await page.evaluate(l => ids(S.cats.filter(c => l.includes(c.id))), r.tiles)) ===
        J(r.tiles.filter(id => !rare.includes(id))) && J(r.home) === J(home),
      "kept in that order, Home's as it was, none of the offered ones taken"
    );

    // the tick taken off before is still off
    await page.evaluate(() => goBack());
    r = await now();
    ok(
      r.done && r.pen === "Edit" && J([...r.on].sort()) === '["family","fun"]',
      "Back: the ticks, as they were left " + J(r)
    );
    await page.click('#sheet [data-act="home-done"]');
    r = await now();
    ok(
      J([...r.more].sort()) === '["family","fun"]' && J([...r.hid].sort()) === '["education","health"]',
      "Done: only what was unticked goes " + J(r)
    );

    // a faded one stays faded in the hand: the lifted copy is outside the sheet
    for (const kind of ["out", "in"]) {
      await start({});
      const id = await page.evaluate(kind => {
        const c = S.cats.filter(c => c.kind === kind).pop();
        c.hidden = true;
        commit();
        moreSheet(kind);
        return c.id;
      }, kind);
      if (await page.$('#sheet [data-act="more-edit"]')) await pen();
      await page.waitForTimeout(350);
      const look = s =>
        page.evaluate(s => {
          const c = getComputedStyle($(s + " .ci"));
          return [c.filter, c.opacity];
        }, s);
      const still = await look('#sheet .cgrid [data-v="' + id + '"]'),
        [x, y] = await at(id);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.waitForTimeout(450);
      await page.mouse.move(x - 6, y - 14, { steps: 4 });
      const held = await look(".ghost");
      await page.mouse.up();
      await page.waitForSelector(".ghost", { state: "detached" });
      ok(
        /grayscale/.test(still[0]) && J(held) === J(still),
        kind + ": a faded one held stays faded " + J([still, held])
      );
    }

    // deleted, with Undo; the last one gone: the ticks again
    await start({ family: OFF });
    await noRare();
    await go();
    await pen();
    await page.click('#sheet [data-act="cat-edit"][data-v="family"]');
    await page.click('#sheet [data-act="cat-del"]');
    await page.waitForSelector("#sheet .pickgrid");
    r = await now();
    ok(!r.pen && !r.more.length && r.done && !r.on.length, "the last one deleted: nothing left to edit " + J(r));
    await page.click('#snack [data-act="undo"]');
    r = await now();
    ok(J(r.more) === '["family"]' && !r.title, "Undo brings it back, under More, in Settings " + J(r));

    // Add from here: saved under More, back to editing
    await go();
    await pen();
    await page.click('#sheet .cgrid [data-act="home-new"]');
    await page.fill("#f-cname", "Garden");
    await page.click('#sheet [data-act="cat-save"]');
    await page.waitForSelector("#sheet .cgrid");
    r = await now();
    ok(r.tiles.length === 2 && r.more.length === 2, "Add: under More, still editing " + J(r));

    // Received, all of its own on Home: the pencil is there too, for the ones offered
    const inn = () =>
      page.evaluate(() => ({
        pen: !!$('#sheet [data-act="more-edit"]'),
        tiles: [...document.querySelectorAll("#sheet .cgrid .tile")].map(b => b.dataset.v),
        faded: [...document.querySelectorAll("#sheet .cgrid .tile.off")].map(b => b.dataset.v),
        own: ids(S.cats.filter(c => c.kind === "in")),
        refund: S.cats.find(c => c.id === "refund") || null,
        offered: rareFor("in").map(c => c.id),
        more: ids(moreCats("in")),
      }));
    const goIn = async () => {
      await page.click('#app [data-kind="in"] [data-v="__more"]');
      await page.waitForTimeout(350);
    };
    await start({});
    const own = (await inn()).own;
    await goIn();
    r = await inn();
    ok(r.pen && r.offered.includes("refund"), "Received has the pencil too " + J(r));
    await page.click('#sheet [data-act="more-pick"][data-v="interest"]'); // ticked, not saved yet
    await pen();
    r = await inn();
    ok(
      J(r.tiles) === J(r.offered) && J(r.faded) === J(r.offered.filter(id => id !== "interest")),
      "the offered ones to edit, faded but for the ticked one " + J(r)
    );
    await page.click('#sheet [data-act="cat-edit"][data-v="interest"]');
    ok((await page.inputValue("#f-cname")) === "Interest", "one never taken opens in its form");
    await page.click('#sheet [data-act="close"]');
    await page.waitForSelector("#sheet .cgrid");
    r = await inn();
    ok(J(r.own) === J(own) && !r.faded.includes("interest"), "closed: nothing taken, its tick kept " + J(r));
    await page.click('#sheet [data-act="cat-edit"][data-v="refund"]');
    await page.fill("#f-cname", "Money back");
    await page.click('#sheet [data-act="cat-save"]');
    await page.waitForSelector("#sheet .cgrid");
    r = await inn();
    ok(
      r.refund &&
        r.refund.name === "Money back" &&
        r.refund.hidden === true &&
        !r.more.length &&
        r.faded.includes("refund") &&
        J([...r.tiles].sort()) === J([...r.offered, "refund"].sort()),
      "renamed: kept, still without a tick " + J(r)
    );
    await page.click('#snack [data-act="undo"]');
    r = await inn();
    ok(!r.refund && J(r.own) === J(own) && r.offered.includes("refund"), "Undo: offered as before " + J(r));
    await goIn();
    await pen();
    await page.click('#sheet [data-act="cat-edit"][data-v="refund"]');
    await page.click('#sheet [data-act="cat-del"]');
    await page.waitForSelector("#sheet .cgrid");
    r = await inn();
    ok(!r.tiles.includes("refund") && !r.offered.includes("refund"), "deleted: not offered any more " + J(r));
    await page.click('#snack [data-act="undo"]');
    ok((await inn()).offered.includes("refund"), "Undo offers it again");

    // one never taken, held and moved to the front: kept there, still hidden
    await goIn();
    await pen();
    r = await inn();
    const lastOne = r.tiles[r.tiles.length - 1],
      firstOne = r.tiles[0];
    await page.waitForTimeout(350);
    await page.mouse.move(...(await at(lastOne)));
    await page.mouse.down();
    await page.waitForTimeout(450);
    await page.mouse.move(...(await at(firstOne)), { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(250);
    await page.evaluate(() => goBack());
    await pen();
    r = await inn();
    ok(
      r.tiles[0] === lastOne && r.faded.includes(lastOne) && !r.more.length,
      "moved to the front, it stays there, without a tick " + J(r)
    );
    await ctx.close();
  }

  // ---- 7. what was spent in each one under More: its share, after its name, when the form opens from the More circle
  {
    const { ctx, page } = await open();
    const names = () =>
      page.evaluate(() =>
        Object.fromEntries(
          [...document.querySelectorAll('#f-catgrid [data-act="f-cat"]')].map(b => [b.dataset.v, b.textContent])
        )
      );
    await page.evaluate(() => {
      const off = Object.fromEntries(["fun", "family", "bills", "gift", "otherin"].map(id => [id, { home: false }]));
      seed({
        cats: off,
        txns: [
          { cat: "groceries", amount: 58, date: today() },
          { cat: "fun", amount: 30, date: today() },
          { cat: "family", amount: 11.8, date: today() },
          { cat: "bills", amount: 0.2, date: today() },
          { cat: "gift", type: "income", amount: 25, date: today() },
          { cat: "income", type: "income", amount: 75, date: today() },
          { cat: "fun", amount: 500, date: "2020-01-01" },
        ],
      });
    });
    await page.click('#app [data-act="add-more"]');
    let r = await names();
    ok(
      r.fun === "Fun 30%" && r.family === "Family 12%" && r.bills === "Bills 1%",
      "each one's share, as Home's circles say it " + J(r)
    );
    ok(
      (await page.evaluate(
        () =>
          $("#f-catgrid .cs").getBoundingClientRect().top <
          $("#f-catgrid .cs").parentElement.getBoundingClientRect().bottom - 8
      )) &&
        (await page.evaluate(() => {
          const [a, b] = ["fun", "family"].map(
            id => $('#f-catgrid [data-v="' + id + '"] .cn').getBoundingClientRect().height
          );
          return a < 22 && b < 22;
        })),
      "after the name, on its line"
    );
    await page.click('#sheet [data-act="f-catpage"][data-v="home"]');
    ok((await names()).groceries === "Groceries", "Home's page has none: the ring says those");
    await page.click('#sheet [data-act="f-catpage"][data-v="more"]');
    ok((await names()).fun === "Fun 30%", "back on More's page they are there");
    await page.evaluate(() => (closeSheet(), txSheet(null, "expense"), catPage("more")));
    ok((await names()).fun === "Fun", "the form opened with − has none");
    await page.evaluate(() => {
      closeSheet();
      V.ring = "in";
      render();
    });
    await page.click('#app [data-act="add-more"]');
    r = await names();
    ok(r.gift === "Gift 25%" && r.otherin === "Other", "Received the same; nothing received says nothing " + J(r));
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
