/*
 * period.js — What Home and History are looking at: the view state (V for Home, HP for History), period maths (day / range /
 * month / year), the month's first day (`monthOf()`, `monthSpan()`) and the Day | Range | Month | Year dialog.
 */
"use strict";

/* The month as Settings → Region starts it (settings.monthStart: 1 to 31, or "last"; docs/specs/plan-limits-cards.md
   §5.2, §10.7), the one place that knows. A day a month doesn't have is its last. A month starting on day 1 to 15 has the
   name of the month it starts in, a later one of the month it ends in, so no two share a name. A year stays a calendar
   year. */
const monthLate = () => S.settings.monthStart === "last" || S.settings.monthStart > 15;
/* the day in calendar month c on which a month starts */
const monthStartIn = c => {
  const d = S.settings.monthStart;
  return c + "-" + pad(d === "last" ? monthDays(c) : Math.min(d, monthDays(c)));
};
/* the month ("2026-06") day d belongs to */
function monthOf(d) {
  const c = d.slice(0, 7),
    late = monthLate();
  if (d >= monthStartIn(c)) return late ? shiftMonth(c, 1) : c;
  return late ? c : shiftMonth(c, -1);
}
/* its first and last day */
/** @returns {[string, string]} */
function monthSpan(m) {
  const c = monthLate() ? shiftMonth(m, -1) : m;
  return [monthStartIn(c), addDays(monthStartIn(shiftMonth(c, 1)), -1)];
}
/* the dates said beside its name, "Jun 15 – Jul 14" ("" for a calendar month); num: in figures, "6/15 – 7/14" */
function monthDates(m, num) {
  return S.settings.monthStart === 1 ? "" : spanDates(monthSpan(m), num);
}
/* without the year, which stands in the month's name: formatRange adds it by itself for two years */
function spanDates([s, e], num) {
  const f = new Intl.DateTimeFormat(DATE_LOC, { day: "numeric", month: num ? "numeric" : "short", timeZone: "UTC" }),
    a = utcDay(s),
    b = utcDay(e);
  if (s.slice(0, 4) === e.slice(0, 4) && f.formatRange) return f.formatRange(a, b);
  return f.format(a) + " \u2013 " + f.format(b);
}
/* the same, small, after or under the name where it shows ("" for a calendar month) */
const monthSmall = m => (monthDates(m) ? " <small>" + esc(monthDates(m)) + "</small>" : "");
/* another first day: the months Home and History show keep their names, this one stays this one */
function setMonthStart(v) {
  const t = today(),
    was = [V, HP].map(p => (p.period === "month" ? monthOf(p.anchor) : "")),
    now = monthOf(t);
  S.settings.monthStart = v;
  [V, HP].forEach((p, i) => {
    if (!was[i]) return;
    const s = monthSpan(was[i])[0];
    p.anchor = was[i] === now || s > t ? t : s;
  });
  commit();
}
/* the currencies Home's ring and the Summary can show: the open accounts', then one only archived accounts have, while
   the period holds spending or money received in it (the balances and totals keep to currencies()) */
function viewCurs() {
  const cs = currencies(),
    old = [...new Set(S.accounts.map(a => a.currency))].filter(c => !cs.includes(c));
  if (!old.length) return cs;
  const [s, e] = range(),
    used = new Set();
  eachSpend(S.txns, x => {
    if (x.date >= s && x.date <= e) used.add(x.cur);
  });
  return [...cs, ...old.filter(c => used.has(c) || gotIn(c, s, e) > 0)];
}
function viewCur() {
  const cs = viewCurs();
  if (V.cur && cs.includes(V.cur)) return V.cur;
  if (cs.includes(S.settings.cur)) return S.settings.cur;
  return cs[0] || S.settings.cur;
}
const V = {
  showCleared: false,
  screen: "home",
  period: "day",
  anchor: today(),
  rs: null,
  re: null,
  cur: null,
  ring: "out", // what Home's ring shows: "out" (spent) or "in" (received); never saved, always back to "out"
  showArchived: false, // Assets' archived accounts shown
  showSold: false, // … and the assets sold out
  showArchCards: false, // Liabilities' archived cards shown
  sel: null,
  find: false, // search mode (search.js): History with a field in its top bar
  open: "", // the entry whose row is opened in place (txOpenView), one at a time
};
/* Home (V) and History (HP) each have their own period: {period:"day"|"range"|"month"|"year", anchor, rs, re}; History
   alone also has "all" (all time, its default), which Home never takes. Only Home steps (‹ ›, swipes); History's
   period is picked in the dialog */
