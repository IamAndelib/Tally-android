/*
 * settings.js — The Settings screen (settingsView): its sections and rows, the category grids, the choices
 * beside a setting's name, the language row, the backup health card and the auto backup row.
 */
"use strict";

/* under Settings' ring or grid of one kind: For Home and Add new, side by side, and the way to the ones under More */
const catBar = kind =>
  '<div class="catbar"><button class="btn tonal" data-act="home-choose" data-v="' +
  kind +
  '">' +
  ic("edit") +
  TH("settings.forHome") +
  '</button><button class="btn tonal" data-act="cat-new" data-v="' +
  kind +
  '" aria-label="' +
  TH(kind === "in" ? "settings.addInCat" : "settings.addOutCat") +
  '">' +
  ic("add") +
  TH("settings.addNew") +
  '</button></div><p class="hint" style="margin:12px 14px 8px">' +
  TH(kind === "in" ? "settings.moreAbove" : "settings.moreRing") +
  "</p>";
/* the More tile in Settings, to TalkBack: how many it holds */
const moreSays = kind => ' aria-label="' + TH("home.moreLabel", { count: moreCats(kind).length }) + '"';
function catGrid(kind, list, add, on) {
  let h = '<div class="cgrid" data-kind="' + kind + '">';
  list.forEach(c => {
    const off = !!on && !on.has(c.id);
    h +=
      '<button class="cat tile' +
      (off ? " off" : "") +
      '" data-act="cat-edit" data-v="' +
      esc(c.id) +
      '"' +
      (c.id === MORE ? moreSays(kind) : off ? ' aria-label="' + TH("inMore.off", { name: catName(c) }) + '"' : "") +
      ">" +
      emblem(c, "ci") +
      '<span class="cn" dir="auto">' +
      esc(catName(c)) +
      "</span></button>";
  });
  return h + add + "</div>";
}
/* the settings picked from a few words, by the action that sets them: the name, what is set, each value and its word */
const CHOICES = {
  theme: () => [
    T("settings.theme"),
    S.settings.theme || "system",
    ["system", "light", "dark"].map(k => [k, T("settings.themes." + k)]),
  ],
  vibe: () => [
    T("settings.vibration"),
    S.settings.haptics === false ? 0 : S.settings.hapticLevel || 3,
    ["off", "l1", "l2", "l3", "l4", "l5"].map((k, i) => [i, T("settings.vibes." + k)]),
  ],
  "home-opens": () => [
    T("settings.opensOn"),
    S.settings.home,
    ["day", "month", "year"].map(k => [k, T("settings.opens." + k)]),
  ],
  /* Monday, Sunday, Saturday, and the one a backup came with if it is another */
  week: () => [
    T("settings.week"),
    S.settings.week,
    [...new Set([1, 0, 6, S.settings.week])].map(d => [d, capFirst(weekdayName(d, "long"))]),
  ],
  clock: () => [T("settings.clock"), S.settings.clock, ["24", "12"].map(k => [k, T("settings.h" + k)])],
  "lock-after": () => [T("privacy.lockAfter"), LOCK.after, AWAY()],
  "hide-after": () => [T("privacy.hideAfter"), S.settings.hideAfter, AWAY()],
};
/* how long Tally can be away before it locks, or hides the balances again (seconds) */
const AWAY = () => [
  [0, T("privacy.lockNow")],
  [60, T("privacy.lock1m")],
  [300, T("privacy.lock5m")],
];
/* a setting's value as a button: a tap lists the others (choiceMenu) */
function choiceBtn(act) {
  const [name, cur, opts] = CHOICES[act](),
    value = opts.find(o => o[0] === cur)[1];
  return (
    '<button class="fieldbtn tbtn" data-act="choices" data-v="' +
    act +
    '" aria-haspopup="dialog" aria-label="' +
    TH("common.labelValue", { label: name, value }) +
    '"><span>' +
    esc(value) +
    "</span>" +
    ic("down") +
    "</button>"
  );
}
/* … or all of them side by side, where they fit (fitChoices) */
function choiceSeg(act) {
  const [name, cur, opts] = CHOICES[act]();
  return (
    '<div class="seg" role="group" data-choice="' +
    act +
    '" aria-label="' +
    esc(name) +
    '">' +
    opts
      .map(
        ([k, l]) =>
          '<button data-act="' + act + '" data-v="' + k + '" aria-pressed="' + (cur === k) + '">' + esc(l) + "</button>"
      )
      .join("") +
    "</div>"
  );
}
/* a setting's row: its name, a line under it, its control at the end (HTML) */
const pickRow = (name, sub, ctl) =>
  '<div class="setrow pick"><span class="mid"><div>' +
  name +
  "</div>" +
  (sub ? '<div class="s">' + sub + "</div>" : "") +
  "</span>" +
  ctl +
  "</div>";
