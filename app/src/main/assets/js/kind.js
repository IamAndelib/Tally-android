/*
 * kind.js — An entry written as the wrong kind (#82): the button in its form's title ("Edit [Spending]") and its menu,
 * the form of the kind picked filled in with what was typed (kindForm), the form for a payment on a loan (payForm), what
 * the form says the change does (kindHint) and the change itself (toKind). Nothing is written until Save.
 */
"use strict";

/* The kinds: icon, name, whether its form can hold a charge that is paid with it, whether money comes in (into), and, for a loan's entries, the loan's
   own kind and what the entry stores (dir; draw: the money lent or borrowed, else a payment) */
const KINDS = {
  out: { i: "shopping_bag", t: "entry.newOut", charge: true },
  in: { i: "payments", t: "entry.newIn", into: true },
  tr: { i: "swap_horiz", t: "transfer.title", charge: true },
  lent: { i: "volunteer_activism", t: "loan.row.lent", charge: true, loan: "lend", dir: "out", draw: true },
  borrowed: { i: "handshake", t: "loan.row.borrowed", loan: "borrow", dir: "in", draw: true, into: true },
  paid: { i: "handshake", t: "loan.row.paidBack", charge: true, loan: "borrow", dir: "out" },
  got: { i: "volunteer_activism", t: "loan.row.gotBack", loan: "lend", dir: "in", into: true },
};
/* what entry t is, or "" for one that stays as it is: a balance fix, an asset's, an add-on, a charge on its own */
function kindOf(t) {
  if (!t || t.feeOf || t.cat === FREE_CHARGE) return "";
  if (t.type === "expense") return "out";
  if (t.type === "income") return "in";
  if (t.type === "transfer") return "tr";
  const l = t.type === "loan" && loan(t.loan);
  if (!l) return "";
  return l.kind === "lend" ? (t.principal ? "lent" : "got") : t.principal ? "borrowed" : "paid";
}
/* the open loans (or lendings) an account's currency can pay */
const payLoans = (kind, cur) =>
  S.loans.filter(l => {
    if (l.kind !== kind) return false;
    const i = loanInfo(l);
    return i.open && i.cur === cur;
  });
/* What entry id can become, itself first. Paid back and Got back need an open loan in the currency of its account; a
   loan can only change while this entry is all there is to it: open, one draw, nothing paid. */
function kindsFor(id, account) {
  const t = entry(id),
    k = kindOf(t),
    cur = (acc(account) || {}).currency,
    tr = activeAccounts().length > 1 ? ["tr"] : [],
    pay = (to, kind) => (payLoans(kind, cur).length ? [to] : []);
  if (k === "out") return [k, "in", ...tr, "lent", ...pay("paid", "borrow")];
  if (k === "in") return [k, "out", ...tr, "borrowed", ...pay("got", "lend")];
  if (k === "tr") return [k, "out", "in"];
  if (k === "paid" || k === "got") return loan(t.loan).status === "writeoff" ? [k] : [k, "out", "in"];
  if (!k) return [];
  const i = loanInfo(loan(t.loan));
  if (!i.open || i.draws.length > 1 || i.pays.length) return [k];
  return [k, "out", "in", k === "lent" ? "borrowed" : "lent"];
}
/* the entry the open form edits, and the kind it is a form for */
const kindId = () => (F.kind === "loan" ? F.editTxn : F.id);
const kindNow = () => F.as || kindOf(entry(kindId()));
/* the account (a transfer's From, or its To while From isn't picked) the open form has */
const kindAcc = () => (F.kind === "tr" ? F.from || F.to : F.kind === "loan" ? F.editAcc : F.account);

/* the title of a form that edits an entry: "Edit" and its kind, the button that changes it; as it was when there is
   nothing to change it to */
