const { chromium, appUrl, launchOptions, outDir, skipFirstUse } = require("./harness");
const OUT = outDir("01-core-flows");
const URL = appUrl;
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};

(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: "en-CA",
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("dialog", d => d.accept());
  await page.goto(URL);
  const act = (a, v) => page.click(v === undefined ? `[data-act="${a}"]` : `[data-act="${a}"][data-v="${v}"]`);
  // after a tap in a sheet (it may close it): a tap where it was, sooner than 300 ms, counts as a double tap
  const sact = (a, v) =>
    page
      .click(`#sheet [data-act="${a}"]` + (v === undefined ? "" : `[data-v="${v}"]`))
      .then(() => page.waitForTimeout(300));
  const state = () => page.evaluate(() => JSON.parse(localStorage.getItem("tally:v1")));
  const bal = () =>
    page.evaluate(() => {
      const S = JSON.parse(localStorage.getItem("tally:v1"));
      const b = {};
      S.accounts.forEach(a => (b[a.name] = +a.opening || 0));
      const n = id => S.accounts.find(a => a.id === id).name;
      S.txns.forEach(t => {
        if (t.type === "expense") b[n(t.account)] -= t.amount;
        else if (t.type === "income" || t.type === "adjust") b[n(t.account)] += t.amount;
        else if (t.type === "transfer") {
          b[n(t.account)] -= t.amount;
          b[n(t.to)] += t.toAmount != null ? t.toAmount : t.amount;
        }
      });
      for (const k in b) b[k] = Math.round(b[k] * 100) / 100;
      return b;
    });
  const tagSheet = () =>
    page.evaluate(() => {
      document.querySelector("#sheet .p").dataset.k = "1";
    });
  const sameSheet = () => page.evaluate(() => !!document.querySelector('#sheet .p[data-k="1"]'));
  /* what was typed has been searched; and a tap where the last one was, sooner than 300 ms, counts as a double tap */
  const settle = () => page.waitForTimeout(330);

  // ---- accounts, using the new currency picker for bKash
  async function addAccount(name, type, cur, open) {
    await page.fill("#f-name", name);
    await sact("f-type", type);
    if (cur) {
      await sact("pick-acccur");
      await page.fill("#cur-q", cur.q);
      await settle();
      ok(await page.isVisible(`#curlist [data-v="${cur.code}"]`), `search "${cur.q}" finds ${cur.code}`);
      await page.click(`#curlist [data-v="${cur.code}"]`);
      ok(
        (await page.isVisible("#f-name")) && (await page.textContent("#f-cur")).includes(cur.code),
        "account form still open with " + cur.code
      );
    }
    await page.fill("#f-open", String(open));
    await sact("acc-save");
  }
  // a new notebook starts by choosing its currency on the welcome card
  ok((await page.textContent(".welcome .fieldbtn")).includes("Pick your currency"), "welcome asks for a currency");
  await act("pick-maincur");
  await page.fill("#cur-q", "canad");
  await settle();
  await page.click('#curlist [data-v="CAD"]');
  ok((await state()).settings.cur === "CAD", "chosen currency becomes the main one");
  ok((await page.textContent(".welcome .fieldbtn")).includes("CAD"), "welcome shows the chosen currency");
  await act("acc-form");
  await addAccount("Bank", "bank", null, 500);
  await skipFirstUse(page);
  if (await page.$('[data-act="check-ok"]')) await act("check-ok"); // the balance card, once its time has come
  await page.click(".acc.add");
  await addAccount("Wallet", "cash", null, 40);
  await page.click(".acc.add");
  await addAccount("bKash", "wallet", { q: "taka", code: "BDT" }, 2000);
  let S = await state();
  ok(S.accounts.map(a => a.currency).join() === "CAD,CAD,BDT", "currencies saved " + S.accounts.map(a => a.currency));

  // ---- 1. Transfer button
  const xf = await page.$(".fab.xfer");
  ok((await xf.textContent()).trim() === "Transfer", "button says Transfer");
  const [bb, ib] = await page.evaluate(() => {
    const b = document.querySelector(".fab.xfer"),
      i = b.querySelector(".ic");
    const r = b.getBoundingClientRect(),
      s = i.getBoundingClientRect();
    return [r.left + r.width / 2, s.left + s.width / 2];
  });
  ok(Math.abs(bb - ib) < 1.5, "transfer icon centred (" + bb.toFixed(1) + " vs " + ib.toFixed(1) + ")");

  // ---- 4. quick add does not rebuild; minus opens grid in same sheet
  await act("add-out");
  ok((await page.isVisible("#f-catgrid")) && !(await page.isVisible("#f-catchip")), "minus opens category grid");
  await tagSheet();
  await page.fill("#f-amt", "10+2.5");
  await sact("f-cat", "food");
  ok(
    !(await page.isVisible("#f-catgrid")) && (await page.textContent("#f-catchip")).includes("Eating out"),
    "picking collapses grid to chip"
  );
  await sact("f-showcats");
  await sact("f-cat", "shopping");
  await sact("f-showcats");
  await sact("f-cat", "groceries");
  await sact("f-acc", S.accounts[1].id);
  await sact("f-acc", S.accounts[0].id);
  ok(await sameSheet(), "sheet not rebuilt while cycling categories/accounts");
  ok((await page.inputValue("#f-amt")) === "10+2.5", "typed amount kept");
  await sact("tx-save");
  ok((await bal()).Bank === 487.5, "Bank 487.50 after groceries");
  // save requires category
  await act("add-out");
  await page.fill("#f-amt", "5");
  await sact("tx-save");
  ok(await page.isVisible("#f-catgrid"), "save blocked without category");
  await sact("close");
  // income sheet cycling
  await act("add-in");
  await tagSheet();
  /* Received opens as Spent does: its categories to pick from, none picked, under its own question */
  ok(
    (await page.isVisible("#f-catgrid")) &&
      !(await page.isVisible("#f-catrow")) &&
      !(await page.$('#f-catgrid [aria-pressed="true"]')) &&
      (await page.textContent("#f-catlbl")).trim() === "What was it?",
    "Received opens on its category grid with nothing picked"
  );
  await page.fill("#f-amt", "5");
  await sact("tx-save");
  ok(await page.isVisible("#f-catgrid"), "Received: save blocked without category");
  await sact("f-cat", "gift");
  await sact("f-showcats");
  await sact("f-cat", "income");
  ok(await sameSheet(), "income sheet not rebuilt");
  await page.fill("#f-amt", "100");
  await sact("tx-save");

  // ---- transfer sheet: no rebuild, received field, fee
  await act("tr-new");
  await tagSheet();
  await page.fill("#f-amt", "60");
  await sact("tr-to", S.accounts[2].id);
  ok(await page.isVisible("#f-toamt"), "received field shows for CAD→BDT");
  /* the swap icon midway between the From chips and the To label's letters (their line box leaves a fifth above) */
  const sw = await page.evaluate(() => {
    const g = document.querySelector('#sheet [data-act="tr-swap"] svg').getBoundingClientRect(),
      from = Math.max(
        ...[...document.querySelectorAll('#sheet [data-act="tr-from"], #sheet [data-act="tr-from-new"]')].map(
          c => c.getBoundingClientRect().bottom
        )
      ),
      r = document.createRange();
    r.selectNodeContents(document.querySelectorAll("#sheet .lbl")[1]);
    const t = r.getBoundingClientRect(),
      mid = g.top + g.height / 2;
    return [mid - from, t.top + t.height * 0.2 - mid];
  });
  ok(Math.abs(sw[0] - sw[1]) <= 2, "the swap icon sits midway between From and To " + JSON.stringify(sw));
  await sact("tr-swap");
  await sact("tr-swap");
  await sact("tr-to", S.accounts[1].id);
  ok(!(await page.isVisible("#f-toamt")), "received field hidden for CAD→CAD");
  await sact("addon-add", "xcharge");
  ok(await page.isVisible("#f-charge"), "transfer charge field shown");
  ok(await sameSheet(), "transfer sheet not rebuilt");
  await page.fill("#f-charge", "2");
  ok((await page.textContent("#sheet .aocard .aoprev")).includes("62.00"), "preview includes the transfer charge");
  await sact("tr-save");
  let b = await bal();
  ok(b.Bank === 525.5 && b.Wallet === 100, "after transfer+fee " + JSON.stringify(b));
  ok((await page.textContent("#snack")).includes("Transferred"), "snackbar says Transferred");
  await act("tr-new");
  await sact("tr-to", S.accounts[2].id);
  await page.fill("#f-amt", "10");
  await sact("tr-save");
  ok(await page.isVisible("#f-toamt"), "cross-currency blocked without received");
  await page.fill("#f-toamt", "850");
  await sact("tr-save");
  b = await bal();
  ok(b.bKash === 2850 && b.Bank === 515.5, "bKash 2850 " + JSON.stringify(b));
  // eating out and transport entries so the donut has 3 categories (the transfer's fee is spending in Charges, no tile)
  await act("add-cat", "food");
  await page.fill("#f-amt", "8");
  await sact("tx-save");
  await act("add-cat", "transport");
  await page.fill("#f-amt", "3");
  await sact("tx-save");
  ok(
    !(await page.$('#ring [data-v="fees"]')) && (await page.textContent("#ring .dcenter")).includes("25.5"),
    "a new notebook has no Fees tile; the transfer's fee is in the ring's figure: 12.50 + 8 + 3 + 2 " +
      (await page.textContent("#ring .dcenter"))
  );

  // ---- leader lines: one per spent category, start on the donut rim, end near the icon, never cross
  await settle();
  const geo = await page.evaluate(() => {
    const ring = document.getElementById("ring"),
      rr = ring.getBoundingClientRect(),
      dn = ring.querySelector(".donut").getBoundingClientRect();
    const cx = dn.left + dn.width / 2 - rr.left,
      cy = dn.top + dn.height / 2 - rr.top,
      R = dn.width * 0.46;
    const lines = [...ring.querySelectorAll(".leaders line")].map(l =>
      ["x1", "y1", "x2", "y2"].map(k => +l.getAttribute(k))
    );
    const tiles = [...ring.querySelectorAll(".cat")]
      .filter(b => b.querySelector(".cp").textContent)
      .map(b => {
        const r = b.getBoundingClientRect();
        return {
          l: r.left - rr.left,
          r: r.right - rr.left,
          t: r.top - rr.top,
          b: r.bottom - rr.top,
          c: b.className,
          st: b.style.top,
          v: b.dataset.v,
          tr: getComputedStyle(b).transform,
        };
      });
    return { cx, cy, R, lines, tiles };
  });
  ok(
    geo.lines.length === geo.tiles.length && geo.tiles.length >= 3,
    `one leader per spent category (${geo.lines.length}/${geo.tiles.length})`
  );
  ok(
    geo.lines.every(([x1, y1]) => Math.abs(Math.hypot(x1 - geo.cx, y1 - geo.cy) - geo.R - 1) < 8),
    "every line starts on the donut rim"
  );
  ok(
    geo.lines.every(([x1, y1, x2, y2]) => {
      const dx = x2 - x1,
        dy = y2 - y1,
        k = Math.max(0, Math.min(1, ((geo.cx - x1) * dx + (geo.cy - y1) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(x1 + dx * k - geo.cx, y1 + dy * k - geo.cy) > geo.R - 1;
    }),
    "no line runs under the donut, over another slice"
  );
  if (
    !geo.lines.every(([, , x2, y2]) =>
      geo.tiles.some(t => x2 >= t.l - 6 && x2 <= t.r + 6 && y2 >= t.t - 6 && y2 <= t.b + 6)
    )
  )
    console.log("DBG", JSON.stringify(geo));
  ok(
    geo.lines.every(([, , x2, y2]) =>
      geo.tiles.some(t => x2 >= t.l - 6 && x2 <= t.r + 6 && y2 >= t.t - 6 && y2 <= t.b + 6)
    ),
    "every line ends at its tile"
  );
  const cross = (p, q) => {
    const [a, b, c, d] = p,
      [e, f, g, h] = q;
    const o = (x1, y1, x2, y2, x3, y3) => Math.sign((x2 - x1) * (y3 - y1) - (y2 - y1) * (x3 - x1));
    return o(a, b, c, d, e, f) * o(a, b, c, d, g, h) < 0 && o(e, f, g, h, a, b) * o(e, f, g, h, c, d) < 0;
  };
  let crossings = 0;
  geo.lines.forEach((p, i) =>
    geo.lines.forEach((q, j) => {
      if (i < j && cross(p, q)) crossings++;
    })
  );
  ok(crossings === 0, "no leader lines cross (" + crossings + ")");
  await page.screenshot({ path: OUT + "/home.png" });

  // ---- period dialog: Day / Range / Month, round highlights
  await act("period-open");
  ok(
    (await page.isVisible('[data-act="pd-tab"][data-v="range"]')) &&
      !(await page.isVisible('[data-act="pd-tab"][data-v="week"]')),
    "Range tab replaces Week"
  );
  const circ = await page.evaluate(() =>
    [...document.querySelectorAll("#pd .dd.now, #pd .dd.sel")].map(b => {
      const s = getComputedStyle(b, "::after");
      return [s.width, s.height];
    })
  );
  ok(
    circ.length && circ.every(([w, h]) => w === h && w === "40px"),
    "selected/today highlight is a 40px circle " + JSON.stringify(circ)
  );
  const thisMonth = await page.evaluate(() => {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
  });
  const prevMonth = await page.evaluate(() => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - 1);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
  });
  ok(await page.isDisabled('[data-act="pd-mon"][data-v="1"]'), "next month disabled");
  ok(
    await page.evaluate(() => [...document.querySelectorAll('[data-act="pd-day"]')].some(b => b.disabled)),
    "future days disabled"
  );
  await act("pd-day", thisMonth + "-10");
  ok((await page.textContent(".plabel")).includes("10"), "day picked: " + (await page.textContent(".plabel")));
  // range by mouse drag 3rd → 12th
  await act("period-open");
  await act("pd-tab", "range");
  const c3 = await (await page.$(`#pd [data-v="${thisMonth}-03"]`)).boundingBox(),
    c12 = await (await page.$(`#pd [data-v="${thisMonth}-12"]`)).boundingBox();
  await page.mouse.move(c3.x + c3.width / 2, c3.y + c3.height / 2);
  await page.mouse.down();
  await page.mouse.move(c12.x + c12.width / 2, c12.y + c12.height / 2, { steps: 10 });
  const midDrag = await page.evaluate(() => [
    document.querySelectorAll("#pd .dd.in").length,
    !!document.querySelector("#pd .dd.rs"),
    !!document.querySelector("#pd .dd.re"),
  ]);
  await page.screenshot({ path: OUT + "/range-drag.png" });
  await page.mouse.up();
  await settle();
  ok(midDrag[0] === 8 && midDrag[1] && midDrag[2], "band painted live while dragging " + midDrag);
  let rl = await page.textContent(".plabel");
  ok(/^Jun 3\s*–\s*12$/.test(rl.trim()), "drag picked range: " + rl);
  await act("prev");
  rl = await page.textContent(".plabel");
  ok(/^May 24\s*–\s*Jun 2$/.test(rl.trim()), "‹ shifts by the range length: " + rl);
  // tap start, change month, tap end
  await act("period-open");
  await act("pd-tab", "range");
  await act("pd-mon", "-1");
  await act("pd-rday", prevMonth + "-28");
  ok((await page.textContent("#pd-hint")).includes("end"), "hint asks for the end day");
  await act("pd-mon", "1");
  await act("pd-rday", thisMonth + "-02");
  rl = await page.textContent(".plabel");
  ok(/^May 28\s*–\s*Jun 2$/.test(rl.trim()), "tap-tap across months: " + rl);
  await act("period-open");
  await act("pd-tab", "month");
  await page.screenshot({ path: OUT + "/period-month.png" });
  await act("pd-month", prevMonth);
  const ml = await page.textContent(".plabel");
  ok(ml.trim().length > 2 && !/–/.test(ml), "month picked: " + ml);
  await act("period-open");
  await act("pd-tab", "day");
  await act("pd-today");
  ok((await page.textContent(".plabel")).startsWith("Today"), "back on Today");
  await act("period-open");
  await page.waitForTimeout(250);
  await page.screenshot({ path: OUT + "/period-day.png" });
  await act("pd-close");

  // ---- 2. history multi-select
  await act("go", "history");
  S = await state();
  const tr = S.txns.find(t => t.type === "transfer" && t.feeId);
  const food = S.txns.find(t => t.cat === "food");
  const gift = S.txns.find(t => t.type === "income");
  const before = S.txns.length;
  // long-press with mouse (same code path as touch)
  const row = await page.$(`[data-act="row-open"][data-v="${tr.id}"]`);
  const rb = await row.boundingBox();
  await page.mouse.move(rb.x + 60, rb.y + 20);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.up();
  await settle();
  ok(
    (await page.isVisible('[data-act="sel-del"]')) && !(await page.isVisible("#sheet .p")),
    "long-press enters selection without opening the entry"
  );
  await act("sel-toggle", food.id);
  await act("sel-toggle", gift.id);
  ok(
    (await page.getAttribute(".appbar h1", "aria-label")) === "3 selected" &&
      (await page.textContent(".appbar h1")) === "3",
    "3 selected: the bar shows the count, TalkBack reads “3 selected”"
  );
  await page.screenshot({ path: OUT + "/history-select.png" });
  await act("sel-del");
  await page.click("#pop .cd-destroy"); // Delete
  await page.waitForTimeout(350);
  S = await state();
  ok(S.txns.length === before - 4 && !S.txns.some(t => t.id === tr.feeId), "deleted 3 + linked fee");
  await act("undo");
  S = await state();
  ok(S.txns.length === before, "undo restored all");
  // select button + select all + cancel
  await act("sel-start");
  await page.waitForTimeout(330); // sooner, a tap where the last one was is the second of a double tap
  await act("sel-all");
  ok(
    (await page.evaluate(() => document.querySelectorAll(".tx.on").length)) === before - 1, // the fee is no row
    "select all selects the month"
  );
  await act("sel-cancel");
  await page.waitForTimeout(330);
  ok(!(await page.isVisible('[data-act="sel-del"]')), "cancel leaves selection");

  // ---- settings: spending categories laid out like home
  await act("home");
  /* with one under More, which is then a circle on both */
  await page.evaluate(() => {
    S.cats = S.cats.filter(c => c.home !== false || c.id === "vet");
    commit();
  });
  /* the same categories in the same directions from the middle; the size may differ (Home's is smaller on a short phone) */
  const around = sel =>
    page.evaluate(sel => {
      const mid = e => [e.offsetLeft + e.offsetWidth / 2, e.offsetTop + e.offsetHeight / 2],
        all = [...document.querySelectorAll(sel)],
        c = mid(all[0].closest(".ring").querySelector(".dwrap"));
      return all.map(b => {
        const [x, y] = mid(b);
        return [b.dataset.v, Math.atan2(y - c[1], x - c[0])];
      });
    }, sel);
  const homePos = await around("#ring .cat");
  await act("go", "settings");
  const setPos = await around(".ring.edit .tile");
  ok(
    homePos.length > 10 &&
      homePos.length === setPos.length &&
      homePos.every(([id, a], i) => id === setPos[i][0] && Math.abs(Math.sin((a - setPos[i][1]) / 2)) < 0.03),
    "settings preview matches home positions"
  );
  const orderBefore = (await state()).cats.filter(c => c.kind === "out" && !c.hidden).map(c => c.id);
  // the ring sits below Theme / Feel / currency / reminders: bring it mid-screen, away from the drag's edge scrolling
  await page.evaluate(() => document.querySelector(".ring.edit").scrollIntoView({ block: "center" }));
  const t1 = await (await page.$(`.ring.edit [data-v="${orderBefore[0]}"]`)).boundingBox();
  const t4 = await (await page.$(`.ring.edit [data-v="${orderBefore[3]}"]`)).boundingBox();
  await page.mouse.move(t1.x + t1.width / 2, t1.y + t1.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(500);
  await page.mouse.move(t1.x + 30, t1.y + 30, { steps: 3 });
  await page.mouse.move(t4.x + t4.width / 2, t4.y + t4.height / 2, { steps: 8 });
  await page.waitForTimeout(250);
  await page.screenshot({ path: OUT + "/settings-drag.png" });
  await page.mouse.up();
  await settle();
  const orderAfter = (await state()).cats.filter(c => c.kind === "out" && !c.hidden).map(c => c.id);
  ok(orderAfter[3] === orderBefore[0] && orderAfter[0] === orderBefore[1], "drag reordered: " + orderAfter.slice(0, 4));
  ok(!(await page.isVisible("#sheet .p")), "drag did not open the edit sheet");
  // add spending category
  await act("cat-new", "out");
  await page.fill("#f-cname", "Coffee");
  await sact("f-icon");
  await page.click('[data-act="ic-emoji"]');
  await page.fill("#ic-emo", "☕");
  await page.click('[data-act="ic-emo-ok"]');
  await sact("f-col", "#a646c9");
  await sact("cat-save");
  S = await state();
  const cof = S.cats.find(c => c.name === "Coffee");
  ok(cof && cof.kind === "out" && cof.e === "☕" && !cof.i && cof.c === "#a646c9", "custom spending category added");
  ok(
    (await page.evaluate(() => document.querySelectorAll(".ring.edit .tile").length)) === 13,
    "preview re-laid out with 13 circles (the 11 built in, no Fees since data v8, Coffee, and More)"
  );
  await act("cat-new", "in");
  await page.fill("#f-cname", "Tutoring");
  await sact("cat-save");
  S = await state();
  ok(S.cats.find(c => c.name === "Tutoring").kind === "in", "money-in category added");
  // Delete on an unused custom one deletes it (more in 55-categories.js)
  await act("cat-edit", cof.id);
  await sact("cat-del");
  S = await state();
  ok(!S.cats.some(c => c.name === "Coffee"), "unused custom deleted");
  await page.screenshot({ path: OUT + "/settings.png", fullPage: true });
  // main currency via picker
  await act("pick-maincur");
  await page.fill("#cur-q", "euro");
  await settle();
  await page.screenshot({ path: OUT + "/currency.png" });
  await page.click('#curlist [data-v="EUR"]');
  S = await state();
  ok(S.settings.cur === "EUR", "main currency EUR");
  await act("pick-maincur");
  await settle();
  await page.click('#curlist [data-v="CAD"]');
  // home ring order follows settings
  await act("home");
  const ringOrder = await page.evaluate(() =>
    [...document.querySelectorAll("#ring .cat")].map(b => b.dataset.v).slice(0, 4)
  );
  ok(ringOrder[3] === orderBefore[0], "home ring follows new order " + ringOrder);

  // ---- screenshots in dark
  await act("go", "settings");
  await act("theme", "dark");
  await act("home");
  await settle();
  await page.screenshot({ path: OUT + "/home-dark.png" });
  await act("add-out");
  await page.waitForTimeout(300);
  await page.screenshot({ path: OUT + "/quickadd-dark.png" });
  await sact("close");
  await act("period-open");
  await page.screenshot({ path: OUT + "/period-dark.png" });
  await act("pd-close");
  await act("go", "settings");
  await act("theme", "system");
  await act("home");
  await act("add-out");
  await page.waitForTimeout(300);
  await page.screenshot({ path: OUT + "/quickadd.png" });
  await sact("close");
  await act("tr-new");
  await page.waitForTimeout(300);
  await page.screenshot({ path: OUT + "/transfer.png" });
  await sact("close");

  // ---- layout sweep: n categories always fill the ring with no gaps or overlaps
  for (const n of [1, 2, 3, 5, 8, 9, 10, 12, 13, 16, 20, 24]) {
    await page.evaluate(n => {
      const S = JSON.parse(localStorage.getItem("tally:v1"));
      const ins = S.cats.filter(c => c.kind === "in"),
        outs = Array.from({ length: n }, (_, i) => ({
          id: "x" + i,
          name: "Cat " + i,
          e: "🏷️",
          c: "#4C9F8A",
          kind: "out",
        }));
      S.cats = outs.concat(
        S.cats.filter(c => c.kind === "out" && !c.id.startsWith("x")).map(c => Object.assign(c, { hidden: true })),
        ins
      );
      localStorage.setItem("tally:v1", JSON.stringify(S));
    }, n);
    await page.reload();
    await settle();
    const g = await page.evaluate(() => {
      const ring = document.getElementById("ring"),
        rr = ring.getBoundingClientRect(),
        dn = ring.querySelector(".dwrap").getBoundingClientRect();
      const box = r => [r.left, r.top, r.right, r.bottom];
      const tiles = [...ring.querySelectorAll(".cat")];
      /* a full ring may leave names out (they show whole or not at all) */
      const names = tiles.map(b => b.querySelector(".cn")).filter(Boolean);
      const labels = names.map(n => {
        const rg = document.createRange();
        rg.selectNodeContents(n);
        return box(rg.getBoundingClientRect());
      });
      const cut = names.filter(n => n.scrollHeight > n.offsetHeight + 1).length;
      return {
        rr: box(rr),
        dn: box(dn),
        dcx: dn.left + dn.width / 2,
        dcy: dn.top + dn.height / 2,
        dR: dn.width / 2,
        t: tiles.map(b => box(b.getBoundingClientRect())),
        ci: tiles.map(b => box(b.querySelector(".ci").getBoundingClientRect())),
        labels,
        cut,
        over: document.documentElement.scrollWidth > innerWidth,
      };
    });
    const inside = g.t.every(
      r => r[0] >= g.rr[0] - 0.5 && r[2] <= g.rr[2] + 0.5 && r[1] >= g.rr[1] - 0.5 && r[3] <= g.rr[3] + 0.5
    );
    const ov = (a, b) => a[0] < b[2] - 0.5 && b[0] < a[2] - 0.5 && a[1] < b[3] - 0.5 && b[1] < a[3] - 0.5;
    const cen = r => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2],
      dia = r => r[2] - r[0];
    let iconHits = 0,
      labelHits = 0;
    g.ci.forEach((a, i) =>
      g.ci.forEach((b, j) => {
        if (i < j && Math.hypot(cen(a)[0] - cen(b)[0], cen(a)[1] - cen(b)[1]) < dia(a) + 2) iconHits++;
      })
    );
    g.labels.forEach((a, i) =>
      g.labels.forEach((b, j) => {
        if (i < j && ov(a, b)) labelHits++;
      })
    );
    const onDonut = g.ci.filter(c => Math.hypot(cen(c)[0] - g.dcx, cen(c)[1] - g.dcy) < g.dR + dia(c) / 2).length;
    const gaps = g.t.map((r, i) => {
      const q = g.t[(i + 1) % g.t.length];
      return Math.hypot(cen(r)[0] - cen(q)[0], cen(r)[1] - cen(q)[1]);
    });
    /* three sit in the top corners and at the bottom middle (ringLayout), so their gaps differ */
    const even = n < 4 || Math.max(...gaps) / Math.min(...gaps) < 1.12;
    ok(
      g.t.length === n && inside && !iconHits && !labelHits && !g.cut && !onDonut && even && !g.over,
      `n=${n}: tiles=${g.t.length} inside=${inside} iconHits=${iconHits} labelHits=${labelHits} cut=${g.cut} names=${g.labels.length} onDonut=${onDonut} spacing=${(Math.max(...gaps) / Math.min(...gaps)).toFixed(2)} icon=${dia(g.ci[0]).toFixed(0)}px`
    );
    if ([5, 9, 12, 16, 24].includes(n)) await page.screenshot({ path: OUT + `/home-n${n}.png` });
  }

  ok(errors.length === 0, "no page errors " + JSON.stringify(errors));
  ok(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), "no horizontal overflow");
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exitCode = fails ? 1 : 0;
})().catch(e => {
  console.error(e);
  process.exit(1);
});
