/*
 * homecats.js — Which categories are on Home and which are under "More" (#69): the ring's More tile, which sums the
 * ones off Home, the entry form's two pages, and the sheets that choose what is on Home (Settings and the first use)
 * and inside More (Settings).
 * What is stored, and the rules, are in state.js (homeCats).
 */
"use strict";

/* the More tile's id: never a category's, as ids hold no underscore (migrate()'s sid) */
const MORE = "__more",
  MORE_C = "#706050"; // a stone grey no category starts with, apart from the charges' grey beside it too
const moreTile = kind => ({ id: MORE, name: T("home.more"), e: "", i: "more_horiz", c: MORE_C, kind });
/* Home's categories of one kind with the More tile, when there is any under it (always: Settings', where a tap on it opens
   Inside More), in its own place among them: settings.moreAt[kind] is how many come before it; last without one, or
   past the end */
function ringCats(kind, always) {
  const cats = homeCats(kind),
    at = (S.settings.moreAt || {})[kind];
  if (always || moreCats(kind).length) cats.splice(at == null ? cats.length : at, 0, moreTile(kind));
  return cats;
}
/* the order Settings' ring or grid was left in: the categories', and More's place */
function keepTiles(kind, ids, moved) {
  /* an offered one (rareFor) has no place to keep: the one moved, and those now before one that has, are taken, hidden */
  const last = ids.reduce((at, id, i) => (id === moved || S.cats.some(c => c.id === id) ? i : at), -1);
  S.cats.push(
    ...ids
      .slice(0, last + 1)
      .map(offeredCat)
      .filter(Boolean)
  );
  S.cats = keepOrder(S.cats, ids);
  const at = ids.indexOf(MORE);
  if (at < 0) return; // the grid of the ones under it
  const m = { ...S.settings.moreAt };
  if (at < ids.length - 1) m[kind] = at;
  else delete m[kind];
  if (Object.keys(m).length) S.settings.moreAt = m;
  else delete S.settings.moreAt;
}
/* what was spent, or received, in Home's period (or p, one like it) in one currency: by part (a category, or CHARGES or EXTRAS), and in all,
   by the counting rule */
/** @param {{period: string, anchor: string, rs?: any, re?: any}} [p] */
function periodSums(kind, cur, p = V) {
  const [s, e] = range(p),
    by = {};
  let sum = 0;
  (kind === "in" ? receivedItems(cur) : spendItems(cur)).forEach(x => {
    if (x.date < s || x.date > e) return;
    sum += x.amount;
    by[x.cat] = (by[x.cat] || 0) + x.amount;
  });
  return { by, sum: rnd(sum) };
}
/* the share of each one under More, as the ring's tiles say theirs; none for one with nothing in Home's period */
function moreShares(kind) {
  const { by, sum } = periodSums(kind, viewCur());
  return Object.fromEntries(
    moreCats(kind)
      .filter(c => by[c.id])
      .map(c => [c.id, shareText(by[c.id], sum)])
  );
}
/* what Home's ring of one kind shows, from the period's sums by category: ringCats, and in More its categories' sums added up in it (a hidden category's stays a slice of its own) */
function ringParts(kind, by) {
  const cats = ringCats(kind),
    more = moreCats(kind);
  if (!more.length) return { cats, by };
  const sums = { ...by };
  let sum = 0;
  more.forEach(c => {
    sum += sums[c.id] || 0;
    delete sums[c.id];
  });
  if (sum) sums[MORE] = rnd(sum);
  return { cats, by: sums };
}
/* The entry form's categories come on two pages, "home" and "more": Home's first, then a More tile that says how many
   there are; the others after Back, the way to the first (Android's Back does the same: catPageBack). Each ends in Add. With nothing under More there is one page. The
   picked category (sel) opens the page it is on; one on neither (hidden, or a charge's whose entry is gone) is listed
   on the first. */
