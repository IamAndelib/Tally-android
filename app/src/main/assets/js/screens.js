/*
 * screens.js — The screens: render() and Home, Assets and Liabilities (History is in history.js, Settings in
 * settings.js, the entry rows they share in rows.js), the top bar, and the helpers that fit text (fitFigures,
 * fitWrapped).
 */
"use strict";

let FLIP = null;
/* Window size classes (Material 3), the same widths as the @media rules in css/app.css: below 600px (phones) the
   bottom bar and one column; from 600px a side rail; from 840px Home, Assets and Liabilities in two panes. A phone
   held sideways gets the rail and two panes too, with the ring alone on the left (body.land) */
const RAIL_AT = 600,
  PANES_AT = 840;
/* a phone held sideways: a short, wide window on a landscape screen. The screen's shape decides, not the window's,
   so the keyboard of an upright phone (which shortens the window) never switches the layout */
const phoneLand = () =>
  innerWidth > innerHeight &&
  innerHeight < 500 &&
  screen.width > screen.height &&
  Math.min(screen.width, screen.height) < 600; // a tablet's keyboard can shorten the window as much: not a phone
const twoPane = () => document.body.classList.contains("hasnav") && (innerWidth >= PANES_AT || phoneLand());
/* two panes side by side on a wide screen (one centred column if the right one is empty), else one after the other */
const panes = (left, right, cls) =>
  !twoPane()
    ? left + right
    : '<div class="panes' +
      (right ? "" : " one") +
      (cls ? " " + cls : "") +
      '"><div class="pane">' +
      left +
      "</div>" +
      (right ? '<div class="pane">' + right + "</div>" : "") +
      "</div>";
/* the ring's width: its pane on a wide screen (measured on an empty pane pair), else the column */
let RINGW = 0;
/* the screen, drawn anew; the control that had the focus gets it back (keepFocus), and the same screen keeps the row
   that was in view where it was (rowAnchor) */
let drawnScreen = "";
function render() {
  const a = V.screen === drawnScreen && !FIND_BACK ? rowAnchor($("#app")) : null, // not around search's list (findBack)
    f = V.find ? findKeep() : null, // search mode: the caret in the field comes back too
    on = document.activeElement,
    fr = /** @type {HTMLElement} */ (a && on && $("#app").contains(on) && on.closest("[data-v]"));
  DRAWAT = a ? { ids: [a.v, fr && fr.dataset.v], pane: dayDrawn("#app") } : null; // the pane: before drawScreen clears it
  try {
    keepFocus($("#app"), drawScreen);
  } finally {
    DRAWAT = null;
  }
  drawnScreen = V.screen;
  if (f) findRestore(f);
  if (a) toAnchor(a, $("#app"));
}
/* The row in the middle of the view (an entry, an account) and where it is in it, {v, top}, so toAnchor() can put it back
   there once the list is drawn anew: a day's list off screen has only an estimated height (content-visibility, .dl),
   so the same scroll position would show other rows. scroller: the sheet's panel, else the page. */
function rowAnchor(box, scroller) {
  const r = scroller ? scroller.getBoundingClientRect() : { top: 0, height: innerHeight },
    y = Math.max(r.top, 0) + Math.min(r.height, innerHeight) / 2,
    lists = box.querySelectorAll(".dl"),
    below = e => e.getBoundingClientRect().bottom >= y;
  /* the day's list at that height first (found by halves, never laying out the lists off screen), then its row; by
     position, as the screen behind a sheet just closed can't be hit-tested (inert) */
  let lo = 0,
    hi = lists.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (below(lists[mid])) hi = mid;
    else lo = mid + 1;
  }
  const rows = [...(lists.length ? lists[lo] : box).querySelectorAll(".tx[data-v]")],
    row = rows.find(below) || rows[rows.length - 1];
  return row ? { v: row.dataset.v, top: row.getBoundingClientRect().top - r.top } : null;
}
/* the rows toAnchor() holds in place, each by the function that lets it go: when the focus is scrolled to elsewhere
   (landFocus), that place no longer counts */