/* the choices that don't fit beside their setting's name (a long language, large text): one button with a menu */
function fitChoices() {
  document.querySelectorAll("#app .setrow > .seg").forEach((/** @type {HTMLElement} */ s) => {
    const name = s.previousElementSibling.getBoundingClientRect();
    if (s.getBoundingClientRect().top >= name.bottom || s.scrollWidth > s.clientWidth + 1)
      s.outerHTML = choiceBtn(s.dataset.choice);
  });
}
/* the others under its button, the one that is set ticked */
function choiceMenu(btn, act) {
  const [name, cur, opts] = CHOICES[act]();
  $("#pop").innerHTML =
    '<div class="pop" data-act="pop-bg"><div class="hmenu" role="dialog" aria-modal="true" aria-label="' +
    esc(name) +
    '">' +
    opts
      .map(
        ([v, text]) =>
          '<button class="hmi" data-act="' +
          act +
          '" data-v="' +
          v +
          '" aria-pressed="' +
          (v === cur) +
          '"><span class="chn">' +
          esc(text) +
          "</span>" +
          (v === cur ? ic("check") : "") +
          "</button>"
      )
      .join("") +
    "</div></div>";
  placeMenu($("#pop .hmenu"), btn);
}
/* what can be done with all the data, as an account's actions; each is named in full to TalkBack */
function dataTiles(off) {
  const tile = (act, icon, key, name, more = "") =>
    '<button class="btn tonal' +
    more +
    '" data-act="' +
    act +
    '" aria-label="' +
    TH(name) +
    '"' +
    (act === "restore" ? "" : off) +
    ">" +
    icon +
    TH(key) +
    "</button>";
  return (
    '<div class="acts">' +
    tile("backup", ic("save"), "backup.do", "backup.save") +
    (canRestore()
      ? tile("restore", ic("reset"), "restore.ok", "restore.btn")
      : '<label class="btn tonal">' +
        ic("reset") +
        TH("restore.ok") +
        '<input type="file" id="restore-file" accept=".json,application/json" class="vh" aria-label="' +
        TH("restore.btn") +
        '"></label>') +
    tile("export", icExport(), "settings.exportShort", "settings.export") +
    tile("wipe", ic("delete"), "common.deleteAll", "settings.wipe", " danger") +
    "</div>"
  );
}
function settingsView() {
  /* each section in a block of its own (.ssec), its heading first: the heading stays under the bar while its section
     scrolls, until the next one pushes it up (histPin; docs/specs/history-archive.md, D) */
  let h = "",
    open = false;
  const sec = (t, cls) => {
    const s =
      (open ? "</div>" : "") + '<div class="ssec"><div class="sec' + (cls ? " " + cls : "") + '">' + t + "</div>";
    open = true;
    return s;
  };
  const row = (k, ctl) => pickRow(TH("settings." + k), "", ctl);
  h +=
    sec(TH("settings.lookFeel")) +
    '<div class="list">' +
    row("theme", choiceSeg("theme")) +
    row("vibration", choiceBtn("vibe")) +
    "</div>";
  h +=
    sec(TH("settings.region")) +
    '<div class="list">' +
    row(
      "mainCur",
      '<button class="fieldbtn tbtn" data-act="pick-maincur" aria-haspopup="dialog" aria-label="' +
        TH("common.labelValue", {
          label: T("settings.mainCur"),
          value: S.settings.cur ? curLabel(S.settings.cur) : T("welcome.notChosen"),
        }) +
        '"><span>' +
        esc(S.settings.cur || T("settings.choose")) +
        "</span>" +
        ic("down") +
        "</button>"
    ) +
    row("opensOn", choiceBtn("home-opens")) +
    row("week", choiceBtn("week")) +
    monthStartRow() +
    row("clock", choiceSeg("clock")) +
    langRow() +
    "</div>";
  /* a setting's switch row: its name, a line under it (if any), a value beside the switch (if any); swRow puts one in a
     card of its own */
  const swLine = (act, key, hint, on, value = "") => {
    const mid =
      '<span class="mid"><div>' +
      TH(key) +
      "</div>" +
      (hint ? '<div class="s" id="' + act + '-s">' + TH(hint) + "</div>" : "") +
      "</span>";
    return (
      '<div class="setrow">' +
      (value ? '<span class="setl val">' + mid + value + "</span>" : mid) +
      '<button class="sw" role="switch" data-act="' +
      act +
      '"' +
      (hint ? ' aria-describedby="' + act + '-s"' : "") +
      ' aria-checked="' +
      on +
      '" aria-label="' +
      TH(key) +
      '"></button></div>'
    );
  };
  const swRow = (act, key, hint, on) => '<div class="list">' + swLine(act, key, hint, on) + "</div>";
  /* one card: Lock Tally with when it locks beside it (bridge.js, LOCK; only where the shell has it), then Hide balances
     with when they hide again (core.js, hidden(); hideLater()): two switches, each usable alone (docs/specs/app-lock.md) */
  const hide = S.settings.hide === true;
  h +=
    sec(TH("privacy.title")) +
    '<div class="list">' +
    (LOCK.has
      ? swLine(
          "lock",
          "privacy.lock",
          LOCK.on ? "" : LOCK.can ? "privacy.lockHint" : "privacy.lockNeedsScreen",
          LOCK.on,
          LOCK.on ? choiceBtn("lock-after") : ""
        )
      : "") +
    swLine("hide-bal", "privacy.hide", hide ? "" : "privacy.hideHint", hide, hide ? choiceBtn("hide-after") : "") +
    "</div>";
  const r = S.settings.remind,
    /* days: the evening reminder's and the balance check's, picked with the time in their sheet */
    remRow = (k, act, title, sub, on, time, days) =>
      '<div class="setrow"><span class="setl"><span class="mid"><div>' +
      esc(title) +
      '</div><div class="s">' +
      esc(sub) +
      '</div></span><button class="fieldbtn tbtn" ' +
      (k === "nudge"
        ? 'data-act="nudge-form"'
        : k === "check"
          ? 'data-act="check-form"'
          : 'data-act="pick-time" data-v="' + k + '"') +
      (' aria-haspopup="dialog" aria-label="' +
        esc([title, ...(days ? [checkDaysText(days, "short")] : []), timeLabel(time)].join(", ")) +
        '"') +
      (on ? "" : " disabled") +
      "><span>" +
      esc(timeLabel(time)) +
      '</span></button></span><button class="sw" role="switch" data-act="' +
      act +
      '" aria-checked="' +
      on +
      '" aria-label="' +
      esc(title) +
      '"></button></div>';
  h +=
    sec(TH("settings.reminders")) +
    '<div class="list">' +
    remRow("nudge", "rem-daily", T("remind.nudge"), nudgeText(r.days), r.daily, r.time, r.days) +
    remRow(
      "check",
      "rem-check",
      T("remind.check"),
      checkDaysText(r.checkDays, "short"),
      r.check,
      r.checkTime,
      r.checkDays
    ) +
    remRow("due", "rem-dues", T("remind.dues"), T("remind.duesHint"), r.dues, r.dueTime) +
    "</div>" +
    healthCard();
  /* whether search finds archived entries too (docs/specs/history-archive.md, C) */
  h += sec(TH("common.history")) + swRow("search-arch", "settings.searchArch", "", S.settings.searchArch === true);
  const catHint = '<p class="hint" style="margin:0 14px 8px">' + TH("settings.outCatsHint") + "</p>";
  h +=
    sec(TH("settings.outCats")) +
    catHint +
    ringHTML(ringCats("out", true), { mode: "edit", kind: "out" }) +
    catBar("out");
  h += sec(TH("settings.inCats")) + catHint + catGrid("in", ringCats("in", true), "") + catBar("in");
  /* an empty notebook has nothing to save, export or delete: those buttons are off */
  const off = !S.accounts.length && !S.txns.length && !S.loans.length && !S.assets.length ? " disabled" : "";
  h +=
    sec(TH("settings.data")) +
    '<p class="hint" style="margin:0 14px 8px">' +
    TH("settings.dataLocal") +
    "</p>" +
    autoBackupHtml() +
    (keptKeys().length
      ? '<div class="card"><h3>' +
        TH("data.kept.title") +
        '</h3><p class="muted small" style="margin:0">' +
        TH("data.kept.body") +
        "</p>" +
        '<div class="gap"></div><div class="row"><button class="btn tonal" data-act="kept-save">' +
        TH("common.saveFile") +
        "</button>" +
        '<button class="btn tonal dng" data-act="kept-del">' +
        TH("common.delete") +
        '</button></div></div><div class="gap"></div>'
      : "") +
    dataTiles(off);
  const ver =
    window.Android && Android.getVersion
      ? (() => {
          try {
            return Android.getVersion();
          } catch (e) {
            return "";
          }
        })()
      : "";
  h +=
    sec(TH("settings.about"), "center") +
    '<a class="btn kofi" href="' +
    DONATE_URL +
    '">' +
    icSym(ICONS.local_cafe[0]) +
    TH("settings.support") +
    '</a><div class="gap"></div><p class="muted small" style="margin:0 4px;text-align:center">Tally' +
    (ver ? " · " + TH("settings.version", { version: ver }) : "") +
    "<br>" +
    TH("settings.by", { name: { html: '<a href="https://github.com/IamAndelib">IamAndelib</a>' } }) +
    '<br><a href="https://github.com/IamAndelib/Tally-android">' +
    TH("settings.source") +
    "</a></p>";
  return '<div class="hpin">' + subBar(T("settings.title")) + "</div>" + h + "</div>";
}
/* where "Buy me a coffee" (Settings → About) leads: Tally's Ko-fi page, opened in the browser (MainActivity sends web
   links there), so Tally itself stays offline; the repository's Sponsor button (.github/FUNDING.yml) leads there too */