function kindTitle(layer) {
  const id = F && kindId();
  if (!id || kindsFor(id, kindAcc()).length < 2) return;
  const h = $(layer + " .h h2"),
    kind = T(KINDS[kindNow()].t);
  const box = document.createElement("div"); // the button goes under "Edit" where both words don't fit on a line
  box.className = "kindh";
  h.replaceWith(box);
  h.textContent = T("common.edit");
  box.append(h);
  box.insertAdjacentHTML(
    "beforeend",
    '<button class="kindb" data-act="kind" aria-haspopup="dialog" aria-label="' +
      TH("kind.button", { kind }) +
      '"><span>' +
      esc(kind) +
      ic("down") +
      "</span></button>"
  );
}
/* the foot of a form that edits an entry: Delete and Save changes on one line, over them what another kind changes */
const editFoot = (act, del, v) =>
  '<div class="kindhint" id="f-kindhint" aria-live="polite" hidden></div><div class="efoot"><button class="btn danger" data-act="' +
  del +
  '" data-v="' +
  esc(v) +
  '">' +
  ic("delete") +
  TH("common.delete") +
  '</button><button class="btn" data-act="' +
  act +
  '">' +
  ic("check") +
  TH("common.saveChanges") +
  "</button></div>";
/* the menu under the title's button */
function kindMenu(btn) {
  const now = kindNow();
  $("#pop").innerHTML =
    '<div class="pop" data-act="pop-bg"><div class="hmenu kmenu" role="dialog" aria-modal="true" aria-label="' +
    TH("kind.menu") +
    '">' +
    kindsFor(kindId(), kindAcc())
      .map(
        k =>
          '<button class="hmi" data-act="kind-pick" data-v="' +
          k +
          '" aria-pressed="' +
          (k === now) +
          '">' +
          icSym(ICONS[KINDS[k].i][0]) +
          '<span class="chn">' +
          TH(KINDS[k].t) +
          "</span>" +
          (k === now ? ic("check") : "") +
          "</button>"
      )
      .join("") +
    "</div></div>";
  placeMenu($("#pop .hmenu"), btn);
}

/* Everything typed so far, over all the kinds the form has been (F.kd): amount, account, day, note, who, charge, a
   category for each kind, a transfer's two sides, a loan's due day. Account and amount are kept as the last form they
   were typed or picked in had them (src), so a form only passed through, whose account Tally filled in, moves nothing.
   A transfer and a payment have no field for who, so the name stands in their note (both), and comes out of it again
   when nobody touched it. */
