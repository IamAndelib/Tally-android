// theme.js: the wallpaper palette (Android 12+) turned into Material 3's role colours, light and dark; colours inked
// to read on the page's surface; the system bars told the surface colour; the phone's text size followed, capped.
const fs = require("fs");
const path = require("path");
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
/* a made-up wallpaper palette: five ramps of 13 tones (100 … 0), as Android's getColors() sends them */
const ramp = (r, g, b) =>
  [100, 99, 95, 90, 80, 70, 60, 50, 40, 30, 20, 10, 0].map(t => {
    const f = t / 100,
      c = v => Math.round(t >= 50 ? v + (255 - v) * (2 * f - 1) : v * 2 * f);
    return "#" + [r, g, b].map(v => c(v).toString(16).padStart(2, "0")).join("");
  });
const PALETTE = {
  a1: ramp(30, 90, 200),
  a2: ramp(90, 100, 140),
  a3: ramp(160, 60, 150),
  n1: ramp(118, 118, 122),
  n2: ramp(110, 112, 125),
};

(async () => {
  const browser = await chromium.launch(launchOptions);
  const errors = [];
  /* a page with the shell's colours (pal: a palette, or what getColors returns), its text size and its dark mode */
  const open = async ({ pal = null, scale, dark = false } = {}) => {
    const ctx = await browser.newContext({
      viewport: { width: 393, height: 852 },
      colorScheme: dark ? "dark" : "light",
    });
    await ctx.addInitScript(
      ([pal, scale]) => {
        window.__bars = [];
        window.Android = {
          getColors: () => (pal == null ? null : typeof pal === "string" ? pal : JSON.stringify(pal)),
          setBars: (c, d) => window.__bars.push([c, d]),
          setReminders() {},
          takeActions: () => "[]",
        };
        if (scale !== undefined) window.Android.fontScale = () => scale;
      },
      [pal, scale]
    );
    const page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(appUrl);
    return { ctx, page };
  };

  // ---- the colour arithmetic
  {
    const { ctx, page } = await open();
    const r = await page.evaluate(() => ({
      round: rgbHex(hexRgb("#1a2b3c")),
      bw: contrast("#000000", "#ffffff"),
      same: contrast("#777777", "#777777"),
      lum: [lumOf("#000000"), lumOf("#ffffff")],
      ends: [
        tone(
          [
            "#ffffff",
            "#eeeeee",
            "#dddddd",
            "#cccccc",
            "#bbbbbb",
            "#aaaaaa",
            "#999999",
            "#888888",
            "#777777",
            "#666666",
            "#555555",
            "#444444",
            "#000000",
          ],
          100
        ),
        tone(
          [
            "#ffffff",
            "#eeeeee",
            "#dddddd",
            "#cccccc",
            "#bbbbbb",
            "#aaaaaa",
            "#999999",
            "#888888",
            "#777777",
            "#666666",
            "#555555",
            "#444444",
            "#000000",
          ],
          0
        ),
      ],
      /* between tone 10 (#444444) and 0 (#000000): 6 is 40% of the way down */
      mid: tone(
        [
          "#ffffff",
          "#eeeeee",
          "#dddddd",
          "#cccccc",
          "#bbbbbb",
          "#aaaaaa",
          "#999999",
          "#888888",
          "#777777",
          "#666666",
          "#555555",
          "#444444",
          "#000000",
        ],
        6
      ),
    }));
    ok(r.round === "#1a2b3c", "hex → rgb → hex keeps the colour: " + r.round);
    ok(Math.abs(r.bw - 21) < 0.001 && r.same === 1, "contrast: black on white is 21:1, a colour on itself 1:1");
    ok(r.lum[0] === 0 && Math.abs(r.lum[1] - 1) < 1e-9, "luminance runs from 0 (black) to 1 (white)");
    ok(r.ends[0] === "#ffffff" && r.ends[1] === "#000000", "tone 100 and 0 are the ramp's ends");
    ok(r.mid === "#292929", "a tone between two steps is mixed in proportion: tone 6 → " + r.mid);
    await ctx.close();
  }

  // ---- inkOn: any colour as small text, readable (4.5:1) on the light and the dark surface, its hue kept
  for (const dark of [false, true]) {
    const { ctx, page } = await open({ dark });
    const r = await page.evaluate(() => {
      const bg = getComputedStyle(document.documentElement).getPropertyValue("--surface").trim(),
        cols = PALETTE.concat(["#ffeb3b", "#80deea", "#212121", "#f5f5f5", "#2e7d32"]),
        low = cols.map(c => [c, inkOn(c), contrast(inkOn(c), bg)]).filter(x => x[2] < 4.5);
      /* one already readable stays as it is */
      const sure = lumOf(bg) > 0.18 ? "#000000" : "#ffffff";
      return { bg, low, sure: inkOn(sure) === sure, bad: inkOn("not a colour") === "not a colour", n: cols.length };
    });
    const theme = dark ? "dark" : "light";
    ok(
      r.low.length === 0,
      theme + ": all " + r.n + " colours read at 4.5:1 or more on " + r.bg + " " + JSON.stringify(r.low)
    );
    ok(r.sure && r.bad, theme + ": a readable colour is kept as it is, something that isn't a colour too");
    await ctx.close();
  }

  // ---- a wallpaper palette becomes the role colours, light and dark; the bars get the surface
  {
    const { ctx, page } = await open({ pal: PALETTE });
    const r = await page.evaluate(pal => {
      const css = $("#dyn").textContent,
        surf = getComputedStyle(document.documentElement).getPropertyValue("--surface").trim();
      return {
        light: css.includes("--primary:" + tone(pal.a1, 40)) && css.includes("--surface:" + tone(pal.n1, 98)),
        dark: css.includes("--primary:" + tone(pal.a1, 80)) && css.includes("--surface:" + tone(pal.n1, 6)),
        both: css.includes("prefers-color-scheme:dark") && css.includes('[data-theme="dark"]'),
        surf,
        want: tone(pal.n1, 98),
        bars: window.__bars[window.__bars.length - 1],
      };
    }, PALETTE);
    ok(
      r.light && r.dark && r.both,
      "the palette gives light and dark role colours, for the system's mode and Tally's own"
    );
    ok(r.surf === r.want, "the page's surface is the palette's (tone 98 of n1): " + r.surf);
    ok(
      !!r.bars && r.bars[0] === r.want && r.bars[1] === false,
      "the system bars get that surface, light: " + JSON.stringify(r.bars)
    );
    await ctx.close();
  }

  // ---- the widget's + (and Unlock) takes the accent the open tab does: a phone's first and second can be blue and brown
  for (const dir of ["values-v31", "values-night-v31"]) {
    const xml = fs.readFileSync(path.join(__dirname, "../../app/src/main/res", dir, "colors.xml"), "utf8"),
      from = ["w_btn_bg", "w_btn_fg"].map(
        k => (xml.match(new RegExp('"' + k + '">@android:color/(\\w+?)_\\d+<')) || [])[1]
      );
    ok(
      from.every(a => a === "system_accent2"),
      dir + ": the widget's + follows the open tab's accent " + JSON.stringify(from)
    );
  }

  // ---- no palette, a broken one, or unreadable text: Tally's own colours, nothing thrown
  for (const pal of [null, "{not json", JSON.stringify({ ...PALETTE, n2: PALETTE.n2.slice(0, 5) })]) {
    const { ctx, page } = await open({ pal });
    const css = await page.evaluate(() => $("#dyn").textContent);
    ok(
      css === "",
      "no usable palette (" + (pal === null ? "none" : pal.slice(0, 12)) + "…): the baseline colours stay"
    );
    await ctx.close();
  }

  // ---- light or dark: the phone's mode by default, Tally's own choice over it
  {
    const { ctx, page } = await open({ pal: { ...PALETTE, dark: true } });
    const r = await page.evaluate(() => {
      const a = document.documentElement.dataset.theme,
        bar = window.__bars[window.__bars.length - 1];
      S.settings.theme = "light";
      applyTheme();
      const b = document.documentElement.dataset.theme;
      S.settings.theme = "system";
      onSystemTheme({ ...SYS, dark: false });
      return { a, bar, b, c: document.documentElement.dataset.theme };
    });
    ok(
      r.a === "dark" && r.bar && r.bar[1] === true,
      "the phone in dark mode: Tally is dark, the bars told so " + JSON.stringify(r.bar)
    );
    ok(r.b === "light", "Settings → Light wins over the phone's dark mode");
    ok(r.c === "light", "back to the phone's mode, which turned light: light");
    await ctx.close();
  }

  // ---- the phone's text size, between 0.85 and TEXT_MAX
  for (const [scale, px] of [
    [undefined, 16],
    [1.15, 18.4],
    [2, 16 * 1.3],
    [0.5, 16 * 0.85],
    [0, 16],
  ]) {
    const { ctx, page } = await open({ scale });
    const got = await page.evaluate(() => parseFloat(document.documentElement.style.fontSize || "16"));
    ok(
      Math.abs(got - px) < 0.01,
      "text size " + (scale === undefined ? "unknown" : scale) + " → root " + got + "px (" + px + ")"
    );
    await ctx.close();
  }

  ok(errors.length === 0, "no page errors " + JSON.stringify(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exitCode = fails ? 1 : 0;
})().catch(e => {
  console.error(e);
  process.exit(1);
});