const HOLDS = new Set();
function toAnchor(a, box, scroller) {
  /* once the box is drawn anew (another screen, or the next render, which keeps its own row), the row is let go */
  const drawn = box.firstElementChild;
  const fix = () => {
    if (box.firstElementChild !== drawn) return stop();
    const row = box.querySelector('.tx[data-v="' + CSS.escape(a.v) + '"]'),
      d = row ? row.getBoundingClientRect().top - (scroller ? scroller.getBoundingClientRect().top : 0) - a.top : 0;
    if (Math.abs(d) < 1) return;
    if (scroller) scroller.scrollTop += d;
    else scrollBy(0, d);
  };
  fix();
  /* lists coming into view get their real height over the next frames: the row stays put then too (a ResizeObserver
     runs before the frame is painted), for the few frames that takes, or until the person touches or scrolls */
  const ro = new ResizeObserver(fix),
    stop = () => {
      HOLDS.delete(stop);
      ro.disconnect();
      ["pointerdown", "wheel", "keydown"].forEach(t => removeEventListener(t, stop, true));
    };
  box.querySelectorAll(".dl").forEach(l => ro.observe(l));
  HOLDS.add(stop);
  ["pointerdown", "wheel", "keydown"].forEach(t => addEventListener(t, stop, true));
  setTimeout(stop, 250);
}
/* A long list drawn anew on the same screen (History's, the Archived screen's, Home's pane; the entries sheet when it
   comes back) is drawn only through the chunk (HIST_CHUNK entries) holding the row in view and the row with the focus,
   plus one chunk, and never further than it was (`was`, entries drawn so far) unless those rows moved down: the place
   and the focus stay, and the rest follows as the end comes near, as on opening (histWatch, dayWatch). DRAWAT: those
   rows' ids while render() draws, and how far Home's pane was drawn (else null); drawTo(): how many of list's
   entries to draw, or 0 when neither row is in it. */
let DRAWAT = null;
function drawTo(list, ids, was) {
  const i = Math.max(-1, ...(ids || []).map(id => (id ? list.findIndex(t => t.id === id) : -1)));
  if (i < 0) return 0;
  const n = (Math.floor(i / HIST_CHUNK) + 2) * HIST_CHUNK;
  return was ? Math.min(n, Math.max(was, i + 1)) : n;
}
/* Draws a long list on until entry id's row is in it, as scrolling there would (histMore, dayMore; History's rows above
   its window too, histLess), so the focus can
   land on a row not drawn yet (landFocus): History's or the Archived screen's, or a period's day list in root (the
   entries sheet, Home's pane). The row, or null when the list doesn't list it. */