const HP = /** @type {any} */ ({});
const histAllTime = () => Object.assign(HP, { period: "all", anchor: today(), rs: null, re: null });
histAllTime();
/** @param {any} [p] a period: V, HP or one like them */
function range(p = V) {
  const a = p.anchor;
  if (p.period === "all") return ["0000-01-01", "9999-12-31"];
  if (p.period === "day") return [a, a];
  if (p.period === "range") return [p.rs, p.re];
  if (p.period === "year") return [a.slice(0, 4) + "-01-01", a.slice(0, 4) + "-12-31"];
  return monthSpan(monthOf(a));
}
function periodLabel(p = V) {
  return capFirst(periodText(p));
}
function periodText(p) {
  const t = today(),
    [s, e] = range(p);
  if (p.period === "all") return T("history.allTime");
  if (p.period === "day") return dayName(p.anchor);
  if (p.period === "range") return s === e ? dayName(s) : rangeLabel(s, e);
  if (p.period === "year") return p.anchor.slice(0, 4);
  const m = monthOf(p.anchor);
  if (p === HP || m.slice(0, 4) === t.slice(0, 4)) return monthLabel(m, p === HP);
  return parseISO(m + "-01").toLocaleDateString(DATE_LOC, { month: "short", year: "numeric" });
}
function shiftPeriod(n) {
  const p = V;
  if (p.period === "day") p.anchor = addDays(p.anchor, n);
  else if (p.period === "range") {
    const len = daysBetween(p.rs, p.re) + 1;
    p.rs = addDays(p.rs, n * len);
    p.re = addDays(p.re, n * len);
    if (p.re > today()) {
      p.re = today();
      p.rs = addDays(p.re, 1 - len);
    }
    return;
  } else if (p.period === "year") p.anchor = +p.anchor.slice(0, 4) + n + "-01-01";
  else p.anchor = monthSpan(shiftMonth(monthOf(p.anchor), n))[0];
  if (p.anchor > today()) p.anchor = today();
}
const canNext = () => range(V)[1] < today();
/* what Home opens on (Settings → Region): today, this month or this year; its Today chip comes back to it */
function homePeriod() {
  V.period = S.settings.home;
  V.anchor = today();
}
const atHomePeriod = () => {
  const [s, e] = range(),
    t = today();
  return V.period === S.settings.home && s <= t && t <= e;
};
/* the date a new entry gets: the day being looked at (today when it is in view) */
function entryDate() {
  const t = today(),
    [s, e] = range(); // a day: both are that day
  return t >= s && t <= e ? t : e;
}
/* a form filled in again: its own day (d.date); one nobody touched (d.now) moves on with a night that has passed */
const draftDate = d => (d.date && (!d.now || d.date === today()) ? d.date : entryDate());
/* A new day, at midnight with the app open or on coming back to it. Home jumps to today (a range ending on the day
   that ended moves to end today), History leaves that day's month for this one, and an open form's dates move too:
   the latest day it allows, and a new entry's untouched "today". Widget and reminders follow; with a sheet open,
   Home redraws once it closes. */
let lastDay = today(),
  dayPending = false;
