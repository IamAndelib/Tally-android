/*
 * bridge.js — Talking to the Android shell (window.Android, see MainActivity.java): reminders, notification actions,
 * saving files, the recent searches, and the handlers behind the window.tally* hooks. The widgets' part: widgets.js.
 */
"use strict";

/* App lock (MainActivity.java, AppLock.java): kept by the shell on this phone only, never in S or backups. LOCK.has:
   the shell has it (absent in a browser and in older shells, where Settings leaves its rows out); on: the lock in
   force; after: Lock after, in seconds; can: the phone has a screen lock to unlock with. */
let LOCK = { has: false, on: false, after: 0, can: false };
function readLock() {
  try {
    if (window.Android && Android.lockState) LOCK = Object.assign({ has: true }, JSON.parse(Android.lockState()));
  } catch (e) {}
}
/* What leaves Tally (the widget's balance, names and amounts in notifications) stays private while Hide balances or
   Lock Tally is on: someone holding the unlocked phone could read them without opening Tally. */
const privateOut = () => S.settings.hide === true || LOCK.on === true;
/* The shell's answer to the Lock Tally switch, after Android's prompt (or a cancel): Settings shows the state as it
   now is. Asked to lock on a phone without a screen lock, it says how to set one. */
let lockAsked = false;
function onLockState(o) {
  const asked = lockAsked;
  lockAsked = false;
  LOCK = Object.assign({ has: true }, o);
  if (asked && !LOCK.on && !LOCK.can) snack(T("privacy.lockNeedsScreen"));
  if (V.screen === "settings" && !$("#sheet").innerHTML && !$("#pop").innerHTML) render();
  syncWidget();
  syncReminders();
}
function toggleLock() {
  if (!(window.Android && Android.setLock)) return;
  /* no screen lock to unlock with: the phone's security settings, where one is set (back in Tally, onAppResume reads
     the state again) */
  if (!LOCK.on && !LOCK.can) return fixReminders("lock");
  lockAsked = !LOCK.on;
  try {
    Android.setLock(!LOCK.on);
  } catch (e) {}
}
function setLockAfter(sec) {
  LOCK.after = sec;
  try {
    Android.setLockAfter(sec);
  } catch (e) {}
  render();
}
/* A balance shows while Hide balances is on (hidden(), core.js): from now on Android keeps no picture of Tally, which
   the recent apps, and coming back, would show after it is hidden again. Until Tally is back with none showing
   (events.js), not as they hide: by then that picture is being taken. */
function balancesShow(on) {
  SHOWING = on;
  try {
    Android.balancesShow(on);
  } catch (e) {}
}
/* Tally is left with Hide after set and balances showing (the eye's, or those of a sheet opened): they stay until the
   shell, whose clock can't be changed and runs while the phone sleeps, calls tallyHide (hideAgain) on coming back after
   those minutes, before Tally is seen. false: nothing waits, they hide at once */
function hideLater() {
  const sec = S.settings.hide && (SHOW_HIDDEN || PEEK || BACKTO) ? S.settings.hideAfter : 0;
  try {
    if (!(window.Android && Android.hideIn)) return false;
    Android.hideIn(sec);
  } catch (e) {
    return false;
  }
  return sec > 0;
}
/* History search's recent searches, kept by the shell on this phone only (never in S, save(), localStorage, the shell's
   saved copy, backups or CSV); in memory where the shell lacks the methods (tests in a browser, older shells) */
let RECENT_MEM = [];
function recentLoad() {
  let a = RECENT_MEM;
  try {
    if (window.Android && Android.recentGet) a = JSON.parse(Android.recentGet() || "[]");
  } catch (e) {}
  return Array.isArray(a) ? a.filter(x => typeof x === "string" && x.trim()).slice(0, 5) : [];
}
function recentSave(list) {
  RECENT_MEM = list.slice();
  try {
    if (window.Android && Android.recentSet) Android.recentSet(JSON.stringify(list));
  } catch (e) {}
}
/* "HH:MM" → {h, m} for the shell's alarms */
const hmObj = t => ({ h: +t.slice(0, 2), m: +t.slice(3) });
/* the balance check's notification text: up to four accounts with their balances; while privateOut(), no names or
   figures */
