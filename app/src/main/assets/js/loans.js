/*
 * loans.js — Loans (you borrowed) and lendings (you lent). A loan is one or more draws (principal entries, each with an
 * optional due date) minus payments; paid / left / status are always derived in loanInfo().
 */
"use strict";

const loan = id => S.loans.find(l => l.id === id);
/* each loan's entries (draws and payments), found in one pass over S.txns and kept while it stays the same list: an
   entry added or removed changes its length, a deletion makes a new list, and amounts are read from the entries live */
let LOANIX = null;
function loanEntries(id) {
  if (!LOANIX || LOANIX.list !== S.txns || LOANIX.n !== S.txns.length) {
    const m = new Map();
    S.txns.forEach(t => {
      if (t.type !== "loan") return;
      if (!m.has(t.loan)) m.set(t.loan, []);
      m.get(t.loan).push(t);
    });
    LOANIX = { list: S.txns, n: S.txns.length, m };
  }
  return LOANIX.m.get(id) || [];
}
/* paid so far, what is left and the status; everything is derived from the loan's entries */
/* a loan/lending is one or more "draws" (principal entries), each with its own amount, date and optional due date. A
   lend's transfer charge (a principal entry linked to its draw, feeOf ↔ feeId) is part of that draw, never a draw of
   its own. Each draw owes its money (its amount + that charge) and its amount on top (onTop: a lend's extra, a borrow's
   charges). Payments, oldest first, go to the draws made by their day, due soonest first (draws without a due date
   last, oldest first); within a draw to its amount, then its charge, then its amount on top, so the amount on top is
   the last money paid back on it. rem[id] is what is still out of each draw (money and top), nextDue the earliest due
   date still unpaid, dueAmt what is due by then (or by today); money / top and moneyLeft / topLeft the loan's, and
   topPaid[payment id] the amount on top each payment covered (income on a lending, spending on a loan: loanParts()),
   topOn the same by day, [payment, day, amount, draw]: the payment's day, or the draw's when credit from an earlier
   payment covers a later draw (nothing is earned or owed on top before the draw). unpaid is everything still owed.
   Written off or forgiven, left is the money still unpaid (the top still unpaid is let go), and a lending's
   feeLeft[draw id] its transfer charge still unpaid (spending, on the draw's day). A loan with no transfer
   charge and no onTop (every loan before data version 8) gives exactly what version 7 gave (tests/e2e/45-charges.js). */
function loanInfo(l) {
  const mine = loanEntries(l.id),
    fee = {}; // draw id -> its transfer charge
  mine.forEach(t => {
    const a = t.principal && !t.feeOf ? addOnOf(t) : null;
    if (a && a.type === "loan" && a.principal && a.loan === l.id) fee[t.id] = a;
  });
  const fees = new Set(Object.values(fee));
  const draws = mine.filter(t => t.principal && !fees.has(t)).sort(byOldest);
  const pays = mine.filter(t => !t.principal);
  const newest = draws[draws.length - 1],
    a = acc(newest ? newest.account : l.account),
    cur = a ? a.currency : S.settings.cur,
    /* what's left, none when it shows as nothing (a third of a cent, after paying the $33.33 shown of $33.333) */
    owed = n => (shown(n, cur) > 0 ? rnd(n) : 0);
  const mon = {},
    top = {};
  draws.forEach(t => {
    mon[t.id] = fee[t.id] ? rnd(t.amount + fee[t.id].amount) : t.amount;
    top[t.id] = t.onTop || 0;
  });
  const sum = m => draws.reduce((s, t) => s + m[t.id], 0),
    total = rnd(draws.reduce((s, t) => s + mon[t.id] + top[t.id], 0)),
    paid = rnd(pays.reduce((s, t) => s + t.amount, 0)),
    all = owed(total - paid);
  const order = draws.slice().sort((x, y) => (x.due ? (y.due ? cmpDay(x.due, y.due) : -1) : y.due ? 1 : 0)),
    mRem = { ...mon },
    tRem = { ...top },
    topPaid = {},
    topOn = [],
    from = []; // the money not yet shared out: [payment, amount], oldest first
  /* n of the money in `from`, oldest first; what covers draw t's amount on top (onTop) is counted on its payment, on
     the later of the payment's day and the draw's */
  const use = (n, t, onTop) => {
    while (n > 0 && from.length) {
      const f = from[0],
        x = Math.min(f[1], n);
      f[1] = rnd(f[1] - x);
      n = rnd(n - x);
      if (onTop && x > 0) {
        const p = f[0],
          day = p.date > t.date ? p.date : t.date,
          last = topOn[topOn.length - 1];
        topPaid[p.id] = rnd((topPaid[p.id] || 0) + x);
        if (last && last[0] === p && last[1] === day) last[2] = rnd(last[2] + x);
        else topOn.push([p, day, x, t]);
      }
      if (f[1] <= 0) from.shift();
    }
  };
  /* a payment goes to the draws made by its day, due soonest first: never to one lent or borrowed after it, whose
     due date would otherwise vanish; anything over is credit, for the draws that came later */
  const take = (by, n) => {
    for (const t of order) {
      if (n <= 0) break;
      if (by && t.date > by) continue;
      const x = Math.min(tRem[t.id] ? rnd(mRem[t.id] + tRem[t.id]) : mRem[t.id], n),
        xm = Math.min(mRem[t.id], x),
        xt = rnd(x - xm);
      mRem[t.id] = rnd(mRem[t.id] - xm);
      tRem[t.id] = rnd(tRem[t.id] - xt);
      use(xm, t, false);
      use(xt, t, true);
      n = rnd(n - x);
    }
    return n;
  };
  let credit = 0;
  pays
    .slice()
    .sort(byOldest)
    .forEach(p => {
      from.push([p, p.amount]);
      credit = take(p.date, rnd(credit + p.amount));
    });
  take("", credit);
  const rem = {};
  draws.forEach(t => (rem[t.id] = owed(mRem[t.id] + tRem[t.id])));
  const owing = order.filter(t => rem[t.id] > 0),
    dueDraw = owing.find(t => t.due) || null,
    nextDue = dueDraw ? dueDraw.due : "",
    by = nextDue > today() ? nextDue : today(),
    dueAmt = rnd(owing.filter(t => t.due && t.due <= by).reduce((s, t) => s + rem[t.id], 0));
  const st =
    all <= 0
      ? "cleared"
      : l.status === "writeoff"
        ? "writeoff"
        : nextDue && nextDue < today()
          ? "overdue"
          : paid > 0
            ? "partly"
            : "active";
  const moneyLeft = owed(sum(mRem)),
    feeLeft = {};
  if (st === "writeoff" && l.kind === "lend")
    draws.forEach(t => fee[t.id] && (feeLeft[t.id] = owed(Math.min(fee[t.id].amount, mRem[t.id]))));
  return {
    draws,
    pays,
    total,
    money: rnd(sum(mon)),
    top: rnd(sum(top)),
    paid,
    left: st === "writeoff" ? owed(total - paid - sum(tRem)) : all,
    unpaid: all,
    moneyLeft,
    topLeft: owed(sum(tRem)),
    topPaid,
    topOn,
    fee,
    feeLeft,
    owes: Object.fromEntries(draws.map(t => [t.id, rnd(mon[t.id] + top[t.id])])),
    cur,
    rem,
    nextDue,
    dueDraw,
    dueAmt,
    st,
    open: st !== "cleared" && st !== "writeoff",
  };
}
/* under the loan sheet's figure, the tab's own parts as chips (docs/specs/charges.md, "The loan sheet"): Lent or
   Borrowed, its transfer charges, its extras or charges on top, each only when it isn't 0; none for a loan without
   add-ons (every loan recorded before data version 8) */
function loanChips(l, i) {
  const lend = l.kind === "lend",
    fees = rnd(Object.values(i.fee).reduce((s, f) => s + f.amount, 0));
  if (!(fees > 0) && !(i.top > 0)) return "";
  return partChips(
    [
      [lend ? "tx.lent" : "tx.borrowed", rnd(i.draws.reduce((s, t) => s + t.amount, 0))],
      ["tx.xcharge", fees],
      [lend ? "tx.extra" : "tx.charges", i.top],
    ].filter(p => p[1] > 0),
    i.cur
  );
}
/* "Due · $150.00": the amount only when part of the tab is due then (the date is in the field below), and not while
   balances are hidden */