function catchUpToday() {
  const t = today(),
    was = lastDay;
  if (t === was) return;
  lastDay = t;
  if (V.period !== "range") V.anchor = t;
  else if (V.re === was) {
    V.rs = addDays(V.rs, daysBetween(was, t));
    V.re = t;
  }
  /* History likewise (all time stays): its year, its month, its day, or a range that ended today */
  if (HP.period === "year" && HP.anchor.slice(0, 4) === was.slice(0, 4)) HP.anchor = t;
  else if (HP.period === "month" && monthOf(HP.anchor) === monthOf(was)) HP.anchor = t;
  else if (HP.period === "day" && HP.anchor === was) HP.anchor = t;
  else if (HP.period === "range" && HP.re === was) {
    HP.rs = addDays(HP.rs, daysBetween(was, t));
    HP.re = t;
  }
  document.querySelectorAll(".datefld").forEach((/** @type {HTMLElement} */ el) => {
    if (el.dataset.max === was) el.dataset.max = t;
    if (el.dataset.minToday) el.dataset.min = t;
    if (el.dataset.now) setDateField(el, t, true);
    else if (el.dataset.v) setDateField(el, el.dataset.v); // the same day, no longer called Today (or Tomorrow)
  });
  fixOptSync(); // an open form's fix option: "today's fix" is yesterday's now
  /* an open date or period picker: today's ring, its Today button and the first and latest days it allows */
  if (DP && $("#dp")) {
    if (DP.max === was) DP.max = t;
    if (DP.minToday) DP.min = t;
    dpRender();
  }
  if (PD && $("#pd")) pdRender();
  syncWidget();
  syncReminders();
  if ($("#sheet").innerHTML) dayPending = true;
  else render();
}
/* at each local midnight (a second past it) while Tally is open */
function armMidnight() {
  const d = new Date();
  d.setHours(24, 0, 1, 0);
  setTimeout(() => {
    catchUpToday();
    armMidnight();
  }, +d - Date.now());
}
function periodTxns() {
  const [s, e] = range();
  return S.txns.filter(t => t.date >= s && t.date <= e);
}
/* the button that opens it, in Home's bar and between Summary's ‹ ›; small: a month's dates (monthSmall) */
const periodBtn = (act, label, small) =>
  '<button class="plabel' +
  (label.length > 11 ? " long" : "") +
  (small ? " two" : "") +
  '" data-act="' +
  act +
  '" aria-haspopup="dialog"><span>' +
  esc(label) +
  (small || "") +
  "</span>" +
  ic("down") +
  "</button>";
/* period picker: Day / Range / Month / Year. yEnd: the last of the 12 years the Year tab shows (this year's page first).
   take: whoever opened it for itself (Summary, smDates) gets the date picked and p stays as it is; it has tabs of its own,
   so p.period is the only one here, and may be "week": a tap on a day, the week p.rs to p.re marked; days: those with
   something it shows (their dots, and the years not faded) */
let PD = /** @type {any} */ (null); // the period dialog while it is open
function periodDialog(p, take, days = entryDays()) {
  const ref = p.period === "range" ? p.re : p.anchor,
    now = +today().slice(0, 4),
    /* before payday in January the month is still December's: not a year whose months are all to come */
    year = Math.min(+(p.period === "year" ? ref : monthOf(ref)).slice(0, 4), +monthOf(today()).slice(0, 4));
  PD = {
    p,
    take,
    days,
    tab: p.period === "all" ? "month" : p.period,
    month: ref.slice(0, 7),
    year,
    pick: null,
  };
  PD.yEnd = now - Math.floor(Math.max(0, now - PD.year) / 12) * 12;
  $("#pop").innerHTML =
    '<div class="pop scrim" data-act="pop-bg"><div class="dialog" id="pd" role="dialog" aria-modal="true" aria-label="' +
    TH("period.title") +
    '"></div></div>';
  pdRender();
}
function pdRender() {
  keepFocus($("#pd"), drawPd);
}
const pdTabs = () =>
  '<div class="seg">' +
  ["day", "range", "month", "year"]
    .map(
      k =>
        '<button data-act="pd-tab" data-v="' +
        k +
        '" aria-pressed="' +
        (PD.tab === k) +
        '">' +
        TH("period." + k) +
        "</button>"
    )
    .join("") +
  "</div>";
