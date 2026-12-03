/*
 * addons.js — Charges and extras (docs/specs/charges.md): the card the entry, transfer and loan forms share
 * (addOnCard), opening and closing its rows, reading what is typed in them, and where a form's preview sits.
 */
"use strict";

/* Charges and extras (docs/specs/charges.md → The buttons, The card, Previews): each kind's words and the field it
   fills ("f-" + f: "f-charge", "f-extra") */
const ADDON = {
  xcharge: {
    f: "charge",
    add: "xcharge.label",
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
    out[k] = keptAmt(n, cur);
  }
  return out;
}
/* What a save keeps of amount n in currency cur: n, or 0 when it isn't a number or shows as 0 or less there (the forms'
   check, shown(n, cur) > 0: ¥0.4 saves as nothing), so a preview never counts what won't be saved */
const keptAmt = (n, cur) => (n != null && shown(n, cur) > 0 ? n : 0);
/* what each open row of the card in sc adds to its form's preview, {xcharge: 10}: what saving it keeps
   (addOnAmounts()), 0 for a row that is empty, not yet a number, below 0 or shown as 0 in cur */
const addOnKept = (sc, cur) =>
  Object.fromEntries(Object.entries(addOnTexts(sc)).map(([k, v]) => [k, keptAmt(evalAmt(v), cur)]));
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
/* "+ Transfer charge" and the others: the row opens in the button's place with its field focused (Android's keyboard,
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
