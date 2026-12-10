# Tally roadmap

Work straight down this list: each milestone is small enough to build, try on a phone and release on its own.
**Version numbers** (maintainer, 2026-11-29): a big addition is the next minor (1.6.0, 1.7.0, …); fixes and small
additions are patches (1.6.1, 1.6.2, …). Every release needs the maintainer's phone test first. The design behind
1.5.3–1.8.0 is docs/specs/plan-limits-cards.md, and its open questions go to the maintainer before each milestone's
demo.

## Released

- **1.4.4** · the calculator closes when another field takes the focus (2026-11-06)
- **1.5.0** · Year view, search, account colours and order, History's filters, all time and archive, charges and
  extras (data v8), the Summary's day pie and opened rows (2026-11-14)
- **1.5.1** · Received opens on its categories as Spent does; the transfer's swap icon centred (2026-11-14)
- **1.5.2** · fixes and under the hood from the 1.5.0 reviews (2026-11-29)
  - a missed monthly loan reminder comes once the phone is back on;
  - one "due" wording in every language;
  - History edits and search's first key are fast in big notebooks;
  - one recent-search slot per search;
  - Undo for an asset's value, and the place kept after a deep delete;
  - TypeScript's checker in lint and CI, and a five-way pre-release review.
- **1.5.3** · Your balances, private and right (2026-12-03)
  - Hide balances (#54), with the eye, the ⋮ menu, a tapped item's own figures and the widget;
  - a backdated entry taken out of a later balance fix (#65): the switch in the entry form, one fix a day, the
    receipt;
  - the balance field fills from its grey hint; a new account can start with no balance typed;
  - the place kept after a delete in two panes and in History, and a five-way pre-release review.
- **1.5.4** · Lock Tally (2026-12-05)
  - the phone's fingerprint, face or screen lock opens Tally (#42), with Lock after, an empty Recent apps card, the
    widget's dots and reminders without names;
  - a three-way pre-release review (the shell, security, the page) and checks on Android 9, 10, 15 and 16.
- **1.5.5** · Sheets close with a swipe down, and slimmer chips (2026-12-10)
  - every sheet follows the finger down from its handle and top, as Android's own bottom sheets do;
  - chips 12px after the name, so Credit card fits beside Bank and Cash on a 360px phone.

## How releases are cut

Related features ship together, so each release tells one story and the next builds on it (maintainer,
2026-11-29). **Jump big** (the next minor: 1.6.0, 1.7.0) when a release brings a new screen, a new kind of thing to
keep (a saved-data format change) or a new everyday habit. **Jump small** (a patch: 1.6.1, 1.6.2) for fixes, polish
and small additions inside a feature that already exists. Patches after a minor belong to its story: its fixes, what
people ask for once they use it, and small additions that fit it.

## Next, in order

1. **1.5.6 · Small nuisances, one way everywhere** · patch, before Plan (maintainer, 2026-12-10)
   - From a long-use review of 1.5.5: a balance fix's Edit changes its amount (and adds what it was); a loan entry's
     Edit opens its own form; a loan can be renamed; the loan sheet's rows as History's; deletes in a loan ask and
     say what goes.
   - Categories: Hide (bring back later) and Delete (move its entries or delete them, with Undo), hidden ones under
     each kind.
   - Liabilities: a Credit cards section with "+ Add credit card", cards as what you owe; empty sections with starter
     cards; transfers swap both amounts and remember the last accounts.
   - One word for each thing in all 9 languages (Delete, Fix balance, Spending / Received, Borrow / Lend, Due days,
     Pick), whole phrases around every figure, 09:05 times, one punctuation style with a lint check.
2. **1.6.0 · Plan: what's coming** (#26, #44, #56, #57, #63, #64, #68) · minor: a new tab, data v9, a new habit · spec §4.1–4.7, §5.2, §12
   - First, under the hood:
     - the file splits (`rows.js`, `addons.js`, `settings.js`), the near-copies merged, shared test scaffolding in
       `harness.js`;
     - carry PR #55 in with kur0gir1's name, its format renumbered to v9, with a test restoring a real 1.4.3 backup.
   - **Plan:**
     - Free to spend until payday, with its receipt;
     - due items grouped Overdue / Today / This week / Before payday, then a payday line and the months after it,
       with every repeat summed up in one line at the end (spec §12);
     - ✓ opens the filled entry to check and save (maintainer, 2026-12-05);
     - one plan form for once and repeating (no date yet, "about" amounts, every 2 weeks, twice a month, the last
       (working) day, "3 of 10");
     - an empty state with an example.
   - **The entry form:** a future day turns the button into Add to Plan; the "This is the Rent due today" chip.
   - **Home:** the due line, highlighted.
   - **Month starts on** the 1st, payday (1–31) or the last day (#56, maintainer, 2026-12-10: it ships with Plan),
     followed by Home, History, the Summary and the Year view (spec §5.2).
   - **Reminders** for planned items (#57, #68):
     - one a day for everything due, private on the lock screen, gone once ticked off;
     - Remind me: on the day, or the day before (maintainer, 2026-12-05, for #68's subscriptions);
     - a reminder missed while the phone was off comes when it's back on (JUnit).
   - CONTRIBUTING's "no budgets" line is rewritten.
3. **1.6.x · Plan, polished** · patches
   - 1.6.1, **suggestions from your entries** (spec §4.8): "Oak Street Rentals · −$1,200 · every month · Add"; one
     at a time, never added by itself.
   - Then fixes and what people ask for once they use Plan.
4. **1.7.0 · Budgeting: limits** (#58, #24) · minor: new things to keep (data v10) · spec §5.1
   - **Limits** on a category or an account, by week, month or year:
     - rows with "left", a pace mark and On track / A bit fast / Over;
     - a one-screen start pre-filled from past spending;
     - the quiet line in the entry form;
     - dated changes ("June and after").
   - Limits follow the month start that came with 1.6.0. The "last 30 days" Range shortcut (#41's open part).
   - **Free to spend** subtracts what's kept for limits.
5. **1.7.x · Budgeting, polished** · patches
   - an account filter in the Summary (#33);
   - Received in the Summary (#71): where money comes from, by category, as a pie like Spent's;
   - weekly or fortnightly pay periods;
   - fixes and feedback.
6. **1.8.0 · Credit cards** (#52) · minor: new card settings (data v11), bills, instalments · spec §7, checked
   against the credit-card research first
   - Optional setup: limit, closing and due days, "Not sure? 1st and 21st".
   - The card's sheet: what you owe, the limit, the bill to pay, the next bills.
   - **Pay the bill:** a filled-in transfer with four explained choices. Interest and fees are entered as charges.
   - Liabilities and Plan rows, and a reminder 2 days before the due day.
   - **Instalments:** full spending today, the whole price off the limit, one part per bill.
   - "Move to the bill due …".
7. **1.8.x · Cards, polished** · patches: fixes, and what card users ask for.
8. **1.9.0 · Privacy and backups** (#42) · minor: a new backup format · docs/specs/42-protected-backups.md
   - Password-protected backups.
   - Several dated backups kept.
   - A security review before release.
9. **1.9.x · Small additions** · patches
   - assets by quantity (#60: gold by weight × a price typed in), crypto included (#72: 0.05 BTC × a price typed in;
     a coin's quantity can need 8 decimals, more than the 3 amounts keep);
   - the widget shows the total or one chosen account (#72's comment);
   - "I paid for the group" (one entry that writes the spending and the lendings).

## Later (each needs its own design round first)

- **Languages** (a minor release of its own):
  - Arabic and right-to-left layout (#53, a translator offered). This needs the manifest's `supportsRtl`, `dir` on
    the page, the CSS's left/right sides, and the swipes, ring and ‹ › arrows mirrored.
  - Native speakers checking the translations (the translators' issue draft is ready to post).
- **A one-time start from another app** (#36): balances, and past entries from a CSV mapped by the person to their own
  categories. Tally never files entries under a category by itself, so it needs a mapping step.
- **A home-currency amount under each foreign-currency entry** (#67: "45.00 CHF ≈ €46.80" while travelling). No
  network, so the rate would come from the person's own transfers between the two currencies; what to show without
  one is the open question.

## Not planned

- **#49 a web server:** Tally has no internet permission and promises none. A larger-screen way in without a network
  could be looked at.
- **#59 an analysis page:** "no charts to study". The Summary's Months and Year tabs, and limits, answer its "better
  budgets".
- **#31 one expense from two accounts:** a transfer, then the expense, does it.
- **Bank sync, accounts, ads, analytics:** never.
- **Dropped:** #47's holding a category on Home (its author: tapping the donut is enough).