function dueHead(l, i) {
  if (!i.nextDue) return T("loan.noDue");
  return T("tx.due") + (i.dueAmt < i.left && !hidden("loan:" + l.id) ? " · " + money(i.dueAmt, i.cur) : "");
}
function stLabel(l, st) {
  return T("loan.st." + (st === "writeoff" ? (l.kind === "lend" ? "writtenOff" : "forgiven") : st));
}
const loanWho = l => l.person || T("loan.someone");
/* where a payment goes by default: the loan's account, or (archived) the first active account in its currency */
const payAccount = (l, i) => {
  const a = acc(l.account);
  return a && !a.archived ? l.account : (activeAccounts().find(x => x.currency === i.cur) || {}).id;
};
/* with no open account in the loan's currency: its archived ones, the loan's own first. A payment can go into one, which
   opens it again (payInto) */
const payArchived = (l, cur) =>
  activeAccounts().some(a => a.currency === cur)
    ? []
    : S.accounts.filter(a => a.currency === cur).sort((a, b) => +(b.id === l.account) - +(a.id === l.account));
/* a payment's change into account id, opening it when it is archived, and the message that says so. Only for the change
   itself: tryChange() doesn't try accounts on copies. */
const payInto = (id, mutate, msg) =>
  acc(id).archived
    ? {
        m: () => {
          if (mutate() === false) return false;
          acc(id).archived = false;
        },
        said: msg + " · " + T("account.backMsg", { name: acc(id).name }),
      }
    : { m: mutate, said: msg };
/* after a draw is added, edited or deleted: the loan's account is its newest draw's, its date the oldest draw's */
function relinkLoan(id) {
  const l = loan(id),
    d = l ? loanInfo(l).draws : [];
  if (!d.length) return;
  l.account = d[d.length - 1].account;
  l.date = d[0].date;
}
/* why deleting these entries would break a loan, or "" (a loan losing every draw goes as a whole): its remaining
   draws (each with its transfer charge, unless that is deleted, and amount on top) would come to less than was already
   paid back (the extra would silently drop out of it), or a payment would come before its first draw */
function loanBlock(ids) {
  ids = new Set(ids);
  for (const l of S.loans) {
    const i = loanInfo(l),
      keep = i.draws.filter(t => !ids.has(t.id)),
      gone = t => !!i.fee[t.id] && ids.has(i.fee[t.id].id); // a kept draw's transfer charge taken off on its own
    if (!keep.length || (keep.length === i.draws.length && !keep.some(gone))) continue;
    const pays = i.pays.filter(t => !ids.has(t.id)),
      first = pays.map(t => t.date).sort()[0],
      owes = rnd(keep.reduce((s, t) => s + i.owes[t.id] - (gone(t) ? i.fee[t.id].amount : 0), 0));
    if (rnd(pays.reduce((s, t) => s + t.amount, 0)) - owes > Math.max(0, i.paid - i.total) + 0.0005)
      return T("loan.blockPaid", { who: loanWho(l), amount: hideFig(money(i.paid, i.cur), "loan:" + l.id) });
    if (first && first < keep[0].date) return T("loan.blockOrder", { who: loanWho(l), date: dayLabel(first) });
  }
  return "";
}
/* Delete on a loan entry, on its row in the loan sheet or at its form's foot: the question History asks for one entry
   (deleteAsk: Delete / Cancel / Archive; the loan's only draw: what goes with it, the whole loan), refused when
   loanBlock() says so. On the loan sheet it stays open, drawn again (unless the whole loan went); from History or
   search, back there. Undo restores all of it, and the loan sheet it was on. */
function deleteLoanEntry(id) {
  const t = entry(id),
    l = t && t.type === "loan" && loan(t.loan);
  if (!l) return;
  const over = loanSheetOn(l.id), // the loan's sheet is open (the row's Delete, or its form's over it)
    to = !over && !BACKTO && rowsAround([id]);
  deleteAsk(
    [id],
    arch => {
      const no = !arch && loanBlock([id]); // archiving never changes a loan: only Delete can be refused
      if (no) {
        snack(no);
        return;
      }
      const whole = !arch && t.principal && loanInfo(l).draws.length <= 1,
        back = over && loanBack(l.id);
      let n = 0; // the rows that went, as History counts them: the only draw takes its payments too
      closeSheet2();
      if (!over || whole) closeSheet();
      withUndo(
        () => (arch ? T("entries.archived") : n > 1 ? T("history.deleted", { count: n }) : T("common.deleted")),
        () => {
          n = entryRows(S.txns).length;
          if (arch) archiveEntries([id], true);
          else deleteEntries([id]); // a payment's fee goes with it; the only draw takes its loan
          n -= entryRows(S.txns).length;
          if (V.open === id) V.open = "";
        },
        over ? { row: l.id } : null,
        back || undefined
      );
      if (over && !whole) loanRedraw();
      if (to) landFocus(to);
    },
    { archive: !t.archived }
  );
}
/* "person | what's left", then "● Everyday · Due Tue, Jun 30 | status": the account's dot and name, when it's due (a loan
   that is over: when it was made), the status under the amount. How much of it is due is on the loan's own sheet. */
function loanRow(l, i = loanInfo(l)) {
  const lend = l.kind === "lend",
    date = dayLabel(i.open ? i.nextDue : l.date),
    when = i.open
      ? i.nextDue
        ? T("loan.rowDue", { date })
        : T("loan.noDue")
      : T(lend ? "loan.lentOn" : "loan.borrowedOn", { date }),
    sub = accTag(acc(l.account)) + " · " + esc(when);
  return (
    '<button class="tx stk' +
    (FX.row === l.id ? " flash" : "") +
    '" data-act="loan-open" data-v="' +
    l.id +
    '" data-drag="loan:' +
    l.id +
    '">' +
    emblem(LOAN_EMB[l.kind], "em") +
    '<span class="mid"><div class="d" dir="auto">' +
    esc(loanWho(l)) +
    '</div><div class="s">' +
    sub +
    "</div></span>" +
    '<span class="a">' +
    figHTML(money(i.open || i.st === "writeoff" ? i.left : i.total, i.cur)) + // written off: what was let go
    '<small><span class="st ' +
    i.st +
    '">' +
    esc(stLabel(l, i.st)) +
    "</span></small></span></button>"
  );
}
/* people you already have an open loan/lending of the same kind + currency with (most recently drawn on first); with
   `chips`, the ones the user took out of the suggestions are left out (typing a hidden name still merges) */
function personCandidates(kind, cur, q, chips) {
  const qq = curFold(q.trim()),
    seen = new Set(),
    out = [];
  S.loans.forEach(l => {
    if (l.kind !== kind || !l.person) return;
    const i = loanInfo(l);
    if (!i.open || i.cur !== cur) return;
    if (qq && !curFold(l.person).startsWith(qq)) return;
    const key = curFold(l.person);
    if (seen.has(key) || (chips && hiddenNames("people").includes(key))) return;
    seen.add(key);
    out.push({ l, ts: i.draws.length ? i.draws[i.draws.length - 1].ts || 0 : 0 });
  });
  const typed = x => +(curFold(x.l.person) === qq); // the name typed in full is never among those cut off
  return out
    .sort((a, b) => typed(b) - typed(a) || b.ts - a.ts)
    .slice(0, 6)
    .map(x => x.l);
}
/* a name typed out in full that has an open tab (same kind and the account's currency) adds to it, as picking it
   would: the hint says so, and changing the name undoes it */
