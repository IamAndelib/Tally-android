// Shared setup for the end-to-end suites.
//
// Every suite is a plain Node script that drives the web app in headless Chromium, with a
// stubbed `window.Android` bridge standing in for the native shell. Run them all with
// `npm test` from tests/ (see run.js), which serves the app and sets TALLY_URL.
//
// Environment:
//   TALLY_URL      page to open (default: http://localhost:8765/index.html)
//   CHROMIUM_PATH  Chromium binary to use instead of Playwright's own download
//   TALLY_TODAY    the date the suites run on (default 2026-06-17, a mid-month Wednesday), e.g. 2026-10-01 to
//                  check the first of a month
//   TALLY_TIME     the time of day a suite starts at (default: the real one), e.g. 00:05 to check just after midnight
//
// Language: every page shows Tally's English texts unless a context asks for others with `uiLang` (the browser's
// languages, e.g. { uiLang: "de" } or { uiLang: ["nb", "de"] }); the context's `locale` still sets how numbers and
// dates are written, as on a phone whose language Tally isn't translated into. A text missing from the catalogue fails
// the suite.
//
// Test clock: so results don't depend on the day they run, both the suites (Node) and every page see TALLY_TODAY as
// today, at the real time of day (or from TALLY_TIME on); time still passes normally. Every context also gets Node's time
// zone (unless a suite asks for another with `timezoneId`), so both sides agree on where midnight falls.

const fs = require("fs");
const path = require("path");
const playwright = require("playwright");

const appUrl = process.env.TALLY_URL || "http://localhost:8765/index.html";
const launchOptions = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};

const today = process.env.TALLY_TODAY || "2026-06-17";
if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new Error("TALLY_TODAY must be YYYY-MM-DD, not " + today);
const time = process.env.TALLY_TIME || "";
if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error("TALLY_TIME must be HH:MM, not " + time);
/* the same wall-clock time on TALLY_TODAY (setFullYear keeps it across a daylight-saving change, where a difference of
   midnights would move it by an hour, onto the wrong day near midnight) */
const shift = (() => {
  const [y, m, d] = today.split("-").map(Number),
    now = new Date(),
    then = new Date(now.getTime());
  then.setFullYear(y, m - 1, d);
  if (time) then.setHours(...time.split(":").map(Number), 0, 0);
  return then.getTime() - now.getTime();
})();
/* the same Date, moved by `shift` ms whenever it means "now"; runs in Node and, as a string, in every page */
function shiftDate(ms) {
  const Real = Date;
  class TestDate extends Real {
    constructor(...a) {
      if (a.length) super(...a);
      else super(Real.now() + ms);
    }
    static now() {
      return Real.now() + ms;
    }
  }
  globalThis.Date = TestDate;
}
shiftDate(shift);
/* the suites' own time zone: Chromium picks its own from the system, which can differ from Node's (e.g. when TZ is
   set oddly), so a date written by the suites and read by the page could land on different days */
const NODE_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
const clockScript = "(" + shiftDate.toString() + ")(" + shift + ")";

/* a missing text or value reported by js/i18n.js fails the suite, whatever its own checks said */
let i18nErrors = 0;
process.on("exit", () => {
  if (i18nErrors) process.exitCode = 1;
});

/* playwright's chromium, with the test clock and the texts' language in every browser context */
const chromium = {
  async launch(opts) {
    const browser = await playwright.chromium.launch(opts);
    const newContext = browser.newContext.bind(browser);
    browser.newContext = async (o = {}) => {
      const { uiLang = "en", ...rest } = o;
      const ctx = await newContext({ ...rest, timezoneId: rest.timezoneId || NODE_TZ });
      await ctx.addInitScript(clockScript);
      await ctx.addInitScript(l => {
        Object.defineProperty(Navigator.prototype, "languages", { get: () => l, configurable: true });
        Object.defineProperty(Navigator.prototype, "language", { get: () => l[0], configurable: true });
      }, [].concat(uiLang));
      ctx.on("console", m => {
        if (m.type() === "error" && m.text().startsWith("i18n: ")) {
          i18nErrors++;
          console.log("FAIL " + m.text());
        }
      });
      return ctx;
    };
    return browser;
  },
};

/** Screenshots land in tests/e2e/output/<suite>/ (git-ignored). */
function outDir(name) {
  const dir = path.join(__dirname, "output", name);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Past the two sheets that follow a new notebook's first account (71-first-use.js), leaving the usual categories. */
async function skipFirstUse(page) {
  await page.waitForSelector("#sheet .step");
  await page.waitForTimeout(330); // sooner, a tap where the last one was is the second of a double tap
  await page.click('#sheet [data-act="close"]');
  await page.waitForTimeout(330);
}

/* ---- what most suites share (new suites use these; older ones move over when they are next changed) */

/* a check: PASS or FAIL with its message; any FAIL fails the suite when it ends */
let fails = 0;
function ok(c, m) {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
  return !!c;
}
const failures = () => fails;
process.on("exit", () => {
  if (fails) process.exitCode = 1;
});

/* the native shell, stubbed in the page: what Tally sends the widget and the reminders is kept, newest last, in
   window.__w and window.__r */
function androidStub() {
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
}

/* A browser with one page of Tally (a 393 × 852 phone in en-US unless o says otherwise: viewport, locale, uiLang,
   and any other context option), the shell stubbed; o.state, a notebook, is what the page finds saved on its first
   start. Returns the page, its errors (page errors, collected) and the helpers below bound to it. */
async function launch(o = {}) {
  const { state, ...ctxOpts } = o;
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "en-US", ...ctxOpts });
  await ctx.addInitScript(androidStub);
  if (state)
    await ctx.addInitScript(s => {
      if (!localStorage.getItem("tally:v1")) localStorage.setItem("tally:v1", s);
    }, JSON.stringify(state));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  return {
    browser,
    ctx,
    page,
    errors,
    load: st => load(page, st),
    tap: (sel, ms) => tap(page, sel, ms),
    leave: () => leave(page),
  };
}
/* a notebook put in place as a restore would (migrate()), on Home with nothing open */
const load = (page, st) =>
  page.evaluate(o => {
    closeSheet2();
    closeSheet();
    closePop();
    S = migrate(o);
    RBC = LPC = null;
    commit();
    V.screen = "home";
    V.open = "";
    render();
  }, st);
/* a tap, then the time its answer takes to draw */
async function tap(page, sel, ms = 250) {
  await page.click(sel);
  await page.waitForTimeout(ms);
}
/* Tally leaves the screen (another app, the home screen, the phone locked) */
const leave = page =>
  page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    delete document.hidden;
  });

module.exports = {
  chromium,
  appUrl,
  launchOptions,
  outDir,
  skipFirstUse,
  ok,
  failures,
  androidStub,
  launch,
  load,
  tap,
  leave,
};