function drawThrough(root, id) {
  const sel = '.tx.en[data-v="' + CSS.escape(id) + '"]',
    app = root === $("#app"),
    hist = app && histLike(),
    key = app ? "#app" : "#sheet",
    more = hist ? ".hmore" : ".dmore",
    row = root.querySelector(sel);
  if (row || !(hist || (root === $(key) && DAYL[key]))) return row;
  const rows = hist ? (V.screen === "archive" ? archRows : listRows)(HLIST) : histRows(DAYL[key]);
  if (!rows.some(t => t.id === id)) return null;
  /* a row above History's window (histFrom): drawn back up to it */
  if (hist && root.querySelector(".hless") && HLIST.findIndex(t => t.id === id) < HSHOW.from)
    while (!root.querySelector(sel) && root.querySelector(".hless")) histLess();
  while (!root.querySelector(sel) && root.querySelector(more)) {
    if (hist) histMore();
    else dayMore(key);
  }
  return root.querySelector(sel);
}
function drawScreen() {
  const app = $("#app");
  RBC = LPC = REPC = null;
  if (V.screen !== drawnScreen || V.sel || (V.open && !entry(V.open))) V.open = ""; // an opened row: that screen, that entry
  if (!histLike()) {
    V.sel = null;
    /* leaving History forgets its filters, and ends search mode (its words and payee / amount with them); its Archived
       screen keeps them, for Back */
    if (V.find) findEnd();
    HF = histBlank();
    histUnwatch();
  }
  const tabs = ["home", "plan", "assets", "liabs"].includes(V.screen) && S.accounts.length > 0; // archived ones too
  const land = phoneLand();
  document.body.classList.toggle("hasnav", tabs);
  document.body.classList.toggle("land", land);
  document.body.classList.toggle("rail", innerWidth >= RAIL_AT || land);
  document.body.classList.toggle("wide", twoPane());
  RINGW = 0;
  if (twoPane() && V.screen === "home") {
    app.innerHTML =
      '<div class="panes' + (land ? " home" : "") + '"><div class="pane"></div><div class="pane"></div></div>';
    const pw = app.querySelector(".pane").clientWidth;
    /* sideways phone: the ring alone fills the height under the app bar. Tablet: short enough that the buttons below
       it stay on screen (screen height, not the window's: the keyboard of a sheet just saved must not shrink it) */
    RINGW = land
      ? Math.max(240, Math.min(pw, innerHeight - 12))
      : Math.max(300, Math.min(pw, ((screen && screen.availHeight) || innerHeight) - 400));
  }
  if (V.screen === "history") {
    app.innerHTML = historyView();
    histWatch();
  } else if (V.screen === "archive") {
    app.innerHTML = archiveView();
    histWatch();
  } else if (V.screen === "assets") app.innerHTML = assetsView();
  else if (V.screen === "liabs") app.innerHTML = liabsView();
  else if (V.screen === "plan") app.innerHTML = planView();
  else if (V.screen === "settings") {
    app.innerHTML = settingsView();
    fitWeekSeg();
  } else app.innerHTML = homeView();
  dayWatch("#app"); // Home's pane: its period's rows past the first chunk
  fitFigures(app);
  histCenter(app);
  histPin();
  if (document.fonts.status === "loading")
    document.fonts.ready.then(() => {
      fitFigures(app);
      histCenter(app);
      histPinSet(); // the month headings' height in the web font
    });
  $("#nav").innerHTML = tabs
    ? '<div class="in">' +
      [
        ["home", "home"],
        ["plan", "event"],
        ["assets", "wallet"],
        ["liabs", "card"],
      ]
        .map(
          ([k, i]) =>
            '<button data-act="tab" data-v="' +
            k +
            '"' +
            (V.screen === k ? ' aria-current="page"' : "") +
            '><span class="ind">' +
            (FLIP === k ? ic(i).replace('class="ic"', 'class="ic flip"') : ic(i)) +
            "</span>" +
            TH("nav." + k) +
            "</button>"
        )
        .join("") +
      "</div>"
    : "";
  FLIP = null;
}
/* a screen's top bar with ← (back: its action) and the title (plain text), then any buttons (more: HTML) */
function subBar(title, back = "home", more = "") {
  return (
    '<header class="appbar"><button class="icon" data-act="' +
    back +
    '" aria-label="' +
    TH("common.back") +
    '">' +
    ic("back") +
    "</button><h1>" +
    esc(title) +
    "</h1>" +
    more +
    "</header>"
  );
}
function homeView() {
  const act = homeAccounts();
  /* every account archived: not a new notebook, so a way back to them */
  if (!act.length && S.accounts.length)
    return (
      tabBar("Tally") +
      '<div class="welcome"><div class="big">🗄️</div><h2>' +
      TH("home.allArchived") +
      "</h2><p>" +
      TH("home.allArchivedHint") +
      '</p><button class="btn tonal" data-act="show-arch">' +
      TH("home.showArchived") +
      "</button>" +
      '<div class="gap"></div><button class="btn" data-act="acc-form">' +
      ic("add") +
      TH("home.addAccount") +
      "</button></div>"
    );
  if (!act.length) {
    return (
      '<header class="appbar"><h1>Tally</h1>' +
      settingsBtn() +
      "</header>" + // a new notebook: only Settings is of use
      '<div class="welcome"><div class="big">📒</div><h2>' +
      TH("welcome.title") +
      "</h2><p>" +
      TH("welcome.body") +
      '</p><button class="fieldbtn" data-act="pick-maincur" aria-label="' +
      TH("common.labelValue", {
        label: T("common.currency"),
        value: S.settings.cur ? curLabel(S.settings.cur) : T("welcome.notChosen"),
      }) +
      '"><span>' +
      esc(S.settings.cur ? curLabel(S.settings.cur) : T("welcome.chooseCur")) +
      "</span>" +
      ic("down") +
      '</button><button class="btn" data-act="acc-form">' +
      ic("add") +
      TH("welcome.addFirst") +
      "</button></div>"
    );
  }
  const b = balances(),
    cur = viewCur();
  let h =
    '<header class="appbar"><div class="pnav"><button class="icon" data-act="prev" aria-label="' +
    TH("common.previous") +
    '">' +
    ic("left") +
    "</button>" +
    '<button class="plabel' +
    (periodLabel().length > 11 ? " long" : "") +
    '" data-act="period-open" aria-haspopup="dialog"><span>' +
    esc(periodLabel()) +
    "</span>" +
    ic("down") +
    "</button>" +
    '<button class="icon" data-act="next" aria-label="' +
    TH("common.next") +
    '"' +
    (canNext() ? "" : " disabled") +
    ">" +
    ic("right") +
    "</button></div>" +
    topIcons(true) +
    "</header>";

  const wide = twoPane();
  let side = "";
  if (checkDue()) side = checkCard(b, cur);
  else if (wide)
    side =
      '<div class="sec">' +
      TH("home.accounts") +
      "</div>" +
      zoneList("home", act.map(a => accRow(a, b)).join("")) +
      '<button class="btn text" data-act="acc-form" style="margin-top:4px">' +
      ic("add") +
      TH("account.add") +
      "</button>";
  else
    side =
      '<div class="strip">' +
      act
        .map(
          a =>
            '<button class="acc" data-act="acc-open" data-v="' +
            a.id +
            '"><span class="n">' +
            emblem(accEmb(a), "sm") +
            '<span dir="auto">' +
            esc(a.name) +
            '</span></span><span class="b">' +
            figHTML(money(b[a.id], a.currency)) +
            "</span></button>"
        )
        .join("") +
      '<button class="acc add" data-act="acc-form" aria-label="' +
      TH("account.add") +
      '">' +
      ic("add") +
      "</button></div>";
  side += planLine(); // something due today or tomorrow: one line, to Plan
  /* one column: the balances (or the balance card) above the ring; two panes: beside it, with the period's entries */
  if (!wide) h += side;
  else {
    const list = periodTxns().sort(byNewest);
    side +=
      '<div class="sec">' +
      esc(periodLabel()) +
      "</div>" +
      dayList(list, "#app", DRAWAT ? drawTo(list, DRAWAT.ids, DRAWAT.pane) : 0);
  }
  const top = h;
  h = "";

  /* the period's spending by part (a category, or CHARGES) and what was received, by the counting rule */
  const [ps, pe] = range();
  let spent = 0;
  const by = {};
  spendItems(cur).forEach(x => {
    if (x.date < ps || x.date > pe) return;
    spent += x.amount;
    by[x.cat] = (by[x.cat] || 0) + x.amount;
  });
  spent = rnd(spent);
  const got = gotIn(cur, ps, pe);
  const ring = ringHTML(outCats(), { mode: "home", by, spent, got, cur });

  const n = histRows(periodTxns()).length; // a fee is part of its entry
  if (!atHomePeriod()) {
    const back = S.settings.home === "day" ? T("day.today") : T("settings.opens." + S.settings.home);
    h +=
      '<div class="todayrow"><button class="todaychip" data-act="go-today" aria-label="' +
      esc(S.settings.home === "day" ? T("home.backToday") : back) +
      '">' +
      ic("reset") +
      esc(back) +
      "</button></div>";
  }
  h += balBar(b, n);
  h +=
    '<div class="fabs"><button class="fab minus" data-act="add-out" aria-label="' +
    TH("home.addOut") +
    '">' +
    ic("remove") +
    "</button>" +
    '<button class="fab xfer" data-act="tr-new" aria-label="' +
    TH("home.transferLabel") +
    '">' +
    ic("swap") +
    "<span>" +
    TH("home.transfer") +
    "</span></button>" +
    '<button class="fab plus" data-act="add-in" aria-label="' +
    TH("home.addIn") +
    '">' +
    ic("add") +
    "</button></div>";
  h +=
    '<div class="loanbtns"><button class="fbtn loan" data-act="loan-new" data-v="borrow">' +
    emblem(LOAN_EMB.borrow) +
    TH("home.loan") +
    '</button><button class="fbtn lend" data-act="loan-new" data-v="lend">' +
    emblem(LOAN_EMB.lend) +
    TH("home.lend") +
    "</button></div>";
  /* one column: ring, then the buttons; tablet: ring and buttons | the rest; sideways phone: the ring, the full height
     of the screen | the app bar, buttons and the rest, the ring staying in view while the right side scrolls */
  if (!wide) return top + ring + h;
  return document.body.classList.contains("land") ? panes(ring, top + h + side, "home") : top + panes(ring + h, side);
}
/* the Home balance card: from the Balance check time on, while that reminder is on, until confirmed today; opened from
   its notification (checkAsked = that day), it shows whatever the time */
