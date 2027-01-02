/*
 * sheets.js — Entry sheets: spending / income, transfer, balance fix, the account sheet and account / category
 * forms, and the entries list; the charge and extra card the forms share.
 */
"use strict";

/* archiving an account that still holds money (or owes it) asks first: its balance leaves the totals */
function setArchived(id, on) {
  const a = acc(id);
  if (!a || a.archived === on) return;
  const go = () =>
    withUndo(
      T(on ? "account.archivedMsg" : "account.backMsg", { name: a.name }),
      () => {
        acc(id).archived = on;
      },
      { row: id }
    );
  const bal = balances()[id] || 0;
  if (!on || Math.abs(bal) < 0.0005) return go();
  askDialog(
    T("account.archiveQ", { name: a.name }),
    T(bal > 0 ? "account.archiveHas" : "account.archiveOwes", {
      amount: hideFig(money(Math.abs(bal), a.currency), "acc:" + id),
    }),
    T("account.archive"),
    go,
    { icon: icArchive() }
  );
  render(); // a dragged row goes back to its place until the answer
}
/* account chips; the picked one is tinted in its account's colour (.acchip); addAct: a dashed "Add account" chip at the end */
const accChip = (act, a, sel, disabled) =>
  '<button class="chip lead acchip" data-act="' +
  act +
  '" data-v="' +
  a.id +
  '" aria-pressed="' +
  (a.id === sel) +
  '"' +
  accVar(a) +
  (a.id === disabled ? " disabled" : "") +
  ">" +
  chipEmb(accEmb(a)) +
  '<span class="chn" dir="auto">' +
  esc(accFull(a)) +
  "</span></button>";
const accChips = (act, sel, disabled, list, addAct) =>
  '<div class="chips">' +
  (list || activeAccounts()).map(a => accChip(act, a, sel, disabled)).join("") +
  (addAct
    ? '<button class="chip addnew" data-act="' + addAct + '">' + ic("add") + TH("account.add") + "</button>"
    : "") +
  "</div>";
/* "+ Add account" of the forms made anew when one comes back (txQuickAdd, trQuickAdd) has its own way; every other form is
   put aside whole (formAside), and the new account's chip joins the others, picked */
function formAddAcc() {
  const again = formAside();
  accForm(null, id =>
    again(() => {
      const add = $('#sheet [data-act="form-acc-new"]'),
        { act } = /** @type {HTMLElement} */ (add.parentElement.querySelector(".acchip")).dataset;
      add.insertAdjacentHTML("beforebegin", accChip(act, acc(id), ""));
      if (F.kind === "loanf") pickAccount(id);
      else if (F.kind === "trade") {
        F.account = id;
        tradeSync();
      } else assetPaidPick(id);
      fitFigures($("#sheet"));
    })
  );
}
function accChoices(...keep) {
  const l = activeAccounts();
  keep.forEach(id => {
    const k = acc(id);
    if (k && k.archived && !l.includes(k)) l.push(k);
  });
  return l;
}
/* the dashed "Add" tile ending a grid of categories (Settings, the entry form) */
const addTile = (act, v) =>
  '<button class="cat tile-add" data-act="' +
  act +
  '" data-v="' +
  esc(v) +
  '" aria-label="' +
  TH("category.add") +
  '"><span class="ci">' +
  ic("add") +
  '</span><span class="cn">' +
  TH("common.add") +
  "</span></button>";
/* categories to pick from in the entry form (catPageHTML); shares: what to say after a name, by id (moreShares) */
const catBtns = (list, sel, shares) =>
  list
    .map(
      c =>
        '<button class="cat" data-act="f-cat" data-v="' +
        esc(c.id) +
        '" aria-pressed="' +
        (c.id === sel) +
        '">' +
        emblem(c, "ci") +
        '<span class="cn' +
        (shares && shares[c.id] ? " sh" : "") +
        '" dir="auto">' +
        esc(catName(c)) +
        (shares && shares[c.id] ? ' <b class="cs">' + esc(shares[c.id]) + "</b>" : "") +
        "</span></button>"
    )
    .join("");
const catChipInner = k => emblem(k, "ci") + esc(catName(k)) + ic("down");
/* who was paid ("Paid to") or who paid ("Received from"), with earlier names offered under it as you type
   (payeeSuggest) */
const payeeField = (inc, v) =>
  '<input id="f-payee" maxlength="40" autocomplete="off" dir="auto" placeholder="' +
  TH(inc ? "entry.receivedFrom" : "entry.paidTo") +
  '" aria-label="' +
  TH(inc ? "entry.receivedFrom" : "entry.paidTo") +
  '" value="' +
  esc(v) +
  '">';
/* a form's note. The keyboard's Enter there is done with the note (events.js): it never saves the form */
const noteInput = (id, v) =>
  '<input id="' +
  id +
  '" maxlength="80" enterkeyhint="done" placeholder="' +
  TH("entry.notePh") +
  '" aria-label="' +
  TH("common.note") +
  '" value="' +
  esc(v || "") +
  '">';
const payeeSug = '<div class="chips" id="f-payee-sug" hidden></div>';
/* every payee written so far, once per name whatever its case or accents (curFold), in its newest spelling: names used
   on this kind of entry first, then newest first. Made at the first letter typed, kept while the form is open. */
function payeeIndex() {
  if (F.payees) return F.payees;
  const by = new Map(), // folded name → its payee
    folded = new Map(); // each spelling folded once (thousands of entries, a few hundred names)
  S.txns.forEach(t => {
    if (!t.payee || t.feeOf || (t.type !== "expense" && t.type !== "income")) return;
    const name = t.payee.trim();
    if (!folded.has(name)) folded.set(name, curFold(name));
    const key = folded.get(name);
    if (!by.has(key)) by.set(key, { key, words: curWords(key), date: "", ts: 0 });
    const p = by.get(key);
    if (t.type === F.type) p.same = true;
    if (cmpDay(t.date, p.date) > 0 || (t.date === p.date && (t.ts || 0) >= p.ts)) {
      p.name = name;
      p.date = t.date;
      p.ts = t.ts || 0;
    }
  });
  return (F.payees = [...by.values()].sort(
    (a, b) => (b.same ? 1 : 0) - (a.same ? 1 : 0) || cmpDay(b.date, a.date) || b.ts - a.ts
  ));
}
/* a name offered under a field (a payee, a person): a compact chip (as the Filters sheet's: 34px to see, 48px to tap
   through the row gap), the name that picks it and its own ✕ that takes it out of the suggestions (`kind`: "people",
   "payees" or "units"; hideName) */
const nameChip = (kind, act, v, name) =>
  '<span class="nchip"><button class="nchip-pick" data-act="' +
  act +
  '" data-v="' +
  esc(v) +
  '"><span class="chn" dir="auto">' +
  esc(name) +
  '</span></button><button class="nchip-x" data-act="name-hide" data-v="' +
  kind +
  ":" +
  esc(name) +
  '" aria-label="' +
  esc(T("suggest.removeName", { name })) +
  '">' +
  ic("close") +
  "</button></span>";
/* the names taken out of the suggestions (folded), per kind */
const HIDDEN_KEY = { people: "hiddenPeople", payees: "hiddenPayees", units: "hiddenUnits" };
const hiddenNames = kind => S.settings[HIDDEN_KEY[kind]] || [];
/* a name's ✕: it leaves the suggestions (the entries keep it), with an Undo that leaves the form as it is */
function hideName(kind, name) {
  const key = HIDDEN_KEY[kind],
    f = curFold(name).trim();
  if (!f || hiddenNames(kind).includes(f)) return;
  const redraw = () => {
    if (kind === "people") personSuggest(($("#f-person") || {}).value || "");
    else if (kind === "units") unitSuggest(($("#f-aunit") || {}).value || "");
    else payeeSuggest(($("#f-payee") || {}).value || "");
  };
  S.settings[key] = [...hiddenNames(kind), f].slice(-200);
  save();
  redraw();
  const undo = () => {
    S.settings[key] = hiddenNames(kind).filter(x => x !== f);
    save();
    redraw();
    snack(T("common.undone"));
  };
  undo.keep = true; // the open form stays
  snack(T("suggest.removed", { name }), undo);
}
/* an entry saved with a name typed in full that was taken out of the suggestions brings it back; was: the name the entry
   had, as leaving that one alone asks for nothing */
function showName(kind, name, was) {
  const key = HIDDEN_KEY[kind],
    f = curFold(name).trim();
  if (f === curFold(was || "").trim() || !hiddenNames(kind).includes(f)) return;
  S.settings[key] = hiddenNames(kind).filter(x => x !== f); // saved with the entry
}
/* up to four earlier payees whose name or one of its words starts with what's typed (not one typed out in full) */
function payeeSuggest(q) {
  const el = $("#f-payee-sug"),
    qq = curFold(q.trim());
  if (!el || !F) return;
  const gone = hiddenNames("payees"),
    list = qq
      ? payeeIndex()
          .filter(
            p => p.key !== qq && !gone.includes(p.key) && (p.key.startsWith(qq) || p.words.some(w => w.startsWith(qq)))
          )
          .slice(0, 4)
      : [];
  el.hidden = !list.length;
  el.innerHTML = list.map(p => nameChip("payees", "f-payee-pick", p.name, p.name)).join("");
}
function pickPayee(name) {
  const el = $("#f-payee");
  if (el) {
    el.value = name;
    el.focus({ preventScroll: true });
  }
  $("#f-payee-sug").hidden = true;
}
/* draft: the form as it was before Add category / Add account (txQuickAdd), filled back in over everything else.
   Spending has "+ Add a charge" and its card under the account chips (docs/specs/charges.md, "The buttons"), open from
   the start for a purchase that has one; Received has none. from: the account a new entry starts with (a widget's),
   else the one used last. */