function drawPd() {
  const el = $("#pd");
  if (!el) return;
  const t = today(),
    tm = monthOf(t);
  let h = PD.take ? "" : pdTabs();
  if (PD.tab === "month") {
    h +=
      '<div class="cal-h"><button class="icon" data-act="pd-year" data-v="-1" aria-label="' +
      TH("period.prevYear") +
      '">' +
      ic("left") +
      "</button><b>" +
      PD.year +
      '</b><button class="icon" data-act="pd-year" data-v="1" aria-label="' +
      TH("period.nextYear") +
      '"' +
      (PD.year >= +tm.slice(0, 4) ? " disabled" : "") +
      ">" +
      ic("right") +
      "</button></div>";
    h +=
      '<div class="mgrid' +
      (S.settings.monthStart === 1 ? "" : " two") +
      '">' +
      Array.from({ length: 12 }, (_, i) => {
        const m = PD.year + "-" + pad(i + 1),
          dates = monthDates(m),
          cls = [PD.p.period === "month" && monthOf(PD.p.anchor) === m ? "sel" : "", m === tm ? "now" : ""]
            .join(" ")
            .trim();
        return (
          '<button class="' +
          cls +
          '" data-act="pd-month" data-v="' +
          m +
          '"' +
          (dates
            ? ' aria-label="' + TH("common.labelValue", { label: capFirst(monthLabel(m)), value: dates }) + '"'
            : "") +
          (m > tm ? " disabled" : "") +
          ">" +
          esc(capFirst(new Date(PD.year, i, 1).toLocaleDateString(DATE_LOC, { month: "short" }))) +
          (dates ? "<small>" + esc(monthDates(m, true)) + "</small>" : "") +
          "</button>"
        );
      }).join("") +
      "</div>";
    /* until a month was picked once: that it can start on payday (not over Summary, which its sheet would replace) */
    if (S.settings.monthStart === 1 && !S.settings.monthTip && !PD.take)
      h += '<button class="btn text mstip" data-act="ms-open">' + TH("monthStart.tip") + "</button>";
  } else if (PD.tab === "year") {
    /* 12 years like the month grid: this one ringed, the one shown picked, years with nothing written down faded */
    const now = +t.slice(0, 4),
      used = new Set([...PD.days].map(d => +d.slice(0, 4)));
    h +=
      '<div class="cal-h"><button class="icon" data-act="pd-years" data-v="-12" aria-label="' +
      TH("period.earlierYears") +
      '">' +
      ic("left") +
      "</button><b>" +
      (PD.yEnd - 11) +
      " – " +
      PD.yEnd +
      '</b><button class="icon" data-act="pd-years" data-v="12" aria-label="' +
      TH("period.laterYears") +
      '"' +
      (PD.yEnd >= now ? " disabled" : "") +
      ">" +
      ic("right") +
      "</button></div>" +
      '<div class="mgrid">' +
      Array.from({ length: 12 }, (_, i) => {
        const y = PD.yEnd - 11 + i,
          cls = [
            PD.p.period === "year" && +PD.p.anchor.slice(0, 4) === y ? "sel" : "",
            y === now ? "now" : "",
            used.has(y) ? "" : "dim",
          ]
            .join(" ")
            .trim();
        return (
          '<button class="' +
          cls +
          '" data-act="pd-yr" data-v="' +
          y +
          '"' +
          (y > now ? " disabled" : "") +
          ">" +
          y +
          "</button>"
        );
      }).join("") +
      "</div>";
  } else
    h +=
      calendar() +
      (PD.tab === "range"
        ? '<p class="hint" id="pd-hint" style="text-align:center">' +
          (PD.pick ? TH("period.rangeEnd") : TH("period.rangeHint")) +
          "</p>"
        : "");
  h +=
    '<div class="dlg-act"><button class="btn text" data-act="pd-today">' +
    TH("day.today") +
    '</button><button class="btn text" data-act="pd-close">' +
    TH("common.cancel") +
    "</button></div>";
  el.innerHTML = h;
  el.classList.toggle("rg", PD.tab === "range"); // dragging across days: the calendar doesn't scroll
  fitCal(el);
  fitFigures(el); // its four tabs on a small phone at a large text size
}
function calendar() {
  const rg = PD.tab === "range",
    p = PD.p,
    band = (rg || PD.tab === "week") && p.period === PD.tab;
  return calGrid(PD.month, {
    act: rg ? "pd-rday" : "pd-day",
    monAct: "pd-mon",
    days: PD.days,
    max: today(),
    sel: PD.tab === "day" && p.period === "day" ? p.anchor : null,
    hs: PD.pick || (band ? p.rs : null),
    he: PD.pick || (band ? p.re : null),
  });
}
/* live range highlight while dragging, without rebuilding the dialog */
function pdPaint(s, e) {
  $("#pd")
    .querySelectorAll(".dd")
    .forEach(b => {
      const d = b.dataset.v;
      b.classList.toggle("rs", d === s);
      b.classList.toggle("re", d === e);
      b.classList.toggle("in", d > s && d < e);
    });
}
/* apply a choice from the dialog to the period it was opened for */
function setPeriod(o) {
  const { p, take } = PD;
  if (take) {
    closePop();
    take(o.anchor);
    return;
  }
  Object.assign(p, o);
  if (o.period === "month" && !S.settings.monthTip) {
    S.settings.monthTip = true;
    save();
  }
  closePop();
  if (V.sel) V.sel = new Set();
  render();
}
function applyRange(a, b) {
  let s = a < b ? a : b,
    e = a < b ? b : a;
  const t = today();
  if (e > t) e = t;
  if (s > e) s = e;
  setPeriod({ period: "range", rs: s, re: e });
}
