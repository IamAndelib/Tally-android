# Type checking as a guardrail (1.5.2, item 9)

Decided by the maintainer on 2026-11-13 (option 1 of the assessment): TypeScript's checker reads the page's existing
JavaScript and reports mistakes, nothing more. No `.ts` files, no build step, no change to what runs or ships: the APK,
the F-Droid recipe and reproducible builds stay as they are.

## How it is set up

- `typescript` is a dev dependency of `tests/` (like ESLint and Prettier), pinned to an exact version.
- `tests/tsconfig.json`: `allowJs` + `checkJs` + `noEmit` over the scripts in `index.html`'s order, `lib` ES2022 and
  the DOM (WebView 87 has what ES2022's `Intl.Segmenter` and `Intl.supportedValuesOf` need; the code checks for them
  anyway). Default mode first (`strict: false`); strict later, file by file.
- `tests/types/tally.d.ts`: what the scripts share that the checker can't see: the `Android` bridge (kept in step with
  `MainActivity.java`'s `@JavascriptInterface` methods) and the `window` globals and hooks. It lives with the tests,
  never in `app/src/main/assets`, so nothing extra reaches the APK.
- `npm run types` runs `tsc -p .`; `npm run lint` runs it too, so CI fails on a new problem.
- JSDoc only where the checker needs it: an event's target read as an element, objects that gain a field after they
  are made, a cast at a DOM query that must be an input. A problem that turns out to be a real bug is fixed on its own,
  with a test, and noted here.

## Steps

- [x] Count today's problems (2026-11-28): 238 in default mode; the declarations file alone leaves 141 (95 "property
      doesn't exist": event targets and objects given fields later; 19 argument types; the rest small).
- [x] Add `typescript`, `tsconfig.json` and `npm run types`.
- [x] Clear the 141, file by file, with JSDoc; any real bug fixed separately with its test.
      Done 2026-11-28: JSDoc casts and `@type` notes, plus a few rewrites that run the same (`+date` in arithmetic,
      `String(bool)` for an attribute, `"10"` for `parseFloat`, a slice's `start: 0` set before it is computed). No real
      bug turned up. A misspelled bridge call (`setReminder`) is now caught, with "Did you mean 'setReminders'?".
- [x] `npm run lint` runs the checker; CONTRIBUTING (Conventions) and CLAUDE.md say so.
- [ ] Later (not in 1.5.2): strict mode, file by file.