function txSheet(id, type, catId, draft, from) {
  if (!id && !activeAccounts().length) {
    snack(T("account.addFirst"));
    accForm(null, () => txSheet(id, type, catId));
    return;
  }
  const t = id ? entry(id) : null;
  if (id && !t) {
    snack(T("entry.gone"));
    return;
  }
  const as = (draft && draft.as) || ""; // the kind it is being changed to (kind.js)
  if (t && t.type === "transfer" && !as) {
    trSheet(id);
    return;
  }
  if (t && isMoved(t)) return; // a move's record has nothing to edit
  if (t && isTrade(t)) {
    tradeSheet(null, false, id);
    return;
  }
  if (t && t.type === "adjust") {
    adjSheet(id);
    return;
  }
  /* a loan's entry: its own form (a lend's transfer charge: its draw's), over History */
  if (t && t.type === "loan" && !as) {
    loanDrawEdit(isAddOn(t) ? t.feeOf : id);
    return;
  }
  /* a fee opens what it was charged on: its transfer or its loan */
  if (t && t.feeOf && S.txns.some(x => x.id === t.feeOf)) {
    txSheet(t.feeOf);
    return;
  }
  type = t && !as ? t.type : type;
  const inc = type === "income";
  const last = inc ? S.settings.lastAccIn : S.settings.lastAcc;
  const def = [from, last].find(x => acc(x) && !acc(x).archived) || (activeAccounts()[0] || {}).id;
  const d = draft;
  F = {
    kind: "tx",
    id,
    as,
    kd: d && d.kd,
    type,
    /* a new entry, spent or received, starts with its categories to pick from; a draft's category may have been
       deleted meanwhile */
    cat: d
      ? d.cat === FREE_CHARGE || S.cats.some(c => c.id === d.cat)
        ? d.cat
        : null
      : t
        ? t.cat
        : (catId !== MORE && catId) || null,
    account: d ? d.account : t ? t.account : def,
  };
  /* its categories: the page of the picked one, else the one asked for (Home's More tile) or left open (a draft) */
  F.page = F.cat ? catPageOf(inc ? "in" : "out", F.cat) : catId === MORE || (d && d.page === "more") ? "more" : "home";
  if (d && d.fixOpt) F.fixOpt = d.fixOpt;
  F.shares = catId === MORE ? moreShares(inc ? "in" : "out") : d && d.shares; // opened from the More tile
  const k = F.cat ? cat(F.cat) : null,
    a = acc(F.account),
    fee = inc ? null : addOnOf(t);
  const payee = (d ? d.payee : t ? t.payee : "") || "";
  let h = "";
  h +=
    /* the picked category and who was paid, side by side (the box wraps below when the row is too narrow) */
    '<div class="row catrow" id="f-catrow"' +
    (k ? "" : " hidden") +
    '><button class="catchip" id="f-catchip" data-act="f-showcats" aria-expanded="false">' +
    (k ? catChipInner(k) : "") +
    "</button>" +
    payeeField(inc, payee) +
    "</div>" +
    payeeSug +
    '<div class="lbl" id="f-catlbl" style="margin-top:0"' +
    (k ? " hidden" : "") +
    ">" +
    TH(inc ? "entry.whatIn" : "entry.whatFor") +
    "</div>" +
    '<div class="catgrid" id="f-catgrid" style="margin-top:8px"' +
    (k ? " hidden" : "") +
    ">" +
    catPageHTML(inc ? "in" : "out", F.cat, F.page) +
    "</div>";
  h += amtField("f-amt", a ? a.currency : "", t ? amtPre(t.amount, a && a.currency) : "", { curId: "amt-cur" });
  h +=
    '<div class="lbl">' +
    TH("common.account") +
    "</div>" +
    accChips("f-acc", F.account, null, accChoices(F.account), "f-acc-new");
  /* the purchase's charge (the preview is in its card only: none while nothing is added) */
  if (!inc)
    h += addOnCard(
      [
        {
          kind: "charge",
          open: d ? d.charge != null : !!fee,
          value: d ? amtCanon(d.charge) : fee ? amtPre(fee.amount, (acc(fee.account) || {}).currency) : "",
        },
      ],
      a ? a.currency : ""
    );
  h +=
    '<div class="row notedate">' +
    noteInput("f-note", d ? d.note : t ? t.note : "") +
    '<div class="nd-date">' +
    dateField("f-date", d ? draftDate(d) : t ? t.date : entryDate(), {
      max: today(),
      now: d ? d.now : !t,
    }) +
    "</div></div>" +
    FIXOPT_BOX;
  h += id
    ? editFoot("tx-save", as ? "kind-del" : "tx-del", id)
    : '<div class="gap"></div><div class="gap"></div><button class="btn" data-act="tx-save">' +
      ic("check") +
      TH("common.save") +
      "</button>";
  openSheet(T(id ? (inc ? "entry.editIn" : "entry.editOut") : inc ? "entry.newIn" : "entry.newOut"), h);
  kindTitle("#sheet");
  if (d) $("#f-amt").value = d.amt; // as it was shown (grouped the phone's way, or a sum like 12+3)
  txPreview();
  if (!id && F.cat) focusAmt();
}
/* Spending's preview, at the bottom of its charge's card, the figures in bold: "● Credit card −৳1,150.00 · ৳1,000.00 +
   charge ৳150.00"; none until the amount and the charge are figures a save keeps (keptAmt()) */
function txPreview() {
  fixOptSync();
  kindHint();
  const sc = $("#sheet .p");
  if (!sc || !F || F.kind !== "tx" || F.type === "income") return;
  const a = acc(F.account),
    cur = a ? a.currency : "";
  addOnCur(sc, cur);
  const amt = keptAmt(evalAmt(readVals().amount), cur),
    fee = addOnKept(sc, cur).charge || 0;
  if (!a || !(amt > 0) || !(fee > 0)) return addOnPreview(sc, "");
  const b = x => "<b>" + esc(x) + "</b>";
  addOnPreview(
    sc,
    accTag(a) +
      " " +
      b(signed(-rnd(amt + fee), cur)) +
      " · " +
      TH("prev.spend", { amount: { html: b(money(amt, cur)) }, charge: { html: b(money(fee, cur)) } })
  );
}
/* The fix option (fixes.js, docs/specs/plan-limits-cards.md §6.2): under the note and the day, just above Save, one
   card per side of the entry that could be part of a balance fix (a transfer can have one on each side). The whole
   card is the switch: the fix's day as its name, and what Save will leave as its description, worked out again as the
   form changes (no amount yet: the name alone). */
const FIXOPT_BOX = '<div id="fx-opts"></div>';
const FIX_EMB = { i: "balance", c: "#7a8190" }; // a balance fix's emblem, as its rows show it
/* the open form's change as it stands, for its fix option: {mutate, pick, none} (none: the sides with no amount yet,
   worked out with 1 for their direction), or null while it can't be one */
function fixOptDraft() {
  const v = readVals(),
    sc = $("#sheet .p"),
    draft = "fx-draft";
  if (!v.date || !sc || (F.id && !entry(F.id))) return null;
  let mutate, ids, none;
  if (F.kind === "tx") {
    const a = acc(F.account);
    if (!a) return null;
    const inc = F.type === "income",
      amt = keptAmt(evalAmt(v.amount), a.currency),
      fee = inc ? 0 : addOnKept(sc, a.currency).charge || 0,
      t = { type: F.type, amount: amt || 1, account: a.id, cat: F.cat || (inc ? "income" : "other"), date: v.date };
    mutate = txMutate(F.id, t, fee, draft, Date.now());
    ids = [a.id];
    none = [!amt, false];
  } else {
    const fa = acc(F.from),
      ta = acc(F.to);
    if (!fa || !ta || fa === ta) return null;
    const amt = keptAmt(evalAmt(v.amount), fa.currency),
      diff = trTwo(),
      got = diff ? keptAmt(evalAmt(v.toAmount), ta.currency) : amt,
      x = { amount: amt || 1, account: fa.id, to: ta.id, date: v.date, note: "" };
    if (diff) x.toAmount = got || 1;
    mutate = trMutate(F.id, x, addOnKept(sc, fa.currency).xcharge || 0, draft, Date.now());
    ids = [fa.id, ta.id];
    none = [!amt, !amt || !got];
  }
  /* most entries have no fix on or after their day: nothing to work out */
  if (!S.txns.some(x => x.type === "adjust" && ids.includes(x.account) && x.date >= v.date)) return null;
  return { mutate, pick: () => entry(F.id || draft), none };
}
/* side i's card: what Save leaves with the switch as it stands (o: fixOptions()), its figures hidden with the
   balances (only what the fix covers shows: a fix's amount, like an entry's) */
function fixOptCard(i, o, none) {
  const a = acc(o.f.account) || { name: "?", currency: S.settings.cur },
    cur = a.currency,
    b = n => ({ html: "<b>" + esc(money(n, cur)) + "</b>" }),
    account = { html: bdi(a.name) },
    bal = o.on ? o.yes : o.off,
    part = o.on && o.k < Math.abs(o.e) - 0.0005,
    way = T(bal < o.now ? "fix.optDown" : "fix.optUp", { account: a.name }),
    h = hidden();
  let line = "";
  if (none)
    line = F.kind === "tr" ? bdi(a.name) : ""; // no amount yet: a transfer's two cards say which side is which
  else if (part)
    line = h
      ? TH("fix.optCoversHidden", { amount: b(o.k) }) + " · " + esc(way)
      : TH("fix.optCovers", { amount: b(o.k), account, balance: b(bal) });
  else if (shown(bal - o.now, cur) === 0)
    line = h ? TH("fix.optStaysHidden", { account }) : TH("fix.optStays", { account, amount: b(bal) });
  else line = h ? esc(way) : TH("fix.optBecomes", { account, amount: b(bal) });
  const day = o.f.date === today() ? null : monthDay(o.f.date);
  return {
    label: day ? T("fix.opt", { day }) : T("fix.optToday"),
    title: day ? TH("fix.opt", { day: { html: '<span class="nw">' + esc(day) + "</span>" } }) : TH("fix.optToday"),
    line,
  };
}
/* draws the open form's fix option again: a card that stays is updated in place (the focus stays on it) */
function fixOptSync() {
  const box = $("#fx-opts");
  if (!box || !F || (F.kind !== "tx" && F.kind !== "tr")) return;
  const d = fixOptDraft(),
    opts = d ? fixOptions(d.mutate, d.pick, F.fixOpt) : [null, null],
    cards = opts.map((o, i) => o && { ...fixOptCard(i, o, d.none[i]), on: o.on, id: o.f.id });
  if (cards.some((c, i) => !!c !== !!box.querySelector('[data-side="' + i + '"]')))
    box.innerHTML = cards
      .map((c, i) =>
        c
          ? '<button class="fxo" role="switch" data-act="fix-opt" data-side="' +
            i +
            '" aria-describedby="fxo-s' +
            i +
            '">' +
            emblem(FIX_EMB, "em") +
            '<span class="mid"><span class="t"></span><span class="s" id="fxo-s' +
            i +
            '"></span></span><span class="sw" aria-hidden="true"></span></button>'
          : ""
      )
      .join("");
  cards.forEach((c, i) => {
    const el = c && box.querySelector('[data-side="' + i + '"]');
    if (!el) return;
    el.dataset.v = c.id;
    el.setAttribute("aria-checked", c.on);
    el.setAttribute("aria-label", c.label);
    el.querySelector(".t").innerHTML = c.title;
    el.querySelector(".s").innerHTML = c.line;
  });
  fitFigures(box); // a long figure in the line is set smaller, never cut
}
/* the card tapped: its switch flips, for that fix (another fix starts again from its own default) */
function fixOptToggle(el) {
  F.fixOpt = (F.fixOpt || []).slice();
  F.fixOpt[+el.dataset.side] = { id: el.dataset.v, on: el.getAttribute("aria-checked") !== "true" };
  fixOptSync();
}
/* Add category / Add account from the entry form: the same form as in Settings, then back to the entry with all of it
   as it was and the new one picked; closed without saving, back to the entry as it was */
function txDraft() {
  if (CALC && (CALC.id === "f-amt" || CALC.id === "f-charge")) calcClose(CALC.id, calcToggleBtn(CALC.id)); // its sum
  const val = s => ($(s) || {}).value || "",
    dt = $("#f-date"),
    sc = $("#sheet .p");
  return {
    id: F.id,
    as: F.as,
    kd: F.kd,
    type: F.type,
    cat: F.cat,
    page: F.page,
    shares: F.shares,
    account: F.account,
    amt: val("#f-amt"),
    note: val("#f-note"),
    payee: val("#f-payee"),
    charge: sc ? addOnTexts(sc).charge : undefined, // as typed while its card is open, else none
    date: dt ? dt.dataset.v : "",
    now: !!(dt && dt.dataset.now),
    fixOpt: F.fixOpt, // the fix option's switch, as flipped
    back: BACKTO,
  };
}
function txQuickAdd(what) {
  const inc = F.type === "income";
  const dr = txDraft();
  let back = false; // once only: saved (then) or closed (BACKTO), never both
  const reopen = patch => {
    if (back) return;
    back = true;
    sheetSwap = true;
    txSheet(dr.id, dr.type, null, Object.assign({}, dr, patch));
    BACKTO = dr.back; // the entries list this entry came from stays the way back
  };
  BACKTO = { screen: V.screen, open: () => reopen() }; // closed without saving: ✕, Back, a tap outside
  sheetSwap = true;
  if (what === "cat") catForm(null, inc ? "in" : "out", id => reopen({ cat: id }), dr.page === "more");
  else accForm(null, id => reopen({ account: id }));
}
/* an entry row tapped in a list; from the entries sheet or the Summary, closing the entry goes back to it, the focus on
   its row (on the next one, once it is deleted) */
