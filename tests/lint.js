#!/usr/bin/env node
// Lints the app's scripts the way the page loads them: every <script src> of index.html, in order, sharing one
// global scope. So a name defined in one file and used in another is fine, but a typo or a leftover is not.
// The stylesheets are checked for selectors the oldest supported WebView can't read. Problems are reported as
// file:line. English texts (en.json, values/strings.xml) are checked for straight quotes. Exits 1 on any error.

const fs = require("fs");
const path = require("path");
const { ESLint } = require("eslint");
const globals = require("globals");

const ASSETS = path.resolve(__dirname, "../app/src/main/assets");
const html = fs.readFileSync(path.join(ASSETS, "index.html"), "utf8");
const files = [...html.matchAll(/<script src="([^"]+)"/g)]
  .map(m => m[1])
  .filter(f => f !== "js/icons.js" && !f.startsWith("js/i18n/"));

// one text, plus where each file starts in it
let text = "";
const starts = [];
for (const f of files) {
  starts.push({ file: "app/src/main/assets/" + f, line: text.split("\n").length });
  text += fs.readFileSync(path.join(ASSETS, f), "utf8") + "\n";
}
const where = line => {
  let s = starts[0];
  for (const x of starts) if (x.line <= line) s = x;
  return s.file + ":" + (line - s.line + 1);
};

/* every icon asked for by name, ic("lock") or ic(open ? "down" : "right"), has a drawing in core.js's P (a name without
   one draws nothing, silently) */
function iconsMissing() {
  const set = text.slice(text.indexOf("\nconst P = "));
  const has = new Set([...set.slice(0, set.indexOf("\n};")).matchAll(/^ {2}"?(\w+)"?:/gm)].map(m => m[1]));
  let n = 0;
  for (const m of text.matchAll(/\bic\(((?:[^()]|\([^()]*\))*)\)/g))
    for (const [, name] of m[1].matchAll(/"(\w+)"/g))
      if (!has.has(name)) {
        n++;
        console.log(`${where(text.slice(0, m.index).split("\n").length)}  no drawing for the icon "${name}"`);
      }
  return n;
}

(async () => {
  const eslint = new ESLint({
    overrideConfigFile: true,
    overrideConfig: {
      languageOptions: {
        ecmaVersion: 2022,
        sourceType: "script",
        globals: { ...globals.browser, Android: "readonly" },
      },
      rules: {
        "no-undef": "error",
        "no-unused-vars": ["error", { args: "none", caughtErrors: "none" }],
        "no-redeclare": "error",
        "no-shadow": "error",
        "no-dupe-keys": "error",
        "no-duplicate-case": "error",
        "no-unreachable": "error",
        "no-self-assign": "error",
        "no-self-compare": "error",
        "no-const-assign": "error",
        "no-func-assign": "error",
        "no-cond-assign": ["error", "except-parens"],
        "no-eval": "error",
        "no-implied-eval": "error",
        "no-new-func": "error",
      },
    },
  });
  const [result] = await eslint.lintText(text);
  for (const m of result.messages) console.log(`${where(m.line)}:${m.column}  ${m.message}  (${m.ruleId})`);
  let errors = result.messages.length;
  // numbers, dates and names in the locale Tally chose (LOC.fmt), never the web view's default (see js/i18n.js)
  text.split("\n").forEach((l, i) => {
    if (/toLocale\w*String\(\s*(\)|undefined)|new Intl\.\w+\(\s*(\)|undefined)/.test(l) && ++errors)
      console.log(`${where(i + 1)}  a locale is needed here: LOC.fmt`);
  });
  // selectors newer than the oldest supported WebView (87): it drops a whole rule over one it can't read
  for (const m of html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)) {
    const css = fs
      .readFileSync(path.join(ASSETS, m[1]), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, c => c.replace(/[^\n]/g, " ")); // comments out, lines kept
    css.split("\n").forEach((l, i) => {
      const s = l.match(/:(is|where|has)\(/);
      if (s && ++errors) console.log(`app/src/main/assets/${m[1]}:${i + 1}  ${s[0]}) needs WebView 88 or later`);
    });
  }
  // English texts take curly apostrophes and quotes (’ “ ”, docs/design.md §12), never straight ones; no text holds
  // markup (32-i18n-static), so a straight quote is always a typo. Android's file: inside each <string>, \' or \" too.
  const ROOT = path.resolve(__dirname, "..");
  const flat = (o, pre = "") =>
    Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? flat(v, pre + k + ".") : [[pre + k, v]]));
  for (const [k, v] of flat(JSON.parse(fs.readFileSync(path.join(ROOT, "l10n/web/en.json"), "utf8"))))
    if (/['"]/.test(v) && ++errors) console.log(`l10n/web/en.json  ${k}: a straight quote, use ’ “ ”: ${v}`);
  const xml = fs.readFileSync(path.join(ROOT, "app/src/main/res/values/strings.xml"), "utf8");
  for (const m of xml.matchAll(/<string name="(\w+)"[^>]*>([\s\S]*?)<\/string>/g))
    if (/['"]/.test(m[2]) && ++errors)
      console.log(`app/src/main/res/values/strings.xml  ${m[1]}: a straight quote, use ’ “ ”: ${m[2]}`);
  errors += iconsMissing();
  console.log(errors ? `\n${errors} problem(s)` : `lint: ${files.length} scripts, no problems`);
  process.exit(errors ? 1 : 0);
})();