let checkAsked = "";
function checkDue() {
  const r = S.settings.remind;
  if (S.settings.lastCheck === today()) return false;
  if (checkAsked === today()) return true;
  if (!r.check) return false;
  const d = new Date(),
    [h, m] = r.checkTime.split(":").map(Number);
  return d.getHours() * 60 + d.getMinutes() >= h * 60 + m;
}
function checkCard(b, cur) {
  const hr = new Date().getHours();
  const hello = T(hr < 12 ? "home.morning" : hr < 18 ? "home.afternoon" : "home.evening");
  const y = addDays(today(), -1);
  const ySpent = spentOn(y, cur);
  return (
    '<section class="check"><h2>' +
    esc(hello) +
    "</h2><p>" +
    TH("home.checkQ") +
    (ySpent ? " " + TH("home.checkYesterday", { amount: money(ySpent, cur) }) : "") +
    "</p>" +
    activeAccounts()
      .map(
        a =>
          '<button class="ckrow" data-act="acc-open" data-v="' +
          a.id +
          '"><span class="ckn">' +
          emblem(accEmb(a), "sm") +
          '<span class="nm" dir="auto">' +
          esc(a.name) +
          '</span></span><span class="ckv"><b>' +
          figHTML(money(b[a.id], a.currency)) +
          '</b><span class="fx">' +
          TH("home.fix") +
          "</span></span></button>"
      )
      .join("") +
    '<button class="btn" data-act="check-ok">' +
    ic("check") +
    TH("home.allMatch") +
    "</button></section>"
  );
}
/* Search (on every tab: Home, Assets, Liabilities), History + Settings, always one tap away in the top bar. While
   Hide balances is on, the eye takes their room and History and Settings move into the ⋮ menu (moreMenu): the bar
   needs no more room than without it (docs/specs/plan-limits-cards.md §6.1; 22-layout.js checks the period's ‹ ›) */