const openEntry = id => openOver(id, () => txSheet(id));
/* a form (open) opened from entry id's row, and the way back from it: also to a loan's own sheet (Duplicate there) */
function openOver(id, open) {
  const p0 = $("#sheet .p"),
    scroll = (p0 || {}).scrollTop || 0,
    a = p0 && rowAnchor(p0, p0),
    was = dayDrawn("#sheet"),
    list = $("#sheet #ent-list"),
    sm = !list && $("#sheet #sm") && smKeep(),
    to = (list || sm) && rowsAround([id]);
  const own = F && F.kind === "asset", // an asset's own sheet (its rows)
    onLoan = F && loanSheetOn(F.id) && F.id;
  BACKTO = own
    ? assetBack(F.id, id)
    : onLoan
      ? { screen: V.screen, open: loanBack(onLoan) }
      : sm
        ? {
            screen: V.screen,
            open: () => {
              smBack(sm);
              landFocus(to);
            },
          }
        : list
          ? {
              screen: V.screen,
              open: () => {
                entriesSheet([a && a.v, id], was);
                const p = $("#sheet .p");
                if (!p) return;
                p.scrollTop = scroll;
                if (a) toAnchor(a, p, p); // the row it was opened from, where it was
                landFocus(to);
              },
            }
          : null;
  open();
}
function pickCat(id) {
  F.cat = id;
  setPressed("f-cat", id);
  const chip = $("#f-catchip");
  chip.innerHTML = catChipInner(cat(id));
  $("#f-catrow").hidden = false;
  chip.setAttribute("aria-expanded", "false");
  $("#f-catgrid").hidden = true;
  $("#f-catlbl").hidden = true;
  focusAmt();
}
/* account chips in the entry and loan forms; the amount's currency label follows the account */
function pickAccount(id) {
  F.account = id;
  setPressed("f-acc", id);
  const c = $("#amt-cur");
  if (c) c.textContent = acc(id).currency;
  if (F.kind === "loanf") {
    const ml = F.merge && loan(F.merge);
    if (!ml || loanInfo(ml).cur !== acc(id).currency) personMatch(); // the name's tab in this account's currency
    personSuggest(($("#f-person") || {}).value || "");
  }
  formPreview(); // a lend's or borrow's with its hint, Spending's with the card's code
}
function readVals() {
  const g = id => {
    const el = $("#" + id);
    return el ? (el.tagName === "INPUT" ? el.value : el.dataset.v) : undefined;
  };
  return {
    amount: g("f-amt"),
    note: g("f-note"),
    payee: g("f-payee"),
    date: g("f-date"),
    toAmount: g("f-toamt"),
  };
}
/* Charges and extras (docs/specs/charges.md → The buttons, The card, Previews): each kind's words and the field it
   fills ("f-" + f: "f-charge", "f-extra") */
const ADDON = {
  xcharge: {
    f: "charge",
    add: "xcharge.add",
    label: "xcharge.label",
    calc: "xcharge.calc",
    remove: "xcharge.remove",
  },
  charge: { f: "charge", add: "charge.add", label: "charge.label", calc: "charge.calc", remove: "charge.remove" },
  charges: { f: "charge", add: "charges.add", label: "charges.label", calc: "charges.calc", remove: "charges.remove" },
  extra: { f: "extra", add: "extra.add", label: "extra.label", calc: "extra.calc", remove: "extra.remove" },
};
/* the card's name for TalkBack: its one field's, or both ("Transfer charge and extra") */
const addOnName = kinds => (kinds.length > 1 ? T("addOn.both") : kinds.length ? T(ADDON[kinds[0]].label) : "");
/* where a form's preview sits while no card is open: a line under the last field that changes it */
const addOnLine = () => '<div class="aoline"></div>';
/* The tonal card with one or two rows ({kind, value, open, once}): each a small label over a medium figure with the
   currency code before it (cur, the account's; addOnCur() follows the account), its calculator and ✕ at the end and a
   thin line under it, then the preview; under the card, the "+" button of each row that is closed (each comes back
   with ✕, but a row marked once: an older paid fee, which no form adds any more); then the rows' keypads. A form
   opened for an entry that has its add-on opens with the row open. o: {pre} the fields' id prefix ("f": "f-charge";
   "ed" in a second sheet, whose ids must differ from the sheet under it), {one} an entry takes one add-on: while a
   row is open, no other row's button shows. */
function addOnCard(rows, cur, o = {}) {
  let card = "",
    adds = "",
    pads = "";
  rows.forEach(r => {
    const k = ADDON[r.kind],
      id = (o.pre || "f") + "-" + k.f,
      lid = "aol-" + id;
    card +=
      '<div class="aorow" data-k="' +
      r.kind +
      '"' +
      (r.open ? "" : " hidden") +
      '><div class="aof"><span class="aol" id="' +
      lid +
      '">' +
      TH(k.label) +
      '</span><div class="aov"><span class="aocur">' +
      esc(cur) +
      '</span><span class="amtbox"><input id="' +
      id +
      '" inputmode="decimal" autocomplete="off" placeholder="0" value="' +
      esc(r.value || "") +
      '" aria-labelledby="' +
      lid +
      '"><span class="caretmirror" id="cm-' +
      id +
      '" data-act="calc-pos" data-v="' +
      id +
      '" hidden aria-hidden="true"></span></span></div></div>' +
      calcBtn(id, T(k.calc), "aocalc") +
      '<button type="button" class="icon aox" data-act="addon-remove" data-v="' +
      r.kind +
      '" aria-label="' +
      TH(k.remove) +
      '">' +
      ic("close") +
      "</button></div>";
    adds +=
      '<button type="button" class="btn text aoadd" data-act="addon-add" data-v="' +
      r.kind +
      '"' +
      (r.once ? " data-once" : "") +
      (r.open || r.once || (o.one && rows.some(x => x.open)) ? " hidden" : "") +
      ">" +
      ic("add") +
      '<span class="aoat">' +
      TH(k.add) +
      "</span></button>";
    pads += calcPanelHtml(id);
  });
  const open = rows.filter(r => r.open).map(r => r.kind);
  return (
    '<div class="aocard" role="group"' +
    (o.one ? " data-one" : "") +
    (open.length ? ' aria-label="' + esc(addOnName(open)) + '"' : " hidden") +
    ">" +
    card +
    '<div class="aoprev"></div></div><div class="aoadds"' +
    (rows.every(r => r.open || r.once || (o.one && open.length)) ? " hidden" : "") +
    ">" +
    adds +
    "</div>" +
    pads
  );
}
/* in the form sc (its sheet): the row of a kind, and what is typed in each open row ({xcharge: "10"}) */
const addOnRow = (sc, kind) => sc.querySelector('.aorow[data-k="' + kind + '"]');
const addOnTexts = sc =>
  Object.fromEntries(
    [...sc.querySelectorAll(".aocard:not([hidden]) .aorow:not([hidden])")].map(r => [
      r.dataset.k,
      r.querySelector("input").value.trim(),
    ])
  );
/* what the open rows of the card in sc hold, {xcharge: 10}: each a number ≥ 0 (0 when empty or shown as 0 in cur, which
   saves as nothing), or null when one can't be read or is below 0 (said why: the charge's words for a transfer charge,
   a charge and charges, the extra's for an extra) */
function addOnAmounts(sc, cur) {
  const out = {},
    texts = addOnTexts(sc);
  for (const k in texts) {
    const n = texts[k] ? evalAmt(texts[k]) : 0,
      ex = k === "extra";
    if (n == null || n < 0) {
      snack(n == null ? T(ex ? "extra.notNumber" : "charge.notNumber") : T(ex ? "extra.negative" : "charge.negative"));
      return null;
    }
    out[k] = keptAdd(n, cur);
  }
  return out;
}
/* What a save keeps of amount n in currency cur: n, or 0 when it isn't a number or shows as 0 or less there (the forms'
   check, shown(n, cur) > 0: ¥0.4 saves as nothing), so a preview never counts what won't be saved */
const keptAmt = (n, cur) => (n != null && shown(n, cur) > 0 ? n : 0);
/* the amount of the entry being edited, untouched: kept as it is, also when its currency shows it as 0 (an account's
   currency was put right); the same for its add-on */
const formEntry = () => (F && entry(F.kind === "loan" ? F.editTxn : F.id)) || {};
const asStored = n => n > 0 && [formEntry().amount, formEntry().toAmount].some(x => Math.abs(x) === n);
const keptAdd = (n, cur) =>
  n > 0 && [(addOnOf(formEntry()) || {}).amount, formEntry().onTop].includes(n) ? n : keptAmt(n, cur);
/* what each open row of the card in sc adds to its form's preview, {xcharge: 10}: what saving it keeps
   (addOnAmounts()), 0 for a row that is empty, not yet a number, below 0 or shown as 0 in cur */
const addOnKept = (sc, cur) =>
  Object.fromEntries(Object.entries(addOnTexts(sc)).map(([k, v]) => [k, keptAdd(evalAmt(v), cur)]));
/* the currency code before every figure in the card follows the account */
const addOnCur = (sc, cur) => sc.querySelectorAll(".aocard .aocur").forEach(e => (e.textContent = cur));
/* opens or closes one row: the card shows while a row is open, a closed row's button comes back under it (never a row
   marked once; none while a row is open, on a card for one add-on) */
function addOnShow(sc, kind, on) {
  const row = addOnRow(sc, kind),
    card = row.closest(".aocard"),
    adds = sc.querySelector(".aoadds");
  row.hidden = !on;
  const open = [...card.querySelectorAll(".aorow")].filter(r => !r.hidden).map(r => r.dataset.k);
  [...adds.children].forEach(
    b =>
      (b.hidden =
        open.includes(b.dataset.v) || b.hasAttribute("data-once") || (card.hasAttribute("data-one") && open.length > 0))
  );
  card.hidden = !open.length;
  if (open.length) card.setAttribute("aria-label", addOnName(open));
  else card.removeAttribute("aria-label");
  adds.hidden = ![...adds.children].some(b => !b.hidden);
  formPreview();
}
/* "+ Add a transfer charge" and the others: the row opens in the button's place with its field focused (Android's keyboard,
   so the keypad closes first: never both on screen) */
function addOnAdd(sc, kind) {
  if (CALC) calcClose(CALC.id, calcToggleBtn(CALC.id));
  addOnShow(sc, kind, true);
  addOnRow(sc, kind).querySelector("input").focus();
}
/* ✕: the row empties and closes, its button comes back with the focus; a keypad open on the row closes, one open on
   another field names it again or goes back to today's bar */
