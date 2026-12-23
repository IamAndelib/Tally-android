/*
 * homecats.js — Which categories are on Home and which are under "More" (#69): the ring's More tile, which sums the
 * ones off Home, the entry form's two pages, and the sheet that chooses what is on Home (Settings and the first use).
 * What is stored, and the rules, are in state.js (homeCats).
 */
"use strict";

/* the More tile's id: never a category's, as ids hold no underscore (migrate()'s sid) */
const MORE = "__more",
  MORE_C = "#706050"; // a stone grey no category starts with, apart from the charges' grey beside it too
const moreTile = kind => ({ id: MORE, name: T("home.more"), e: "", i: "more_horiz", c: MORE_C, kind });
/* Home's categories of one kind with the More tile, when there is any under it, in its own place among them:
   settings.moreAt[kind] is how many come before it; last without one, or past the end */
function ringCats(kind) {
  const cats = homeCats(kind),
    at = (S.settings.moreAt || {})[kind];
  if (moreCats(kind).length) cats.splice(at == null ? cats.length : at, 0, moreTile(kind));
  return cats;
}
/* the order Settings' ring or grid was left in: the categories', and More's place */
function keepTiles(kind, ids) {
  S.cats = keepOrder(S.cats, ids);
  const at = ids.indexOf(MORE);
  if (at < 0) return; // the grid of the ones under it
  const m = { ...S.settings.moreAt };
  if (at < ids.length - 1) m[kind] = at;
  else delete m[kind];
  if (Object.keys(m).length) S.settings.moreAt = m;
  else delete S.settings.moreAt;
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
    catBtns(list.concat(odd), sel) +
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
   ticks so far, when Add (a new category) comes back to it. Settings' Choose for Home; o.step (1 or 2): the first use's,
   with a ring that shows Home as ticked. */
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
        .map(
          c =>
            '<button class="cat" data-act="home-pick" data-v="' +
            esc(c.id) +
            '" aria-pressed="' +
            F.on.has(c.id) +
            '">' +
            emblem(c, "ci") +
            '<span class="tk">' +
            ic("check") +
            '</span><span class="cn" dir="auto">' +
            esc(catName(c)) +
            "</span></button>"
        )
        .join("") +
      addTile("home-new", kind) +
      '</div><div class="hfs-foot"><button class="btn" data-act="home-done"></button></div>'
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
/* Add from the chooser: the new category's form, then back with the ticks as they were and, where there is room, the
   new one ticked (as txQuickAdd does for the entry form) */
function homeNew() {
  const { ck, on, step } = F,
    back = BACKTO;
  let done = false;
  const reopen = id => {
    if (done) return;
    done = true;
    sheetSwap = true;
    if (id && on.size < HOME_MAX) on.add(id);
    homeSheet(ck, { on, step });
    BACKTO = back;
  };
  BACKTO = { screen: V.screen, open: () => reopen() };
  sheetSwap = true;
  catForm(null, ck, reopen);
}
/* A new notebook, once its first account is saved: what goes on Home, spending then income. ✕ or Back keeps the usual
   set (or what the first step chose); it is asked once (settings.homeAsked). */
function firstUse() {
  sheetSwap = true;
  homeSheet("out", { step: 1 });
}