const DONATE_URL = "https://ko-fi.com/iamandelib";
/* Settings → Region → Language, where Android has a language setting for each app (13+): the language Tally shows,
   and the way to Android's screen to change it. Elsewhere Tally simply follows the phone's language. */
function langRow() {
  let on = false;
  try {
    on = !!(window.Android && Android.appLanguage && Android.appLanguage());
  } catch (e) {}
  if (!on) return "";
  return (
    '<button class="setrow pick leads" data-act="lang-open" aria-label="' +
    TH("common.labelValue", { label: T("settings.language"), value: T("lang.name") }) +
    '"><span class="mid"><div>' +
    TH("settings.language") +
    '</div></span><span class="val">' +
    TH("lang.name") +
    ic("right") +
    "</span></button>"
  );
}
/* Settings → Reminders: the permissions Android was denied, one row each with Allow (only while a reminder or the
   daily backup is on). A row goes as soon as its permission is allowed (tallyPerms / resume re-render). */
function healthCard() {
  const r = S.settings.remind,
    hh = (r.daily || r.check || r.dues || S.settings.backup.on) && reminderHealth();
  if (!hh) return "";
  const rows = permRows(hh).filter(([k]) => hh[k] === false);
  if (!rows.length) return "";
  return (
    '<section class="rhealth list"><div class="rh-head">' +
    icSym(ICONS.warning[0]) +
    "<b>" +
    TH("perms.title") +
    "</b></div>" +
    rows.map(p => permRow(p, false)).join("") +
    "</section>"
  );
}
/* when the last automatic backup was written: "Today, 23:00" or "Mon 3 Aug, 23:00" */
function backupWhen(ms, inSentence) {
  const d = new Date(ms),
    day = iso(d);
  return T("backup.when", {
    day: inSentence ? dayLabel(day) : dayName(day), // inside a sentence a date, not a capitalised "Today"
    time: clockTime(ms),
  });
}
/* Settings → Your data: the daily automatic backup into one file in a folder the user picked (Android only). While
   it's on but its folder can't be reached (a new phone, a reinstall) the card says so once, with one button, Pick
   folder; the time, the folder's row and Back up now come back once a folder is picked. */