function addOnRemove(sc, kind) {
  const inp = addOnRow(sc, kind).querySelector("input");
  if (CALC && CALC.inp === inp) calcClose(CALC.id, calcToggleBtn(CALC.id));
  inp.value = "";
  addOnShow(sc, kind, false);
  const back =
    sc.querySelector('.aoadd[data-v="' + kind + '"]:not([hidden])') || sc.querySelector(".aoadd:not([hidden])");
  if (back) back.focus();
  if (CALC) calcMirrorSync(CALC.id);
  calcLooks();
}
/* the form's preview (html), under its last field until a card opens, then at the bottom of the card: never twice */
function addOnPreview(sc, html) {
  const card = sc.querySelector(".aocard"),
    inCard = !!card && !card.hidden,
    line = sc.querySelector(".aoline"),
    prev = card && card.querySelector(".aoprev");
  if (line) line.innerHTML = inCard ? "" : html;
  if (prev) prev.innerHTML = inCard ? html : "";
}
/* the open form's preview, worked out again */
function formPreview() {
  if (F && F.kind === "tr") trPreview();
  else if (F && F.kind === "loan") loanPreviews();
  else if (F && F.kind === "loanf") loanFormPreview();
  else if (F && F.kind === "tx") txPreview();
  else if (F && F.kind === "payf") payPreview();
  else if (F && F.kind === "trade") tradePreview();
  else if (F && F.kind === "assetf") assetPaidSync();
  else if (F && F.kind === "adj") adjPreview();
}
/* the From and To a new transfer starts from: the last saved transfer's (as Spending and Received start from the account
   they last used), each while it is open (not archived, not deleted); else the first open account and the next one */
function trStart() {
  const last = S.txns.reduce(
      (l, t) => (t.type === "transfer" && (!l || (t.ts || 0) >= (l.ts || 0)) ? t : l),
      /** @type {any} */ (null)
    ),
    act = activeAccounts(),
    open = id => (act.some(a => a.id === id) ? id : null),
    from = (last && open(last.account)) || (act[0] || {}).id,
    to = (last && last.to !== from && open(last.to)) || (act.find(a => a.id !== from) || {}).id;
  return { from, to };
}
/* transfer between own accounts, with optional fee. draft: the form as it was before Add account (trQuickAdd), filled
   back in over everything else */
function trSheet(id, draft) {
  const act = activeAccounts();
  if (!id && act.length < 2) {
    snack(T("transfer.needTwo"));
    accForm(null, () => trSheet());
    return;
  }
  const t = id ? entry(id) : null,
    d = draft;
  const fee = addOnOf(t);
  const start = t || d ? null : trStart();
  const f = d ? d.from : t ? t.account : start.from;
  const to = d ? d.to : t ? t.to : start.to;
  F = { kind: "tr", id, from: f, to, two: d ? d.two : "", as: d && d.as, kd: d && d.kd, arrived: !!(d && d.arrived) };
  if (d && d.fixOpt) F.fixOpt = d.fixOpt;
  const list = accChoices(f, to);
  let h =
    '<div class="lbl" style="margin-top:4px">' +
    TH("transfer.from") +
    "</div>" +
    accChips("tr-from", F.from, null, list, "tr-from-new");
  h +=
    '<div class="trswap"><button class="icon" data-act="tr-swap" aria-label="' +
    TH("transfer.swap") +
    '">' +
    ic("swapv") +
    "</button></div>";
  h += '<div class="lbl">' + TH("transfer.to") + "</div>" + accChips("tr-to", F.to, F.from, list, "tr-to-new");
  h += amtField("f-amt", "", t ? amtPre(t.amount, (acc(t.account) || {}).currency) : "", {
    curId: "tr-cur",
    label: T("transfer.sent"),
  });
  /* between two currencies, what arrived: an amount field of its own, in the To account's currency (trSync) */
  h +=
    '<div id="recv-wrap" hidden><div class="lbl" id="recv-lbl"></div>' +
    amtField("f-toamt", "", t && t.toAmount != null ? amtPre(t.toAmount, (acc(t.to) || {}).currency) : "", {
      curId: "tr-tocur",
      labelledBy: "recv-lbl",
    }) +
    "</div>";
  /* the preview under the amount (and what arrived), then "+ Add a transfer charge" and its card, which takes the
     preview */
  h += addOnLine();
  h += addOnCard(
    [
      {
        kind: "xcharge",
        open: d ? d.charge != null : !!fee,
        value: d ? amtCanon(d.charge) : fee ? amtPre(fee.amount, (acc(fee.account) || {}).currency) : "",
      },
    ],
    ""
  );
  h +=
    '<div class="row notedate">' +
    noteInput("f-note", d ? d.note : t ? t.note : "") +
    '<div class="nd-date">' +
    dateField("f-date", d ? draftDate(d) : t ? t.date : entryDate(), {
      max: today(),
      now: d ? d.now : !t,
    }) +
    "</div></div>" +
    FIXOPT_BOX;
  h += id
    ? editFoot("tr-save", F.as ? "kind-del" : "tr-del", id)
    : '<div class="gap"></div><div class="gap"></div><button class="btn" data-act="tr-save">' +
      ic("check") +
      TH("transfer.ok") +
      "</button>";
  openSheet(T(id ? "transfer.edit" : "transfer.title"), h);
  if (d) {
    $("#f-amt").value = d.amt; // as they were shown (grouped the phone's way, or a sum like 12+3)
    $("#f-toamt").value = d.toAmt || "";
  }
  kindTitle("#sheet");
  trSync();
  if (!id && !d) focusAmt();
}
/* "+ Add account" under From or To (side): the account form, then back to the transfer with all of it as it was and
   the new account picked on that side; closed without saving, back to the transfer as it was (as txQuickAdd) */
function trQuickAdd(side) {
  if (CALC && ["f-amt", "f-toamt", "f-charge"].includes(CALC.id)) calcClose(CALC.id, calcToggleBtn(CALC.id)); // its sum
  const val = s => ($(s) || {}).value || "",
    dt = $("#f-date"),
    dr = {
      id: F.id,
      as: F.as,
      kd: F.kd,
      arrived: F.arrived,
      from: F.from,
      to: F.to,
      two: F.two,
      amt: val("#f-amt"),
      toAmt: val("#f-toamt"),
      note: val("#f-note"),
      charge: addOnTexts($("#sheet")).xcharge, // as typed while its card is open, else none
      date: dt ? dt.dataset.v : "",
      now: !!(dt && dt.dataset.now),
      fixOpt: F.fixOpt,
      back: BACKTO,
    };
  let back = false; // once only: saved (then) or closed (BACKTO), never both
  const reopen = patch => {
    if (back) return;
    back = true;
    sheetSwap = true;
    trSheet(dr.id, Object.assign({}, dr, patch));
    BACKTO = dr.back;
  };
  BACKTO = { screen: V.screen, open: () => reopen() };
  sheetSwap = true;
  accForm(null, nid => reopen({ [side]: nid }));
}
/* does the open form ask what arrived: between two currencies, or where the transfer it edits (or repeats: two) has its
   own (arrivedOwn), on the same accounts */
function trTwo() {
  const fa = acc(F.from),
    ta = acc(F.to),
    t = entry(F.id || F.two);
  if (!fa || !ta) return false;
  return fa.currency !== ta.currency || (!!t && arrivedOwn(t) && t.account === F.from && t.to === F.to);
}
/* reflect From/To in the open transfer sheet: chips, currencies, received-amount field, preview */
function trPickFrom(id) {
  F.from = id;
  if (F.to === id)
    F.to = [...$("#sheet").querySelectorAll('[data-act="tr-to"]')].map(b => b.dataset.v).find(x => x !== id);
  trSync();
}
function trSync() {
  const fa = acc(F.from),
    ta = acc(F.to),
    diff = trTwo();
  if (diff) F.turned = false;
  if (diff && F.arrived) {
    /* money received, now from an account in another currency: what is typed is what arrived, what was sent is asked */
    F.arrived = false;
    $("#f-toamt").value = $("#f-amt").value;
    $("#f-amt").value = "";
  }
  setPressed("tr-from", F.from);
  $("#sheet")
    .querySelectorAll('[data-act="tr-to"]')
    .forEach(b => {
      b.setAttribute("aria-pressed", b.dataset.v === F.to);
      b.disabled = b.dataset.v === F.from;
    });
  $("#tr-cur").textContent = fa ? fa.currency : "";
  if (!diff && CALC && CALC.id === "f-toamt") calcClose(CALC.id, calcToggleBtn(CALC.id)); // its field goes
  $("#recv-wrap").hidden = !diff;
  $("#tr-tocur").textContent = ta ? ta.currency : "";
  /* (cur: until every language drops the code from the text, now before the field) */
  if (diff) $("#recv-lbl").innerHTML = TH("transfer.arrived", { account: { html: accTag(ta) }, cur: ta.currency });
  addOnCur($("#sheet"), fa ? fa.currency : "");
  trPreview();
}
/* "● Bkash −৳1,010.00 · ● Bank +৳1,000.00": what leaves From (the transfer charge counted) and what arrives in To
   ("+ ?" until it is typed, between two currencies); empty until the amount is a number */
function trPreview() {
  fixOptSync();
  kindHint();
  const sc = $("#sheet"),
    fa = acc(F.from),
    ta = acc(F.to),
    v = readVals(),
    amt = fa ? keptAmt(evalAmt(v.amount), fa.currency) : 0;
  if (!fa || !ta || !(amt > 0)) return addOnPreview(sc, "");
  const fee = addOnKept(sc, fa.currency).xcharge || 0,
    got = trTwo() ? keptAmt(evalAmt(v.toAmount), ta.currency) : amt,
    b = x => "<b>" + esc(x) + "</b>";
  addOnPreview(
    sc,
    accTag(fa) +
      " " +
      b(signed(-rnd(amt + fee), fa.currency)) +
      " · " +
      accTag(ta) +
      " " +
      b(got > 0 ? signed(got, ta.currency) : "+ ?")
  );
}
/* Edit balance fix: its account and day (they stay), which way it moved money (Adds | Removes) and its own amount (what
   it was set to, its first amount: entries taken out of it later don't change it), the balance it started from → what
   it sets, its receipt once entries were taken out of it, "+ Add what it was" while some of it is still not found (not
   on an archived account, nor on a deleted account's side of a transfer), Save changes, Delete. */
function adjSheet(id) {
  const t = entry(id);
  if (!t) return;
  const a = acc(t.account),
    cur = a ? a.currency : "",
    first = fixFirst(t);
  F = { kind: "adj", id, way: first < 0 ? -1 : 1 };
  const way = (v, k) =>
    '<button data-act="adj-way" data-v="' + v + '" aria-pressed="' + (F.way === v) + '">' + TH(k) + "</button>";
  let h =
    '<div class="hero"><div class="t">' +
    accTag(a) +
    " · " +
    esc(dayLabel(t.date)) +
    '</div></div><div class="seg" role="group" aria-label="' +
    TH("fix.title") +
    '">' +
    way(1, "fix.adds") +
    way(-1, "fix.removes") +
    "</div>" +
    amtField("f-amt", cur, first ? amtPre(Math.abs(first), cur) : "") +
    '<p class="hint" id="adj-hint" aria-live="polite" hidden></p>';
  const rc = fixReceipt(t);
  if (rc) h += '<div class="gap"></div>' + fixReceiptHTML(rc, cur);
  h += '<div class="preview" id="adj-prev"></div>';
  if (a && !a.archived && !t.archived && t.amount !== 0 && !t.side)
    h +=
      '<div class="gap"></div><button class="btn text adjadd" data-act="adj-add">' +
      ic("add") +
      TH("fix.addWhat") +
      "</button>";
  h +=
    '<div class="gap"></div><div class="gap"></div><button class="btn" data-act="adj-save">' +
    ic("check") +
    TH("common.saveChanges") +
    '</button><div class="gap"></div><button class="btn danger" data-act="adj-del">' +
    TH("common.delete") +
    "</button>";
  openSheet(T("fix.edit"), h);
  adjPreview();
}
/* the fix sheet's amount as it stands: {n} the fix's new first amount (signed by the switch; null while nothing is
   typed), {err} why Save refuses it (said under the field) */
