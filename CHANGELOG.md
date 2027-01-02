# Changelog

All notable changes to Tally are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.5.12]

### Added

- Four new home-screen widgets: quick add, with your first Home categories, each opening the form with that one picked;
  this month as a ring, spent or received, with the biggest parts; your accounts with their balances; and a small +.
- The balance widget can show one account instead of the total: tap its name to choose, for each widget on its own (#72).
- The balance widget made taller shows more: your first categories to add to with one tap, then your latest entries, of
  the account it shows. A tap on an entry opens it in History. While balances are hidden or Tally is locked, the entries
  stay away and more categories take their place.
- The balance widget has a taller size, two cells high, with the account's emblem. Made too small
  for both it becomes the small +, and the + made wider becomes the balance.
- A month can start on payday, or on the last day: Settings → Region → Month starts on. Home, History, Spending and the
  month's ring follow, with the dates beside the month's name (#56).
- Hold Tally's icon on the home screen for Spending, Received or Transfer: that form opens right away, without a widget.
- The evening reminder can come on the weekdays you pick, such as only on Sunday: tap its time in Settings (#57).
- Hide after, beside Hide balances: what the eye shows stays for 1 or 5 minutes after you leave Tally, instead of hiding
  right away (#92). Starting Tally again always hides it.

### Changed

- Settings has a new layout: each choice is one line with its value beside it, Vibration is one choice from off to strong,
  Region is one card, and the buttons under Your data have an icon each.
- The evening nudge is called Evening reminder.
- A widget's + opens Tally's own three buttons: −, transfer and +.
- Widgets are up to date right after the phone restarts, and begin the new day and month while Tally is closed.
- Going back leads to where you were: from History and Settings to the tab you came from, where it was scrolled to; from
  Edit on an account or asset to its own sheet; Undo after Write off opens the loan again.
- A loan's entry opened in History leads to the loan: tap what is still owed.
- + Add account stands after the accounts in Lend, Borrow, Buy, Sell and a new asset too, and what you typed stays.
- A new account or category has Undo in its message.
- With entries selected, a grey button says why it can't be used. Settings says how received categories are changed, and
  the forms how your own account types and colours are removed. An archived account says so wherever it is offered.
- Every save vibrates once.
- Search reads more of what is typed: amounts with their currency ("$50", "50 kr"), "at least" and "at most" (≥50, ≤50)
  and a range (10-20); dates as Tally writes them in each language or in figures (14/06/2026), today and yesterday; other
  words for a kind ("income", "lent", "expense"); an emoji; and the note of a loan or lending.
- Search also finds what you own: an asset is suggested by its name and opens with a tap. While balances are hidden, the
  search bar has the eye that shows them.
- Summary's Weeks list every category with its share, as Days, Months and Year do; only the three biggest were shown. A
  period without spending says there is nothing to compare, not "100% less".
- "Show archived · 1" and the like, as Filters counts; a question of a single sentence ends without a full stop.
- Tally now needs Android 10 or newer. 1.5.11 is the last version for Android 7, 8 and 9: it keeps working there with
  your data, without further updates.

### Fixed

- While Hide balances is on, balances the eye had shown could still be seen in the recent apps, and for a moment on coming
  back to Tally. Recent apps now shows an empty card instead. On Android 10 to 12, no screenshot can be taken while they
  show.
- Reminders and the auto backup keep coming after "Alarms & reminders" is taken back in Android's settings.
- Android's Back while a loan's note or name is typed leaves only that field, and the keyboard's Enter in a note is done
  with the note: neither closes the page any more.
- The day beside a note is no longer cut off at a large text size.
- Search finds a word after an apostrophe ("eau" in "Facture d'eau"), beside an emoji or a sign, and a number inside a
  note ("2.5 kg"). A sign alone ("$", ">") no longer lists every entry.
- Two categories of one name, such as Other for spending and for received, are both suggested, each saying which it is; a
  charge's hidden category no longer brings up its entry.
- A recent search opens what it was kept as, also when others are used more. TalkBack hears how many suggestions there are
  when no entry is listed, and how many a currency or icon search found.
- Inside More's pencil shows every category there, also the ones offered but not taken yet, so Received has it too.
  Those without a tick stay grey while editing.
- Deleting a loan with its only entry says how many payments go with it.
- An entry added to a backup file by hand needs no `id` and no time any more: Restore gives it both (#36).

## [1.5.11] — 2027-01-01

### Added

- An entry can become another kind: tap its kind in the title of its form. Spending, money received, a transfer, lent,
  borrowed, paid back and got back, with what you typed kept and the change said before you save.
- Several entries at once: select them in History (or in a search) and pick one category or one account for all.
- One person written two ways can be joined: rename one to the other's name, and their lists become one.
- An account made in the wrong currency can be put right in its form. Every figure stays; only the currency changes.
- An opened entry has Copy, its details as text for a chat or a note, and Duplicate, the same entry again for today
  (#82).
- A tap on the middle of the ring opens what came in while Home shows Received: by category, for a day, 8 weeks, a
  month or a year, in green (#71).
- The eye is in History too while Hide balances is on, so a balance can be looked at without going back to Home (#92).
- In Spending, tap the date for the calendar and pick any day, week, month or year.
- A tap on a month's bar in Spending's Year shows that month alone, its entries too. Tap it again for the whole year.

### Changed

- A loan reminder names every amount that is due, also after Tally stayed closed for days, each with its day. "+1 day"
  and "+1 week" move the ones it shows.
- Delete and Save changes sit side by side in an entry's form.
- Spent | Received on Home has as much room under it as over it.
- A payment on a loan or a lending also says what is still owed, or "all cleared". Writing off and forgiving say how
  much, and for whom.
- Headings and the small lines over or under a card start above the words in that card.
- The widget's + and the Unlock button take the same colour of your wallpaper as the open tab.

### Fixed

- An account deleted just before Tally closes no longer stays behind in an older saved copy.
- Selecting entries inside a search shows what can be done with them; before, nothing could be deleted or archived there.
- A note changed on an entry with a very small charge no longer drops a charge its currency shows as 0.
- A reminder whose time is jumped over by travelling east comes that same day, not the day after or, for a balance check
  on one weekday, a week later.
- An auto backup that is cut short, by Android or for lack of memory, is said and tried again.
- Restore finds the newest copy also when the backup file itself is missing, broken or older because the last backup was
  cut short, and waits for a cloud folder that is still loading its files. Its question no longer pops up over something
  else when the folder answers late.
- A balance check or evening reminder missed while the phone was off for days comes once it is on again, on a day for it.
- The balance check opened from its notification starts at its heading, with many accounts too.
- This week, opened from Summary in History, ends today and not on the week's last day.
- A new due day picked for a loan is said in a message.
- While the day of a loan or lending is changed, its due day's calendar follows: no due day before it.
- Filters shows a category or person picked in a search, and that one stays when its own kind is picked. Spending is
  offered there also when only a transfer's or loan's charge was spent.
- A time tapped on the wheel counts at once, also when OK follows before the wheel has come to rest.
- An entry whose category is missing, in a backup changed by hand, counts in Other on Home too. A category's long name
  keeps its last line at a large text size.
- A sum begun on the phone's keyboard, like 100-25, goes on in the calculator keypad.
- After a question that closes its form too, TalkBack and a keyboard go on where the form was opened, and on a button of
  the screen when what opened it is gone, like a deleted loan.
- An entry that is part of a balance fix keeps its part when only its note or category changes. Before, the balance could
  move when that fix had been changed since.
- In Greek, a month standing alone is named Μάιος and no longer Μαΐου.
- A search's "Search “coffee”" for a misspelt word is offered also with an amount beside it, like ">50".
- On Android 9 to 11 a direct phone-to-phone transfer brings Tally's data along, as it does on newer versions.
- Picking a backup folder in a slow cloud drive no longer makes Tally wait, and one that is still loading its files isn't
  taken for an empty one: Tally asks before it writes there.
- On Android 7, pressing Back and at once Home while Tally was still opening could stop it.
- On a phone whose Google Chrome or Android System WebView is too old to run Tally, the page stayed empty: now it says
  what to update, and that your notes are safe.
- TalkBack names every category in Settings' ring, also when it is too full to show names, and says what the times,
  Change and Allow in Settings are for. The currency button on Home's ring keeps its place.
- Deleting an account that has both spending and money received names both.
- Opened a second time by another app or in a new window, only one Tally stays open; before, two notebooks ran side by
  side and the last one used could save over the other's entries.
- The first tap after a swipe over Home's ring or Spending's chart works at once; Today and the date above took two.
- A double tap no longer goes through to what its first tap opened: it could change the main currency, an entry's date or
  the day Home shows.
- A tap that leaves a loan's name field does what it was aimed at, and the name is still saved.
- Android's Back shows Home from its top, also when the page before was scrolled down.
- A finger that stops a rolling list no longer selects or lifts the row under it.
- Dates being picked by drawing over the calendar go back when a call or a second finger interrupts.
- Turning the phone with a finger on a row, or with a small menu open, no longer leaves the old layout behind; and a row
  held while the page refreshes no longer leaves its picture on the screen.

## [1.5.10] — 2026-12-26

### Added

- Any number of categories. Home holds up to 24 of a kind; the rest share a "More" circle on the ring, which adds up what
  was spent under it, and open in the entry form with a tap on More, each with its share of that. "For Home" in
  Settings picks which is where, and "Show on Home" does for a new one. Hold More in Settings to move it
  around the ring.
- Inside More, a tap on More in Settings: tick the categories to keep under it. One you untick shows nowhere, and its
  entries stay. Its pencil edits, moves or deletes them. It offers the rarer categories below to a notebook you already
  have, too.
- Home's ring shows your income too: tap Received under it. It always opens on Spent.
- A new notebook asks for your everyday categories and your usual income in two short steps, with rarer ones (travel,
  vet, insurance, taxes and more) ready under More. A notebook you already have stays as it is.
- The balance check comes on the weekdays you pick, any or all of them, at the time you pick.

### Changed

- Spending and received categories have the same two buttons in Settings, "For Home" and "Add new".
- Inside More takes the place of Hide in a category's form and of "Hidden · tap to bring back": the ones you had hidden
  stay hidden, unticked there.

### Fixed

- A line on Home's ring no longer runs under the donut to a slice on its far side, as if it belonged to another one: it
  follows the edge to its own.
- An asset whose worth you had typed yourself no longer goes when you delete its buy and its sale together.
- Edit balance fix no longer shows the balance after you leave Tally and come back with Hide balances on.
- A payment can be edited to exactly the amount shown as owed when that amount was rounded.
- A due day put off from the reminder stays put off when that loan's form was open meanwhile.
- After saved data that couldn't be opened, auto backup stays on and follows the new notebook, and Delete all data
  doesn't bring the old message back.
- "Nothing written today" and "couldn't back up" leave the notification shade when you switch them off.
- History's Charges counts a charge left on its own in its day and month totals.
- A second finger on the screen while you drag a row no longer leaves a copy of the row behind.

## [1.5.9] — 2026-12-22

### Added

- Buy more of an asset, or sell it, from its own panel: the money moves between it and any account, and never counts as
  spending or income. A charge paid with it does. Between two currencies both amounts are asked for.
- An asset's panel lists what you bought and sold of it. Each is in History too, among the transfers, found by the
  asset's name, and can be edited, deleted and undone; the asset follows.
- "Use as the new price" takes the price you bought or sold at for the rest, when it differs. It is off at first.
- A new asset can be "Paid from" an account.
- An asset with nothing left moves out of the list; "Show sold" brings it up, to look back or to buy it again.

### Fixed

- Picking another file from the list of earlier backup days no longer turns auto backup off.

## [1.5.8] — 2026-12-18

### Added

- An asset can keep how much of it you have and the price of 1: 5 g of gold, 0.025 BTC, 12 shares. Tally works out the
  worth, from either side: type the price, or the whole worth. The unit is any short word, and those you used before are
  suggested. An asset without a quantity stays one worth, as before.
- Tapping an asset opens its own panel: its worth, since when that is, and one field to put today's price (or worth) in.
- Auto backup keeps a file for each of the last seven days it backed up, beside "Tally backup.json", and Restore offers
  them with "Pick an earlier day". When the main file is damaged or gone, the days come up by themselves.
- Tally speaks Greek, thanks to [OuiDelaportas](https://github.com/OuiDelaportas).

### Fixed

- Home's ring could leave out every category name once something was spent, with the 11 starting categories on most
  phones: a single % a pixel too close to the next icon hid them all. The icons now give up a little room first, and a
  name longer than its tile ends in "…" instead of hiding the rest.
- The ring's lines stop before the names and % they used to run through.
- Suggestion chips (people, payees) are only as wide as their name.
- Pasting an amount such as "B/. 500" or "S/. 500" saved 0.50, or nothing.
- The grey balance in an account's "Doesn't match?" field could lose its last digit on a small phone.

## [1.5.7] — 2026-12-14

### Added

- An account with entries can be deleted, from its own panel. Move its entries, and its money, to another account in the
  same currency, or delete them with it. If money was transferred to or from other accounts, a switch keeps their
  balances as they are. Everything comes back with Undo. A move leaves its own line in History on that day: what came,
  from which account, and the balance before and after. An account that a loan or lending uses can be moved or archived.
- Home and its spending summary can show a currency only an archived account has, for a period with entries in it: tap
  the currency in the ring.
- A payment on a loan or lending can go into an archived account when no open one has its currency. The account comes
  back with it.
- A name removed from the suggestions is suggested again once you save an entry with it.

### Changed

- Every Archive button carries the archive icon, and deleting an entry asks with Cancel and Archive side by side.
- Delete moved from Edit account to the account's panel, beside Edit account.

### Fixed

- A charge of 1,000 or more typed in the Spending or Transfer form was divided by 1,000 after "Add account" or "Add
  category" was opened from it, on phones that write 12.500.
- Pasting an amount such as "Rs.500" or "kr. 500" saved 0.50: the dot of the currency sign is no longer read as the
  decimal point.
- Days in History and on Home were named a day early after the phone had moved to a time zone further east, until Tally
  was restarted.
- Search finds names typed as they are written ("Coca-Cola", "7-Eleven", "Amazon.com"), "#42", and amounts typed the way
  a row shows them where numbers are grouped with spaces or written in other digits.
- "+1 day" or "+1 week" on a reminder no longer skips the next due day of the same loan, and once both days have come
  the reminder asks for both amounts. Tapped while Tally is open, it is no longer added to a day picked by hand, or
  undone by saving an entry.
- Lend and Borrow find a person's open tab when the account is changed after the name was typed, and when many longer
  names start the same way; before, a second tab was made.
- The first tap on Write off or Reopen right after typing a note on a loan counts.
- A form open over midnight no longer calls the day before "Today".
- The padlock beside a used account's currency is drawn again.
- On a phone with no storage left, Tally says at once that a change couldn't be saved. Before, the entry showed as added
  and could be gone at the next start.
- On older Android versions, opening Tally from its icon while its file picker was still open could start a second copy,
  and entries written there could be lost. The open one is used now.
- An evening reminder missed while the phone was off no longer wakes the phone every minute after a flight east, and a
  full phone is no longer reported as a missing backup folder.
- Restoring a backup from 1.5.2 or earlier no longer says an entry can't be read when two balance fixes of one day
  became one.

## [1.5.6] — 2026-12-12

### Added

- Liabilities always has a Credit cards section, with "+ Add credit card" and its own Show archived. A card shows
  what you owe ("Owed", or "In credit"), and its balance fix and forms ask for the amount owed.
- Empty sections on Assets and Liabilities show a starter card: the section's emblem, one line and its button.
- Categories can be deleted, built-in ones too. An unused one goes at once, with Undo; a used one says how many entries
  use it, then moves them to another category (balances stay) or deletes them too (balances go back), with Undo.

### Changed

- A balance fix's Edit changes the fix's own amount (Adds | Removes), showing the balance before and after, with Undo;
  "Add what it was" opens the entry form on the fix's account and day. Search finds a fix by its amount.
- Edit on a loan entry opens that entry's own form. Tap a loan's name to rename it. Its rows open as History's do,
  with "Still owed" and "● Bank after this"; deleting asks first and keeps the loan open.
- Summary: an opened category's entries open in place, with Edit and Delete, across the whole card, and the list
  always ends with "Show in History". Home's entries list heads its days as History does.
- Categories: "Hide" takes the place of Remove; hidden ones wait under "Hidden · tap to bring back". The received
  Other no longer looks like an Add button.
- Transfers between currencies: the amount that arrived is a real amount field with its calculator; swap exchanges
  both accounts and both amounts; "+ Add account" under From and To; a new transfer starts from the last one's
  accounts.
- A backup folder Tally can't reach says so once, with one button: Pick folder.
- Delete all data keeps what Home opens on; Export and Save backup are off while the notebook is empty.
- Every 24-hour time has two digits (09:05).
- One name for each thing, in all 9 languages: Spending and Received, Lend and Borrow,
  Fix balance, Pick, Entries, Due days; buttons say "Delete" and the message "Deleted". Notifications word things as
  the app does. Many translations read more naturally, and the bank-fees category no longer shares its name with
  Charges in German, French, Portuguese, Russian, Turkish and Indonesian.

### Fixed

- The lock screen and the "keeps stopping" screen follow Tally's own light or dark theme, so their text stays readable
  when the phone's theme differs.
- Switches stay on the right on a small phone, and an amount field's grey hint fits at large text.
- Quick add from the widget with every account archived asks to add one.

## [1.5.5] — 2026-12-10

### Added

- Swipe down to close a panel that slides up from the bottom (a form, a picker, an account's details), as in
  Android's own apps: drag its handle or title, or the panel itself once it is scrolled to the top, and let go past a
  third of its height or with a flick. Back and ✕ work as before.

### Changed

- Choice buttons (accounts, types, filters) are a little slimmer after the name, so more fit on a line: on a small
  phone Credit card now sits beside Bank and Cash instead of starting a new line.

## [1.5.4] — 2026-12-05

### Added

- Lock Tally (Settings → Privacy, #42): opening Tally asks for your fingerprint, face or screen lock. Lock after: right
  away, 1 minute or 5 minutes. While it is on, Recent apps shows an empty card, screenshots are blocked, the widget
  shows dots instead of the balance, and notifications carry no names or amounts. Quick add and notifications ask to
  unlock first. Tally has no password of its own: the phone's lock always opens it.

## [1.5.3] — 2026-12-03

### Added

- Hide balances (Settings → Privacy): every balance and total shows "••••". While it is on, the top bar has an eye
  that shows them until you leave Tally, and a ⋮ menu holding History and Settings. Tapping an account, loan or
  asset shows its own figures. The widget hides its balance (Spent today stays), notifications carry no balances,
  and screen readers say "balance hidden".
- A backdated entry can be taken out of a later balance fix: the entry form shows "Part of the Jun 15 fix", a switch
  that says what Save leaves ("Cash stays $431.75"). Switched on, the balance stays and the fix shrinks (with the
  entry's charge); once a fix has taken one in, the switch starts on for the next. The fix, opened, lists what each
  entry took and what is not found yet, or "Fully explained"; the entry says which fix it is part of. Editing or
  deleting such an entry gives the money back, and Undo covers it.
- An account's "Doesn't match?" field can start from the balance shown in grey: swipe across it to fill it in, or
  type + − × ÷ first to work from it ("2,443.00 − 43").

### Changed

- A loan payment, opened, shows what is left as two chips, "Money left" and "Then charges" (or "Then extra"), instead
  of a sentence.
- The loan sheet says what its figure is right under it ("left of $630.00 · Partly paid"), then its parts. While
  balances are hidden it leaves out the paid-back bar, as an opened entry does.
- A new notebook's welcome card is one short line: "Add each account with what it has now."
- Fixing an account's balance again the same day adds to that day's balance fix instead of making a second one.
  Opened, the fix lists each time it was set.

### Fixed

- An opened entry's figures never break across two lines ("BDT 2,443.0 / 0"): a box too narrow moves to a line of its
  own, and a figure too wide for the screen is set a little smaller.
- An account's colour dot stays on the same line as its name (a transfer's "Everyday → Cash" no longer leaves the
  dot at the end of the line above).
- Deleting an entry deep in a long list keeps your place on tablets, on a phone held sideways and in History, and
  Undo puts it back in its spot. Deleting deep in History is faster.

## [1.5.2] — 2026-11-29

### Fixed

- A monthly reminder for a loan or lending with no payback day, missed because the phone was off or a battery saver
  held it, now comes as soon as the phone is back instead of a month later (once, however long it was off).
- A loan or lending written down after its monthly reminder time no longer sends that reminder a minute later, and
  one paid or re-dated on its reminder day isn't reminded that day.
- A reminder already shown doesn't come again when the phone's clock goes back a day (a time zone to the west).
- Changing an asset's value says "Saved" and offers Undo, as every other change does.
- Deleting an entry deep in a long list (Home's entries for a year) keeps your place: the next entry takes its spot,
  and Undo puts it back in its own.
- In a big notebook, editing an entry far down History is as quick as near the top (it no longer redraws every entry
  above it), and search answers its first letter about twice as fast: it prepares while waiting for you to type.
- One search is kept once in the recent searches, as you left it: a suggestion you tapped together with the words
  typed beside it, which come back when you tap it again. A search made after Clear all or ✕ is kept on its own,
  and a suggestion whose chip you removed isn't kept with it.

### Changed

- Loan and lending reminders say "due" with the same word the app uses, in both directions: French, Russian,
  Turkish and Chinese no longer mix in a second word for paying back, and "Set a due date" names a due date in
  French, Turkish, Chinese, German, Spanish and Portuguese too.

## [1.5.1] — 2026-11-14

### Changed

- A new Received entry opens on its categories with none picked, as Spent does, under "What was it?"; it no longer
  starts with Salary.

### Fixed

- The swap button between From and To in a transfer sits midway between them.

## [1.5.0] — 2026-11-14

### Added

- A loan or lending with no payback day gets a reminder once a month, on the day the money was lent, until it is paid
  back, with *Record payment* and *Set a due date* buttons.
- **A year** as a period on Home and in History, picked from a grid of years like the months (#41).
- The spending summary's **Year** tab: a year's 12 months as bars you swipe through, the year against the same months
  of the year before, and its categories (#41).
- **Settings → Region → Home opens on:** today, this month or this year (#41).
- An account's colour shows as a dot before its name everywhere an account is named: entries, loan rows, sheets and
  Filters (#37). A picked account in a form is tinted in its own colour, as in Filters.
- Hold and drag to reorder accounts, credit cards, loans, lendings and other assets, and Home's balance chips (#33).
  Home's chips keep an order of their own.
- **Search inside History** (#37), from Home, Assets, Liabilities and History: type words, a payee, a number or a
  month and pick a suggestion to turn it into a History filter, each showing how many entries it leaves. The words that
  matched are marked in the list (and in a loan's or balance fix's note), a typo offers the word it was close to, and
  the last five searches wait under the empty field. Recent searches stay on this phone only: never in backups, device
  transfer, exports or logs.
- **History from all time**, with a period chip and a **Filters** sheet: by account, by kind (spent, received,
  transfers, lent, borrowed, balance fixes), category, person, or the accounts a transfer went between. Each choice
  shows how many entries it leaves; months and days carry their totals as a column: what was received over what was
  spent, one line per currency.
- Search and History small touches:
  - a month or a day typed in the search ("may 2025", "jun 14") is offered as a period, with its entry count;
  - suggestions start from two typed letters (one character in Chinese, Japanese and other scripts without spaces)
    and wait while entries are selected;
  - a recent search keeps the suggestion that was tapped, with its emblem; searches that found nothing are not kept;
    each can be removed with its ✕, and **Clear all** empties the list, both with an Undo;
  - with every entry selected, the button reads **Clear selection**;
  - an entry edited so that it no longer fits the filters says "Saved · no longer in this list" and offers Undo.
- **Archive an entry instead of deleting it.** An archived entry leaves History's list, search and suggestions, and
  nothing else changes: every balance, loan, total, Home, the Summary, the widget, the morning check and the CSV export
  still count it. Deleting asks "Delete this entry?" with one line on what Delete changes, then Delete, **Archive
  instead** or Cancel, once for a whole selection; "Archived" then offers an Undo. Selecting adds **Archive selected**
  beside Delete selected. A charge or extra is archived with its entry.
- **The Archived screen**, from an archive button at the end of History's Filters line while anything is archived:
  the archived entries under their month and day headings, without totals; an opened one offers **Unarchive** and
  Delete.
- **Settings → History → Archived entries in search** (off at first): search also lists archived entries, marked
  "Archived", each with Unarchive and Delete. While selecting they are faded and can't be picked.
- History's bar, its Filters line and the month in view stay at the top while the entries scroll, the next month's
  heading taking over; Settings keeps its bar and the section in view the same way.
- **Charges** and **Extras** as kinds in History's Filters and in search, with their counts; search finds them by
  name and by words such as "fee" or "tip" in each language, and their month and day headings read "Charges" or
  "Extras" with the amount.
- **Suggested names** in the forms: the people under Lent to / Borrowed from, and the payees under Paid to / Received
  from, are compact chips, each with a ✕ that takes the name out of the suggestions (its entries keep it), with an
  Undo.
- **Summary rows open in place** to the newest 5 entries behind their amount, with **Show all** opening History on
  the same period and part.
- **Charges and extras.** Each has its own calculator and a preview of what it adds up to:
  - a **transfer charge** (an ATM or cash-out fee) on a lend, and **Add a charge** on spending, such as VAT or a
    service charge; the fee on a transfer and on a loan payment is now called a transfer charge too;
  - **charges** on a borrow (a fee and interest) and an **extra** on a lend (interest), and an extra on a payback (a
    tip), in a tonal card under the amount;
  - what is owed includes them: a lend's transfer charge and extra, a borrow's charges.
  - CSV export names them: `expense-fee`, `lend-fee`, `lend-extra`, `borrow-fee` and `loan-extra`, one line after
    their entry, in the same columns as before.

### Changed

- Entries read in two lines, the same in History and Home: what it was and how much, then its category and
  account. A tap opens the entry in place (the time it was added, the balance left, a loan's progress, any note on a
  loan or balance fix) with Edit and Delete inside (Edit opens a loan's own sheet).
- **Charges count as spending.** A purchase's charge counts in its category, every other charge in a grey **Charges**
  part on Home's ring and in Summary. An extra you get on top is income. A charge or extra sits inside its entry
  instead of a row of its own, and searching counts entries the same way. Transfers, the money loans and lendings
  move, and balance fixes still never count.
- **Past fees now count.** Fees already recorded on transfers and loan payments count as spending, so earlier days and
  months show more spent. No balance changes.
- A new notebook starts without the Fees category; an existing one keeps it.
- Paid more than you owed, or paid more than was owed to you? Tally asks: **Track as charge** or **Track as extra** on
  that payment, or a new loan or lending the other way. The income form no longer opens from here.
- The questions that decide what happens to a notebook are stacked, full-width answers that say what each does: a backup
  folder that already holds a backup (Restore / Overwrite / Cancel), a backup that can't be read (Choose another folder
  / Overwrite / Cancel), restoring a file you picked (Cancel / Restore; Restore / Choose another file / Cancel is the auto backup's) and **Delete all data** (Save backup
  / Delete without a backup / Cancel). Overwrite and Delete ask once more before they act, where Cancel and Android's
  Back close everything.
- One name per thing: **Account** on every form (not "Paid from" or "Into"), **Received** for money in (the entry,
  History's filter, "Received categories" in Settings), **Due** for a payback day, **Borrow money** beside Lend money,
  and "At the start of today: $4,182.50" on an account. The account helper texts and Settings' reminder line are
  shorter, and every note field reads the same. The Received form uses Spent's category chip.
- Home's balance bar is stacked: "4 entries ›" on the left, on the right "Total in USD" over the figure, or, with
  several currencies, one line each (the code in one column, the figures in the other). Home's chip row fades at an
  edge where more chips wait.
- Loans and lendings say each thing once: a row reads person and what's left, then the account and due date beside its
  status (Active, Partly paid); the loan's sheet leaves out what the row already says.
- The Summary shows whole amounts on every tab (a compact form such as 12.4K only from five digits), and its Days and
  Months tabs show one day's or one month's categories as a pie, with the total under it. Days is no longer the last 7
  days as bars; use ‹ › to move a day.
- Small marks: History's Select icon is a checklist; the net worth card has no explaining line and the same soft
  container in light and dark; a category's emblem is the button that changes it (a pen over a dark tint, replacing the
  "Change emblem" text); amount fields start with the currency's own decimals ("4,167.50"); negative balances use a
  true minus; an empty notebook's History keeps only Search until the first entry, and the welcome screen only Settings.
- While entries are selected, the period and Filters row stays in place, dimmed and not tappable, so nothing jumps; the
  filter chips continue on the Filters line, with Clear all last. The selection bar shows only the count, so its
  buttons fit in every language on small phones; TalkBack still reads "2 selected".
- An archived account comes back with **Unarchive** (was "Show again"), the same word as for entries; its drop slot
  reads "Drop here to unarchive".
- The Summary draws no chart when nothing is spent: the total, the message and the button say it.
- Net worth and You owe list the notebook's currency first.
- A 1.5.0 backup restored in 1.4.4 keeps every balance. What 1.4.4 doesn't know is left out: the amounts on top of a
  draw (so a lending reads lower there) and the links of charges (a purchase's charge becomes a plain expense).
- History and Home's Year entries list stay quick with years of entries.
- A dragged Home chip swaps places as soon as its own edge passes the middle of the next one.
- The calculator groups numbers as you type them (1,250 + 300), the way your phone writes them.
- Credit cards without a colour of their own are purple, so they no longer look like bank accounts.
- Nothing is cut short or shrunk any more: names, notes, categories, chips, fields, tabs and buttons wrap onto another
  line. On small phones and with large text, entries, accounts and lendings stack from the left.
- Home's account chips show a larger icon, with the name (on two lines if need be) and balance beside it; where the
  date doesn't fit beside the ‹ › arrows, they make room for it.

### Fixed

- Home's ring shows category names whole or leaves them out: they are never cut with "…" or shrunk, and never overlap,
  even with long names and many categories.
- A sheet closes only when the tap began outside it, so dragging from a field's text to beyond the sheet's edge no
  longer closes it.
- A loan or lending reminder says "no due date" and "Due today" the same way everywhere, and on a locked screen reads
  "A loan or lending reminder" without names or amounts.
- Summary closes an opened row when the tab or the period changes.
- With TalkBack, Select, archive, delete, Unarchive, Undo and a long press keep the focus on the next row or the
  matching button instead of throwing it to the top of the page; an entry deleted or archived from its sheet no longer
  comes back with its row opened.
- A double tap on an answer in a dialog no longer also answers the question that answer opens next.
- Android's screen reader reads a locked currency as one sentence ("Currency: USD. Locked: this account has entries").

## [1.4.4] — 2026-11-06

### Fixed

- With the calculator open, tapping "Add a fee" on a transfer or a loan payment, or any other field, opened the phone's
  keyboard under the calculator's keypad, both on screen at once. The calculator now closes first (the sum typed so far
  is worked out and kept), so only one of them shows.

## [1.4.3] — 2026-10-29

### Added

- **Settings → About → Buy me a coffee** opens Tally's Ko-fi page in the browser, for anyone who wants to support its
  development. Tally itself still never goes online.

## [1.4.2] — 2026-10-27

### Added

- Tally speaks Spanish, Brazilian Portuguese, French, German, Russian, Simplified Chinese, Indonesian and Turkish,
  following the phone's language: every screen, notification and the widget, and the store listing. On Android 13
  and later, Settings → Region shows the language and opens Android's setting to pick one just for Tally. Numbers,
  dates and money keep the phone's own format, also on phones in a language Tally isn't translated into. The
  translations are drafts, to be reviewed by native speakers.

- A "Paid to" box beside the picked category when spending, and "Received from" when money comes in, offering names
  used before as you type. Entries show it as their title, and the CSV export has it as its last column (`payee`).
- Add a category or an account right from the entry form: the dashed Add tile and chip open the same form as in
  Settings, and the entry comes back with everything typed and the new one picked.

### Changed

- Account chips are a little narrower, so more fit on a row, and a picked one shows a check in its emblem instead of
  growing, so the chips no longer move when one is tapped.
- The example in a new category's name box fits its kind: spending or money in.
- Saved data and backups are version 7 (for the payee); an older Tally warns before restoring a newer backup.
- Shares and comparisons are written the phone's way (12 %, %12), and counts of a thousand or more are grouped.
- The time picker writes AM and PM the way the phone's language does.
- A search for a person finds names whatever their accents or Turkish dotted and dotless i.
- An emblem search in a script other than Latin finds nothing, instead of listing every emblem.
- Long lists (History over months, a busy notebook) open and scroll faster, and saving an entry in a large notebook
  takes less time.

### Fixed

- Picking the auto backup's folder again no longer turns auto backup off, and a damaged backup in a newly picked
  folder offers to replace it.
- While saved data can't be read, changing a setting no longer hides the problem at the next start or turns auto
  backup off, Restore offers the auto backup first, and restoring a file keeps auto backup on.
- A daily backup missed because the phone was off or Tally was stopped runs a minute later, not a day later.
- A backup file saved by an editor with a byte-order mark restores.
- A loan payment counts only against what was borrowed or lent by its day, so a later loan keeps its due date.
- A name typed in another case adds to that person's open loan instead of starting a second one.
- A payback day can't be set to yesterday after midnight passes with the form open.
- An amount that rounds to nothing in its currency ($0.004) is no longer saved as $0.00.
- Going back from the low-balance question no longer changes the account offered next time.
- The focus stays on screen when a button turns itself off (Next reaching today), for TalkBack and keyboards.
- A long list (History, a day's entries) keeps the entry you were looking at in place after a save, an Undo or going
  back to it.
- History keeps only listed entries selected, so Delete never removes one out of sight (after midnight, or an Undo).
- The evening nudge and the balance check still come, a minute late, when the phone was off at their time.
- A save that both of the phone's stores refuse is said even the first time.

## [1.4.1] — 2026-10-20

### Fixed

- Currencies:
  - Every currency is listed with its name, also on phones whose Android System WebView leaves most currency names out
    or can't list currencies at all (before version 99), so the Guatemalan quetzal, the Panamanian balboa and the rest
    can be found and chosen everywhere. Newer currencies (Zimbabwean Gold, the new Sierra Leonean leone, the Caribbean
    guilder) can be chosen too.
  - The currency search finds a currency by a country that uses it ("Germany" finds the euro, "Ecuador" the US dollar,
    "Panama" the balboa, then the US dollar), by its name in the phone's language or in English, without accents and
    with other endings ("quetzales", "balboas"), by its code and by its sign ("B/.", "Q"). The best match comes first,
    so Enter picks it: the code typed in full, then a name, then a country, and a retired currency after the one that
    replaced it ("Croatia" lists the euro before the kuna). Names with "&" or "St." can be typed with "and" or
    "Saint", and letters such as ı, ł, ø or full-width ＵＳＤ match their plain forms.
  - Currencies the phone has no sign for show the one used at home: B/. for the Panamanian balboa, S/ for the Peruvian
    sol, Ksh, TSh and USh for the Kenyan, Tanzanian and Ugandan shillings, Cg. for the Caribbean guilder, and a few
    more.
  - The picker lists the currencies of assets under "In use" too.
- Auto backup: changing its folder to one that already holds a Tally backup no longer writes over that backup when
  the question "Restore it or replace it?" is answered "Not now" or closed. Auto backup stays off until Restore it or
  Replace it.

## [1.4.0] — 2026-10-19

### Added

- A loan payment can carry a fee, such as a sending or cash-out charge: "Add a fee" on the payment card. Like a
  transfer's fee, it comes off the account, shows with the payment in History and is never counted as spending.
- Paid more than you owed? The extra can now also be booked as income (they paid you more: the income form opens, so
  you pick its category) or as that payment's fee (you paid them more), besides a new loan the other way.
- Restore can be undone. Before auto backup first writes into a folder that already holds a Tally backup (or one that
  can't be read), it asks whether to restore it or replace it, instead of writing over it.
- CSV export: a transfer's received currency and a loan's person, as new last columns; a loan payment's fee is
  "loan-fee".

### Changed

- Buttons, chips and list rows are at least 48px to tap, and calendar days 48px tall where the screen has room; account
  chips, segmented buttons and calendar days are a little taller.
- On a phone held sideways, the date and period pickers show the calendar beside the rest, so a whole month fits with
  days as tall as the screen allows.
- On a short screen (a 16:9 phone, split screen), the calendar's days give up a little height so a whole month and the
  buttons still fit; a picker still too tall for the screen scrolls with a swipe on its calendar.

### Fixed

- Saved data:
  - An entry saved just before Tally was swiped away from recent apps is no longer lost. Android's web view writes its
    storage a few seconds late, so Tally now also keeps its own copy of every save, written at once, and opens with
    whichever is newer.
  - If one of those copies can't be read, the other one opens; the unreadable one is kept aside (once) to save as a
    file, and goes once it is saved.
  - A save that fails (phone storage full) now says so, with a button to save a backup file.
  - Amounts Tally works out itself past a trillion (a balance fix in some currencies) are no longer dropped on the next
    start, and amounts up to 9 trillion can be typed.
  - Delete all data stops when its backup wasn't saved.
  - Restore says how many accounts and entries it will really bring back (counting what it leaves out), and warns
    about a backup from a newer Tally. A backup file that can't be read no longer blocks Restore: the file picker
    opens. Restore, then Undo, leaves auto backup as it was.
  - Data that couldn't be read at start-up stays offered in Settings until it is saved as a file or deleted, and no
    longer switches auto backup off.
  - Odd backups load the same every time (repeated ids, impossible years, nameless types); deleting an asset can be
    undone.
  - CSV opens in Excel with names in any script, amounts are rounded, and the formula guard also works after spaces.
- Amounts:
  - Text a keyboard inserts in one go (a clipboard suggestion, voice) reads like a paste. Pasted "1,234.567" and
    "0,250" keep their decimals, a currency sign around a pasted amount is dropped, and Arabic and full-width commas
    and Myanmar, Khmer and full-width digits work.
  - Money rounds as shown (1.005 → 1.01, negatives away from zero), and a balance fix that differs only below the
    currency's decimals already matches.
  - Chart labels use the phone's short form (1.5K); every sign sits where the phone's language puts it (after the €
    in Dutch, beside the number in Arabic) and stays on its amount's line; the ring's currency switch stays when the
    donut shows no stats; empty amount fields show a plain "0".
- Loans:
  - Enter in Edit payment no longer records a new payment on the loan underneath.
  - A loan whose leftover is below the currency's smallest coin is cleared, and paying the amount shown clears it
    (no "$0.00 more", no "Partly paid · $0.00 left").
  - Editing a payment's account or day moves its fee with it. The Lend / Borrow form's currency follows the account
    picked. With no account left in a loan's currency, the loan says so and offers only writing it off.
  - No payment can end up before the loan began; the merge hint says what will be owed; a name typed out in full adds
    to that person's open tab; notes on added amounts show; a written-off lending shows what was let go; clearing by
    drag names the account it uses.
  - A new due date moves every amount due by then. +1 day or +1 week on a reminder counts from the day it was tapped,
    and an Undo can't take it back.
- Dates:
  - Dates use the Gregorian calendar on phones set to another one (Persian, Hijri, Buddhist…), keeping the phone's
    other choices such as Latin digits.
  - At midnight with the app open, Home, History, an open form and an open date picker move to the new day.
  - Due reminders show dates in the phone's own order; an entry dated ahead (after crossing time zones) counts on the
    day it was written for the evening reminder; a one-day range of yesterday says Yesterday, and so does the last
    backup's time.
- Screens:
  - Undo no longer sits over a sheet opened after a change, where a tap meant for the sheet could undo it; Undo closes
    open sheets first; an entry deleted meanwhile no longer opens as an empty form; Enter in the icon search only
    searches.
  - With every account archived, Home says so and offers to show them.
  - Long names stay readable in the balance check, Settings and account chips at narrow widths and large text, and
    names in right-to-left scripts keep their direction.
  - Large balances show whole at large text sizes: one too long for its line moves under its label, account chips
    widen to fit it, and a total or amount that still doesn't fit is set a little smaller.
  - A long name wraps in a sheet's title and in dialogs instead of pushing the close button off, and ends in "…" in
    chips with their ✓ kept; "First day of week" uses short day names where the long ones don't fit.
  - A two-finger pinch on the summary chart no longer moves it to another week or month.
  - A fee saved with its transfer's own time lists just above it.
- Android:
  - With auto backup on but its folder out of reach (a new phone, a reinstall), Settings says so and asks for the
    folder again. Folder problems are said instead of looking like a cancel, "Couldn't back up" goes once a backup
    succeeds, and Back up now says when there is nothing ready to save.
  - Back up now and Restore from the backup folder no longer freeze the screen while a slow folder (a cloud drive)
    answers, saves go on during a backup, and two backups in a row never mix up their answers; Restore refuses a file
    that isn't a backup before handing it to the screen, so a large wrong file can't freeze the app.
  - Two exports started at once each save their own file; an export left waiting is deleted after a day.
  - The widget fits its text at large text sizes instead of cutting it off, and still resets at midnight on a day the
    clocks change at midnight.
  - If Tally's screen keeps stopping, it shows a message with Try again instead of restarting over and over (and a
    screen Android closed while Tally was out of sight simply reopens).
  - Answers from Android (backup, restore, saved files) reach the screen even after it was rebuilt; a malformed link
    from another app can't crash Tally.
  - The first-open permissions dialog survives a first launch from the widget; no reminder is set before the app has
    first opened; permission answers stay out of Android's own backup.

### Accessibility

- Screen readers hear values: the donut's totals, ring percentages, the chosen date and currency and a dialog's text;
  chart bars say which one is selected.
- The focus stays on its control when the screen, a calendar or a chart redraws, and goes to its replacement after a
  sheet closes.
- Ring percentages redraw after a light or dark switch.
- The donut's currency switch is 48px tall to tap, and the keyboard's focus ring shows whole in lists and segmented
  buttons.

## [1.3.2] — 2026-10-16

### Fixed

- A transfer's fee (ATM or cash-out charge) no longer counts as spending. It still comes off the account that paid
  it, and History shows it with its transfer ("Bank → Savings"), but it is left out of the ring, the day's
  total, the spending summary, the balance check and the widget, like the transfer itself. Before, it was saved in the
  built-in "Fees" category and showed up under whatever that category had been renamed to, such as "Food".
- Entries keep their time of day again. 1.3.1 dropped it every time the app started, so entries made on the same day
  could show in the wrong order. Entries that lost their time are put back in the order they were written, newest
  first; balances never depended on it.

## [1.3.1] — 2026-10-02

### Fixed

- Money in every currency: amounts keep up to 3 decimals and show in each currency's own (¥1,250, KD 1.250), and a
  rounded-away amount never shows as "−$0.00".
- Amount fields and the calculator write numbers the phone's way (1.234,56 on a German phone, 1 234,56 on a French
  one); either separator key types the decimal point, and a pasted "12,50" or "1.234,56" reads as meant.
- A loan's draw can no longer be deleted (alone or in a multi-select) below what was already paid back, and a payment
  can't be dated before the loan began.
- Undo disappears once something newer is saved, so it can never bring back an older state over it; deleting several
  entries says how many actually went (a transfer's fee goes with it).
- Archiving an account that still holds money asks first, since its balance leaves the totals.
- Backups and saved data from anywhere load safely: unknown settings are ignored, odd values can't stop the notebook
  from opening, impossible dates and amounts are fixed or left out.
- Back closes the top-most thing first (a date picker before the keypad under it); the keypad follows the phone when it
  is turned; messages show above the keypad instead of under it; a quick second tap where a sheet just closed no
  longer opens what was underneath; an operator typed right before another replaces it.
- The morning balance check shows whole account names; date ranges follow the phone's date order and show the year
  when it isn't this one; a tablet with its keyboard open keeps the tablet layout; Delete all data's backup question
  answers "Save backup" or "Skip"; Home starts at its top after the first account.
- Android: Android's own backup is off on Android 7 and 8, which can't keep it encrypted; reminders for different loans
  can no longer replace each other; the daily backup stays scheduled even if a run fails; saving a file no longer
  pauses the app; a missing or updating System WebView shows a message instead of a crash; in split screen Tally
  keeps working while it is visible; a "+1 day" tapped on a reminder is never undone by the app; light system bars
  from the first frame; WebView usage statistics are turned off.

### Accessibility

- Sheets and dialogs take the screen reader's and keyboard's focus as they open, hide the page behind them, and give
  the focus back when they close.
- Loan history rows, the time wheels, the ring's currency switch, the loan's progress bar and calendar days now say
  what they are and their state; colour swatches have names.
- Ring percentages keep their category's colour but always read at 4.5:1 or more; colour swatches and switches are
  48px to tap.

## [1.3.0] — 2026-10-02

### Added

- Settings → Region: choose the first day of the week (Monday, Sunday or Saturday) for calendars and weekly
  summaries, and 24- or 12-hour time. New notebooks start on Monday and 24-hour (the international standard);
  existing notebooks keep what they showed.

### Changed

- A new notebook starts by choosing its currency instead of a preset one; it becomes the main currency, which can be
  changed in Settings → Region.
- Neutral examples: the account name hint no longer names a bank, and popular currencies are listed by world use.
- Screens of every size: Tally is checked on small and large phones, foldables and tablets, with normal and large
  text. Text follows the phone's font size up to 130%, so layouts stay usable at the largest settings; long names
  shorten with "…" instead of pushing amounts off screen; buttons grow to fit larger text; the calculator keypad
  matches the sheet's width on tablets; dialogs scroll on short screens.
- Phones can be turned sideways: the ring fills the left of the screen and stays in view while the buttons, balances
  and entries scroll on the right, forms use the full height, and the calculator keypad sits beside the form instead
  of covering it.
- Tablets and unfolded foldables use their room: a side rail replaces the bottom bar, and on wide screens Home shows
  your accounts and the day's entries beside the ring, Assets and Liabilities show their lists side by side, and forms
  open as centred dialogs.
- Category names around the ring are easier to read: never smaller than 10px (9px in a full ring), they follow the
  phone's text size, and a name is shown whole or not at all, never cut off.

## [1.2.7] — 2026-09-30

### Changed

- Tally no longer asks for the Internet permission: it never used the network, and now it can't.
- The test-build signing key moved out of the repository into a CI secret, and the APK no longer carries Google's
  encrypted dependency-metadata block (both asked for by F-Droid).
- Reproducible builds: F-Droid's own build of a release is byte-for-byte the signed GitHub APK, so F-Droid can ship
  Tally with the same signature. CI checks this on every push, in F-Droid's build environment.

## [1.2.6] — 2026-09-30

### Changed

- Loan and lending reminders ask for what is due, not the whole tab. If someone owes 300 that is overdue and has
  since borrowed 1000 more, due later, the reminder says 300 and adds "1,300 in all". The loan's row, its due card and
  the suggested payment say 300 too. Payments go to the borrowing due soonest, and each borrowing shows what is left
  of it.
- "+1 day" / "+1 week" on a reminder moves every borrowing that is due by today.

### Fixed

- Once a borrowing with a due date was paid off, its date no longer keeps the whole loan or lending "Overdue". The
  next reminder moves on to the next borrowing's day.
- Reminders still on screen keep up with the app. The balance check shows the new balances after you write something
  down, without a new sound, and goes away after "All match". A due reminder shows the new amount, or goes away once
  that loan or lending is paid. The evening nudge goes away once something is written that day.

## [1.2.5] — 2026-09-28

### Changed

- The balance card on Home ("Do these still match?") appears from your Balance check time, and not at all while that
  reminder is off (it used to show from the first open of the day).

## [1.2.4] — 2026-09-28

### Added

- Once you have a few entries and the daily backup is still off, Tally suggests turning it on (at most once a week).

### Changed

- Delete all data first offers to back up (OK / No), even when a backup exists, since it may not have your latest
  entries; then it asks once more to be sure (Yes / No). If backing up into the daily backup's folder fails, it offers
  to save a backup file instead.

## [1.2.3] — 2026-09-28

### Fixed

- Vibration strength could feel reversed on some phones (the lighter levels buzzing harder than the stronger ones); it
  now always rises from Light to Strong.

## [1.2.2] — 2026-09-28

### Added

- On first open a small "Permissions" dialog asks for notifications and unrestricted battery (which also lets reminders
  come on time), each with its own "Allow", and Done. Anything left off waits in Settings.

### Changed

- Settings → Reminders shows a small "Permissions" card listing only what's denied, each with an "Allow" button; a row
  disappears once allowed. "Battery is fine" is gone. It also shows while only the daily backup is on.
- The launcher icon fills your launcher's own shape (an adaptive icon, and a themed one on Android 13+) instead of
  sitting small on a light backplate.
- Reminders aren't re-armed when nothing about them changed, and each save turns the notebook into text only once.
- Lighter on battery: the home-screen widget no longer wakes the phone every 30 minutes, the app stops all work while
  in the background, and an unchanged notebook never triggers a backup write.

### Fixed

- The Reminders card in Settings could offer "Allow notifications" although they were allowed; it now checks Android's
  permission itself and updates the moment a permission changes.
- A phone that had never shown Android's notification prompt for Tally (for example after restoring data) now gets it.
- Reminder notifications showed a plain white dot in the status bar; they now show Tally's card.
- An evening nudge delivered late, after midnight, no longer says "Nothing written today" about a day that has just
  begun; and there's no nudge before any account exists.
- On phones that clear memory aggressively, a CSV or backup export, a restore or a new backup folder chosen in Android's
  picker is no longer lost when Tally was closed in the background meanwhile.
- If Android's web engine crashes or is stopped for memory, Tally restarts its page instead of closing.
- Reminders and the backup are re-armed after a "fast boot" (some HTC, Xiaomi and older phones) and whenever the widget
  refreshes after a restart.

## [1.2.1] — 2026-09-28

### Added

- **Daily auto backup:** pick a folder once and Tally keeps one file there, "Tally backup.json", updated every day at
  your time when something changed. It stays after an uninstall. Switching it off and on keeps the folder; "Change"
  picks another; "Back up now" backs up at once.
- **Restore from backup** offers the auto backup file first (with its date and counts), or any other file.
- **Balance check reminder:** a daily notification with your balances; tapping it opens the morning check.
- Settings shows what could keep reminders from arriving (notifications, on-time alarms, battery) with a fix for each.

### Changed

- The time picker is a scroll wheel like your phone's clock (hours : minutes, AM/PM on a 12-hour phone), with any
  minute of the day; times follow the phone's 12 / 24-hour setting.
- Loan and lending due-day reminders come at a time you pick (09:00 until you change it).
- Reminders arrive at the exact time where Android allows it, follow the local time after a time-zone change, and
  each kind has its own notification channel.
- With auto backup on, "Back up now" replaces "Save backup".

### Security

- The app's web view only loads Tally's own files and has no file, content or location access; web links open in
  the browser and any other kind of link is ignored. Files are read and written only by the app itself, where you
  picked.
- Android's own backup includes Tally's data only when it is end-to-end encrypted (no more plain `adb backup` copies).
- Notifications show no names or amounts on a lock screen that hides sensitive content.

## [1.2.0] — 2026-09-27

### Added

- **Haptics:** every tap, keypad key, long-press and save gives a crisp click, and dragging a category clicks as it
  passes each slot. Settings → Feel has an on/off switch and a 5-stop strength slider, from your phone's lightest tick
  to a strong pulse; it plays even when the phone's own touch vibration is turned down or off.
- Tap the donut in Settings to choose what the middle of the Home donut shows: spending, income, both, or nothing.
- In History, swipe sideways to move between the account filters (All → each account and back).
- After you save an expense, its category's icon on Home pops once, so you see where the money went.

### Changed

- Tally opens on its logo, in your light or dark colours, instead of a blank white flash, also from the home-screen
  widget. If Tally is already running, the widget, quick add and reminders go straight back into it.
- Arranging spending categories in Settings is smoother and more predictable: the dragged category goes to the slot
  it's over, neighbours make way the short way round, tiles slide, and the category glides into place when you let go.
- Tapping a category makes its icon pop and glow instead of showing a grey box; dragging one in Settings lifts just its
  slightly enlarged icon.
- A selected category in the pickers has room between its ring and its name; the About footer is centred.

### Fixed

- **Today** in the Day | Range | Month picker always goes back to today, also from the Month tab (it used to show the
  whole month).
- A currency sign your phone has no font for (e.g. the Kyrgyz som) no longer shows as an empty box; the code is used.
- Opening the calculator on an amount field low in a form could leave the field half hidden behind the keypad.
- Reopening Tally from Recents after Android closed it no longer pops up an old quick-add form or payment sheet again.

## [1.1.1] — 2026-09-27

### Changed

- Hold ⌫ in the calculator to keep deleting, like on a phone keyboard.
- Long-pressing labels or empty space no longer brings up text-selection handles.
- Targets Android 15 (API 35), as Google Play requires; the app keeps clear of the status bar, navigation bar and
  keyboard now that Android draws apps edge to edge.
- Releases also include an Android App Bundle (.aab) for Google Play.
- Ready for F-Droid and IzzyOnDroid: store texts and screenshots in `fastlane/`, and release version codes fixed in
  `gradle.properties` (1.1.1 = 10101) so anyone rebuilding from source gets the same app.

### Fixed

- Deleting one lending or loan entry of a person in History no longer deletes that person's whole loan and all its
  payments; only the chosen entries go.
- A loan could vanish after restarting if the account of a deleted or edited draw was later deleted. It now follows
  its remaining entries, and loans already in that state are repaired when the app starts.
- Tapping Save with the calculator still open saves its result (12×3 saved nothing before; − and ÷ didn't work either).
- Closing a form with the calculator open no longer leaves it half-active, where the next Back pressed would write
  the old result into a new form.
- The calculator can't start with × ÷ or + any more.
- Editing a loan payment or draw can't make it paid back more than was lent or borrowed (the extra was lost).
- A transfer fee that isn't a number is no longer silently dropped.
- History's account filter resets when its account is gone, instead of showing an empty list.
- A backup file that can't be read now says so.
- Backups are checked more strictly on restore: odd ids, currencies, colours and numbers are cleaned up, so a damaged
  or hand-edited file can't break the app. CSV exports can't be read by a spreadsheet as formulas.
- Faster lists: money formats are built once instead of for every row.

## [1.1.0] — 2026-09-24

### Changed

- Amounts get thousands commas as you type them (123986 reads 123,986), in every amount field. The keypad's "," key
  types the decimal point.
- Calculator: the button next to amount fields is bigger and coloured. While typing, the display scrolls so the caret
  stays in view, and the caret can be held and dragged. The + − × ÷ keys are larger. A bar above the keys shows the
  live result, with a keyboard button that applies it and switches to the phone's keyboard.

## [1.0.0] — 2026-09-24

First public release.

### Features

- **One tap per expense:** up to 24 spending categories around a donut of the day's spending. Tap a category, type the
  amount, save.
- **Accounts in any currency:** bank, mobile wallet (e.g. bKash), cash, credit card, savings, or your own account types,
  each with its own currency. Balances roll over live from day to day, with a morning check that they still match.
- **Transfers** between your own accounts that never count as spending, with the received amount for currency changes and
  an optional fee.
- **Balance fixes:** type what an account really holds and Tally records the difference.
- **Loans and lendings:** several draws per person, each with its own due date, partial payments, overpayments,
  write-offs, and Assets / Liabilities tabs with net worth.
- **History** for any day, range or month, filtered by account, with multi-select delete.
- **Spending summary:** last 7 days, 8 weeks, or a month by category, compared with the period before.
- **Reminders:** an evening nudge when nothing was written, and due-day reminders with Record payment / +1 day / +1 week.
- **Home-screen widget** with today's balance, today's spending and a quick add.
- **Built-in calculator** on amount fields, with a movable cursor.
- **Your look:** Material You colours on Android 12+, light and dark themes, emblems and colours for every category,
  account and asset.
- **Your data stays yours:** everything is stored on the phone, with JSON backup / restore and CSV export. No account,
  no ads, no tracking, and no network requests.

### Fixed (since the test builds)

- Saved data that included a hidden palette colour failed to load at start-up, showing the welcome screen; the next save
  could then overwrite the real data. Loading now happens after the app is fully set up, and data that still can't be
  read is kept aside and offered as a file instead of being dropped.
- Editing a loan draw could put its due date before the draw's own date.
- Restoring a backup that can't be read now says so.
- When no file picker is available, saving a backup or export now reports that it wasn't saved.

### Changed

- The Onest font is bundled with the app instead of loaded from Google Fonts, so it looks the same offline.
- Test builds install as a separate app, "Tally Dev", next to the release.

[1.5.1]: https://github.com/IamAndelib/Tally-android/releases/tag/v1.5.1
[1.5.0]: https://github.com/IamAndelib/Tally-android/releases/tag/v1.5.0
[1.4.4]: https://github.com/IamAndelib/Tally-android/releases/tag/v1.4.4
[1.4.3]: https://github.com/IamAndelib/Tally-android/releases/tag/v1.4.3
[1.4.2]: https://github.com/IamAndelib/Tally-android/releases/tag/v1.4.2
[1.4.1]: https://github.com/IamAndelib/Tally-android/releases/tag/v1.4.1
[1.4.0]: https://github.com/IamAndelib/Tally-android/releases/tag/v1.4.0
[1.3.2]: https://github.com/IamAndelib/Tally-android/releases/tag/v1.3.2
[1.3.1]: https://github.com/IamAndelib/Tally-android/releases/tag/v1.3.1
[1.3.0]: https://github.com/IamAndelib/Tally-android/releases/tag/v1.3.0
[1.2.7]: https://github.com/IamAndelib/Tally-android/releases/tag/v1.2.7
[1.2.6]: https://github.com/IamAndelib/Tally-android/releases/tag/v1.2.6
[1.2.5]: https://github.com/IamAndelib/Tally-android/releases/tag/v1.2.5
[1.2.4]: https://github.com/IamAndelib/Tally-android/releases/tag/v1.2.4
[1.2.3]: https://github.com/IamAndelib/Tally-android/releases/tag/v1.2.3
[1.2.2]: https://github.com/IamAndelib/Tally-android/releases/tag/v1.2.2
[1.2.1]: https://github.com/IamAndelib/Tally-android/releases/tag/v1.2.1
[1.2.0]: https://github.com/IamAndelib/Tally-android/releases/tag/v1.2.0
[1.1.1]: https://github.com/IamAndelib/Tally-android/releases/tag/v1.1.1
[1.1.0]: https://github.com/IamAndelib/Tally-android/releases/tag/v1.1.0
[1.0.0]: https://github.com/IamAndelib/Tally-android/releases/tag/v1.0.0