function checkText() {
  if (privateOut()) return T("privacy.checkHidden");
  const act = activeAccounts(),
    b = balances();
  return (
    act
      .slice(0, 4)
      .map(a => a.name + " " + money(b[a.id], a.currency))
      .join(" · ") + (act.length > 4 ? " · …" : "")
  );
}
/* How money() writes an amount of a currency, for the shell, which adds up a loan's due days while Tally is closed
   (DueDays.java): what stands before and after the figure, its separators, the sizes of the last group and of those
   before it, the digits the first group needs, the decimals and the digit zero; read off figures money() wrote */
function moneyFmt(cur) {
  const cut = n => {
      const s = money(n, cur),
        d = [...s.matchAll(/\p{Nd}/gu)],
        last = d[d.length - 1];
      return {
        pre: s.slice(0, d[0].index),
        core: s.slice(d[0].index, last.index + last[0].length),
        suf: s.slice(last.index + last[0].length),
      };
    },
    { pre, core, suf } = cut(12345678),
    dp = NF.has(cur) ? Math.round(Math.log10(NF.get(cur).dp)) : 0,
    runs = core.split(/\P{Nd}+/u).map(r => [...r].length),
    seps = core.match(/\P{Nd}+/gu) || [],
    dec = dp && seps.length ? seps[seps.length - 1] : "",
    whole = dp ? runs.slice(0, -1) : runs,
    g1 = whole.length > 1 ? whole[whole.length - 1] : 3;
  return {
    pre,
    suf,
    dec,
    grp: whole.length > 1 ? seps[0] : "",
    g1,
    g2: whole.length > 2 ? whole[whole.length - 2] : g1,
    min: (cut(1234).core.match(/\P{Nd}+/gu) || []).length > (dp ? 1 : 0) ? 1 : 2, // 1234,00 in Spanish: no group yet
    dp,
    zero: [...cut(0).core][0],
  };
}
/* Sends the reminder settings to the shell (ReminderReceiver.java): the evening nudge, the balance check (skipped
   once the balances were confirmed today) and the loan / lending due days, each at its own time */
function syncReminders() {
  if (!(window.Android && Android.setReminders)) return;
  /* a +1 day tapped on a notification while the page was in the background: apply it first, or the old due date
     sent below would bring the reminder back */
  applyNativeActions();
  const r = S.settings.remind,
    now = today();
  /* the last day something was written: the day of its writing (an entry dated ahead counts on that day, never past
     today; an old one without a time on its date) */
  let maxTs = 0,
    maxDate = "";
  S.txns.forEach(t => {
    if (t.ts) maxTs = Math.max(maxTs, t.ts);
    else if (t.date > maxDate) maxDate = t.date;
  });
  const c = maxTs ? iso(new Date(maxTs)) : "",
    newest = c > maxDate ? c : maxDate,
    last = newest < now ? newest : now;
  /* an open tab with a payback day: on that day. One with none: monthly, on the day of the month the oldest money still
     out moved (the shell works out each next day, see MonthlyDue.java) */
  const dues =
    r.dues === false
      ? []
      : S.loans
          .map(l => ({ l, i: loanInfo(l) }))
          .filter(x => x.i.open)
          .map(({ l, i }) => {
            // none, or Lock Tally on (no names leave a locked notebook): the shell says "Someone" in the phone's language
            const who = LOCK.on ? "" : l.person || "",
              hide = privateOut(); // what is owed stays off the notification, and so does the whole tab
            if (i.nextDue) {
              const by = {};
              i.draws.forEach(t => t.due && i.rem[t.id] > 0 && (by[t.due] = rnd((by[t.due] || 0) + i.rem[t.id])));
              const days = Object.keys(by).sort();
              return {
                id: l.id,
                date: i.nextDue,
                kind: l.kind,
                who,
                days: days.map(date => (hide ? { date } : { date, amount: by[date] })),
                ...(hide ? {} : { left: i.left, fmt: moneyFmt(i.cur) }),
              };
            }
            const out = i.draws.find(t => i.rem[t.id] > 0);
            return (
              out && {
                id: l.id,
                monthly: +out.date.slice(8),
                since: out.date,
                kind: l.kind,
                who,
                amount: hide ? HIDE_DOTS : money(i.left, i.cur),
              }
            );
          })
          .filter(Boolean);
  try {
    Android.setReminders(
      JSON.stringify({
        daily: Object.assign({ on: r.daily && activeAccounts().length > 0 }, hmObj(r.time), { days: r.days }), // nothing to write in yet
        check: Object.assign({ on: r.check && activeAccounts().length > 0 }, hmObj(r.checkTime), {
          days: r.checkDays,
          text: checkText(),
          checked: S.settings.lastCheck || "",
        }),
        duesAt: hmObj(r.dueTime),
        lastEntry: last,
        dues,
      })
    );
  } catch (e) {}
}
/* Settings → Look and feel → Vibration: 0 off, else the strength 1 to 5; what is picked plays once, to feel it */
function setVibration(n) {
  S.settings.haptics = n > 0;
  if (n > 0) S.settings.hapticLevel = n;
  save();
  render();
  buzz("tap");
}
/* Settings switch for the evening reminder ("daily"), the balance check ("check") or due-day reminders ("dues") */
function toggleReminder(k) {
  const r = S.settings.remind;
  r[k] = r[k] === false;
  save();
  syncReminders();
  render();
  if (r[k]) askNotify();
}
/* a time button in Settings: the wheel picker for that reminder (or the daily backup), then save and re-arm */
function pickTime(k) {
  const r = S.settings.remind,
    b = S.settings.backup,
    c = {
      due: [T("remind.duesAt"), r.dueTime, v => (r.dueTime = v)],
      backup: [T("backup.at"), b.time, v => (b.time = v)],
    }[k];
  if (!c) return;
  timePicker(c[0], c[1], v => {
    c[2](v);
    save();
    syncReminders();
    syncBackup();
    render();
  });
}
/* The days of the balance check or the evening reminder in words, in the week's own order: "Every Monday and Friday" (short: "Mon, Fri"). Three or
   more in a row are a range, "Mon – Fri", which never runs past the week's last day. */
