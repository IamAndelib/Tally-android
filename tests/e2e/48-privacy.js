// Hide balances (issue #54; docs/specs/plan-limits-cards.md §6.1, §10.6). Settings → Privacy → Hide balances shows every
// figure that tells what someone has or owes as "••••": Home's chips and totals, Assets' and Liabilities' totals and
// rows, the account and loan sheets, the balance an opened entry left, the overdraw question, the balance check's
// notification and the widget's balance. Entry amounts and "Spent today" stay. Screen readers hear "balance hidden".
// Tapping an account, a loan or an asset shows its own figures in its sheet until it closes or Tally leaves the
// screen. The eye in the top bar shows them until Tally leaves the screen; History and Settings move into a ⋮ menu while the
// setting is on, and with it off everything is as before. migrate() keeps the setting only when exactly true. Hide after
// (issue #92): what shows stays until the shell says the minutes are over (hideIn, tallyHide); right away as before.
const fs = require("fs");
const path = require("path");
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const J = JSON.stringify;
const DOTS = "••••";
/* the notebook of the store pictures (media.js demo()): accounts in two currencies, a card, a loan and a lending */
const src = fs.readFileSync(path.join(__dirname, "..", "media.js"), "utf8"),
  demo = new Function(src.slice(src.indexOf("const pad"), src.indexOf("/* each picture")) + "; return demo();")();