function personMatch() {
  const q = ($("#f-person") || {}).value || "",
    name = curFold(q.trim()), // any case, any script's (Turkish İrem / irem / IREM)
    cur = (acc(F.account) || {}).currency,
    same = name && cur ? personCandidates(F.lk, cur, q).find(l => curFold(l.person) === name) : null;
  F.merge = same ? same.id : null;
}
function personSuggest(q) {
  if (!F || F.kind !== "loanf") return;
  const el = $("#f-person-sug");
  if (!el) return;
  const cur = (acc(F.account) || {}).currency,
    list = cur ? personCandidates(F.lk, cur, q || "", true) : [];
  el.hidden = !list.length;
  el.innerHTML = list.map(l => nameChip("people", "f-person-pick", l.id, l.person)).join("");
}
/* What the lend or borrow form (sc, its sheet) would make owed: {amt, x, top, owed} (a lend's transfer charge x and
   extra top, a borrow's charges top; owed: the tab's after it, so an open tab it adds to counts too), or null until the
   amount is a figure a save keeps (keptAmt()). A row that is empty, not yet a number or shown as 0 adds nothing. */
function loanFormOwed(sc) {
  const cur = (acc(F.account) || {}).currency,
    amt = keptAmt(evalAmt((sc.querySelector("#f-amt") || {}).value || ""), cur);
  if (!(amt > 0)) return null;
  const n = addOnKept(sc, cur),
    lend = F.lk === "lend",
    x = lend ? n.xcharge || 0 : 0,
    top = (lend ? n.extra : n.charges) || 0,
    ml = F.merge && loan(F.merge);
  return { amt, x, top, owed: rnd((ml ? loanInfo(ml).left : 0) + amt + x + top) };
}
/* one-line feedback once a suggestion is picked: what the tab will total once this amount (and its add-ons) is added */
function mergeHint() {
  const el = $("#f-mergehint");
  if (!el || !F) return;
  const l = F.merge && loan(F.merge);
  if (!l) {
    el.hidden = true;
    return;
  }
  const i = loanInfo(l),
    lend = l.kind === "lend",
    o = loanFormOwed($("#sheet .p")),
    tot = o ? o.owed : i.left; // what will be owed: what is still owed now, plus this
  el.hidden = false;
  el.textContent = T(lend ? "loan.mergeLend" : "loan.mergeBorrow", {
    who: l.person,
    amount: hideFig(money(tot, i.cur)),
  });
}
/* The lend and borrow forms' preview (docs/specs/charges.md, "Previews"), the figures in bold: "● Bkash −৳1,100.00 ·
   Rafi owes ৳1,250.00" (the amount and the transfer charge leave the account; they and the extra are owed), "● Bank
   +৳1,000.00 · you owe Rafi ৳1,100.00" (the amount arrives; it and the charges are owed); "Someone owes …" / "you owe
   …" until a name is typed. Under the account chips until a card opens, then at its bottom; with the hint above it. */
function loanFormPreview() {
  const sc = $("#sheet .p");
  if (!sc || !F || F.kind !== "loanf") return;
  kindHint();
  const a = acc(F.account);
  mergeHint();
  addOnCur(sc, a ? a.currency : "");
  const o = a ? loanFormOwed(sc) : null;
  if (!o) return addOnPreview(sc, "");
  const cur = a.currency,
    who = (($("#f-person") || {}).value || "").trim(),
    b = x => "<b>" + esc(x) + "</b>",
    owed = { html: b(F.merge ? hideFig(money(o.owed, cur)) : money(o.owed, cur)) }; // with an open tab: what it owes
  addOnPreview(
    sc,
    accTag(a) +
      " " +
      (F.lk === "lend"
        ? b(signed(-(o.amt + o.x), cur)) + " · " + TH("prev.owes", { who: who || T("loan.someone"), amount: owed })
        : b(signed(o.amt, cur)) +
          " · " +
          (who ? TH("prev.youOweWho", { who, amount: owed }) : TH("prev.youOwe", { amount: owed })))
  );
}
/* The lend and borrow forms. draft: filled in with it ({person, account, amt, charge, top, note, date, now, merge: the
   loan it adds to while that is open}), the amounts as a field shows them. */
function loanForm(kind, draft) {
  if (!activeAccounts().length && !(draft && draft.id)) {
    snack(T("account.addFirst"));
    accForm(null, () => loanForm(kind));
    return;
  }
  const lend = kind === "lend",
    d = draft || {},
    last = S.settings.lastAcc,
    def = d.account || (acc(last) && !acc(last).archived ? last : activeAccounts()[0].id),
    added = (k, v) => ({ kind: k, open: v != null, value: v == null ? "" : amtCanon(v) });
  F = { kind: "loanf", lk: kind, account: def, merge: null, id: d.id, as: d.as, kd: d.kd };
  let h =
    '<label class="field" style="margin-top:0"><span>' +
    TH(lend ? "loan.lentTo" : "loan.borrowedFrom") +
    '</span><input id="f-person" placeholder="' +
    TH("common.name") +
    '" maxlength="40" autocomplete="off"></label>';
  h += '<div class="chips" id="f-person-sug" hidden></div>';
  h += amtField("f-amt", acc(def).currency, "", { curId: "amt-cur" });
  h += '<p class="hint" id="f-mergehint" hidden></p>';
  const dueLbl = T("tx.due");
  h +=
    '<div class="lbl">' +
    TH("common.account") +
    "</div>" +
    accChips("f-acc", F.account, null, accChoices(d.id && F.account), "form-acc-new");
  /* the preview under the account chips, then Lend's "+ Transfer charge" and "+ Add an extra" (one card of two rows
     when both) or Borrow's "+ Add charges" (docs/specs/charges.md, "The buttons") */
  h +=
    addOnLine() +
    addOnCard(
      lend ? [added("xcharge", d.charge), added("extra", d.top)] : [added("charges", d.top)],
      acc(def).currency
    );
  h +=
    '<div class="row" style="margin-top:4px"><div class="field"><span>' +
    TH("common.date") +
    "</span>" +
    dateField("f-date", draftDate(d), { max: today(), now: d.now !== false }) +
    "</div>" +
    '<div class="field"><span>' +
    esc(dueLbl) +
    "</span>" +
    dateField("f-due", d.due || "", { min: "today", opt: true, none: T("loan.pickDay"), label: dueLbl }) +
    "</div></div>";
  h += '<label class="field">' + noteInput("f-note") + "</label>";
  h += d.id
    ? editFoot("loan-save", "kind-del", d.id) // an entry of another kind (kind.js)
    : '<div class="gap"></div><div class="gap"></div><button class="btn" data-act="loan-save">' +
      ic("check") +
      TH(lend ? "loan.saveLend" : "loan.saveBorrow") +
      "</button>";
  openSheet(T(d.id ? "loan.editEntry" : lend ? "loan.newLend" : "loan.newBorrow"), h);
  if (d.id) kindTitle("#sheet");
  if (draft) {
    $("#f-person").value = d.person;
    $("#f-amt").value = d.amt;
    $("#f-note").value = d.note;
    const l = loan(d.merge),
      i = l && loanInfo(l);
    if (i && i.open && i.cur === acc(def).currency) F.merge = l.id;
    else personMatch();
  } else personSuggest("");
  loanFormPreview();
  if (draft) return;
  setTimeout(() => {
    const el = $("#f-person");
    if (el) el.focus();
  }, 60);
}
/* whether loan id's own sheet is open (not one of its entries' forms opened on its own, from History or search) */
const loanSheetOn = id => !!(F && F.kind === "loan" && !F.solo && F.id === id && $("#sheet .lhist"));
/* The loan's own sheet: its title the person's name, a button that renames it in place (loanRename); the hero; the
   due and payment cards while it is open; its entries as History's rows (txLine), each opening in place with what was
   still owed after it, its account's balance, Edit and Delete (txOpenView); the loan's note; Reopen, Write off, Delete.
   Its own figures show while balances are hidden (PEEK, core.js), however it was opened (Assets or Liabilities,
   History's and search's rows, a due reminder). redraw: drawn again where it is (after a change made on it, or hidden
   again by hideAgain()): PEEK as it is, the row that was opened opened again. */