function checkDaysText(days, style) {
  if (days.length > 6) return T("remind.everyDay");
  const order = weekOrder().filter(d => days.includes(d)),
    short = d => weekdayName(d, "short"),
    runs = dayRuns(days);
  if (runs.some(r => r.length > 2))
    return runs
      .map(r => (r.length > 2 ? short(r[0]) + " – " + short(r[r.length - 1]) : r.map(short).join(", ")))
      .join(", ");
  if (style === "short" && order.length > 1) return order.map(short).join(", ");
  const names = order.map(d => weekdayName(d, "long"));
  return T("remind.onDays", { days: new Intl.ListFormat(DATE_LOC, { type: "conjunction" }).format(names) });
}
/* the seven weekdays from the first day of the week on, and the picked ones among them that follow each other */
const weekOrder = () => ALL_DAYS.map(i => (S.settings.week + i) % 7);
function dayRuns(days) {
  const runs = [];
  let before = false;
  weekOrder().forEach(d => {
    const on = days.includes(d);
    if (on && before) runs[runs.length - 1].push(d);
    else if (on) runs.push([d]);
    before = on;
  });
  return runs;
}
/* what the evening reminder's line says: on every day just when it comes */
const nudgeText = days =>
  days.length > 6 ? T("remind.nudgeHint") : T("remind.nudgeOn", { days: checkDaysText(days, "short") });
