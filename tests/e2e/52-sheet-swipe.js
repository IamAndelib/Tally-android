// Sheets close with a swipe down (gestures.js, sheetDrag*), as Android's bottom sheets do: the sheet follows the finger
// from its handle and title, or from its body when that is scrolled to the top; let go past a third of its height or
// with a quick flick it slides away and closes as ✕ does, otherwise it springs back. Only a bottom sheet with its
// handle moves (not the centred dialog from 840px, not a phone held sideways); a picker on top moves alone; nothing
// moves while the calculator keypad is open, and a scrolled body keeps its own touch. With reduced motion it closes at once.
// Also the chips' 12px after the name: on a 360px phone Credit card fits beside Bank and Cash.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};

(async () => {
  const browser = await chromium.launch(launchOptions);
  const errors = [];
  const make = async (width, height) => {
    const ctx = await browser.newContext({
      viewport: { width, height },
      locale: "en-US",
      hasTouch: true,
      isMobile: true,
    });
    await ctx.addInitScript(() => {
      window.Android = { getColors: () => null, setBars() {}, setWidget() {}, setReminders() {} };
    });
    const page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(appUrl);
    const cdp = await ctx.newCDPSession(page);
    await page.evaluate(() => {
      S = migrate({
        v: 8,
        settings: { cur: "USD", lastCheck: today() },
        accounts: [
          { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 4170 },
          { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 114.5 },
          { id: "k", name: "Credit card", type: "card", currency: "USD", opening: -193.99 },
          { id: "s", name: "Savings", type: "savings", currency: "USD", opening: 4800 },
        ],
        txns: [],
        loans: [],
        assets: [],
      });
      commit();
      render();
    });
    /* a drag from (x, y) down by dy, in n moves of ms each */
    const drag = async (x, y, dy, n = 20, ms = 40) => {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      for (let i = 1; i <= n; i++) {
        await page.waitForTimeout(ms);
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + (dy * i) / n }] });
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForTimeout(450); // the slide away or back
    };
    const open = async () => {
      await page.evaluate(() => {
        closePop();
        closeSheet();
        txSheet(null, "expense", "groceries");
      });
      await page.waitForTimeout(300);
    };
    const at = sel =>
      page.evaluate(s => {
        const r = document.querySelector(s).getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height };
      }, sel);
    const state = () =>
      page.evaluate(() => ({
        sheet: !!$("#sheet").innerHTML,
        sheet2: !!$("#sheet2").innerHTML,
        moved: ($("#sheet .p") && $("#sheet .p").style.transform) || "",
        acc: F && F.account,
      }));
    return { ctx, page, drag, open, at, state };
  };

  /* ---------- chips: 12px after the name ---------- */
  {
    const { ctx, page, open } = await make(360, 780);
    await open();
    const tops = await page.evaluate(() =>
      Object.fromEntries(
        [...document.querySelectorAll('#sheet [data-act="f-acc"]')].map(c => [
          c.textContent.trim(),
          Math.round(c.getBoundingClientRect().top),
        ])
      )
    );
    ok(
      tops["Credit card"] === tops.Bank,
      "360px entry form: Credit card fits on Bank and Cash's line " + JSON.stringify(tops)
    );
    const pad = await page.evaluate(() => {
      const s = getComputedStyle(document.querySelector("#sheet .chip"));
      return [s.paddingInlineStart, s.paddingInlineEnd];
    });
    ok(pad[0] === "16px" && pad[1] === "12px", "a chip has 16px before and 12px after " + pad);
    /* its emblem 8px from the start edge, either way round */
    const emb = await page.evaluate(() => {
      const gap = () => {
        const c = document.querySelector('#sheet [data-act="f-acc"]'),
          e = c.querySelector(".emb").getBoundingClientRect(),
          r = c.getBoundingClientRect();
        return Math.round(document.dir === "rtl" ? r.right - e.right : e.left - r.left);
      };
      const ltr = gap();
      document.dir = "rtl";
      const rtl = gap();
      document.dir = "";
      return [ltr, rtl];
    });
    ok(
      emb[0] === 9 && emb[1] === 9,
      "a chip's emblem sits 8px in (plus its border), left to right and right to left " + emb
    );
    await ctx.close();
  }

  /* ---------- the swipe ---------- */
  {
    const { ctx, page, drag, open, at, state } = await make(393, 852);
    await open();
    let p = await at("#sheet .p"),
      hd = await at("#sheet .handle");
    await drag(hd.x, hd.y, p.h * 0.45);
    ok(!(await state()).sheet, "dragged down from the handle past a third: the sheet closes");

    await open();
    p = await at("#sheet .p");
    hd = await at("#sheet .handle");
    await drag(hd.x, hd.y, p.h * 0.2);
    let s = await state();
    ok(s.sheet && !s.moved, "a short slow drag: the sheet springs back and stays open (" + s.moved + ")");

    /* while the finger is down the sheet follows it */
    const t = await at("#sheet .h h2");
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: t.x, y: t.y }] });
    for (let i = 1; i <= 5; i++) {
      await page.waitForTimeout(60);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: t.x, y: t.y + i * 20 }] });
    }
    await page.waitForTimeout(150); // held still: no flick
    s = await state();
    ok(/translateY\((9\d|100)(\.\d+)?px\)/.test(s.moved), "from the title, the sheet follows the finger: " + s.moved);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(450);
    ok((await state()).sheet, "100px of a tall sheet, slowly: it stays");

    await open();
    hd = await at("#sheet .handle");
    await drag(hd.x, hd.y, 90, 3, 0);
    ok(!(await state()).sheet, "a quick flick down closes it");

    /* a flick back up after dragging far down: it stays, as Android's */
    await open();
    p = await at("#sheet .p");
    hd = await at("#sheet .handle");
    {
      const c2 = await ctx.newCDPSession(page);
      const T = (type, y) =>
        c2.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: hd.x, y }] });
      await T("touchStart", hd.y);
      for (let i = 1; i <= 15; i++) {
        await page.waitForTimeout(30);
        await T("touchMove", hd.y + (p.h * 0.6 * i) / 15);
      }
      for (let i = 1; i <= 3; i++) await T("touchMove", hd.y + p.h * 0.6 - i * 40);
      await T("touchEnd");
      await page.waitForTimeout(450);
      s = await state();
      ok(s.sheet && !s.moved, "dragged 60% down, then flicked back up: it stays open");

      /* swiped away, then touched again while it slides: it goes on closing, never jumps back */
      await open();
      hd = await at("#sheet .handle");
      await T("touchStart", hd.y);
      for (let i = 1; i <= 3; i++) await T("touchMove", hd.y + i * 100);
      await T("touchEnd");
      const low = (await page.evaluate(() => innerHeight)) - 12; // the sliding sheet's lower edge is still under here
      await T("touchStart", low);
      await T("touchMove", low + 30);
      const mid = (await state()).moved;
      await T("touchEnd");
      await page.waitForTimeout(450);
      ok(
        mid === "translateY(100%)" && !(await state()).sheet,
        "touched again while sliding away: it isn't caught (" + mid + ")"
      );

      /* a hold that opened a dialog (Remove this type?), then a slide down: the form behind stays */
      await page.evaluate(() => {
        closeSheet();
        accForm();
      });
      await page.waitForTimeout(300);
      const free = await page.evaluate(() => {
        const used = S.accounts.map(a => a.type),
          c = [...document.querySelectorAll('#sheet [data-act="f-type"]')].find(b => !used.includes(b.dataset.v));
        c.scrollIntoView({ block: "nearest" }); // in view with the form at the top of its scroll
        const r = c.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
      const H = (type, y) =>
        c2.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: free.x, y }] });
      await H("touchStart", free.y);
      await page.waitForTimeout(650);
      const asked = await page.evaluate(() => !!$("#pop").innerHTML),
        top0 = await page.evaluate(() => $("#sheet .p").scrollTop);
      for (let i = 1; i <= 10; i++) {
        await page.waitForTimeout(30);
        await H("touchMove", free.y + i * 40);
      }
      await H("touchEnd");
      await page.waitForTimeout(450);
      s = await state();
      ok(
        asked && top0 === 0 && s.sheet && !s.moved,
        "a hold opened its dialog: sliding on doesn't move or close the form behind"
      );
      await page.evaluate(() => closePop());
    }
    /* from the body, at the top of its scroll */
    await open();
    p = await at("#sheet .p");
    const lbl = await page.evaluate(() => {
      const r = [...document.querySelectorAll("#sheet .lbl")].find(l => l.offsetHeight).getBoundingClientRect();
      return { x: r.left + 8, y: r.top + r.height / 2 };
    });
    await drag(lbl.x, lbl.y, p.h * 0.45);
    ok(!(await state()).sheet, "dragged down from the body, scrolled to the top: closes");

    /* from a chip: the drag doesn't pick it */
    await open();
    const cash = await at('#sheet [data-act="f-acc"][data-v="c"]');
    const before = (await state()).acc;
    await drag(cash.x, cash.y, 60);
    s = await state();
    ok(s.sheet && s.acc === before, "a short drag starting on a chip neither closes nor picks it");

    /* a body scrolled down scrolls; the sheet stays */
    await open();
    await page.evaluate(() => {
      const el = $("#sheet .p");
      el.style.maxHeight = "300px"; // make room to scroll on this tall phone
      el.scrollTop = 80;
    });
    const mid = await at("#sheet .p");
    await drag(mid.x, mid.y, 250);
    s = await state();
    ok(s.sheet, "the body scrolled down: a drag down scrolls it, the sheet stays");

    /* a picker on top: only it closes */
    await open();
    await page.evaluate(() => openSheet2("Pick", "<p class='hint'>Something to pick</p>"));
    await page.waitForTimeout(250);
    const p2 = await at("#sheet2 .p"),
      h2 = await at("#sheet2 .handle");
    await drag(h2.x, h2.y, p2.h * 0.5);
    s = await state();
    ok(!s.sheet2 && s.sheet, "the picker on top closes alone, its sheet stays");

    /* the calculator keypad keeps its touch */
    await open();
    await page.evaluate(() => $('#sheet [data-act="calc-toggle"]').click());
    await page.waitForTimeout(300);
    ok(await page.evaluate(() => !!CALC), "the keypad is open");
    const key = await at('.calc [data-act="calc-key"]');
    await drag(key.x, key.y, 200);
    ok((await state()).sheet, "a drag starting on the keypad leaves the sheet");
    const kt = await at("#sheet .h h2");
    await drag(kt.x, kt.y, 400);
    ok(
      (await state()).sheet,
      "with the keypad open, not even the title moves the sheet (Back closes the keypad first)"
    );
    await page.evaluate(() => goBack());

    /* a phone held sideways (no handle): no drag */
    await open();
    await page.evaluate(() => document.body.classList.add("land"));
    const tl = await at("#sheet .h h2");
    await drag(tl.x, tl.y, 300);
    ok((await state()).sheet, "held sideways (the handle hidden): the sheet doesn't move");
    await page.evaluate(() => document.body.classList.remove("land"));

    /* reduced motion: closes at once */
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open();
    p = await at("#sheet .p");
    hd = await at("#sheet .handle");
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: hd.x, y: hd.y }] });
    for (let i = 1; i <= 10; i++)
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: hd.x, y: hd.y + (p.h * 0.5 * i) / 10 }],
      });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(30);
    ok(!(await state()).sheet, "reduced motion: past a third it closes at once");
    await ctx.close();
  }

  /* ---------- a centred dialog (840px and wider): no drag ---------- */
  {
    const { ctx, page, drag, open, at, state } = await make(1000, 760);
    await open();
    const tl = await at("#sheet .h h2");
    await drag(tl.x, tl.y, 300);
    ok((await state()).sheet, "a sheet shown as a centred dialog doesn't move");
    await ctx.close();
  }

  ok(!errors.length, "no page errors " + errors.join(" | "));
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