function kindTyped() {
  if (CALC) calcClose(CALC.id, calcToggleBtn(CALC.id)); // its sum
  const now = kindNow(),
    two = F.kind === "loan",
    root = $((two ? F.edLayer : "#sheet") + " .p"),
    el = x => root.querySelector((two ? "#ed-" : "#f-") + x),
    val = x => (el(x) || {}).value || "",
    ao = addOnTexts(root),
    k = { ...F.kd, cat: { ...(F.kd || {}).cat } },
    note = val("note");
  const at = kindPlace();
  if (JSON.stringify(at) !== F.place) {
    k.src = { kind: now, ...at };
    if (now === "tr") k.tr = at;
  }
  k.date = el("date").dataset.v;
  if (k.both != null && note === k.both) k.both = null;
  else {
    k.note = note;
    if (k.both != null) k.payee = ""; // changed there: the name is in it, or was taken out
    k.both = null;
  }
  if (KINDS[now].charge) k.charge = now === "out" ? ao.charge : ao.xcharge;
  if (now === "got") k.charge = ao.charge; // a paid fee an older version recorded
  if (now === "out" || now === "in") {
    k.cat[now] = F.cat;
    k.payee = val("payee");
  } else if (KINDS[now].draw) {
    k.payee = two ? loan(F.id).person || "" : val("person");
    k.due = (el("due") || { dataset: {} }).dataset.v || "";
    k.top = now === "lent" ? ao.extra : ao.charges;
  } else if (two) k.payee = loan(F.id).person || "";
  return k;
}
/* where the money is in the open form: its account, or a transfer's two, and the amount (what arrived too) */
function kindPlace() {
  const val = s => ($(s) || {}).value || "";
  if (F.kind === "tr")
    return {
      from: F.from,
      to: F.to,
      amt: val("#f-amt"),
      toAmt: trTwo() ? val("#f-toamt") : "",
      arrived: F.arrived,
    };
  return { from: kindAcc(), amt: val(F.kind === "loan" ? F.edLayer + " #ed-amt" : "#f-amt") };
}
/* a kind picked in the menu: its form, in place of the one that was open */
function pickKind(to) {
  const now = kindNow(),
    id = kindId();
  if (to === now) return closePop();
  const k = kindTyped();
  if (evalAmt(k.top || "") > 0) {
    closePop();
    snack(T(now === "lent" ? "kind.extraFirst" : "kind.chargesFirst"));
    return;
  }
  delete k.top;
  closePop();
  sheetSwap = true; // the second tap of a double tap must not land on the new form
  const draw = () => {
    kindForm(id, to, k);
    F.place = JSON.stringify(kindPlace());
    const b = $('#sheet [data-act="kind"]');
    if (b) b.focus({ preventScroll: true });
  };
  if (F.kind === "loan" && F.edLayer === "#sheet2") {
    openOver(id, () => {
      closeSheet2();
      draw();
    });
    return;
  }
  const back = BACKTO;
  draw();
  BACKTO = back; // closed or saved, it still goes back to where the entry was opened
}
/* entry id's form as kind `to`, filled in with k (kindTyped()) */
function kindForm(id, to, k) {
  const as = to === kindOf(entry(id)) ? "" : to,
    src = k.src,
    came = src.to && KINDS[to].into, // from a transfer, money received is what arrived in To
    d = {
      id,
      as,
      kd: k,
      account: came ? src.to : src.from || src.to,
      amt: (came && src.toAmt) || src.amt,
      note: k.note,
      date: k.date,
      now: false,
    };
  if (to === "out" || to === "in")
    return txSheet(id, to === "in" ? "income" : "expense", null, {
      ...d,
      cat: k.cat[to] || null,
      page: "home",
      payee: k.payee,
      charge: to === "out" ? k.charge : undefined,
    });
  if ((KINDS[to].loan && !as) || KINDS[to].draw) {
    if (!as) return kindBack(id, k, d);
    return loanForm(KINDS[to].loan, {
      ...d,
      person: k.payee || "",
      charge: to === "lent" ? k.charge : undefined,
      due: k.due,
    });
  }
  k.both = [k.note, k.payee].filter(Boolean).join(" \u00b7 ");
  d.note = k.both;
  if (to !== "tr") return payForm({ ...d, charge: to === "paid" ? k.charge : undefined });
  /* a transfer: the account it was on is From, or To for money received; the other side as it was before, else the only
     other account, else left to pick */
  if (src.kind === "tr")
    return trSheet(id, {
      ...d,
      from: src.from,
      to: src.to,
      toAmt: src.toAmt,
      arrived: src.arrived,
      charge: k.charge,
    });
  const other = activeAccounts().filter(a => a.id !== d.account),
    was = k.tr || {},
    side = x => (x && x !== d.account ? x : other.length === 1 ? other[0].id : "");
  if (!KINDS[src.kind].into)
    return trSheet(id, { ...d, from: d.account, to: side(was.to), toAmt: was.toAmt || "", charge: k.charge });
  const two = !!was.toAmt && side(was.from) === was.from;
  trSheet(id, {
    ...d,
    from: side(was.from),
    to: d.account,
    amt: two ? was.amt : d.amt,
    toAmt: d.amt,
    arrived: !two, // what was typed is what arrived: between two currencies, what was sent has to be asked
    charge: k.charge,
  });
}
/* back to a loan entry's own form, with what was typed meanwhile */
function kindBack(id, k, d) {
  loanDrawEdit(id);
  F.kd = k;
  const root = $(F.edLayer + " .p"),
    set = (x, v) => (root.querySelector("#ed-" + x).value = v);
  set("amt", d.amt);
  set("note", k.note);
  setDateField(root.querySelector("#ed-date"), k.date);
  if (root.querySelector("#ed-due")) setDateField(root.querySelector("#ed-due"), k.due || "");
  if (root.querySelector('[data-act="ed-acc"][data-v="' + CSS.escape(d.account) + '"]')) {
    F.editAcc = d.account;
    setPressed("ed-acc", d.account, F.edLayer);
  }
  const kind = addOnRow(root, "xcharge") ? "xcharge" : "charge";
  if (addOnRow(root, kind)) {
    addOnRow(root, kind).querySelector("input").value = k.charge || "";
    addOnShow(root, kind, k.charge != null);
  }
  loanPreviews();
}

