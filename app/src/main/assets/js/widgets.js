/*
 * widgets.js — What the home-screen widgets show. The page works everything out and sends the shell one JSON of finished
 * texts, colours and shares (syncWidget), which it keeps and draws from while Tally is closed (Widgets.java), and a small
 * picture for each account's and category's circle.
 */
"use strict";

/* The data sent. date, balance, spent, zero, said: the total in the main currency (the same number as Home's banner;
   dots while privateOut(), whatever the eye shows in Tally) and today's spending. From v 2 on also accs, each open
   account in Home's order; cats, the first spending categories on Home; out and in, this month's two rings; last (also
   each account's), the latest entries, none while privateOut(): they say where the money went; and words for the two
   days the shell names itself, as they change at midnight. */
const WIDGET_CATS = 12, // as many as the widest quick add widget holds
  WIDGET_PARTS = 25,
  WIDGET_LAST = 8; // as many as a balance widget of six rows shows
/* the currency of the total, and of the rings */
const widgetCur = () => (currencies().includes(S.settings.cur) ? S.settings.cur : currencies()[0] || S.settings.cur);
function widgetData() {
  const act = homeAccounts(),
    t = today(),
    cur = widgetCur(),
    hide = privateOut(),
    /* what a screen reader says for the dots */
    said = hide ? { said: T("privacy.hiddenLabel") } : {},
    b = balances(),
    spent = {};
  eachSpend(S.txns, x => {
    if (x.date === t) spent[x.acc] = rnd((spent[x.acc] || 0) + x.amount);
  });
  const rows = hide ? [] : histRows(S.txns).sort(byNewest);
  return {
    date: t,
    ...(act.length
      ? {
          balance: hide ? HIDE_DOTS : money(balanceIn(cur, b), cur),
          ...said,
          spent: money(spentOn(t, cur), cur),
          zero: money(0, cur),
        }
      : {}),
    v: 2,
    accs: act.map(a => ({
      id: a.id,
      name: a.name,
      bal: hide ? HIDE_DOTS : money(b[a.id], a.currency),
      ...said,
      spent: money(spent[a.id] || 0, a.currency),
      zero: money(0, a.currency),
      icon: widgetIcon(accEmb(a)),
      c: accEmb(a).c,
      last: widgetLast(rows, a.id),
    })),
    last: widgetLast(rows),
    words: { today: T("day.today"), yesterday: T("day.yesterday") },
    cats: homeCats("out")
      .slice(0, WIDGET_CATS)
      .map(c => ({ id: c.id, name: catName(c), icon: widgetIcon(c), c: c.c })),
    out: widgetRing("out", cur),
    in: widgetRing("in", cur),
  };
}
/* The latest of the rows History shows, all or one account's: what each was, how much (k: its colour) and its day. A
   transfer into the account from another currency: what arrived. */
function widgetLast(rows, id) {
  const el = document.createElement("div"),
    marks = HLW;
  HLW = null; // no search marks in a title
  const out = [];
  for (const t of rows) {
    if (out.length === WIDGET_LAST) break;
    if (id && t.account !== id && t.to !== id) continue;
    const { em, fig, cls } = txLook(t);
    el.innerHTML = txTitle(t);
    out.push({
      id: t.id,
      name: el.textContent,
      fig: id && t.to === id && arrivedOwn(t) ? money(t.toAmount, acc(id).currency) : fig,
      k: cls === "spent" ? "out" : cls === "got" ? "in" : "",
      date: t.date,
      day: dayLabel(t.date),
      icon: widgetIcon(em),
    });
  }
  HLW = marks;
  return out;
}
/* This month's ring of one kind: the parts of Home's (the categories under More together, the Charges or Extras on
   their own), the biggest first; past WIDGET_PARTS the smallest are added up in More. */
