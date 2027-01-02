/*
 * layers.js — The layers above a screen: the bottom sheet (#sheet), a second sheet for pickers (#sheet2), dialogs (#pop,
 * never the browser's confirm()), the date and time pickers and the currency picker. Sheets are built once and
 * then patched in place while open.
 */
"use strict";

/* a small menu (.hmenu) by the button that opened it: under it, or above it where there is more room there */
function placeMenu(m, btn) {
  const r = btn.getBoundingClientRect(),
    h = m.offsetHeight,
    below = innerHeight - r.bottom - 8,
    up = r.top - 8;
  m.style.left = Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)) + "px";
  if (h <= below || below >= up) {
    m.style.top = r.bottom + 4 + "px";
    m.style.maxHeight = Math.max(120, below - 4) + "px";
  } else {
    m.style.bottom = innerHeight - r.top + 4 + "px";
    m.style.maxHeight = Math.max(120, up - 4) + "px";
  }
}
/* a short window (a 16:9 phone, split screen): the day rows give up height, down to 36px, so the month and the
   dialog's buttons fit without scrolling (a phone held sideways sizes them in CSS: body.land .dd) */
function fitCal(el) {
  if (!el || document.body.classList.contains("land")) return;
  el.style.removeProperty("--row");
  const over = el.scrollHeight - el.clientHeight,
    n = el.querySelectorAll(".wk").length;
  if (over > 0 && n) el.style.setProperty("--row", Math.max(36, 48 - Math.ceil(over / n)) + "px");
}
/* the days with something written down that shows: an archived entry only where it still counts, as spent or received */
const entryDays = () =>
  new Set([...S.txns.filter(t => !t.archived || isSpend(t) || t.type === "income"), ...loanParts()].map(x => x.date));
