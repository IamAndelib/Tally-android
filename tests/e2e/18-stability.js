// Stability pass for 1.1.1: loan draws deleted one at a time, Save with the calculator still open, a calculator left
// behind by a closed sheet, backups from elsewhere, and the smaller guards (fee, CSV, history filter, restore).
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
const OUT = outDir("18-stability");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const today = () => {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
};
const ago = n => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
};

(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({
    viewport: { width: 393, height: 852 },
    deviceScaleFactor: 2,
    locale: "en-CA",
  });
  await ctx.addInitScript(() => {
    window.__saved = [];
    window.Android = {
      setReminders() {},
      requestNotifications() {},
      takeActions() {
        return "[]";
      },
      getColors() {
        return null;
      },
      setBars() {},
      saveFile(name, mime, text) {
        window.__saved.push({ name, text });
      },
      haptic(kind, level) {
        (window.__haptics = window.__haptics || []).push(kind);
        (window.__hlevels = window.__hlevels || []).push(level);
        window.__hlevel = level;
      },
    };
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const act = (a, v) => page.click(v === undefined ? `[data-act="${a}"]` : `[data-act="${a}"][data-v="${v}"]`);
  const settle = () => page.waitForTimeout(150);
  const state = () => page.evaluate(() => JSON.parse(localStorage.getItem("tally:v1")));
  const snackText = () => page.textContent("#snack");
  const seed = async o => {
    await page.evaluate(s => localStorage.setItem("tally:v1", s), JSON.stringify(o));
    await page.reload();
    await settle();
  };
  const keys = async list => {
    for (const k of list) await page.click(`.calc:not([hidden]) [data-act="calc-key"][data-v="${k}"]`);
  };
  const bank = { id: "a", name: "Bank", type: "bank", currency: "CAD", opening: 1000 };
  const cash = { id: "c", name: "Cash", type: "cash", currency: "CAD", opening: 500 };

  await page.goto(appUrl);

  // ---- 1. evalAmt: calculator expressions and limits
  const ev = await page.evaluate(() =>
    ["12−3", "12×3", "100÷4", "1,234.5", "12,5", "5+2", "9".repeat(400), "9000000000000", "abc", "12×3abc", "12+"].map(
      evalAmt
    )
  );
  ok(
    JSON.stringify(ev) === JSON.stringify([9, 36, 25, 1234.5, 12.5, 7, null, null, null, null, null]),
    "evalAmt reads calculator expressions and refuses runaway numbers: " + JSON.stringify(ev)
  );

  // ---- 2. Save with the keypad still open
  await seed({ v: 6, settings: { cur: "CAD" }, accounts: [bank], txns: [], loans: [], assets: [] });
  await page.click("#ring .cat");
  await settle();
  await act("calc-toggle");
  await keys(["1", "2", "×", "3"]);
  await act("tx-save");
  await settle();
  let S = await state();
  ok(S.txns.length === 1 && S.txns[0].amount === 36, "12×3 with the keypad open saves 36: " + JSON.stringify(S.txns));
  await page.click("#ring .cat");
  await settle();
  await act("calc-toggle");
  await keys(["5", "0", "−", "5"]);
  await act("tx-save");
  await settle();
  S = await state();
  ok(S.txns.length === 2 && S.txns.some(t => t.amount === 45), "50−5 saves 45");
  ok(!(await page.evaluate(() => CALC && CALC.inp && CALC.inp.isConnected)), "no live calculator left after saving");

  // ---- 3. a calculator left behind by a closed sheet
  await page.click("#ring .cat");
  await settle();
  await act("calc-toggle");
  await keys(["5", "×", "4"]);
  await page.evaluate(() => closeSheet()); // what tapping the dimmed background does
  await page.click("#ring .cat");
  await settle();
  const back = await page.evaluate(() => [tallyBack(), !!$("#sheet").innerHTML, CALC]);
  ok(
    back[0] === true && back[1] === false && back[2] === null,
    "back after that closes the new sheet: " + JSON.stringify(back)
  );
  await page.click("#ring .cat");
  await settle();
  ok((await page.inputValue("#f-amt")) === "", "and the new form's amount is untouched");
  await act("calc-toggle");
  await keys(["−", "×"]);
  ok((await page.evaluate(() => CALC.expr)) === "−", "a lone leading − can't become ×");
  await page.evaluate(() => closeSheet());

  // ---- 4. loan draws: delete one, the loan stays
  const loanState = () => ({
    v: 6,
    settings: { cur: "CAD" },
    accounts: [bank, cash],
    txns: [
      {
        id: "d1",
        ts: 1,
        date: ago(5),
        type: "loan",
        dir: "out",
        loan: "L",
        principal: true,
        amount: 100,
        account: "a",
        note: "",
      },
      {
        id: "d2",
        ts: 2,
        date: ago(2),
        type: "loan",
        dir: "out",
        loan: "L",
        principal: true,
        amount: 50,
        account: "c",
        note: "",
      },
      { id: "p1", ts: 3, date: ago(1), type: "loan", dir: "in", loan: "L", amount: 30, account: "a", note: "" },
    ],
    loans: [{ id: "L", kind: "lend", person: "Sam", account: "c", date: ago(5), note: "", status: "open" }],
    assets: [],
  });
  await seed(loanState());
  await act("go", "history");
  await settle();
  await act("sel-start");
  await act("sel-toggle", "d2");
  await act("sel-del");
  await page.click("#pop .cd-destroy"); // Delete
  await page.waitForTimeout(350);
  await settle();
  S = await state();
  ok(
    S.loans.length === 1 && S.txns.map(t => t.id).join() === "d1,p1",
    "History: deleting one of two draws keeps the loan, the other draw and the payment: " + S.txns.map(t => t.id)
  );
  ok(S.loans[0].account === "a", "the loan now follows its remaining draw's account: " + S.loans[0].account);
  await act("undo");
  await settle();
  S = await state();
  ok(S.txns.length === 3 && S.loans[0].account === "c", "Undo brings the draw and the account back");
  await act("sel-start");
  await act("sel-toggle", "d1");
  await act("sel-toggle", "d2");
  await act("sel-del");
  await page.click("#pop .cd-destroy"); // Delete
  await page.waitForTimeout(350);
  await settle();
  S = await state();
  ok(S.loans.length === 0 && S.txns.length === 0, "deleting every draw removes the loan and its payment");

  // loan sheet: Delete on a draw relinks too
  await seed(loanState());
  await page.evaluate(() => {
    loanOpen("L");
    deleteLoanEntry("d2");
  });
  await settle();
  await page.click("#pop .cd-destroy"); // it asks first (Delete / Archive instead / Cancel)
  await settle();
  S = await state();
  ok(S.loans[0].account === "a" && S.txns.length === 2, "loan sheet Delete on a draw relinks the loan");
  await page.evaluate(() => deleteLoanEntry("d1"));
  await settle();
  const only = await page.evaluate(() => $("#pop .dlg-t").textContent);
  await page.click("#pop .cd-out"); // Cancel
  await settle();
  S = await state();
  ok(
    S.txns.some(t => t.id === "d1") && /^Delete .*\?$/.test(only),
    "the loan's only draw on its sheet asks first (the whole loan would go), and Cancel keeps it: " + only
  );

  // ---- 5. editing a draw or payment can't overpay; a valid edit relinks
  const paidMore = loanState();
  paidMore.txns[2].amount = 120;
  await seed(paidMore);
  await page.evaluate(() => {
    loanOpen("L");
    loanDrawEdit("p1");
  });
  await settle();
  await page.fill("#ed-amt", "200");
  await act("loandraw-save");
  await settle();
  S = await state();
  ok(S.txns.find(t => t.id === "p1").amount === 120, "a payment can't be raised past what's left");
  ok((await snackText()).includes("150"), "the snack says how much it can be: " + (await snackText()));
  await page.evaluate(() => {
    closeSheet();
    loanOpen("L");
    loanDrawEdit("d1");
  });
  await settle();
  await page.fill("#ed-amt", "1");
  await act("loandraw-save");
  await settle();
  S = await state();
  ok(
    S.txns.find(t => t.id === "d1").amount === 100 && (await snackText()).includes("120"),
    "a draw can't be lowered below what's been paid: " + (await snackText())
  );
  await page.evaluate(() => {
    closeSheet();
    loanOpen("L");
    loanDrawEdit("d2");
  });
  await settle();
  await page.click('#sheet2 [data-act="ed-acc"][data-v="a"]');
  await act("loandraw-save");
  await settle();
  S = await state();
  ok(S.loans[0].account === "a", "moving the newest draw to Bank moves the loan's account too");

  // ---- 6. a loan whose account was deleted survives a restart
  const lost = loanState();
  lost.loans[0].account = "gone";
  await seed(lost);
  S = await page.evaluate(() => S);
  ok(S.loans.length === 1 && S.loans[0].account === "c", "loan with a missing account is repaired, not dropped");

  // ---- 7. a crafted backup: ids, currency, colours, numbers and settings are checked
  await seed({
    v: 6,
    settings: { cur: "<b>", theme: "neon", remind: { daily: false, time: "99:99" }, lastAcc: 'x"y' },
    accounts: [
      { id: 'x"y', name: "Odd", type: "toString", currency: '<b class="inj">X</b>', opening: 100, c: "red;x" },
    ],
    cats: [{ id: '"><b class="inj">', name: "Weird", kind: "out", c: "url(x)", i: "constructor" }],
    txns: [
      {
        id: "t<1>",
        ts: 1,
        date: today(),
        type: "expense",
        amount: 30,
        account: 'x"y',
        cat: '"><b class="inj">',
        note: "",
      },
    ],
    loans: [],
    assets: [{ id: "s'1", name: "Gold", value: "1e999", currency: "zz", c: "#12345g" }],
  });
  S = await page.evaluate(() => S);
  const a0 = S.accounts[0];
  ok(/^[A-Za-z0-9-]+$/.test(a0.id) && S.txns[0].account === a0.id, "unsafe ids are replaced, the same everywhere");
  ok(S.settings.lastAcc === a0.id, "settings follow the replaced id");
  ok(
    S.cats.some(c => c.id === S.txns[0].cat && c.name === "Weird"),
    "the entry keeps its category"
  );
  ok(
    a0.currency === "USD" && S.settings.cur === "USD" && S.assets[0].currency === "USD",
    "bad currencies fall back to USD"
  );
  ok(
    a0.type === "bank" && a0.c === "" && S.cats.find(c => c.name === "Weird").c === "#9AA3B2",
    "type and colours fall back"
  );
  ok(S.cats.find(c => c.name === "Weird").i === "" && S.assets[0].value === 0, "icon and Infinity value fall back");
  ok(
    S.settings.theme === "system" && S.settings.remind.time === "21:00" && S.settings.remind.daily === false,
    "theme and reminder time fall back, the off switch is kept"
  );
  await act("go", "history");
  await settle();
  ok((await page.$$(".inj")).length === 0, "nothing from the file turns into page elements");
  ok((await page.textContent("#app")).includes("Weird"), "the entry shows in History");
  const bal = await page.evaluate(() => balances()[S.accounts[0].id]);
  ok(bal === 70, "balance still adds up: " + bal);

  // ---- 8. transfer charge that isn't a number
  await seed({ v: 6, settings: { cur: "CAD" }, accounts: [bank, cash], txns: [], loans: [], assets: [] });
  await act("tr-new");
  await settle();
  await page.fill("#f-amt", "20");
  await act("addon-add", "xcharge");
  await page.fill("#f-charge", "5+");
  await act("tr-save");
  await settle();
  S = await state();
  ok(
    S.txns.length === 0 && (await snackText()).includes("charge"),
    "a charge that isn't a number is refused, nothing saved"
  );
  await page.fill("#f-charge", "2");
  await act("tr-save");
  await settle();
  S = await state();
  ok(S.txns.length === 2 && S.txns.some(t => t.feeOf), "with a real fee it saves the transfer and its fee");

  // ---- 9. CSV: text that a spreadsheet would run as a formula
  await seed({
    v: 6,
    settings: { cur: "CAD" },
    accounts: [bank],
    txns: [{ id: "t1", ts: 1, date: today(), type: "expense", amount: 5, account: "a", cat: "food", note: "=1+1" }],
    loans: [],
    assets: [],
  });
  await page.evaluate(() => exportCsv());
  const csv = await page.evaluate(() => window.__saved.pop().text);
  ok(csv.includes(`"'=1+1"`) && !csv.includes(`"=1+1"`), "CSV note =1+1 is exported as '=1+1");

  // ---- 10. History filter on an account that's gone
  await seed({
    v: 6,
    settings: { cur: "CAD" },
    accounts: [bank, cash],
    txns: [{ id: "t1", ts: 1, date: today(), type: "expense", amount: 5, account: "a", cat: "food", note: "" }],
    loans: [],
    assets: [],
  });
  await page.evaluate(() => {
    openHistory({ acc: "c" });
    S.accounts = S.accounts.filter(x => x.id !== "c");
    render();
  });
  ok(
    (await page.evaluate(() => HF.acc)) === "" && (await page.$$('#app [data-act="row-open"]')).length === 1,
    "a filter on a deleted account is dropped"
  );

  // ---- 11. restore: a file that can't be read
  await page.evaluate(() => restoreFile({ files: [{ text: () => Promise.reject(new Error("io")) }], value: "x" }));
  await settle();
  ok((await snackText()).includes("Couldn't read that file"), "a file that can't be read says so");

  // ---- 12. Today in the Day | Range | Month picker always means today, even from the Month tab
  await seed({
    v: 6,
    settings: { cur: "CAD" },
    accounts: [bank],
    txns: [{ id: "e1", ts: 1, date: ago(2), type: "expense", amount: 1, account: bank.id, cat: "groceries" }], // History has its period chip once there is an entry
    loans: [],
    assets: [],
  });
  const lastMonth = ago(40).slice(0, 7);
  await act("period-open");
  await act("pd-tab", "month");
  await act("pd-month", lastMonth);
  await act("period-open");
  await act("pd-tab", "month");
  await act("pd-today");
  let pv = await page.evaluate(() => [V.period, V.anchor, $(".plabel").textContent.trim()]);
  ok(pv[0] === "day" && pv[1] === today() && pv[2].startsWith("Today"), "Home: Month tab → Today shows today: " + pv);
  await act("go", "history");
  await settle();
  await act("hp-open");
  await act("pd-tab", "month");
  await act("pd-today");
  pv = await page.evaluate(() => [HP.period, HP.anchor]);
  ok(pv[0] === "day" && pv[1] === today(), "History: Month tab → Today shows today: " + pv);

  // ---- 13. Settings ring arranger: follows the tile's angle, shifts the short way round, glides into place
  await seed({ v: 6, settings: { cur: "CAD" }, accounts: [bank], txns: [], loans: [], assets: [] });
  await act("go", "settings");
  await settle();
  const outOrder = () => page.evaluate(() => S.cats.filter(c => c.kind === "out" && !c.hidden).map(c => c.id));
  const box = async id => (await page.$(`.ring.edit .tile[data-v="${id}"]`)).boundingBox();
  // keep the ring mid-screen, away from the edges where a drag scrolls the page
  const midRing = () => page.evaluate(() => document.querySelector(".ring.edit").scrollIntoView({ block: "center" }));
  const ringDrag = async (id, grab, to) => {
    const b = await box(id),
      gx = b.x + b.width * grab,
      gy = b.y + b.height * grab;
    await page.mouse.move(gx, gy);
    await page.mouse.down();
    await page.waitForTimeout(450);
    await page.mouse.move(gx + 4, gy + 4, { steps: 2 });
    await page.mouse.move(to.x + (gx - b.x - b.width / 2), to.y + (gy - b.y - b.height / 2), { steps: 12 });
    await page.waitForTimeout(250);
    await page.mouse.up();
    await page.waitForTimeout(350);
  };
  const centre = async id => {
    const b = await box(id);
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  let o0 = await outOrder();
  const n = o0.length;
  await midRing();
  // first slot (just left of 12 o'clock) onto the last one (just right of it): only those two trade places
  await ringDrag(o0[0], 0.5, await centre(o0[n - 1]));
  let o1 = await outOrder();
  ok(
    o1[0] === o0[n - 1] && o1[n - 1] === o0[0] && o1.slice(1, n - 1).join() === o0.slice(1, n - 1).join(),
    "across the top: only the two neighbours trade places, the rest stay: " + o1.join(",")
  );
  // grabbed near its corner, the tile lands where the tile is, not where the finger is
  o0 = o1;
  await midRing();
  await ringDrag(o0[1], 0.15, await centre(o0[3]));
  o1 = await outOrder();
  ok(o1[3] === o0[1] && o1[1] === o0[2] && o1[2] === o0[3], "grabbed off-centre it still lands on the slot under it");
  // let go over the middle of the donut: nothing moves
  o0 = o1;
  await midRing();
  const ring = await (await page.$(".ring.edit .dwrap")).boundingBox();
  await ringDrag(o0[5], 0.5, { x: ring.x + ring.width / 2, y: ring.y + ring.height / 2 });
  const o2 = await outOrder();
  ok(o2.join() === o0.join(), "dropped over the middle: order unchanged: " + o0.join(",") + " → " + o2.join(","));
  ok(!(await page.$(".ghost")) && !(await page.$(".ring.edit .placeholder")), "the lifted tile settled and is gone");

  // ---- 14. touch feedback: the category icon pops and glows (no squircle), system haptics, icon-only drag ghost
  await seed({ v: 6, settings: { cur: "CAD" }, accounts: [bank], txns: [], loans: [], assets: [] });
  const tb = await (await page.$("#ring .cat")).boundingBox();
  await page.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(200);
  const fb = await page.evaluate(() => {
    const b = document.querySelector("#ring .cat.pressed"),
      ci = b && b.querySelector(".ci");
    return (
      b && {
        layer: getComputedStyle(b, "::before").opacity,
        scale: getComputedStyle(ci).transform,
        glow: getComputedStyle(ci).boxShadow,
      }
    );
  });
  ok(
    fb && fb.layer === "0" && fb.scale.startsWith("matrix(1.14") && fb.glow !== "none",
    "pressed category: no squircle, icon pops and glows " + JSON.stringify(fb)
  );
  await page.mouse.up();
  await settle();
  ok(
    (await page.evaluate(() => window.__haptics || [])).includes("tap"),
    "tapping a category clicks the phone's haptics"
  );
  await page.evaluate(() => closeSheet());
  await act("go", "settings");
  await settle();
  await page.evaluate(() => document.querySelector(".ring.edit").scrollIntoView({ block: "center" }));
  const sb = await (await page.$(".ring.edit .tile")).boundingBox();
  await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(450);
  await page.mouse.move(sb.x + sb.width / 2 + 20, sb.y + sb.height / 2 + 20, { steps: 3 });
  const gh = await page.evaluate(() => {
    const g = document.querySelector(".ghost"),
      ci = g && g.querySelector(".ci");
    return (
      g && {
        bg: getComputedStyle(g).backgroundColor,
        scale: getComputedStyle(ci).transform,
        glow: getComputedStyle(ci).boxShadow,
      }
    );
  });
  await page.screenshot({ path: OUT + "/drag-icon.png" });
  await page.mouse.up();
  await page.waitForTimeout(350);
  ok(
    gh && gh.bg === "rgba(0, 0, 0, 0)" && gh.scale.startsWith("matrix(1.14") && gh.glow === "none",
    "dragging lifts just the slightly enlarged icon: no card, no glow " + JSON.stringify(gh)
  );
  // holding a Settings tile: enlarged, no glow
  const st = await (await page.$(".ring.edit .tile")).boundingBox();
  await page.mouse.move(st.x + st.width / 2, st.y + st.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(150);
  const held = await page.evaluate(() => {
    const ci = document.querySelector(".ring.edit .cat.pressed .ci");
    return ci && { scale: getComputedStyle(ci).transform, glow: getComputedStyle(ci).boxShadow };
  });
  await page.mouse.up();
  await settle();
  ok(
    held && held.scale.startsWith("matrix(1.14") && held.glow === "none",
    "holding a category in Settings: enlarged, no glow " + JSON.stringify(held)
  );
  await page.evaluate(() => closeSheet());
  ok((await page.evaluate(() => window.__haptics)).includes("long"), "picking a category up gives a long-press haptic");

  // ---- 15. a haptic click on every tap, and the Settings switch that turns them all off
  await seed({ v: 6, settings: { cur: "CAD" }, accounts: [bank, cash], txns: [], loans: [], assets: [] });
  await page.evaluate(() => (window.__haptics = []));
  await act("tr-new");
  await settle();
  ok((await page.evaluate(() => window.__haptics)).includes("tap"), "tapping Home's Transfer button clicks");
  await page.evaluate(() => closeSheet());
  await act("go", "settings");
  await settle();
  await act("haptics");
  await settle();
  ok((await state()).settings.haptics === false, "the Vibration on tap switch turns haptics off (saved)");
  await page.evaluate(() => (window.__haptics = []));
  await act("theme", "dark");
  await act("theme", "system");
  ok((await page.evaluate(() => window.__haptics)).length === 0, "with it off, taps don't vibrate");
  await act("haptics");
  await settle();
  ok(
    (await state()).settings.haptics === true && (await page.evaluate(() => window.__haptics)).length === 1,
    "turning it back on clicks once"
  );

  // ---- 16. History: swipe sideways between account filters (All → Bank → Cash and back)
  await seed({
    v: 6,
    settings: { cur: "CAD" },
    accounts: [bank, cash],
    txns: [
      { id: "t1", ts: 1, date: today(), type: "expense", amount: 5, account: "a", cat: "food", note: "" },
      { id: "t2", ts: 2, date: today(), type: "expense", amount: 7, account: "c", cat: "food", note: "" },
    ],
    loans: [],
    assets: [],
  });
  const tctx = await browser.newContext({ viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true });
  const tp = await tctx.newPage();
  await tp.goto(appUrl);
  await tp.evaluate(
    s => localStorage.setItem("tally:v1", s),
    await page.evaluate(() => localStorage.getItem("tally:v1"))
  );
  await tp.reload();
  await tp.evaluate(() => {
    openHistory({ acc: "" });
  });
  const tcdp = await tctx.newCDPSession(tp);
  const T = (type, x, y) =>
    tcdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const swipe = async (x0, y0, dx, dy = 0) => {
    await T("touchStart", x0, y0);
    await T("touchMove", x0 + dx / 2, y0 + dy / 2);
    await T("touchMove", x0 + dx, y0 + dy);
    await T("touchEnd");
    await tp.waitForTimeout(200);
  };
  const filt = () => tp.evaluate(() => JSON.stringify(HF) + JSON.stringify(HP));
  const before = await filt();
  const list = await (await tp.$("#app .list")).boundingBox();
  const lx = list.x + list.width / 2,
    ly = list.y + 30;
  await swipe(lx + 60, ly, -120);
  ok((await filt()) === before, "a swipe left in History changes nothing (accounts are a filter now)");
  await swipe(lx - 60, ly, 120);
  ok((await filt()) === before, "a swipe right changes nothing either (no period stepping)");
  await swipe(lx - 60, ly, 40, 120);
  ok((await filt()) === before, "a mostly vertical swipe changes nothing");
  await tctx.close();

  // ---- 17. round 26: label room under a selected category, donut centre modes, haptic strength, About, symbols
  await seed({
    v: 6,
    settings: { cur: "CAD" },
    accounts: [bank],
    txns: [
      { id: "e1", ts: 1, date: today(), type: "expense", amount: 30, account: "a", cat: "food", note: "" },
      { id: "i1", ts: 2, date: today(), type: "income", amount: 50, account: "a", cat: "income", note: "" },
    ],
    loans: [],
    assets: [],
  });
  await page.evaluate(() => {
    txSheet(null, "income", "income"); // Salary picked, so its ring shows
    $("#f-catchip").click(); // the grid opens from the chip, as on Spent
  });
  await settle();
  const room = await page.evaluate(() => {
    const b = document.querySelector('.catgrid .cat[aria-pressed="true"]') || document.querySelector(".catgrid .cat");
    return {
      gap: parseFloat(getComputedStyle(b).rowGap),
      ringBottom: b.querySelector(".ci").getBoundingClientRect().bottom + 5,
      labelTop: b.querySelector(".cn").getBoundingClientRect().top,
    };
  });
  ok(room.gap >= 8 && room.ringBottom < room.labelTop, "the selected ring clears its label " + JSON.stringify(room));
  await page.evaluate(() => closeSheet());
  const middle = () =>
    page.evaluate(() => ({
      s: [...document.querySelectorAll("#ring .dcenter .s, #ring .dcenter .g")].map(e => e.textContent).join("|"),
      slices: document.querySelectorAll("#ring svg.donut circle[stroke-dasharray]").length,
      pct: [...document.querySelectorAll("#ring .cp")].map(e => e.textContent).join(""),
    }));
  let c = await middle();
  ok(c.s.includes("50") && c.s.includes("30"), "default: the middle shows income and spending " + c.s);
  await act("go", "settings");
  await settle();
  const modes = [];
  for (let k = 0; k < 4; k++) {
    await page.evaluate(() => (window.__haptics = []));
    await act("donut-mode");
    await settle();
    modes.push([
      (await state()).settings.donut,
      await page.textContent(".ring.edit .dmode"),
      (await page.evaluate(() => window.__haptics)).length,
    ]);
  }
  ok(
    JSON.stringify(modes.map(m => m[0])) === '["none","out","in","both"]' &&
      modes.map(m => m[1]).join("/") === "No stats/Spending/Income/Spending + income" &&
      modes.every(m => m[2] > 0),
    "tapping the Settings donut cycles what the middle shows, with a haptic each time " + JSON.stringify(modes)
  );
  for (const [mode, want] of [
    ["out", s => s.includes("30") && !s.includes("50")],
    ["in", s => s.includes("50") && !s.includes("30")],
    ["none", s => s === ""],
  ]) {
    await page.evaluate(m => {
      S.settings.donut = m;
      V.screen = "home";
      render();
    }, mode);
    c = await middle();
    ok(want(c.s) && c.slices > 0 && c.pct.includes("%"), "Home middle in " + mode + ": " + JSON.stringify(c));
  }
  await page.evaluate(() => {
    S.settings.donut = "both";
    V.screen = "settings";
    render();
  });
  // the Material slider: 5 stops, reaches both ends, each stop crossed plays its level
  await page.evaluate(() => document.getElementById("f-hlevel").scrollIntoView({ block: "center" }));
  const geo = () =>
    page.evaluate(() => {
      const el = document.getElementById("f-hlevel"),
        r = el.getBoundingClientRect(),
        t = el.querySelector(".ms-thumb").getBoundingClientRect(),
        title = el.parentNode.firstElementChild.getBoundingClientRect();
      return {
        n: +el.getAttribute("aria-valuenow"),
        dots: el.querySelectorAll(".ms-dot").length,
        l: t.left - r.left,
        rr: r.right - t.right,
        titleL: title.left - r.left,
        x: r.left,
        y: r.top + r.height / 2,
        w: r.width,
      };
    });
  let g = await geo();
  ok(
    g.dots === 5 && g.n === 3 && Math.abs(g.titleL) < 1,
    "slider: 5 stop dots, level 3, full row width " + JSON.stringify(g)
  );
  await page.evaluate(() => (window.__hlevels = []));
  await page.mouse.move(g.x + 1, g.y);
  await page.mouse.down();
  await page.waitForTimeout(160);
  g = await geo();
  ok(
    g.n === 1 && (await state()).settings.hapticLevel === 1 && g.l <= 1,
    "pressing the far left: level 1, handle at the left end " + JSON.stringify(g)
  );
  await page.mouse.move(g.x + g.w - 1, g.y, { steps: 16 });
  await page.mouse.up();
  await page.waitForTimeout(160);
  g = await geo();
  const felt = await page.evaluate(() => window.__hlevels);
  ok(
    g.n === 5 && (await state()).settings.hapticLevel === 5 && g.rr < 1 && JSON.stringify(felt) === "[1,2,3,4,5]",
    "dragging right plays every stop in turn and reaches the right end " + JSON.stringify([g, felt])
  );
  await page.focus("#f-hlevel");
  await page.keyboard.press("ArrowLeft");
  ok((await state()).settings.hapticLevel === 4, "← on the focused slider steps down");
  await act("haptics");
  await settle();
  ok(
    await page.evaluate(() => {
      const el = document.getElementById("f-hlevel");
      return el.classList.contains("off") && el.getAttribute("aria-disabled") === "true";
    }),
    "with vibration off the slider is faded and disabled"
  );
  await act("haptics");
  await settle();
  ok(
    (await page.evaluate(() => getComputedStyle(document.querySelector(".sec.center")).textAlign)) === "center",
    "the About heading is centred"
  );
  const syms = await page.evaluate(() => {
    const r = [canDraw("€"), canDraw("\u{10FFFD}")];
    DRAWN.set("\u20c0", false); // as on a phone without a font for the Kyrgyz som sign
    r.push(curSym("KGS"));
    return r;
  });
  ok(
    syms[0] === true && syms[1] === false && syms[2] === "",
    "undrawable currency signs show no box " + JSON.stringify(syms)
  );

  // ---- 18. 1.2.0 QC: one haptic for the keypad's keyboard button, a wipe keeps preferences, the saved tile pops
  await seed({ v: 6, settings: { cur: "CAD" }, accounts: [bank], txns: [], loans: [], assets: [] });
  await page.click("#ring .cat");
  await settle();
  await act("calc-toggle");
  await page.evaluate(() => (window.__haptics = []));
  await page.click('.calc:not([hidden]) [data-act="calc-kbd"]');
  await settle();
  ok(
    JSON.stringify(await page.evaluate(() => window.__haptics)) === '["key"]',
    "the keypad's keyboard button vibrates once: " + JSON.stringify(await page.evaluate(() => window.__haptics))
  );
  await page.fill("#f-amt", "12");
  const savedCat = await page.evaluate(() => F.cat);
  await act("tx-save");
  await settle();
  ok(
    (await page.evaluate(() => [...document.querySelectorAll("#ring .cat.saved")].map(b => b.dataset.v))).join() ===
      savedCat,
    "after a save only that category's Home tile pops"
  );
  ok(
    (await page.evaluate(() => getComputedStyle(document.querySelector("#ring .cat.saved .ci")).animationName)) ===
      "catpop",
    "the saved tile plays catpop"
  );
  await page.evaluate(() => render());
  ok((await page.$$("#ring .cat.saved")).length === 0, "the pop is one-shot: gone on the next render");
  await seed({
    v: 6,
    settings: { cur: "CAD", haptics: false, hapticLevel: 5, donut: "none" },
    accounts: [bank],
    txns: [],
    loans: [],
    assets: [],
  });
  await act("go", "settings");
  await settle();
  await act("wipe");
  await settle();
  await page.click("#pop .cd-destroy"); // "No backup yet" → No
  await settle();
  await page.click("#pop .cd-destroy");
  await settle();
  S = await state();
  ok(
    S.accounts.length === 0 &&
      S.settings.haptics === false &&
      S.settings.hapticLevel === 5 &&
      S.settings.donut === "none",
    "Delete all data keeps vibration, strength and the donut middle: " + JSON.stringify(S.settings)
  );

  await page.screenshot({ path: OUT + "/end.png" });
  ok(errors.length === 0, "no page errors: " + JSON.stringify(errors));
  await browser.close();
  if (fails) {
    console.log(fails + " FAILED");
    process.exit(1);
  }
})();