const catPageOf = (kind, sel) => (moreCats(kind).some(c => c.id === sel) ? "more" : "home");
function catPageHTML(kind, sel, page) {
  const more = moreCats(kind),
    list = page === "more" && more.length ? more : homeCats(kind),
    odd = sel && list !== more && !shownCats(kind).some(c => c.id === sel) ? [cat(sel)] : [];
  const turn = (to, cls, label, circle, name) =>
    '<button class="cat' +
    cls +
    '" data-act="f-catpage" data-v="' +
    to +
    '" aria-label="' +
    label +
    '">' +
    circle +
    '<span class="cn">' +
    name +
    "</span></button>";
  return (
    (list === more
      ? turn("home", " tile-back", TH("common.back"), '<span class="ci">' + ic("back") + "</span>", TH("common.back"))
      : "") +
    catBtns(list.concat(odd), sel, list === more && F.shares) +
    (list !== more && more.length
      ? turn(
          "more",
          "",
          TH("home.moreLabel", { count: more.length }),
          emblem({ i: "more_horiz", c: MORE_C }, "ci"),
          TH("home.moreCount", { count: more.length })
        )
      : "") +
    addTile("f-cat-new", "")
  );
}
/* the form's other page, drawn in place; go: the focus lands on its first category */
function catPage(page, go) {
  const g = $("#f-catgrid");
  F.page = page;
  g.innerHTML = catPageHTML(F.type === "income" ? "in" : "out", F.cat, page);
  if (go) g.querySelector('[data-act="f-cat"]').focus({ preventScroll: true });
}
/* Android's Back with the More page open: the first page, before a second Back closes the form */
function catPageBack() {
  const g = $("#sheet #f-catgrid");
  if (!g || g.hidden || F.page !== "more") return false;
  catPage("home", true);
  return true;
}
/* Which categories of one kind are on Home: all of them as a grid, Home's ticked; nothing changes before Done. o.on: the
   ticks so far, when Add (a new category) comes back to it. Settings' For Home; o.step (1 or 2): the first use's,
   with a ring that shows Home as ticked. */
const pickTile = (act, c, on) =>
  '<button class="cat" data-act="' +
  act +
  '" data-v="' +
  esc(c.id) +
  '" aria-pressed="' +
  on +
  '">' +
  emblem(c, "ci") +
  '<span class="tk">' +
  ic("check") +
  '</span><span class="cn" dir="auto">' +
  esc(catName(c)) +
  "</span></button>";
const pickFoot = '<div class="hfs-foot"><button class="btn" data-act="home-done"></button></div>';
function homeSheet(kind, o = {}) {
  F = { kind: "homef", ck: kind, on: new Set(o.on || homeCats(kind).map(c => c.id)), step: o.step || 0 };
  openSheet(
    T(kind === "in" ? "first.in" : "first.out"),
    (F.step
      ? '<div class="lbl step" style="margin-top:0">' +
        TH("first.step", { step: F.step, total: 2 }) +
        '</div><div id="pickring" aria-hidden="true"></div>'
      : "") +
      '<p class="hint" style="margin:0 0 8px">' +
      TH(kind === "in" ? "first.inHint" : "first.outHint") +
      '</p><div class="catgrid pickgrid">' +
      shownCats(kind)
        .map(c => pickTile("home-pick", c, F.on.has(c.id)))
        .join("") +
      addTile("home-new", kind) +
      "</div>" +
      pickFoot
  );
  homeSheetSync();
}
/* the button says how many are ticked, or on the first use the ring does: wider where its circles need it (few are big,
   many small), within the sheet */