const searchBtn = () =>
  '<button class="icon" data-act="search-open" aria-label="' + TH("search.title") + '">' + ic("search") + "</button>";
const settingsBtn = () =>
  '<button class="icon" data-act="go" data-v="settings" aria-label="' +
  TH("settings.title") +
  '">' +
  ic("settings") +
  "</button>";
/* the eye shows what it does: an eye to show the balances, a crossed eye to hide them again */
const eyeBtn = () =>
  S.settings.hide
    ? '<button class="icon" data-act="eye" aria-label="' +
      TH(SHOW_HIDDEN ? "privacy.hideAgain" : "privacy.show") +
      '">' +
      ic(SHOW_HIDDEN ? "eyeOff" : "eye") +
      "</button>"
    : "";
const topIcons = search =>
  S.settings.hide
    ? eyeBtn() +
      (search ? searchBtn() : "") +
      '<button class="icon" data-act="more" aria-haspopup="dialog" aria-label="' +
      TH("privacy.more") +
      '">' +
      ic("more") +
      "</button>"
    : (search ? searchBtn() : "") +
      '<button class="icon" data-act="go" data-v="history" aria-label="' +
      TH("common.history") +
      '">' +
      ic("history") +
      "</button>" +
      settingsBtn();
/* the ⋮ menu: History and Settings, under the button (or above it, without room below) */
function moreMenu(btn) {
  const item = (v, icon, key) =>
    '<button class="hmi" data-act="go" data-v="' + v + '">' + ic(icon) + "<span>" + TH(key) + "</span></button>";
  $("#pop").innerHTML =
    '<div class="pop" data-act="pop-bg"><div class="hmenu" role="dialog" aria-modal="true" aria-label="' +
    TH("privacy.more") +
    '">' +
    item("history", "history", "common.history") +
    item("settings", "settings", "settings.title") +
    "</div></div>";
  placeMenu($("#pop .hmenu"), btn);
}
function tabBar(title, search) {
  return '<header class="appbar"><h1>' + esc(title) + "</h1>" + topIcons(search) + "</header>";
}
function perCur(add) {
  const m = {};
  add((c, v) => {
    m[c] = rnd((m[c] || 0) + v);
  });
  return m;
}
/* Text wraps rather than shrinks or loses letters (a label, a name, a tile, a tab); only a figure too wide for its
   place (a long balance at a large text size on a small phone) is set smaller, a tenth at a time down to 60%: the
   summary cards' totals (still too wide: they wrap), a row's amount where the row can't hold it, and an opened row's
   or the loan sheet's and the entry form's fix option's figures (they never break: FIGS, fitted again when a row
   opens or the option is drawn). Also, measured
   here (again once the font has loaded): a list narrower than 20rem is tight (its rows stack, .list.tight); Home's
   period loses its ‹ › where the date doesn't fit beside them; Lend and Borrow put their icon above the word when a
   word doesn't fit beside it; a name that wrapped gets a box as wide as its longest line (fitWrapped). */