/* Paid back, or Got back: which loan (none picked: Tally doesn't guess), how much, from or into which account, its
   transfer charge or extra, note and day. d: the draft, always for an entry that is something else (d.as). */
function payForm(d) {
  const lend = d.as === "got",
    cur = (acc(d.account) || {}).currency,
    q = T(lend ? "kind.whoGot" : "kind.whoPaid");
  F = { kind: "payf", id: d.id, as: d.as, kd: d.kd, account: d.account, loan: "" };
  openSheet(
    T("loan.editEntry"),
    '<div class="lbl" style="margin-top:0">' +
      esc(q) +
      '</div><div class="chips" role="group" aria-label="' +
      esc(q) +
      '">' +
      payLoans(KINDS[d.as].loan, cur)
        .map(
          l =>
            '<button class="chip" data-act="pay-loan" data-v="' +
            esc(l.id) +
            '" aria-pressed="false"><span class="chn">' +
            esc(payName(l)) +
            "</span></button>"
        )
        .join("") +
      "</div>" +
      amtField("f-amt", cur, "", { curId: "amt-cur" }) +
      '<div class="lbl">' +
      TH("common.account") +
      "</div>" +
      accChips(
        "f-acc",
        d.account,
        null,
        accChoices(d.account).filter(a => a.currency === cur)
      ) +
      addOnLine() +
      addOnCard([{ kind: lend ? "extra" : "xcharge", open: d.charge != null, value: amtCanon(d.charge || "") }], cur) +
      '<div class="row notedate"><input id="f-note" placeholder="' +
      TH("entry.notePh") +
      '" maxlength="80" value="' +
      esc(d.note) +
      '" aria-label="' +
      TH("common.note") +
      '"><div class="nd-date">' +
      dateField("f-date", d.date, { max: today() }) +
      "</div></div>" +
      editFoot("pay-save", "kind-del", d.id)
  );
  kindTitle("#sheet");
  $("#f-amt").value = d.amt;
  payPreview();
}
/* "Maya · $150.00"; hidden again on leaving Tally (hideAgain) */
const payName = l => loanWho(l) + " \u00b7 " + hideFig(money(loanInfo(l).left, loanInfo(l).cur), "loan:" + l.id);
const payNames = () =>
  document.querySelectorAll('#sheet [data-act="pay-loan"]').forEach(b => {
    b.querySelector(".chn").textContent = payName(loan(/** @type {HTMLElement} */ (b).dataset.v));
  });
function payPick(id) {
  F.loan = id;
  setPressed("pay-loan", id);
  payPreview();
}
/* "Bank −$46.00 · you owe Maya $104.00"; with a charge or an extra, what the amount is made of (loanPreview()) */
function payPreview() {
  kindHint();
  const sc = $("#sheet .p"),
    l = loan(F.loan),
    a = acc(F.account);
  if (!sc || !a) return;
  const amt = keptAmt(evalAmt($("#f-amt").value), a.currency);
  if (!l || !(amt > 0)) return addOnPreview(sc, "");
  const lend = l.kind === "lend",
    left = keptAmt(rnd(loanInfo(l).left - amt), a.currency),
    b = x => "<b>" + esc(x) + "</b>",
    v = { who: loanWho(l), amount: { html: b(hideFig(money(left, a.currency), "loan:" + l.id)) } };
  addOnPreview(
    sc,
    loanPreview(l, sc, "f", F.account, null) ||
      accTag(a) +
        " " +
        b(signed(lend ? amt : -amt, a.currency)) +
        " \u00b7 " +
        (left > 0 ? TH(lend ? "prev.owes" : "prev.youOweWho", v) : TH("loan.st.cleared"))
  );
}
function savePay() {
  const v = readVals(),
    lend = F.as === "got",
    l = loan(F.loan),
    a = acc(F.account),
    amt = evalAmt(v.amount);
  if (!l) return snack(T(lend ? "kind.whoGot" : "kind.whoPaid"));
  const i = loanInfo(l);
  if (!(shown(amt, i.cur) > 0) && !asStored(amt)) return snack(T("common.enterAmount"));
  if (!a) return snack(T("common.pickAccount"));
  if (!v.date) return snack(T("common.pickDate"));
  if (i.draws.length && v.date < i.draws[0].date)
    return snack(T("loan.blockOrder", { who: loanWho(l), date: dayLabel(v.date) }));
  if (keptAmt(rnd(amt - i.left), i.cur) > 0)
    return snack(T("loan.onlyLeft", { amount: hideFig(money(i.left, i.cur), "loan:" + l.id) }));
  const ao = addOnAmounts($("#sheet .p"), i.cur);
  if (!ao) return;
  saveKind({
    amount: amt,
    account: a.id,
    date: v.date,
    note: (v.note || "").trim(),
    loan: l.id,
    charge: ao.xcharge || 0,
    extra: ao.extra || 0,
  });
}

