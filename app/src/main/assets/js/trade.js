/*
 * trade.js — Buying and selling an asset (docs/decisions.md, #60 and #72): the entry that records it, what it does to
 * the asset (tradeMove, tradesGone), its form (tradeSheet) and its rows on the asset's own sheet.
 *
 * The entry moves money between an account and an asset, so it never counts as spending or income (a charge paid with
 * it does, as an add-on). Stored as a balance fix on the account, which is what an older Tally shows, with `asset` (its
 * id), `aname` (its name then, shown once the asset is gone), `worth` (what it moved the asset's worth by, in the
 * asset's currency), `qty` and `unit` when the asset is kept by quantity, `part` (a sale of part of one without),
 * `memo` (the person's note), and `start` (the buy a new asset came with). `note` is the same in words, for older
 * versions, and never empty: they fold a day's fixes without one into one. `side` keeps it out of the fixes they take
 * entries out of. The amount is below 0 for a buy, above 0 for a sale, never 0.
 *
 * The asset keeps its present state; saving an entry moves it, and editing or deleting the entry moves it back first.
 * One with nothing left is `sold`; `short` is how much more than it had was sold, after a buy was made smaller or
 * deleted: it shows as nothing, and an entry edited or deleted later counts from there (settle). Buying it again
 * starts from nothing.
 *
 * What the person types on the asset itself (its worth, its quantity, another unit) is the last word: the entries
 * there are then `past` (handSet) and no longer move it. An entry that gave the asset its price keeps it (`setPrice`)
 * and the price and day before (`wasPrice`, `wasDay`): it takes them back when it goes, unless the price changed since.
 */
"use strict";

const isTrade = t => !!t && t.type === "adjust" && !!t.asset;
const assetBy = id => S.assets.find(x => x.id === id);
/* kept by quantity, also when none is left of it */
const counted = x => x.qty != null;
/* the name of the asset entry t is about: today's, or the one it had */
const tradeName = t => (assetBy(t.asset) || {}).name || t.aname || T("asset.fallbackName");
/* what entry t was, in words: "Bought 10 g of Gold 22K", "Sold Laptop"; row: on the asset's own sheet, "Sold 5 g" */
const TRADE_WORDS = ["trade.bought", "trade.boughtQty", "trade.sold", "trade.soldQty", "trade.soldPart"],
  TRADE_ROWS = ["trade.rowBought", "trade.rowBoughtQty", "trade.rowSold", "trade.rowSoldQty", "trade.rowSoldPart"];
const tradeKey = (t, row) =>
  (row ? TRADE_ROWS : TRADE_WORDS)[(t.amount < 0 ? 0 : 2) + (t.qty ? 1 : t.part && t.amount > 0 ? 2 : 0)];
const tradeNote = t => T(tradeKey(t), { qty: qtyFig(t), name: tradeName(t) });
/* a saved entry's own fields (migrate(); t is what it read of it so far): the rest are its readers */
function tradeRead(t, t0, str, num, sid, isDay) {
  const qty = typeof t0.qty === "number" && amtOk(t0.qty) != null ? keepDp(t0.qty, 8) : 0,
    unit = unitText(str(t0.unit)),
    memo = str(t0.memo);
  Object.assign(t, { side: true, asset: sid(t0.asset), aname: str(t0.aname), worth: rnd(num(t0.worth)) });
  if (qty > 0) Object.assign(t, { qty }, unit ? { unit } : {});
  if (memo.trim()) t.memo = memo;
  if (t0.part === true) t.part = true;
  if (t0.past === true) t.past = true;
  const price = n => (typeof n === "number" && amtOk(n) != null ? keepDp(n, 8) : null);
  if (price(t0.setPrice) != null && price(t0.wasPrice) != null) {
    Object.assign(t, { setPrice: price(t0.setPrice), wasPrice: price(t0.wasPrice) });
    if (isDay(t0.wasDay)) t.wasDay = t0.wasDay;
  }
  if (t0.start === true) t.start = true;
  if (t0.feeId) t.feeId = sid(t0.feeId);
}
/* What a save's asset x keeps once sold out (migrate()): the mark, only with a worth of 0, and the unit and price it
   had, to buy it again by quantity */
