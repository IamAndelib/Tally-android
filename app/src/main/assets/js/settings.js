/*
 * settings.js — The Settings screen (settingsView): its sections and rows, the category grids, the vibration-strength
 * slider, the language row, the backup health card and the auto backup row.
 */
"use strict";

function catGrid(kind) {
  let h = '<div class="cgrid" data-kind="' + kind + '">';
  S.cats
    .filter(c => c.kind === kind && !c.hidden)
    .forEach(c => {
      h +=
        '<button class="cat tile" data-act="cat-edit" data-v="' +
        esc(c.id) +
        '">' +
        emblem(c, "ci") +
        '<span class="cn" dir="auto">' +
        esc(catName(c)) +
        "</span></button>";
    });
  return h + addTile("cat-new", kind) + "</div>";
}
/* the vibration-strength slider (Material 3 discrete slider): 5 stops, a bar handle that reaches both ends, the
   active track left of it and the inactive one right, stop dots on both; dragged in gestures.js */
function sliderHtml(n, off) {
  let dots = "";
  for (let i = 0; i < 5; i++)
    dots += '<span class="ms-dot' + (i < n - 1 ? " on" : i === n - 1 ? " cur" : "") + '" style="--i:' + i + '"></span>';
  return (
    '<div class="mslider' +
    (off ? " off" : "") +
    '" id="f-hlevel" role="slider" tabindex="' +
    (off ? "-1" : "0") +
    '" aria-label="' +
    TH("settings.strengthLabel") +
    '" aria-valuemin="1" aria-valuemax="5" aria-valuenow="' +
    n +
    '"' +
    (off ? ' aria-disabled="true"' : "") +
    ' style="--f:' +
    (n - 1) / 4 +
    '"><span class="ms-act"></span><span class="ms-in"></span>' +
    dots +
    '<span class="ms-thumb"></span></div>'
  );
}
/* moves the slider to stop n in place (no re-render): handle, tracks and which dots sit on the active track */
function sliderShow(el, n) {
  el.style.setProperty("--f", (n - 1) / 4);
  el.setAttribute("aria-valuenow", n);
  el.querySelectorAll(".ms-dot").forEach((d, i) => {
    d.classList.toggle("on", i < n - 1);
    d.classList.toggle("cur", i === n - 1);
  });
}
/* Settings → First day of week: the days' long names where they fit, else the short ones (the long one still read out) */
function fitWeekSeg() {
  const b = [...document.querySelectorAll('#app [data-act="week"]')],
    seg = b.length && b[0].parentElement; // each tab is as wide as its word: the three together may not fit
  if (seg && (seg.scrollWidth > seg.clientWidth + 1 || b.some(x => x.scrollWidth > x.clientWidth + 1)))
    b.forEach((/** @type {HTMLElement} */ x) => {
      x.setAttribute("aria-label", x.textContent);
      x.textContent = capFirst(weekdayName(+x.dataset.v, "short"));
    });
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
  const th = S.settings.theme || "system";
  h +=
    sec(TH("settings.theme")) +
    '<div class="seg">' +
    ["system", "light", "dark"]
      .map(
        k =>
          '<button data-act="theme" data-v="' +
          k +
          '" aria-pressed="' +
          (th === k) +
          '">' +
          TH("settings.themes." + k) +
          "</button>"
      )
      .join("") +
    "</div>";
  h +=
    sec(TH("settings.feel")) +
    '<div class="list"><div class="setrow"><span class="mid"><div>' +
    TH("settings.vibration") +
    '</div><div class="s">' +
    TH("settings.vibrationHint") +
    "</div></span>" +
    '<button class="sw" role="switch" data-act="haptics" aria-checked="' +
    (S.settings.haptics !== false) +
    '" aria-label="' +
    TH("settings.vibration") +
    '"></button></div>' +
    '<div class="setrow hlevel' +
    (S.settings.haptics === false ? " off" : "") +
    '"><span class="mid"><div>' +
    TH("settings.strength") +
    "</div>" +
    sliderHtml(S.settings.hapticLevel || 3, S.settings.haptics === false) +
    '<div class="s hends"><span>' +
    TH("settings.light") +
    "</span><span>" +
    TH("settings.strong") +
    "</span></div></span></div></div>";
  /* choices in a row, as one group named by the label shown above it (TalkBack) */
  const seg = (act, cur, opts, label) =>
    '<div class="seg" role="group" aria-label="' +
    esc(label) +
    '">' +
    opts
      .map(
        ([k, l]) =>
          '<button data-act="' + act + '" data-v="' + k + '" aria-pressed="' + (cur === k) + '">' + esc(l) + "</button>"
      )
      .join("") +
    "</div>";
  h +=
    sec(TH("settings.region")) +
    '<div class="lbl set">' +
    TH("settings.mainCur") +
    '</div><button class="fieldbtn" data-act="pick-maincur" aria-label="' +
    TH("common.labelValue", {
      label: T("settings.mainCur"),
      value: S.settings.cur ? curLabel(S.settings.cur) : T("welcome.notChosen"),
    }) +
    '"><span>' +
    esc(S.settings.cur ? curLabel(S.settings.cur) : T("settings.choose")) +
    "</span>" +
    ic("down") +
    '</button><div class="lbl set">' +
    TH("settings.opensOn") +
    "</div>" +
    seg(
      "home-opens",
      S.settings.home,
      ["day", "month", "year"].map(k => [k, T("settings.opens." + k)]),
      T("settings.opensOn")
    ) +
    '<div class="lbl set">' +
    TH("settings.week") +
    "</div>" +
    seg(
      "week",
      String(S.settings.week),
      [1, 0, 6].map(d => [String(d), capFirst(weekdayName(d, "long"))]),
      T("settings.week")
    ) +
    '<div class="lbl set">' +
    TH("settings.clock") +
    "</div>" +
    seg(
      "clock",
      S.settings.clock,
      [
        ["24", T("settings.h24")],
        ["12", T("settings.h12")],
      ],
      T("settings.clock")
    ) +
    langRow();
  /* a setting's switch row: its name, a line under it, the switch; swRow puts one in a card of its own */
  const swLine = (act, key, hint, on) =>
    '<div class="setrow"><span class="mid"><div>' +
    TH(key) +
    '</div><div class="s" id="' +
    act +
    '-s">' +
    TH(hint) +
    "</div></span>" +
    '<button class="sw" role="switch" data-act="' +
    act +
    '" aria-describedby="' +
    act +
    '-s" aria-checked="' +
    on +
    '" aria-label="' +
    TH(key) +
    '"></button></div>';
  const swRow = (act, key, hint, on) => '<div class="list">' + swLine(act, key, hint, on) + "</div>";
  /* one card: Lock Tally and its Lock after (bridge.js, LOCK; only where the shell has it), then Hide balances
     (core.js, hidden()): two switches, each usable alone (docs/specs/app-lock.md) */
  h +=
    sec(TH("privacy.title")) +
    '<div class="list">' +
    (LOCK.has
      ? swLine("lock", "privacy.lock", LOCK.can ? "privacy.lockHint" : "privacy.lockNeedsScreen", LOCK.on) +
        (LOCK.on
          ? '<div class="setrow"><span class="mid"><div>' +
            TH("privacy.lockAfter") +
            "</div>" +
            seg(
              "lock-after",
              String(LOCK.after),
              [
                ["0", T("privacy.lockNow")],
                ["60", T("privacy.lock1m")],
                ["300", T("privacy.lock5m")],
              ],
              T("privacy.lockAfter")
            ) +
            "</span></div>"
          : "")
      : "") +
    swLine("hide-bal", "privacy.hide", "privacy.hideHint", S.settings.hide === true) +
    "</div>";
  const r = S.settings.remind,
    remRow = (k, act, title, sub, on, time) =>
      '<div class="setrow"><span class="mid"><div>' +
      esc(title) +
      '</div><div class="s">' +
      esc(sub) +
      '</div></span><button class="fieldbtn tbtn" data-act="pick-time" data-v="' +
      k +
      '"' +
      (on ? "" : " disabled") +
      "><span>" +
      esc(timeLabel(time)) +
      "</span>" +
      ic("schedule") +
      '</button><button class="sw" role="switch" data-act="' +
      act +
      '" aria-checked="' +
      on +
      '" aria-label="' +
      esc(title) +
      '"></button></div>';
  h +=
    sec(TH("settings.reminders")) +
    healthCard() +
    '<div class="list">' +
    remRow("nudge", "rem-daily", T("remind.nudge"), T("remind.nudgeHint"), r.daily, r.time) +
    remRow("check", "rem-check", T("remind.check"), T("remind.checkHint"), r.check, r.checkTime) +
    remRow("due", "rem-dues", T("remind.dues"), T("remind.duesHint"), r.dues, r.dueTime) +
    "</div>";
  /* whether search finds archived entries too (docs/specs/history-archive.md, C) */
  h +=
    sec(TH("common.history")) +
    swRow("search-arch", "settings.searchArch", "settings.searchArchHint", S.settings.searchArch === true);
  h +=
    sec(TH("settings.outCats")) +
    '<p class="hint" style="margin:0 4px 8px">' +
    TH("settings.outCatsHint") +
    "</p>" +
    ringHTML(outCats(), { mode: "edit" }) +
    '<div class="gap"></div><button class="btn tonal" data-act="cat-new" data-v="out">' +
    ic("add") +
    TH("settings.addOutCat") +
    "</button>";
  h += sec(TH("settings.inCats")) + catGrid("in");
  const hid = S.cats.filter(c => c.hidden);
  if (hid.length)
    h +=
      '<p class="hint" style="margin:14px 4px 8px">' +
      TH("settings.removedCats") +
      '</p><div class="chips">' +
      hid
        .map(
          c =>
            '<button class="chip" data-act="cat-back" data-v="' +
            esc(c.id) +
            '">' +
            emblem(c, "sm") +
            '<span class="chn" dir="auto">' +
            esc(catName(c)) +
            "</span></button>"
        )
        .join("") +
      "</div>";
  const noData = !S.accounts.length && !S.txns.length && !S.loans.length && !S.assets.length;
  /* with auto backup on, Back up now replaces Save backup */
  const autoOn = canBackup() && S.settings.backup.on;
  h +=
    sec(TH("settings.data")) +
    '<p class="muted small" style="margin:0 4px 12px">' +
    TH(autoOn ? "settings.dataAuto" : "settings.dataLocal") +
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
        '<button class="btn tonal" data-act="kept-del">' +
        TH("data.kept.delete") +
        '</button></div></div><div class="gap"></div>'
      : "") +
    (autoOn
      ? ""
      : '<button class="btn tonal" data-act="backup">' + TH("backup.save") + '</button><div class="gap"></div>') +
    (canRestore()
      ? '<button class="btn tonal" data-act="restore">' + TH("restore.btn") + "</button>"
      : '<label class="btn tonal" style="position:relative">' +
        TH("restore.btn") +
        '<input type="file" id="restore-file" accept=".json,application/json" class="vh"></label>') +
    '<div class="gap"></div>' +
    '<button class="btn tonal" data-act="export">' +
    TH("settings.export") +
    '</button><div class="gap"></div>' +
    '<button class="btn danger" data-act="wipe"' +
    (noData ? " disabled" : "") +
    ">" +
    TH("settings.wipe") +
    "</button>";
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
    '"><svg viewBox="0 -960 960 960" class="ic" aria-hidden="true"><path d="' +
    ICONS.local_cafe[0] +
    '"/></svg>' +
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
    '<div class="lbl set">' +
    TH("settings.language") +
    '</div><button class="fieldbtn" data-act="lang-open" aria-label="' +
    TH("common.labelValue", { label: T("settings.language"), value: T("lang.name") }) +
    '"><span>' +
    TH("lang.name") +
    "</span>" +
    ic("right") +
    "</button>"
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
    '<svg viewBox="0 -960 960 960" aria-hidden="true"><path fill="currentColor" d="' +
    ICONS.warning[0] +
    '"/></svg>' +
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
    time: timeLabel(pad(d.getHours()) + ":" + pad(d.getMinutes())),
  });
}
/* Settings → Your data: the daily automatic backup into one file in a folder the user picked (Android only) */
function autoBackupHtml() {
  const bs = backupStatus();
  if (!bs) return "";
  const b = S.settings.backup,
    lost = b.on && !bs.usable, // on, but its folder isn't reachable (a new phone, a reinstall)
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
    '<div class="list" id="bk"><div class="setrow"><span class="mid"><div>' +
    TH("backup.auto") +
    '</div><div class="s' +
    (b.on && (bs.error || lost) ? " err" : "") +
    '">' +
    sub +
    "</div></span>" +
    (b.on
      ? '<button class="fieldbtn tbtn" data-act="pick-time" data-v="backup"><span>' +
        esc(timeLabel(b.time)) +
        "</span>" +
        ic("schedule") +
        "</button>"
      : "") +
    '<button class="sw" role="switch" data-act="bk-auto" aria-checked="' +
    b.on +
    '" aria-label="' +
    TH("backup.auto") +
    '"></button></div>' +
    (b.on
      ? '<div class="setrow"><span class="mid"><div>' +
        BACKUP_FILE +
        '</div><div class="s">' +
        esc(bs.folder || T("backup.noFolder")) +
        '</div></span><button class="btn text" data-act="bk-folder">' +
        TH("common.change") +
        "</button></div>" +
        '<div class="setrow"><button class="btn text" data-act="bk-now">' +
        TH("backup.now") +
        "</button></div>"
      : "") +
    '</div><div class="gap"></div>'
  );
}