function loanOpen(id, focusPay, redraw) {
  RBC = LPC = null;
  const l = loan(id);
  if (!l) {
    snack(T("loan.gone"));
    return;
  }
  const was = redraw && F && F.kind === "loan" && !F.solo && F.id === id ? F : null;
  if (!redraw) PEEK = "loan:" + id;
  const i = loanInfo(l),
    lend = l.kind === "lend",
    pct = i.total ? Math.min(100, Math.round((i.paid / i.total) * 100)) : 0,
    own = "loan:" + id; // its own sheet: its figures show (PEEK, core.js)
  F = {
    kind: "loan",
    id,
    account: payAccount(l, i),
    account0: payAccount(l, i), // as it opened: another one was picked (keepTyped)
    open: was && entry(was.open) ? was.open : "", // the row opened in its list (loanRowToggle)
    editTxn: was ? was.editTxn : null, // an entry's form over it (loanDrawEdit)
    editAcc: was ? was.editAcc : null,
    edLayer: was ? was.edLayer : null,
    edDue: was ? was.edDue : "",
  };
  /* one draw: where and when the money went ("Lent from ● Bank on Wed, Jun 17"); more: how many times since when */
  const heroLine =
    i.draws.length <= 1
      ? TH(lend ? "loan.drawLent" : "loan.drawBorrowed", {
          account: { html: accTag(acc(l.account)) },
          date: dayLabel(l.date),
        })
      : TH(lend ? "loan.lentTimes" : "loan.borrowedTimes", { count: i.draws.length, date: dayLabel(l.date) });
  let h =
    '<div class="hero"><div class="t">' +
    heroLine +
    '</div><div class="v">' +
    figHTML(money(i.open || i.st === "writeoff" ? i.left : i.total, i.cur), own) +
    "</div>" +
    /* what the figure is right under it ("left of $630.00 · Partly paid"), then its parts as chips */
    '<div class="t">' +
    (i.open || i.st === "writeoff"
      ? i.left === i.total || hidden(own)
        ? "" // nothing paid back yet: "left of $X" would repeat the figure above it
        : TH(i.open ? "loan.leftOf" : "loan.ofTotal", { total: money(i.total, i.cur) }) + " · "
      : "") +
    '<span class="st ' +
    i.st +
    '">' +
    esc(stLabel(l, i.st)) +
    "</span></div>" +
    loanChips(l, i) +
    "</div>";
  /* how much is paid back: not while hidden, as what is left would follow from it (the opened row does the same) */
  if (!hidden(own))
    h +=
      '<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' +
      pct +
      '" aria-label="' +
      TH("loan.paidBar") +
      '"><span style="width:' +
      pct +
      '%"></span></div>';
  if (i.open) {
    // the draw whose due date the card changes: the one due next, else the newest still (or ever) out
    const dueDraw = i.dueDraw || i.draws.filter(t => i.rem[t.id] > 0).pop() || i.draws[i.draws.length - 1] || null;
    F.dueDraw = dueDraw ? dueDraw.id : null;
    h +=
      '<div class="card out"><h3 id="loan-due">' +
      esc(dueHead(l, i)) +
      "</h3>" +
      (dueDraw
        ? '<div style="margin-top:10px">' +
          dateField("f-due2", i.nextDue || "", {
            min: "today",
            opt: true,
            none: T("loan.pickDay"),
            label: T("loan.changeDue"),
          }) +
          "</div>"
        : "") +
      "</div>";
    const payAccs = activeAccounts().filter(a => a.currency === i.cur),
      closed = payArchived(l, i.cur);
    h +=
      '<div class="card out"><h3>' +
      TH(lend ? "loan.gotBackQ" : "loan.paidBackQ") +
      '</h3><p class="muted small" style="margin:0">' +
      TH("loan.partOk") +
      "</p>" +
      amtField(
        "f-amt",
        i.cur,
        hidden(own) ? "" : amtPre(i.nextDue && i.nextDue <= today() ? i.dueAmt : i.left, i.cur)
      ) +
      '<div class="lbl">' +
      TH("common.account") +
      "</div>" +
      (payAccs.length
        ? accChips("f-acc", F.account, null, payAccs)
        : closed.length
          ? '<div class="chips">' +
            closed
              .map(
                a =>
                  '<button class="chip addnew" data-act="f-acc" data-v="' +
                  esc(a.id) +
                  '" aria-pressed="false">' +
                  icArchive() +
                  '<span class="chn" dir="auto">' +
                  TH("loan.useArchived", { name: a.name }) +
                  "</span></button>"
              )
              .join("") +
            "</div>"
          : '<p class="hint">' + TH("loan.noAccountIn", { cur: i.cur }) + "</p>") +
      '<div class="field"><span>' +
      TH("common.date") +
      "</span>" +
      dateField("f-date", today(), { min: i.draws.length ? i.draws[0].date : "", max: today(), now: true }) +
      "</div>" +
      addOnLine() +
      loanAddOnCard(l, null, i.cur, "f") +
      '<div class="gap"></div><button class="btn" data-act="loan-pay">' +
      ic("check") +
      TH("loan.record") +
      "</button></div>";
  }
  /* its entries, newest first, as History's rows (a lend's transfer charge is part of its draw: inside its row) */
  const hist = S.txns.filter(t => t.type === "loan" && t.loan === l.id && !isAddOn(t)).sort(byNewest);
  h +=
    '<div class="sec">' +
    TH("common.history") +
    '</div><div class="list lhist">' +
    hist.map(t => txLine(t, { loan: true, open: F.open })).join("") +
    "</div>";
  /* the loan's note, edited here (saved when the field is left: loanNoteSave) */
  h += '<label class="field lnote">' + noteInput("l-note", l.note) + "</label>";
  h += '<div class="gap"></div><div class="gap"></div>';
  if (i.st === "cleared" && i.pays.length)
    h +=
      '<button class="btn tonal" data-act="loan-reopen">' +
      ic("reset") +
      TH("loan.reopenUndo") +
      '</button><div class="gap"></div>';
  if (i.st !== "cleared")
    h +=
      '<button class="btn tonal" data-act="loan-writeoff">' +
      TH(l.status === "writeoff" ? "loan.reopen" : lend ? "loan.writeOffRest" : "loan.forgive") +
      '</button><div class="gap"></div>';
  h += '<button class="btn danger" data-act="loan-del">' + TH("common.delete") + "</button>";
  openSheet(loanWho(l), h);
  loanTitle(l);
  loanPreviews();
  if (focusPay)
    setTimeout(() => {
      const el = $("#f-amt");
      if (el) {
        el.focus();
        el.select();
      }
    }, 60);
}
/* The loan sheet's title: the person's name, centred, with a pencil beside it; the whole is a button that renames them
   in place (loanRename), named "Rename: Maya" for screen readers */
function loanTitle(l) {
  const head = $("#sheet .p .h"),
    h2 = head && head.querySelector("h2");
  if (!h2) return;
  head.classList.add("lhead");
  head.parentElement.setAttribute("aria-label", loanWho(l));
  h2.innerHTML =
    '<button class="lname" data-act="loan-rename" aria-label="' +
    esc(T("common.labelValue", { label: T("loan.rename"), value: loanWho(l) })) +
    '"><bdi>' +
    esc(loanWho(l)) +
    "</bdi>" +
    ic("edit") +
    "</button>";
}
/* the title tapped: the name in a field, in its place; Enter or leaving it saves (loanRenameDone), Escape keeps it */
function loanRename() {
  const l = F && F.kind === "loan" && loan(F.id),
    h2 = $("#sheet .p .h h2");
  if (!l || !h2) return;
  h2.innerHTML =
    '<input id="l-person" class="lname-in" maxlength="40" autocomplete="off" dir="auto" aria-label="' +
    TH("common.name") +
    '" value="' +
    esc(l.person || "") +
    '">';
  const names = otherNames(l);
  if (names.length)
    h2.parentElement.insertAdjacentHTML(
      "afterend",
      '<div class="joinrow"><span class="lbl">' +
        TH("loan.join.sameAs") +
        "</span>" +
        names
          .map(
            x =>
              '<button class="chip" data-act="loan-join" data-v="' +
              esc(x.id) +
              '"><span class="chn" dir="auto">' +
              esc(x.person) +
              "</span></button>"
          )
          .join("") +
        "</div>"
    );
  const el = $("#l-person");
  el.focus();
  el.select();
}
/* the rename done: saved (keep) with "Saved · Undo", as the person's name everywhere it shows (History, search, the
   reminders), or the title back as it was; an empty name is refused, and the field stays (blur: the title back, once the
   tap that left the field has done its part) */