function assetSold(x, value) {
  if (x.sold !== true || value) return {};
  const price = typeof x.price === "number" && amtOk(x.price) != null ? keepDp(x.price, 8) : null,
    unit = typeof x.unit === "string" ? unitText(x.unit) : "";
  const short = typeof x.short === "number" && amtOk(x.short) > 0 ? { short: keepDp(x.short, 8) } : {};
  return {
    sold: true,
    ...short,
    ...(x.qty === 0 && price != null ? { qty: 0, ...(unit ? { unit } : {}), price } : {}),
  };
}
/* whether asset x still has the price entry t gave it */
const priceLive = (x, t) => counted(x) && t.setPrice != null && x.price === t.setPrice && x.asOf === t.date;
/* asset x is about to get a worth, a quantity or a unit the person typed: the entries there are no longer move it */
function handSet(x) {
  tradesOf(x.id).forEach(t => (t.past = true));
  delete x.short;
}
/* Moves asset x as entry t does (dir 1) or back (dir −1), also below nothing: settle() after the last one. One that has a quantity now, for an entry written when it had none, moves by what that worth is at its price. */
function tradeMove(x, t, dir) {
  const way = t.amount < 0 ? dir : -dir;
  if (dir < 0 && priceLive(x, t)) {
    x.price = t.wasPrice;
    if (t.wasDay) x.asOf = t.wasDay;
    else delete x.asOf;
    x.value = rnd(x.qty * x.price);
  }
  if (t.past) return;
  if (x.short) {
    if (counted(x)) x.qty = -x.short;
    else x.value = -x.short;
    delete x.short;
  }
  if (counted(x)) {
    const q = t.qty || (x.price > 0 ? t.worth / x.price : 0);
    x.qty = keepDp(x.qty + way * q, 8);
    x.value = rnd(x.qty * x.price);
  } else x.value = rnd(x.value + way * t.worth);
}
/* asset x moved below nothing, when it was worth `was`: nothing, and `short` by that much. One without a quantity that
   had a worth below 0 (a debt kept as an asset) is no such case. */
function settle(x, was) {
  const n = counted(x) ? x.qty : x.value;
  if (!(n < 0) || (!counted(x) && was < 0)) return;
  x.short = -n;
  x.value = 0;
  if (counted(x)) x.qty = 0;
}
/* whether nothing is left of asset x */
const usedUp = x => (counted(x) ? !(x.qty > 0) : !x.value);
/* entries (all trades) are gone from the notebook: each asset goes back to what it was without them. One with nothing
   left is sold out while other entries tell of it; with none, it goes if a buy brought it here (`start`), as that never
   happened. */
function tradesGone(list) {
  new Set(list.map(t => t.asset)).forEach(id => {
    const x = assetBy(id),
      mine = list.filter(t => t.asset === id).sort((a, b) => b.ts - a.ts);
    if (!x) return;
    const was = x.value,
      bought = mine.some(t => t.start) || !!x.short,
      left = S.txns.some(t => isTrade(t) && t.asset === id);
    mine.forEach(t => {
      /* a later entry's "price before" was this one's: it is the one before that now */
      const next = t.setPrice != null && tradesOf(id).find(o => o.wasPrice === t.setPrice && o.wasDay === t.date);
      tradeMove(x, t, -1);
      if (next) {
        next.wasPrice = t.wasPrice;
        if (t.wasDay) next.wasDay = t.wasDay;
        else delete next.wasDay;
      }
    });
    if (mine.every(t => t.past)) return; // only the price, if at all
    settle(x, was);
    if (!left) delete x.short;
    if (!left && bought && (usedUp(x) || (!counted(x) && mine.some(t => t.start && !t.past))))
      S.assets = S.assets.filter(a => a !== x);
    else if (usedUp(x) && (left || counted(x)))
      x.sold = true; // (with none left: its first buy was deleted before)
    else delete x.sold;
  });
}
/* the question before entries are deleted, when some are trades that move an asset (deleteAsk); "" otherwise */
function tradeWarn(ids) {
  const list = ids.map(entry).filter(t => isTrade(t) && !t.past && assetBy(t.asset));
  if (!list.length) return "";
  if (ids.length > 1) return "trade.warnMany";
  let gone = false;
  tryChange(() => {
    deleteEntries(ids);
    gone = !assetBy(list[0].asset);
  });
  return gone ? "trade.warnGone" : "trade.warnDelete";
}
/* the entries of asset id, newest first */
const tradesOf = id => S.txns.filter(t => isTrade(t) && t.asset === id).sort(byNewest);

