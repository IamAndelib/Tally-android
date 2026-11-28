# Tally roadmap

- **1.4.4** · the calculator closes when another field takes the focus (a fix release, 2026-11-06)
- **1.5.0** · fixes, Year view, search, account colours and order, History's filters, all time and archive, charges
  and extras (data version 8), Summary's day pie and opened rows, polish (released 2026-11-14) ·
  docs/plans/2026-11-01-release-1.5.0.md, docs/plans/2026-11-13-release-review-fixes.md
- **1.5.1** · Received opens on its categories as Spent does; the transfer's swap icon centred (2026-11-14)
- **1.5.2**, a point release from what the 1.5.0 reviews found (fixes and under the hood; no new screens; released
  2026-11-29) · docs/plans/2026-11-22-release-1.5.2.md
  - Built: a monthly loan reminder missed while the phone was off comes as soon as it is back on (once), and a loan
    written down after its reminder time isn't reminded at once (`MonthlyDue.java`, JUnit); one "due" wording in every
    language; History edits as quick far down as at the top; search's first keystroke prepared while the field waits;
    one recent-search slot per search; Undo for an asset's value; the place kept after a delete deep in a long list;
    TypeScript's checker over the JavaScript in lint and CI.
  - A pre-release review (five independent reviews) found nothing blocking; its fixes shipped in 1.5.2, the rest moved
    to 1.6.0. Item 10's file splits, near-copies and shared test scaffolding move to the start of 1.6.0 (with PR #55).
    Still open: the native-speaker check of the texts.
- **1.6.0**, "what's coming": planning, limits and hiding balances · exit: maintainer-tested on a phone · design
  draft: docs/plans/2026-11-29-release-1.6.0.md (2026-11-29, to be gone through with the maintainer). The draft adds
  #63 (income expected), #64 (pending entries) and #65 (a backdated entry taken out of a balance fix), and moves the
  security work below (except #54) and #52's cards to **1.7.0**.
  - First, under the hood (from 1.5.2): the file splits (`rows.js`, `addons.js`, `settings.js`), the near-copies
    merged and shared test scaffolding in `harness.js`, done while carrying PR #55 in.
  - Budgeting / planning: the Plan tab with repeating items and what's due. Starts from PR #55 (kur0gir1, 2026-11-18:
    `claude/plan-wip` rebased on 1.5.1 as data format v9, with payees on repeating items), kept with its author's name,
    then the design round (mock-ups) and the fixes its review found: every text in the catalogue in nine languages,
    Home's layout, the v8 notes and a test restoring a real older backup. Covers #26 recurring and future-dated
    entries, #24 budget account, #44 money owed for a bill or a service (no loan behind it), #57 reminders that repeat
    (rent, pocket money: a repeating item's reminder) and #58 a budget per category and period. #57's and #58's
    authors were asked to wait for this rather than send PRs of their own (2026-11-22).
  - Unmerged and probably related: `claude/clever-shannon-1and6w`, credit card bills and extra loan repayments as
    income or spending (1 commit, 846 lines, 2026-10-09). Maintainer to decide whether it joins 1.6.0. Its "extra loan
    repayments" part is superseded: main already handles extras as intended (docs/decisions.md); take only the
    credit card bills, if anything. #52 asks for the same and more: a card's limit, its bill paid from another
    account, the statement day and payment day, and instalments (the maintainer is researching how people use cards).
  - Security and privacy: password-protected backups (#42, notes: docs/specs/42-protected-backups.md), keeping
    several backups instead of one (asked in #42), app lock (fingerprint / screen lock), and hiding balances in the
    app and the widget (#54; promised to its author for the next feature release).
  - **Format clash (P1 when merging):** plan-wip uses saved-data format v7 for `repeats`, but main already shipped
    v7 for payees (1.4.2+). Rebasing must renumber the Plan format (v9 or later (main's v8 = charges, 1.5.0)) and migrate
    from main's v7, with a test restoring a real 1.4.3 backup.
  - Needs: the "Budgets and statement import are left out on purpose" lines in CONTRIBUTING.md (Design principles) and
    CLAUDE.md (Scope) updated in that release.
- **Asked for, not decided yet** (from the issues):
  - #33: a chart per account, and holding a category to see its total (1.5.0 did the reordering; Summary's rows now
    open to their entries).
  - #56 (and #41's open part): a month that starts on a chosen day (payday), and a "last 30 days" period.
  - #60: gold, silver and other commodities as assets, by weight; with no network, the price is typed in by hand.
  - #53: Arabic, offered by a translator. Needs right-to-left layout first: the manifest's `supportsRtl`, `dir` on
    the page, the CSS's left/right margins and positions, and the swipes, ring and ‹ › arrows.
  - #59: an analysis page for monthly and yearly trends (overlaps the Summary and #33's charts).
  - #36 CSV import (and Beancount, asked there) · #31 spending from two accounts at once (likely not planned).
  - Dropped: #47's holding a category on Home to open its History (its author: tapping the donut is enough).
  - #49 a web server to use Tally from a laptop: not as asked, because Tally has no internet permission and promises
    none; a larger-screen or desktop way in, without a network, could be looked at.