function loanRenameDone(keep, blur) {
  const el = $("#l-person"),
    l = F && F.kind === "loan" && loan(F.id);
  if (!el || !l) return;
  const name = el.value.trim(),
    id = l.id;
  if (keep && !name) {
    snack(T(l.kind === "lend" ? "loan.whoLend" : "loan.whoBorrow"));
    if (!blur) return el.focus();
    keep = false;
  }
  el.id = ""; // answered: the field leaving with the title below is not a second answer (focusout)
  const row = $("#sheet .joinrow"),
    title = () => {
      if (!el.isConnected || !loan(id)) return; // the tap closed the sheet, or drew it anew
      if (row) row.remove();
      loanTitle(loan(id));
      if (!blur) $('#sheet [data-act="loan-rename"]').focus();
    };
  const same = keep && name !== l.person && joinName(l, name);
  if (same) {
    title(); // until it is answered (the cross: the name as it was)
    joinAsk(id, same);
    return;
  }
  if (keep && name !== l.person) loanNamed(id, name);
  if (blur) afterTap(title);
  else title();
}
/* Back while the name or a changed note is typed: only that field is left, as by a tap beside it, and the loan stays. An empty
   name is none */
function loanFieldLeft() {
  const el = /** @type {HTMLInputElement} */ (document.activeElement);
  if (el.id === "l-person") loanRenameDone(!!el.value.trim());
  else if (el.id === "l-note" && el.value.trim() !== (loan(F.id).note || "")) el.blur();
  else return false;
  return true;
}
/* this loan under another name, with Undo */
function loanNamed(id, name) {
  const back = loanBack(id);
  showName("people", name, loan(id).person);
  withUndo(
    T("common.saved"),
    () => {
      loan(id).person = name;
    },
    { row: id },
    back
  );
}
/* the loan's note, left changed: saved with "Saved · Undo". A draw holding the note it was saved with (saveLoan writes
   it on both, and the sheet shows it once) keeps holding the loan's. */
function loanNoteSave(el) {
  const l = F && F.kind === "loan" && loan(F.id);
  if (!l) return;
  const note = el.value.trim(),
    old = l.note || "",
    id = l.id;
  if (note === old) return;
  withUndo(
    T("common.saved"),
    () => {
      S.txns.forEach(t => {
        if (old && t.type === "loan" && t.loan === id && t.principal && !isAddOn(t) && t.note === old) t.note = note;
      });
      loan(id).note = note;
    },
    { row: id },
    loanBack(id)
  );
}
/* a row of the loan sheet tapped: it opens in place (the one open before closes), or closes, as History's (rowToggle) */
function loanRowToggle(row, id) {
  const list = row.closest(".lhist"),
    t = entry(id);
  if (!list || !F) return;
  const was = F.open === id;
  rowsClose(list);
  F.open = was || !t ? "" : id;
  if (!F.open) return;
  row.setAttribute("aria-expanded", "true");
  row.insertAdjacentHTML("afterend", txOpenView(t, t.type === "loan")); // an asset's sheet: a buy or a sale
  const o = row.nextElementSibling;
  if (!o) return;
  fitFigures(o);
  if (o.scrollIntoView) o.scrollIntoView({ block: "nearest" });
}
/* the loan sheet drawn again in place after a change made on it (where it was scrolled to, the opened row open, a
   payment being typed kept) */
function loanRedraw() {
  if (!F || F.kind !== "loan" || F.solo || !$("#sheet .lhist")) return;
  const p = $("#sheet .p"),
    top = p ? p.scrollTop : 0,
    id = F.id;
  keepTyped(() => loanOpen(id, false, true));
  const q = $("#sheet .p");
  if (q) q.scrollTop = top;
}
/* for the Undo of a change made on loan id's sheet, which Undo closes: the sheet again, with what it showed */
function loanBack(id) {
  const peek = PEEK,
    screen = V.screen;
  return () => {
    if (!loan(id) || V.screen !== screen || $("#sheet").innerHTML) return;
    PEEK = peek;
    loanOpen(id, false, true);
  };
}
/* A loan entry's own form, "Edit entry" (a draw's or a payment's), made like the entry form: Amount · the account chips
   (in the loan's currency; an archived account the entry is on, shown ticked) · Note | Date · Due (a draw) · its
   add-ons (docs/specs/charges.md, "The loan sheet") · ✓ Save changes · Delete. Over the loan's sheet (#sheet2) when
   that is open; else on its own (#sheet: History's and search's Edit), where Save, Delete and ✕ go back to where it was
   opened from, its loan's own figures shown (PEEK). */