/* ---- the form ---- */
/* Buy more or sell asset id, or (entryId) edit such an entry, also when its asset is gone. How much of it when it is
   kept by quantity (an entry: when it has one), what was paid or got, the account, a charge, and what it comes to:
   the price of one, what is left. One without a quantity is sold whole unless "I kept part of it" is on. Between two
   currencies a buy of one without a quantity asks what it adds to the worth, and a price is no new price.
   An edit shows the switch only for the entry that gave the asset its price, and what the rest is worth only for the
   last sale of a part.
   F: {id (the entry), asset, buy, account, qty (asks for one), part, rest (asks for it on an edit), np (use as the new
   price)} */
function tradeSheet(assetId, buy, entryId) {
  const t = entryId ? entry(entryId) : null,
    x = assetBy(t ? t.asset : assetId);
  if (entryId ? !t : !x) {
    snack(T("entry.gone"));
    return;
  }
  if (!t && !activeAccounts().length) {
    snack(T("account.addFirst"));
    accForm(null, () => tradeSheet(assetId, buy));
    return;
  }
  if (t) buy = t.amount < 0;
  const name = t ? tradeName(t) : x.name,
    last = t ? null : tradesOf(x.id)[0],
    list = accChoices(t && t.account),
    from = [t && t.account, last && last.account, S.settings.lastAcc].find(id => list.some(a => a.id === id)),
    fee = addOnOf(t),
    cur = (acc(t ? t.account : from || list[0].id) || {}).currency,
    live = !!t && !!x && priceLive(x, t);
  F = {
    kind: "trade",
    id: entryId,
    asset: x ? x.id : t.asset,
    buy,
    account: from || list[0].id,
    qty: t ? !!t.qty : counted(x),
    part: false,
    rest: !!t && !!t.part && !t.past && !!x && !counted(x) && !S.txns.some(o => o.asset === x.id && o.ts > t.ts),
    np: live,
  };
  if (tradeHid()) F.rest = false;
  const all = !buy && F.qty && x ? tradeHas() : null, // a sale's grey hint: all of it
    sw = (act, title, line) =>
      '<button type="button" class="fxo" role="switch" aria-checked="false" data-act="' +
      act +
      '"><span class="mid"><span class="t">' +
      TH(title) +
      "</span>" +
      line +
      '</span><span class="sw" aria-hidden="true"></span></button>',
    lbl = (key, id, o) => '<div class="lbl" id="' + id + '-l">' + TH(key, o) + "</div>";
  openSheet(
    T(t ? (buy ? "trade.editBuy" : "trade.editSale") : buy ? "trade.buyTitle" : "trade.sellTitle", { name }),
    (t ? '<div class="trwhat">' + emblem(x || ASSET_EMB, "em") + bdi(name) + "</div>" : "") +
      (F.qty
        ? lbl("asset.howMuch", "f-qty") +
          amtField("f-qty", (t ? t.unit : x.unit) || "", t ? numText(t.qty) : "", {
            labelledBy: "f-qty-l",
            dp: 8,
            placeholder: all && !tradeHid() ? groupDigits(numText(all)) : "0",
            fill: all && !tradeHid() ? numText(all) : "",
          })
        : "") +
      lbl(buy ? "trade.paid" : "trade.got", "f-amt") +
      amtField("f-amt", "", t ? amtPre(Math.abs(t.amount), cur) : "", { curId: "amt-cur", labelledBy: "f-amt-l" }) +
      (buy && !F.qty
        ? '<div id="adds-wrap" hidden>' +
          lbl("trade.adds", "f-adds", { cur: x ? x.currency : "" }) +
          amtField("f-adds", x ? x.currency : "", t ? amtPre(t.worth, x ? x.currency : "") : "", {
            labelledBy: "f-adds-l",
          }) +
          "</div>"
        : "") +
      (!buy && !F.qty && (!t || F.rest)
        ? (t ? "" : sw("trade-part", "trade.keptPart", "")) +
          '<div id="rest-wrap" hidden>' +
          lbl("trade.rest", "f-rest") +
          amtField("f-rest", x.currency, t ? amtPre(x.value, x.currency) : "", { labelledBy: "f-rest-l" }) +
          "</div>"
        : "") +
      '<div class="lbl">' +
      TH("common.account") +
      "</div>" +
      accChips("trade-acc", F.account, null, list) +
      addOnLine() +
      addOnCard([{ kind: "charge", open: !!fee, value: fee ? amtPre(fee.amount, cur) : "" }], cur) +
      (F.qty && (!t || live) ? sw("trade-price", "trade.newPrice", '<span class="s" id="np-s"></span>') : "") +
      '<div class="row notedate"><input id="f-note" placeholder="' +
      TH("entry.notePh") +
      '" maxlength="80" value="' +
      esc((t && t.memo) || "") +
      '" aria-label="' +
      TH("common.note") +
      '"><div class="nd-date">' +
      dateField("f-date", t ? t.date : today(), { max: today(), now: !t }) +
      '</div></div><div class="gap"></div><div class="gap"></div><button class="btn" data-act="trade-save">' +
      ic("check") +
      TH(t ? "common.saveChanges" : buy ? "trade.buy" : "trade.sell") +
      "</button>" +
      (t
        ? '<div class="gap"></div><button class="btn danger" data-act="tx-del">' + TH("common.delete") + "</button>"
        : "")
  );
  tradeSync();
}
/* whether the asset's own figures are hidden (its sheet's tap shows them, PEEK) */
const tradeHid = () => hidden("asset:" + F.asset);
/* how much of the asset there is to sell in the open form: what it has, and what the sale being edited took (that
   much always, also when a buy before it is gone); null: as much as typed (one that no longer moves it) */
