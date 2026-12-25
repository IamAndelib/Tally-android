// First use (#69): once a new notebook has its first account, two sheets ask what goes on Home (everyday spending, then
// usual income), with a small ring that follows the ticks. Closing one keeps the usual set; it is asked once.
const { chromium, appUrl, launchOptions, skipFirstUse } = require("./harness");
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
    return { ctx, page };
  };
  const look = page =>
    page.evaluate(() => {
      const s = $("#sheet"),
        q = sel => [...s.querySelectorAll(sel)];
      return {
        title: (s.querySelector("h2") || {}).textContent || "",
        step: (s.querySelector(".step") || {}).textContent || "",
        on: q('[data-act="home-pick"][aria-pressed="true"]').map(b => b.dataset.v),
        off: q('[data-act="home-pick"][aria-pressed="false"]').length,
        ring: q("#pickring .rt .cn").map(e => e.textContent),
        mid: (s.querySelector("#pickring .dcenter") || {}).textContent || "",
        btn: (s.querySelector('[data-act="home-done"]') || {}).textContent || "",
        snack: $("#snack").textContent,
      };
    });
  /* the welcome card's own way: currency, then the first account's form, saved */
  const first = async page => {
    await page.click('[data-act="acc-form"]');
    if (await page.$("#cur-q")) {
      await page.fill("#cur-q", "euro");
      await page.click('#curlist [data-v="EUR"]');
    }
    await page.fill("#f-name", "Bank");
    await page.fill("#f-open", "100");
    await page.click('#sheet [data-act="acc-save"]');
  };
  const home = page =>
    page.evaluate(() => ({
      sheet: $("#sheet").innerHTML !== "",
      screen: V.screen,
      side: V.ring,
      out: homeCats("out").map(c => c.id),
      inn: homeCats("in").map(c => c.id),
    }));
  const later = page => page.waitForTimeout(330); // sooner, a tap in the same place is the second of a double tap

  // ---- 1. the two steps
  {
    const { ctx, page } = await open();
    await first(page);
    let r = await look(page);
    ok(
      r.title === "Your everyday spending" && r.step === "1 of 2" && r.on.length === 11 && r.off === 8,
      "after the first account: everyday spending, the usual 11 ticked " + J(r)
    );
    ok(
      r.ring.length === 11 && r.mid === "11on Home" && r.btn === "Next" && !r.snack,
      "its ring, Next, no message on it"
    );
    ok(
      await page.evaluate(() => {
        const g = $("#pickring");
        return g.getAttribute("aria-hidden") === "true" && !g.querySelector("button,[data-act],[id]") && !RE;
      }),
      "the ring is a picture: nothing to tap, not read out"
    );
    await later(page);
    await page.click('#sheet [data-act="home-pick"][data-v="fun"]');
    await page.click('#sheet [data-act="home-pick"][data-v="vet"]');
    await page.click('#sheet [data-act="home-pick"][data-v="health"]');
    r = await look(page);
    ok(
      r.ring.length === 10 && r.ring.includes("Vet") && !r.ring.includes("Fun") && r.mid === "10on Home",
      "the ring follows each tick " + J(r.ring)
    );
    await page.click('#sheet [data-act="home-new"]');
    await page.fill("#f-cname", "Garden");
    await page.click('#sheet [data-act="cat-save"]');
    r = await look(page);
    ok(
      r.step === "1 of 2" && r.ring.includes("Garden") && r.mid === "11on Home",
      "Add: back on the step, ticked " + J(r)
    );
    await later(page);
    await page.click('#sheet [data-act="home-done"]');
    r = await look(page);
    ok(
      r.title === "Your usual income" &&
        r.step === "2 of 2" &&
        J(r.on) === '["income","gift","otherin"]' &&
        r.off === 4,
      "Next: usual income " + J(r)
    );
    ok(r.btn === "Done" && r.mid === "3on Home", "Done at the end");
    await later(page);
    await page.click('#sheet [data-act="home-pick"][data-v="freelance"]');
    await page.click('#sheet [data-act="home-pick"][data-v="gift"]');
    await page.click('#sheet [data-act="home-done"]');
    const h = await home(page);
    ok(
      !h.sheet &&
        h.screen === "home" &&
        h.side === "out" &&
        h.out.length === 11 &&
        h.out.includes("vet") &&
        !h.out.includes("fun") &&
        J(h.inn) === '["income","otherin","freelance"]',
      "Home, on Spent, with exactly those " + J(h)
    );
    ok(
      (await page.evaluate(() => $("#ring .dcenter").textContent)) !== "" &&
        (await page.evaluate(() => HOME_RING[0].length)) === 12,
      "and Home's own ring is drawn from them (11 and More)"
    );
    // asked once
    await page.reload();
    ok(!(await home(page)).sheet, "not again after a restart");
    await page.evaluate(() => accForm());
    await page.fill("#f-name", "Cash");
    await page.click('#sheet [data-act="acc-save"]');
    r = await look(page);
    ok(!r.title && r.snack.startsWith("Cash added"), "a second account: only its message " + J(r.snack));
    await page.evaluate(() => {
      S.accounts = [];
      commit();
      accForm();
    });
    await page.fill("#f-name", "Again");
    await page.click('#sheet [data-act="acc-save"]');
    ok(!(await look(page)).title, "nor when the only account was deleted and another is added");
    // all data deleted: a new notebook
    await page.evaluate(() => wipeNow());
    await first(page);
    ok((await look(page)).step === "1 of 2", "after Delete all data it is asked again");
    await ctx.close();
  }

  // ---- 2. closed on the way
  {
    const { ctx, page } = await open();
    const usual = await page.evaluate(() => homeCats("out").map(c => c.id));
    await first(page);
    await later(page);
    await page.click('#sheet [data-act="home-pick"][data-v="fun"]');
    await page.click('#sheet [data-act="close"]');
    await page.waitForTimeout(50);
    let h = await home(page);
    ok(!h.sheet && J(h.out) === J(usual) && h.inn.length === 3, "✕ on the first: the usual set " + J(h));
    await page.evaluate(() => wipeNow());
    await first(page);
    await later(page);
    await page.click('#sheet [data-act="home-pick"][data-v="fun"]');
    await page.click('#sheet [data-act="home-done"]');
    await later(page);
    await page.click('#sheet [data-act="home-pick"][data-v="gift"]');
    await page.evaluate(() => goBack());
    await page.waitForTimeout(50);
    h = await home(page);
    ok(
      !h.sheet && !h.out.includes("fun") && h.out.length === 10 && h.inn.length === 3,
      "Back on the second: the first's picks stay, the usual income " + J(h)
    );
    await ctx.close();
  }

  // ---- 3. where it doesn't belong
  {
    const { ctx, page } = await open();
    await page.evaluate(() => {
      S.settings.cur = "USD";
      S.accounts = [{ id: "o", name: "Old", type: "bank", currency: "USD", opening: 1, archived: true }];
      commit();
      accForm();
    });
    await page.fill("#f-name", "New");
    await page.click('#sheet [data-act="acc-save"]');
    ok(!(await look(page)).title, "not with an archived account: the notebook isn't new");
    await page.evaluate(() => {
      wipeNow();
      hideSnack();
      S.settings.cur = "USD";
      txSheet(null, "expense", "food");
    });
    await page.fill("#f-name", "Wallet");
    await page.click('#sheet [data-act="acc-save"]');
    let r = await look(page);
    ok(r.title === "Spending", "made for an entry that waits: the entry's form opens " + J(r));
    await page.evaluate(() => closeSheet());
    r = await page.evaluate(() => {
      const d = blank();
      d.settings.homeAsked = "yes";
      const bad = migrate(d).settings.homeAsked;
      d.settings.homeAsked = true;
      return [bad, migrate(d).settings.homeAsked];
    });
    ok(J(r) === "[null,true]", "kept only as true " + J(r));
    await page.evaluate(() => wipeNow());
    await first(page);
    await skipFirstUse(page);
    r = await home(page);
    ok(!r.sheet && r.out.length === 11, "(the suites' own way past it)");
    await ctx.close();
  }

  // ---- 4. the ring's size: 300 under seven and above sixteen circles, else 240, within the sheet
  for (const w of [320, 360, 412]) {
    const { ctx, page } = await open({ viewport: { width: w, height: 760 } });
    await first(page);
    const r = await page.evaluate(() => {
      for (let i = 0; i < 12; i++)
        S.cats.push({ id: "z" + i, name: "Z" + i, e: "", i: "label", c: "#2a78d6", kind: "out" });
      const out = [];
      for (const n of [1, 3, 6, 7, 11, 16, 17, 24]) {
        homeSheet("out", {
          step: 1,
          on: shownCats("out")
            .slice(0, n)
            .map(c => c.id),
        });
        const g = $("#pickring .ring").getBoundingClientRect(),
          p = $("#sheet .p").getBoundingClientRect(),
          c = [...document.querySelectorAll("#pickring .ci")].map(e => e.getBoundingClientRect());
        const apart = c.every((a, i) =>
          c.every((b, j) => i === j || Math.hypot(a.x - b.x, a.y - b.y) >= (a.width + b.width) / 2)
        );
        out.push([n, c.length, Math.round(g.width), g.left >= p.left && g.right <= p.right && apart]);
      }
      return out;
    });
    const wide = Math.min(300, w - 40);
    ok(
      r.every(([n, c, gw, fine]) => c === n && fine && gw === (n < 7 || n > 16 ? wide : 240)),
      w + " px wide: each count in its size, no two circles touching " + J(r)
    );
    await ctx.close();
  }

  // ---- a phone held sideways: there are categories to tick in view, not only the picture of the ring
  {
    const { ctx, page } = await open({ viewport: { width: 740, height: 360 }, screen: { width: 740, height: 360 } });
    const r = await page.evaluate(() => {
      const d = blank();
      d.settings.cur = "USD";
      d.accounts = [{ id: "b", name: "Bank", type: "bank", currency: "USD", opening: 1 }];
      S = migrate(d);
      commit();
      firstUse();
      const foot = $("#sheet .hfs-foot").getBoundingClientRect().top;
      return [...document.querySelectorAll('#sheet [data-act="home-pick"]')].filter(
        b => b.getBoundingClientRect().bottom <= foot
      ).length;
    });
    ok(r >= 4, "sideways: a row of categories is in view " + r);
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