function loanDrawEdit(txnId) {
  const t = entry(txnId),
    l = t && t.type === "loan" && loan(t.loan);
  if (!l) {
    snack(T("entry.gone"));
    return;
  }
  const over = loanSheetOn(l.id),
    i = loanInfo(l);
  if (!over) {
    F = { kind: "loan", id: l.id, solo: true, account: payAccount(l, i) };
    PEEK = "loan:" + l.id;
  }
  F.editTxn = txnId;
  F.editAcc = t.account;
  F.edDue = t.due || "";
  F.edLayer = over ? "#sheet2" : "#sheet";
  const accs = accChoices(t.account).filter(a => a.currency === i.cur),
    first = !t.principal && i.draws.length ? i.draws[0].date : ""; // a payment can't be older than the first draw
  let h = amtField("ed-amt", i.cur, amtPre(t.amount, i.cur));
  h += '<div class="lbl">' + TH("common.account") + "</div>" + accChips("ed-acc", t.account, null, accs);
  h +=
    '<div class="row notedate">' +
    noteInput("ed-note", t.note) +
    '<div class="nd-date">' +
    dateField("ed-date", t.date, { min: first, max: today() }) +
    "</div></div>";
  if (t.principal)
    h +=
      '<div class="field"><span>' +
      TH("tx.due") +
      "</span>" +
      dateField("ed-due", t.due || "", { min: t.date, opt: true, none: T("loan.pickDay"), label: T("tx.due") }) +
      "</div>";
  /* the form's buttons and cards, open for the add-ons it has (docs/specs/charges.md, "The loan sheet") */
  h += addOnLine() + loanAddOnCard(l, t, i.cur, "ed");
  h += editFoot("loandraw-save", "loanpay-del", txnId);
  (over ? openSheet2 : openSheet)(T("loan.editEntry"), h);
  kindTitle(F.edLayer);
  loanPreviews();
}
function saveLoanDraw() {
  if (!F || !F.editTxn) return;
  const l = loan(F.id);
  if (!l) return;
  const i = loanInfo(l),
    lend = l.kind === "lend";
  const amt = evalAmt(($("#ed-amt") || {}).value);
  if (!(shown(amt, i.cur) > 0) && !asStored(amt)) {
    snack(T("common.enterAmount"));
    return;
  }
  const acc2 = F.editAcc;
  if (!acc(acc2)) {
    snack(T("common.pickAccount"));
    return;
  }
  const dateEl = $("#ed-date"),
    date2 = dateEl ? dateEl.dataset.v : "";
  if (!date2) {
    snack(T("common.pickDate"));
    return;
  }
  const dueEl = $("#ed-due"),
    due2 = dueEl ? dueEl.dataset.v || "" : "",
    setDue = !!dueEl && due2 !== F.edDue; // left alone, it stays as it is now (a +1 day tapped meanwhile)
  if (due2 && due2 < date2) {
    snack(T("loan.dueBefore"));
    return;
  }
  const ao = addOnAmounts($(F.edLayer + " .p"), i.cur);
  if (!ao) return;
  const note2 = (($("#ed-note") || {}).value || "").trim(),
    over = F.edLayer === "#sheet2",
    txnId = F.editTxn,
    t0 = entry(txnId);
  if (!t0) return;
  /* no payment before the first draw */
  if (!t0.principal && date2 !== t0.date && i.draws.length && date2 < i.draws[0].date) {
    snack(T("loan.blockOrder", { who: loanWho(l), date: dayLabel(date2) }));
    return;
  }
  const firstPay = i.pays.map(t => t.date).sort()[0];
  if (t0.principal && firstPay && firstPay < i.draws.map(t => (t.id === txnId ? date2 : t.date)).sort()[0]) {
    snack(T("loan.payBefore", { date: dayLabel(firstPay) }));
    return;
  }
  /* the entry, then its add-ons as its form has them: a draw's transfer charge (a lend's) and what it owes on top; a
     payment's transfer charge (a loan's), or a lending payment's tip (and an older paid fee, while it keeps one). Its
     add-on goes with it: same account, same day. False when an add-on is refused, with the message for that field in
     refused (an extra's, or a charge's: a borrow's charges on top are charges). */
  let refused = "";
  const mutate = () => {
    const t = entry(txnId);
    if (!t) return false;
    t.amount = amt;
    t.account = acc2;
    t.date = date2;
    t.note = note2;
    if (setDue) {
      if (due2) t.due = due2;
      else delete t.due; // no due day: none kept, not an empty one
    }
    const add = (kind, n, key) => setAddOn(t, kind, n) || ((refused = key), false);
    const ok = t.principal
      ? lend
        ? add("charge", ao.xcharge || 0, "charge.notNumber") && add("top", ao.extra || 0, "extra.notNumber")
        : add("top", ao.charges || 0, "charge.notNumber")
      : lend
        ? add("charge", ao.charge || 0, "charge.notNumber") && add("extra", ao.extra || 0, "extra.notNumber")
        : add("charge", ao.xcharge || 0, "charge.notNumber");
    relinkLoan(l.id);
    return ok;
  };
  /* never more paid back than is owed, the amounts on top counted: the rest would silently drop out of the loan */
  let after = /** @type {any} */ (null); // set inside tryChange's trial
  const ok = tryChange(() => {
    if (mutate() === false) return false;
    after = loanInfo(loan(l.id));
  });
  if (!ok) {
    snack(T(refused || "charge.notNumber"));
    return;
  }
  if (keptAmt(rnd(after.paid - after.total - Math.max(0, i.paid - i.total)), i.cur) > 0) {
    snack(
      t0.principal
        ? T("loan.alreadyPaid", { amount: hideFig(money(i.paid, i.cur), "loan:" + l.id) })
        : T("loan.onlyLeft", { amount: hideFig(money(rnd(i.unpaid + t0.amount), i.cur)) })
    );
    return;
  }
  /* over the loan's sheet: back to it, drawn again (Undo brings it back too); on its own: back where it was opened */
  guardOverdraw(mutate, date2, () => {
    if (over) {
      const back = loanBack(l.id);
      closeSheet2();
      withUndo(T("common.saved"), mutate, { row: l.id }, back);
      loanRedraw();
      return;
    }
    closeSheet();
    withUndo(T("common.saved"), mutate, { row: txnId });
  });
}
function saveLoan() {
  const v = readVals(),
    person = $("#f-person").value.trim(),
    amt = evalAmt(v.amount),
    due = $("#f-due").dataset.v,
    lend = F.lk === "lend";
  if (!person) {
    snack(T(lend ? "loan.whoLend" : "loan.whoBorrow"));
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
  if (!v.date) {
    snack(T("common.pickDate"));
    return;
  }
  if (due && due < v.date) {
    snack(T("loan.dueBefore"));
    return;
  }
  /* the card: a lend's transfer charge and extra, a borrow's charges */
  const ao = addOnAmounts($("#sheet .p"), acc(F.account).currency);
  if (!ao) return;
  const account = F.account,
    acct = acc(account),
    date = v.date,
    note = (v.note || "").trim(),
    x = (lend && ao.xcharge) || 0,
    top = (lend ? ao.extra : ao.charges) || 0;
  let merge = null;
  if (F.merge) {
    const ml = loan(F.merge);
    if (ml && ml.kind === F.lk && loanInfo(ml).open && loanInfo(ml).cur === acct.currency) merge = ml;
  }
  if (F.id) {
    saveKind({ amount: amt, account, date, note, person, loan: merge && merge.id, due, charge: x, top }, () => {
      showName("people", person);
      if (due) askNotify();
    });
    return;
  }
  const pid = newId(),
    ts = Date.now(),
    l = merge || { id: newId(), ts, kind: F.lk, person, account, date, note, status: "open" };
  let refused = "";
  const mutate = () => {
    if (!merge) S.loans.push(Object.assign({}, l));
    const t = {
      id: pid,
      ts,
      type: "loan",
      dir: lend ? "out" : "in",
      loan: l.id,
      principal: true,
      amount: amt,
      account,
      date,
    };
    if (due) t.due = due;
    t.note = note;
    S.txns.push(t);
    /* its add-ons, on this draw (also when it adds to an open tab): a lend's transfer charge, lent from the same
       account on the same day, and what the draw owes on top; false when one is refused */
    refused = lend && !setAddOn(t, "charge", x) ? "charge.notNumber" : "";
    if (!refused && !setAddOn(t, "top", top)) refused = lend ? "extra.notNumber" : "charge.notNumber";
    if (merge) relinkLoan(l.id);
    return !refused;
  };
  if (!tryChange(mutate)) {
    snack(T(refused)); // never saved without the add-on it was given
    return;
  }
  /* with an add-on, what is owed after it: the tab's, as the preview says */
  const M = n => money(n, acct.currency),
    msg = () =>
      x > 0 || top > 0
        ? T(lend ? "loan.msg.lentOwes" : "loan.msg.borrowedOwe", {
            amount: M(amt),
            who: person,
            owed: hideFig(M(loanInfo(loan(l.id)).left)),
          })
        : T(lend ? "loan.msg.lent" : "loan.msg.borrowed", { amount: M(amt), who: person });
  guardOverdraw(mutate, date, () => {
    S.settings.lastAcc = account;
    showName("people", person);
    closeSheet();
    withUndo(msg, mutate, { row: l.id });
    askNotify();
  });
}
/* "$60.00 to Sam written off": what was still owed, the amounts on top too, as reopening it says */
const offMsg = l => {
  const i = loanInfo(l);
  return T(l.kind === "lend" ? "loan.msg.writtenOff" : "loan.msg.forgiven", {
    amount: hideFig(money(i.left, i.cur)),
    who: loanWho(l),
  });
};
/* Write off / Mark as forgiven on the loan sheet, or Reopen on one written off (reopenLoan: "Sam owes you $50.00
   again", as dropping it back does) */
function writeOffLoan() {
  const l = loan(F.id);
  if (!l) return;
  const back = loanBack(l.id);
  closeSheet();
  if (l.status === "writeoff") {
    reopenLoan(l.id, back);
    return;
  }
  withUndo(
    offMsg(l),
    () => {
      loan(l.id).status = "writeoff";
    },
    null,
    back
  );
}
/* Delete on the loan sheet: asks first, saying how many entries go with it; Undo brings it all back, and the sheet */
function deleteLoan() {
  const l = F && loan(F.id);
  if (!l) return;
  const id = l.id,
    n = entryRows(loanEntries(id)).length;
  choiceDialog(
    T(l.kind === "lend" ? "loan.delLendQ" : "loan.delBorrowQ", { who: loanWho(l) }),
    T("loan.entriesGo", { count: n }),
    [
      { role: "out", label: T("common.cancel") },
      {
        role: "destroy",
        label: T("common.delete"),
        run: () => {
          const back = loanBack(id);
          closeSheet();
          withUndo(
            T("common.deleted"),
            () => {
              deleteEntries(S.txns.filter(t => t.type === "loan" && t.loan === id).map(t => t.id)); // with the payments' fees
              S.loans = S.loans.filter(x => x.id !== id); // even one left without a draw (a hand-made backup)
            },
            null,
            back
          );
        },
      },
    ],
    { row: true }
  );
}
/* Records a payment on loan l with its add-on (add: a loan's transfer charge, a lending's extra, a tip on top), as an
   entry linked both ways through setAddOn(): off or into the same account, on the same day. Fresh objects on every
   call, since a change runs more than once (tried, the overdraw check, then for real). False when the add-on is
   refused (the change is then not saved). */
function addPayment(l, pid, ts, amount, account, date, add) {
  const p = {
    id: pid,
    ts,
    type: "loan",
    dir: l.kind === "lend" ? "in" : "out",
    loan: l.id,
    amount,
    account,
    date,
    note: "",
  };
  S.txns.push(p);
  return !(add > 0) || setAddOn(p, l.kind === "lend" ? "extra" : "charge", rnd(add));
}
/* what a payment of amt on day `date` would cover of loan l's amounts on top (a lending's extra, a loan's charges), by
   the share-out loanInfo() makes; replacing payment id when that one is being edited */
function payCovers(l, amt, date, id) {
  const keep = S.txns,
    p = id
      ? { ...entry(id), amount: amt, date }
      : { id: "?", ts: Date.now(), type: "loan", dir: l.kind === "lend" ? "in" : "out", loan: l.id, amount: amt, date };
  S.txns = keep.filter(t => t.id !== id).concat(p);
  try {
    return loanInfo(l).topPaid[p.id] || 0;
  } finally {
    S.txns = keep;
  }
}
/* The message after a payment of amt (docs/specs/charges.md, "Saving"): with what it covered on top (top) and its add-on
   (add: a transfer charge, or a tip, which adds to the extra's figure), and what it leaves (left): " · Sam owes you
   $60.00", or " · all cleared" */
function payMsg(l, cur, amt, top, add, left) {
  const M = n => money(n, cur);
  let m;
  if (l.kind === "lend")
    m =
      add > 0 && top > 0
        ? T("loan.msg.gotBackIncl", { amount: M(rnd(amt + add)), extra: M(rnd(top + add)) })
        : add > 0
          ? T("loan.msg.gotBackTip", { amount: M(amt), extra: M(add) })
          : top > 0
            ? T("loan.msg.gotBackIncl", { amount: M(amt), extra: M(top) })
            : T("loan.msg.gotBack", { amount: M(amt) });
  else
    m =
      add > 0 && top > 0
        ? T("loan.msg.paidBackInclX", { amount: M(amt), charges: M(top), charge: M(add) })
        : add > 0
          ? T("loan.msg.paidBackX", { amount: M(amt), charge: M(add) })
          : top > 0
            ? T("loan.msg.paidBackIncl", { amount: M(amt), charges: M(top) })
            : T("loan.msg.paidBack", { amount: M(amt) });
  return (
    m +
    " · " +
    (left > 0
      ? T(l.kind === "lend" ? "prev.owes" : "prev.youOweWho", { who: loanWho(l), amount: hideFig(M(left)) })
      : T("loan.msg.allCleared"))
  );
}
/* The card's kinds on a loan's forms (docs/specs/charges.md, "Which form offers what"), for a new payment on loan l (t
   null) or entry t being edited: a loan's payment "+ Transfer charge"; a lending's payment "+ Add an extra" (a tip),
   or while it keeps one, the Charge card of a paid fee an older version recorded ("+ Add an extra" once it is
   removed); a lend's draw "+ Transfer charge" and "+ Add an extra" (owed on top); a borrow's draw "+ Add charges". */
function loanAddOnCard(l, t, cur, pre) {
  const lend = l.kind === "lend",
    a = t ? addOnOf(t) : null,
    row = (kind, n, more) => ({ kind, open: n > 0, value: n > 0 ? amtPre(n, cur) : "", ...more });
  if (t && t.principal)
    return addOnCard(
      lend ? [row("xcharge", a ? a.amount : 0), row("extra", t.onTop)] : [row("charges", t.onTop)],
      cur,
      { pre }
    );
  if (!lend) return addOnCard([row("xcharge", a ? a.amount : 0)], cur, { pre });
  const fee = a && a.type === "expense" ? a : null,
    tip = a && a.type === "income" ? a : null;
  return addOnCard(
    (fee ? [row("charge", fee.amount, { once: true })] : []).concat(row("extra", tip ? tip.amount : 0)),
    cur,
    { pre, one: true }
  );
}
/* The previews on the loan sheet's card and on its Edit (docs/specs/charges.md, "Previews"), each one line with the
   figures in bold: a payment's only when it carries an add-on or covers part of an amount on top ("● Bank −৳5,200.00 ·
   loan ৳5,000.00 + transfer charge ৳200.00", "● Bkash +৳1,250.00 · lending ৳1,100.00 + extra ৳150.00"); a draw's
   says what the whole loan would come to ("● Bkash −৳1,100.00 · Rafi would owe you ৳1,250.00 in all"). Empty until
   the amount is a number; a card that isn't yet one adds nothing. */
function loanPreviews() {
  const l = F && F.kind === "loan" && loan(F.id);
  if (!l) return;
  const one = $("#sheet .p"),
    t = F.editTxn && entry(F.editTxn),
    ed = t && F.edLayer && $(F.edLayer + " .p");
  if (one && one.querySelector("#f-amt")) addOnPreview(one, loanPreview(l, one, "f", F.account, null));
  if (ed && ed.querySelector("#ed-amt")) addOnPreview(ed, loanPreview(l, ed, "ed", F.editAcc, t));
}
function loanPreview(l, sc, pre, accId, t) {
  const a = acc(accId),
    amt = a ? keptAmt(evalAmt(sc.querySelector("#" + pre + "-amt").value), a.currency) : 0;
  if (!a || !(amt > 0)) return "";
  const lend = l.kind === "lend",
    cur = a.currency,
    ao = addOnKept(sc, cur),
    b = x => "<b>" + esc(x) + "</b>",
    M = n => ({ html: b(money(n, cur)) }),
    line = (n, part) => accTag(a) + " " + b(signed(n, cur)) + " · " + part;
  /* a draw: what the whole loan would come to with it changed ("Maya would owe you $360.00 in all") */
  if (t && t.principal) {
    const i = loanInfo(l),
      x = (lend && ao.xcharge) || 0,
      owes = rnd(amt + x + (lend ? ao.extra || 0 : ao.charges || 0)),
      all = Math.max(0, rnd(i.total - (i.owes[t.id] || 0) + owes - i.paid)),
      v = { who: loanWho(l), amount: { html: b(hideFig(money(all, cur), "loan:" + l.id)) } };
    // nothing left once it's changed: the loan's own word for that, not "would owe you $0.00 in all"
    const owe = keptAmt(all, cur) ? TH(lend ? "prev.wouldOweYou" : "prev.youdOwe", v) : TH("loan.st.cleared");
    return line(lend ? -(amt + x) : amt, owe);
  }
  const d = sc.querySelector("#" + pre + "-date"),
    top = payCovers(l, amt, (d && d.dataset.v) || today(), t ? t.id : null);
  if (lend) {
    const fee = ao.charge || 0,
      tip = ao.extra || 0;
    if (fee > 0) return line(amt - fee, TH("prev.lendOff", { amount: M(amt), charge: M(fee) }));
    return top + tip > 0
      ? line(amt + tip, TH("prev.lendExtra", { amount: M(rnd(amt - top)), extra: M(rnd(top + tip)) }))
      : "";
  }
  const x = ao.xcharge || 0;
  if (!(top > 0) && !(x > 0)) return "";
  return line(
    -(amt + x),
    top > 0 && x > 0
      ? TH("prev.loanChargesX", { amount: M(rnd(amt - top)), charges: M(top), charge: M(x) })
      : top > 0
        ? TH("prev.loanCharges", { amount: M(rnd(amt - top)), charges: M(top) })
        : TH("prev.loanX", { amount: M(amt), charge: M(x) })
  );
}
function payLoan() {
  const l = loan(F.id);
  if (!l) return;
  const i = loanInfo(l),
    v = readVals(),
    amt = evalAmt(v.amount),
    lend = l.kind === "lend";
  if (!(shown(amt, i.cur) > 0)) {
    snack(T("common.enterAmount"));
    return;
  }
  if (!acc(F.account)) {
    snack(S.accounts.some(a => a.currency === i.cur) ? T("common.pickAccount") : T("loan.noAccountIn", { cur: i.cur }));
    return;
  }
  /* the card: a loan's transfer charge, or a lending's extra (a tip on top) */
  const ao = addOnAmounts($("#sheet .p"), i.cur);
  if (!ao) return;
  const add = (lend ? ao.extra : ao.xcharge) || 0;
  /* asked only when the part over what is owed shows as more than 0 (what a save keeps, keptAmt()): paying the $66.67
     shown on a $66.667 tab, or $33.337 on $33.333, simply clears it, with no "$0.00 more" */
  if (keptAmt(rnd(amt - i.left), i.cur) > 0) {
    overpay(l, i, amt, F.account, v.date || today(), add);
    return;
  }
  const id = l.id,
    account = F.account,
    date = v.date || today(),
    left = keptAmt(rnd(i.left - amt), i.cur), // as loanInfo() says it afterwards
    pid = newId(),
    ts = Date.now();
  const mutate = () => addPayment(l, pid, ts, amt, account, date, add);
  if (!tryChange(mutate)) {
    snack(T(lend ? "extra.notNumber" : "charge.notNumber")); // never saved without the add-on it was given
    return;
  }
  const { m, said } = payInto(account, mutate, payMsg(l, i.cur, amt, payCovers(l, amt, date, null), add, left));
  saveChecked(m, date, said, { row: id });
}
/* Someone paid back more than they owed, or you did (docs/specs/charges.md, "Paid more than owed"): what is owed is
   i.left, the amounts on top included. The payment of i.left clears this loan with the card's add-on (add), and the
   extra is either on that payment, added to its add-on (a lending's extra on top, counted as income; a loan's
   transfer charge, counted as spending), or a new loan the other way. Either way the account gets or gives the full
   amount. A refused add-on saves nothing (tryChange). */
function overpay(l, i, amt, account, date, add) {
  const lend = l.kind === "lend",
    who = loanWho(l),
    extra = rnd(amt - i.left),
    cur = i.cur,
    pid = newId(),
    nid = newId(),
    qid = newId(),
    ts = Date.now();
  /* the payment that clears this loan, with its add-on (and the extra on it, when that's the answer); false when the
     add-on is refused */
  const clear = more => !(i.left > 0) || addPayment(l, pid, ts, i.left, account, date, rnd(add + (more || 0)));
  const book = (mutate, msg, row) => {
    if (!tryChange(mutate)) {
      snack(T(lend ? "extra.notNumber" : "charge.notNumber")); // never saved without the add-on it was given
      return;
    }
    const { m, said } = payInto(account, mutate, msg);
    saveChecked(m, date, said, { row });
  };
  const asLoan = () =>
    book(
      () => {
        if (!clear()) return false;
        S.loans.push({
          id: nid,
          ts,
          kind: lend ? "borrow" : "lend",
          person: l.person,
          account,
          date,
          note: "",
          status: "open",
        });
        S.txns.push({
          id: qid,
          ts: ts + 2,
          type: "loan",
          dir: lend ? "in" : "out",
          loan: nid,
          principal: true,
          amount: extra,
          account,
          date,
          note: "",
        });
      },
      T(lend ? "loan.over.lendToLoan" : "loan.over.loanToLend", {
        who,
        amount: hideFig(money(extra, cur), "loan:" + l.id),
      }),
      nid
    );
  /* the message names the whole add-on, the one typed included, as saved */
  const onIt = () =>
    book(
      () => clear(extra),
      T(lend ? "loan.over.asExtraMsg" : "loan.over.asChargeMsg", {
        who,
        amount: hideFig(money(rnd(add + extra), cur), "loan:" + l.id),
      }),
      l.id
    );
  const k = "loan:" + l.id, // hidden: what is paid over would tell what was left
    v = { who, amount: hideFig(money(extra, cur), k), owed: hideFig(money(i.left, cur), k) };
  choiceDialog(
    T(lend ? "loan.over.theyPaid" : "loan.over.youPaid", v),
    T(lend ? "loan.over.askLendOr" : "loan.over.askBorrowOr", v),
    [
      { role: "main", label: T(lend ? "loan.over.asExtra" : "loan.over.asCharge"), run: onIt },
      { role: "alt", label: T(lend ? "loan.over.asLoan" : "loan.over.asLend"), run: asLoan },
      { role: "out", label: T("common.goBack") },
    ]
  );
}
/* dropped on Cleared: ask how it was cleared, because one way moves money */
function clearLoan(id) {
  const l = loan(id);
  if (!l) return;
  const i = loanInfo(l),
    lend = l.kind === "lend",
    who = loanWho(l);
  if (!i.open) return;
  const account = payAccount(l, i) || (payArchived(l, i.cur)[0] || {}).id,
    pid = newId(),
    ts = Date.now();
  const paid = () => {
    if (!account) {
      snack(T("loan.noAccountIn", { cur: i.cur }));
      return;
    }
    /* everything left, the amounts on top included, with a payment's message */
    const mutate = () => {
      addPayment(l, pid, ts, i.left, account, today(), 0);
    };
    const msg = payMsg(l, i.cur, i.left, payCovers(l, i.left, today(), null), 0, 0),
      { m, said } = payInto(account, mutate, msg);
    guardOverdraw(m, today(), () => {
      V.showCleared = true;
      withUndo(said, m, { row: id });
    });
  };
  const off = () => {
    V.showCleared = true;
    withUndo(
      offMsg(l),
      () => {
        loan(id).status = "writeoff";
      },
      { row: id }
    );
  };
  /* with no account in the loan's currency, archived ones included, a payment can't be recorded: only writing it off is
     offered */
  const a = account && acc(account),
    v = {
      who,
      amount: hideFig(money(i.left, i.cur)),
      account: a ? accFull(a) : "",
      cur: i.cur,
    },
    offText = T(lend ? "loan.clear.writeOff" : "loan.clear.forgive");
  askDialog(
    T(lend ? "loan.clear.titleLend" : "loan.clear.titleBorrow", v),
    sentences(
      T(lend ? "loan.clear.owesYou" : "loan.clear.youOwe", v),
      account ? T(lend ? "loan.clear.into" : "loan.clear.from", v) : T("loan.noAccountIn", v)
    ),
    account ? T(lend ? "loan.clear.gotAll" : "loan.clear.paidAll") : offText,
    account ? paid : off,
    account ? { alt: [offText, off] } : undefined
  );
}
/* back to open: a written-off one just reopens; a fully paid one drops its latest payment (the user's choice) */
function reopenLoan(id, back) {
  const l = loan(id);
  if (!l) return;
  const i = loanInfo(l),
    lend = l.kind === "lend",
    who = loanWho(l);
  if (i.st === "writeoff") {
    withUndo(
      T(lend ? "loan.msg.owesAgain" : "loan.msg.oweAgain", { who, amount: hideFig(money(i.unpaid, i.cur)) }), // the top too
      () => {
        loan(id).status = "open";
      },
      { row: id },
      back
    );
    return;
  }
  if (i.st !== "cleared") return;
  const last = i.pays.slice().sort(byNewest)[0];
  if (!last) return;
  withUndo(
    T(lend ? "loan.msg.owesAgain" : "loan.msg.oweAgain", { who, amount: hideFig(money(last.amount, i.cur)) }),
    () => {
      deleteEntries([last.id]); // with its fee
      loan(id).status = "open";
    },
    { row: id },
    back
  );
}
/* the snooze, +1 day / +1 week on a due reminder, tapped on day `on` (default today): every unpaid draw due by then,
   else the next one, moves on from whichever is later, its due date or that day */
function extendLoan(l, days, on) {
  on = on || today();
  const i = loanInfo(l),
    due = i.draws.filter(t => i.rem[t.id] > 0 && t.due && t.due <= on), // what the reminder was about
    list = due.length ? due : [i.dueDraw || i.draws[i.draws.length - 1]];
  list.forEach(t => {
    if (t) t.due = addDays(t.due && t.due > on ? t.due : on, days);
  });
}