function adjRead() {
  const t = entry(F.id),
    a = t && acc(t.account),
    cur = a ? a.currency : "",
    v = evalAmt(($("#f-amt") || { value: "" }).value);
  if (!t || v == null) return { t, a, n: null, err: "" };
  const n = rnd(F.way * Math.abs(v)),
    k = fixTook(t),
    first = fixFirst(t);
  /* entries took some of it: it stays the way it was, at least what they took */
  if (k > 0 && (n < 0 !== first < 0 || Math.abs(n) < k - 0.0005))
    return { t, a, n, err: T(first < 0 ? "fix.atLeastOut" : "fix.atLeastIn", { amount: money(k, cur) }) };
  if (!(shown(Math.abs(n), cur) > 0)) return { t, a, n, err: T("fix.zero") };
  return { t, a, n, err: "" };
}
/* the line under the field (why Save refuses the amount) and the live line: "● Cash: $114.50 → $94.50", or with the
   balances hidden only which way the balance goes from where it is now (the fix's own amount shows: an opened item's
   figure) */
function adjPreview() {
  const hint = $("#adj-hint"),
    prev = $("#adj-prev");
  if (!hint || !prev || !F || F.kind !== "adj") return;
  const { t, a, n, err } = adjRead();
  hint.textContent = err;
  hint.hidden = !err;
  const from = t && a && n != null && !err ? fixFrom(t) : null;
  if (from == null) {
    prev.innerHTML = "";
    return;
  }
  const cur = a.currency,
    d = shown(n - fixFirst(t), cur),
    account = { html: accTag(a) };
  prev.innerHTML = hidden("acc:" + a.id)
    ? TH(d === 0 ? "fix.optStaysHidden" : d > 0 ? "fix.optUp" : "fix.optDown", { account })
    : TH("fix.editLine", {
        account,
        before: money(from, cur),
        after: { html: "<b>" + esc(money(rnd(from + n), cur)) + "</b>" },
      });
}
/* Save changes: the fix's new first amount (fixSetFirst), with "Saved" and Undo; refused, the line under the field
   says why (nothing typed: the snackbar) */
function saveAdj() {
  const { t, n, err } = adjRead();
  if (!t) {
    closeSheet();
    snack(T("entry.gone"));
    return;
  }
  if (n == null || err) {
    if (!err) snack(T("common.enterAmount"));
    focusAmt();
    return;
  }
  const id = t.id;
  saveChecked(() => fixSetFirst(entry(id), n), t.date, T("common.saved"), { row: id });
}
/* "+ Add what it was": the Spending form (Received for a fix that added money) on the fix's account and day, "Part of
   the fix" on; saved or closed, back to the fix sheet, drawn again (and from there wherever it was opened from) */
function adjAdd() {
  const t = entry(F.id);
  if (!t) return;
  const id = t.id,
    back = BACKTO;
  BACKTO = {
    screen: V.screen,
    open: () => {
      adjSheet(id);
      BACKTO = back;
    },
  };
  sheetSwap = true;
  txSheet(null, t.amount > 0 ? "income" : "expense", null, {
    cat: null,
    account: t.account,
    amt: "",
    note: "",
    payee: "",
    date: t.date,
    now: false,
    fixOpt: [{ id, on: true }],
  });
}
/* Edit on the account's own sheet goes back there (BACKTO), where it was scrolled to and with its figures as they were
   (PEEK), as an asset's (assetBack) */
function accBack(id) {
  const peek = PEEK,
    top = ($("#sheet .p") || {}).scrollTop;
  return {
    screen: V.screen,
    open: () => {
      if (!acc(id)) return;
      PEEK = peek;
      accOpen(id);
      $("#sheet .p").scrollTop = top || 0;
    },
  };
}
/* account: live balance, set actual balance, archive, history, edit, delete */
function accOpen(id) {
  const a = acc(id);
  if (!a) return;
  const bal = balances()[id],
    start = balances(today())[id],
    own = "acc:" + id, // its own sheet: its figures show (PEEK, core.js)
    card = a.type === "card", // a card is typed as what it owes (-balance): 250 owed is a balance of −250
    now = card ? -bal : bal;
  F = { kind: "acc", id };
  let h =
    '<div class="hero">' +
    emblem(accEmb(a), "cprev") +
    '<div class="t">' +
    esc(typeName(a.type)) +
    " · " +
    esc(a.currency) +
    (a.archived ? " · " + TH("account.archivedSt") : "") +
    '</div><div class="v">' +
    figHTML(card ? cardFig(bal, a.currency) : money(bal, a.currency), own) +
    "</div>" +
    /* a card speaks in what it owes, as on Liabilities: "Owed" or "In credit" under the figure (not while hidden: the
       word would tell which way it goes) */
    (card && !hidden(own)
      ? '<div class="hcap' +
        (shown(bal, a.currency) > 0 ? ' credit">' + TH("liabs.inCredit") : '">' + TH("account.owedCap")) +
        "</div>"
      : "") +
    (start !== bal && !hidden(own) // hidden: what it started the day with would show what it holds
      ? '<div class="t">' +
        TH("account.startedWith", { amount: card ? cardFig(start, a.currency) : money(start, a.currency) }) +
        "</div>"
      : "") +
    "</div>";
  h +=
    '<div class="card"><h3>' +
    TH("account.mismatch") +
    '</h3><p class="muted small" style="margin:0">' +
    TH(card ? "account.owedHint" : "account.mismatchHint") +
    "</p>" +
    amtField("f-actual", a.currency, "", {
      label: T(card ? "account.owed" : "account.actual"),
      placeholder: hidden(own) ? "" : groupDigits(amtPre(now, a.currency)),
      fill: hidden(own) ? "" : amtPre(now, a.currency), // a swipe or an operator starts from it (hintFill)
    }) +
    '<div class="preview" id="fix-prev"></div><div class="gap"></div><button class="btn" data-act="fix-save">' +
    TH("account.update") +
    "</button></div>";
  h +=
    '<div class="gap"></div><div class="row">' +
    (a.archived
      ? '<button class="btn tonal" data-act="acc-unarch">' + icUnarchive() + TH("archive.unarchive") + "</button>"
      : '<button class="btn tonal" data-act="acc-arch">' + icArchive() + TH("account.archive") + "</button>") +
    '<button class="btn tonal" data-act="hist-acc" data-v="' +
    a.id +
    '">' +
    ic("list") +
    TH("common.history") +
    "</button></div>";
  h +=
    '<div class="gap"></div><div class="row"><button class="btn text" data-act="acc-form" data-v="' +
    a.id +
    '">' +
    ic("edit") +
    TH("account.edit") +
    '</button><button class="btn text dng" data-act="acc-del">' +
    ic("delete") +
    TH("common.delete") +
    "</button></div>";
  openSheet(a.name, h);
}
/* the balance "Doesn't match?" asks for: what was typed, or for a card what it owes (250 owed: −250); null when it
   isn't a number */
function fixTarget(a) {
  const v = evalAmt($("#f-actual").value);
  return v == null ? null : a.type === "card" ? rnd(-v) + 0 : v;
}
/* "Doesn't match?": records the difference as a balance fix dated today; one already set today takes it as one
   more step (fixFold: one fix per account per day) */
function saveFix() {
  const a = acc(F.id),
    val = fixTarget(a);
  if (val == null) {
    snack(T("account.typeNow"));
    return;
  }
  const d = rnd(val - balances()[F.id]);
  if (shown(d, a.currency) === 0) {
    snack(T("account.matches"));
    return;
  }
  const id = F.id,
    xid = newId(),
    ts = Date.now(),
    mutate = () => {
      const x = { id: xid, ts, type: "adjust", amount: d, account: id, date: today(), note: "" },
        f = S.txns.find(t => fixFolds(t) && t.account === id && t.date === x.date);
      if (f) fixFold(f, x, S.txns);
      else S.txns.push(x);
    };
  /* a card's says what it owes now, or what it holds in credit (hidden balances: neither, the way it went would show) */
  const msg =
    a.type !== "card" || hidden()
      ? T("account.setTo", { name: a.name, amount: hideFig(money(val, a.currency)) })
      : shown(val, a.currency) > 0
        ? T("account.cardFixedCredit", { name: a.name, amount: money(val, a.currency) })
        : T("account.cardFixedOwe", { name: a.name, amount: money(-val, a.currency) });
  saveChecked(mutate, today(), msg, { row: id });
}
function fixPreview() {
  const el = $("#fix-prev");
  if (!el || !F || F.kind !== "acc") return;
  const a = acc(F.id),
    v = fixTarget(a);
  if (v == null) {
    el.textContent = "";
    return;
  }
  const d = rnd(v - balances()[F.id]),
    amount = money(Math.abs(d), a.currency),
    card = a.type === "card"; // in what it owes: a fix up takes some off
  el.textContent =
    shown(d, a.currency) === 0
      ? T("account.matches")
      : hidden("acc:" + F.id) // the fix's size would give the balance away: only which way it goes
        ? card
          ? T(d > 0 ? "account.cardLess" : "account.cardMore")
          : T(d > 0 ? "fix.optUp" : "fix.optDown", { account: a.name })
        : card
          ? T(d > 0 ? "account.cardTakes" : "account.cardAdds", { amount })
          : T(d > 0 ? "account.fixAdds" : "account.fixRemoves", { amount });
}
/* the main currency: from Settings and the welcome card, and asked first when a new notebook's first account or
   asset is added before one was chosen */
function pickMainCur(next) {
  curPicker(
    S.settings.cur,
    c => {
      S.settings.cur = c;
      V.cur = null;
      commit();
      if (next) next();
    },
    T(S.settings.cur ? "settings.mainCur" : "welcome.yourCur")
  );
}
/* then: what to go on with once a new account is saved (the entry, transfer or loan that needed it); type: a new
   one's type (Liabilities' "Add credit card") */