const FIGS = ".txo .bval, .txo .lpv, .txo .lhead b, .txo .rl b, .hero .lpv, .fxo .s b";
function fitFigures(root) {
  root
    .querySelectorAll(".sumcard .big[style], .tx .a[style], .hcol[style], .balbar b[style]")
    .forEach(el => el.removeAttribute("style"));
  root.querySelectorAll(FIGS).forEach(el => (el.style.fontSize = ""));
  root.querySelectorAll(".tx.en.stacked").forEach(el => el.classList.remove("stacked")); // measured side by side again
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  /* a list under 20rem is tight; one already set in from the side (data-tight: Summary's opened part) at its own width */
  root
    .querySelectorAll(".list")
    .forEach(l => l.classList.toggle("tight", l.clientWidth > 0 && l.clientWidth < (+l.dataset.tight || 20) * rem));
  root.querySelectorAll(".pnav").forEach(p => {
    p.classList.remove("noarr");
    const l = p.querySelector(".plabel > span");
    if (l && l.scrollWidth > l.clientWidth + 1) p.classList.add("noarr");
  });
  root.querySelectorAll(".loanbtns").forEach(r => {
    r.classList.remove("stack");
    if ([...r.children].some(b => b.scrollWidth > b.clientWidth + 1)) r.classList.add("stack");
  });
  fitWrapped(root, ".acc .n > span:last-child, .chip .chn");
  /* tabs too wide for one row together (a sideways phone's narrow dialog, a large text size): two rows of two */
  root.querySelectorAll(".seg").forEach(g => {
    g.classList.remove("two");
    if (g.children.length === 4 && g.scrollWidth > g.clientWidth + 1) g.classList.add("two");
  });
  const shrink = (el, over) => {
    if (!over()) return;
    const f = parseFloat(getComputedStyle(el).fontSize);
    for (let k = 0.9; k > 0.55 && over(); k -= 0.1) el.style.fontSize = f * k + "px";
  };
  root.querySelectorAll(".sumcard .big").forEach(el => {
    const over = () => el.scrollWidth > el.clientWidth + 1;
    shrink(el, over);
    if (over()) el.style.overflowWrap = "anywhere";
  });
  /* an opened row's figures, and the chips under the loan sheet's figure: one word each, set smaller where the figure
     is wider than its box (or pushes its line past the edge), never broken or cut */
  const over = el => el.scrollWidth > el.clientWidth + 1;
  root.querySelectorAll(FIGS).forEach(el => shrink(el, () => over(el) || over(el.parentElement)));
  /* a month's or day's figures (History's heading column): the whole column is set smaller, never cut */
  root.querySelectorAll(".hcol").forEach(el => shrink(el, () => el.scrollWidth > el.clientWidth + 1));
  /* Home's account chips fade at the edge the row still scrolls toward (not at its end, nor when it all fits) */
  root.querySelectorAll(".strip").forEach(el => {
    if (!el.fadeOn) {
      el.fadeOn = true;
      el.addEventListener("scroll", () => fadeStrip(el), { passive: true });
    }
    fadeStrip(el);
  });
  /* Home's balance bar: its figures (together, to stay in their column) a tenth smaller at a time down to 60%, never cut */
  root.querySelectorAll(".balbar .bt").forEach(el => {
    const bs = el.querySelectorAll("b"),
      f = parseFloat(getComputedStyle(bs[0]).fontSize);
    for (let k = 0.9; k > 0.55 && el.scrollWidth > el.clientWidth + 1; k -= 0.1)
      bs.forEach(x => (x.style.fontSize = f * k + "px"));
  });
  /* rows, given by their amounts: an entry's row in a list that isn't tight whose title the amount beside it cuts
     (clamped, measured side by side) stacks as a tight list's rows do (.stacked: the title whole, the amount under it);
     then a figure the row can't hold is set smaller. All read before any is changed. A day's list far off screen isn't
     laid out (content-visibility, .dl): its rows are fitted as they come near */
  const fitRows = as => {
    as.filter(el => {
      const row = el.closest(".tx.en"),
        d = row && !row.closest(".tight") && row.querySelector(".d");
      return d && d.scrollHeight > d.clientHeight + 1;
    }).forEach(el => el.closest(".tx").classList.add("stacked"));
    as.forEach(el => {
      const row = el.closest(".tx");
      shrink(el, () => row.scrollWidth > row.clientWidth + 1);
    });
  };
  if (root.fitIO) root.fitIO.disconnect();
  root.querySelectorAll("[data-far]").forEach(l => delete l.dataset.far); // a second pass: near now is fitted now
  const far = [...root.querySelectorAll(".dl")].filter(l => {
    const r = l.getBoundingClientRect();
    return r.top > innerHeight + 800 || r.bottom < -800;
  });
  if (far.length) {
    const io = (root.fitIO = new IntersectionObserver(
      es =>
        es.forEach(e => {
          if (!e.isIntersecting) return;
          io.unobserve(e.target);
          fitRows([...e.target.querySelectorAll(".tx .a")]);
        }),
      { root: root.querySelector(".p"), rootMargin: "800px 0px" } // a sheet scrolls its panel, the screen the page
    ));
    far.forEach(l => {
      l.dataset.far = "1";
      io.observe(l);
    });
  }
  fitRows([...root.querySelectorAll(".tx .a")].filter(el => !el.closest("[data-far]")));
  /* ring names are whole or left out (ringHTML measures them): should one still not fit its line as laid out (the web
     font arriving after the ring was drawn), the ring shows none */
  root.querySelectorAll(".ring").forEach(ring => {
    const cn = [...ring.querySelectorAll(".rt .cn")];
    cn.forEach(el => (el.hidden = false));
    if (cn.some(el => el.scrollWidth > el.clientWidth + 1)) cn.forEach(el => (el.hidden = true));
  });
  fitChargeLabel(root); // after the names, which it must stay clear of
}
function fadeStrip(el) {
  el.classList.toggle(
    "fade",
    el.scrollWidth > el.clientWidth + 1 && Math.abs(el.scrollLeft) + el.clientWidth < el.scrollWidth - 2
  );
}
/* A box sizes a wrapped text to the room it had, not to the text: a chip whose name took two lines would keep empty
   space beside its shorter line. These get the width of their longest line instead. */
