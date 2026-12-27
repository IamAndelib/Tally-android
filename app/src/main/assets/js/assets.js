/*
 * assets.js — Other assets (gold, a coin, land, a laptop): their form and own sheet, and the quantity × price one can have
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
   what a price cut at 8 decimals loses over a big quantity, or one cut at numText()'s 15 digits in a big worth. */
function assetQty(x, value) {
  const num = n => typeof n === "number" && amtOk(n) != null,
    qty = num(x.qty) ? keepDp(x.qty, 8) : 0;
  if (!(qty > 0) || !num(x.price)) return {};
  const price = keepDp(x.price, 8),
    unit = typeof x.unit === "string" ? unitText(x.unit) : "";
  if (Math.abs(qty * price - value) > 0.001 + qty * 5e-9 + Math.abs(value) * 1e-14) return {};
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
/* a price put into a field: the currency's own decimals ("109.00"), or all it has ("0.00001234") */
const pricePre = (n, cur) => (shown(n, cur) === n ? amtPre(n, cur) : numText(n));

/* ---- the form ---- */
/* F.qty: whether the fields are a quantity × price instead of a worth. F.base: the worth it starts from (the asset's, or
   the one typed before a quantity was added), which a quantity whose price is left empty splits up, never changes.
   F.keep: balances are hidden, so what the asset has isn't in the fields; one left empty stays as it is. */
function assetForm(id) {
  if (!id && !S.settings.cur) return pickMainCur(() => assetForm());
  const x = id
    ? S.assets.find(a => a.id === id)
    : { name: "", e: "", i: "diamond", c: "#a646c9", value: null, currency: S.settings.cur };
  if (!x) return;
  const keep = !!id && hidden("asset:" + id);
  F = { kind: "assetf", id, cur: x.currency, i: x.i || "", e: x.e || "", col: x.c || "#a646c9", keep };
  F.qty = !!x.qty;
  F.sold = !!x.sold; // nothing left of it: only its name and emblem can be changed
  F.paid = ""; // a new one: the account it was paid from ("" already mine)
  F.base = x.value;
  openSheet(
    T(id ? "asset.edit" : "asset.new"),
    emblemEditor({ i: F.i, e: F.e, c: F.col }) +
      '<label class="field"><span>' +
      TH("common.name") +
      '</span><input id="f-aname" value="' +
      esc(x.name) +
      '" maxlength="30" placeholder="' +
      TH("asset.example") +
      '"></label><div id="as-body"></div>' +
      (id ? "" : assetPaidHTML()) +
      '<div class="gap"></div><div class="gap"></div>' +
      '<button class="btn" data-act="asset-save">' +
      TH(id ? "common.save" : "asset.add") +
      "</button>"
  );
  const pre = n => (keep || n == null ? "" : groupDigits(n));
  if (F.sold) return;
  assetBody({
    worth: pre(x.value == null ? null : String(x.value)),
    qty: pre(x.qty ? numText(x.qty) : null),
    unit: x.unit || "",
    price: pre(x.qty ? pricePre(x.price, x.currency) : null),
  });
}
/* the fields under the name, filled with v ({worth, qty, unit, price}, as typed; kept in F.v while the other kind of
   fields is shown) */
function assetBody(v) {
  F.v = v;
  const dots = F.keep ? HIDE_DOTS : "",
    cur =
      '<div class="field"><span>' +
      TH("common.currency") +
      '</span><button class="fieldbtn" id="f-cur" data-act="pick-assetcur"><span>' +
      esc(F.cur) +
      "</span>" +
      ic("down") +
      "</button></div>",
    field = (id, label, val, ph, attrs) =>
      '<label class="field"><span id="' +
      id +
      '-l">' +
      label +
      '</span><input id="' +
      id +
      '" autocomplete="off" value="' +
      esc(val) +
      '" placeholder="' +
      esc(ph) +
      '" ' +
      attrs +
      "></label>",
    num = 'inputmode="decimal"',
    btn = (icon, key) =>
      '<button type="button" class="btn text asqty" data-act="asset-qty">' + ic(icon) + TH(key) + "</button>";
  $("#as-body").innerHTML = F.qty
    ? '<div class="row">' +
      field("f-aqty", TH("asset.howMuch"), v.qty, assetKept().qty ? dots : "", num) +
      field("f-aunit", TH("asset.unit"), v.unit, T("asset.unitExample"), 'maxlength="' + UNIT_MAX + '" dir="auto"') +
      '</div><div class="chips" id="f-aunit-sug" hidden></div><div class="row">' +
      cur +
      field("f-aprice", "", v.price, "", num) +
      '</div><div class="preview" id="as-prev"></div>' +
      btn("close", "asset.removeQty")
    : '<div class="row">' +
      cur +
      field("f-aval", TH("asset.worth"), v.worth, dots || "0", num) +
      "</div>" +
      btn("add", "asset.addQty");
  if (F.qty) unitSuggest(v.unit);
  assetPreview();
}
/* what the fields hold now, as typed (the other kind's from before) */
const assetTyped = () => {
  const now = (id, was) => {
    const el = $(id);
    return el ? el.value.trim() : was;
  };
  return {
    worth: now("#f-aval", F.v.worth),
    qty: now("#f-aqty", F.v.qty),
    unit: now("#f-aunit", F.v.unit),
    price: now("#f-aprice", F.v.price),
  };
};
/* the asset as saved, while its form is open ({} for a new one) */
const assetKept = () => (F.id && S.assets.find(a => a.id === F.id)) || {};
/** What the form would save: {value, qty, unit, price} (the last three only with a quantity), or {err: the snack's key}
 *  @returns {any} */
function assetRead() {
  const v = assetTyped(),
    x = assetKept();
  if (!F.qty) {
    const n = v.worth ? evalAmt(v.worth) : F.keep ? F.base : 0; // hidden and nothing typed: as it was, never 0
    return n == null ? { err: "asset.notNumber" } : { value: n };
  }
  const qty = v.qty ? evalAmt(v.qty, 8) : F.keep ? x.qty : null;
  if (!(qty > 0)) return { err: "asset.typeQty" };
  const unit = unitText(v.unit),
    out = (price, value) =>
      value == null || amtOk(price) == null
        ? { err: "asset.tooBig" }
        : { value, qty, ...(unit ? { unit } : {}), price },
    /* left empty while hidden: as it was, unless another worth was typed meanwhile (assetQtyToggle), which wins */
    price = v.price ? evalAmt(v.price, 8) : F.keep && x.qty && F.base === x.value ? x.price : null;
  if (v.price && price == null) return { err: "asset.notNumber" };
  /* no price: the worth it has, split up (the price cut at 8 decimals, the worth untouched) */
  if (price == null) {
    const each = keepDp((F.base || 0) / qty, 8);
    return F.base && !each ? { err: "asset.tooBig" } : out(each, F.base || 0); // a worth that is no price: not kept as 0
  }
  /* neither changed: the worth stays to the last decimal, also where its price doesn't end (1000 ÷ 3) */
  if (qty === x.qty && price === x.price) return out(price, x.value);
  return out(price, assetWorth(qty, price));
}
/* "Paid from", on a new asset once there is an account: Already mine, or the account the money leaves as a buy
   (trade.js). One in another currency asks what was paid; then "+ Add a charge". */
function assetPaidHTML() {
  const list = activeAccounts();
  if (!list.length) return "";
  return (
    '<div class="lbl">' +
    TH("trade.paidFrom") +
    "</div>" +
    accChips("as-paid", "", null, list, "form-acc-new").replace(
      '<div class="chips">',
      '<div class="chips"><button class="chip" data-act="as-paid" data-v="" aria-pressed="true">' +
        TH("trade.mine") +
        "</button>"
    ) +
    '<div id="as-paidbox" hidden><div id="as-paidamt" hidden><div class="lbl" id="f-amt-l">' +
    TH("trade.paid") +
    "</div>" +
    amtField("f-amt", "", "", { curId: "amt-cur", labelledBy: "f-amt-l" }) +
    "</div>" +
    addOnLine() +
    addOnCard([{ kind: "charge" }], "") +
    "</div>"
  );
}
/* what the buy comes to with the form as it is: {a (its account), two (another currency), amt}; null when Already mine */
function assetPaid() {
  const a = F.paid && acc(F.paid);
  if (!a) return null;
  const two = a.currency !== F.cur,
    r = assetRead(),
    amt = two ? evalAmt($("#f-amt").value) : r.err ? null : r.value;
  return { a, two, amt: keptAmt(amt, a.currency) };
}
function assetPaidPick(id) {
  F.paid = id;
  assetPaidSync();
}
/* the account's part of the form: shown once one is picked, with "Bank after this $3,153.21 · not spending" */
function assetPaidSync() {
  const box = $("#as-paidbox");
  if (!box) return;
  setPressed("as-paid", F.paid);
  const p = assetPaid();
  box.hidden = !p;
  if (p) $("#as-paidamt").hidden = !p.two;
  calcGone();
  if (!p) return;
  const { a, amt } = p,
    fee = addOnKept(box, a.currency).charge || 0;
  $("#amt-cur").textContent = a.currency;
  addOnCur(box, a.currency);
  addOnPreview(
    box,
    amt > 0
      ? '<div class="preview">' +
          (hidden()
            ? ""
            : TH("tx.accAfter", { account: { html: bdi(a.name) } }) +
              " <b>" +
              esc(money(rnd((balances()[a.id] || 0) - amt - fee), a.currency)) +
              "</b> \u00b7 ") +
          TH("trade.notSpending") +
          "</div>"
      : ""
  );
}
/* the price's label with the unit as typed, its grey hint (the price an empty one is saved as) and what it all comes to */
function assetPreview() {
  if (F && F.kind === "assetf") assetPaidSync();
  if (!F || F.kind !== "assetf" || !F.qty) return;
  const v = assetTyped(),
    unit = unitText(v.unit),
    hid = !!F.id && hidden("asset:" + F.id), // what is worked out from a hidden figure would show it
    r = assetRead();
  $("#f-aprice-l").textContent = unit ? T("asset.priceOf", { unit }) : T("asset.price1");
  const split = !v.price && !r.err && r.value ? groupDigits(pricePre(r.price, F.cur)) : "0";
  /** @type {HTMLInputElement} */ ($("#f-aprice")).placeholder = hid ? HIDE_DOTS : split;
  $("#as-prev").innerHTML =
    r.err || (hid && !(v.qty && v.price))
      ? ""
      : TH("asset.worthNow", { amount: { html: "<b>" + esc(money(r.value, F.cur)) + "</b>" } });
}
/* "Add a quantity" / "Remove quantity": the other kind of fields, with what was typed in each; the worth goes across */
function assetQtyToggle() {
  const v = assetTyped(),
    r = assetRead(),
    worth = r.err ? F.base : r.value;
  if (F.qty) {
    F.qty = false;
    F.base = worth;
    v.worth = F.keep || worth == null ? "" : groupDigits(String(worth));
  } else {
    F.qty = true;
    F.base = v.worth || F.keep ? worth : null;
    const q = evalAmt(v.qty, 8),
      p = evalAmt(v.price, 8);
    if (q != null && p != null && assetWorth(q, p) !== F.base) v.price = ""; // another worth meanwhile: the price follows
  }
  assetBody(v);
  const to = $(F.qty ? "#f-aqty" : "#f-aval");
  if (to) to.focus({ preventScroll: true });
}
/* Tally left the screen with balances hidden (hideAgain): every figure still as saved leaves the fields, shown or not */
function assetHide() {
  const v = F.sold ? {} : assetTyped(),
    x = assetKept(),
    gone = (k, n, saved) => {
      if (!v[k] || n == null || !saved.includes(n)) return;
      if (k === "worth") F.base = n;
      v[k] = "";
      F.keep = true;
    };
  if (!x.id) return assetPaidSync(); // a new one: only the account's balance after it ("Bank after this …")
  if (F.sold) return; // a sold one's form has no figures
  gone("worth", evalAmt(v.worth), [x.value, F.base]);
  gone("qty", evalAmt(v.qty, 8), [x.qty]);
  gone("price", evalAmt(v.price, 8), [x.price]);
  assetBody(v);
}
/* units used before, from the assets themselves (newest first, each once whatever its case), that start with what is
   typed: up to four, without those taken out (hideName) or the one typed in full */
function unitSuggest(q) {
  const el = $("#f-aunit-sug");
  if (!el) return;
  const qq = curFold(unitText(q)).trim(),
    seen = new Set([qq, ...hiddenNames("units"), ""]),
    list = [...S.assets]
      .reverse()
      .map(x => x.unit || "")
      .filter(u => {
        const f = curFold(u).trim();
        return f.startsWith(qq) && !seen.has(f) && seen.add(f);
      })
      .slice(0, 4);
  el.hidden = !list.length;
  el.innerHTML = list.map(u => nameChip("units", "f-unit-pick", u, u)).join("");
}
function pickUnit(u) {
  const el = /** @type {HTMLInputElement} */ ($("#f-aunit"));
  if (!el) return;
  el.value = u;
  el.focus({ preventScroll: true });
  unitSuggest(u);
  assetPreview();
}
function saveAsset() {
  const name = $("#f-aname").value.trim();
  if (!name) {
    snack(T("common.nameIt"));
    return;
  }
  const r = F.sold ? { value: 0 } : assetRead();
  if (r.err) {
    snack(T(r.err));
    return;
  }
  const { i, e, col, cur, id, sold } = F,
    paid = assetPaid();
  if (paid) return buyAsset(name, r, paid);
  const back = undoBack();
  closeSheet();
  /* "Gold added" for a new one, "Saved" for a change, with Undo: a new value typed over the old one can be taken back */
  const change = () => {
    let x = id && S.assets.find(a => a.id === id);
    /* the day goes with the price (or the worth, without a quantity): a rename or more of the same leaves it */
    const asOf = !x || x.currency !== cur || (r.qty && x.qty ? r.price !== x.price : r.value !== x.value);
    if (!x) S.assets.push((x = { id: newId() }));
    if (sold) return Object.assign(x, { name, i, e, c: col });
    /* another worth, quantity or unit than it had: the last word over what was bought and sold before (trade.js) */
    const unit = (x.unit || "").toLowerCase();
    if (
      x.currency !== cur ||
      (r.qty && x.qty ? r.qty !== x.qty || (unit && unit !== (r.unit || "").toLowerCase()) : r.value !== x.value)
    )
      handSet(x);
    showName("units", r.unit || "", x.unit);
    ["qty", "unit", "price"].forEach(k => k in r || delete x[k]);
    Object.assign(x, { name, i, e, c: col, currency: cur }, r, asOf ? { asOf: today() } : {});
  };
  withUndo(T(id ? "common.saved" : "asset.added", { name }), change, null, back);
}
/* a new asset (r: assetRead()'s figures) with the buy it came with: its worth is what the buy brought (paid:
   assetPaid()); one change, one Undo */
function buyAsset(name, r, paid) {
  const { i, e, col, cur } = F,
    { a, two, amt } = paid,
    ao = addOnAmounts($("#as-paidbox"), a.currency);
  if (!ao) return;
  if (r.qty && !(r.price > 0)) {
    snack(T("trade.typePrice")); // without its price it would be worth nothing
    return;
  }
  if (!(amt > 0)) {
    snack(T(two || F.qty ? "common.enterAmount" : "asset.worthHint"));
    return;
  }
  if (two && !r.qty && !(r.value > 0)) {
    snack(T("asset.worthHint")); // paid in another currency: what it is worth isn't what was paid
    return;
  }
  const id = newId(),
    nid = newId(),
    ts = Date.now(),
    o = {
      buy: true,
      amt,
      account: a.id,
      qty: r.qty ?? null,
      adds: r.qty ? null : r.value,
      date: today(),
      fee: ao.charge || 0,
    },
    mutate = () => {
      const x = { id, name, i, e, c: col, currency: cur, ...r, value: 0, asOf: today() };
      if (r.qty) x.qty = 0;
      S.assets.push(x);
      const done = tradeMutate(null, id, { ...o, start: true }, nid, ts)();
      Object.assign(x, { value: r.value }); // to the last decimal, also where its price doesn't end (1000 ÷ 3)
      return done;
    };
  if (!tryChange(mutate)) {
    snack(T("asset.tooBig"));
    return;
  }
  guardOverdraw(mutate, today(), () => {
    closeSheet();
    showName("units", r.unit || "", "");
    withUndo(T("asset.added", { name }), mutate);
  });
}
/* at once, with Undo; one that was bought or sold asks first, as those entries (and the money they moved) stay */
function deleteAsset() {
  const id = F.id,
    go = () => {
      closeSheet();
      withUndo(T("common.deleted"), () => {
        S.assets = S.assets.filter(x => x.id !== id);
      });
    };
  if (!tradesOf(id).length) return go();
  choiceDialog(
    T("account.deleteQ", { name: assetBy(id).name }),
    T("trade.deleteAsset"),
    [
      { role: "out", label: T("common.cancel") },
      { role: "destroy", label: T("common.delete"), run: go },
    ],
    { row: true }
  );
}

/* ---- an asset's own sheet ---- */
/* how much at what price, its worth, the day of the price, Buy more and Sell (trade.js), the new price (or worth) today,
   and what was bought and sold of it (open: the row opened there). Sold out: only Buy more and that record. */
function assetOpen(id, open) {
  const x = S.assets.find(a => a.id === id);
  if (!x) return;
  const own = "asset:" + id, // its own sheet: its figures show (PEEK, core.js)
    cur = x.currency,
    now = x.qty ? pricePre(x.price, cur) : amtPre(x.value, cur);
  F = { kind: "asset", id, open: open && entry(open) ? open : "" };
  const trade = (act, key) => '<button class="btn tonal" data-act="' + act + '">' + TH(key) + "</button>";
  openSheet(
    x.name,
    '<div class="hero">' +
      emblem(x, "cprev") +
      '<div class="t">' +
      (x.qty ? figHTML(qtyFig(x) + " × " + priceFig(x.price, cur), own) : TH("asset.kind") + " · " + esc(cur)) +
      '</div><div class="v">' +
      (x.sold ? TH("trade.soldOut") : figHTML(money(x.value, cur), own)) +
      "</div>" +
      (x.asOf && !x.sold
        ? '<div class="t">' + TH(x.qty ? "asset.priceFrom" : "asset.worthFrom", { day: monthDay(x.asOf) }) + "</div>"
        : "") +
      '</div><div class="row trbtns">' +
      trade("trade-buy", "trade.buyMore") +
      (x.sold ? "" : trade("trade-sell", "trade.sell")) +
      "</div>" +
      (x.sold
        ? ""
        : '<div class="card"><h3>' +
          TH(x.qty ? "asset.newPrice" : "asset.worthChanged") +
          '</h3><p class="muted small" style="margin:0">' +
          esc(assetAsk(x)) +
          "</p>" +
          amtField("f-actual", cur, "", {
            label: assetAsk(x),
            placeholder: hidden(own) ? "" : groupDigits(now),
            fill: hidden(own) ? "" : now, // a swipe or an operator starts from it (hintFill)
            dp: x.qty ? 8 : 3,
          }) +
          '<div class="gap"></div><button class="btn" data-act="asset-price">' +
          TH(x.qty ? "asset.updatePrice" : "asset.updateWorth") +
          "</button></div>") +
      tradeList(id, F.open) +
      '<div class="gap"></div><div class="row"><button class="btn text" data-act="asset-edit" data-v="' +
      x.id +
      '">' +
      ic("edit") +
      TH("asset.edit") +
      '</button><button class="btn text dng" data-act="asset-del">' +
      ic("delete") +
      TH("common.delete") +
      "</button></div>"
  );
}
/* what the sheet's field asks for: "What 1 g is worth now", "What it is worth now" */
const assetAsk = x =>
  !x.qty ? T("asset.worthHint") : x.unit ? T("asset.newPriceHint", { unit: x.unit }) : T("asset.newPriceHint1");
/* Update price / Update worth: today's, also when it is the same again */
function saveAssetPrice() {
  const x = S.assets.find(a => a.id === F.id),
    raw = $("#f-actual").value.trim(),
    n = raw ? evalAmt(raw, x.qty ? 8 : 3) : null;
  if (n == null) {
    snack(raw ? T("asset.notNumber") : assetAsk(x));
    return;
  }
  const value = !x.qty ? n : n === x.price ? x.value : assetWorth(x.qty, n),
    id = x.id;
  if (value == null) {
    snack(T("asset.tooBig"));
    return;
  }
  closeSheet();
  withUndo(T("common.saved"), () => {
    const y = S.assets.find(a => a.id === id);
    if (!y.qty && y.value !== value) handSet(y);
    Object.assign(y, { value, asOf: today() }, y.qty ? { price: n } : {});
  });
}