function accForm(id, then, type) {
  if (!id && !S.settings.cur) return pickMainCur(() => accForm(id, then, type));
  const a = id ? acc(id) : { name: "", type: type || firstType(), currency: S.settings.cur, opening: "" };
  /* balances hidden: an account's starting balance starts empty, and kept as it is unless one is typed (saveAccount) */
  const keep = !!id && hidden("acc:" + id);
  F = {
    kind: "accf",
    id,
    type: a.type,
    cur: a.currency,
    i: a.i || "",
    e: a.e || "",
    col: a.c || typeCol(a.type),
    iSet: !!(a.i || a.e),
    cSet: !!a.c,
    then,
    keep,
  };
  if (!F.i && !F.e) F.i = typeIcon(a.type);
  /* a card's field is what it owes: its opening balance the other way round (−350 shows as 350 owed) */
  const typedOpen = keep || a.opening === "" ? "" : a.type === "card" ? rnd(-a.opening) + 0 : a.opening;
  let h =
    emblemEditor({ i: F.i, e: F.e, c: F.col }) +
    '<label class="field"><span>' +
    TH("common.name") +
    '</span><input id="f-name" value="' +
    esc(a.name) +
    '" placeholder="' +
    TH("account.example") +
    '" maxlength="30"></label>';
  h +=
    '<div class="lbl">' +
    TH("account.type") +
    '</div><div class="chips" id="f-types">' +
    visTypes(a.type)
      .map(k => typeChip(k, a.type))
      .join("") +
    '<button class="chip addnew" data-act="type-new">' +
    ic("add") +
    TH("type.addNew") +
    "</button></div>" +
    ownHint("own-types", "type.ownHint", S.types.length > 0);
  h +=
    '<div class="row"><div class="field"><span>' +
    TH("common.currency") +
    '</span><button class="fieldbtn" id="f-cur" data-act="pick-acccur"><span>' +
    esc(a.currency) +
    "</span>" +
    ic("down") +
    "</button></div>" +
    '<label class="field"><span id="f-open-l">' +
    TH(openLabel(a.type)) +
    '</span><input id="f-open" inputmode="decimal" autocomplete="off" value="' +
    esc(typedOpen) +
    '" placeholder="' +
    (keep ? HIDE_DOTS : "0") +
    '"></label></div>';
  const hint = openHint(a.type);
  h += '<p class="hint" id="f-open-h"' + (hint ? ">" + TH(hint) : " hidden>") + "</p>";
  h +=
    '<div class="gap"></div><button class="btn" data-act="acc-save">' +
    TH(id ? "common.save" : "account.add") +
    "</button>";
  openSheet(T(id ? "account.edit" : "account.new"), h);
}
/* the opening field's label and hint for an account of that type: a card's is what it owes */
const openLabel = type =>
  type === "card" ? (F.id ? "account.owedStart" : "account.owed") : F.id ? "account.opening" : "account.balanceNow";
const openHint = type => (F.id ? "account.openingHint" : type === "card" ? "account.owedNowHint" : "");
/* the form's type changed to or from a card: the opening field turns round (250 a bank has is −250 a card owes), so the
   balance stays what it was, and says what it holds now */
function openFlip(was, now) {
  const inp = $("#f-open"),
    l = $("#f-open-l"),
    h = $("#f-open-h");
  if (!inp || (was === "card") === (now === "card")) return;
  const n = inp.value.trim() ? evalAmt(inp.value) : null;
  if (n != null) inp.value = groupDigits(String(rnd(-n) + 0));
  l.textContent = T(openLabel(now));
  const hint = openHint(now);
  h.textContent = hint ? T(hint) : "";
  h.hidden = !hint;
}
function saveAccount() {
  const name = $("#f-name").value.trim();
  if (!name) {
    snack(T("account.nameIt"));
    return;
  }
  /* its starting balance was hidden and nothing typed: it stays as it was, never 0 (every balance would move) */
  const raw = $("#f-open").value.trim(),
    typed = raw ? evalAmt(raw) : null;
  if (raw && typed == null) {
    snack(T("account.notNumber"));
    return;
  }
  /* a card's is what it owes, kept as its balance the other way round (250 owed: −250; −20 owed: 20 in credit) */
  const o = raw ? (F.type === "card" ? rnd(-typed) + 0 : typed) : F.keep ? acc(F.id).opening : 0;
  const data = {
      name,
      type: F.type,
      currency: F.cur,
      opening: o,
      i: F.iSet ? F.i : "",
      e: F.iSet ? F.e : "",
      c: F.cSet ? F.col : "",
    },
    was = F.id,
    then = F.then;
  /* another currency for an account with entries: a correction of all of them, asked first (change.js, relabelAsk) */
  const cur = was && F.cur !== acc(was).currency && accUsers(was).length ? F.cur : "",
    edit = () => {
      if (cur) relabel(was, cur);
      Object.assign(acc(was), data);
    };
  const go = () => {
    /* an edit: "Saved" with Undo, as an asset's (a starting balance typed over the old one can be taken back) */
    if (was) {
      const back = undoBack();
      closeSheet();
      withUndo(T("common.saved"), edit, null, back);
      return;
    }
    const first = !activeAccounts().length,
      first1 = !S.accounts.length && !then && !S.settings.homeAsked; // a new notebook: what goes on Home is asked next
    const nid = newId(),
      add = () => S.accounts.push(Object.assign({ id: nid, archived: false }, data));
    if (!first && !then) {
      closeSheet();
      withUndo(T("account.added", { name }), add);
      return;
    }
    add();
    if (first) S.settings.lastCheck = today(); // its balance was just typed: no "do they still match?" today
    if (first1) S.settings.homeAsked = true;
    closeSheet();
    commit();
    if (first) scrollTo(0, 0); // the welcome page was scrolled: Home starts at its top
    if (first1) return firstUse();
    snack(T("account.added", { name }));
    if (then) then(nid);
  };
  const ask = () => (cur ? relabelAsk(was, cur, edit, go) : go());
  if (o < 0 && data.type !== "card" && !(was && acc(was).opening === o))
    askDialog(
      T("account.belowZero"),
      T("account.belowZeroQ", { name, amount: signed(o, data.currency) }),
      T("common.saveAnyway"),
      ask,
      { cancel: T("common.goBack") }
    );
  else ask();
}
/* Delete, on the account's panel (docs/design.md, dialogs): an unused account goes at once, with Undo; a used one asks
   first: Move its entries to… (accMovePick), Delete it and its entries, Cancel or Archive. Where transfers link it with
   other accounts, a switch keeps their balances as they are (dropAccount's keep), on at first, and its line says what
   they become either way. One with a loan's entries can't be deleted with them, only moved or archived: the loan would
   lose its draws or payments. History's filter on it goes with it; Undo (withUndo) restores the rest exactly. */
let ACC_DEL = /** @type {{id: string, keep: boolean, after: any} | null} */ (null);
const accGoneFx = id =>
  aroundTile("acc-open", id, [acc(id).type === "card" ? '[data-act="card-new"]' : '[data-act="acc-form"]']);
function accUnfilter(id) {
  ["acc", "from", "to"].forEach(k => {
    if (HF[k] === id) HF[k] = "";
  });
}
/* the open accounts whose entries another's could be: in its currency */
const accMoveTo = id => activeAccounts().filter(a => a.id !== id && a.currency === acc(id).currency);
function deleteAccount(id) {
  const a = acc(id);
  if (!a) return;
  const { name } = a,
    count = accUsers(id).length,
    fx = accGoneFx(id),
    loans = accLoans(id),
    one = count === 1,
    go = (msg, keep) => {
      closeSheet();
      withUndo(
        msg,
        () => {
          dropAccount(id, keep);
          accUnfilter(id);
        },
        fx
      );
    };
  if (!count) return go(T("common.deleted"), false);
  ACC_DEL = { id, keep: true, after: loans.length ? balances() : balancesAfter(() => dropAccount(id, false)) };
  const has = k => S.txns.some(t => t.type === k && t.account === id),
    others = accDelOthers(), // none with a loan: nothing can be deleted
    buttons = [];
  if (accMoveTo(id).length)
    buttons.push({ role: "keep", label: T(one ? "account.moveOne" : "account.moveAll"), run: () => accMovePick(id) });
  if (!loans.length)
    buttons.push({
      role: "destroy",
      label: T("account.deleteAll", { count }),
      run: () => go(T("account.deletedAll", { name, count }), others.length > 0 && !!ACC_DEL && ACC_DEL.keep),
    });
  buttons.push({ role: "out", label: T("common.cancel") });
  if (!a.archived)
    buttons.push({
      role: "alt",
      label: T("account.archive"),
      icon: icArchive(),
      run: () => {
        closeSheet();
        setArchived(id, true);
      },
    });
  choiceDialog(
    T("account.deleteQ", { name }),
    loans.length > 1
      ? T("account.usedByLoans", { count: loans.length })
      : loans.length
        ? T(loans[0].kind === "lend" ? "account.usedByLend" : "account.usedByLoan", { who: loanWho(loans[0]) })
        : T("account.uses", { count }) +
          (has("expense")
            ? " " + T(one ? "account.delSpendOne" : has("income") ? "account.delBoth" : "account.delSpend")
            : has("income")
              ? " " + T(one ? "account.delGotOne" : "account.delGot")
              : ""),
    buttons,
    {
      pair: !a.archived,
      html: others.length
        ? '<button class="fxo cdsw" role="switch" data-act="acc-keep" aria-describedby="cdsw-s"><span class="mid"><span class="t">' +
          (others.length > 1 ? TH("account.keepOthers") : TH("account.keepOne", { account: others[0].name })) +
          '</span><span class="s" id="cdsw-s"></span></span><span class="sw" aria-hidden="true"></span></button>'
        : "",
    }
  );
  accKeepSync();
}
/* the other accounts whose balance would change if the transfers went too */
function accDelOthers() {
  const b = balances(),
    { id, after } = ACC_DEL;
  return S.accounts.filter(a => a.id !== id && Math.abs(after[a.id] - b[a.id]) > 0.0005);
}
/* the switch in that question, tapped */
function accKeepToggle() {
  if (!ACC_DEL) return;
  ACC_DEL.keep = !ACC_DEL.keep;
  accKeepSync();
}
/* its line: what the other accounts come to; balances hidden, only whether they stay */
function accKeepSync() {
  const el = $("#pop .cdsw");
  if (!el || !ACC_DEL) return;
  const { keep, after } = ACC_DEL,
    others = accDelOthers(),
    [x, y] = others,
    now = balances()[x.id],
    b = keep ? now : after[x.id],
    amount = x.type === "card" ? cardFig(b, x.currency) : money(b, x.currency);
  el.setAttribute("aria-checked", String(keep));
  el.querySelector(".s").textContent =
    others.length > 2
      ? T(keep ? "account.manyStay" : "account.manyChange", { count: others.length })
      : y
        ? T(keep ? "account.twoStay" : "account.twoChange", { a: x.name, b: y.name })
        : hidden()
          ? T(keep ? "fix.optStaysHidden" : b > now ? "fix.optUp" : "fix.optDown", { account: x.name })
          : T(keep ? "account.staysAt" : "account.backTo", { account: x.name, amount });
}
/* Move its entries to…: the other open accounts in its currency; Move (on once one is picked, the only one already is)
   joins the two (moveAccount), asking first when that takes the other one below zero, as a save does */