/* Settings → Reminders → Balance check, or Evening reminder ("nudge"): its days and its time, kept with Save */
const remName = () => T(F.rem === "nudge" ? "remind.nudge" : "remind.check");
function checkSheet(rem = "check") {
  const r = S.settings.remind,
    own = rem === "nudge";
  F = { kind: "checkf", rem, days: (own ? r.days : r.checkDays).slice(), time: own ? r.time : r.checkTime };
  openSheet(
    remName(),
    '<div class="lbl" id="check-lbl" style="margin-top:0">' +
      TH("remind.daysLbl") +
      '</div><div class="wdays" role="group" aria-labelledby="check-lbl">' +
      weekOrder()
        .map(
          d =>
            '<button data-act="check-day" data-v="' +
            d +
            '" aria-label="' +
            esc(weekdayName(d, "long")) +
            '"><span>' +
            esc(weekdayName(d, "narrow")) +
            "</span></button>"
        )
        .join("") +
      '</div><p class="hint" id="check-says" aria-live="polite"></p><div class="lbl" id="check-tlbl">' +
      TH("remind.timeLbl") +
      '</div><button class="fieldbtn" data-act="check-time" aria-labelledby="check-tlbl check-tval"><span id="check-tval"></span>' +
      ic("schedule") +
      '</button><div class="gap"></div><div class="gap"></div><button class="btn" data-act="check-save">' +
      ic("check") +
      TH("common.save") +
      "</button>"
  );
  checkSheetSync();
}
function checkSheetSync() {
  const runs = dayRuns(F.days).filter(r => r.length > 2);
  document.querySelectorAll("#sheet .wdays button").forEach((/** @type {HTMLElement} */ b) => {
    const d = +b.dataset.v,
      run = runs.find(r => r.includes(d));
    b.setAttribute("aria-pressed", String(F.days.includes(d)));
    b.classList.toggle("jl", !!run && run[0] !== d);
    b.classList.toggle("jr", !!run && run[run.length - 1] !== d);
  });
  const days = F.days.length ? checkDaysText(F.days, "long") : "";
  $("#check-says").textContent = !days
    ? T("remind.pickDay")
    : F.rem === "nudge"
      ? T("remind.nudgeOnDay", { days })
      : days;
  $("#check-tval").textContent = timeLabel(F.time);
}
function checkDay(d) {
  F.days = F.days.includes(d) ? F.days.filter(x => x !== d) : F.days.concat(d).sort();
  checkSheetSync();
}
function checkTime() {
  timePicker(remName(), F.time, v => {
    F.time = v;
    checkSheetSync();
  });
}
function checkSave() {
  if (!F.days.length) {
    snack(T("remind.pickDay"));
    return;
  }
  const { days, time } = F;
  Object.assign(S.settings.remind, F.rem === "nudge" ? { days, time } : { checkDays: days, checkTime: time });
  closeSheet();
  commit();
  syncReminders();
}
/* a reminder was switched on (or a due date set): Android's notification prompt, which the shell shows only while
   the permission is missing and Android still lets it ask. On first open, permsIntro() lists the permissions. */
function askNotify() {
  try {
    if (window.Android && Android.requestNotifications) Android.requestNotifications();
  } catch (e) {}
}
/* the permissions reminders need, shared by Settings' card and the first-open dialog: [kind] (texts perms.<kind>) */
const PERM_ROWS = [["notif"], ["battery"], ["exact"]];
/* the rows to offer: Android counts unrestricted battery as allowing alarms & reminders, so that row only shows on a
   phone where it's still off although battery is already allowed */
const permRows = h => PERM_ROWS.filter(([k]) => k !== "exact" || (h.battery !== false && h.exact === false));
/* one permission: Allow (the shell opens Android's prompt, popup or switch screen), or a quiet "Allowed" */
/** @param {string[]} row a row of PERM_ROWS: [kind, …] @param {boolean} ok */
function permRow([k], ok) {
  return (
    '<div class="setrow"><span class="mid"><div>' +
    TH("perms." + k) +
    '</div><div class="s">' +
    TH("perms." + k + "Why") +
    "</div></span>" +
    (ok
      ? '<span class="pok">' + ic("check") + TH("perms.allowed") + "</span>"
      : '<button class="btn tonal" data-act="rem-fix" data-v="' +
        k +
        '" aria-label="' +
        esc([T("perms." + k), T("perms.allow")].join(", ")) +
        '">' +
        TH("perms.allow") +
        "</button>") +
    "</div>"
  );
}
/* first open on this install (the shell remembers): one dialog listing the permissions, each with its own Allow, and
   Done. Nothing follows on its own; whatever stays denied waits in Settings → Reminders. Skipped when all's allowed.
   True when it showed. */
function permsIntro() {
  let first = false;
  try {
    first = !!(window.Android && Android.permsIntro && Android.permsIntro());
  } catch (e) {}
  const h = first && reminderHealth();
  if (!h || permRows(h).every(([k]) => h[k] !== false)) return false;
  $("#pop").innerHTML =
    '<div class="pop scrim" data-act="pop-bg"><div class="dialog" role="dialog" aria-modal="true" aria-label="' +
    TH("perms.title") +
    '">' +
    '<h3 class="dlg-t">' +
    TH("perms.title") +
    '</h3><p class="dlg-x">' +
    TH("perms.intro") +
    '</p><div id="pp-rows">' +
    permRows(h)
      .map(r => permRow(r, h[r[0]] !== false))
      .join("") +
    '</div><div class="dlg-act end"><button class="btn text" data-act="pd-close">' +
    TH("common.done") +
    "</button></div></div></div>";
  return true;
}
/* window.tallyPerms / resume: a permission may have changed; the open dialog's rows and Settings' card follow at once
   (on Android, allowing unrestricted battery also allows alarms & reminders, so that row turns too) */