function tradeHas() {
  const x = assetBy(F.asset),
    t = F.id && entry(F.id);
  if (!x || !counted(x) || (t && t.past)) return null;
  const n = keepDp(x.qty + (t ? (t.amount < 0 ? -1 : 1) * (t.qty || 0) - (x.short || 0) : 0), 8);
  return t && t.amount > 0 ? Math.max(n, t.qty || 0) : n;
}
/* does the open form ask what the asset is worth beside what was paid: between two currencies, or where the buy it edits
   has the two apart on the same account (its currency was put right since: relabel()) */
function tradeTwo() {
  const x = assetBy(F.asset),
    a = acc(F.account),
    t = F.id && entry(F.id);
  if (!x || !a) return false;
  return x.currency !== a.currency || (!!t && F.buy && !t.qty && t.account === a.id && t.worth !== -t.amount);
}
/* the account picked: the currency before the amounts, the second amount between two currencies, what it comes to */
function tradeSync() {
  const a = acc(F.account),
    sc = $("#sheet"),
    adds = $("#adds-wrap"),
    rest = $("#rest-wrap");
  setPressed("trade-acc", F.account);
  $("#amt-cur").textContent = a ? a.currency : "";
  addOnCur(sc, a ? a.currency : "");
  /* an entry whose asset is gone keeps what it has */
  if (adds) adds.hidden = !tradeTwo();
  if (rest) {
    rest.hidden = !F.part && !F.rest;
    if (!F.id) sc.querySelector('[data-act="trade-part"]').setAttribute("aria-checked", String(F.part));
  }
  if (CALC && CALC.inp && !CALC.inp.offsetParent) calcClose(CALC.id, calcToggleBtn(CALC.id)); // its field went
  tradePreview();
}
/* Tally left the screen with balances hidden (hideAgain): the grey hint of all there is goes, also once filled in, and
   what is left and what the rest is worth */