function accMovePick(id) {
  const a = acc(id),
    { name } = a,
    count = accUsers(id).length,
    fx = accGoneFx(id),
    to = accMoveTo(id),
    bal = balances()[id],
    amount = money(Math.abs(bal), a.currency);
  MOVE_TO = null;
  askDialog(
    T("category.moveTitle", { count }),
    hidden() || !shown(bal, a.currency)
      ? T("account.moveThen", { name })
      : T(bal > 0 ? "account.moveHas" : "account.moveOwes", { name, amount }),
    T("category.move"),
    () => {
      const into = MOVE_TO;
      if (!into) return;
      guardOverdraw(
        () => moveAccount(id, into),
        today(),
        () => {
          closeSheet();
          withUndo(
            T("account.moved", { name, count }),
            () => {
              moveAccount(id, into);
              accUnfilter(id);
            },
            fx
          );
        }
      );
    },
    { html: accChips("acc-mv", "", null, to), off: true }
  );
  if (to.length === 1) pickMoveTo("acc-mv", to[0].id);
}
/* then: after a new one is saved, gets its id (the entry form's Add, txQuickAdd); more: a new one goes under More */
function catForm(id, kind, then, more) {
  const used = new Set(S.cats.map(x => String(x.c).toLowerCase())),
    free = PALETTE.find(x => !used.has(x)) || PALETTE[S.cats.length % PALETTE.length];
  const c = id
    ? S.cats.find(x => x.id === id) || offeredCat(id)
    : { name: "", e: "🏷️", i: "label", c: free, kind: kind === "in" ? "in" : "out" };
  if (!c) return;
  F = { kind: "catf", id, ck: c.kind, col: c.c, i: c.i || "", e: c.e, then, more };
  let h = emblemEditor(c);
  h +=
    '<label class="field"><span>' +
    TH("common.name") +
    '</span><input id="f-cname" value="' +
    esc(catName(c)) +
    '" maxlength="16" placeholder="' +
    TH(c.kind === "in" ? "category.exampleIn" : "category.exampleOut") +
    '"></label>';
  /* a new one from Settings: on Home, or under More (off by itself with Home full). One added from a chooser or the entry
     form goes where it was added; an old one moves in For Home and Inside More */
  if (!id && !then) {
    F.home = !homeFull(c.kind);
    h +=
      '<div class="gap"></div><div class="list"><div class="setrow"><span class="mid"><div>' +
      TH("category.showHome") +
      '</div><div class="s">' +
      TH("category.showHomeOff") +
      '</div></span><button class="sw" role="switch" data-act="cat-home" aria-checked="' +
      F.home +
      '" aria-label="' +
      TH("category.showHome") +
      '"></button></div></div>';
  }
  /* an edit: ✓ Save changes, Delete (hiding one is a tick taken off in Inside More) */
  h +=
    '<div class="gap"></div><div class="gap"></div><button class="btn" data-act="cat-save">' +
    (id ? ic("check") + TH("common.saveChanges") : TH("category.add")) +
    "</button>";
  if (id)
    h += '<div class="gap"></div><button class="btn danger" data-act="cat-del">' + TH("common.delete") + "</button>";
  openSheet(T(id ? "category.edit" : c.kind === "in" ? "category.newIn" : "category.newOut"), h);
}
function saveCat() {
  const name = $("#f-cname").value.trim(),
    e = F.e || "🏷️",
    i = F.i,
    then = F.then; // read before closeSheet() clears F
  if (!name) {
    snack(T("common.nameIt"));
    return;
  }
  if (F.id) {
    const id = F.id,
      c = S.cats.find(x => x.id === id) || offeredCat(id),
      d = builtIn(id);
    /* a built-in name left as shown keeps its English default, so it goes on following Tally's language */
    const keep = d && c.name === d.name && name === catName(c),
      col = F.col;
    closeSheet();
    withUndo(T("common.saved"), () => {
      if (!S.cats.includes(c)) S.cats.push(c); // one only offered so far (Inside More's pencil)
      Object.assign(c, { name: keep ? c.name : name, e, i, c: col });
    });
    return;
  }
  const c = { id: "c" + newId(), name, e, i, c: F.col, kind: F.ck };
  if (F.more || F.home === false || homeFull(F.ck)) c.home = false; // under More: added there, chosen, or Home is full
  const msg = T(c.home === false ? "category.addedMore" : "category.added", { name: catName(c) }),
    add = () => {
      const lastVis = S.cats.map(x => x.kind === c.kind && !x.hidden).lastIndexOf(true);
      S.cats.splice(lastVis + 1, 0, c);
    };
  closeSheet();
  if (!then) return withUndo(msg, add);
  add(); // for the entry it was made in, which has it now: no Undo
  commit();
  snack(msg);
  then(c.id);
}
/* The entries that use category id: spending and received ones filed under it, archived ones too. An add-on is part
   of its entry: a purchase's charge goes with its purchase; any other add-on's stored category (a transfer's charge in
   "fees", a tip in "otherin") is only for older versions and the CSV, never a use. Transfers, loans' entries and
   balance fixes have no category (migrate()). */
const catUsers = id => S.txns.filter(t => (t.type === "expense" || t.type === "income") && t.cat === id && !isAddOn(t));
/* the last one of its kind on Home can't be deleted */
const lastHome = c => !c.hidden && c.home !== false && homeCats(c.kind).length <= 1;
/* a new category's Show on Home switch: with 24 there it can't go on */
function catHomeToggle(el) {
  if (!F.home && homeFull(F.ck)) {
    snack(T("category.homeMax", { count: HOME_MAX }));
    return;
  }
  F.home = !F.home;
  el.setAttribute("aria-checked", String(F.home));
}
/* Delete (docs/design.md, dialogs): an unused category goes at once with Undo; a used one asks first, with what its
   entries hold and what deleting them does to the balances, then Move its entries to… (catMovePick), Delete it and its
   entries (as History's Delete: deleteEntries) or Cancel. Undo (withUndo) restores the category in its place and every
   entry with its links. History's filter on it is dropped. */
function deleteCat() {
  const c = S.cats.find(x => x.id === F.id) || offeredCat(F.id);
  if (!c) return;
  if (lastHome(c)) {
    snack(T("category.keepOne"));
    return;
  }
  const name = catName(c),
    list = catUsers(c.id),
    count = list.length,
    fx = aroundTile("cat-edit", c.id, ['[data-act="cat-new"][data-v="' + c.kind + '"]']),
    gone = () => {
      S.cats = S.cats.filter(x => x.id !== c.id);
      /* a built-in one stays deleted (migrate() gives back, and rareFor() offers, only the ones not listed) */
      if (builtIn(c.id)) S.settings.goneCats = (S.settings.goneCats || []).filter(id => id !== c.id).concat(c.id);
      if (HF.cat === c.id) HF.cat = "";
    };
  if (!count) {
    closeSheet();
    withUndo(T("common.deleted"), gone, fx);
    return;
  }
  choiceDialog(T("category.deleteQ", { name }), catUseText(c, list), [
    {
      role: "keep",
      label: T(count === 1 ? "category.moveOne" : "category.moveAll"),
      run: () => catMovePick(c, count, gone, fx),
    },
    {
      role: "destroy",
      label: T("category.deleteAll", { count }),
      run: () => {
        closeSheet();
        withUndo(
          T("category.deletedAll", { name, count }),
          () => {
            deleteEntries(list.map(t => t.id));
            gone();
          },
          fx
        );
      },
    },
    { role: "out", label: T("common.cancel") },
  ]);
}
/* what a used category's entries hold and what deleting them does: "3 entries use it ($12.00 in all). Deleting them
   puts $12.00 back in Cash." The money is what the balances would really change by
   (balancesAfter(): a purchase's charge goes too, and what an entry took from a balance fix goes back to the fix),
   in the account it changes or "their accounts". With balances hidden, or more than one currency, no figures. */
function catUseText(c, list) {
  const count = list.length,
    curOf = t => (acc(t.account) || {}).currency,
    all = list.concat(list.map(addOnOf).filter(a => a && a.type === "expense")),
    curs = new Set(all.map(curOf)),
    b0 = balances(),
    b1 = balancesAfter(() => deleteEntries(list.map(t => t.id)));
  const moved = S.accounts.filter(a => Math.abs(b1[a.id] - b0[a.id]) > 0.0005),
    one = curs.size === 1 && !hidden() && [...curs][0],
    sum = rnd(all.reduce((s, t) => s + t.amount, 0)),
    uses = one ? T("category.uses", { count, amount: money(sum, one) }) : T("category.usesNoSum", { count });
  if (!moved.length) return uses + " " + T("fix.deleteStays");
  const cur = new Set(moved.map(a => a.currency)).size === 1 && !hidden() && moved[0].currency,
    back = c.kind !== "in",
    amount = cur && money(Math.abs(rnd(moved.reduce((s, a) => s + b1[a.id] - b0[a.id], 0))), cur);
  if (!amount) return uses + " " + T(moved.length > 1 ? "entries.warnMany" : "entries.warnOne");
  return (
    uses +
    " " +
    (moved.length > 1
      ? T(back ? "category.putsBackAll" : "category.takesOutAll", { amount })
      : T(
          back
            ? count === 1
              ? "category.putsBackOne"
              : "category.putsBack"
            : count === 1
              ? "category.takesOutOne"
              : "category.takesOut",
          { amount, account: moved[0].name }
        ))
  );
}
/* Move its entries to…: the other shown categories of its kind as the entry form's grid; Move (on once one is picked)
   files every entry under it, a purchase's charge with its purchase, so no balance moves, then deletes the category */
function catMovePick(c, count, gone, fx) {
  const name = catName(c),
    tiles = S.cats
      .filter(x => x.kind === c.kind && !x.hidden && x.id !== c.id)
      .map(
        x =>
          '<button class="cat" data-act="cat-mv" data-v="' +
          esc(x.id) +
          '" aria-pressed="false">' +
          emblem(x, "ci") +
          '<span class="cn" dir="auto">' +
          esc(catName(x)) +
          "</span></button>"
      )
      .join("");
  MOVE_TO = null;
  askDialog(
    T("category.moveTitle", { count }),
    T("category.moveThen", { name }),
    T("category.move"),
    () => {
      const to = MOVE_TO;
      if (!to) return;
      closeSheet();
      withUndo(
        T("category.moved", { name, count }),
        () => {
          catUsers(c.id).forEach(t => {
            t.cat = to;
            const a = addOnOf(t);
            if (a && a.type === "expense") a.cat = to;
          });
          gone();
        },
        fx
      );
    },
    { html: '<div class="catgrid mvgrid">' + tiles + "</div>", off: true }
  );
}
/* a category or an account picked in a Move picker (catMovePick, accMovePick): marked, and Move goes on */
let MOVE_TO = /** @type {string | null} */ (null);
function pickMoveTo(act, id) {
  MOVE_TO = id;
  setPressed(act, id, "#pop");
  const b = $('#pop [data-act="ask-ok"]');
  if (b) b.disabled = false;
}
/* the period's entries in a sheet; coming back to it (at: the ids of the row that was in view and the row to focus;
   was: how many entries it had drawn), its rows are drawn through those (drawTo), the rest as the end comes near */