function widgetRing(kind, cur) {
  const { by, sum } = periodSums(kind, cur, { period: "month", anchor: today() }),
    parts = Object.entries(ringParts(kind, by).by)
      .filter(([, v]) => v > 0)
      .sort((x, y) => y[1] - x[1]);
  if (parts.length > WIDGET_PARTS) {
    const more = parts.find(([id]) => id === MORE),
      rest = parts.filter(p => p !== more);
    parts.splice(0, parts.length, ...rest.slice(0, WIDGET_PARTS - 1), [
      MORE,
      rest.slice(WIDGET_PARTS - 1).reduce((q, p) => q + p[1], more ? more[1] : 0),
    ]);
  }
  const name = id =>
    id === MORE
      ? T("home.more")
      : id === CHARGES
        ? T("ring.charges")
        : id === EXTRAS
          ? T("ring.extras")
          : catName(cat(id));
  return {
    m: monthOf(today()),
    start: S.settings.monthStart === "last" ? 31 : S.settings.monthStart, // for the shell (PayMonth.java)
    sum: (kind === "in" && sum > 0 ? "+\u2060" : "") + money(sum, cur, true),
    zero: money(0, cur, true),
    parts: parts.map(([id, v]) => ({
      name: name(id),
      c: sliceCol(id),
      share: Math.round((v / sum) * 1e4) / 1e4,
      fig: money(rnd(v), cur, true),
    })),
  };
}
/* The key of a circle's picture (an emblem's, emblems.js), sent to the shell first unless it has it. The key says what
   is on the picture, so a changed one is a new picture; the shell drops those its data no longer names. */
let WIDGET_ICONS = null; // the keys the shell has
const WIDGET_ICON_PX = 144;
function widgetIcon(o) {
  const c = o.c || "#7a8190",
    glyph = ICONS[o.i]
      ? o.i
      : "e" +
        [...(o.e || "•")]
          .slice(0, 8)
          .map(x => x.codePointAt(0).toString(16))
          .join("-"),
    key = (glyph + "-" + c.slice(1)).toLowerCase();
  if (!(window.Android && Android.setWidgetIcon)) return key;
  if (!WIDGET_ICONS) {
    WIDGET_ICONS = new Set();
    try {
      if (Android.widgetIcons) WIDGET_ICONS = new Set(JSON.parse(Android.widgetIcons()));
    } catch (e) {}
  }
  if (WIDGET_ICONS.has(key)) return key;
  try {
    Android.setWidgetIcon(key, widgetIconPng(o, c));
    WIDGET_ICONS.add(key);
  } catch (e) {}
  return key;
}
/* the circle drawn as emblem() does, as a PNG in base64 */
function widgetIconPng(o, c) {
  const el = document.createElement("canvas"),
    g = el.getContext("2d"),
    n = WIDGET_ICON_PX;
  el.width = el.height = n;
  g.fillStyle = c;
  g.beginPath();
  g.arc(n / 2, n / 2, n / 2, 0, TAU);
  g.fill();
  g.fillStyle = glyphOn(c);
  if (ICONS[o.i]) {
    /* a Material Symbol: a box of 960 whose y runs from -960 to 0 */
    const k = (n * 0.54) / 960;
    g.translate(n * 0.23, n * 0.77);
    g.scale(k, k);
    g.fill(new Path2D(ICONS[o.i][0]));
  } else {
    g.font = Math.round(n * 0.5) + "px sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(o.e || "•", n / 2, n * 0.54);
  }
  return el.toDataURL("image/png").split(",")[1];
}
let lastWidget = "";
function syncWidget() {
  if (!(window.Android && Android.setWidget)) return;
  const d = widgetData(),
    j = JSON.stringify(d);
  if (j === lastWidget) return;
  lastWidget = j;
  try {
    Android.setWidget(j);
    /* it has dropped the pictures this data doesn't name: one that comes back (Undo) is sent again */
    const named = new Set([...d.accs, ...d.cats, ...d.last, ...d.accs.flatMap(a => a.last)].map(x => x.icon));
    if (WIDGET_ICONS) WIDGET_ICONS.forEach(k => named.has(k) || WIDGET_ICONS.delete(k));
  } catch (e) {}
}