function homeSheetSync() {
  const n = F.on.size,
    b = $('#sheet [data-act="home-done"]'),
    ring = $("#pickring");
  b.innerHTML = !F.step
    ? ic("check") + TH("first.done", { count: n })
    : F.step < 2
      ? TH("common.next")
      : ic("check") + TH("common.done");
  if (!ring) return;
  const cats = shownCats(F.ck).filter(c => F.on.has(c.id));
  ring.innerHTML = ringHTML(cats, {
    mode: "pick",
    kind: F.ck,
    w: Math.min(ring.clientWidth, n < 7 || n > 16 ? 300 : 240),
  });
}
/* a tick, on or off: at least one, at most 24 */
function homePick(id, el) {
  const on = F.on.has(id);
  if (on ? F.on.size <= 1 : F.on.size >= HOME_MAX) {
    snack(on ? T("category.keepOne") : T("category.homeMax", { count: HOME_MAX }));
    return;
  }
  if (on) F.on.delete(id);
  else F.on.add(id);
  el.setAttribute("aria-pressed", String(!on));
  homeSheetSync();
}
function homeDone() {
  if (F.kind === "moref") return moreDone();
  const { ck, on, step } = F,
    same = shownCats(ck).every(c => on.has(c.id) === (c.home !== false));
  if (step) {
    /* the first use: the answer is kept at once, then the next question */
    closeSheet();
    if (!same) {
      setHome(ck, [...on]);
      commit();
    }
    if (step < 2) {
      sheetSwap = true;
      homeSheet("in", { step: 2 });
    }
    return;
  }
  closeSheet();
  if (!same) withUndo(T("common.saved"), () => setHome(ck, [...on]));
}
/* The rarer built-ins (RARE_CATS) this notebook could take: a new one starts with them, one from before 1.5.10 never got
   them. Not one it has, one it deleted (settings.goneCats), or one of the same kind it has under the same name, in
   Tally's language or in English, whatever the capitals and the spaces. */
function rareFor(kind) {
  const fold = s => srFold(s).replace(/\s+/g, " "),
    own = new Set(S.cats.filter(c => c.kind === kind).flatMap(c => [fold(c.name), fold(catName(c))])),
    gone = S.settings.goneCats || [];
  return RARE_CATS.filter(
    c =>
      c.kind === kind &&
      !gone.includes(c.id) &&
      !S.cats.some(x => x.id === c.id) &&
      !own.has(fold(c.name)) &&
      !own.has(fold(catName(c)))
  );
}
/* one of those as it is taken without a tick (edited or moved in Inside More): hidden, for under More; null once taken */
function offeredCat(id) {
  const d = RARE_CATS.find(c => c.id === id);
  return d && rareFor(d.kind).includes(d) ? { ...catCopy(d), hidden: true, home: false } : null;
}
/* Inside More, Settings' tap on the More tile: ticked ones are under More; the rest of the first part, grey, show nowhere
   (hidden, or a rarer one never taken); Home's are in a part of their own, where a tick moves one under More. Nothing
   changes before Done. Its pencil (o.edit) shows the first part to edit, move or delete instead, those without a tick
   grey too, saved at once as in Settings' ring. o.on: the ticks so far, when Add, a category's form or the pencil comes
   back to it. */