function autoBackupHtml() {
  const bs = backupStatus();
  if (!bs) return "";
  const b = S.settings.backup,
    lost = b.on && !bs.usable,
    sub = !b.on
      ? TH("backup.offHint")
      : lost
        ? TH("backup.lost")
        : bs.error
          ? esc(nativeErr(bs.error))
          : bs.last
            ? TH("backup.last", { when: backupWhen(bs.last) })
            : TH("backup.first", { time: timeLabel(b.time) });
  return (
    '<div class="list" id="bk"><div class="setrow"><span class="setl"><span class="mid"><div>' +
    TH("backup.auto") +
    '</div><div class="s' +
    (b.on && (bs.error || lost) ? " err" : "") +
    '">' +
    sub +
    "</div></span>" +
    (b.on && !lost
      ? '<button class="fieldbtn tbtn" data-act="pick-time" aria-haspopup="dialog" data-v="backup" aria-label="' +
        esc([T("backup.auto"), timeLabel(b.time)].join(", ")) +
        '"><span>' +
        esc(timeLabel(b.time)) +
        "</span>" +
        ic("down") +
        "</button>"
      : "") +
    '</span><button class="sw" role="switch" data-act="bk-auto" aria-checked="' +
    b.on +
    '" aria-label="' +
    TH("backup.auto") +
    '"></button></div>' +
    (lost
      ? '<div class="setrow"><button class="btn tonal bk-pick" data-act="bk-folder">' +
        TH("backup.lostAsk.ok") +
        "</button></div>"
      : b.on
        ? '<div class="setrow"><span class="mid"><div>' +
          BACKUP_FILE +
          '</div><div class="s">' +
          esc(bs.folder || T("backup.noFolder")) +
          '</div></span><button class="fieldbtn tbtn" data-act="bk-folder" aria-label="' +
          esc([BACKUP_FILE, bs.folder || T("backup.noFolder"), T("common.change")].join(", ")) +
          '"><span>' +
          TH("common.change") +
          "</span></button></div>" +
          '<div class="setrow"><button class="btn tonal bk-pick" data-act="bk-now">' +
          TH("backup.now") +
          "</button></div>"
        : "") +
    "</div>"
  );
}
/* a day of the month as it is said: "17th" */
let NTH = null;
function nthDay(n) {
  NTH = NTH || new Intl.PluralRules(LOC.ui, { type: "ordinal" });
  return T("monthStart." + ({ one: "nth1", two: "nth2", few: "nth3" }[NTH.select(n)] || "nth"), { n });
}
/* one of a few choices in a card, its dot filled when it is the one */
const radioRow = (act, v, on, title, sub) =>
  '<button class="rad" role="radio" data-act="' +
  act +
  '" data-v="' +
  v +
  '" aria-checked="' +
  on +
  '"><span class="rdot"></span><span class="mid"><span class="d">' +
  esc(title) +
  '</span><span class="s">' +
  esc(sub) +
  "</span></span></button>";