function fitWrapped(root, sel) {
  root.querySelectorAll(sel).forEach(el => {
    el.style.width = "";
    const r = document.createRange();
    r.selectNodeContents(el);
    const lines = new Map();
    for (const q of r.getClientRects()) {
      if (!q.width) continue;
      const k = Math.round(q.top / 4),
        l = lines.get(k);
      lines.set(k, l ? [Math.min(l[0], q.left), Math.max(l[1], q.right)] : [q.left, q.right]);
    }
    if (lines.size < 2) return;
    el.style.width = Math.ceil(Math.max(...[...lines.values()].map(l => l[1] - l[0]))) + 1 + "px";
  });
}
/* a summary card's figures, a line per currency; hidden, one line of dots (how many currencies is not said either) */
const curLines = m =>
  hidden()
    ? '<div class="big">' + figHTML("") + "</div>"
    : Object.keys(m).length
      ? Object.entries(m)
          .sort((a, b) => mainFirst(a[0], b[0]))
          .map(([c, v]) => '<div class="big">' + esc(money(v, c)) + "</div>")
          .join("")
      : '<div class="big">' + esc(money(0, S.settings.cur)) + "</div>";
function netWorth() {
  const b = balances();
  return perCur(add => {
    activeAccounts().forEach(a => add(a.currency, b[a.id]));
    S.assets.forEach(x => add(x.currency, x.value));
    S.loans.forEach(l => {
      const i = loanInfo(l);
      if (i.open) add(i.cur, l.kind === "lend" ? i.left : -i.left);
    });
  });
}
function accRow(a, b) {
  return (
    '<button class="tx stk' +
    (FX.row === a.id ? " flash" : "") +
    '" data-act="acc-open" data-v="' +
    a.id +
    '" data-drag="acc:' +
    a.id +
    '">' +
    emblem(accEmb(a), "em") +
    '<span class="mid"><div class="d" dir="auto">' +
    esc(a.name) +
    '</div><div class="s">' +
    esc(typeName(a.type) + " · " + a.currency) +
    '</div></span><span class="a">' +
    figHTML(money(b[a.id], a.currency)) +
    (a.archived ? '<small><span class="st">' + TH("account.archivedSt") + "</span></small>" : "") +
    "</span></button>"
  );
}
/* drag targets: a list with data-zone, or (when that list is empty or collapsed) a drop box that only shows while
   dragging; icon: its icon's markup */
const dropBox = (z, label, icon) =>
  '<div class="dropbox" data-zone="' + z + '">' + (icon || "") + esc(label) + "</div>";
const zoneList = (z, rows) => '<div class="list" data-src="' + z + '">' + rows + "</div>";
const dragTip = () =>
  S.settings.dragTip ? "" : '<p class="hint" style="margin:8px 4px 0">' + TH("assets.dragTip") + "</p>";
function assetsView() {
  const b = balances();
  let h = "";
  h += '<div class="sumcard soft"><div class="t">' + TH("assets.netWorth") + "</div>" + curLines(netWorth()) + "</div>";
  const accs = activeAccounts().filter(a => a.type !== "card"),
    arch = S.accounts.filter(a => a.archived);
  h +=
    '<div class="sec">' +
    TH("home.accounts") +
    "</div>" +
    (accs.length
      ? zoneList("acc", accs.map(a => accRow(a, b)).join(""))
      : '<div class="empty">' + TH("assets.noAccounts") + "</div>") +
    dropBox("acc", T("assets.dropShow"), icUnarchive()) +
    '<button class="btn text" data-act="acc-form" style="margin-top:4px">' +
    ic("add") +
    TH("account.add") +
    "</button>";
  if (arch.length)
    h +=
      '<button class="btn text" data-act="toggle-arch">' +
      TH(V.showArchived ? "assets.hideArchived" : "assets.showArchived", { count: arch.length }) +
      "</button>";
  h +=
    dropBox("arch", T("assets.dropArchive"), icArchive()) +
    (arch.length && V.showArchived ? zoneList("arch", arch.map(a => accRow(a, b)).join("")) + dragTip() : "");
  const left = h; // two panes: net worth and accounts | what you're owed and other assets
  h = loanSection("lend", T("assets.owedToYou"), T("assets.owedHint"), T("assets.lendBtn"));
  h +=
    '<div class="sec">' +
    TH("assets.other") +
    "</div>" +
    (S.assets.length
      ? '<div class="list" data-src="assets">' +
        S.assets
          .map(
            x =>
              '<button class="tx stk" data-act="asset-edit" data-v="' +
              x.id +
              '" data-drag="asset:' +
              x.id +
              '">' +
              emblem(x, "em") +
              '<span class="mid"><div class="d" dir="auto">' +
              esc(x.name) +
              '</div></span><span class="a">' +
              figHTML(money(x.value, x.currency)) +
              "</span></button>"
          )
          .join("") +
        "</div>"
      : '<p class="hint" style="margin:0 4px">' + TH("assets.otherHint") + "</p>") +
    '<button class="btn text" data-act="asset-edit" style="margin-top:4px">' +
    ic("add") +
    TH("asset.add") +
    "</button>";
  return tabBar(T("nav.assets"), true) + panes(left, h);
}
/* one kind of loan on Assets (lend) or Liabilities (borrow): the open ones (or a hint) and a button for a new one, then
   the cleared ones behind "Show cleared"; open and cleared are drop zones, to drag a loan between them */