function entriesSheet(at, was) {
  RBC = LPC = null;
  V.open = "";
  rowsClose($("#app")); // one open row at a time: not the page's behind this list
  const list = periodTxns().sort(byNewest);
  openSheet(
    periodLabel(),
    '<div id="ent-list"></div>' +
      dayList(list, "#sheet", drawTo(list, at, was)) +
      '<div class="gap"></div><button class="btn text" data-act="go" data-v="history">' +
      TH("entries.fullHistory") +
      "</button>"
  );
  dayWatch("#sheet");
}
function saveTx() {
  const v = readVals(),
    amt = evalAmt(v.amount);
  if (!F.cat) {
    snack(T("entry.pickCat"));
    return;
  }
  if (!(shown(amt, (acc(F.account) || {}).currency) > 0) && !asStored(amt)) {
    snack(T("common.enterAmount"));
    return;
  }
  if (!acc(F.account)) {
    snack(T("common.pickAccount"));
    return;
  }
  /* a purchase's charge: an empty card, or one that shows as 0, saves none (and an edit's goes) */
  const inc = F.type === "income",
    ao = inc ? {} : addOnAmounts($("#sheet .p"), acc(F.account).currency);
  if (!ao) return;
  const fee = ao.charge || 0;
  if (!v.date) {
    snack(T("common.pickDate"));
    return;
  }
  if (F.id && !S.txns.some(x => x.id === F.id)) {
    closeSheet();
    snack(T("entry.gone"));
    return;
  }
  const t = { type: F.type, amount: amt, account: F.account, cat: F.cat, date: v.date, note: (v.note || "").trim() },
    payee = (v.payee || "").trim(); // the box takes 40 characters; a longer one (an old backup) stays as written
  if (payee) t.payee = payee;
  const id = F.id,
    nid = newId(),
    mutate = txMutate(id, t, fee, nid, Date.now());
  if (!inc && !tryChange(mutate)) {
    snack(T("charge.notNumber")); // never saved without the charge it was given
    return;
  }
  /* the entry, and taken out of a balance fix where its switch is on (fixSave) */
  const { m, said } = fixSave(
    mutate,
    () => entry(id || nid),
    id
      ? T("common.saved")
      : signed(inc ? amt : -rnd(amt + fee), acc(t.account).currency) + // the total, as the row shows it
          " · " +
          catName(cat(t.cat))
  );
  guardOverdraw(m, t.date, () => {
    // the account to offer next time, once saved (not when Go back answers a question)
    if (t.type === "income") S.settings.lastAccIn = t.account;
    else S.settings.lastAcc = t.account;
    showName("payees", payee, id ? entry(id).payee : "");
    closeSheet();
    withUndo(said, m, { row: id || nid, cat: t.cat });
  });
}
/* Spending's or Received's change: entry t (an edit of entry id gives what it took out of a balance fix back first, as its
   switch may take it out again; a new one gets nid and ts), then a purchase's charge fee (its account, day and
   category; false when it is refused) */
const txMutate = (id, t, fee, nid, ts) =>
  id
    ? () => {
        const old = entry(id);
        if (old.type !== t.type) return toKind(id, t.type === "income" ? "in" : "out", { ...t, charge: fee });
        fixGiveBack(old);
        Object.assign(old, t);
        if (!t.payee) delete old.payee; // cleared
        return t.type === "income" || setAddOn(old, "charge", fee);
      }
    : () => {
        const n = Object.assign({ id: nid, ts }, t);
        S.txns.push(n);
        return t.type === "income" || setAddOn(n, "charge", fee);
      };
function saveTr() {
  const v = readVals(),
    fa = acc(F.from),
    ta = acc(F.to);
  if (!fa || !ta) {
    snack(T("transfer.pickBoth"));
    return;
  }
  if (F.from === F.to) {
    snack(T("transfer.pickTwo"));
    return;
  }
  const amt = evalAmt(v.amount);
  if (!(shown(amt, fa.currency) > 0) && !asStored(amt)) {
    snack(T("transfer.enterSent"));
    return;
  }
  const diff = trTwo();
  let got = null;
  if (diff) {
    got = evalAmt(v.toAmount);
    if (!(shown(got, ta.currency) > 0) && !asStored(got)) {
      snack(T("transfer.enterArrived", { cur: ta.currency }));
      return;
    }
  }
  /* the transfer charge: an empty card, or one that shows as 0, saves none */
  const ao = addOnAmounts($("#sheet"), fa.currency);
  if (!ao) return;
  const fee = ao.xcharge || 0;
  if (!v.date) {
    snack(T("common.pickDate"));
    return;
  }
  const id = F.id,
    nid = newId(),
    x = { amount: amt, account: F.from, to: F.to, date: v.date, note: (v.note || "").trim() };
  if (diff) x.toAmount = got;
  const mutate = trMutate(id, x, fee, nid, Date.now());
  if (!tryChange(mutate)) {
    snack(T("charge.notNumber")); // never saved without the charge it was given
    return;
  }
  /* the transfer, and taken out of a balance fix on each side whose switch is on (fixSave) */
  const { m, said } = fixSave(
    mutate,
    () => entry(id || nid),
    /* its charge named as a loan payment's snackbar names it ("Paid back $50.00 + $1.00 transfer charge") */
    id
      ? T("common.saved")
      : T(fee > 0 ? "transfer.doneX" : "transfer.done", {
          amount: money(amt, fa.currency),
          account: ta.name,
          charge: money(fee, fa.currency),
        })
  );
  saveChecked(m, x.date, said, { row: id || nid });
}
/* a transfer's change: x ({amount, account, to, date, note, toAmount between two currencies}) as entry id (an edit
   gives what it took out of balance fixes back first, as its switches may take it out again) or as a new one (nid, ts),
   then its transfer charge fee: from From, on its day, just after it; none when 0 (false when it is refused) */
const trMutate = (id, x, fee, nid, ts) => () => {
  let t = id ? entry(id) : null;
  if (t && t.type !== "transfer") return toKind(id, "tr", { ...x, charge: fee });
  if (t) fixGiveBack(t);
  else {
    t = { id: nid, ts };
    S.txns.push(t);
  }
  Object.assign(t, { type: "transfer" }, x);
  if (x.toAmount == null) delete t.toAmount;
  return setAddOn(t, "charge", fee);
};
/* Deleting asks first, once for a whole selection (ids: History's rows, so its count is theirs; an add-on goes with its
   entry): the title, one line warning what Delete changes (an account's balance, both accounts' for a transfer, and the
   loan for a loan or lending entry), then Delete (go(false)), Cancel and Archive (go(true): the entries leave History and nothing
   else changes, archiveEntries()). o.archive false leaves Archive out (for entries already archived). A loan's only draw takes the whole loan with it (deleteEntries): "Delete Sam’s lending?", what goes,
   Cancel · Delete.
   Cancel and Back change nothing; the focus goes back to the Delete that asked. */
function deleteAsk(ids, go, o = {}) {
  const count = ids.length,
    t = count === 1 && entry(ids[0]),
    l = t && t.type === "loan" && t.principal && !isAddOn(t) && loan(t.loan),
    li = l && loanInfo(l);
  if (li && li.draws.length <= 1) {
    const lend = l.kind === "lend",
      n = li.pays.length;
    choiceDialog(
      T(lend ? "loan.delLendQ" : "loan.delBorrowQ", { who: loanWho(l) }),
      n ? T("loan.onlyPays", { count: n }) : "",
      [
        { role: "out", label: T("common.cancel") },
        { role: "destroy", label: T("common.delete"), run: () => go(false) },
      ],
      { row: true }
    );
    return;
  }
  const lend = t && t.type === "loan" && (loan(t.loan) || {}).kind === "lend",
    warn =
      tradeWarn(ids) ||
      (count > 1
        ? "entries.warnMany"
        : lend
          ? "entries.warnLend"
          : t && t.type === "loan"
            ? "entries.warnBorrow"
            : t && t.type === "transfer"
              ? "entries.warnTransfer"
              : "entries.warnOne");
  /* a balance fix's linked entries stay, without their links (deleteEntries) */
  const stays =
      ["entries.warnOne", "entries.warnTransfer", "entries.warnMany"].includes(warn) &&
      ids.every(id => fixCovers(entry(id) || {})),
    sel = new Set(ids),
    linked = S.txns.filter(
      x => !sel.has(x.id) && ((x.fromFix && sel.has(x.fromFix)) || (x.fromFix2 && sel.has(x.fromFix2)))
    ).length,
    arch = o.archive !== false;
  choiceDialog(
    count === 1 ? T("entries.delThis") : T("entries.delTitle", { count }),
    T(t && isMoved(t) ? "tx.movedDel" : stays ? "fix.deleteStays" : warn, { name: t ? tradeName(t) : "" }) +
      (linked ? " " + T("fix.deleteLinked", { count: linked }) : ""),
    [
      { role: "destroy", label: T("common.delete"), run: () => go(false) },
      { role: "out", label: T("common.cancel") },
      ...(arch ? [{ role: "alt", label: T("account.archive"), icon: icArchive(), run: () => go(true) }] : []),
    ],
    { pair: arch }
  );
}
/* Delete in an opened row: the entry goes with its fee (and a loan's only draw takes its loan), with an Undo, as in
   History's selection, unless loanBlock() refuses it (Archive is offered, but not for an entry already
   archived, the Archived screen, nor a loan's only draw); the list is drawn again where it was */
function rowDelete(id) {
  const t = entry(id);
  if (!t) return;
  /* the entries sheet drawn again, where it was scrolled to: after the delete, and after its Undo, which closes the
     layers first (events.js), so it opens the sheet again only if it was open when Undo was tapped (not when it was
     closed meanwhile) and the screen is the same. The Summary is drawn again after the delete; its Undo brings it
     back itself (withUndo). The screen's list (History, the Archived screen, Home's pane) is drawn again by the change
     itself (render) */
  const sm = !!$("#sheet #sm"),
    own = F && F.kind === "asset" && $("#sheet .trades") ? { id: F.id, peek: PEEK } : null, // an asset's own sheet
    top = own ? $("#sheet .p").scrollTop : 0,
    p = $("#sheet #ent-list") && $("#sheet .p"),
    scroll = p ? p.scrollTop : 0,
    a = p && rowAnchor(p, p),
    was = dayDrawn("#sheet"),
    screen = V.screen,
    /* where the row sat in the sheet's panel, else in the window (the page scrolls): after the delete, the row that
       follows takes that spot, and after its Undo the row itself (a scroll offset alone doesn't hold in a list drawn
       anew, deep in a year; nor does render()'s rowAnchor, when the row in view is the one deleted) */
    el = (p || $("#app")).querySelector('.tx.en[data-v="' + CSS.escape(id) + '"]'),
    at = el ? el.getBoundingClientRect().top - (p ? p.getBoundingClientRect().top : 0) : null,
    redraw = (undone, listed, row) => {
      if (own) {
        if (undone && (V.screen !== screen || $("#sheet").innerHTML)) return;
        if (!assetBy(own.id))
          closeSheet(); // it went with its only buy
        else assetAgain(own.id, own.peek, top, undone ? id : "");
        return;
      }
      if (sm) {
        if (!undone) smRender();
        return;
      }
      if (undone && ((p && listed !== "entries") || V.screen !== screen || $("#sheet").innerHTML)) return;
      if (p) entriesSheet([a && a.v, id, row], was);
      const q = p ? $("#sheet .p") : null;
      if (p && !q) return;
      if (q) q.scrollTop = scroll;
      if (!row || at == null || !drawThrough(q ? $("#sheet") : $("#app"), row)) return;
      if (!q) HOLDS.forEach(stop => stop()); // the row render() held in the window goes: this one takes the spot
      toAnchor({ v: row, top: at }, q || $("#app"), q || undefined);
    };
  deleteAsk(
    [id],
    arch => {
      const no = !arch && loanBlock([id]); // archiving never changes a loan: only Delete can be refused
      if (no) {
        snack(no);
        return;
      }
      /* the rows that went (an add-on is inside its entry), archived or not: more than this one when a loan's
         payments go too */
      let n = 0;
      const to = rowsAround([id]);
      withUndo(
        () => (arch ? T("entries.archived") : n > 1 ? T("history.deleted", { count: n }) : T("common.deleted")),
        () => {
          n = entryRows(S.txns).length;
          if (arch) archiveEntries([id], true);
          else deleteEntries([id]);
          n -= entryRows(S.txns).length;
          V.open = "";
        },
        null,
        listed => redraw(true, listed, id) // Undo: the row back in its own place
      );
      redraw(false, false, (to.find(x => x && x.row && x.row !== id) || {}).row); // the next row in its place
      landFocus(sm ? to.concat("#sm .smx", '#sm [data-act="sm-open"]') : to); // the Summary: its part's last went
    },
    { archive: !t.archived }
  );
}