function tradeHide() {
  const q = /** @type {HTMLInputElement} */ ($("#f-qty"));
  if (q) {
    if (!F.buy && !F.id && evalAmt(q.value, 8) === tradeHas()) q.value = "";
    q.placeholder = "0";
    delete q.dataset.fill;
  }
  F.rest = false;
  tradeSync();
}
/* the price {price, asOf} the asset has without the entry in the open form; null when it isn't this form's to change */
function tradeBase() {
  const x = assetBy(F.asset),
    t = F.id && entry(F.id);
  if (!t) return x;
  return x && priceLive(x, t) ? { price: t.wasPrice, asOf: t.wasDay } : null;
}
/* the price of one that the fields come to, when the asset is kept in the account's currency and it isn't its price
   already: what "Use as the new price" would set; null otherwise. Never for a day before its price's own, nor for the
   last of it; while its figures are hidden neither what there is nor its price decides, as that would tell them. */
function tradePrice(qty, amt) {
  const x = assetBy(F.asset),
    a = acc(F.account),
    t = F.id && entry(F.id);
  /* its account's currency was put right since: the price it set stays while its figures do */
  if (t && x && a && t.account === a.id && x.currency !== a.currency && priceLive(x, t))
    if (qty === t.qty && amt === Math.abs(t.amount)) return t.setPrice;
  if (!x || !a || !counted(x) || x.currency !== a.currency || !(qty > 0) || !(amt > 0)) return null;
  const hid = tradeHid(),
    base = tradeBase(),
    has = tradeHas();
  if (!base || (!F.buy && !hid && has != null && qty >= has)) return null;
  const p = amtOk(keepDp(amt / qty, 8)),
    date = readVals().date;
  return p == null ||
    !(p > 0) ||
    (base.asOf && date < base.asOf) ||
    (!hid && priceFig(p, x.currency) === priceFig(base.price, x.currency))
    ? null
    : p;
}
/* under the fields: "$106.00 for 1 g · 15 g left", "Bank after this $4,653.21 · Laptop moves to Sold"; then the
   switch for the new price */
function tradePreview() {
  if (!F || F.kind !== "trade") return;
  const sc = $("#sheet"),
    x = assetBy(F.asset),
    a = acc(F.account),
    t = F.id && entry(F.id),
    cur = a ? a.currency : "",
    v = readVals(),
    amt = keptAmt(evalAmt(v.amount), cur),
    fee = addOnKept(sc, cur).charge || 0,
    qty = F.qty ? evalAmt($("#f-qty").value, 8) : null,
    unit = F.qty ? (t ? t.unit : x.unit) || "" : "",
    b = s => ({ html: "<b>" + esc(s) + "</b>" }),
    out = [];
  if (F.qty) {
    if (qty > 0 && amt > 0 && amtOk(amt / qty) != null)
      out.push(TH(unit ? "trade.each" : "trade.each1", { price: shortPrice(amt / qty, cur), unit }));
    if (qty > 0 && x && counted(x) && !tradeHid() && tradeHas() != null) {
      const has = tradeHas(),
        n = keepDp(has + (F.buy ? qty : -qty), 8);
      if (!F.buy && n === 0) out.push(TH("trade.goes", { name: x.name }));
      else if (n > 0)
        out.push("<b>" + TH(F.buy ? "trade.after" : "trade.left", { qty: qtyFig({ qty: n, unit }) }) + "</b>");
    }
  } else if (amt > 0 && a) {
    if (!hidden()) {
      const was = t ? rnd(-t.amount + ((addOnOf(t) || {}).amount || 0)) : 0, // an edit: without what it moved
        same = !t || t.account === a.id,
        bal = rnd((balances()[a.id] || 0) + (same ? was : 0) + (F.buy ? -amt : amt) - fee);
      out.push(TH("tx.accAfter", { account: { html: bdi(a.name) } }) + " <b>" + esc(money(bal, cur)) + "</b>");
    }
    if (!F.buy && !t && !F.part) out.push(TH("trade.goes", { name: x.name }));
  }
  addOnPreview(sc, out.length ? '<div class="preview">' + out.join(" \u00b7 ") + "</div>" : "");
  const sw = /** @type {HTMLElement} */ (sc.querySelector('[data-act="trade-price"]'));
  if (!sw) return;
  const p = tradePrice(qty, amt),
    base = tradeBase();
  sw.hidden = p == null || !base.price; // one without a price takes it at once
  if (p == null && !t) F.np = false; // another price later: asked again
  sw.setAttribute("aria-checked", String(F.np));
  if (!sw.hidden)
    $("#np-s").innerHTML =
      !F.np && tradeHid()
        ? ""
        : TH("trade." + (F.np ? "becomes" : "stays") + (unit ? "" : "1"), {
            unit,
            price: b(priceFig(F.np ? p : base.price, x.currency)),
          });
}
/* a price worked out from an amount and a quantity, to look at: the currency's own decimals where they say it well,
   else enough to tell it ($0.00001234, ¥1.5) */