function loanSection(kind, title, none, add) {
  const mine = S.loans.filter(l => l.kind === kind).map(l => [l, loanInfo(l)]),
    open = mine.filter(x => x[1].open),
    done = mine.filter(x => !x[1].open);
  let h =
    '<div class="sec">' +
    esc(title) +
    "</div>" +
    (open.length
      ? zoneList(kind + "-open", open.map(([l, i]) => loanRow(l, i)).join(""))
      : '<p class="hint" style="margin:0 4px">' + esc(none) + "</p>") +
    dropBox(kind + "-open", T("loans.dropActive"), ic("reset")) +
    '<button class="btn text" data-act="loan-new" data-v="' +
    kind +
    '" style="margin-top:4px">' +
    ic("add") +
    esc(add) +
    "</button>" +
    dropBox(kind + "-done", T("loans.dropCleared"), ic("check"));
  if (done.length) {
    h +=
      '<button class="btn text" data-act="toggle-cleared">' +
      TH(V.showCleared ? "loans.hideCleared" : "loans.showCleared", { count: done.length }) +
      "</button>";
    if (V.showCleared) h += zoneList(kind + "-done", done.map(([l, i]) => loanRow(l, i)).join("")) + dragTip();
  }
  return h;
}
function liabsView() {
  const b = balances();
  let h = "";
  const open = S.loans
    .filter(l => l.kind === "borrow")
    .map(loanInfo)
    .filter(i => i.open);
  const cards = activeAccounts().filter(a => a.type === "card");
  const owed = perCur(add => {
    open.forEach(i => add(i.cur, i.left));
    cards.forEach(a => {
      if (b[a.id] < 0) add(a.currency, -b[a.id]);
    });
  });
  h += '<div class="sumcard soft"><div class="t">' + TH("liabs.owe") + "</div>" + curLines(owed) + "</div>";
  h += loanSection("borrow", T("liabs.loans"), T("liabs.loansHint"), T("liabs.borrowBtn"));
  /* two panes: what you owe and the loans | credit cards */
  const right = cards.length
    ? '<div class="sec">' + TH("liabs.cards") + "</div>" + zoneList("cards", cards.map(a => accRow(a, b)).join(""))
    : "";
  return tabBar(T("nav.liabs"), true) + panes(h, right);
}
/* Home's balance bar: what a tap opens ("4 entries ›") on the left, the totals on the right: with one currency "Total in
   USD" over the figure, with several one "Total", then a line each (its code in one column, the figures right-aligned in
   the other): the notebook's currency first, the others by code. The ring's ⇄ only changes the ring. A screen reader
   gets one sentence. */
function balBar(b, n) {
  const cs = currencies().sort(mainFirst),
    say = cs.map(c => hideFig(money(balanceIn(c, b), c))),
    one = cs.length < 2,
    cap = one ? T("home.totalIn", { cur: cs[0] }) : T("home.total"),
    entries = T("home.entries", { count: n }),
    line = (c, i) =>
      '<span class="bcl">' +
      (one ? "" : '<span class="bcc">' + (say[i].includes(c) ? "" : esc(c)) + "</span>") +
      "<b>" +
      esc(say[i]) +
      "</b></span>";
  return (
    '<button class="balbar" data-act="entries" aria-label="' +
    esc(
      T("home.barSay", {
        entries,
        total: T("common.labelValue", { label: cap, value: hideLabel(say.join(", ")) }),
      })
    ) +
    '"><span class="l" aria-hidden="true">' +
    esc(entries) +
    ic("right") +
    '</span><span class="bt' +
    (one ? " one" : "") +
    '" aria-hidden="true"><span class="bcap">' +
    esc(cap) +
    "</span>" +
    cs.map(line).join("") +
    "</span></button>"
  );
}