function onPerms() {
  const rows = $("#pp-rows"),
    h = rows && reminderHealth();
  if (h)
    rows.innerHTML = permRows(h)
      .map(r => permRow(r, h[r[0]] !== false))
      .join("");
  else if (V.screen === "settings" && !$("#sheet").innerHTML && !$("#pop").innerHTML) render();
}
/* +1 day / +1 week tapped on a notification while the app was closed; true when a due day moved */
function applyNativeActions() {
  if (!(window.Android && Android.takeActions)) return false;
  let list = [];
  try {
    list = JSON.parse(Android.takeActions() || "[]");
  } catch (e) {}
  let changed = false;
  list.forEach(x => {
    const l = x && loan(x.id);
    if (x.type === "extend" && l && loanInfo(l).open) {
      extendLoan(l, +x.days || 1, /^\d{4}-\d{2}-\d{2}$/.test(x.on) && x.on <= today() ? x.on : "");
      changed = true;
    }
  });
  if (changed) {
    dropUndo(); // its snapshot is from before: Undo would take the new due date back
    save();
    render();
  }
  return changed;
}
/* ---- daily auto backup (BackupReceiver.java): the shell keeps a copy of S and writes it to the picked folder ---- */
/* the auto backup's file in the folder picked (BackupReceiver.NAME) */
const BACKUP_FILE = "Tally backup.json";
const canBackup = () => !!(window.Android && Android.setBackupData && Android.pickBackupFolder);
let mirrorT = 0;
/* after every save while auto backup is on, hand the shell the data (debounced: a drag saves many times) */
function mirrorSoon() {
  if (!S.settings.backup || !S.settings.backup.on || !canBackup()) return;
  clearTimeout(mirrorT);
  mirrorT = setTimeout(mirrorNow, 800);
}
/* going to the background (window.tallyPause): hand over only data a save left waiting in the debounce */
function flushMirror() {
  if (mirrorT) mirrorNow();
}
function mirrorNow() {
  clearTimeout(mirrorT);
  mirrorT = 0;
  if (!S.settings.backup.on || !canBackup() || unreadable) return;
  try {
    Android.setBackupData(savedJson || JSON.stringify(S)); // what save() just stored (stringified once)
  } catch (e) {}
}
/* the daily alarm: on/off and its time; not while the saved data couldn't be read (the notebook in use is a blank
   stand-in, whose "off" would make the shell drop its copy of the real one) */
function syncBackup() {
  if (!canBackup() || unreadable) return;
  try {
    Android.setBackup(JSON.stringify(Object.assign({ on: S.settings.backup.on }, hmObj(S.settings.backup.time))));
  } catch (e) {}
}
/* a problem the shell reports as a code (no_folder, not_backup, …: BackupReceiver.E_*, MainActivity), said in Tally's
   language; a sentence an older Tally stored, or one the page made, is shown as it is */
const nativeErr = x =>
  /^[a-z_]+$/.test(x) && i18nGet("native.err." + x) != null
    ? T("native.err." + x, { file: x === "saved_temp" ? "Tally backup (new).json" : BACKUP_FILE })
    : String(x);
/* {on, folder, usable, last, error} from the shell (usable: Tally can still write there), or null in a browser */
function backupStatus() {
  if (!canBackup()) return null;
  try {
    return JSON.parse(Android.backupStatus() || "{}");
  } catch (e) {
    return {};
  }
}
/* The Auto backup switch. Off keeps the folder; on reuses it while Tally can still write there. Only the first time,
   or once that permission is gone, asks for a folder (the answer comes back in onFolderPicked); "Change" picks
   another one any time. Switching on only schedules it: the first backup comes at the set time (save() hands the
   data over, debounced), so the tap stays instant; Back up now is the one immediate write. */
