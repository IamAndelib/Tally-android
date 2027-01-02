# App lock (1.5.4, #42's second half)

Opening Tally can ask for the phone's own fingerprint, face or screen lock. Asked for in #42 ("optional biometric
authentication to open the app", maintainer's reply) and by a user's email; moved ahead of Plan on 2026-12-05.
The demo is the maintainer's review page of 2026-12-05 (decisions 1–4, and the screens under "The rest", agreed as
shown on 2026-12-05).

## What the person sees

- **Settings → Privacy → Lock Tally** ("Fingerprint, face or your screen lock"), above Hide balances. Off by default.
  - Turning it on or off asks for the phone's lock first, so someone holding an unlocked phone can't change it.
  - A phone with no screen lock can't turn it on: the line under the switch says "Set a screen lock in your phone's
    settings first", and the switch opens the phone's security settings. Back in Tally, it can be turned on.
- **Lock after** (maintainer's pick, decision 2): Right away · After 1 min · After 5 min, counted from leaving Tally.
  Shown only while Lock Tally is on, as a button with its value beside the switch (three buttons until 1.5.12). Default:
  right away.
- **Locked:** Tally's icon, "Tally is locked" and **Unlock**; Android's own prompt opens by itself once, and Unlock
  opens it again after a cancel. Nothing of the notebook is drawn behind it.
- **While Lock Tally is on:**
  - Recent apps shows an empty card, and screenshots of Tally are blocked (decision 3): Android does both with one
    window setting (`FLAG_SECURE`), set only while the lock is on.
  - Balances on the widgets, the total's and each account's, are dots, as with Hide balances (decision 4); "Spent today",
    the month's ring, names and + stay.
  - Quick add and a notification that opens Tally ask to unlock first, because the entry form lies over the
    balances.
  - Notifications carry no names or amounts (maintainer's pick): anyone holding the unlocked phone could pull them
    down. A loan reminder reads "Someone owes you ••••" (Hide balances alone keeps the name), and the balance check
    "Tap to check."

## With Hide balances (maintainer, 2026-12-05)

The two guard against different things: Lock Tally against someone holding the phone, Hide balances against a glance
at the screen. So they stay two switches in Privacy, Lock Tally first with Lock after under it, each usable alone.
- **The eye** stays one tap: whoever opened Tally already proved who they are when the lock is on.
- **Unlocking doesn't show hidden balances:** with both on, Tally opens with its dots, as Hide balances always does.
- **What leaves Tally** (the widget's balance, notifications' names and amounts, the balance-check notification's
  figures) follows one rule: hidden while either switch is on (`privateOut()`).

## Rules

- No password of Tally's own, so nothing can be forgotten or locked out: the phone's own lock always opens Tally.
- The lock is a door, not a safe: the data on the phone is not encrypted by it (Android already encrypts the phone's
  storage). Backups are unchanged; password-protected backups are 1.9.0 (docs/specs/42-protected-backups.md).
- No new dependency or network use. One permission, `USE_BIOMETRIC`, which Android requires for its prompt: granted at
  install, never asked, and it gives Tally nothing of the fingerprint or face (Android only answers "it's them").
  Platform APIs only:
  - Android 11+: `BiometricPrompt` with `BIOMETRIC_WEAK | DEVICE_CREDENTIAL` (weak includes strong);
  - Android 10: `KeyguardManager.createConfirmDeviceCredentialIntent()` (the phone's PIN, pattern or password; its
    fingerprint where the phone's own screen offers it). Android 10's prompt with `setDeviceCredentialAllowed` fails
    to open the screen lock on a phone without a fingerprint or face sensor, so androidx uses this screen there too.
  This is the split androidx.biometric makes (Apache-2.0); the idea is taken, the code is our own.
- The lock lives in the native shell (`MainActivity`, `AppLock`): the page loads underneath but stays hidden from
  sight, TalkBack and the keyboard until the prompt succeeds, and what the widget, quick add or a notification asked to
  open waits until then. The page only reads `Android.lockState()` and asks `setLock` / `setLockAfter` for Settings, and
  `openSetting("lock")` for a phone without a screen lock.
- The setting is kept on the phone only (`tally_lock`, left out of Android's backup and device transfer): a lock set
  on one phone means nothing on another. A phone whose screen lock is removed opens Tally unlocked, so nobody is ever
  locked out of their own notebook, and the switch turns off (`AppLock.on()`): Settings shows what is true, and a
  screen lock set again later doesn't bring the lock back by itself while the widget and notifications show their
  figures.
- "Lock after" counts from `onStop` with the elapsed-realtime clock (not the wall clock, which the person can move).
  A fresh start always locks. Rotation, Android's prompt itself and a screen Tally opened (Restore, a folder, a save
  dialog, a settings page, the switch's own prompt) don't lock on the way back, within 10 minutes; longer counts as
  leaving, so walking away from the switch's prompt still locks. A web link opens another app, so it counts as
  leaving. These hold across a recreate (a lost renderer, a language change): the timing and what waits to open are
  kept for the process.
- The +1 day / +1 week buttons on a loan reminder work while locked: they show nothing and only move a reminder, like
  snoozing an alarm (QA review, 2026-12-05).

## Tests

- JUnit for the timing rule (when a return locks), with a fake clock.
- The page's Settings rows in the e2e suites, with the `Android` stub answering `lockState()`.
- On a phone: Android 10 and 14, with and without a fingerprint; quick add, the widget and a notification while
  locked; rotation and Restore don't lock.
