/*
 * backup.js — Export (CSV), backup (JSON), restore and delete-all.
 */
"use strict";

function exportCsv() {
  /* quoted text; a leading = + - @ (after any spaces) gets a ' so a spreadsheet shows it instead of running it as a
     formula */
  const q = s =>
    '"' +
    String(s ?? "")
      .replace(/^\s*[=+\-@\t\r]/, "'$&")
      .replace(/"/g, '""') +
    '"';
  /* an entry's type column: a payment keeps "lend-in"/"loan-out", its whole amount; an add-on gets its own (a charge on a
     transfer or a loan payment stays "transfer-fee"/"loan-fee") */
  const kind = t => {
    if (t.feeOf) {
      const h = entry(t.feeOf) || {};
      if (t.type === "income") return "loan-extra"; // a tip on top of a payback
      if (t.type === "loan") return "lend-fee"; // a lend's transfer charge
      if (isTrade(h)) return "asset-fee";
      return h.type === "loan" ? "loan-fee" : h.type === "expense" ? "expense-fee" : "transfer-fee";
    }
    if (isTrade(t)) return t.amount < 0 ? "asset-buy" : "asset-sale";
    return t.type === "loan" ? (loan(t.loan) && loan(t.loan).kind === "lend" ? "lend" : "loan") + "-" + t.dir : t.type;
  };
  const lines = [
    [
      "date",
      "type",
      "amount",
      "currency",
      "account",
      "to_account",
      "to_amount",
      "category",
      "note",
      "to_currency",
      "person",
      "payee", // last, so files read by column position keep their columns
    ].join(","),
  ];
  [...S.txns].sort(byOldest).forEach(t => {
    const a = acc(t.account),
      to = acc(t.to),
      l = t.type === "loan" && loan(t.loan);
    const row = (type, amount, note) =>
      [
        t.date,
        type,
        rnd(amount),
        a ? a.currency : "",
        q(a ? a.name : ""),
        q(""),
        "",
        q(""),
        q(note),
        "",
        q(l ? l.person : ""),
        q(""),
      ].join(",");
    lines.push(
      [
        t.date,
        kind(t),
        rnd(isTrade(t) ? Math.abs(t.amount) : t.amount),
        a ? a.currency : "",
        q(a ? a.name : ""),
        q(to ? to.name : ""),
        t.type === "transfer" ? rnd(t.toAmount != null ? t.toAmount : t.amount) : "",
        q(
          (t.type === "expense" && !t.feeOf) || (t.type === "income" && !t.feeOf) || kind(t) === "expense-fee"
            ? catName(cat(t.cat))
            : ""
        ),
        q(
          isTrade(t)
            ? [tradeNote(t), t.memo].filter(Boolean).join(" \u00b7 ")
            : t.type === "adjust"
              ? noteShown(t, "fix.title")
              : t.feeOf
                ? noteShown(t, addOnWord(t))
                : t.note
        ),
        to ? to.currency : "",
        q(l ? l.person : ""),
        q(t.payee || ""),
      ].join(",")
    );
    /* a draw's amount on top moves no money: a line of its own after the draw */
    if (t.type === "loan" && t.principal && t.onTop > 0 && !t.feeOf)
      lines.push(
        l && l.kind === "lend"
          ? row("lend-extra", t.onTop, T("csv.extraNote"))
          : row("borrow-fee", t.onTop, T("csv.chargesNote"))
      );
  });
  /* the byte-order mark tells spreadsheets (Excel) the file is UTF-8, so names in any script read right */
  saveOut("tally-entries-" + today() + ".csv", "text/csv", "\ufeff" + lines.join("\n"));
}
/* a backup file's text as its data, or null when it isn't a Tally backup (a byte-order mark from an editor is fine) */
function backupData(t) {
  try {
    const o = JSON.parse(String(t).replace(/^\uFEFF/, ""));
    return o && Array.isArray(o.accounts) && Array.isArray(o.txns) ? o : null;
  } catch (e) {
    return null;
  }
}
/* A backup's text read for restoring: {err} (the snack's key) when it isn't a backup that can be read, else what the
   restore will do: n (the data), notes (what can't be restored as it was), run(after) (replaces everything; after: what
   follows, like turning auto backup on when the backup came from the folder being picked) */
function restorePlan(t) {
  const o = backupData(t);
  let n = null;
  if (!o) return { err: "native.err.not_backup" };
  try {
    n = migrate(o);
  } catch (e) {
    return { err: "native.err.cant_read" };
  }
  /* what will really be restored: an entry, account, loan or asset that can't be read (or on a missing account) is
     left out, and said so; not a balance fix that became part of that day's other one (fixFoldDays) */
  const had = k => (Array.isArray(o[k]) ? o[k].length - n[k].length : 0),
    kept = new Set(n.txns.map(x => x.id)),
    folded = o.txns.filter(
      x =>
        x &&
        x.type === "adjust" &&
        !kept.has(x.id) &&
        n.txns.some(f => f.steps && f.account === x.account && f.date === x.date)
    ).length,
    lost = Math.max(0, had("txns") - folded) + had("accounts") + had("loans") + had("assets"),
    newer = typeof o.v === "number" && o.v > blank().v;
  return {
    n,
    notes: [lost > 0 && T("restore.lost", { count: lost }), newer && T("restore.newer")],
    run: after => {
      /* this phone's own set-up stays: its auto backup (the folder lives in the shell), a copy so Undo gets back what
         was here; while the saved data couldn't be read, the stand-in's setting means nothing: the backup's own is kept,
         but an auto backup the shell still runs is never switched off by it. Hidden balances stay hidden: a backup
         saved with Hide balances off (or from before it) never shows them. */
      const old = S,
        was = unreadable;
      if (!unreadable) n.settings.backup = { ...S.settings.backup };
      else if ((backupStatus() || {}).on) n.settings.backup.on = true;
      if (S.settings.hide) n.settings.hide = true;
      unreadable = null; // a real notebook again: auto backup may follow it
      S = n;
      commit();
      syncBackup();
      applyTheme();
      if (after) after();
      snack(T("restore.done"), () => {
        S = old;
        unreadable = was; // back to the stand-in: auto backup keeps its folder and file (syncBackup waits)
        commit();
        syncBackup();
        applyTheme();
        snack(T("common.undone"));
      });
    },
  };
}
/* What a Restore confirmation says: the data is replaced, what the backup holds (accounts, every entry, archived ones
   too, with an add-on counted inside its entry, and when it was saved if known), then the plan's notes (items left
   out, a newer version) */
function restoreBody(plan, when) {
  const ids = new Set(plan.n.txns.map(t => t.id)),
    what = {
      accounts: T("restore.accounts", { count: plan.n.accounts.length }),
      entries: T("restore.entries", { count: plan.n.txns.filter(t => !(t.feeOf && ids.has(t.feeOf))).length }),
      when: when ? backupWhen(when, true) : "",
    };
  return sentences(T(what.when ? "restore.bodySaved" : "restore.body", what), ...plan.notes);
}
/* A backup's text (a chosen file, or the auto backup): checked, then one confirmation, then it replaces everything.
   auto: {when, days} for the auto backup file, whose dialog also offers "Pick another file" and, when there are any, its
   earlier days; {day} for one of those. after: what follows the restore (a folder just picked: auto backup goes on in it).
   False when the text isn't a backup that can be read. */
function restoreText(t, auto, after) {
  const plan = restorePlan(t);
  if (plan.err) {
    snack(T(plan.err));
    return false;
  }
  /* each as its layout does (design.md): with the auto backup's file, stacked, Restore / Pick an earlier day / Pick
     another file / Cancel (Cancel last, as every stacked dialog); a file or a day just picked, a row, Cancel | Restore
     (the way out left) */
  const day = auto && auto.day,
    days = auto && !day ? earlierDays(auto) : [],
    yes = {
      role: "keep",
      label: T("restore.ok"),
      run: () => {
        closeSheet(); // the list of days
        plan.run(after);
      },
    },
    no = { role: "out", label: T("common.cancel") },
    row = !auto || !!day;
  choiceDialog(
    day ? T("restore.dayQ", { day: monthDay(day) }) : auto ? T("restore.autoQ", { file: BACKUP_FILE }) : T("restore.q"),
    restoreBody(plan, auto && auto.when),
    row
      ? [no, yes]
      : [
          yes,
          ...(days.length ? [{ role: "alt", label: T("restore.earlier"), run: () => daysSheet(days) }] : []),
          { role: "alt", label: T("restore.other"), run: () => pickRestoreFile() },
          no,
        ],
    { row }
  );
}
/* ---- the auto backup's earlier days (BackupReceiver.java keeps a file for each of the last BACKUP_DAYS backed up) ---- */
const BACKUP_DAYS = 7;
/* the days of the shell's answer r, newest first, without the one the main file itself is from (r.when; after a
   reinstall that isn't known, and every day is there) */
const earlierDays = r =>
  (Array.isArray(r.days) ? r.days : []).filter(
    d => /^\d{4}-\d{2}-\d{2}$/.test(d) && !(typeof r.text === "string" && r.when && d === iso(new Date(r.when)))
  );
/* after: what follows a restore from here, a day's or another file's (restoreText) */
function daysSheet(days, after) {
  F = { kind: "days", after };
  openSheet(
    T("restore.days"),
    '<p class="hint" style="margin:0 14px 12px">' +
      TH("restore.daysHint", { count: BACKUP_DAYS }) +
      '</p><div class="list">' +
      days
        .map(
          d =>
            '<button class="tx" data-act="bk-day" data-v="' +
            d +
            '"><span class="mid"><div class="d">' +
            esc(dayName(d)) +
            "</div></span></button>"
        )
        .join("") +
      '</div><div class="gap"></div><button class="btn tonal" data-act="bk-file">' +
      TH("restore.other") +
      "</button>"
  );
}
/* a day tapped: its own question over the list; one that can't be read says so, and the list stays */
function restoreDay(day) {
  const after = F && F.kind === "days" ? F.after : undefined;
  const list = F;
  readBackupDay(day, r => {
    if (F !== list || $("#pop").innerHTML) return; // the list closed meanwhile, or another question open
    if (typeof r.text === "string") restoreText(r.text, { day }, after);
    else snack(nativeErr(r.error));
  });
}
/* "Pick another file" under the days: what would follow a day's restore follows that file's */
function restoreOther() {
  const after = F && F.kind === "days" ? F.after : undefined;
  closeSheet();
  pickRestoreFile(after);
}
/* the file input (a browser without the Android shell): Settings → Restore from backup */
function restoreFile(input) {
  const f = input.files[0];
  input.value = "";
  if (!f) return;
  f.text().then(
    t => restoreText(t),
    () => snack(T("native.err.cant_read"))
  );
}
/* the taps on Restore since the last answer: on a slow folder the first answer is for all of them */
let RESTORE_TAPS = {};
/* Restore on Android: the shell reads the file itself (WebView's own File could refuse a document whose size the
   picker reports wrongly). With auto backup on, its file first, with "Pick another file" beside it. */
const canRestore = () => !!(window.Android && Android.pickRestoreFile);
function restoreStart() {
  // while the saved data can't be read, the shell's own setting says whether auto backup runs
  const on = S.settings.backup.on || (unreadable && (backupStatus() || {}).on);
  if (!(on && Android.readAutoBackup)) return pickRestoreFile();
  /* the auto backup's file first; with none that can be read, its earlier days; with none of those, the picker */
  const at = V.screen,
    taps = RESTORE_TAPS;
  readAutoBackup(r => {
    if (taps !== RESTORE_TAPS) return;
    if (V.screen !== at || $("#pop").innerHTML || $("#sheet").innerHTML) return; // a slow folder: they have moved on
    RESTORE_TAPS = {};
    if (typeof r.text === "string" && restoreText(r.text, r) !== false) return;
    const days = earlierDays({ days: r.days });
    if (days.length) daysSheet(days);
    else pickRestoreFile();
  });
}
/* after: what follows that file's restore (restoreText), kept until the picker answers: each pick has its own */
let PICK_AFTER = /** @type {any} */ (null);
function pickRestoreFile(after) {
  PICK_AFTER = after || null;
  try {
    Android.pickRestoreFile();
  } catch (e) {}
}
/* window.tallyRestore: the picked file's text, or why it couldn't be read; both null = cancelled */
function onRestorePicked(text, err) {
  const after = PICK_AFTER;
  PICK_AFTER = null;
  if (err) snack(nativeErr(err));
  else if (text != null) restoreText(text, undefined, after);
}
/* whether a backup of this notebook exists: the daily auto backup has written its file, or a backup was saved here */
function hasBackup() {
  const bs = backupStatus();
  return !!((bs && bs.last > 0) || S.settings.savedBackup > 0);
}
/* Settings → Save backup: the whole notebook as a JSON file; `then` runs once Android's save dialog has answered */
let AFTER_SAVE = null,
  SAVING_BACKUP = false;
function saveBackup(then) {
  const bridged = !!(window.Android && Android.saveFile); // else there's no save dialog to wait for
  SAVING_BACKUP = bridged;
  saveOut("tally-backup-" + today() + ".json", "application/json", JSON.stringify(S), then);
  if (!bridged && then) then();
}
/* Delete all data: always offers a backup first, since even an existing one may miss the latest entries (Save backup /
   Delete without a backup). Save backup backs up now into the auto backup's folder when that's set up, else (or if that fails) saves a file; then the
   final Cancel | Delete. */
function wipeAll() {
  const had = hasBackup(),
    bs = backupStatus(),
    auto = S.settings.backup.on && bs && bs.usable;
  choiceDialog(T(had ? "wipe.first.title" : "wipe.none.title"), T(had ? "wipe.first.body" : "wipe.none.body"), [
    {
      role: "keep",
      label: T("backup.save"),
      run: () => {
        if (!auto) return saveBackup(wipeConfirm);
        /* a failed Back up now: a file instead. If the user has moved on meanwhile (a slow folder), the answer is only
           said: the final question never pops up over something else */
        backupNow(err => {
          if (V.screen !== "settings" || $("#pop").innerHTML || $("#sheet").innerHTML) return;
          if (err) saveBackup(wipeConfirm);
          else wipeConfirm();
        });
      },
    },
    {
      role: "destroy",
      label: T("wipe.noBackup"),
      run: wipeNow,
      confirm: { title: T("wipe.title"), text: T("wipe.body"), ok: T("common.delete") },
    },
    { role: "out", label: T("common.cancel") },
  ]);
}
/* the final Cancel | Delete, after a backup was saved (without one it is Delete without a backup's second step) */
function wipeConfirm() {
  choiceDialog(
    T("wipe.title"),
    T("wipe.body"),
    [
      { role: "out", label: T("common.cancel") },
      { role: "destroy", label: T("common.delete"), run: wipeNow },
    ],
    { row: true }
  );
}
/* the wipe itself; keeps the preferences: main currency, week start, the day a month starts on, time format, what Home opens on, theme,
   reminders, haptics, the donut's middle, archived entries in search, Hide balances and auto backup (which never overwrites its file with an
   empty notebook) */
function wipeNow() {
  const keep = {
    cur: S.settings.cur,
    week: S.settings.week,
    monthStart: S.settings.monthStart,
    clock: S.settings.clock,
    home: S.settings.home,
    theme: S.settings.theme,
    remind: S.settings.remind,
    haptics: S.settings.haptics,
    hapticLevel: S.settings.hapticLevel,
    donut: S.settings.donut,
    hide: S.settings.hide,
    hideAfter: S.settings.hideAfter,
    backup: S.settings.backup,
  };
  if (S.settings.searchArch === true) keep.searchArch = true;
  S = blank();
  Object.assign(S.settings, keep);
  realAgain(); // asked for: text that couldn't be read goes too, instead of coming back at the next start
  recentSave([]); // the recent searches live in the shell, not in S
  commit();
  snack(T("wipe.done"));
}