function toggleAutoBackup() {
  if (S.settings.backup.on) {
    S.settings.backup.on = false;
    save();
    syncBackup();
    render();
    return;
  }
  const bs = backupStatus();
  if (!bs || !bs.folder || !bs.usable) return pickBackupFolder();
  if (!bs.last) return folderCheck(); // nothing of this install's in that folder yet: what's there is asked about
  backupOn();
}
function backupOn() {
  S.settings.backup.on = true;
  save();
  syncBackup();
  if (V.screen === "settings") render();
  snack(T("backup.on", { time: timeLabel(S.settings.backup.time) }));
}
function pickBackupFolder() {
  try {
    Android.pickBackupFolder();
  } catch (e) {}
}
/* window.tallyFolder: null = cancelled (nothing changes), "" = folder saved, else what went wrong */
function onFolderPicked(err) {
  if (err == null) return;
  if (err) return snack(nativeErr(err));
  // the same folder picked again: its backup is this install's own (the shell keeps `last` only then), nothing to ask
  if ((backupStatus() || {}).last > 0) return backupOn();
  folderCheck();
}
/* Before auto backup first writes into a folder: a Tally backup already there (after a reinstall, from another phone,
   or Tally Dev's) is never written over unasked, nor one that can't be read; only an empty folder goes straight on */
function folderCheck() {
  /* days: the earlier ones to offer when this one can't be read */
  const found = (r, days) => {
    if (r.none) return backupOn();
    // the shell already writes to the new folder on schedule: until Restore or Overwrite, auto backup is off
    if (S.settings.backup.on) {
      S.settings.backup.on = false;
      save();
      syncBackup();
      if (V.screen === "settings") render();
    }
    const over = { role: "destroy", label: T("backup.overwrite"), run: backupOn };
    const plan = typeof r.text === "string" ? restorePlan(r.text) : { err: 1 };
    if (!plan.err)
      return choiceDialog(T("backup.found.title"), T("backup.found.body"), [
        {
          role: "keep",
          label: T("restore.ok"),
          run: () => plan.run(backupOn),
          confirm: { title: T("restore.q"), text: restoreBody(plan, r.when) },
        },
        {
          ...over,
          confirm: { title: T("backup.found.overwriteQ"), text: T("backup.found.overwriteBody") },
        },
        { role: "out", label: T("common.cancel") },
      ]);
    choiceDialog(T("backup.badFile.title"), r.error ? nativeErr(r.error) : T("backup.badFile.cantRead"), [
      ...(days.length ? [{ role: "keep", label: T("restore.earlier"), run: () => daysSheet(days, backupOn) }] : []),
      { role: "main", label: T("backup.badFile.other"), run: pickBackupFolder },
      {
        ...over,
        confirm: { title: T("backup.found.overwriteQ"), text: T("backup.badFile.overwriteBody") },
      },
      { role: "out", label: T("common.cancel") },
    ]);
  };
  /* only days there, the main file gone: the newest of them is the backup */
  readAutoBackup(r => {
    const days = earlierDays({ days: r.days });
    if (r.none && days.length) readBackupDay(days[0], d => found(d, days.slice(1)));
    else found(r, days);
  });
}
/* Answers from the shell's own threads (a slow folder can't freeze the page), each matched to its request by number,
   so two in a row never trade answers */
let shellAsks = Date.now() % 1e9; // per page: an answer to the page before a recreate never matches (fits Java's int)
const shellThen = {};
function askShell(call, then, fail) {
  const id = ++shellAsks;
  shellThen[id] = then;
  try {
    call(id);
  } catch (e) {
    fail(id);
  }
}
function shellAnswer(id, v) {
  const then = shellThen[id];
  delete shellThen[id];
  if (then) then(v);
}
/* the auto backup's file (window.tallyAutoBackup): `then` gets {text, when}, or {error}, with none: true when
   the folder holds no backup; either way with days, the days that have a file of their own ("2026-12-14", newest first) */
function readAutoBackup(then) {
  askShell(
    id => Android.readAutoBackup(id),
    then,
    id => onAutoBackup({ error: T("backup.unavailable") }, id)
  );
}
/* the backup of one of those days: {text, day} or {error} */
function readBackupDay(day, then) {
  askShell(
    id => Android.readBackupDay(id, day),
    then,
    id => onAutoBackup({ error: T("backup.unavailable") }, id)
  );
}
function onAutoBackup(r, id) {
  shellAnswer(id, r && typeof r === "object" ? r : {});
}
/* "Back up now": the shell writes the latest save into the auto backup's folder (window.tallyBackedUp); `then` gets
   the problem, "" when done */
