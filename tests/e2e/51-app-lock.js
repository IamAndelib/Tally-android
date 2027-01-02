// App lock (#42; docs/specs/app-lock.md). Settings → Privacy shows Lock Tally above Hide balances only where the shell
// has the lock (Android.lockState). Its switch asks the shell (Android's prompt is native) and shows the state the
// shell answers through window.tallyLock; Lock after (right away, 1 minute, 5 minutes) shows while the lock is on.
// Without a screen lock on the phone, the line under the switch says to set one, and the switch opens the phone's
// security settings.
// While Lock Tally is on, what leaves Tally stays private as with Hide balances: dots on the widget, no names or
// figures in the balance check's notification, and no names or amounts in loan reminders. In a browser (no shell)
// the rows are left out.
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
/* a reminder without a figure: its days alone, or dots (a monthly one) */
const bare = d => (d.days ? !/amount|left|fmt/.test(JSON.stringify(d)) : d.amount === DOTS);
const src = fs.readFileSync(path.join(__dirname, "..", "media.js"), "utf8"),
  demo = new Function(src.slice(src.indexOf("const pad"), src.indexOf("/* each picture")) + "; return demo();")();

(async () => {
  const browser = await chromium.launch(launchOptions);
  const errors = [];
  /* a page whose fake shell keeps the lock as AppLock does: `can` = the phone has a screen lock; setLock answers at
     once, as if Android's prompt had been passed (or, with `cancel`, dismissed) */
  const open = async (shell, can) => {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "en-US" });
    await ctx.addInitScript(
      ([s, shell, can]) => {
        window.__w = [];
        window.__r = [];
        window.__calls = [];
        window.__lock = { on: false, after: 0, can };
        window.__cancel = false;
        window.Android = {
          getColors: () => null,
          setBars() {},
          setWidget(j) {
            window.__w.push(JSON.parse(j));
          },
          setReminders(j) {
            window.__r.push(JSON.parse(j));
          },
          openSetting(k) {
            window.__calls.push(["openSetting", k]);
          },
        };
        if (shell)
          Object.assign(window.Android, {
            lockState: () => JSON.stringify(window.__lock),
            setLock(on) {
              window.__calls.push(["setLock", on]);
              if (!window.__cancel && window.__lock.can) window.__lock.on = on;
              setTimeout(() => window.tallyLock && window.tallyLock(Object.assign({}, window.__lock)), 0);
            },
            setLockAfter(sec) {
              window.__calls.push(["setLockAfter", sec]);
              window.__lock.after = sec;
            },
          });
        if (!localStorage.getItem("tally:v1")) localStorage.setItem("tally:v1", s);
      },
      [J(demo), shell, can]
    );
    const page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(appUrl);
    await page.evaluate(() => {
      V.screen = "settings";
      render();
    });
    return { ctx, page };
  };
  const rows = page =>
    page.evaluate(() => {
      const sw = [...document.querySelectorAll("#app .sw")].map(b => b.dataset.act);
      const lock = document.querySelector('#app [data-act="lock"]');
      return {
        sw,
        on: lock && lock.getAttribute("aria-checked"),
        hint: lock && (lock.closest(".setrow").querySelector(".s") || {}).textContent,
        after: (document.querySelector('#app [data-act="choices"][data-v="lock-after"]') || {}).textContent,
      };
    });

  /* no shell: no lock rows, Hide balances as before */
  {
    const { ctx, page } = await open(false, true);
    const r = await rows(page);
    ok(!r.sw.includes("lock") && r.sw.includes("hide-bal"), "without the shell's lock, Settings leaves Lock Tally out");
    await ctx.close();
  }

  /* a phone with a screen lock */
  {
    const { ctx, page } = await open(true, true);
    let r = await rows(page);
    ok(
      r.sw.indexOf("lock") >= 0 && r.sw.indexOf("lock") + 1 === r.sw.indexOf("hide-bal"),
      "Lock Tally sits right above Hide balances"
    );
    ok(r.on === "false" && !r.after, "off by default, without Lock after");
    ok(r.hint === "Fingerprint, face or your screen lock", "its line says how it unlocks: " + r.hint);
    const w0 = await page.evaluate(() => window.__w[window.__w.length - 1]);
    ok(w0.balance !== DOTS, "with both off, the widget shows the balance");

    await page.evaluate(() => (window.__cancel = true));
    await page.click('#app [data-act="lock"]');
    await page.waitForTimeout(250);
    r = await rows(page);
    ok(r.on === "false", "a cancelled prompt leaves the switch off");
    await page.evaluate(() => (window.__cancel = false));

    await page.click('#app [data-act="lock"]');
    await page.waitForTimeout(250);
    r = await rows(page);
    ok(r.on === "true", "a passed prompt turns it on");
    ok(r.after === "Right away", "Lock after shows beside it, right away: " + r.after);
    const snack = await page.evaluate(() => document.querySelector("#snack").textContent);
    ok(!snack, "no message when it turned on");

    await page.click('#app [data-act="choices"][data-v="lock-after"]');
    const menu = await page.$$eval('#pop [data-act="lock-after"]', b =>
      b.map(x => x.textContent + (x.getAttribute("aria-pressed") === "true" ? "*" : ""))
    );
    ok(J(menu) === J(["Right away*", "After 1 min", "After 5 min"]), "its three choices: " + J(menu));
    await page.click('#pop [data-act="lock-after"][data-v="60"]');
    await page.waitForTimeout(150);
    r = await rows(page);
    ok(r.after === "After 1 min" && !(await page.$("#pop .hmenu")), "1 minute chosen, the menu closed");
    ok(
      J(await page.evaluate(() => window.__calls.filter(c => c[0] === "setLockAfter"))) === J([["setLockAfter", 60]]),
      "the shell keeps 60 seconds"
    );

    /* what leaves Tally while locked: Hide balances is still off */
    const out = await page.evaluate(() => ({
      hide: S.settings.hide === true,
      w: window.__w[window.__w.length - 1],
      r: window.__r[window.__r.length - 1],
    }));
    ok(!out.hide, "Hide balances stays off: two separate switches");
    ok(out.w.balance === DOTS && out.w.said === "balance hidden", 'the widget shows dots, read as "balance hidden"');
    ok(out.r.check.text === "Tap to check", "the balance check's notification carries no names or figures");
    ok(
      out.r.dues.length > 0 && out.r.dues.every(d => d.who === "" && bare(d)),
      "loan reminders carry no names or amounts"
    );
    ok(
      await page.evaluate(() => !document.querySelector('#app [data-act="eye"]')),
      "Tally's own screens keep their figures (no eye without Hide balances)"
    );

    /* Hide balances on top: dots in Tally too, the eye one tap */
    await page.click('#app [data-act="hide-bal"]');
    await page.waitForTimeout(150);
    ok(await page.evaluate(() => S.settings.hide === true && LOCK.on === true), "both switches on together");

    /* Hide balances off while the lock stays on: still private outside Tally (either switch keeps it so) */
    await page.click('#app [data-act="hide-bal"]');
    await page.waitForTimeout(150);
    const one = await page.evaluate(() => ({
      w: window.__w[window.__w.length - 1],
      r: window.__r[window.__r.length - 1],
    }));
    ok(
      one.w.balance === DOTS && one.r.dues.every(d => d.who === "" && bare(d)),
      "Hide balances off, the lock still on: the widget and reminders stay private"
    );

    /* the lock off: everything back */
    await page.click('#app [data-act="lock"]');
    await page.waitForTimeout(250);
    r = await rows(page);
    const back = await page.evaluate(() => ({
      w: window.__w[window.__w.length - 1],
      r: window.__r[window.__r.length - 1],
    }));
    ok(r.on === "false" && !r.after, "turned off, Lock after goes");
    ok(
      back.w.balance !== DOTS && back.r.dues.some(d => d.who) && back.r.check.text !== "Tap to check",
      "names and figures leave Tally again"
    );

    /* Hide balances alone hides the amounts but keeps the name (only the lock says "Someone") */
    await page.click('#app [data-act="hide-bal"]');
    await page.waitForTimeout(150);
    const hb = await page.evaluate(() => window.__r[window.__r.length - 1]);
    ok(
      hb.dues.some(d => d.who) && hb.dues.every(bare),
      "Hide balances alone: loan reminders keep the name, the amounts hidden"
    );
    await ctx.close();
  }

  /* the phone's screen lock removed while the lock was on: the shell turns it off (AppLock.on), and Tally says so */
  {
    const { ctx, page } = await open(true, true);
    await page.click('#app [data-act="lock"]');
    await page.waitForTimeout(250);
    ok((await rows(page)).on === "true", "on, with a screen lock");
    await page.evaluate(() => {
      window.__lock = { on: false, after: 0, can: false };
      window.tallyResume();
    });
    await page.waitForTimeout(150);
    const r = await rows(page);
    const out = await page.evaluate(() => ({
      w: window.__w[window.__w.length - 1],
      r: window.__r[window.__r.length - 1],
    }));
    ok(
      r.on === "false" && !r.after && r.hint === "Set a screen lock in your phone’s settings first",
      "back without a screen lock: the switch is off, its line says to set one"
    );
    ok(out.w.balance !== DOTS && out.r.dues.some(d => d.who), "and the widget and reminders show their figures again");
    await ctx.close();
  }

  /* asked to lock, and the shell answers there's no screen lock after all (removed meanwhile): it says so */
  {
    const { ctx, page } = await open(true, true);
    await page.evaluate(() => {
      window.Android.setLock = () => {
        window.__lock.can = false;
        setTimeout(() => window.tallyLock(Object.assign({}, window.__lock)), 0);
      };
    });
    await page.click('#app [data-act="lock"]');
    await page.waitForTimeout(250);
    ok(
      (await page.evaluate(() => document.querySelector("#snack").textContent)).includes(
        "Set a screen lock in your phone’s settings first"
      ),
      "a message says to set a screen lock"
    );
    await ctx.close();
  }

  /* a phone without a screen lock */
  {
    const { ctx, page } = await open(true, false);
    let r = await rows(page);
    ok(
      await page.evaluate(() => {
        const b = document.querySelector('#app [data-act="lock"]');
        return (
          document.getElementById(b.getAttribute("aria-describedby")).textContent ===
          b.closest(".setrow").querySelector(".s").textContent
        );
      }),
      "TalkBack reads the line with the switch"
    );
    ok(
      r.hint === "Set a screen lock in your phone’s settings first",
      "its line says to set a screen lock first: " + r.hint
    );
    await page.click('#app [data-act="lock"]');
    await page.waitForTimeout(250);
    r = await rows(page);
    const calls = await page.evaluate(() => window.__calls);
    ok(
      r.on === "false" && J(calls) === J([["openSetting", "lock"]]),
      "tapping it opens the phone's security settings, and it stays off: " + J(calls)
    );
    /* a screen lock set meanwhile: back in Tally, the switch can be turned on */
    await page.evaluate(() => {
      window.__lock.can = true;
      window.tallyResume();
    });
    await page.waitForTimeout(150);
    r = await rows(page);
    ok(r.hint === "Fingerprint, face or your screen lock", "back from setting one, its line says how it unlocks");
    await ctx.close();
  }

  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.join(" | ") : ""));
  await browser.close();
  if (fails) {
    console.log(fails + " failed");
    process.exit(1);
  }
  console.log("all passed");
})();