/* month grid shared by the period dialog and the date picker; o.days: the days with a dot, when not entryDays() */
function calGrid(m, o) {
  const t = today(),
    first = m + "-01";
  const w = S.settings.week,
    off = (parseISO(first).getDay() - w + 7) % 7,
    rows = Math.ceil((off + monthDays(m)) / 7);
  const long = x =>
    parseISO(x).toLocaleDateString(DATE_LOC, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const has = o.days || entryDays(),
    minM = o.min ? o.min.slice(0, 7) : "",
    maxM = o.max ? o.max.slice(0, 7) : "";
  let h =
    '<div class="cal-h"><button class="icon" data-act="' +
    o.monAct +
    '" data-v="-1" aria-label="' +
    TH("picker.prevMonth") +
    '"' +
    (minM && m <= minM ? " disabled" : "") +
    ">" +
    ic("left") +
    "</button><b>" +
    esc(capFirst(monthLabel(m, true))) +
    '</b><button class="icon" data-act="' +
    o.monAct +
    '" data-v="1" aria-label="' +
    TH("picker.nextMonth") +
    '"' +
    (maxM && m >= maxM ? " disabled" : "") +
    ">" +
    ic("right") +
    "</button></div>";
  h +=
    '<div class="cal"><div class="cal-wd">' +
    Array.from({ length: 7 }, (_, i) => "<span>" + esc(weekdayName(w + i, "narrow")) + "</span>").join("") +
    "</div>";
  let d = addDays(first, -off);
  for (let r = 0; r < rows; r++) {
    h += '<div class="wk">';
    for (let i = 0; i < 7; i++) {
      const cls = ["dd"];
      if (d.slice(0, 7) !== m) cls.push("other");
      if (d === t) cls.push("now");
      if (o.sel && d === o.sel) cls.push("sel");
      if (o.hs && d >= o.hs && d <= o.he) {
        if (d === o.hs) cls.push("rs");
        if (d === o.he) cls.push("re");
        if (d > o.hs && d < o.he) cls.push("in");
      }
      const off2 = (o.max && d > o.max) || (o.min && d < o.min);
      h +=
        '<button class="' +
        cls.join(" ") +
        '" data-act="' +
        o.act +
        '" data-v="' +
        d +
        /* read out as the whole date, with today and the chosen day marked */
        '" aria-label="' +
        (has.has(d) ? TH("picker.dayEntries", { date: long(d) }) : esc(long(d))) +
        '"' +
        (d === t ? ' aria-current="date"' : "") +
        (o.sel && d === o.sel ? ' aria-pressed="true"' : "") +
        (off2 ? " disabled" : "") +
        "><span>" +
        parseISO(d).getDate() +
        "</span>" +
        (has.has(d) ? '<i class="dt"></i>' : "") +
        "</button>";
      d = addDays(d, 1);
    }
    h += "</div>";
  }
  return h + "</div>";
}
/* a question's words: one sentence has no full stop, as a hint (design.md §9); a name with a stop and a space in it
   ("J. Smith") counts as two and keeps it */
const askText = s => (/[.!?](?=\s)|[。！？](?=.)/.test(s || "") ? s : (s || "").replace(/[.。]$/, ""));
let ASK = null,
  ASK_ALT = null;
/* o.no: the cancel button also does something (a two-step question: "No" moves on); Back / tapping outside only close.
   o.html: what to pick from, under the text (the Move picker's categories); o.off: the OK button off until then; o.icon:
   the OK button's icon */
function askDialog(title, text, okText, onOk, o) {
  o = o || {};
  ASK = onOk;
  ASK_ALT = o.alt ? o.alt[1] : o.no || null;
  $("#pop").innerHTML =
    '<div class="pop scrim" data-act="pop-bg"><div class="dialog" role="alertdialog" aria-modal="true" aria-label="' +
    esc(title) +
    '"' +
    (text ? ' aria-describedby="dlg-x"' : "") +
    '><h3 class="dlg-t">' +
    esc(title) +
    "</h3>" +
    (text ? '<p class="dlg-x" id="dlg-x">' + esc(askText(text)) + "</p>" : "") +
    (o.html || "") +
    (o.alt
      ? '<div class="dlg-act stack"><button class="btn text" data-act="ask-ok">' +
        esc(okText) +
        '</button><button class="btn text" data-act="ask-alt">' +
        esc(o.alt[0]) +
        '</button><button class="btn text" data-act="pd-close">' +
        esc(o.cancel || T("common.cancel")) +
        "</button></div></div></div>"
      : '<div class="dlg-act' +
        (o.only
          ? ' end">' // nothing to choose: OK alone, on the right
          : '"><button class="btn text" data-act="' +
            (o.no ? "ask-alt" : "pd-close") +
            '">' +
            esc(o.cancel || T("common.cancel")) +
            "</button>") +
        '<button class="btn text' +
        (o.danger ? " dng" : "") +
        '" data-act="ask-ok"' +
        (o.off ? " disabled" : "") +
        ">" +
        (o.icon || "") +
        esc(okText) +
        "</button></div></div></div>");
}
/* A question with stacked, full-width answers (the backup folder, an unreadable backup, restoring a file, Delete all
   data): choiceDialog(title, text, buttons, o). Each button is {role, label, icon, run, confirm}; its role sets how it looks:
     keep    green: the safe answer that keeps data (Restore, Save backup)
     destroy red: the answer that loses data (Overwrite, Delete)
     main    filled in the accent colour: the plain next step (Pick another folder)
     alt     tonal: a side road (Pick another file, Archive)
     out     outlined: the way out (Cancel, Go back); with no `run` it only closes
   `run` happens after the dialog has closed. With `confirm: {title, text, ok}` the button first asks again: a second
   step replaces this one in place, with Cancel and the button itself (named `ok`, else its label) side by side.
   o.row puts two buttons side by side, as that step does; o.pair the last two of a stack (Cancel | Archive), which stack
   too, the way out last, where their words don't fit. o.x: two real answers side by side, the way out a cross in the
   corner (no button for it). o.html: more of the question, between its text and the answers (a
   switch).
   Back, Escape and a tap outside close the whole dialog from any step: Back on a confirm step is the same as its Cancel
   (nothing was done, so there is nothing to step back to), so one Back always gets out of a dialog about data.
   Focus goes into each step through layerFocus() (the redraw drops the pressed button, so it moves to the dialog) and
   back to where it was when the dialog closes. */
let CHOICE = null;
const CHOICE_CLS = {
  keep: "cd-keep",
  destroy: "cd-destroy",
  main: "cd-main",
  alt: "cd-alt",
  out: "cd-out",
};
function choiceDialog(title, text, buttons, o) {
  CHOICE = buttons;
  const btns = buttons.map(
      (b, i) =>
        '<button class="btn ' +
        CHOICE_CLS[b.role] +
        '" data-act="cd" data-v="' +
        i +
        '">' +
        (b.icon || "") +
        esc(b.label) +
        "</button>"
    ),
    pair = btns.length - (o && o.pair ? 2 : 0);
  $("#pop").innerHTML =
    '<div class="pop scrim" data-act="pop-bg"><div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="cd-t"' +
    (text ? ' aria-describedby="cd-x"' : "") +
    ">" +
    (o && o.x ? '<div class="qh">' : "") +
    '<h3 class="dlg-t" id="cd-t">' +
    esc(title) +
    "</h3>" +
    (o && o.x
      ? '<button class="icon qx" data-act="pd-close" aria-label="' +
        TH("common.cancel") +
        '">' +
        ic("close") +
        "</button></div>"
      : "") +
    (text ? '<p class="dlg-x" id="cd-x">' + esc(askText(text)) + "</p>" : "") +
    ((o && o.html) || "") +
    '<div class="cd-btns' +
    (o && (o.row || o.x) ? " cd-row" : "") +
    '">' +
    btns.slice(0, pair).join("") +
    (pair < btns.length ? '<div class="cd-pair">' + btns.slice(pair).join("") + "</div>" : "") +
    "</div></div></div>";
}
function choiceTap(i) {
  const b = CHOICE && CHOICE[i];
  if (!b) return;
  const c = b.confirm;
  if (!c) {
    closePop();
    if (b.run) b.run();
    if ($("#pop").innerHTML) sheetSwap = true; // it opened the next question (Save backup → Delete) in this same tap
    return;
  }
  choiceDialog(
    c.title,
    c.text,
    [
      { role: "out", label: T("common.cancel") },
      { role: b.role, label: c.ok || b.label, run: b.run },
    ],
    { row: true }
  );
  sheetSwap = true; // the second tap of a double tap must not answer the new question
}
const miniDialog = (label, body, okAct, okText) => {
  $("#pop").innerHTML =
    '<div class="pop scrim" data-act="pop-bg"><div class="dialog" role="dialog" aria-modal="true" aria-label="' +
    esc(label) +
    '"><div class="dp-h"><div class="t">' +
    esc(label) +
    "</div></div>" +
    body +
    '<div class="dlg-act"><button class="btn text" data-act="pd-close">' +
    TH("common.cancel") +
    '</button><button class="btn text" data-act="' +
    okAct +
    '">' +
    esc(okText) +
    "</button></div></div></div>";
};
/* a date button; o.now: a new entry's "today", which moves to the new day at midnight until a date is picked
   (catchUpToday); o.min "today": no day before today, also after midnight. Screen readers hear its label and the date. */
function dateField(id, val, o) {
  o = o || {};
  const shownAs = val ? shortDay(val) : o.none || T("picker.noDate"),
    label = o.label || T("common.date");
  return (
    '<button class="fieldbtn datefld" id="' +
    id +
    '" data-act="pick-date" data-v="' +
    esc(val || "") +
    '"' +
    (o.min ? ' data-min="' + (o.min === "today" ? today() + '" data-min-today="1' : o.min) + '"' : "") +
    (o.max ? ' data-max="' + o.max + '"' : "") +
    (o.opt ? ' data-opt="1"' : "") +
    (o.now && val === today() ? ' data-now="1"' : "") +
    ' data-none="' +
    esc(o.none || T("picker.noDate")) +
    '" data-label="' +
    esc(label) +
    '" aria-label="' +
    TH("common.labelValue", { label, value: shownAs }) +
    '"><span>' +
    esc(shownAs) +
    "</span>" +
    ic("event") +
    "</button>"
  );
}
/* The open sheet drawn anew (a loan's after a change made on it, an account's or a loan's hidden again) keeps what was
   typed or picked on it and not saved yet: its fields, a charge's row, the account and the day of a payment. What was
   left as it opened follows the new figures. */
function keepTyped(draw) {
  const root = $("#sheet"),
    typed = [...root.querySelectorAll("input[id]")]
      .filter(el => el.value !== el.defaultValue)
      .map(el => ({ id: el.id, v: el.value, open: !!el.closest(".aorow:not([hidden])") })),
    was = root.querySelector("#f-date"),
    day = was && !was.dataset.now ? was.dataset.v : "",
    account = F && F.account !== F.account0 ? F.account : "";
  draw();
  const el = root.querySelector("#f-date");
  if (day && el && day >= (el.dataset.min || "") && day <= (el.dataset.max || day)) {
    setDateField(el, day);
    formPreview();
  }
  if (account && root.querySelector('[data-act="f-acc"][data-v="' + CSS.escape(account) + '"]')) pickAccount(account);
  typed.forEach(({ id, v, open }) => {
    const now = root.querySelector("#" + id),
      row = now && now.closest(".aorow");
    if (!now || (row && row.hidden && !open)) return;
    if (row && row.hidden) addOnShow(row.closest(".aocard").parentElement, row.dataset.k, true); // a charge's row
    now.value = v;
    now.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
/* Part of the page drawn anew (a screen, a calendar, a chart) keeps the keyboard's and screen reader's place: the
   control that had the focus gets it back, found again by its id or by what it does (data-act, data-v). */
function keepFocus(root, draw) {
  const a = document.activeElement,
    k = root && a && a !== root && root.contains(a) ? focusKey(a) : null;
  draw();
  const now = document.activeElement;
  if (k && !(now && now !== document.body && now.isConnected)) refocus(root, k);
}
const focusKey = el => ({ id: el.id, act: el.dataset && el.dataset.act, v: el.dataset && el.dataset.v });
const usable = b => !b.disabled && b.getClientRects().length > 0;
function refocus(root, k) {
  const sel = k.id
    ? "#" + CSS.escape(k.id)
    : k.act
      ? '[data-act="' +
        CSS.escape(k.act) +
        '"]:not([aria-hidden="true"])' +
        (k.v != null ? '[data-v="' + CSS.escape(k.v) + '"]' : "")
      : "";
  let el = sel && root.querySelector(sel);
  /* a button that just turned itself off (Next reaching today, Later at the newest period): its neighbour in the same
     bar takes the focus, so it isn't lost to the page */
  if (el && !usable(el)) el = [...el.parentElement.querySelectorAll("button")].find(usable) || null;
  if (el) el.focus({ preventScroll: true });
  return !!el;
}
/* withUndo's landing places for a tile that goes (an account on Assets or Liabilities, a category in Settings): after the
   change the next tile, else the one before, else `rest` (its section's Add); after Undo the tile itself */
function aroundTile(act, id, rest) {
  const q = v => '[data-act="' + act + '"][data-v="' + CSS.escape(v) + '"]',
    ids = [.../** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[data-act="' + act + '"]'))].map(
      b => b.dataset.v
    ),
    at = ids.indexOf(id);
  return {
    land: [at >= 0 && ids[at + 1] && q(ids[at + 1]), at > 0 && q(ids[at - 1]), ...rest].filter(Boolean),
    back: [q(id)],
  };
}
/* After a change takes away the control that had the focus (rows deleted, archived or unarchived, the selection begun
   or ended, an Undo, an entry saved out of the list), the focus lands on the next control that makes sense, never on
   the page: the first of `to` that is drawn and usable in the top layer (else the screen), each an entry's row by its
   id ({row}, so it holds however much of a list is drawn: one not drawn yet is drawn first, drawThrough), a selector
   or an element; with none of them, the screen's first button (`last`). While a layer is still opening or closing,
   layerFocus() places it once the layers have settled: it would give the focus back to the control that opened the
   layer, which the change took away. Given by a script, the focus shows its ring only when the last input was a key
   (Chromium's :focus-visible): a tap leaves none. A control out of sight (under what History keeps pinned:
   scroll-padding-top) is scrolled just into view, and the row a redraw was holding in place is let go (toAnchor). */
let LAND = null; // where the focus goes once the layers have settled
const landRoot = () => ["#pop", "#sheet2", "#sheet"].map(s => $(s)).find(el => el.innerHTML) || $("#app");
function landFocus(to) {
  LAND = to;
  if (LAYERS.some((id, i) => i > 1 && !!$(id).dataset.up !== !!$(id).innerHTML)) return;
  LAND = null;
  landNow(to, true);
}
function landNow(to, last) {
  const root = landRoot(),
    rows = new Map();
  root.querySelectorAll(".tx.en[data-v]").forEach(r => rows.has(r.dataset.v) || rows.set(r.dataset.v, r));
  let el = null;
  for (const t of to) {
    el = !t
      ? null
      : t.row
        ? rows.get(t.row) || drawThrough(root, t.row)
        : typeof t === "string"
          ? root.querySelector(t)
          : root.contains(t) && t;
    if (el && usable(el)) break;
    el = null;
  }
  if (!el && last && root === $("#app")) el = [...root.querySelectorAll("button")].find(usable);
  if (!el) return false;
  el.focus({ preventScroll: true });
  const r = el.getBoundingClientRect(),
    box = el.closest(".p"), // a sheet's panel scrolls itself
    b = box
      ? box.getBoundingClientRect()
      : { top: parseFloat(document.documentElement.style.scrollPaddingTop) || 0, bottom: innerHeight };
  if (r.top < b.top || r.bottom > b.bottom) {
    HOLDS.forEach(stop => stop());
    el.scrollIntoView({ block: "nearest" });
  }
  return true;
}
function setDateField(el, v, keepNow) {
  const shownAs = v ? shortDay(v) : el.dataset.none;
  el.dataset.v = v || "";
  el.firstChild.textContent = shownAs;
  el.setAttribute("aria-label", T("common.labelValue", { label: el.dataset.label, value: shownAs }));
  if (!keepNow) delete el.dataset.now;
  const due = el.id === "ed-date" && $("#ed-due"); // a loan entry's day: due from then on
  if (due) due.dataset.min = v;
}
let DP = null;
function datePicker(el) {
  const v = el.dataset.v,
    mx = el.dataset.max || "",
    mn = el.dataset.min || "";
  let ref = v || today();
  if (mx && ref > mx) ref = mx;
  if (mn && ref < mn) ref = mn;
  DP = {
    id: el.id,
    month: ref.slice(0, 7),
    sel: v,
    min: mn,
    max: mx,
    opt: !!el.dataset.opt,
    minToday: !!el.dataset.minToday,
  };
  $("#pop").innerHTML =
    '<div class="pop scrim" data-act="pop-bg"><div class="dialog" id="dp" role="dialog" aria-modal="true" aria-label="' +
    TH("picker.date") +
    '"></div></div>';
  dpRender();
}
function dpRender() {
  keepFocus($("#dp"), drawDp);
}
function drawDp() {
  const el = $("#dp");
  if (!el || !DP) return;
  const t = today(),
    tOk = !((DP.max && t > DP.max) || (DP.min && t < DP.min));
  el.innerHTML =
    '<div class="dp-h"><div class="t">' +
    TH("picker.date") +
    '</div><div class="big">' +
    esc(DP.sel ? dayLabel(DP.sel) : T("picker.noDate")) +
    "</div></div>" +
    calGrid(DP.month, { act: "dp-day", monAct: "dp-mon", sel: DP.sel, min: DP.min, max: DP.max }) +
    '<div class="dlg-act">' +
    (DP.opt && DP.sel
      ? '<button class="btn text" data-act="dp-set" data-v="">' + TH("picker.clear") + "</button>"
      : '<button class="btn text" data-act="dp-set" data-v="' +
        t +
        '"' +
        (tOk ? "" : " disabled") +
        ">" +
        TH("day.today") +
        "</button>") +
    '<button class="btn text" data-act="pd-close">' +
    TH("common.cancel") +
    "</button></div>";
  fitCal(el);
}
function dpSet(v) {
  const id = DP.id,
    el = $("#" + id);
  closePop();
  if (!el) return;
  if (id === "f-due2") applyNativeActions(); // a +1 day tapped meanwhile goes in first: the day picked here is the last word
  setDateField(el, v);
  formPreview(); // a payment's day changes what it covers
  if (id === "f-due2" && F && F.kind === "loan") {
    /* the loan card's day: every draw still owed that's due by then (or by the day it showed, if later) moves to it,
       as a reminder's +1 day does; without any due day, the draw it's about. The sheet is drawn again. */
    const l = loan(F.id);
    if (!l) return;
    const i = loanInfo(l),
      by = [i.nextDue > today() ? i.nextDue : today(), v].sort().pop(),
      due = i.draws.filter(t => i.rem[t.id] > 0 && t.due && t.due <= by),
      list = due.length ? due : S.txns.filter(x => x.id === F.dueDraw);
    if (!list.length) return;
    const moved = list.some(t => (t.due || "") !== v);
    list.forEach(t => (t.due = v));
    commit();
    loanRedraw();
    if (moved) snack(v ? T("loan.rowDue", { date: dayLabel(v) }) : T("loan.noDue"));
  }
}
/* Settings → Region → Time format: "24" (the default) or "12" */
const is24h = () => S.settings.clock !== "12";
/* the phone's 12 / 24-hour setting (Android.is24h), else the locale's: only for saves from before the Time format
   setting, so they keep what they showed */
function phoneClock() {
  try {
    const h24 =
      window.Android && Android.is24h
        ? !!Android.is24h()
        : !/^h1[12]$/.test(new Intl.DateTimeFormat(LOC.fmt, { hour: "numeric" }).resolvedOptions().hourCycle);
    return h24 ? "24" : "12";
  } catch (e) {
    return "24";
  }
}
/* every time Tally shows ("HH:MM" in): 24-hour always with two-digit hours (09:05, as the phone's language writes it),
   12-hour as the language does (9:05 AM) */
const timeLabel = hm => {
  const [h, m] = hm.split(":").map(Number),
    h24 = is24h();
  return new Date(2024, 0, 1, h, m).toLocaleTimeString(LOC.fmt, {
    hour: h24 ? "2-digit" : "numeric",
    minute: "2-digit",
    hourCycle: h24 ? "h23" : "h12",
  });
};
/* "AM" / "PM" as the phone's language writes them ("a. m.", "上午", "ص") */
function dayPeriod(v) {
  try {
    const p = new Intl.DateTimeFormat(LOC.fmt, { hour: "numeric", hourCycle: "h12" })
      .formatToParts(new Date(2024, 0, 1, v === "PM" ? 15 : 9))
      .find(x => x.type === "dayPeriod");
    if (p) return p.value;
  } catch (e) {}
  return v;
}
/* The time picker: scroll wheels like the phone's own clock (hours : minutes, plus AM/PM with Settings → Region's
   12-hour time), the centre row bold, its neighbours faded. Each wheel is a scroll-snap list with one blank row above
   and below, so row i is centred at scrollTop = i·W_ROW. Hours and minutes wrap around: they are listed three times
   and quietly moved back to the middle copy once scrolling settles. Every row passed ticks (buzz). OK hands "HH:MM"
   to onPick. */
const W_ROW = 56;
let TP = null;
function timePicker(title, cur, onPick) {
  const [h, m] = cur.split(":").map(Number),
    h24 = is24h();
  const cols = /** @type {any[]} */ ([
    {
      id: "h",
      label: T("picker.hour"),
      vals: h24 ? [...Array(24).keys()] : [12, ...Array.from({ length: 11 }, (_, i) => i + 1)],
    },
    { id: "m", label: T("picker.minute"), vals: [...Array(60).keys()] },
  ]);
  if (!h24) cols.push({ id: "ap", label: T("picker.ampm"), vals: ["AM", "PM"] });
  cols.forEach(c => {
    c.loop = c.id !== "ap";
    c.copies = c.loop ? 3 : 1;
    const v = c.id === "h" ? (h24 ? h : h % 12 || 12) : c.id === "m" ? m : h < 12 ? "AM" : "PM";
    c.idx = (c.loop ? c.vals.length : 0) + c.vals.indexOf(v);
  });
  const txt = (c, v) => (c.id === "ap" ? dayPeriod(v) : c.id === "h" && !h24 ? String(v) : pad(v));
  TP = { cols, onPick, txt };
  const col = c => {
    let rows = "";
    for (let i = 0; i < c.vals.length * c.copies; i++)
      rows +=
        '<div class="witem' +
        (i === c.idx ? " sel" : "") +
        '" data-act="tp-row" aria-hidden="true" data-v="' +
        c.id +
        ":" +
        i +
        '">' +
        esc(txt(c, c.vals[i % c.vals.length])) +
        "</div>";
    return (
      '<div class="wcol' +
      (c.loop ? "" : " ap") +
      '" id="tp-' +
      c.id +
      /* a spin button for screen readers: ↑/↓ (or TalkBack's adjust) step it, the value is read out */
      '" tabindex="0" role="spinbutton" aria-label="' +
      esc(c.label) +
      '" ' +
      wheelAria(c) +
      '><div class="wpad"></div>' +
      rows +
      '<div class="wpad"></div></div>'
    );
  };
  $("#pop").innerHTML =
    '<div class="pop scrim" data-act="pop-bg"><div class="dialog" role="dialog" aria-modal="true" aria-label="' +
    esc(title) +
    '"><div class="dp-h"><div class="t">' +
    esc(title) +
    '</div></div><div class="wheel">' +
    col(cols[0]) +
    '<span class="wsep">:</span>' +
    cols.slice(1).map(col).join("") +
    '</div><div class="dlg-act"><button class="btn text" data-act="pd-close">' +
    TH("common.cancel") +
    "</button>" +
    '<button class="btn text" data-act="tp-ok">' +
    TH("common.ok") +
    "</button></div></div></div>";
  cols.forEach(c => {
    const el = $("#tp-" + c.id);
    el.scrollTop = c.idx * W_ROW;
    el.addEventListener("scroll", () => wheelScrolled(c, el));
    el.addEventListener("pointerdown", () => (c.to = null)); // a finger takes over from a row still gliding in
  });
}
/* the wheel's value for screen readers (its rows are hidden from them) */
function wheelAria(c) {
  const len = c.vals.length,
    v = c.vals[c.idx % len];
  return (
    'aria-valuemin="0" aria-valuemax="' +
    (len - 1) +
    '" aria-valuenow="' +
    (c.idx % len) +
    '" aria-valuetext="' +
    esc(TP.txt(c, v)) +
    '"'
  );
}
/* live: the row now in the middle is highlighted and ticks; once still, a wrapping wheel moves back to its middle copy */
function wheelScrolled(c, el) {
  const n = c.vals.length * c.copies,
    i = Math.max(0, Math.min(n - 1, Math.round(el.scrollTop / W_ROW)));
  if (i !== c.idx) {
    const rows = el.querySelectorAll(".witem");
    rows[c.idx].classList.remove("sel");
    rows[i].classList.add("sel");
    c.idx = i;
    el.setAttribute("aria-valuenow", i % c.vals.length);
    el.setAttribute("aria-valuetext", TP ? TP.txt(c, c.vals[i % c.vals.length]) : "");
    buzz("tick");
  }
  clearTimeout(c.t);
  c.t = setTimeout(() => {
    c.to = null;
    const len = c.vals.length;
    if (!c.loop || !TP || (c.idx >= len && c.idx < 2 * len)) return;
    const j = len + (c.idx % len),
      rows = el.querySelectorAll(".witem");
    rows[c.idx].classList.remove("sel");
    rows[j].classList.add("sel");
    el.scrollTop += (j - c.idx) * W_ROW;
    c.idx = j;
  }, 120);
}
/* a tap on a faded row, or ↑/↓ on a focused wheel: glide that row to the middle (c.to: it counts already) */
function wheelTo(id, i) {
  const c = TP && TP.cols.find(x => x.id === id),
    el = $("#tp-" + id);
  if (!c || !el) return;
  c.to = Math.max(0, Math.min(c.vals.length * c.copies - 1, i));
  el.scrollTo({ top: c.to * W_ROW, behavior: "smooth" });
}
function wheelRow(v) {
  const [id, i] = v.split(":");
  wheelTo(id, +i);
}
function wheelStep(id, d) {
  const c = TP && TP.cols.find(x => x.id === id);
  if (c) wheelTo(id, (c.to != null ? c.to : c.idx) + d);
}
function timeOk() {
  if (!TP) return;
  const val = id => {
    const c = TP.cols.find(x => x.id === id),
      el = $("#tp-" + id);
    return c && c.vals[(c.to != null ? c.to : Math.round(el.scrollTop / W_ROW)) % c.vals.length];
  };
  let h = val("h");
  const ap = val("ap"),
    m = val("m"),
    pick = TP.onPick;
  if (ap) h = (h % 12) + (ap === "PM" ? 12 : 0);
  closePop();
  pick(pad(h) + ":" + pad(m));
}
const closePop = () => {
  $("#pop").innerHTML = "";
  PD = null;
  TP = null;
  DP = null;
  ASK = null;
  ASK_ALT = null;
  CHOICE = null;
};
/* a sheet in its layer (#sheet, or #sheet2 for pickers opened from inside one): handle, title, ✕ and body */
function showSheet(layer, cls, bgAct, closeAct, title, body) {
  const el = $(layer);
  el.innerHTML =
    '<div class="' +
    cls +
    '" data-act="' +
    bgAct +
    '"><div class="p" role="dialog" aria-modal="true" aria-label="' +
    esc(title) +
    '"><div class="handle"></div><div class="h"><h2>' +
    esc(title) +
    '</h2><button class="icon" data-act="' +
    closeAct +
    '" aria-label="' +
    TH("common.close") +
    '">' +
    ic("close") +
    "</button></div>" +
    body +
    "</div></div>";
  groupAmountInputs(el);
  fitFigures(el);
}
const openSheet = (title, body) => showSheet("#sheet", "sheet", "sheet-bg", "close", title, body);
/* amounts already in a new sheet (editing an entry, a loan's balance) show grouped like typed ones */
function groupAmountInputs(root) {
  root.querySelectorAll('input[inputmode="decimal"]').forEach(i => (i.value = groupDigits(i.value)));
}
function closeSheet() {
  closeSheet2();
  if ($("#sheet #ent-list, #sheet #sm")) {
    V.open = ""; // a row opened in the entries sheet or the Summary goes with it (rowToggle)
    rowsClose($("#app"));
  }
  $("#sheet").innerHTML = "";
  F = null;
  PEEK = ""; // an account's, loan's or asset's own figures hide again with its sheet (core.js)
  HFD = null; // History's Filters sheet: leaving it any way but Show drops its choices
  if (dayPending) {
    dayPending = false; // the day changed under the sheet: Home catches up now
    setTimeout(render, 0);
  }
  /* came from another sheet (the entries list, a loan): go back to it (after a save/delete has been applied), not to
     Home */
  if (BACKTO) {
    const b = BACKTO;
    BACKTO = null;
    setTimeout(() => {
      if ($("#sheet").innerHTML || V.screen !== b.screen) return;
      b.open();
      if (ghostTap) ghostTap.up = whatsUp(); // still the same tap's doing (events.js)
      if (b.hide) hideAgain(); // Tally was left meanwhile: its own figures (PEEK) hide too
    }, 0);
  }
}
/* second layer, for pickers opened from inside a sheet */
const openSheet2 = (title, body) => showSheet("#sheet2", "sheet s2", "sheet2-bg", "close2", title, body);
function closeSheet2() {
  $("#sheet2").innerHTML = "";
  CURPICK = null;
  ICPICK = null;
  if (F) {
    F.editTxn = null;
    F.editAcc = null;
  }
}
const focusAmt = () =>
  setTimeout(() => {
    const el = $("#f-amt");
    if (el) el.focus();
  }, 60);
/* update toggle buttons inside the open sheet (or the layer given) without rebuilding it */
function setPressed(act, v, layer) {
  $(layer || "#sheet")
    .querySelectorAll('[data-act="' + act + '"]')
    .forEach(b => b.setAttribute("aria-pressed", b.dataset.v === v));
}
let F = /** @type {any} */ (null);
/* currency picker */
const MAJOR = [
  "USD",
  "EUR",
  "JPY",
  "GBP",
  "CNY",
  "INR",
  "CAD",
  "AUD",
  "CHF",
  "HKD",
  "SGD",
  "KRW",
  "BRL",
  "MXN",
  "ZAR",
  "AED",
  "SAR",
  "TRY",
  "NZD",
  "SEK",
  "NOK",
  "DKK",
  "PLN",
  "CZK",
  "HUF",
  "RUB",
  "UAH",
  "IDR",
  "MYR",
  "THB",
  "PHP",
  "VND",
  "PKR",
  "BDT",
  "LKR",
  "NPR",
  "NGN",
  "EGP",
  "KES",
  "ARS",
  "CLP",
  "COP",
  "ILS",
  "QAR",
  "KWD",
];
let CURPICK = null,
  curDN,
  regDN,
  curRegions = null,
  curAll = null;
const curSyms = {};
/* the name in the phone's language, else Tally's English one (Android's web view has names for few currencies) */
function curName(c) {
  try {
    curDN = curDN || new Intl.DisplayNames(LOC.fmt, { type: "currency" });
    const n = curDN.of(c);
    if (n && n !== c) return n;
  } catch (e) {}
  return CUR_EN[c] || "";
}
function curSym(c) {
  if (c in curSyms) return curSyms[c];
  let s = "";
  try {
    const p = new Intl.NumberFormat(LOC.fmt, { style: "currency", currency: c, currencyDisplay: "narrowSymbol" })
      .formatToParts(0)
      .find(x => x.type === "currency");
    if (p && p.value === c) s = LOCAL_SYM[c] || "";
    else if (p && canDraw(p.value)) s = p.value; // no symbol rather than a tofu box
  } catch (e) {}
  return (curSyms[c] = s);
}
/* the countries (ISO 3166 codes) that use currency c today: none for a retired one */
function curRegionsOf(c) {
  if (!curRegions) {
    curRegions = {};
    for (const r in REGIONS) REGIONS[r][1].split(" ").forEach(k => (curRegions[k] = curRegions[k] || []).push(r));
  }
  return curRegions[c] || [];
}
/* the countries that use currency c, each as its name in the phone's language (where the phone has one) and its
   English names, "|" between them */
function curCountries(c) {
  return curRegionsOf(c).map(r => {
    let n = "";
    try {
      regDN = regDN || new Intl.DisplayNames(LOC.fmt, { type: "region" });
      n = regDN.of(r);
    } catch (e) {}
    return (n && n !== r ? n + "|" : "") + REGIONS[r][0];
  });
}
const curLabel = c => {
  const n = curName(c);
  return n ? c + " · " + n : c;
};
function allCurs() {
  if (!curAll) {
    let l = Object.keys(CUR_EN); // what the phone lists (Chrome 99+), and Tally's own list for what it leaves out
    try {
      if (Intl.supportedValuesOf) l = [...new Set(Intl.supportedValuesOf("currency").concat(l))];
    } catch (e) {}
    const name = new Map(l.map(c => [c, curName(c) || c])),
      coll = new Intl.Collator(LOC.fmt);
    const rest = l.filter(c => !MAJOR.includes(c)).sort((a, b) => coll.compare(name.get(a), name.get(b)));
    curAll = MAJOR.concat(rest);
  }
  return curAll;
}
/* text as the search compares it: lower case, without accents, apostrophes or full-width forms, letters with a stroke
   spelled plainly and "&" as "and" ("Panameño" → "panameno", "Côte d’Ivoire" → "cote divoire", "ＵＳＤ" → "usd") */
const PLAIN = { ı: "i", ł: "l", đ: "d", ø: "o", æ: "ae", œ: "oe", ß: "ss", þ: "th" };
const curFold = t =>
  String(t)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'‘’`´ʻʼ]/g, "")
    .replace(/[ıłđøæœßþ]/g, ch => PLAIN[ch])
    .replace(/&/g, " and ");
/* words, vowel signs and other combining marks included (Hindi, Thai) */
const curWords = t => t.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
/* each currency's search text, folded once: its code and sign, the words of its names, then those of each country
   using it (the euro: 39) */
const CURQ = new Map();
function curText(c) {
  let t = CURQ.get(c);
  if (!t) {
    const words = s => curWords(curFold(s));
    t = {
      sign: curFold(c + " " + curSym(c)),
      own: words([c, curSym(c), ...new Set([curName(c), CUR_EN[c] || ""])].join(" ")),
      lands: curCountries(c).map(words),
    };
    CURQ.set(c, t);
  }
  return t;
}
/* how well currency c answers the search q, best first (0: not at all):
   6 the code itself; 5.5 its code or sign holds the search ("B/.", "Q"); 5 every word typed starts a word of its code,
   sign or name (the phone's language or English); 4 the same in a country that uses it; 3 a typed word starts with a
   word of its name of 4 letters or more, so plurals and other endings match ("quetzales" finds the Guatemalan
   quetzal); 2 the same for a country. A retired currency (the kuna) ranks below the ones that replaced it. */
function curMatch(c, q) {
  q = curFold(q).trim();
  if (!q) return 6;
  const t = curText(c),
    qw = curWords(q),
    starts = w => qw.every(x => w.some(n => n.startsWith(x))),
    ends = w => qw.every(x => w.some(n => n.startsWith(x) || (n.length >= 4 && x.startsWith(n))));
  if (!qw.length) qw.push(q); // only punctuation: a sign, or nothing
  const s =
    q === curFold(c)
      ? 6
      : t.sign.includes(q)
        ? 5.5
        : starts(t.own)
          ? 5
          : t.lands.some(starts)
            ? 4
            : ends(t.own)
              ? 3
              : t.lands.some(ends)
                ? 2
                : 0;
  return s && s < 6 && !curRegionsOf(c).length ? s - 2.5 : s;
}
/* what TalkBack hears of a picker's search once typing pauses: how many it found, or that there is none */
let QSAID_T = 0;
function qSaid(box, q) {
  clearTimeout(QSAID_T);
  QSAID_T = setTimeout(() => {
    const at = $("#qsaid"),
      none = box.querySelector(".empty"),
      count = box.querySelectorAll("button").length;
    if (at) at.textContent = !q.trim() ? "" : none ? none.textContent : T("picker.found", { count });
  }, 600);
}
function curPicker(current, onPick, title) {
  openSheet2(
    title || T("common.currency"),
    '<div class="qbar"><input id="cur-q" type="search" placeholder="' +
      TH("picker.curSearch") +
      '" autocomplete="off" aria-label="' +
      TH("picker.curSearchLabel") +
      '"></div><div id="qsaid" class="vh" role="status"></div><div id="curlist" data-cur="' +
      esc(current) +
      '"></div>'
  );
  CURPICK = onPick;
  curList("");
  // the first search builds every currency's search text: do it while the list is only being looked at
  requestIdleCallback(() => allCurs().forEach(curText));
}
/* the currencies of the phone's country (its region setting), main one first: offered first when picking */
let HOME_CURS = null;
function homeCurs() {
  if (!HOME_CURS) {
    let r = "";
    try {
      r = new Intl.Locale(new Intl.DateTimeFormat(LOC.fmt).resolvedOptions().locale).maximize().region || "";
    } catch (e) {}
    HOME_CURS = REGIONS[r] ? REGIONS[r][1].split(" ").filter(c => allCurs().includes(c)) : [];
  }
  return HOME_CURS;
}
function curList(q) {
  const box = $("#curlist");
  if (!box) return;
  const cur = box.dataset.cur;
  const row = c =>
    '<button class="tx" data-act="cur-pick" data-v="' +
    esc(c) +
    '"><span class="code">' +
    esc(c) +
    '</span><span class="mid"><div class="d" dir="auto">' +
    esc(curName(c) || c) +
    '</div></span><span class="a muted">' +
    esc(curSym(c)) +
    "</span>" +
    (c === cur ? ic("check") : "") +
    "</button>";
  let h = "";
  const sec = (title, l) => {
    if (l.length)
      h += '<div class="day"><span>' + title + '</span></div><div class="list">' + l.map(row).join("") + "</div>";
  };
  const used = S.accounts.concat(S.assets).map(a => a.currency),
    inUse = [...new Set([cur, S.settings.cur].concat(used))].filter(Boolean),
    all = allCurs();
  if (q.trim()) {
    /* best match first (curMatch): "Panama" lists the balboa, then the US dollar; Enter picks the first */
    const rank = new Map([...new Set(inUse.concat(all))].map(c => [c, curMatch(c, q)]));
    sec(
      TH("picker.results"),
      [...rank.keys()].filter(c => rank.get(c)).sort((a, b) => rank.get(b) - rank.get(a))
    );
  } else {
    const popular = [...new Set(homeCurs().concat(MAJOR))].filter(c => !inUse.includes(c));
    sec(TH("picker.inUse"), inUse);
    sec(TH("picker.popular"), popular);
    sec(
      TH("picker.allCurs"),
      all.filter(c => !popular.includes(c) && !inUse.includes(c))
    );
  }
  box.innerHTML = h || '<div class="empty">' + TH("picker.noCur") + "</div>";
  qSaid(box, q);
}
/* where closing the sheet goes back to, {screen, open} (see closeSheet) */
let BACKTO = null;
/* The open form put aside whole, for another one opened from it (a new account's). What it returns brings it back as it was
   left, with all that was typed, opened and scrolled to, and runs `then` on it: once only, when the other one is saved, or
   closed (BACKTO) */
function formAside() {
  if (CALC) calcClose(CALC.id, calcToggleBtn(CALC.id)); // its sum
  const box = $("#sheet").firstElementChild,
    p = box.querySelector(".p"),
    top = p.scrollTop,
    was = { f: F, back: BACKTO, peek: PEEK };
  let back = false;
  const again = then => {
    if (back) return;
    back = true;
    sheetSwap = true;
    $("#sheet").replaceChildren(box);
    F = was.f;
    BACKTO = was.back;
    PEEK = was.peek;
    p.scrollTop = top;
    if (then) then();
  };
  BACKTO = { screen: V.screen, open: () => again() };
  sheetSwap = true;
  return again;
}
/* for the Undo of what a form saves that goes back to a sheet: that sheet again, drawn anew */
function undoBack() {
  const b = BACKTO;
  return b ? () => V.screen === b.screen && !$("#sheet").innerHTML && b.open() : undefined;
}