function backupNow(then) {
  mirrorNow();
  snack(T("backup.running"));
  askShell(
    id => Android.backupNow(id),
    then,
    id => onBackedUp(T("backup.unavailable"), id)
  );
}
function onBackedUp(err, id) {
  if (V.screen === "settings") render();
  snack(err ? nativeErr(err) : T("backup.done"));
  shellAnswer(id, err || "");
}
/* ---- what may keep reminders from arriving on time (Settings → Reminders shows a card with the fixes) ---- */
function reminderHealth() {
  if (!(window.Android && Android.reminderHealth)) return null;
  try {
    return JSON.parse(Android.reminderHealth());
  } catch (e) {
    return null;
  }
}
/* an Allow button on the permissions card; "notif": the shell shows Android's prompt while it still can, else the
   settings page; "exact": the Alarms & reminders switch; "battery": Android's battery popup; "lang": Android's
   language setting for Tally (Settings → Region); and "lock": the phone's security settings (Lock Tally) */
function fixReminders(kind) {
  try {
    Android.openSetting(kind);
  } catch (e) {}
}
/* the first-open permissions dialog stays up when Tally was first opened from the widget (it shows once per install) */
const keepPermsUp = () => {
  if (!$("#pp-rows")) closePop();
};
/* Home, today or this month, as a widget's tap wants it: whatever was open is closed first */
function homeFromNative(period, ring = "out") {
  applyNativeActions();
  keepPermsUp();
  BACKTO = null;
  closeSheet();
  V.screen = "home";
  V.ring = ring;
  V.period = period;
  V.anchor = today();
  render();
  scrollTo(0, 0);
}
/* "add:out|in|tr" from the widget's quick add ("add:out:<category>[:<account>]" with them picked), "tx:<id>[:<account>]"
   from the balance widget's entries, "sum:out|in" from the month's ring, "acc:<id>" from the account list, "loan:<id>[:pay|:due]" from a reminder, "check" from the balance check,
   "backup" from a failed auto backup (window.tallyOpen) */
function openFromNative(s) {
  const [k, id, pay, from] = String(s || "").split(":");
  if (k === "add") {
    homeFromNative("day");
    /* the category tapped, unless it was archived or deleted since the widget was drawn: then nothing is picked
       (cat() would make it Other).
       Every account archived (or none yet): the form says "Add an account first" and opens New account, as in the app */
    if (id === "out")
      txSheet(null, "expense", shownCats("out").some(c => c.id === pay) ? pay : undefined, undefined, from);
    else if (id === "in") txSheet(null, "income");
    else if (id === "tr") trSheet();
    return;
  }
  if (k === "tx") {
    /* an entry on the balance widget, or on one account's: History, that account's, with its row opened */
    homeFromNative("day");
    openHistory(acc(pay) ? { acc: pay } : {});
    const row = drawThrough($("#app"), id || "");
    if (!row) return; // deleted or archived since the widget was drawn
    rowToggle(row, id);
    row.scrollIntoView({ block: "center" });
    return;
  }
  if (k === "sum") {
    /* the widget's ring is this month's, in the widgets' currency: so is what opens */
    V.cur = widgetCur();
    homeFromNative("month", id === "in" ? "in" : "out");
    if (S.accounts.length) summarySheet();
    return;
  }
  if (k === "acc") {
    homeFromNative("day");
    if (!acc(id)) return; // deleted since the widget was drawn
    PEEK = "acc:" + id; // opened on purpose, as by a tap in Tally: its own figures show
    accOpen(id);
    return;
  }
  if (k === "check" || k === "backup") {
    applyNativeActions();
    keepPermsUp();
    BACKTO = null;
    closeSheet();
    if (k === "check") {
      checkAsked = today(); // the notification was tapped: the card shows even before the check time
      V.screen = "home";
      V.ring = "out";
      V.period = "day";
      V.anchor = today();
    } else {
      V.screen = "settings";
      CAME = { screen: "home", y: 0 };
    }
    render();
    const el = $(k === "check" ? "#app .check" : "#bk");
    if (el) el.scrollIntoView({ block: el.offsetHeight > innerHeight - 160 ? "start" : "center" }); // a tall one: its head
    return;
  }
  if (k !== "loan" || !loan(id)) return;
  applyNativeActions();
  V.ring = "out";
  keepPermsUp();
  closeSheet();
  loanOpen(id, pay === "pay");
  /* "Set a due date" on a monthly reminder: the payback day's picker, open */
  const due = pay === "due" && $("#f-due2");
  if (due) due.click();
}
/* the app came back to the foreground (window.tallyResume) */
function onAppResume() {
  readLock(); // the phone's screen lock may have been set or removed meanwhile (Settings redraws in onPerms below)
  /* a due day moved from a notification: an open loan's sheet shows the new one */
  if (applyNativeActions() && !$("#sheet2").innerHTML && !$("#pop").innerHTML) loanRedraw();
  syncWidget();
  catchUpToday();
  syncReminders();
  onPerms(); // permissions may have changed in Android's settings
  /* the balance card appears once its time has come (or goes once confirmed) without another tap */
  if (V.screen === "home" && !$("#sheet").innerHTML && !$("#pop").innerHTML && checkDue() !== !!$("#app .check"))
    render();
  backupNudge();
}
/* a file through Android's save dialog; `then` runs once it is saved (onFileSaved) */
function saveOut(name, mime, text, then) {
  const bridged = !!(window.Android && Android.saveFile);
  AFTER_SAVE = bridged ? then || null : null;
  if (bridged) Android.saveFile(name, mime, text);
  else snack(T("data.noSaving"));
}
/* Android back / Escape: closes the top layer first (a dialog, then the keypad of the sheet on top, then that sheet),
   then a selection, then the Archived screen goes back to History, History and Settings to the tab they were opened
   from, and a tab goes Home. False when there is nothing left to close (then the app closes). */