function moreSheet(kind, o = {}) {
  const home = homeCats(kind),
    off = S.cats.filter(c => c.kind === kind && !home.includes(c)).concat(rareFor(kind)),
    edit = !!o.edit && off.length > 0;
  F = { kind: "moref", ck: kind, on: new Set(o.on || moreCats(kind).map(c => c.id)), edit };
  const tiles = l => l.map(c => pickTile("more-pick", c, F.on.has(c.id))).join(""),
    hint = t => '<p class="hint" style="margin:0 0 8px">' + t + "</p>";
  openSheet(
    T("inMore.title"),
    edit
      ? hint(TH("settings.outCatsHint")) + catGrid(kind, off, addTile("home-new", kind), F.on)
      : hint(TH("inMore.hint")) +
          '<div class="catgrid pickgrid">' +
          tiles(off) +
          addTile("home-new", kind) +
          '</div><p class="hint" id="im-home" style="margin:18px 0 8px">' +
          TH("inMore.onHome") +
          '</p><div class="catgrid pickgrid inuse" role="group" aria-labelledby="im-home">' +
          tiles(home) +
          "</div>" +
          pickFoot
  );
  if (off.length)
    $("#sheet .h h2").insertAdjacentHTML(
      "afterend",
      '<button class="icon more-edit' +
        (edit ? " on" : "") +
        '" data-act="more-edit" aria-label="' +
        TH(edit ? "common.done" : "common.edit") +
        '">' +
        ic(edit ? "check" : "edit") +
        "</button>"
    );
  if (!edit) moreSync();
}
/* the pencil: editing, or back to the ticks as they were */
function moreEdit(edit) {
  moreSheet(F.ck, { on: F.on, edit });
  landFocus(['[data-act="more-edit"]']);
}
/* Android's Back while editing: the ticks, before a second Back closes the sheet */
function moreEditBack() {
  if (!F || F.kind !== "moref" || !F.edit) return false;
  moreEdit(false);
  return true;
}
/* one's form from there; saved, deleted or closed, back to it with the ticks as they were */
function moreEditCat(id) {
  const { ck, on } = F,
    back = BACKTO;
  BACKTO = {
    screen: V.screen,
    open: () => {
      if (!S.cats.some(c => c.id === id) && !offeredCat(id)) on.delete(id);
      moreSheet(ck, { on, edit: true });
      BACKTO = back;
    },
  };
  sheetSwap = true;
  catForm(id);
}
const moreSync = () =>
  ($('#sheet [data-act="home-done"]').innerHTML = ic("check") + TH("inMore.done", { count: F.on.size }));
/* a tick, on or off: at least one stays on Home */
function morePick(id, el) {
  const on = F.on.has(id);
  if (!on && homeCats(F.ck).length && homeCats(F.ck).every(c => c.id === id || F.on.has(c.id))) {
    snack(T("category.keepOne"));
    return;
  }
  if (on) F.on.delete(id);
  else F.on.add(id);
  el.setAttribute("aria-pressed", String(!on));
  moreSync();
}
function moreDone() {
  const { ck, on } = F,
    was = moreCats(ck);
  closeSheet();
  if (was.length !== on.size || !was.every(c => on.has(c.id))) withUndo(T("common.saved"), () => setMore(ck, [...on]));
}
/* exactly these under More: a rarer one taken joins the list, one that leaves More is hidden (its entries keep it), and
   Home's others stay on Home */
function setMore(kind, ids) {
  const add = rareFor(kind).filter(c => ids.includes(c.id)),
    home = homeCats(kind);
  S.cats.forEach(c => {
    if (c.kind !== kind) return;
    if (ids.includes(c.id)) {
      c.hidden = false;
      c.home = false;
    } else if (!home.includes(c)) c.hidden = true;
  });
  add.forEach(c => S.cats.push({ ...catCopy(c), hidden: false, home: false }));
  homeSettle(S.cats);
}
/* Add from either chooser: the new category's form, then back with the ticks as they were and the new one ticked, on
   Home where there is room (as txQuickAdd does for the entry form) */
function homeNew() {
  const { ck, on, step, edit } = F,
    more = F.kind === "moref",
    back = BACKTO;
  let done = false;
  const reopen = id => {
    if (done) return;
    done = true;
    sheetSwap = true;
    if (id && (more || on.size < HOME_MAX)) on.add(id);
    if (more) moreSheet(ck, { on, edit });
    else homeSheet(ck, { on, step });
    BACKTO = back;
  };
  BACKTO = { screen: V.screen, open: () => reopen() };
  sheetSwap = true;
  catForm(null, ck, reopen, more);
}
/* A new notebook, once its first account is saved: what goes on Home, spending then income. ✕ or Back keeps the usual
   set (or what the first step chose); it is asked once (settings.homeAsked). */
function firstUse() {
  sheetSwap = true;
  homeSheet("out", { step: 1 });
}