const shortPrice = (n, cur) =>
  Math.abs(shown(n, cur) - n) <= n * 0.005 ? money(n, cur) : priceFig(+n.toPrecision(4), cur);
function saveTrade() {
  const x = assetBy(F.asset),
    a = acc(F.account),
    id = F.id,
    t0 = id && entry(id),
    v = readVals(),
    amt = evalAmt(v.amount),
    num = sel => {
      const el = /** @type {HTMLInputElement} */ ($(sel));
      return el && el.value.trim() ? evalAmt(el.value) : null;
    },
    no = (key, o) => snack(T(key, o));
  if (id ? !t0 : !x) {
    closeSheet();
    return no("entry.gone");
  }
  const qty = F.qty ? evalAmt($("#f-qty").value, 8) : null,
    has = F.qty && !F.buy ? tradeHas() : null;
  if (F.qty && !(qty > 0)) return no("asset.typeQty");
  if (has != null && qty > has)
    return tradeHid() ? no("trade.tooMuch") : no("trade.haveOnly", { qty: qtyFig({ ...x, qty: has }) || "0" });
  if (!a) return no("common.pickAccount");
  if (!(shown(amt, a.currency) > 0) && !asStored(amt)) return no("common.enterAmount");
  const two = tradeTwo(),
    adds = F.buy && !F.qty && two ? num("#f-adds") : null,
    rest = F.part || F.rest ? num("#f-rest") : null;
  if (F.buy && !F.qty && two && !(adds > 0)) return no("trade.typeAdds");
  if ((F.part || F.rest) && !(rest >= 0 && rest != null)) return no("trade.typeRest");
  const ao = addOnAmounts($("#sheet"), a.currency);
  if (!ao) return;
  if (!v.date) return no("common.pickDate");
  const p = tradePrice(qty, amt),
    nid = newId(),
    o = {
      buy: F.buy,
      amt,
      account: a.id,
      qty,
      adds: F.buy && !F.qty ? (two ? adds : x ? amt : null) : null,
      rest,
      date: v.date,
      memo: (v.note || "").trim(),
      fee: ao.charge || 0,
      price: p != null && (F.np || !tradeBase().price) ? p : null,
    },
    mutate = tradeMutate(id, F.asset, o, nid, Date.now());
  if (!tryChange(mutate)) return no("asset.tooBig");
  guardOverdraw(mutate, v.date, () => {
    S.settings.lastAcc = a.id;
    closeSheet();
    buzz("confirm");
    withUndo(() => (id ? T("common.saved") : tradeNote(entry(nid))), mutate, { row: id || nid });
  });
}
/* A buy's or sale's change: entry id edited (the asset first goes back to what it was without it) or a new one (nid,
   ts), then the asset moved by it, its new price when asked for, and the charge. o: {buy, amt, account, qty, adds (the
   worth a buy without a quantity adds), rest (what is kept of one sold in part is worth), date, memo, fee, price (the
   asset's new one)}.
   False when a figure gets past what Tally keeps. */
