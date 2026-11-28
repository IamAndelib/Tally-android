<p align="center">
  <a href="https://f-droid.org/packages/app.tally.expenses"><img src="docs/readme/banner.png" alt="Tally: a pocket notebook for your money. One tap per expense. Offline, no account, 9 languages, open source." width="880"></a>
</p>

<p align="center">
  <a href="https://f-droid.org/packages/app.tally.expenses"><img src="https://fdroid.gitlab.io/artwork/badge/get-it-on.png" alt="Get it on F-Droid" height="80" align="middle"></a>
  <a href="https://ko-fi.com/iamandelib"><img src="https://storage.ko-fi.com/cdn/kofi2.png?v=6" alt="Buy Me a Coffee at ko-fi.com" height="54" align="middle"></a>
</p>

<p align="center">
  <a href="https://github.com/IamAndelib/Tally-android/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/IamAndelib/Tally-android?label=release"></a>
  <a href="https://github.com/IamAndelib/Tally-android/actions/workflows/build-apk.yml"><img alt="Build" src="https://github.com/IamAndelib/Tally-android/actions/workflows/build-apk.yml/badge.svg"></a>
  <img alt="Android 7.0+" src="https://img.shields.io/badge/Android-7.0%2B-3ddc84?logo=android&logoColor=white">
  <a href="#speaks-your-language"><img alt="9 languages" src="https://img.shields.io/badge/languages-9-4b5fd6"></a>
  <img alt="No internet permission" src="https://img.shields.io/badge/internet%20permission-none-15a06f">
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

<h3 align="center">Your balances at the top of the page, one tap per expense, and nothing ever leaves your phone.</h3>

<table>
<tr>
<td width="50%"><img src="docs/readme/tap.svg" width="40" align="left" alt=""><b>One tap per expense</b><br>Tap a category on the ring, type the amount, done.</td>
<td width="50%"><img src="docs/readme/offline.svg" width="40" align="left" alt=""><b>No internet permission at all</b><br>Not even one request: your money stays on your phone.</td>
</tr>
<tr>
<td><img src="docs/readme/languages.svg" width="40" align="left" alt=""><b>Speaks 9 languages</b><br>And writes numbers, dates and money your way.</td>
<td><img src="docs/readme/currencies.svg" width="40" align="left" alt=""><b>Every currency</b><br>Each account in its own, with a total per currency.</td>
</tr>
<tr>
<td><img src="docs/readme/loans.svg" width="40" align="left" alt=""><b>Loans and lendings</b><br>Who owes what, partial payments and reminders.</td>
<td><img src="docs/readme/backup.svg" width="40" align="left" alt=""><b>Undo for everything</b><br>Plus a daily backup to a folder you choose.</td>
</tr>
<tr>
<td><img src="docs/readme/search.svg" width="40" align="left" alt=""><b>Find anything</b><br>Search by payee, category, amount or month.</td>
<td><img src="docs/readme/theme.svg" width="40" align="left" alt=""><b>Material You</b><br>Your wallpaper's colours, light and dark, phones to tablets.</td>
</tr>
</table>

<p align="center"><b>Free and open source</b> · no ads · no account · reproducible builds verified by F-Droid</p>

<p align="center">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/1-home.png" width="200" alt="Home">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/2-add.png" width="200" alt="Writing down an expense">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/3-history.png" width="200" alt="History">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/4-summary.png" width="200" alt="Spending summary">
</p>

## Speaks your language

<p align="center">
  <img src="docs/readme/languages.png" width="880" alt="Tally's Home screen in German, Spanish, Russian, Simplified Chinese and Turkish, each with its own currency and number format">
</p>

<p align="center">
  English · Deutsch · Español · Français · Bahasa Indonesia · Português (Brasil) · Русский · Türkçe · 简体中文
</p>