/* What another kind changes beside its own fields, said in the form before Save: how a spending or received entry moves
   its account; what is owed once a loan's entry is none any more; a charge or an extra that stays on its own; the fix it
   leaves (a loan's entry can't be part of one). */
function kindHint() {
  const el = $("#f-kindhint");
  if (!el || !F) return;
  const t = F.as && entry(F.id);
  el.hidden = !t;
  if (!t) return;
  const was = kindOf(t),
    K = KINDS[F.as],
    out = [],
    b = x => ({ html: "<b>" + esc(x) + "</b>" }),
    a = addOnOf(t),
    own = acc(t.account),
    now = acc(F.account);
  if (F.kind === "tx" && now) {
    const amt = keptAmt(evalAmt($("#f-amt").value), now.currency),
      fee = (F.type === "expense" && addOnKept($("#sheet .p"), now.currency).charge) || 0;
    if (amt > 0)
      out.push(accTag(now) + " " + b(signed(F.type === "expense" ? -rnd(amt + fee) : amt, now.currency)).html);
  }
  if (KINDS[was].loan) {
    const l = loan(t.loan),
      i = loanInfo(l),
      draw = KINDS[was].draw,
      amount = b(hideFig(money(draw ? i.left : rnd(i.left + t.amount), i.cur), "loan:" + l.id)),
      lend = l.kind === "lend";
    out.push(
      TH(draw ? (lend ? "kind.owesNoMore" : "kind.oweNoMore") : lend ? "loan.msg.owesAgain" : "loan.msg.oweAgain", {
        who: loanWho(l),
        amount,
      })
    );
  }
  if (a && (a.type === "income" || !K.charge))
    out.push(
      TH(a.type === "income" ? "kind.extraStays" : "kind.chargeStays", {
        amount: b(money(a.amount, (acc(a.account) || {}).currency)),
      })
    );
  if (K.loan && t.fromFix && own && now) {
    const amt = keptAmt(evalAmt($("#f-amt").value), now.currency),
      ao = addOnKept($("#sheet .p"), now.currency),
      v = {
        amount: amt,
        account: now.id,
        date: t.date,
        note: "",
        loan: F.loan || F.merge,
        extra: ao.extra || 0,
        charge: ao.xcharge || 0,
      },
      after = balancesAfter(() => (F.kind === "payf" && !F.loan ? fixGiveBack(entry(F.id)) : toKind(F.id, F.as, v)));
    LOANIX = LPC = RBC = null; // worked out on copies
    out.push(TH("fix.ended", { account: own.name, amount: b(hideFig(money(after[own.id], own.currency))) }));
  }
  el.innerHTML = out.join(" \u00b7 ");
}

