# Plan, limits and cards: design (1.5.3 – 1.8)

Written 2026-11-29 from three research reports, three design rounds and the open issues. The mock-ups are the
maintainer's review page; every choice marked **(recommended)** is a proposal until the maintainer answers it there.
The milestones that build this are in docs/roadmap.md. Where this spec and an older note disagree, this spec wins.

## 1. Why

Tally was built on one pain point: keeping track of money should be as easy as a pocket notebook. People chose it
because it is "simple, offline and private" (#34) and because others "were too cumbersome" (#37). Its users' requests
since 1.5.0 describe the workarounds they use today:
- a "Reserved" account for a bill they already owe (#44);
- notes outside the app for money they're owed (#63);
- waiting for a card charge to clear before writing it down (#64);
- a zero-balance card account they transfer to (#52);
- redoing balance fixes as receipts turn up (#65);
- forgetting rent and pocket money (#57).

The next releases remove those workarounds by letting the notebook hold **what's coming**: bills and income that
repeat, money owed or expected, a quiet spending limit, a month that starts on payday, and credit-card bills.

The research found that no app combines these offline and by hand, and three gaps are open everywhere:
- a "free to spend until payday" figure that people can check line by line (every app that has one relies on bank
  links and guesses);
- one list for everything due, in both directions, recorded only when the person says so (Cashew pays overdue items
  by itself, and most apps split loans, bills and goals across screens);
- credit-card bills with instalments, which no open-source app handles.

A fourth is unique to Tally: taking a backdated entry out of a balance fix (§6).

## 2. Goals, non-goals, anti-goals

**Goals.**
- A first-time user understands Plan and limits without help: one figure first, plain words, examples instead of
  instructions.
- Every figure can be checked: tap it, and see the sum.
- One tap stays one tap. Nothing new appears in front of writing down an expense.
- Each milestone ships on its own, small enough to test on a phone.

**Non-goals.** Bank connections, automatic categories, statement import, interest maths, investment tracking, shared
notebooks across phones (impossible without the internet; say so once in the README).

**Anti-goals** (if any of these happen, the feature failed even if it works):
- Tally writes or moves money by itself (auto-paid bills, guessed payday, guessed categories).
- Limits feel like guilt: red on Home, alerts, "failed", streaks, scolding.
- A lead figure nobody can check, or one that changes when nothing happened.
- A pile of overdue copies, or a bill typed by hand still showing as due.
- Jargon: recurring, budget, envelope, rollover, accrual, statement balance. Use: repeats, plan, limit, left, over,
  due, bill, tick off.

## 3. Principles applied (docs/design.md)

| Principle | How it shows here |
| --- | --- |
| 1 One tap per expense | the entry form gains nothing by default; a limit line and a "This is the Rent due today" chip appear only when they apply |
| 2 Calm | no badges, no alerts for limits, one reminder per day for everything due, "over" in words |
| 5 Say each thing once | groups replace date words in Plan; a card's bill is counted in its balance, never again |
| 6 Nothing by colour alone | sign + word + colour: "−$45.00", "$9.50 over", "Overdue" pill |
| 8 The person decides | ✓ is the person's tap; suggestions open a filled form; Tally asks before changing a fix |
| 9 Undo and nothing lost | every tick-off, skip, limit change and fix change goes through Undo; past limits are kept |
| 11 Everyone | any currency (one figure per currency), payday on any day, largest text checked on 360 px |

## 4. The Plan tab (1.6.0, issues #26, #44, #57, #63, #64)

Builds on PR #55 (kur0gir1), carried in with its author's name.

### 4.1 What the person sees
A fourth tab, **Plan**, between Home and Assets. From top to bottom:
1. **Free to spend until payday** (§4.5): one figure per currency, with "$162 a day". Tapping it opens the receipt.
   The figure and Plan's bar stay pinned at the top while the list scrolls; the figure collapses to one line once
   scrolled, so the list keeps its room.
2. **Due**, grouped **Overdue · Today · This week · Before payday**. It holds exactly what Free to spend takes off
   (§10.1). Each row shows:
   - an emblem, a name and the account;
   - the amount with its sign;
   - a ✓ in its own column.
   An item with several missed dates shows one row, "2 missed". Opening it lists each date, with Paid and Skip.
3. **Spending limits** (1.7.0, §5).
4. **Later**: things planned once that are further off, or have no date yet ("Someday").
5. **Repeating**: everything that comes back, with how often and when next.
6. At most one **suggestion** from History (1.6.2), with Add and No thanks.

It is one scrolling list (recommended over tabs inside Plan: a beginner would never find a hidden tab). Empty Plan
shows one sentence, one dashed example row ("Rent · Every month, on the 1st · −$1,200.00") and one button, **Plan
something**.

### 4.2 Ticking something off
- **✓ = paid, in one tap (recommended).** Tally writes the entry exactly as planned, dated today. The bar says "Rent
  paid today · −$1,200.00 · Undo". The person chose the plan and pressed ✓, and Undo covers a mistake.
- An **"about"** amount (a bill that changes, such as electricity) always opens the filled form instead, because the
  real figure is needed.
- **Tapping the row** opens the choices:
  - Paid today;
  - Paid on its day;
  - Change the amount or account first (the filled form);
  - Skip this time;
  - Change the plan.
- The next date appears only once this one is ticked off or skipped.
- A card bill's ✓ opens Pay the bill (§7), because it has an amount to choose.
- Free to spend doesn't move when something is ticked off: the money left the account and the bill left the list.
  That shows calmly that the figure is honest.

The alternative, kept for comparison: ✓ opens the filled form and the person taps Save. This is PR #55's behaviour and
costs one tap more every time.

### 4.3 Planning something: one form
The normal entry form with three additions, so people learn one form:
- **When**: a day, or **No date yet**.
- **Repeats ▾**: Never · Every week · Every 2 weeks · Twice a month · Every month · Every year · Other… Each choice
  says what it means ("On the 14th").
  - **Other…** gives every N days, weeks or months, and the day: a date, **the last day** or **the last working day**.
  - It also sets when it stops: Never, on a date, or after N times. A repeat with N times shows its count ("3 of 10"),
    which covers paying a shop in instalments without a credit card.
- **Remind me**: on the day, at the reminder time already in Settings. On by default for money out.

Under **More**:
- "The amount changes each time" makes the amount an "about" amount, shown as ~$45.
- A note, such as "Pending charge" for #64.

Editing a plan adds Pause, Stop repeating and Delete. The kind switch reads "Money out · Money in · Transfer". This is
an open question: the entry form says Spending · Received, which reads oddly for money that hasn't moved yet.

### 4.4 The everyday entry form
- **A day after today** can now be picked. The form says "Jul 20 hasn't come yet, so this goes to Plan", and the
  button reads **Add to Plan** (recommended). There is no "count it now": to count something now, pick today.
- **A hand-typed entry that matches something due** shows a chip: "This is the Rent due today · ticks it off in Plan".
  It starts ticked only on an exact match (category, account and amount). This stops the problem other apps have,
  where a bill typed by hand still shows as due.
- PR #55's "Repeat" button leaves the entry form: making something repeat happens in Plan, or from an entry's own
  sheet with "Make it repeat".

### 4.5 Free to spend until payday
- **The sum:**
  - **In your accounts:** every account except savings (recommended), each listed, with a credit card's balance
    counted as the negative figure it is;
  - **minus due before payday:** every planned money-out and loan payment you owe, due up to and including the day
    before payday, overdue ones included;
  - **minus kept for your limits** (1.7.0): what's left in each limit.
  - The result is **Free to spend**, and "about $X a day for N days".
- **Not counted, and why** (shown in the receipt):
  - savings accounts ("a savings account; choose which accounts count");
  - a card bill ("its card's balance is already counted");
  - money people owe you and planned money in ("counted once it arrives");
  - the payday itself.
- **Payday** is the next planned repeating money-in (the earliest, if there are several). With none, it is the end of
  the month (the month as Settings starts it, §5.2), and the heading says "until the end of June".
- **Short of money:** "Short until payday · $84.20 · what's due before Tue, Jun 30 is more than you have". Said in
  words; never red alone.
- **Currencies:** one figure per currency, never added together.
- **Hidden balances** (§6) hide this figure and the receipt's amounts too.
- **Accounts that count:** "Pick which accounts count" in the receipt is the only setting.

### 4.6 Home
- A quiet line under the balance chips, only when something is due today or tomorrow. It shows the item's emblem,
  "Rent · due today" and "−$1,200.00", and opens Plan. This is recommended over PR #55's pink block.
- When several are due: "3 due today · 1 overdue".
- Home doesn't show Free to spend. It stays about today and the ring.

### 4.7 Reminders (in 1.6.0, #57)
- A planned item with Remind me fires at the reminder time on its day. Several on one day make **one** notification
  with a short list.
- The lock screen shows only "Something is due today".
- There is no Mark as paid button on the notification: tapping it opens Plan on the item.
- The reminder goes away as soon as the item is ticked off or skipped.
- A reminder missed while the phone was off comes once, when it is back on (`MonthlyDue`'s rule, generalised and
  tested in JUnit).
- It uses the existing reminders switch and time, so there is no new permission or prompt.

### 4.8 Suggestions from History (1.6.2)
- Tally looks for a payee with the same amount, roughly the same day, in at least 3 of the last 4 months (or weeks,
  for weekly items). It shows at most one suggestion, at the end of Plan: "Oak Street Rentals · −$1,200.00 · every
  month, around the 9th · Add · No thanks".
- **Add** opens the plan form filled in ("From your entries of May 10 and Jun 9"); nothing is saved until Save.
- **No thanks** silences that payee for good.
- With an empty Plan and some History, the empty state lists up to three suggestions instead of the example row.

### 4.9 Data (format v9, in 1.6.0)
- `S.repeats[]` from PR #55, extended:
  - `{id, ts, type, account, to?, toAmount?, amount, about?, cat?, payee?, name, note, every, unit: d|w|m|y,
    on?: "last"|"lastwork", twice?: [d1, d2], first ("" = no date), until?, times?, from?, skip[], off, remind}`;
  - a one-off is a repeat with `times: 1`.
- Entries written for one keep `txn.rep` and `txn.due` (PR #55). Due dates are always derived (`repInfo()`), never
  stored.
- `S.settings.monthStart` (1–31 or "last", §5.2).
- Silenced suggestion payees go in `S.settings.noSuggest[]`. Accounts left out of Free to spend go in
  `S.settings.freeSkip[]` (by default, every savings account).
- Tests:
  - restore a real 1.4.3 backup and a 1.5.x backup;
  - `migrate()` sanitises every field;
  - balances stay identical;
  - PR #55's v7/v9 numbering clash is fixed as the roadmap says.

## 5. Spending limits (1.7.0, issues #58, #24) and the payday month (1.5.12, #56)

### 5.1 Limits
- **A limit on a category or on a whole account.** An account limit counts everything spent from that account, which
  is #24's "account that resets to $1,000 a month". Each limit has an amount and a period: week, month or year.
  - It follows Settings' first weekday and month start.
  - It is in one currency; entries in other currencies don't count, and the form says so.
- **What counts** is exactly the Summary's spending: `eachSpend()`, charges and write-offs included. Transfers, loans
  and fixes never count.
- **Setting one up:**
  - **the first time, one screen:** "Set limits for my top categories", pre-filled from the last three months ("$503
    a month → $500"). Every amount can be changed or unticked. Items already repeating in Plan (rent) start unticked.
    The month start is asked on the same screen ("Does your month start on payday?"). Nothing is saved until "Save 5
    limits";
  - **one limit:** "Spend at most ___", with "You spent about $503 a month on Groceries, March to May" and chips for
    $450, $500 and $550.
- **A row in Plan:**
  - name and "$165.60 left" (or "$9.50 over");
  - a bar with a thin pace mark (where even spending would be today);
  - one word: **On track · A bit fast · Over** (recommended);
  - planned bills already due in that category show as a striped part of the bar and count toward the limit.
  - The alternative, without pace: "$12.74 a day for 13 days".
- **Opening a limit:** what's left, the pace in one sentence, "Show this month's entries" and Edit.
- **Over is a fact:** "$9.50 over · starts again Jul 1". No alarms, no red on Home, no notifications.
- **The entry form:** when the picked category or account has a limit, one quiet line under the amount: "$128.80 left
  of $450.00 for Groceries this month". It counts the amount being typed and says "over" in words. It adds no step.
- **Changing a limit** asks "June only · June and after". Past months keep their amount, so changes are dated and
  never rewrite history (Cashew's top complaint).
- **Not in 1.7.0:** carrying what's left into next month, and limit alerts. Both wait for people to ask.

### 5.2 A month that starts on payday (1.5.12)
- Settings → Region: **Month starts on: The 1st · Payday (day 1–31) · The last day**. Days 29–31 fall on a shorter
  month's last day.
- Home's period label is the month's name with its dates small under it ("June", "Jun 15 – Jul 14"), so ‹ › stay
  (maintainer, 2026-12-25). Months are named as in §10.7. The Month picker, History's month headings, the Summary's
  Months and the ring widget (`PayMonth.java`) follow; Free to spend and limits will. The bars of
  the Summary's Year stay calendar months, as they add up to the calendar year.
- The setting is one line with its value on the right, as every choice in Settings is from 1.5.12.
- The rule lives once, in `period.js` (`monthOf()`, `monthSpan()`), written so that weekly or fortnightly pay periods can come later. A Year stays
  a calendar year.
- It is offered where it matters: in Settings → Region, and a one-line hint the first time someone picks Month (and,
  from 1.7.0, on the first-limit screen).
- Data: `settings.monthStart` (1–31 or "last") (1.5.12, without a new data version: an older Tally ignores it); `S.limits[] = {id, ts, cat?|account?, cur, unit:
  w|m|y, amounts: [{from, amount}]}` in v10 (1.7.0).

## 6. Your balances, private and right (1.5.3)

### 6.1 Hide balances (#54, promised)
- Settings → Privacy: **Hide balances**. Every balance and total shows as "••••": Home's account chips and Total,
  Assets' and Liabilities' totals and rows, and Plan's figure and limits once they exist.
- Entry amounts in History stay visible, because #54 asks about balances.
- An **eye** in the top bar (Home, Assets, Liabilities, Plan; History and its archive from 1.5.11, #92) shows them until Tally leaves the screen. They are hidden
  again every time Tally opens.
- **Hide after** (#92, from 1.5.12), beside the switch while it is on: Right away (the default) · After 1 min · After 5 min.
  What shows when Tally is left stays that long, sheets included. The shell counts the time (`hideIn`), as a web view
  in the background may sleep, and covers the page while it hides, so nothing shows on the way back. Starting
  Tally anew always hides; widgets and notifications never wait.
- **No picture of a balance** (from 1.5.12): Android keeps a picture of each app for the recent apps and shows it first on
  coming back. From the moment a balance shows while hiding is on, the shell lets it keep none (`balancesShow`;
  before Android 13 only by the flag that also blocks screenshots, as Lock Tally does), until Tally is back with none
  showing. Right away is covered on the way back, too.
- **Hiding is for a glance** (maintainer, beta feedback 2026-11-30): tapping an account, a loan or an asset opens its
  own sheet with its figures shown; the screen behind stays hidden, and closing the sheet or leaving Tally hides them
  again. A sheet opened any other way (a notification, an entry) keeps hiding.
- **Making room for the eye** (maintainer, Q13): while Hide balances is on, History and Settings move into a ⋮ menu
  at the bar's end, so the bar fits a 360 px phone at the largest text without cutting a word. With the setting off,
  the bar is as it is today. (The lead's call: the menu appears only while hiding is on, so people who don't hide
  keep History and Settings one tap away.)
- The widget hides its balance but keeps "Spent today" and quick add (recommended); the alternative hides both.
- TalkBack says "balance hidden". `syncWidget()` sends only the hidden text, so nothing private reaches the home
  screen.
- Also: a new account can be saved with an empty balance (read as 0) without a "Save anyway" question. Check first
  whether that is the obstacle #54's author meant.

### 6.2 A backdated entry and a balance fix (#65)
- The entry form (Spending, Received, and each side of a Transfer) shows a switch card under the note and the day, just
  above Save, when the side's account has a balance fix dated on or after the entry's day (the same day counts) that
  moves money the same way and still has something not found: **"Part of the fix on Jun 14"** (or "Part of today’s
  fix"), with a line saying what Save leaves, worked out live: "Cash becomes $82.10" (off), "Cash stays $94.50" (on),
  "Fix covers $20.00 · Cash becomes $84.50" (on, the entry bigger than what is left). While balances are hidden the
  line names no balance ("Cash stays as it is", "Cash goes down"; what the fix covers stays). The nearest fix is used;
  an entry already part of a fix stays with it when it is edited, and a deleted account's side of a transfer or the
  line a move leaves is never offered (1.5.7).
  (1.5.3 beta feedback: it replaces the question on Save, so catching up on 30 receipts asks nothing.)
  - Off for a new entry; on for an entry dated before the fix's day once the fix already took one in (catching up);
    an entry dated on the fix's own day always starts off; on for an edit of a linked entry. Once switched, it stays
    as switched for that fix while the form is open.
  - Saved on, the entry comes out of the fix; an edit saved off, moved after the fix's day or to another account ends
    the link, and the snackbar says "Out of the fix · Cash now $X". The low-balance question judges the balance as the
    switch leaves it.
  - The whole card is one switch for TalkBack, named after the fix, the line its description; 56dp tall.
- A fix never changes sign. If the entry is bigger than the fix, the fix is removed and the rest changes the balance,
  and the line says so. A fix that reaches zero stays as "fully explained" (§10.5), and one Undo covers everything.
- A transfer has one switch per side, each its own.
- A changed fix shows a receipt when its row is opened in History (1.5.3 beta feedback): "Balance fix −$20.00", one line
  per entry taken out of it ("Farmers market · Jun 12 −$12.40", every line with the fix's own sign), a hairline, then
  "Not found yet −$7.60" (or "Fully explained"); then the balance Before | After, left out when the fix moved nothing
  or balances are hidden. The entry's own opened row says "Part of the fix on Jun 14". The data stays readable by
  older versions:
  - the fix's `amount` is lowered, so an older Tally shows the same balances;
  - the fix keeps its original amount in `was`;
  - the entry keeps a link to the fix (`fromFix`, the fix's id) and what it took (`fixAmt`). These are flat fields,
    so Undo's copies stay exact.
  Editing, re-dating or deleting a linked entry gives `fixAmt` back to the fix first, so the balance never moves
  silently (§10.5).
- One fix per account per day (1.5.3 beta feedback): a second "Doesn't match?" save that day folds into the day's fix
  (its amount, and `was`, grow by the new difference) and is kept as a step (`steps: [{ts, amount}]`, stored only from
  two on), so History shows one fix row whose receipt lists each save with its time ("Fixed at 14:06 −BDT 500.00"),
  then the entries taken out of it. A save that turns the fix to the other side of 0 ends its links (the balance is
  as typed); a step its entries had fully explained before then shows nothing in the receipt. migrate() folds older
  notebooks' same-day fixes the same way, without changing a balance, but only fixes Tally saved (no note, or one
  Tally wrote) and only with others archived alike: a version 1 one-sided transfer row keeps its note and stays its own
  row; a save from before entries had a time is a step without one ("Balance fix"). Older versions ignore `steps` and see one ordinary fix; they also drop a link between an entry and a
  fix on the same day (1.5.2 linked only a fix on a later day), which changes no balance.
- Editing a fix (1.5.6, from a long-use review): Edit on a fix opens **Edit balance fix**: its account and day on a
  line (they can't change), a switch **Adds | Removes**, the fix's own amount (`was`, else `amount`: what it was set
  to, not what is left once entries were taken out of it), its receipt once entries were, and a live line "● Bank:
  $10,880.00 → $10,430.00" (the balance it started from, what entries took put back → what it sets; while balances
  are hidden only "Bank goes down / up / stays as it is"). ✓ Save changes sets the fix's first amount ("Saved" ·
  Undo) and the balance follows: its entries stay linked with what they took, `amount` is the rest, `was` stays while
  they hold, and its steps go (set once now). An amount below what they took, or the other way while they hold, is
  refused with "Removes at least $12.40: entries already took that from it" under the field; 0 says "Use Delete to
  remove the fix". **"+ Add what it was"** (while some of it is not found, not on an archived account) opens Spending
  (Received for a fix that added money) on the fix's account and day with the switch on; saved or closed, the fix
  sheet comes back with the entry in its receipt. Delete is as before.
- It is presented as the way to catch up after missing days: "Missed a few days? Fix the balance today and add the
  receipts as you find them." Its own line goes in the README.

### 6.3 Leftovers from 1.5.2's review
- Keep the place after a delete in Home's Year list in two panes, and in History.
- A delete deep in History draws a window.
- The test clock pins Chromium's time zone.

## 7. Credit-card bills (1.8.0, issue #52)

### 7.1 How it works, in plain words
A credit card lets you buy now and pay the bank later.
- Once a month, on the **closing day**, the bank adds up what you bought and sends a **bill**, which you pay by the
  **due day**.
- Paying all of it costs nothing extra. Paying less leaves the rest owed, usually with interest.
- The **limit** is the most you can owe at once.
- In some countries (Brazil above all), a purchase can be split into **instalments**: one part on each of the next
  bills, while the whole price is taken off the limit at once.

In Tally the card stays a normal account. Its bills are never stored: they are worked out from the entries every time,
as loans are (`loanInfo()`). Paying is a normal transfer the person saves.

### 7.2 What the person sees
- **Setting up:** an optional "Card bill" part in the account form, only for credit cards. It holds:
  - the limit, the closing day and the due day, in one of three shapes (§7.4.2–3);
  - a worked example in the form ("The bill closing Nov 30 is due Jan 4");
  - a reminder, 2 days before the due day, until the bill is paid.
  There is no guessed default, because the closing-to-due gap runs from 7 days (Brazil) to about 35 (Japan). The form
  says "Both days are on your last bill or in your bank's app", and the limit works without them.
- **The card's sheet** shows three plain figures, each once:
  - what you owe, with a limit bar ("$802.21 available · Limit $2,000.00");
  - **the bill to pay**: "Bill due Thu, Jun 25 · $412.40 left of $612.40 · Partly paid", with **Pay the bill**;
  - **Next bills**: the one building up ("so far") and later bills that already hold instalments.
  The bill and the next bills always add up to what you owe. This list is recommended over a sideways row of months,
  which hides bills.
- **Opening a bill** shows its purchases, the payments since it closed, an optional minimum (typed by the person, never
  worked out) and Add a charge.
- **Pay the bill** opens the transfer form filled in, with four explained choices:
  - The rest of the bill;
  - Everything you owe (what #52's author does today);
  - The minimum (only when typed);
  - Another amount (the form says what is still left).
  The person presses Pay. Payments go to the oldest bill first, and anything over counts toward the next.
- **Interest and fees from the bank:** Add a charge opens the Spending form set to the grey Charges part and the bill's
  date. There are no interest formulas.
- **Liabilities:** each card row shows its bill and state: Partly paid, Overdue, or "Bill paid · next closes Jul 1".
- **Plan:** a card bill is a due row. Its ✓ opens Pay the bill. Free to spend doesn't subtract it, because the card's
  balance is already counted.
- **Overdue** is a pill with the word, and only the latest closed bill can have it (§7.4.1). A paid bill says so.

### 7.3 Instalments and moving a purchase
- **Splitting a purchase:** an "In instalments" button appears next to Add a charge only when the account is a card,
  and opens "− 3 +" (recommended over a row of 2× to 12× chips).
  - The full price counts as spending on the day of purchase, in its category, so the Summary and limits are
    honest.
  - The whole price comes off the limit at once, and one part goes on each coming bill.
  - History shows "6 × $200.00", and opened, "Still to come $600.00 · 3 of 6 billed".
- **Moving a purchase:** a purchase made on the closing day goes on that bill (an open question: US banks put it on
  that bill, Brazilian banks on the next). An opened purchase offers "Move to the bill due Jul 25", for the second
  #52 request ("adjust it manually"). It adds nothing for anyone else.

### 7.4 Corrections from the credit-card research (2026-11-29)

The research covered regulators' rules (US Regulation Z, the RBI's 2022 directions, Banxico, BCRA, the CFPB, the FCA)
and banks' pages; details are in the research report. These corrections replace anything above that disagrees.
1. **What's left carries over.**
   - When a bill closes, the unpaid rest of the bill before goes into it as one line ("Carried from the Jun 25 bill").
     The old bill then reads "Partly paid · $X carried".
   - Only the latest closed bill can be Overdue: from the day after its due day, while less than its typed minimum has
     been paid (or nothing at all, if no minimum was typed).
   - Another state: "Minimum paid · $X will carry over".
2. **Three ways to set the days.**
   - Closing day plus due day, the most common.
   - Due N days after closing.
   - Brazil's shape: the person picks the due day and the bill closes N days before it (`closeBefore`). The form can
     call it "Best day to buy", as Brazilian apps do.
3. **The due date's month is explicit:** `dueDay` plus `dueMonths` (0, 1 or 2). The default is the first such day at
   least 7 days after closing. This covers cards that close at month end and are due on the 4th of the month after
   next.
4. **A purchase on the closing day** goes on that bill by default. Brazil's shape sets "on the next bill"
   (`closeIncl: false`). It is a choice per card, never worked out from the country.
5. **No moving dates for weekends or holidays.** The due day shows as typed, and Overdue starts the day after it. The
   help text may say the bank can accept the next working day.
6. **Changing the days never re-cuts past bills.** The settings are stored with a start date (`cycle: [{from, …}]`),
   and a change applies from the next closing.
7. **"Move to bill"** offers the bill before and any of the next 12. `bill` is the target bill's closing date
   ("YYYY-MM-DD"). This one control covers late posting, Japan's bonus payments and shops with their own closing day.
8. **A charge added from an opened bill stays on that bill** (`bill`), because banks date interest on the closing day.
9. **Everything you owe** says "Includes $600 of instalments still to come" when there are any.
10. **Instalments that cost extra** (Brazil's *com juros*, India's EMI, US plan fees): the price still counts as
    spending on the purchase day, and the interest or fee is a charge the person adds on each bill (point 8).
11. **Instalment parts** are rounded to the currency's smallest unit (none for JPY and KRW, three decimals for KWD),
    with any remainder on the first part, so the parts add up exactly to the price.
12. **Refunds** (decide before 1.8.0; recommended: a refund kind, a credit in the purchase's category, which is never
    income). `cardBills()` treats a refund as money in that pays the oldest unpaid bill first. A refund of an
    instalment purchase offers "Cancel the parts still to come".
13. **Cash from a card** (a transfer or a loan out of a card) gets one quiet line: "Cash from a card usually costs a
    fee and interest from today."
14. **Cards the bank pays automatically** (Japan, Germany, France, Brazil's *débito automático*):
    - "Paid automatically from [account]";
    - Plan shows the bill as a due transfer for the person to tick off, and never posts it alone;
    - the reminder says "Make sure $X is in [account] by Jun 10";
    - these bills never show Overdue.
15. **The limit bar:** available = limit − (closed and unpaid + so far + instalments still to come). A credit can take
    it above the limit, and going over reads "Over the limit by $X", never a negative "available".
16. **Starting with a balance.** Setup may ask "Of what you owe, how much is on a bill that has already closed?"; the
    rest goes on the bill building up. A fix that raises what's owed goes on its date's bill; one that lowers it pays
    the oldest unpaid bill.
17. **Currencies:** a bill is in its card's currency, and a payment from another currency uses `toAmount`. A
    dual-currency card is two card accounts, each with its own limit; the help says so.

**Not modelled, on purpose:**
- interest of any kind, and minimum-payment formulas;
- bank timing: pending versus posted, holds, moved closing days, holidays;
- splitting payments by interest rate;
- exchange-rate formulas and fees (the person types the billed amount);
- bank credit products (revolving plans, paying a whole bill in instalments, balance transfers, deferred interest);
- rewards and credit scores;
- limits shared across cards;
- disputes;
- automatic posting.

**In the app** (Help on the card's sheet):
> A credit card lets you buy now and pay the bank later. It isn't your money: the limit is only the most you may owe
> at once. Every month, on the closing day, the bank closes a bill with what you bought since the last one. Later
> purchases go on the next bill, so the bill can be less than what you owe. Pay the bill by the due day. Paying all of
> it usually costs nothing extra. Paying part, even the minimum, leaves the rest owed, and the bank usually adds
> interest. With instalments, the whole price comes off your limit, and one part goes on each coming bill. Cash taken
> from a card usually costs a fee and interest from the first day. Your bank's bill is the final word: if a purchase
> is on another bill there, move it in Tally.

**`cardBills()` tests** (besides §7.5's):
- **Dates:** closing on the 29th–31st and the last day; across the year end; due the same month, the next or the one
  after.
- **Closing day:** a purchase on it, with `closeIncl` on and off.
- **Settings change:** a changed cycle doesn't re-cut past bills.
- **Payments:** partial, several, late, spilling over two bills, more than owed, in another currency.
- **Carry-over and minimum states.**
- **Instalments:** rounding with 0, 2 and 3 decimals; backdated; moved; edited; deleted; cancelled.
- **Refunds.**
- **Archived entries still count.**
- **The invariant on random histories:** closed and unpaid + so far + still to come − credit = what's owed, every day.
- **Migration both ways.**
- **Speed:** years of entries, remembered per save.

### 7.5 Data (v11)
- On a card account:
  - `limit?`, `remind?`, `autoFrom?` (paid automatically from an account);
  - `cycle: [{from, closeDay | closeBefore, dueDay, dueMonths | dueAfter, closeIncl}]`, each applying from its
    `from` date (§7.4).
- On an entry: `parts?` (number of instalments) and `bill?` (the target bill's closing date, "YYYY-MM-DD").
- Bills, what's left, Overdue and Paid are derived by `cardBills()`, never stored. Tests cover month ends, closing-day
  purchases, overpayment, instalments, a moved purchase, and restoring older backups.

## 8. Later (in the roadmap, after 1.8)
- **Privacy (1.9.0):**
  - password-protected backups (#42, docs/specs/42-protected-backups.md);
  - several dated backups kept, the cheaper half, which could come earlier as a patch;
  - app lock with the phone's own screen lock.
- **Smaller additions, as patches:**
  - assets by quantity (#60: gold by weight × a price you type in);
  - an account filter in the Summary (#33);
  - "I paid for the group" (one entry that writes the spending and the lendings together);
  - weekly or fortnightly pay periods.
- **Larger, each its own design round:**
  - Arabic and right-to-left layout (#53);
  - a one-time start from another app (#36: past entries from a CSV or JSON file, mapped by the person to their own
    categories; on the roadmap as 1.6.3);
  - native speakers checking the drafts.
- **Never:** bank sync, a server (#49), an account.

## 9. The maintainer's answers (2026-11-29)

All the recommendations above are taken (review page Q1–Q12, Q11a–f), with one change: **the eye that shows hidden
balances goes in the top bar** (Q9a). Round 2 (Q13–Q16):
- the eye's room comes from a ⋮ menu holding History and Settings while hiding is on (§6.1);
- Plan's search and Filters work like History's, opened from 🔍 in Plan's bar;
- the ✓ is coloured by when: Overdue red, Today blue, later grey;
- a card the bank pays automatically opens the filled form on ✓.

The maintainer also asked that **Plan's top bar and the Free to spend banner stay in place while the list scrolls**,
pinned as History's bar and filters are (`.hpin`).

The review notes add three rules, designed in round 2:
- **Every text reads at a glance**: one short line, with any longer explanation behind a tap (docs/design.md §12).
  This applies to every hint, receipt line, dialog answer and empty state in this spec.
- **Plan gets search and filters.**
- **The ✓ sits at the row's right edge, inside a faded circle coloured by the item's situation.** Colour is never
  the only signal: the group heading or a pill says it too.

## 10. Rules settled after the builder check (2026-11-29)

A builder read this spec cold and listed the places where they would have to guess. These are the answers. They are
the lead's calls, made to fit the principles above; the maintainer can overturn any of them.

1. **Due and Free to spend hold the same things.**
   - Due lists every money-out occurrence from the overdue ones up to the day before payday. An item due twice before
     payday is one row showing both dates ("Fri, Jun 19 and Fri, Jun 26 · −$40.00"), and the receipt shows the same
     line.
   - Anything after payday is not in Due. A one-off appears under Later; a repeating item shows its next date under
     Repeating.
   - "The next date appears only once this one is ticked off" applies to **missed** dates only: overdue items never
     pile up.
2. **Loans in Plan.**
   - A borrow with a due date is a Due row ("You pay back Maya · −$150.00"). Its ✓ opens the loan's own payment card,
     because the amount and account vary. It has no Skip and no Change the plan; tapping the row opens the loan.
   - A lending with a due date is a Due row too ("Sam pays you back · +$50.00"). Like all money in, it isn't counted
     in Free to spend.
   - Loans with no due date stay out of Plan and keep their monthly nudge.
3. **Reminders.**
   - Loan reminders stay exactly as they are in 1.6.0 (their own notification, Record payment, +1 day, +1 week),
     because people use those buttons.
   - Planned items get **one** notification a day listing what's due today and still overdue. It comes at the
     reminder time and stops once nothing is due.
   - Folding loans into that summary is a later question, after people have used it.
4. **Many missed dates.**
   - A row with more than one missed date shows "3 missed". Its ✓ opens the list of dates (Paid / Skip each, and
     "Skip all missed") instead of writing anything. One-tap ✓ only ever writes one entry.
   - Missed dates count in Free to spend, because they are still owed. The row's "Skip all missed" and "Stop
     repeating" are one tap away, so a cancelled subscription doesn't drag the figure down for long.
5. **A fix and its linked entries** (1.5.3), stored as in §6.2:
   - deleting or editing a linked entry gives the money back to the fix, and the balance stays as the person set it;
   - moving the entry to another account or after the fix's date ends the link (the entry then changes the balance,
     and the snackbar says so, with Undo);
   - a fix that reaches zero stays, at 0 with its `was`, and History shows it as "fully explained" (dim, like an
     archived entry), so nothing is lost;
   - deleting a fix that has linked entries clears their links (the entries stay), and the delete warning says
     so.
6. **What Hide balances covers.** Every figure that tells what someone has or owes:
   - balances and totals on every screen, the account sheet, loan and lending amounts left, asset values, and Plan's
     figure and limits;
   - the overdraw warning (it says "below zero" without figures);
   - the morning balance-check notification ("Do your balances still match? Tap to check", with no names or figures);
   - the widget's balance.
   Entry amounts in lists, the entry form and "Spent today" stay visible.
7. **Naming a payday month** without two months sharing a name:
   - a month starting on day 1–15 is named after the month it starts in;
   - one starting on day 16–31 (or the last day) is named after the month it ends in.
   For pay on the 25th, Jan 25 – Feb 24 is "February". The dates always show beside the name.
8. **Limits in Free to spend.**
   - "Kept for your limits" is what's left in each limit's current period, shared out by days up to payday when the
     period runs past it. A yearly limit counts only its days up to payday, and a weekly one each week's share before
     payday.
   - A category limit and an account limit can overlap, so per currency Tally subtracts the larger of the two sums
     (category limits, or account limits), never both. The receipt says "the larger of your category and account
     limits".
9. **Which payday.**
   - Payday is the next due date of the person's **pay**: the largest repeating money-in in that currency, which the
     receipt names. The receipt also offers "Pick your payday" (any repeating money-in, or the end of the month).
   - While a pay is overdue (not ticked off), the figure runs to the date after it, and the receipt says "Your pay due
     Jun 15 isn't ticked off yet".
   - Each currency uses a pay in its own currency, or the end of the month.
10. **A card that already has entries** (1.8.0).
    - Setting the closing day stores `billsFrom` (that day).
    - Everything owed before the first closing after `billsFrom` (the opening balance, fixes, older purchases) forms
      that first bill, so no old bill can show as Overdue.
    - `cardBills()` tests start from a card with years of history.
11. **The last working day** is the last day of the month that isn't a weekend. The weekend comes from the phone's
    region (`Intl.Locale(...).weekInfo` where the WebView has it, so Friday–Saturday in the Gulf), and otherwise
    Saturday–Sunday. Public holidays are ignored. The form says "the last working day (not counting holidays)".

## 11. Where to borrow from (steal like an artist, within the license)

Tally is MIT. Code comes only from permissive sources, with their copyright line kept. From GPL apps, ideas only.
Before copying, check each source's license file in its repository at that moment.
- **Actual Budget** (actualbudget/actual, MIT, JavaScript/TypeScript), the first place to look for Plan (1.6.0):
  - schedules, the date rules for "every N", "the last day" and "approximately";
  - posting a scheduled entry "on its date" or "today";
  - skipping one date;
  - matching a typed entry to a schedule.
- **rrule.js** (jkbrzt/rrule; check that it is BSD) for repeat rules, if PR #55's own `repDate()` proves too small.
  PR #55's approach (each date worked out from the first) is simpler and enough for the rules in §4.3. Keep it unless
  a rule needs more (KISS).
- **Ideas only (GPL):**
  - Cashew: one overdue row; the next date appears only after the current one is paid;
  - My Expenses: "Month starts on";
  - Firefly III and GnuCash: "Since last run";
  - Realbyte Money Manager (closed source): a card's "payable" and "outstanding".
- **Credit-card rules:** follow the published rules the credit-card research cites (central banks, consumer
  regulators). They are facts, not code.

## 12. The polish round (2026-12-10)

Four design reviews (structure, look, everyday use, other apps) of the round 2 mock-ups, then the maintainer's picks
on the review page "Tally Plan tab: polish round". Where this section and §4 disagree, this section wins.

**Picked.**
- **After payday** (replaces §4.1's Later and Repeating): Due as before, then a **payday line** ("Payday · Wed, Jul
  1", with the flag below) and **one heading per month** after it, as History groups the past. Each item shows once,
  at its next date ("Fri, Jul 3 · every month · ● Card"); undated ones go last under **No date yet**. Every repeat is
  summed up in **one line at the end** ("8 repeats · +$3,250.00 −$1,414.99 a month ›"), which opens the list of
  repeats to pause, change or stop each. With no pay planned, the line reads "End of June".
- **Tapping a row opens it in place** (replaces §4.2's choices sheet): History's opened-row layout, full width: how
  often on one line, two boxes **Last time** (amount, date) and **Then next** (date), then **Skip this time** (tonal)
  and **Edit plan** (text). A repeating item's opened row has Pause in Edit plan. "Paid on its day" is in the form ✓
  opens (its date field), not a separate choice.
- **The receipt** (replaces §4.5's text receipt): the figure first, "until payday, Wed, Jul 1 · ≈ $267 a day", then
  one bar like the phone's Storage screen: what's in the accounts that count, each due item a slice in its emblem's
  colour, the rest (free to spend) in the primary colour; "Due −$350.00" and "In your accounts $4,090.51" under it.
  Then each due line with its emblem, then each account that counts. **Not counted** is one line opening its reasons.
  Two chips: **Accounts that count** (a switch per account; savings start off) and **Payday** (any repeating money
  in, or the end of the month; the largest pay is picked at first). The bar is decorative (hidden from screen
  readers); the lines say the same.
- **Home's due line** stays under the balance bar (§4.6) and is **highlighted**: the tertiary container colour, words
  in bold. It shows only when something is due today or tomorrow.
- **After ✓**: the ticked row **stays until tomorrow**, faded and crossed out, "Paid today", so the person sees what
  happened (Free to spend doesn't move) and can open it after the Undo bar has gone.
- **The ✓ circle** stays plain (no emblem badge).
- **A day strip** in the banner, from today to payday: a dot on each day something is due, in its emblem's colour;
  today marked; a **flag** in the primary colour at the end for payday (never the pay's category emblem: Income's
  banknote is the Cash account's icon, so it read as cash). Hidden from screen readers; it folds away with the banner.

- **✓ opens the filled form** to check and save (replaces §4.2's one tap; maintainer, 2026-12-05).

**Agreed without a choice ("good work").**
- **Plan something** (+) in Plan's bar, opening the plan form (§4.3).
- Rows sorted by date in each group; no "Today" under the Today heading; account names with their colour dot.
- "About" amounts as "≈ −$60.00" on the figure, never the word on the second line.
- Group headings carry their totals, History's "+ over −" column.
- The banner's second line: "≈ $267 a day · 14 days".
- An overdue row with several dates: the grey "2 missed" pill, and the amount owed for all of them.
- **Missed dates**: each date a row with its ✓ and Skip; one main button, **Paid both · −$70.00** ("Paid all 3"),
  writing one entry per ticked date with one Undo; Stop repeating under it.
- **When the real amount differs**: the form ✓ opens shows, once the amount or account is changed, a switch **Use
  $49.99 from now on** ("The plan says $45.00"), off by default, as the balance fix's switch.
- **An empty Plan**: one sentence, four starters (Your pay, Rent, Phone bill, A subscription; each opens the plan form
  filled in), then **Plan something else**.

**Also from this round.**
- **A month that starts on payday** (#56, §5.2) ships with 1.5.12 (maintainer, 2027-01-02; first planned for 1.6.0).
