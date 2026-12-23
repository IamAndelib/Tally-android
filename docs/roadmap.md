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
- **1.5.6** · Small nuisances, one way everywhere (2026-12-12), from a long-use review of 1.5.5
  - a balance fix and a loan entry each edit their own amount; a loan can be renamed;
  - categories hide, or delete with their entries moved or deleted, with Undo;
  - Liabilities' Credit cards section, starter cards in empty sections, transfers that swap both amounts;
  - one word for each thing in all 9 languages, and independent pre-release reviews.
- **1.5.7** · Delete an account (2026-12-14)
  - an account with entries can be deleted: they move to another account with its money, or go with it, with Undo;
  - the archive icon on every Archive button;
  - about 20 bugs of daily use fixed, and three dead ends of long use opened.
- **1.5.8** · Assets by quantity (#60, #72) (2026-12-18)
  - an asset can keep a quantity, a unit and the price of 1 (gold, crypto, shares), and opens a panel of its own;
  - auto backup keeps the last seven days, and Restore can go back to one of them;
  - Greek, contributed by OuiDelaportas (#83);
  - Home's ring keeps its category names with spending (#85): a name too long for its tile ends in "…", and the lines
    stop before the words;
  - suggestion chips only as wide as their text, and pasted amounts such as "B/. 500".
- **1.5.9** · Buying and selling assets (#60, #72) (2026-12-22)
  - buy more of an asset or sell some or all of it: the money moves to or from an account, never as spending or income,
    and an older version shows the same balances;
  - a new asset paid from an account; an asset's panel lists what was bought and sold, and sold ones move behind
    "Show sold";
  - Restore's "Pick another file" keeps auto backup on.

## How releases are cut

Related features ship together, so each release tells one story and the next builds on it (maintainer,
2026-11-29). **Jump big** (the next minor: 1.6.0, 1.7.0) when a release brings a new screen, a new kind of thing to
keep (a saved-data format change) or a new everyday habit. **Jump small** (a patch: 1.6.1, 1.6.2) for fixes, polish
and small additions inside a feature that already exists. Patches after a minor belong to its story: its fixes, what
people ask for once they use it, and small additions that fit it.

## Next, in order

1. **1.5.10 · Categories, first use and income** (#69, #88, part of #71) · patch
   - any number of categories: up to 24 on Home, the rest under **More**, on the ring and in the entry form;
   - Show on Home in a category's form, Choose for Home and Inside More in Settings;
   - income on the same ring, one tap from Spent;
   - a new notebook picks its everyday categories in two steps, with rarer ones ready under More;
   - the balance check comes on the weekdays you pick (#88).
2. **1.5.11 · Change what you already wrote** (#82) · patch, from a long-use review
   - several entries re-filed at once (category, account);
   - an entry changed to another kind (spending to received, a transfer or a loan);
   - the same person written two ways joined;
   - an account made in the wrong currency put right;
   - a reminder for a loan with three or more due days names every amount that has come due, also after Tally stayed
     closed for days (it knows two today, and "+1 day" moves them all);
   - an opened entry gets **Copy**, its amount, category, payee and date as text to paste in a chat or a note (#82), and
     **Duplicate**, the same entry again for today.
3. **1.5.12 · Widgets** · patch: quick add with your first Home categories, one account or the total (#72's comment), the
   month's ring, the account list, and a small + button.
4. **1.6.0 · Plan: what's coming** (#26, #44, #56, #57, #63, #64, #68) · minor: a new tab, data v9, a new habit · spec §4.1–4.7, §5.2, §12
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
5. **1.6.1 · A new look** · patch: the whole interface restyled, nothing moves
   - **Depth, in both themes:** buttons, cards and banners look raised and touchable instead of flat, and a pressed button
     sinks in; Flat stays as a choice.
   - **A milder light theme:** buttons in pale colours with dark words, dark grey text, gentler red and green.
6. **1.6.x · Plan, polished** · patches
   - 1.6.2, **suggestions from your entries** (spec §4.8): "Oak Street Rentals · −$1,200 · every month · Add"; one
     at a time, never added by itself.
   - **Lend again** (a user's request): a cleared loan's or lending's sheet gets a button that adds new money to it, so
     a person's whole history stays in one place. Today a new amount joins only a loan that is still open.
   - 1.6.3, **import your entries** (#36), before limits, which start from past spending:
     - one Import button in Settings, beside Restore, that takes a CSV file, a JSON file or several at once, and tells
       them apart by itself. A file of another kind (Beancount) is turned into one of the two first;
     - the person says once which column or field is the date, the amount, the account and the note, and which of their
       own categories each name in the file goes to: Tally never files an entry by itself;
     - a look at what will come in before anything is saved (how many, the first few, what can't be read), entries
       already in Tally left out, and one Undo for the whole import;
     - no change to the saved data: imported entries are ordinary ones. Its own design round first.
   - Then fixes and what people ask for once they use Plan.
7. **1.7.0 · Budgeting: limits** (#58, #24) · minor: new things to keep (data v10) · spec §5.1
   - **Limits** on a category or an account, by week, month or year:
     - rows with "left", a pace mark and On track / A bit fast / Over;
     - a one-screen start pre-filled from past spending;
     - the quiet line in the entry form;
     - dated changes ("June and after").
   - Limits follow the month start that came with 1.6.0. The "last 30 days" Range shortcut (#41's open part).
   - **Free to spend** subtracts what's kept for limits.
8. **1.7.x · Budgeting, polished** · patches
   - an account filter in the Summary (#33);
   - Received in the Summary (the rest of #71): where money comes from, by category, as a pie like Spent's;
   - weekly or fortnightly pay periods;
   - fixes and feedback.
9. **1.8.0 · Credit cards** (#52) · minor: new card settings (data v11), bills, instalments · spec §7, checked
   against the credit-card research first
   - Optional setup: limit, closing and due days, "Not sure? 1st and 21st".
   - The card's sheet: what you owe, the limit, the bill to pay, the next bills.
   - **Pay the bill:** a filled-in transfer with four explained choices. Interest and fees are entered as charges.
   - Liabilities and Plan rows, and a reminder 2 days before the due day.
   - **Instalments:** full spending today, the whole price off the limit, one part per bill.
   - "Move to the bill due …".
   - **Paid in full every month** (asked on #52): for someone who keeps only their cards in Tally, not the bank
     account that pays them, the card goes back to zero on its due day. A question for the maintainer before the demo,
     since Tally never writes money by itself (spec §2): a filled-in payment to tick off on Plan, or something more
     automatic. Today a balance fix each month does it by hand.
10. **1.8.x · Cards, polished** · patches: fixes, and what card users ask for.
11. **1.9.0 · Privacy and backups** (#42) · minor: a new backup format · docs/specs/42-protected-backups.md
    - Password-protected backups.
    - **A daily copy in your own cloud** (a user's request: Google Drive, OneDrive), off until turned on:
      - Tally writes the file through Android's file picker and the cloud's own app sends it, so Tally still has no
        internet permission and no account. Today Save backup can already put one there by hand;
      - checked first: which cloud apps let a file be rewritten every day without asking again;
      - offered together with the password, as the file leaves the phone;
      - a short "Moving to a new phone" guide: save, install, restore.
    - A security review before release.
12. **1.9.x · Small additions** · patches
    - **Export what you see** (a user's request): the CSV export takes a period and History's filters; the same list as
      a PDF, with Android's Share; and one person's loans as a statement to send them. Made on the phone, no network;
    - "I paid for the group" (one entry that writes the spending and the lendings).

## Later (each needs its own design round first)

- **Languages** (a minor release of its own):
  - Arabic and right-to-left layout (#53, a translator offered). This needs the manifest's `supportsRtl`, `dir` on
    the page, the CSS's left/right sides, and the swipes, ring and ‹ › arrows mirrored.
  - Native speakers checking the translations (the translators' issue draft is ready to post).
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
- **Live sync between several phones:** it would need an account, a server or internet access. The copy in your own
  cloud (1.9.0) covers a lost or new phone.
- **Dropped:** #47's holding a category on Home (its author: tapping the donut is enough).