function goBack() {
  if ($("#pop").innerHTML) {
    closePop();
    return true;
  }
  if (CALC) {
    const top = $("#sheet2").innerHTML ? $("#sheet2") : $("#sheet");
    if (CALC.inp && CALC.inp.isConnected) {
      if (top.contains(CALC.inp)) {
        calcClose(CALC.id, calcToggleBtn(CALC.id));
        return true;
      }
    } else {
      stopRepeat(); // its sheet closed while it was open: forget it and go on
      CALC = null;
    }
  }
  if ($("#sheet2").innerHTML) {
    closeSheet2();
    return true;
  }
  if ($("#sheet").innerHTML) {
    if (!loanFieldLeft() && !catPageBack() && !moreEditBack()) closeSheet();
    return true;
  }
  if (V.sel) {
    selEnd();
    return true;
  }
  if (V.find) {
    if (!findUndo()) findBack(); // a suggestion tapped is undone first, then search mode ends
    return true;
  }
  if (V.screen === "archive") {
    archBack();
    return true;
  }
  if (V.screen !== "home") {
    tabAgain();
    return true;
  }
  return false;
}
/* result of Android.saveFile (window.tallySaved) */
function onFileSaved(ok) {
  if (SAVING_BACKUP && ok) {
    S.settings.savedBackup = Date.now(); // Delete all data then knows a backup exists
    save();
  }
  SAVING_BACKUP = false;
  const then = AFTER_SAVE;
  AFTER_SAVE = null;
  /* what waited on the file (Delete all data) goes on only once it landed */
  snack(T(ok ? "data.fileSaved" : then ? "data.notSavedKept" : "data.notSaved"));
  if (then && ok) then();
}
/* Auto backup is off but there's something worth keeping (3+ entries): now and then (at start or on return, at most
   once a week, never over another dialog or sheet) suggest turning it on. "Turn on" is the Settings switch. */
function backupNudge() {
  const s = S.settings,
    bs = canBackup() && s.backup.on ? backupStatus() : null,
    lost = !!bs && !bs.usable; // on, but the folder isn't reachable (moved to a new phone, reinstalled)
  if (!canBackup() || (s.backup.on && !lost) || (!lost && S.txns.length < 3)) return;
  if ($("#pop").innerHTML || $("#sheet").innerHTML || (s.backupAsk > addDays(today(), -7) && s.backupAsk <= today()))
    return;
  s.backupAsk = today();
  save();
  if (lost)
    askDialog(T("backup.lostAsk.title"), T("backup.lostAsk.body"), T("backup.lostAsk.ok"), pickBackupFolder, {
      cancel: T("common.notNow"),
    });
  else
    askDialog(T("backup.nudge.title"), T("backup.nudge.body"), T("backup.nudge.ok"), toggleAutoBackup, {
      cancel: T("common.notNow"),
    });
}