Tally follows your phone's language, or the one you pick for it on Android 13+, and writes numbers, dates and money
the way your phone does, whatever language its words are in. The translations are drafts waiting for native
speakers: if you speak one of these languages, [a quick read-through helps](CONTRIBUTING.md#translations).

## Install

**From F-Droid** (recommended): [get Tally on F-Droid](https://f-droid.org/packages/app.tally.expenses) with the
F-Droid app, which brings every update by itself.

**From GitHub:**

1. On your phone, open the [latest release](https://github.com/IamAndelib/Tally-android/releases/latest) and download
   `Tally-vX.Y.Z.apk`.
2. Open the file. If Android asks, allow your browser or file manager to *install unknown apps*.
3. Open Tally, add the places your money lives with what each holds right now, and you're set.

**With Obtainium:** add `https://github.com/IamAndelib/Tally-android` to get each GitHub release as an update.

All three are the same APK with the same signature, so any one updates the other and keeps your data.

<details>
<summary>Verify your download (optional)</summary>

Every release lists the APK's SHA-256 next to it (`Tally-vX.Y.Z.apk.sha256`). Release APKs are signed with this
certificate — Android will also refuse an update that isn't:

```
SHA-256: 9D:B8:C8:9C:59:48:0E:D9:C6:73:D9:B9:6E:C3:F0:82:B2:83:6B:1C:ED:0E:07:A7:DD:41:8B:D1:8D:2F:AC:88
```

Check it with `apksigner verify --print-certs Tally-vX.Y.Z.apk` (Android SDK build-tools).
</details>

<details>
<summary>Coming from a test build?</summary>

Builds from before 1.0.0 were signed with a different key, so Android won't update them to a release. Move your data
once: in the old app, **Settings → Backup**, uninstall it, install the release, then **Settings → Restore from backup**.
Test builds from now on install as a separate app, *Tally Dev*.
</details>

## Support Tally

Tally is made by one person in their free time. It's free, with no ads and nothing to sign up for, and it will stay
that way. If it helps you, you can support it on [Ko-fi](https://ko-fi.com/iamandelib). **Settings → About → Buy me a
coffee** opens the same page in your browser; Tally itself still sends nothing anywhere.

Starring the repository, reporting bugs and helping with [translations](CONTRIBUTING.md#translations) also help.

## Features

<details>
<summary>Everything Tally does</summary>

**Everyday**

- **One tap per expense.** Up to 24 spending categories sit around a donut of the day's spending. Tap a category, type
  the amount, save. New entries default to the day you're looking at.
- **Paid to / Received from:** who you paid or who paid you, beside the category, with names you used before offered
  as you type. A new category or account can be added right from the entry form.
- **Add a charge on spending**: VAT, a service charge or a card fee on top of the price. It comes off the same account,
  counts as spending in the purchase's own category, and sits inside the entry in History.
- **Every account, every currency.** Bank, mobile wallet, cash, credit card, savings — or your own account types. Each
  account keeps its own currency, any of the world's currencies.
- **Morning check.** Once a day Tally lists your balances and asks if they still match.
- **Transfers** between your own accounts never count as spending. Moving money between currencies asks for the amount
  that arrived; a transfer charge (an ATM or cash-out fee) can be added: it comes off the From account, shows with the
  transfer in History and counts as spending, in Charges.
- **Balance fixes.** When an account doesn't match reality, type what it really holds and Tally records the difference.
- **Built-in calculator** on amount fields (`12+4.50`, `3×2.75`), grouping numbers as you type, with a cursor you can
  move.
- **Overdraw warning.** Accounts other than credit cards warn before a save takes them below zero.

**Loans and net worth**

- **Loans and lendings** per person: money you borrowed or lent, in several draws with their own due dates, partial
  payments (counted against the draw due soonest, so each draw shows what's left of it), a transfer charge on a
  payment or a lend (owed back on a lend), interest as an extra on a lend, charges on a borrow, a tip on a payback,
  "paid more than owed" (Tally asks: a charge or an extra, or a new loan or lending the other way), write-off /
  forgive, and reopen. What is owed includes them.
- **Assets and Liabilities** tabs with net worth per currency, other assets (a laptop, gold, …), cleared loans and
  archived accounts. Hold and drag a row to reorder its list (Home's balance chips too), or onto another section to
  archive it, mark it cleared or reopen it.

**Looking back**

- **Home and History** for any day, date range, month or year. History starts on all time; narrow it with the period
  chip and the Filters sheet: account, kind of money movement, category, person, or the accounts a transfer went
  between, each option showing how many entries it leaves. Entries are two lines with the account marked by a dot of
  its colour; a charge or extra sits inside its entry. Months and days carry what was received over what was spent, and
  the bar, Filters and the month you're in stay at the top as you scroll. Tap an entry to open it in place; hold one to
  select several and delete or archive them together.
- **Archive instead of deleting:** an archived entry leaves History's list and changes nothing else; every balance,
  loan and total still counts it. The Archived button beside Filters lists them, each with Unarchive and Delete.
- **Search** inside History, from any tab: type a word, a number or a month and pick a suggestion (who was paid, who
  paid you, a category, an account, a person, a kind, a period or an amount) to narrow the list, each showing how many
  entries it leaves. Matches are marked, a typo offers the word it was close to, and your last searches wait under the
  empty field. They stay on this phone only, never in backups. Archived entries are left out, unless **Settings →
  History → Archived entries in search** is on.
- **Spending summary:** tap the donut for a day or a month as a pie of its categories, the last 8 weeks, or a year's 12
  months, compared with the period before; the bars show whole amounts. A category's row opens to its newest entries, with
  "Show all" to see the rest in History.

**Around the phone**

- **Reminders**, each at the time you pick: an evening nudge if nothing was written that day, a daily balance check,
  and due-date reminders for loans that open the loan, with *Record payment*, *+1 day* and *+1 week* buttons. A due
  reminder asks for what is due, with the whole tab beside it; one with no payback day reminds once a month, on the
  day the money was lent, with *Set a due date*. Reminders still showing update themselves when you
  write something down, and go away once they no longer apply.
  On first open Tally asks for the two things they need (notifications and unrestricted battery), each with its own
  Allow; whatever you leave off stays in Settings with a button.
- **Home-screen widget** with today's balance, today's spending and a quick-add button.
- **Material You:** follows your wallpaper colours on Android 12+, light and dark themes, and an emblem and colour for
  every category, account and asset. Choose what the middle of the donut shows.
- **Phones, foldables and tablets:** the layout adapts from small phones to tablets (a side rail and two panes on
  wide screens), and follows the phone's text size.
- **Region settings:** your main currency, what Home opens on (today, this month or this year), the first day of the
  week and 12- or 24-hour time.
- **In your language:** English, Spanish, Brazilian Portuguese, French, German, Russian, Simplified Chinese,
  Indonesian and Turkish, following the phone's language (or the one picked for Tally on Android 13+), with numbers,
  dates and money always written the phone's way. Translations other than English are drafts awaiting native
  speakers' review.
- **Haptic feedback** on every tap, with an on/off switch and a strength slider.

**Your data**

- Everything stays on the phone. No account, no ads, no analytics, **no network requests**.
- **Backup and restore** (a JSON file you keep anywhere) and **CSV export** of every entry, with its payee, for a
  spreadsheet or an accounting app; a charge or an extra is its own line after its entry.
- **Daily auto backup** into one file, "Tally backup.json", in a folder you pick; it stays there even if Tally is
  uninstalled.
- **Undo** for every change.

| | | |
|:-:|:-:|:-:|
| <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/1-home.png" width="230" alt="Home"><br>**Home**: today's spending around the donut, every balance on top | <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/2-add.png" width="230" alt="Writing down an expense"><br>**One tap per expense**: category, who you paid, a calculator | <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/3-history.png" width="230" alt="History"><br>**History**: every entry with its payee, category and account |
| <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/4-summary.png" width="230" alt="Spending summary"><br>**Spending summary**: by day, week, month or year, per category | <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/5-assets.png" width="230" alt="Assets"><br>**Assets**: net worth per currency, and money owed to you | <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/6-loan.png" width="230" alt="A loan"><br>**Loans**: what's left, due dates and payments |
| <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/7-home-dark.png" width="230" alt="Home in the dark theme"><br>**Dark theme**: and your wallpaper's colours on Android 12+ | <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/8-income-dark.png" width="230" alt="Received"><br>**Received**: with who it came from |  |

</details>

## Privacy

Your data is stored only inside the app on your phone. Tally has no servers and sends nothing anywhere; the page even
carries a Content-Security-Policy that blocks any network request.

<details>
<summary>Backups, device backup and every permission</summary>

Uninstalling the app deletes its data, so keep a backup (**Settings → Your data**). Backup files are plain JSON,
readable by anything that can open their folder. If Android's own device backup is on, Android may include Tally's data
in it, but only end-to-end encrypted; unencrypted copies (such as `adb backup`) leave it out. Notifications never show
amounts on a lock screen that hides sensitive content.

| Permission | Why |
| --- | --- |
| Notifications | the evening nudge, the balance check and loan and lending reminders (only if you keep them on), and a notice if the daily backup fails |
| Alarms & reminders | so reminders and the daily backup happen at the exact time you chose (allowing unrestricted battery turns this on too) |
| Run in background (battery) | asked on first open, so phones that put apps to sleep don't hold back reminders or the backup; Tally only wakes at the times you chose |
| Run at startup | to re-arm reminders and the daily backup after the phone restarts |
| Vibrate | short ticks as you tap, drag and save (Settings → Feel turns them off) |

</details>

## Requirements

Android 7.0 or newer, with Android System WebView 87 or newer (kept up to date on almost every phone). No internet
needed.

<details>
<summary>The details</summary>

| | |
| --- | --- |
| **Android** | 7.0 (API 24) or newer |
| **Android System WebView** | version 87 or newer — kept up to date through Google Play on almost every phone |
| **Storage** | about 2 MB for the app, plus your data |
| **Internet** | not needed (Tally doesn't even ask for the permission) |
| **Material You colours** | Android 12 or newer (older versions use Tally's own colours) |
| **Notifications** | optional; Tally asks on first open (Android 13+), and you can allow it later in Settings |

Tally is made for phones and runs on tablets and foldables too, with a side rail and two panes on wide screens.

</details>

## What's next

Planned work is in the [roadmap](docs/roadmap.md); ideas and bug reports are welcome in the
[issues](https://github.com/IamAndelib/Tally-android/issues).

## Build from source

You need **JDK 17 or newer** (releases are built with 21, as on F-Droid) and the **Android SDK** with platform 35 and
build-tools 35.0.0 (Android Studio includes both).

```sh
git clone https://github.com/IamAndelib/Tally-android.git
cd Tally-android
./gradlew assembleDebug        # app/build/outputs/apk/debug/app-debug.apk ("Tally Dev")
```

Debug builds install as *Tally Dev*, next to the release, with their own data. The interface itself is plain HTML, CSS
and JavaScript in `app/src/main/assets` (no framework, no build step) and runs in a desktop browser too.
[CONTRIBUTING.md](CONTRIBUTING.md) covers the rest: working in the browser, the tests, how the app is put together,
translations and releasing.

## Contributing

Bug reports, ideas, translations and pull requests are welcome: open an
[issue](https://github.com/IamAndelib/Tally-android/issues) or read [CONTRIBUTING.md](CONTRIBUTING.md). Tally stays small
on purpose, so new features are weighed against one tap per expense. Security problems go privately through
[SECURITY.md](SECURITY.md).

## License

Tally is released under the [MIT License](LICENSE). It includes Material Symbols (Apache 2.0), the Onest typeface
(SIL Open Font License 1.1) and Unicode CLDR data (Unicode License v3) — see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Made by [IamAndelib](https://github.com/IamAndelib).
