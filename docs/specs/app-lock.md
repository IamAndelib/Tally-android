# App lock (1.5.4, #42's second half)

Opening Tally can ask for the phone's own fingerprint, face or screen lock. Asked for in #42 ("optional biometric
authentication to open the app", maintainer's reply) and by a user's email; moved ahead of Plan on 2026-12-05.
The demo is the maintainer's review page of 2026-12-05 (decisions 1–4); the screens under "The rest" wait for the
maintainer's comments before they are built.

## What the person sees

- **Settings → Privacy → Lock Tally** ("Fingerprint, face or your screen lock"), above Hide balances. Off by default.
  - Turning it on or off asks for the phone's lock first, so someone holding an unlocked phone can't change it.
  - A phone with no screen lock can't turn it on: "Set a screen lock in your phone's settings first", with a button
    that opens them.
- **Lock after** (maintainer's pick, decision 2): Right away · 1 minute · 5 minutes, counted from leaving Tally.
  Shown only while Lock Tally is on. Default: right away.
- **Locked:** Tally's icon, "Tally is locked" and **Unlock**; Android's own prompt opens by itself once, and Unlock
  opens it again after a cancel. Nothing of the notebook is drawn behind it.
- **While Lock Tally is on:**
  - Recent apps shows an empty card, and screenshots of Tally are blocked (decision 3): Android does both with one
    window setting (`FLAG_SECURE`), set only while the lock is on.
  - The widget's balance shows dots, as Hide balances does (decision 4); "Spent today" and + stay.
  - Quick add and a notification that opens Tally ask to unlock first, because the entry form lies over the
    balances.
  - Notifications carry no names or amounts, by the rule Hide balances already uses ("A payment is due today. Tap
    to see."): anyone holding the unlocked phone could pull them down.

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
- No new permission, dependency or network use. Platform APIs only:
  - Android 11+: `BiometricPrompt` with `BIOMETRIC_STRONG | BIOMETRIC_WEAK | DEVICE_CREDENTIAL`;
  - Android 10: `BiometricPrompt` with `setDeviceCredentialAllowed(true)`;
  - Android 7–9: `KeyguardManager.createConfirmDeviceCredentialIntent()` (the phone's PIN, pattern or password; its
    fingerprint where the phone's own screen offers it).
  This is the split androidx.biometric makes (Apache-2.0); the idea is taken, the code is our own.
- The lock lives in the native shell (`MainActivity`), so the page never runs unlocked: the WebView stays hidden until
  the prompt succeeds, and the page is told nothing of it beyond `Android.lockState()` for Settings.
- "Lock after" counts from `onStop` with the elapsed-realtime clock (not the wall clock, which the person can move).
  Rotation and Android's own pickers (Restore, a folder) never lock.

## Tests

- JUnit for the timing rule (when a return locks), with a fake clock.
- The page's Settings rows in the e2e suites, with the `Android` stub answering `lockState()`.
- On a phone: Android 7, 10 and 14, with and without a fingerprint; quick add, the widget and a notification while
  locked; rotation and Restore don't lock.