/* Settings → Region: the day a month starts on (period.js, monthOf()), one line with this month's dates, and its sheet:
   the 1st, payday (a day picked from 31) or the last day, each with the dates it gives */
function monthStartRow() {
  const v = S.settings.monthStart,
    m = monthOf(today()),
    text =
      v === 1 ? T("monthStart.first") : v === "last" ? T("monthStart.last") : T("monthStart.on", { nth: nthDay(v) });
  return pickRow(
    TH("monthStart.title"),
    v === 1
      ? ""
      : TH("common.labelValue", {
          label: capFirst(monthLabel(m)),
          value: monthDates(m).replace(/\s/g, "\u2060\u00a0"),
        }), // the dates stay together
    '<button class="fieldbtn tbtn" data-act="ms-open" aria-haspopup="dialog" aria-label="' +
      TH("common.labelValue", { label: T("monthStart.title"), value: text }) +
      '"><span>' +
      esc(text) +
      "</span>" +
      ic("down") +
      "</button>"
  );
}
function monthStartSheet() {
  const v = S.settings.monthStart;
  closePop();
  F = { ms: v === 1 ? "first" : v === "last" ? v : "pay", day: typeof v === "number" && v > 1 ? v : 15 };
  openSheet(T("monthStart.title"), '<div id="ms"></div>');
  monthStartDraw();
}
const monthStartPicked = (k = F.ms) => (k === "first" ? 1 : k === "last" ? k : F.day);
function monthStartDraw() {
  keepFocus($("#ms"), () => {
    const kept = S.settings.monthStart,
      row = (k, name) => {
        S.settings.monthStart = monthStartPicked(k); // only to work its dates out
        const m = monthOf(today());
        return radioRow(
          "ms-pick",
          k,
          F.ms === k,
          T(name),
          T("common.labelValue", { label: capFirst(monthLabel(m)), value: spanDates(monthSpan(m)) })
        );
      };
    try {
      $("#ms").innerHTML =
        '<div class="radcard" role="radiogroup" aria-label="' +
        TH("monthStart.title") +
        '">' +
        row("first", "monthStart.first") +
        row("pay", "monthStart.payday") +
        (F.ms === "pay"
          ? '<div class="msday"><span>' +
            TH("monthStart.day") +
            '</span><button class="fieldbtn tbtn" data-act="ms-days" aria-haspopup="dialog" aria-label="' +
            TH("common.labelValue", { label: T("monthStart.day"), value: F.day }) +
            '"><span>' +
            F.day +
            "</span>" +
            ic("down") +
            "</button></div>"
          : "") +
        row("last", "monthStart.last") +
        '</div><p class="hint">' +
        TH("monthStart.hint") +
        '</p><button class="btn" data-act="ms-done">' +
        ic("check") +
        TH("common.done") +
        "</button>";
    } finally {
      S.settings.monthStart = kept;
    }
  });
}
/* the 31 days, as the calendar's */
function monthStartDays() {
  $("#pop").innerHTML =
    '<div class="pop scrim" data-act="pop-bg"><div class="dialog" role="dialog" aria-modal="true" aria-label="' +
    TH("monthStart.day") +
    '"><h3>' +
    TH("monthStart.day") +
    '</h3><div class="msdays">' +
    Array.from(
      { length: 31 },
      (_, i) =>
        '<button data-act="ms-day" data-v="' +
        (i + 1) +
        '" aria-pressed="' +
        (F.day === i + 1) +
        '">' +
        (i + 1) +
        "</button>"
    ).join("") +
    '</div><p class="hint">' +
    TH("monthStart.short") +
    '</p><div class="dlg-act"><button class="btn text" data-act="pd-close">' +
    TH("common.cancel") +
    "</button></div></div></div>";
}