const tradeMutate = (id, assetId, o, nid, ts) => () => {
  const x = assetBy(assetId),
    old = id ? { ...entry(id) } : null,
    t = id ? entry(id) : { id: nid, ts, type: "adjust", side: true, asset: assetId },
    was = x ? x.value : 0;
  if (x && (!old || priceLive(x, old))) ["setPrice", "wasPrice", "wasDay"].forEach(k => delete t[k]);
  if (x && !old) delete x.short;
  if (x && old) tradeMove(x, old, -1);
  if (!id) S.txns.push(t);
  Object.assign(t, { date: o.date, amount: o.buy ? -o.amt : o.amt, account: o.account, aname: x ? x.name : t.aname });
  if (o.start) t.start = true;
  if (o.memo) t.memo = o.memo;
  else delete t.memo;
  if (x && o.price != null) {
    Object.assign(t, { setPrice: o.price, wasPrice: x.price }, x.asOf ? { wasDay: x.asOf } : {});
    Object.assign(x, { price: o.price, asOf: o.date, value: rnd(x.qty * o.price) });
  }
  if (o.qty != null) {
    t.qty = o.qty;
    if (x && !old && x.unit) t.unit = x.unit;
    /* an entry from before its asset lost its quantity (or its asset): its worth follows how much it was */
    t.worth = rnd(x && counted(x) && !t.past ? o.qty * x.price : (old.worth * o.qty) / old.qty);
  } else if (o.buy) {
    if (o.adds != null) t.worth = o.adds;
  } else if (!old || o.rest != null) {
    t.worth = rnd(x.value - (o.rest || 0));
    if (o.rest) t.part = true;
    else delete t.part;
  }
  if (x && !t.past) {
    tradeMove(x, t, 1);
    settle(x, was); // more was sold since than an edited buy leaves
    if (amtOk(x.value) == null || (counted(x) && amtOk(x.qty) == null)) return false;
    /* a worth typed or added to is that day's, unless a later one is known */
    if (!counted(x) && (!x.asOf || o.date >= x.asOf) && (o.buy || o.rest)) x.asOf = o.date;
    if (usedUp(x) && (!o.buy || tradesOf(x.id).length > 1)) x.sold = true;
    else delete x.sold;
  }
  t.note = [tradeNote(t), o.memo].filter(Boolean).join(" \u00b7 ");
  return setAddOn(t, "charge", o.fee);
};

/* ---- on the asset's own sheet ---- */
/* what was bought and sold of asset id, as History's rows, each opening in place (loanRowToggle) */
function tradeList(id, open) {
  const list = tradesOf(id);
  return list.length
    ? '<div class="sec">' +
        TH("trade.list") +
        '</div><div class="list lhist trades">' +
        list.map(t => txLine(t, { asset: true, open })).join("") +
        "</div>"
    : "";
}
/* a form opened from the asset's own sheet goes back there (BACKTO), where it was scrolled to */
function assetBack(id, row) {
  const peek = PEEK,
    top = ($("#sheet .p") || {}).scrollTop;
  return { screen: V.screen, open: () => assetAgain(id, peek, top, row) };
}
function tradeFrom(buy) {
  const { id } = F;
  BACKTO = assetBack(id, "");
  tradeSheet(id, buy);
}
/* the asset's sheet again after a change made on it, where it was scrolled to; its figures as they were (peek). Gone
   with its last entry: nothing. */
function assetAgain(id, peek, top, open) {
  if (!assetBy(id)) return;
  PEEK = peek;
  assetOpen(id, open);
  const p = $("#sheet .p");
  if (p) p.scrollTop = top || 0;
}