/* a loan form's change to entry F.id (v: toKind()'s), saved */
function saveKind(v, done) {
  const id = F.id,
    kind = F.as,
    t = entry(id);
  if (!t) {
    closeSheet();
    snack(T("entry.gone"));
    return;
  }
  const fix = t.fromFix && acc(t.account),
    lid = newId(),
    mutate = () => toKind(id, kind, { ...v, lid });
  if (!tryChange(mutate)) {
    const extra = v.extra || (kind === "lent" && v.top);
    snack(T(extra && amtOk(extra) == null ? "extra.notNumber" : "charge.notNumber")); // never without its add-on
    return;
  }
  guardOverdraw(mutate, v.date, () => {
    closeSheet();
    buzz("confirm");
    withUndo(
      () =>
        fix
          ? T("fix.ended", { account: fix.name, amount: hideFig(money(balances()[fix.id], fix.currency)) })
          : T("common.saved"),
      mutate,
      { row: id }
    );
    if (done) done();
  });
}
/* Entry id becomes kind `to`, with v: {amount, account, date, note} and what that kind has: {cat, payee}, {to, toAmount},
   {loan: the one it joins or pays, else person, and lid: a new loan's id; due, top}, {charge}, {extra}. It keeps its
   id, its place in the list and its archived mark. What it took out of a balance fix goes back. Its charge goes along
   where the new kind can hold one, else it stays spent on its own (freeCharge()); an extra stays as money received. A
   loan it was all of goes, or turns round when lent becomes borrowed. False when refused. */
function toKind(id, to, v) {
  const t = entry(id),
    was = kindOf(t),
    K = KINDS[to];
  if (!was || was === to) return false;
  const old = KINDS[was].draw ? loan(t.loan) : null,
    a = addOnOf(t),
    word = a && T(addOnWord(a)), // what it is called once it stands alone
    noted = !!old && (old.note || "") === (t.note || ""); // the loan has the note of its first entry (saveLoan)
  fixGiveBack(t);
  if (a) {
    if (a.type === "income") {
      delete a.feeOf;
      delete t.feeId;
      if (!a.note) a.note = word;
      if (!S.cats.some(c => c.id === a.cat))
        a.cat = to === "in" ? v.cat : (homeCats("in")[0] || S.cats.find(c => c.kind === "in") || a.cat).id;
    } else {
      ["loan", "dir", "principal"].forEach(x => delete a[x]); // a lend's transfer charge was part of what was lent
      if (!K.charge && !a.note) a.note = word;
      Object.assign(a, { type: "expense", cat: "fees" });
      if (!K.charge) freeCharge(t);
    }
  }
  ["cat", "payee", "to", "toAmount", "loan", "dir", "principal", "due", "onTop"].forEach(x => delete t[x]);
  Object.assign(t, { amount: v.amount, account: v.account, date: v.date, note: v.note });
  if (K.loan) {
    const join = v.loan && loan(v.loan);
    let l = join || (old && K.draw ? old : null);
    if (!l) {
      if (!K.draw) return false;
      l = { id: v.lid || newId(), ts: Date.now(), date: v.date, account: v.account, note: v.note, status: "open" };
      S.loans.push(l);
    }
    if (!join) Object.assign(l, { kind: K.loan, person: v.person });
    if (l === old && noted) l.note = v.note;
    if (old && old !== l) S.loans = S.loans.filter(x => x !== old);
    Object.assign(t, { type: "loan", dir: K.dir, loan: l.id });
    if (K.draw) t.principal = true;
    if (K.draw && v.due) t.due = v.due;
  } else {
    if (old) S.loans = S.loans.filter(x => x !== old);
    if (to === "tr") {
      Object.assign(t, { type: "transfer", to: v.to });
      if (v.toAmount != null) t.toAmount = v.toAmount;
    } else {
      Object.assign(t, { type: to === "in" ? "income" : "expense", cat: v.cat });
      if (v.payee) t.payee = v.payee;
    }
  }
  LOANIX = LPC = RBC = null; // the entry changed in place: which loan has it is looked up again
  if (K.draw) relinkLoan(t.loan);
  const ok =
    (!K.charge || setAddOn(t, "charge", v.charge || 0)) &&
    (!K.draw || setAddOn(t, "top", v.top || 0)) &&
    (to !== "got" || setAddOn(t, "extra", v.extra || 0));
  LOANIX = LPC = RBC = null; // a charge that was there may have become part of what was lent
  return ok;
}