(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "en-US" });
  await ctx.addInitScript(s => {
    window.__w = [];
    window.__r = [];
    window.Android = {
      getColors: () => null,
      setBars() {},
      setWidget(j) {
        window.__w.push(JSON.parse(j));
      },
      setReminders(j) {
        window.__r.push(JSON.parse(j));
      },
    };
    if (!localStorage.getItem("tally:v1")) localStorage.setItem("tally:v1", s);
  }, J(demo));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  const tap = async sel => {
    await page.click(sel);
    await page.waitForTimeout(250);
  };
  const go = screen =>
    page.evaluate(s => {
      closePop();
      closeSheet();
      V.screen = s;
      render();
    }, screen);
  /* the balance figures on the screen, and what a screen reader says for each (its own label, else the nearest
     labelled control's, else its text without the parts hidden from screen readers) */
  const figs = () =>
    page.evaluate(() => {
      const els = [...document.querySelectorAll("#app .acc .b, #app .balbar b, #app .sumcard, #app [data-v] .a")];
      /* Home's balance bar starts with how many entries the period has: a count, not a balance */
      const entries = /^\d+ entr(y|ies)\. /;
      const said = el => {
        const l = el.closest("[aria-label]");
        if (l) return l.getAttribute("aria-label").replace(entries, "");
        const c = el.cloneNode(true);
        c.querySelectorAll('[aria-hidden="true"]').forEach(x => x.remove());
        return c.textContent;
      };
      return { n: els.length, text: els.map(e => e.textContent).join(" | "), said: els.map(said) };
    });
  const bar = () =>
    page.evaluate(() =>
      [...document.querySelectorAll("#app .appbar > button, #app .appbar > .pnav ~ button")].map(b => b.dataset.act)
    );
  const leave = () =>
    page.evaluate(() => {
      Object.defineProperty(document, "hidden", { value: true, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      delete document.hidden;
    });
  const back = () => page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));
  const lastWidget = () => page.evaluate(() => window.__w[window.__w.length - 1] || null);
  const lastRem = () => page.evaluate(() => window.__r[window.__r.length - 1] || null);

  // 1. the setting off: the bar and the figures as before
  let f = await figs();
  ok(/\d/.test(f.text), "off: Home's balances show figures " + f.text.slice(0, 60));
  ok(
    J(await bar()) === J(["search-open", "go", "go"]),
    "off: Home's bar is Search, History, Settings " + J(await bar())
  );
  ok(!(await page.$('#app [data-act="eye"]')), "off: no eye");
  ok(/\d/.test((await lastWidget()).balance), "off: the widget's balance is a figure");
  ok(
    await page.evaluate(() => /\d/.test(checkText()) && checkText() !== T("privacy.checkHidden")),
    "off: the balance check names balances"
  );
  ok(await page.evaluate(() => S.settings.hide === false), "a notebook starts with Hide balances off");

  // 2. Settings → Privacy → Hide balances
  await go("settings");
  const sw = '#app [data-act="hide-bal"]';
  ok(
    (
      await page.$eval(sw, b => [b.getAttribute("role"), b.getAttribute("aria-checked"), b.getAttribute("aria-label")])
    ).join("|") === "switch|false|Hide balances",
    "Settings has a Hide balances switch, off"
  );
  ok(
    await page.evaluate(() => {
      const secs = [...document.querySelectorAll("#app .sec")].map(s => s.textContent);
      return secs.indexOf("Privacy") === secs.indexOf("Region") + 1;
    }),
    "its Privacy section comes right after Region"
  );
  await tap(sw);
  ok(
    (await page.evaluate(
      () => S.settings.hide === true && JSON.parse(localStorage.getItem("tally:v1")).settings.hide
    )) && (await page.$eval(sw, b => b.getAttribute("aria-checked"))) === "true",
    "the switch turns it on, saved"
  );
  let w = await lastWidget();
  ok(w.balance === DOTS && /\d/.test(w.spent), "the widget's balance is hidden, Spent today stays " + J(w));

  // 3. Home, Assets, Liabilities: no balance figure, said as "balance hidden"
  const hiddenOn = async (screen, min) => {
    await go(screen);
    const g = await figs();
    ok(g.n >= min && !/\d/.test(g.text), screen + ": no balance figure while hidden (" + g.n + ") " + g.text);
    ok(
      g.said.every(s => s.includes("balance hidden") && !/\d/.test(s)),
      screen + ": screen readers hear balance hidden, never a digit " + J(g.said)
    );
    return g;
  };
  await hiddenOn("home", 5);
  ok(
    await page.evaluate(() =>
      [...document.querySelectorAll("#app .acc .b")].every(b => b.textContent.includes("••••"))
    ),
    "Home's chips show the dots"
  );
  ok(
    J(await bar()) === J(["eye", "search-open", "more"]),
    "on: Home's bar is the eye, Search and More options " + J(await bar())
  );
  ok(
    (await page.$eval('#app [data-act="eye"]', b => b.getAttribute("aria-label"))) === "Show balances" &&
      (await page.$eval('#app [data-act="more"]', b => b.getAttribute("aria-label"))) === "More options",
    "the eye says Show balances, the menu More options"
  );
  ok(
    await page.evaluate(() => /\d/.test(document.querySelector("#app .ring").textContent)),
    "the ring's spending stays"
  );
  await hiddenOn("assets", 5);
  ok(J(await bar()) === J(["eye", "search-open", "more"]), "Assets' bar too " + J(await bar()));
  await hiddenOn("liabs", 3);
  ok(J(await bar()) === J(["eye", "search-open", "more"]), "Liabilities' bar too " + J(await bar()));
  /* the balance check card on Home lists balances too */
  await page.evaluate(() => {
    checkAsked = today();
    S.settings.lastCheck = "";
    V.screen = "home";
    render();
  });
  ok(
    await page.evaluate(() => {
      const c = document.querySelector("#app .check");
      return !!c && [...c.querySelectorAll(".ckv b")].every(b => !/\d/.test(b.textContent));
    }),
    "the balance check card's balances are hidden"
  );
  await page.evaluate(() => {
    checkAsked = "";
    S.settings.lastCheck = today();
    render();
  });

  // 4. the account sheet: its balance, what it started the day with and the field's hint
  await page.evaluate(() => accOpen("b"));
  await page.waitForTimeout(150);
  let s = await page.evaluate(() => ({
    hero: $("#sheet .hero").textContent,
    hint: $("#sheet #f-actual").placeholder,
  }));
  ok(!/\d/.test(s.hero) && s.hero.includes(DOTS) && !/\d/.test(s.hint), "the account sheet hides its balance " + J(s));
  s = await page.evaluate(() => {
    document.querySelector("#sheet #f-actual").value = "100";
    fixPreview();
    return $("#fix-prev").textContent;
  });
  ok(s === "Everyday goes down", "typing an actual balance says which way the fix goes, not by how much " + J(s));
  await page.evaluate(() => closeSheet());
  /* archiving an account that holds money asks without saying how much */
  await page.evaluate(() => setArchived("c", true));
  let d = await page.evaluate(() => ($("#pop .dlg-x") || {}).textContent || "");
  ok(d && !/\d/.test(d), "the archive question hides the balance: " + d);
  await page.evaluate(() => closePop());
  /* an asset's form: its value starts empty; saved untouched it stays, typed it changes */
  const asset = () => page.evaluate(() => JSON.stringify(S.assets.find(x => x.id === "a1")));
  const was = await asset();
  await page.evaluate(() => assetForm("a1"));
  await page.waitForTimeout(150);
  s = await page.evaluate(() => [$("#f-aval").value, $("#f-aval").placeholder]);
  ok(s[0] === "" && s[1] === DOTS && !/\d/.test(s.join("")), "the asset form hides its value " + J(s));
  await page.fill("#f-aname", "Laptop Pro");
  await tap('#sheet [data-act="asset-save"]');
  let x = JSON.parse(await asset());
  ok(x.name === "Laptop Pro" && x.value === 1100, "renamed only: the value stays " + J(x));
  await tap('#snack [data-act="undo"]');
  ok((await asset()) === was, "Undo brings it back exactly " + (await asset()));
  await page.evaluate(() => assetForm("a1"));
  await page.waitForTimeout(150);
  await page.fill("#f-aval", "600");
  await tap('#sheet [data-act="asset-save"]');
  x = JSON.parse(await asset());
  ok(x.value === 600 && x.name === "Laptop", "a value typed is saved " + J(x));
  await page.evaluate(() => assetForm(null));
  await page.waitForTimeout(150);
  ok(
    await page.evaluate(() => $("#f-aval").value === "" && $("#f-aval").placeholder === "0"),
    "a new asset's form is as before"
  );
  await page.evaluate(() => closeSheet());
  /* an account's form: its starting balance starts empty; saved untouched it stays (never 0: every balance would
     move), typed it changes */
  const account = () => page.evaluate(() => JSON.stringify([acc("b"), balances()]));
  const accWas = await account();
  await page.evaluate(() => accForm("b"));
  await page.waitForTimeout(150);
  s = await page.evaluate(() => [$("#f-open").value, $("#f-open").placeholder]);
  ok(s[0] === "" && s[1] === DOTS && !/\d/.test(s.join("")), "the account form hides its starting balance " + J(s));
  await page.fill("#f-name", "Everyday plus");
  await tap('#sheet [data-act="acc-save"]');
  let y = JSON.parse(await account());
  ok(
    y[0].name === "Everyday plus" && y[0].opening === 1890.4 && J(y[1]) === J(JSON.parse(accWas)[1]),
    "renamed only: the starting balance and every balance stay " + J(y)
  );
  await tap('#snack [data-act="undo"]');
  ok((await account()) === accWas, "Undo brings the account back exactly " + (await account()));
  await page.evaluate(() => accForm("b"));
  await page.waitForTimeout(150);
  await page.fill("#f-open", "50");
  await tap('#sheet [data-act="acc-save"]');
  y = JSON.parse(await account());
  ok(y[0].opening === 50 && y[0].name === "Everyday", "a starting balance typed is saved " + J(y[0]));
  await tap('#snack [data-act="undo"]');
  ok((await account()) === accWas, "and undone " + (await account()));
  await page.evaluate(() => accForm(null));
  await page.waitForTimeout(150);
  ok(
    await page.evaluate(() => $("#f-open").value === "" && $("#f-open").placeholder === "0"),
    "a new account's form is as before"
  );
  await page.evaluate(() => closeSheet());

  // 5. the loan sheet, once Tally was left with it open: what is left, what is due and the payment's suggested amount
  //    are hidden; the entries stay (opened any way, it shows its own figures: 5b)
  await page.evaluate(() => loanOpen("L1"));
  await page.waitForTimeout(150);
  await page.click("#sheet .lhist .tx.en"); // a row opened: what was still owed after it
  await leave();
  s = await page.evaluate(() => ({
    hero:
      $("#sheet .hero .v").textContent + " | " + [...document.querySelectorAll("#sheet .hero .t")].pop().textContent,
    bar: !!$("#sheet .bar"),
    due: $("#sheet #loan-due").textContent,
    pay: $("#sheet #f-amt").value,
    lines: [...document.querySelectorAll("#sheet .lhist .txo .fbox .bval")].map(m => m.textContent).join(" | "),
    rows: [...document.querySelectorAll("#sheet .tx .a")].map(a => a.textContent),
  }));
  ok(
    !/\d/.test(s.hero) && !s.bar && !/\d/.test(s.due) && s.pay === "" && !/\d/.test(s.lines),
    "the loan sheet hides what is left and due, and its bar (what is left would follow from it) " + J(s)
  );
  ok(s.rows.length === 3 && s.rows.every(a => /\d/.test(a)), "its entries keep their amounts " + J(s.rows));
  await page.evaluate(() => closeSheet());
  await page.evaluate(() => window.tallyOpen("loan:L1"));
  await page.waitForTimeout(150);
  s = await page.evaluate(() => ({ hero: $("#sheet .hero .v").textContent, pay: $("#sheet #f-amt").value }));
  ok(/\d/.test(s.hero) && /\d/.test(s.pay), "opened from its reminder, the loan shows its own figures " + J(s));
  await page.evaluate(() => closeSheet());
  await page.evaluate(() => clearLoan("L1"));
  d = await page.evaluate(() => ($("#pop .dlg-x") || {}).textContent || "");
  ok(d && !/\d/.test(d), "marking a loan paid asks without the amount left: " + d);
  await page.evaluate(() => closePop());

  // 5b. tapping an account, a loan or an asset shows its own figures in its sheet (hiding is for a glance); the screen
  //     behind stays hidden, and closing the sheet or leaving Tally hides them again
  await go("home");
  await tap('#app .acc[data-act="acc-open"][data-v="b"]');
  s = await page.evaluate(() => ({
    hero: $("#sheet .hero").textContent,
    hint: $("#sheet #f-actual").placeholder,
  }));
  ok(/\d/.test(s.hero) && !s.hero.includes(DOTS) && /\d/.test(s.hint), "a tapped account shows its balance " + J(s));
  f = await figs();
  ok(!/\d/.test(f.text), "the screen behind stays hidden " + f.text.slice(0, 60));
  await page.evaluate(() => closeSheet());
  await page.evaluate(() => accOpen("b"));
  ok(
    await page.evaluate(() => !/\d/.test($("#sheet .hero").textContent)),
    "closed and opened another way (a notification): hidden again"
  );
  await page.evaluate(() => closeSheet());
  await tap('#app .acc[data-act="acc-open"][data-v="b"]');
  await leave();
  ok(
    await page.evaluate(() => !!$("#sheet .hero") && !/\d/.test($("#sheet .hero").textContent) && PEEK === ""),
    "leaving Tally hides the tapped account's balance"
  );
  await page.evaluate(() => closeSheet());
  await go("liabs");
  await tap('#app [data-act="loan-open"][data-v="L1"]');
  s = await page.evaluate(() => ({
    hero: $("#sheet .hero .v").textContent,
    pay: $("#sheet #f-amt").value,
    bar: !!$("#sheet .bar"),
  }));
  ok(/\d/.test(s.hero) && /\d/.test(s.pay) && s.bar, "a tapped loan shows what is left, and its bar " + J(s));
  await page.evaluate(() => closeSheet());
  await go("assets");
  await tap('#app [data-act="asset-open"][data-v="a1"]');
  s = await page.evaluate(() => $("#sheet .hero .v").textContent);
  ok(/\d/.test(s), "a tapped asset shows its value " + s);
  await page.evaluate(() => closeSheet());
  ok(await page.evaluate(() => PEEK === "" && hidden()), "closed: hidden again");

  // 6. History: entry amounts stay; an opened entry hides the balance it left
  await page.evaluate(() => openHistory());
  await page.waitForTimeout(200);
  ok(
    await page.evaluate(() => {
      const a = [...document.querySelectorAll("#app .tx.en .a")];
      return a.length > 10 && a.every(x => /\d/.test(x.textContent));
    }),
    "History's entry amounts stay"
  );
  await tap("#app .tx.en");
  s = await page.evaluate(() =>
    [...document.querySelectorAll("#app .txo .fbox")].map(b => [b.querySelector(".bcap").textContent, b.textContent])
  );
  const left = s.find(b => / after this$/.test(b[0]));
  ok(!!left && !/\d/.test(left[1]), "an opened entry hides the balance it left " + J(s));
  /* the eye in History (#92): shows and hides that balance in place; the same choice everywhere */
  const histBarActs = () =>
    page.evaluate(() => [...document.querySelectorAll("#app .appbar button")].map(b => b.dataset.act));
  ok(
    J(await histBarActs()) === J(["home", "eye", "search-open", "sel-start"]),
    "History's bar has the eye " + J(await histBarActs())
  );
  const leftNow = () =>
    page.evaluate(() => {
      const b = [...document.querySelectorAll("#app .txo .fbox")].find(x =>
        / after this$/.test(x.querySelector(".bcap").textContent)
      );
      return b ? b.textContent : "";
    });
  await page.evaluate(() => window.scrollTo(0, 60));
  /* a tap where the eye is: page.click() would scroll the pinned bar's page first */
  const tapEye = async () => {
    const r = await page.evaluate(() => $('#app .appbar [data-act="eye"]').getBoundingClientRect().toJSON());
    await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
    await page.waitForTimeout(250);
  };
  const rowY = () => page.evaluate(() => Math.round($("#app .txo").getBoundingClientRect().top)),
    y0 = await rowY();
  await tapEye();
  ok(/\d/.test(await leftNow()), "a tap shows it, the entry still open " + (await leftNow()));
  ok(Math.abs((await rowY()) - y0) <= 1, "and it stays where it was on screen " + [y0, await rowY()]);
  ok(
    await page.evaluate(() => document.activeElement === $('#app .appbar [data-act="eye"]')),
    "the focus stays on the eye"
  );
  await tapEye();
  ok((await leftNow()) !== "" && !/\d/.test(await leftNow()), "a second tap hides it");
  await page.evaluate(() => {
    archOpen();
  });
  await page.waitForTimeout(200);
  ok(J(await histBarActs()) === J(["arch-back", "eye"]), "the archive has the eye too " + J(await histBarActs()));
  await page.evaluate(() => {
    S.settings.hide = false;
    openHistory();
  });
  await page.waitForTimeout(200);
  ok(!(await histBarActs()).includes("eye"), "no eye while Hide balances is off");
  await page.evaluate(() => {
    S.settings.hide = true;
    openHistory();
  });
  await page.waitForTimeout(200);

  // 7. the balance check's notification and the loan reminders say no figures
  ok(await page.evaluate(() => checkText() === T("privacy.checkHidden")), "the balance check's text has no figures");
  await page.evaluate(() => syncReminders());
  let r = await lastRem();
  ok(r.check.text === "Tap to check" && !/\d/.test(r.check.text), "the shell gets that text " + J(r.check));
  ok(
    r.dues.length === 2 && r.dues.every(x => (x.days ? !/amount|left|fmt/.test(J(x)) : x.amount === DOTS)),
    "the loan reminders' amounts are hidden " + J(r.dues)
  );

  // 8. the overdraw question says "below zero" without figures
  await go("home");
  await page.evaluate(() => txSheet(null, "expense", "groceries"));
  await page.waitForTimeout(200);
  await tap('#sheet [data-act="f-acc"][data-v="c"]');
  await page.fill("#sheet #f-amt", "5000");
  await tap('#sheet [data-act="tx-save"]');
  d = await page.evaluate(() => ({ t: ($("#pop .dlg-t") || {}).textContent, x: ($("#pop .dlg-x") || {}).textContent }));
  ok(d.x === "This takes Cash below zero" && !/\d/.test(d.t + d.x), "the overdraw question has no figures " + J(d));
  await page.evaluate(() => {
    closePop();
    closeSheet();
  });
  /* a balance fix's switch in the entry form says what Save leaves without the balance; what the fix covers (a fix's
     amount, like an entry's) stays */
  await page.evaluate(() => {
    S.txns.push({ id: "fx", ts: 1, type: "adjust", amount: -20, account: "c", date: addDays(today(), -1), note: "" });
    commit();
    txSheet(null, "expense", "groceries");
  });
  await page.waitForTimeout(200);
  await tap('#sheet [data-act="f-acc"][data-v="c"]');
  await page.fill("#sheet #f-amt", "5");
  await page.evaluate(() => {
    setDateField($("#f-date"), addDays(today(), -2));
    formPreview();
  });
  const fxLine = () =>
    page.evaluate(() => {
      const b = $("#fx-opts .fxo");
      return b ? [b.getAttribute("aria-checked"), b.querySelector(".s").textContent] : null;
    });
  const lines = [await fxLine()];
  await tap("#fx-opts .fxo");
  lines.push(await fxLine());
  await page.fill("#sheet #f-amt", "50");
  lines.push(await fxLine());
  ok(
    J(lines) ===
      J([
        ["false", "Cash goes down"],
        ["true", "Cash stays as it is"],
        ["true", "Fix covers $20.00 · Cash goes down"],
      ]),
    "the balance fix switch hides the balances: off, on, and covering only part " + J(lines)
  );
  await page.evaluate(() => {
    closePop();
    closeSheet();
    S.txns = S.txns.filter(t => t.id !== "fx");
    commit();
  });

  // 9. the eye shows them until Tally leaves the screen
  await go("home");
  await tap('#app [data-act="eye"]');
  f = await figs();
  ok(/\d/.test(f.text) && !f.text.includes(DOTS), "the eye shows the balances " + f.text.slice(0, 60));
  ok(
    (await page.$eval('#app [data-act="eye"]', b => b.getAttribute("aria-label"))) === "Hide balances" &&
      (await page.evaluate(() => document.activeElement.dataset.act)) === "eye",
    "then it says Hide balances, keeping the focus"
  );
  await go("assets");
  ok(/\d/.test((await figs()).text), "they stay shown on the other tabs");
  ok((await lastWidget()).balance === DOTS, "the widget stays hidden (the eye never shows a figure outside Tally)");
  ok(await page.evaluate(() => checkText() === T("privacy.checkHidden")), "and so does the balance check");
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  f = await figs();
  ok(!/\d/.test(f.text), "leaving Tally hides them again " + f.text.slice(0, 60));
  ok((await page.$eval('#app [data-act="eye"]', b => b.getAttribute("aria-label"))) === "Show balances", "eye: Show");
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  /* an account sheet open when Tally leaves the screen hides its balance too */
  await tap('#app [data-act="eye"]');
  await page.evaluate(() => accOpen("b"));
  await page.waitForTimeout(150);
  ok(await page.evaluate(() => /\d/.test($("#sheet .hero").textContent)), "shown: the account sheet has its figure");
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    delete document.hidden;
  });
  ok(
    await page.evaluate(() => !!$("#sheet .hero") && !/\d/.test($("#sheet .hero").textContent)),
    "leaving Tally hides the open sheet's balance too"
  );
  await page.evaluate(() => closeSheet());
  /* a row opened in the entries sheet (the balance it left) closes */
  await go("home");
  await tap('#app [data-act="eye"]');
  await tap('#app [data-act="entries"]');
  await tap("#sheet .tx.en");
  ok(
    await page.evaluate(() => [...document.querySelectorAll("#sheet .fbox")].some(b => /\d/.test(b.textContent))),
    "shown: an entry opened in the entries sheet says the balance it left"
  );
  await leave();
  s = await page.evaluate(() => ({
    sheet: !!$("#sheet").innerHTML,
    open: !!$("#sheet .txo"),
    figs: [...document.querySelectorAll("#sheet .fbox, #sheet .txo")].map(b => b.textContent).join(" | "),
  }));
  ok(s.sheet && !s.open && !/\d/.test(s.figs), "leaving Tally closes the opened row, the list stays " + J(s));
  await page.evaluate(() => closeSheet());
  /* an open question with a balance in it closes */
  await tap('#app [data-act="eye"]');
  await page.evaluate(() => setArchived("c", true));
  ok(await page.evaluate(() => /\d/.test($("#pop .dlg-x").textContent)), "shown: the archive question says how much");
  await leave();
  ok(
    await page.evaluate(() => !$("#pop").innerHTML && !acc("c").archived),
    "leaving Tally closes the question, nothing archived"
  );
  /* and every start */
  await tap('#app [data-act="eye"]');
  await page.reload();
  await page.waitForTimeout(300);
  ok(!/\d/.test((await figs()).text), "a new start hides them again");

  // 10. the ⋮ menu: History and Settings, two 48 dp rows, Back closes it and the focus comes back
  await page.focus('#app [data-act="more"]');
  await page.keyboard.press("Enter");
  await page.waitForTimeout(250);
  let m = await page.evaluate(() => {
    const d = document.querySelector('#pop [role="dialog"]');
    return (
      d && {
        label: d.getAttribute("aria-label"),
        rows: [...d.querySelectorAll("button")].map(b => [
          b.dataset.v,
          b.textContent,
          b.getBoundingClientRect().height,
        ]),
        focusIn: d.contains(document.activeElement),
        behind: document.querySelector("#app").inert,
      }
    );
  });
  ok(
    !!m &&
      m.label === "More options" &&
      J(m.rows.map(x => [x[0], x[1]])) ===
        J([
          ["history", "History"],
          ["settings", "Settings"],
        ]) &&
      m.rows.every(x => x[2] >= 48),
    "the menu holds History and Settings, each 48 dp " + J(m)
  );
  ok(!!m && m.focusIn && m.behind, "the focus moves into it, the screen behind is inert");
  await page.evaluate(() => goBack());
  await page.waitForTimeout(150);
  ok(
    await page.evaluate(() => !$("#pop").innerHTML && document.activeElement.dataset.act === "more"),
    "Back closes it and the focus goes back to ⋮"
  );
  await tap('#app [data-act="more"]');
  await tap('#pop [data-v="history"]');
  ok(await page.evaluate(() => V.screen === "history" && !$("#pop").innerHTML), "History opens from it");
  await go("home");
  await tap('#app [data-act="more"]');
  await tap('#pop [data-v="settings"]');
  ok(await page.evaluate(() => V.screen === "settings" && !$("#pop").innerHTML), "Settings opens from it");

  /* Restore keeps hiding on: a backup saved with it off (or from before it existed) doesn't show the balances */
  await go("home");
  for (const v of [false, undefined]) {
    const r = await page.evaluate(v => {
      const b = JSON.parse(JSON.stringify(S));
      b.settings.hide = v;
      if (v === undefined) delete b.settings.hide;
      restorePlan(JSON.stringify(b)).run();
      return S.settings.hide;
    }, v);
    f = await figs();
    ok(r === true && f.n >= 5 && !/\d/.test(f.text), "a restored backup with hide " + v + " stays hidden " + f.text);
    await tap('#snack [data-act="undo"]');
  }
  ok(await page.evaluate(() => S.settings.hide === true), "and Undo leaves it on");
  /* leaving Tally hides what was shown, but keeps what was typed: an actual balance, a payment */
  await go("home");
  await tap('#app .acc[data-act="acc-open"][data-v="b"]');
  await page.fill("#sheet #f-actual", "100");
  await leave();
  s = await page.evaluate(() => ({
    hero: $("#sheet .hero").textContent,
    typed: $("#sheet #f-actual").value,
    prev: $("#fix-prev").textContent,
  }));
  ok(
    !/\d/.test(s.hero) && s.typed === "100" && !/\d/.test(s.prev),
    "the typed actual balance stays, hidden again " + J(s)
  );
  await page.evaluate(() => closeSheet());
  await go("liabs");
  await tap('#app [data-act="loan-open"][data-v="L1"]');
  await page.fill("#sheet #f-amt", "75");
  await leave();
  s = await page.evaluate(() => [$("#sheet .hero .v").textContent, $("#sheet #f-amt").value]);
  ok(!/\d/.test(s[0]) && s[1] === "75", "the typed payment stays, the loan hidden again " + J(s));
  await page.evaluate(() => closeSheet());
  /* an asset's or account's form opened with its figure shown: the figure empties again, and Save keeps it */
  const aWas = await asset();
  await go("assets");
  await tap('#app [data-act="asset-open"][data-v="a1"]');
  await tap('#sheet [data-act="asset-edit"]');
  ok(/\d/.test(await page.evaluate(() => $("#f-aval").value)), "shown: its form has the value");
  await leave();
  s = await page.evaluate(() => [$("#f-aval").value, $("#f-aval").placeholder]);
  ok(s[0] === "" && s[1] === DOTS, "the asset's value hides again " + J(s));
  await tap('#sheet [data-act="asset-save"]');
  ok((await asset()) === aWas, "saved untouched, it stays " + (await asset()));
  const bWas = await account();
  await page.evaluate(() => {
    PEEK = "acc:b";
    accForm("b");
  });
  await page.waitForTimeout(150);
  ok(await page.evaluate(() => /\d/.test($("#f-open").value)), "shown: the account form has its starting balance");
  await leave();
  s = await page.evaluate(() => [$("#f-open").value, $("#f-open").placeholder]);
  ok(s[0] === "" && s[1] === DOTS, "the account's starting balance hides again " + J(s));
  await tap('#sheet [data-act="acc-save"]');
  ok((await account()) === bWas, "saved untouched, it stays " + (await account()));
  await page.evaluate(() => closeSheet());
  /* the entry form's fix switch says the balance while shown, and only which way once Tally has left the screen */
  await go("home");
  await tap('#app [data-act="eye"]');
  await page.evaluate(() => {
    S.txns.push({ id: "fx", ts: 1, type: "adjust", amount: -20, account: "c", date: addDays(today(), -1), note: "" });
    commit();
    txSheet(null, "expense", "groceries");
  });
  await page.waitForTimeout(200);
  await tap('#sheet [data-act="f-acc"][data-v="c"]');
  await page.fill("#sheet #f-amt", "5");
  await page.evaluate(() => {
    setDateField($("#f-date"), addDays(today(), -2));
    formPreview();
  });
  await tap("#fx-opts .fxo");
  const fxShown = (await fxLine())[1];
  await leave();
  const fxHidden = (await fxLine())[1];
  ok(
    /\d/.test(fxShown) && fxHidden === "Cash stays as it is",
    "the fix switch's line hides again " + J([fxShown, fxHidden])
  );
  await page.evaluate(() => {
    closeSheet();
    S.txns = S.txns.filter(t => t.id !== "fx");
    commit();
  });
  /* paying more than is left on a hidden loan (its sheet left open while away): the question doesn't tell what was left */
  await page.evaluate(() => loanOpen("L1"));
  await page.waitForTimeout(150);
  await leave();
  await page.fill("#sheet #f-amt", "5000");
  await tap('#sheet [data-act="loan-pay"]');
  d = await page.evaluate(() => ($("#pop").innerText || "").replace(/5,000/g, ""));
  ok(d.includes("more") && !/\d/.test(d), "the overpay question hides what is paid over " + J(d));
  await page.evaluate(() => {
    closePop();
    closeSheet();
  });
  ok((await lastWidget()).said === "balance hidden", 'the widget\'s balance is read as "balance hidden"');
  await go("settings");

  // 11. off again: as before
  await tap(sw);
  await go("home");
  ok(
    J(await bar()) === J(["search-open", "go", "go"]) && !(await page.$('#app [data-act="eye"]')),
    "off: the bar is back"
  );
  ok(/\d/.test((await figs()).text) && /\d/.test((await lastWidget()).balance), "off: figures everywhere again");
  ok(await page.evaluate(() => /\d/.test(checkText())), "off: the balance check names balances again");
  ok(!("said" in (await lastWidget())), "off: the widget's balance is read as it is");
  /* off: leaving Tally changes nothing (a sheet left open to check the bank app keeps what is typed and its question) */
  await tap('#app .acc[data-act="acc-open"][data-v="c"]');
  await page.fill("#sheet #f-actual", "77");
  await leave();
  ok((await page.evaluate(() => $("#sheet #f-actual").value)) === "77", "off: a typed actual balance survives leaving");
  await page.evaluate(() => setArchived("c", true));
  await leave();
  ok(await page.evaluate(() => !!$("#pop").innerHTML), "off: an open question stays");
  await page.evaluate(() => {
    closePop();
    closeSheet();
  });
  await go("liabs");
  await tap('#app [data-act="loan-open"][data-v="L1"]');
  await page.fill("#sheet #f-amt", "12");
  await leave();
  ok((await page.evaluate(() => $("#sheet #f-amt").value)) === "12", "off: a typed payment survives leaving");
  await page.evaluate(() => closeSheet());

  // 12. migrate() keeps the setting only when exactly true; Delete all data keeps it
  const mig = await page.evaluate(() => {
    const base = JSON.parse(JSON.stringify(S));
    return [true, "yes", 1, null, undefined].map(
      v => migrate({ ...base, settings: { ...base.settings, hide: v } }).settings.hide
    );
  });
  ok(J(mig) === J([true, false, false, false, false]), "migrate keeps only true " + J(mig));
  ok(
    await page.evaluate(() => {
      S.settings.hide = true;
      wipeNow();
      return S.settings.hide === true;
    }),
    "Delete all data keeps the preference"
  );

  // the message after a payment says what is still owed: with the balances shown again only for a look, it must not say
  // it any more once Tally was left; its Undo stays
  const loans = await page.evaluate(() => S.loans.length);
  await page.evaluate(s => {
    S = migrate(JSON.parse(s));
    S.settings.hide = true;
    S.loans.push({
      id: "zz",
      ts: 1,
      kind: "lend",
      person: "Sam",
      account: S.accounts[0].id,
      date: today(),
      note: "",
      status: "open",
    });
    S.txns.push({
      id: "zd",
      ts: 2,
      date: today(),
      type: "loan",
      amount: 80,
      account: S.accounts[0].id,
      note: "",
      loan: "zz",
      dir: "out",
      principal: true,
    });
    LOANIX = null;
    commit();
    SHOW_HIDDEN = true;
    V.screen = "assets";
    render();
    loanOpen("zz");
  }, J(demo));
  await page.fill("#f-amt", "30");
  await tap('#sheet [data-act="loan-pay"]');
  const bar1 = await page.evaluate(() => $("#snack").textContent);
  await leave();
  const bar2 = await page.evaluate(() => [$("#snack").textContent, !!$('#snack [data-act="undo"]')]);
  ok(
    /50/.test(bar1) && !/\d/.test(bar2[0]) && bar2[1],
    "left while a message said what is owed: no figure in it any more, Undo still there " + J([loans, bar1, bar2])
  );

  // Hide after: the shell counts the time away (Android.hideIn) and calls tallyHide once it is over
  await page.evaluate(s => {
    window.__hide = [];
    window.Android.hideIn = n => window.__hide.push(n);
    window.__show = [];
    window.Android.balancesShow = on => window.__show.push(on);
    closeSheet();
    S = migrate(JSON.parse(s));
    V.screen = "settings";
    commit();
  }, J(demo));
  const after = '#app [data-act="choices"][data-v="hide-after"]';
  ok(!(await page.$(after)), "Hide balances off: no Hide after");
  await tap('#app [data-act="hide-bal"]');
  ok(
    J(await page.$eval(after, b => [b.textContent, b.getAttribute("aria-label")])) ===
      J(["Right away", "Hide after: Right away"]),
    "on: Hide after beside the switch, right away"
  );
  const reset = () => page.evaluate(() => (window.__hide = []));
  const asked = () => page.evaluate(() => window.__hide);
  /* Android keeps a picture of Tally for the recent apps, and shows it for a moment on coming back: the shell hears of a
     balance as soon as one shows, once, and that none does when Tally is back with them hidden */
  const told = () => page.evaluate(() => window.__show.splice(0));
  await back(); // balances showed above
  await told();
  await go("home");
  await go("history");
  await go("home");
  await leave();
  ok(J(await told()) === "[]", "dots only: the shell isn't told of a balance");
  await tap('#app [data-act="eye"]');
  await go("history");
  await go("home");
  ok(J(await told()) === "[true]", "the eye: it is, once");
  await leave();
  ok(J(await told()) === "[]", "still so as Tally is left: that picture is taken now");
  await back();
  ok(J(await told()) === "[false]", "back with them hidden: no longer");
  await tap('#app .acc[data-act="acc-open"][data-v="b"]');
  ok(J(await told()) === "[true]", "an account tapped shows its own");
  await page.evaluate(() => closeSheet());
  await back();
  ok(J(await told()) === "[false]", "its sheet closed: no longer on the next return");
  /* right away: hidden as Tally is left */
  await tap('#app [data-act="eye"]');
  await reset();
  await leave();
  ok(!/\d/.test((await figs()).text) && J(await asked()) === "[0]", "right away: hidden on leaving, nothing waits");
  /* after 5 minutes: picked in its menu, saved */
  await go("settings");
  await tap(after);
  const menu = await page.$$eval('#pop [data-act="hide-after"]', b =>
    b.map(e => e.textContent + (e.getAttribute("aria-pressed") === "true" ? "*" : ""))
  );
  ok(J(menu) === J(["Right away*", "After 1 min", "After 5 min"]), "its three choices " + J(menu));
  await tap('#pop [data-act="hide-after"][data-v="300"]');
  ok(
    (await page.textContent(after)) === "After 5 min" &&
      (await page.evaluate(() => JSON.parse(localStorage.getItem("tally:v1")).settings.hideAfter)) === 300,
    "5 minutes picked and saved"
  );
  await go("home");
  await reset();
  await leave();
  ok(J(await asked()) === "[0]", "nothing shown: nothing waits " + J(await asked()));
  await tap('#app [data-act="eye"]');
  await reset();
  await leave();
  ok(/\d/.test((await figs()).text), "left with balances shown: they stay " + (await figs()).text.slice(0, 40));
  ok(J(await asked()) === "[300]", "the shell counts the 5 minutes " + J(await asked()));
  await told();
  await back();
  ok(J(await told()) === "[]", "back in time, still shown: no picture yet");
  w = await lastWidget();
  ok(w.balance === DOTS, "the widget stays hidden meanwhile");
  await page.evaluate(() => window.tallyHide());
  ok(
    !/\d/.test((await figs()).text) &&
      (await page.$eval('#app [data-act="eye"]', b => b.ariaLabel)) === "Show balances",
    "the time over: hidden again, the eye closed"
  );
  /* a sheet left open, with something typed in it */
  await tap('#app .acc[data-act="acc-open"][data-v="b"]');
  await page.fill("#sheet #f-actual", "100");
  await leave();
  ok(/\d/.test(await page.textContent("#sheet .hero")), "a tapped account left open keeps its balance");
  await page.evaluate(() => window.tallyHide());
  ok(
    (await page.evaluate(() => !/\d/.test($("#sheet .hero").textContent))) &&
      (await page.inputValue("#sheet #f-actual")) === "100",
    "the time over: hidden, what was typed stays"
  );
  await page.evaluate(() => closeSheet());
  /* Received on Home's ring still goes back to Spent on leaving */
  await page.evaluate(() => ((SHOW_HIDDEN = true), (V.ring = "in"), render()));
  await leave();
  ok(await page.evaluate(() => V.ring === "out" && !hidden()), "the ring is back on Spent, the balances still shown");
  /* a fresh start is always hidden, and the choice stays */
  await page.reload();
  ok(
    !/\d/.test((await figs()).text) && (await page.evaluate(() => S.settings.hideAfter)) === 300,
    "started again: hidden, the choice kept"
  );
  /* a browser, or a shell that doesn't count: right away */
  await page.evaluate(() => {
    delete window.Android.hideIn;
    SHOW_HIDDEN = true;
    render();
  });
  await leave();
  ok(!/\d/.test((await figs()).text), "nobody counts the time: hidden on leaving");
  const waits = await page.evaluate(
    b =>
      [0, 60, 300, 30, "60", -1, null, undefined].map(
        v => migrate({ ...b, settings: { hideAfter: v } }).settings.hideAfter
      ),
    demo
  );
  ok(J(waits) === J([0, 60, 300, 0, 0, 0, 0, 0]), "a backup's choice is kept, anything else is right away " + J(waits));
  ok(
    await page.evaluate(() => {
      wipeNow();
      return S.settings.hideAfter === 300;
    }),
    "Delete all data keeps it too"
  );

  ok(errors.length === 0, "no page errors " + J(errors));
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
