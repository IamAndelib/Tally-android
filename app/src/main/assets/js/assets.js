/*
 * assets.js — Other assets (gold, a coin, land, a laptop): their form, and the quantity × price an asset can have
 * (docs/decisions.md, #60 and #72). An asset's `value` stays its worth, which everything else reads; `qty`, `unit`,
 * `price` (of one) and `asOf` (the day of the price or worth) are beside it only when it has them.
 */
"use strict";

/* quantity × price as a worth, or null when that is past what an amount keeps */
const assetWorth = (qty, price) => amtOk(rnd(qty * price));
/* "20 g", "0.025 BTC", "3" in the phone's number format; "" for an asset without a quantity */
let QTY_NF = null;
function qtyFig(x) {
  if (!x.qty) return "";
  QTY_NF = QTY_NF || new Intl.NumberFormat(LOC.fmt, { maximumFractionDigits: 8 });
  return QTY_NF.format(x.qty) + (x.unit ? "\u00a0" + x.unit : "");
}
/* a price as money() writes it, with every decimal it has when that is more than the currency's own ($0.00001234) */
function priceFig(n, cur) {
  if (shown(n, cur) === n) return money(n, cur);
  const k = cur + "|p";
  let f = NF.get(k);
  if (!f) {
    const own = NF.get(cur);
    if (!own) return cur + " " + qtyFig({ qty: n }); // a currency this phone doesn't know
    const o = own.resolvedOptions();
    f = new Intl.NumberFormat(LOC.fmt, {
      style: "currency",
      currency: cur,
      currencyDisplay: o.currencyDisplay,
      minimumFractionDigits: o.minimumFractionDigits,
      maximumFractionDigits: 8,
    });
    f.sym = own.sym;
    NF.set(k, f);
  }
  return fmtSym(f, n);
}
/* What a save's asset x has of a quantity (migrate()): qty, unit and price together or not at all. They go when one
   isn't a number, or when quantity × price isn't the worth saved (a file changed by hand: the worth wins), give or take
   what a price cut at 8 decimals loses over a big quantity. */
function assetQty(x, value) {
  const num = n => typeof n === "number" && amtOk(n) != null,
    qty = num(x.qty) ? keepDp(x.qty, 8) : 0;
  if (!(qty > 0) || !num(x.price)) return {};
  const price = keepDp(x.price, 8),
    unit = typeof x.unit === "string" ? unitText(x.unit) : "";
  if (Math.abs(qty * price - value) > 0.001 + qty * 5e-9) return {};
  return { qty, ...(unit ? { unit } : {}), price };
}
/* a unit as it is kept: trimmed, 12 characters at most (an emoji, two of them, never cut in half) */
const UNIT_MAX = 12;
const unitText = s => {
  let out = "";
  for (const ch of s.trim()) {
    if (out.length + ch.length > UNIT_MAX) break;
    out += ch;
  }
  return out.trim();
};
function assetForm(id) {
  if (!id && !S.settings.cur) return pickMainCur(() => assetForm());
  const x = id
    ? S.assets.find(a => a.id === id)
    : { name: "", e: "", i: "diamond", c: "#a646c9", value: "", currency: S.settings.cur };
  if (!x) return;
  /* balances hidden: an asset's value starts empty, and kept as it is unless one is typed (saveAsset) */
  const keep = !!id && hidden("asset:" + id);
  F = { kind: "assetf", id, cur: x.currency, i: x.i || "", e: x.e || "", col: x.c || "#a646c9", keep };
  let h =
    emblemEditor({ i: F.i, e: F.e, c: F.col }) +
    '<label class="field"><span>' +
    TH("common.name") +
    '</span><input id="f-aname" value="' +
    esc(x.name) +
    '" maxlength="30" placeholder="' +
    TH("asset.example") +
    '"></label>';
  h +=
    '<div class="row"><div class="field"><span>' +
    TH("common.currency") +
    '</span><button class="fieldbtn" id="f-cur" data-act="pick-assetcur"><span>' +
    esc(x.currency) +
    "</span>" +
    ic("down") +
    "</button></div>" +
    '<label class="field"><span>' +
    TH("asset.worth") +
    '</span><input id="f-aval" inputmode="decimal" autocomplete="off" value="' +
    esc(keep ? "" : x.value) +
    '" placeholder="' +
    (keep ? HIDE_DOTS : "0") +
    '"></label></div>';
  h +=
    '<div class="gap"></div><div class="gap"></div><button class="btn" data-act="asset-save">' +
    TH(id ? "common.save" : "asset.add") +
    "</button>";
  if (id)
    h += '<div class="gap"></div><button class="btn danger" data-act="asset-del">' + TH("common.delete") + "</button>";
  openSheet(T(id ? "asset.edit" : "asset.new"), h);
}
function saveAsset() {
  const name = $("#f-aname").value.trim(),
    raw = $("#f-aval").value.trim(),
    val = raw ? evalAmt(raw) : 0;
  if (!name) {
    snack(T("common.nameIt"));
    return;
  }
  if (val == null) {
    snack(T("asset.notNumber"));
    return;
  }
  /* its value was hidden and nothing typed: it stays as it was, never 0 */
  const data = { name, i: F.i, e: F.e, c: F.col, ...(F.keep && !raw ? {} : { value: val }), currency: F.cur },
    id = F.id;
  closeSheet();
  /* "Gold added" for a new one, "Saved" for a change, with Undo: a new value typed over the old one can be taken back */
  withUndo(T(id ? "common.saved" : "asset.added", { name }), () => {
    const x = id && S.assets.find(a => a.id === id);
    if (x) Object.assign(x, data);
    else S.assets.push(Object.assign({ id: newId() }, data));
  });
}
function deleteAsset() {
  const id = F.id;
  closeSheet();
  withUndo(T("common.deleted"), () => {
    S.assets = S.assets.filter(x => x.id !== id);
  });
}
