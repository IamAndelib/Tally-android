/*
 * change.js — An entry already written, used again or put right (#82): its details copied as text (entryText), and the
 * same entry once more for today (dupEntry); several at once (changeMany), one person written two ways (joinPeople), an
 * account in the wrong currency (relabel).
 */
"use strict";

/* The words beside an entry's amount, [text key, amount]: what is inside it (charges or an extra a payment covered, a
   purchase's charge), then what is on top of it (f: its add-on). Its row shows them small (txLine). */
function amtNotes(t, f) {
  const lk = t.type === "loan" && (loan(t.loan) || {}).kind === "lend",
    top = t.type === "loan" && !t.principal ? topPaidOf(t.id) : 0,
    out = [];
  if (top > 0) out.push([lk ? "tx.extraIncl" : "tx.chargesIncl", top]);
  if (!f) return out;
  if (f.type === "income") out.push(["tx.extraOn", f.amount]);
  else if (t.type === "expense") out.push(["tx.chargeIncl", f.amount]);
  else if (isTrade(t)) out.push(["tx.chargeOn", f.amount]);
  else if (t.type === "loan" && t.dir === "in")
    out.push(["tx.chargeOff", f.amount]); // a lending payment's older fee
  else out.push(["tx.xchargeOn", f.amount]);
  return out;
}

/* Entry t as text to paste elsewhere: what it was, unless it is plain spending or income, then a line for each thing it
   has, "Amount: −$12.50". The entry's own figures only, never a balance: a deleted account's record (isMoved) brought a
   whole one, so its amount is left out. */
function entryText(t) {
  const a = acc(t.account),
    cur = a ? a.currency : S.settings.cur,
    f = addOnOf(t),
    fc = f ? (acc(f.account) || a || {}).currency || cur : cur,
    l = t.type === "loan" && loan(t.loan),
    lend = l && l.kind === "lend",
    plain = (t.type === "expense" || t.type === "income") && !t.feeOf,
    out = [],
    line = (key, value) => value && out.push(T("common.labelValue", { label: T(key), value }));
  if (t.type === "transfer") out.push(T("transfer.title"));
  else if (isMoved(t)) out.push(T("tx.movedFrom", { name: t.movedFrom }));
  else if (isTrade(t)) out.push(tradeNote(t));
  else if (t.type === "adjust") out.push(T("fix.title"));
  else if (t.type === "loan")
    out.push(
      T("tx." + (t.principal ? (lend ? "lentTo" : "borrowedFrom") : lend ? "theyPaidBack" : "youPaidBack"), {
        who: l ? loanWho(l) : "?",
      })
    );
  else if (t.feeOf) out.push(T(addOnWord(t)));
  if (!isMoved(t)) {
    const to = t.type === "transfer" && acc(t.to),
      notes = amtNotes(t, f).map(([k, n]) => T(k, { amount: money(n, fc) }));
    if (t.principal && t.onTop) notes.push(T(lend ? "tx.extraOn" : "tx.chargeOn", { amount: money(t.onTop, cur) }));
    let amt;
    if (t.type === "transfer") {
      amt = money(t.amount, cur);
      if (to && arrivedOwn(t)) amt += " \u2192 " + money(t.toAmount, to.currency);
    } else if (t.type === "expense")
      amt = signed(-(f && f.type === "expense" ? rnd(t.amount + f.amount) : t.amount), cur);
    else amt = signed(t.type === "loan" && t.dir !== "in" ? -t.amount : t.amount, cur);
    line("common.amount", [amt, ...notes].join(" \u00b7 "));
  }
  if (plain) {
    line("history.category", catName(cat(t.cat)));
    line(t.type === "income" ? "entry.receivedFrom" : "entry.paidTo", t.payee);
  } else if (t.type === "transfer") {
    line("transfer.from", a && a.name);
    line("transfer.to", (acc(t.to) || {}).name);
  }
  line("common.date", dayFull(t.date));
  if (l && t.principal && t.due) line("tx.due", dayFull(t.due));
  const note = isTrade(t) ? t.memo : t.note;
  if (note && !isMoved(t) && !autoNote(note)) line("common.note", note);
  return out.join("\n").replace(/\u2060/g, ""); // the row's word joiners are for the screen only
}
/* Copy in an opened entry. The shell says how it went: 0 not copied, 1 copied, 2 copied and the phone shows it itself
   (Android 13 on), so Tally says nothing. */
function copyEntry(id) {
  const t = entry(id);
  if (!t || !window.Android || !Android.copyText) return;
  const r = Android.copyText(entryText(t));
  if (r !== 2) snack(T(r ? "entry.copied" : "entry.notCopied"));
}

/* the entries Duplicate is for: spent, received, transferred, lent and borrowed; not a payment, a fix, an asset's or an
   add-on standing alone (they belong to something), nor an archived one */
const canDup = t =>
  !t.archived &&
  !t.feeOf &&
  (t.type === "transfer" ||
    ((t.type === "expense" || t.type === "income") && t.cat !== FREE_CHARGE) ||
    (t.type === "loan" && !!t.principal && !!loan(t.loan)));
/* the account a second entry starts from: the first one's while it is open, else an open one in its currency, else any
   (the one used last first); never `not` */
function dupAcc(id, not) {
  const a = acc(id);
  if (a && !a.archived) return id;
  const open = activeAccounts().filter(x => x.id !== not),
    same = open.filter(x => a && x.currency === a.currency),
    from = same.length ? same : open;
  return (from.find(x => x.id === S.settings.lastAcc) || from[0] || {}).id;
}
/* Duplicate in an opened entry: the form of a new one filled in with it, for today, its amount selected to type over.
   Nothing is written until Save, and the first entry is never touched. A due day, the archived mark and what it took
   from a balance fix are the first one's own; a hidden category has to be picked again; an amount doesn't follow into
   an account in another currency. */
function dupEntry(id) {
  const t = entry(id);
  if (!t || !canDup(t)) return;
  const two = t.type === "transfer";
  if (activeAccounts().length < (two ? 2 : 1)) {
    snack(T(two ? "transfer.needTwo" : "account.addFirst"));
    openOver(id, () => accForm(null, () => dupEntry(id))); // the copy waits for the account it needs
    return;
  }
  const f = addOnOf(t),
    cur = x => (acc(x) || {}).currency,
    account = dupAcc(t.account, t.to),
    fig = (n, was, now) => (n != null && was === now ? groupDigits(amtPre(n, now)) : ""),
    own = n => fig(n, cur(t.account), cur(account)),
    c = plainCat(t),
    d = {
      type: t.type,
      account,
      amt: own(t.amount),
      charge: f ? own(f.amount) || undefined : undefined,
      note: autoNote(t.note) ? "" : t.note || "",
      payee: t.payee,
      date: today(),
      now: true,
    };
  openOver(id, () => {
    if (t.type === "transfer") {
      const to = dupAcc(t.to, account);
      trSheet(null, { ...d, two: id, from: account, to, toAmt: fig(t.toAmount, cur(t.to), cur(to)) });
    } else if (t.type === "loan") {
      const l = loan(t.loan);
      loanForm(l.kind, {
        ...d,
        person: l.person || "",
        merge: l.id,
        top: t.onTop ? own(t.onTop) || undefined : undefined,
      });
    } else txSheet(null, t.type, null, { ...d, cat: c && !c.hidden ? c.id : null });
  });
  setTimeout(() => {
    const el = $("#f-amt");
    if (!el || !F || F.id) return;
    el.focus();
    el.select();
  }, 70); // after a form's own focus
}
/* the category entry t is filed under, if there still is one */
const plainCat = t => S.cats.find(c => c.id === t.cat);

/* ---- several entries at once: History's selection (selBar) ---- */
/* what a change can do with entries ids: `list`, the spending and received ones it changes (never an add-on: it goes
   with its entry); `stay`, the others, left as they are (transfers, loans, fixes, assets); `cur`, the list's
   currencies; `to`, the open accounts it could move to */
function selCan(ids) {
  const all = ids.map(id => entry(id)).filter(Boolean),
    can = t => (t.type === "expense" || t.type === "income") && !isAddOn(t),
    list = all.filter(can),
    cur = [...new Set(list.map(t => acc(t.account).currency))];
  return {
    list,
    stay: all.filter(t => !can(t)),
    cur,
    to: activeAccounts().filter(a => a.currency === cur[0] && list.some(t => t.account !== a.id)),
  };
}
/* why a button of the selection's bar can't be used (n entries selected; can: selCan's), or "" */
function selWhy(act, n, can) {
  if (!n) return T("many.pickFirst");
  if (act !== "sel-cat" && act !== "sel-acc") return "";
  if (!can.list.length) return T(act === "sel-cat" ? "many.noCat" : "many.noMove");
  if (act === "sel-cat") return "";
  if (can.cur.length > 1) return T("many.oneCur");
  return can.to.length ? "" : T("many.noOther", { currency: can.cur[0] });
}
/* Files entries ids under a category (those of its kind) or moves them to an account; what they have already isn't
   touched. Each entry's add-on goes along (a purchase's charge has its purchase's category). Moving one gives its
   balance fix back what it took: that fix is the old account's. Returns how many changed. */
function changeMany(ids, to) {
  const kind = to.cat && (cat(to.cat).kind === "in" ? "income" : "expense"),
    list = selCan(ids).list.filter(t => (to.cat ? t.type === kind && t.cat !== to.cat : t.account !== to.account));
  list.forEach(t => {
    const a = addOnOf(t);
    if (to.cat) {
      t.cat = to.cat;
      if (a && t.type === "expense") a.cat = to.cat;
      return;
    }
    fixGiveBack(t);
    t.account = to.account;
    if (a) a.account = to.account;
  });
  return list.length;
}
/* "The transfer stays as it is", or how many entries do */
const manyStay = stay =>
  stay.length
    ? "<div>" +
      (stay.length === 1 && stay[0].type === "transfer"
        ? TH("many.stayTransfer")
        : TH("many.stay", { count: stay.length })) +
      "</div>"
    : "";
/* the one value all of the list share, or "" */
const shared = (list, k) => (list.length && list.every(t => t[k] === list[0][k]) ? list[0][k] : "");
/* the change, with one Undo for all of it. The selection stays, for the next change, less what a filter no longer
   lists; with nothing left it ends. The focus goes back to the button (act) it came from. */
function manySave(ids, to, act) {
  closeSheet();
  let n = 0;
  withUndo(
    () => T("many.changed", { count: n }),
    () => {
      n = changeMany(ids, to);
    }
  );
  if (V.sel && !V.sel.size) selEnd();
  else landFocus(['[data-act="' + act + '"]']);
}
/* both kinds selected: a switch over the grid shows one at a time, spending first. Picking for one leaves the other */
function manyCatSheet(ids, page, side) {
  const { list, stay } = selCan(ids),
    has = ["expense", "income"].filter(k => list.some(t => t.type === k)),
    type = has.includes(side) ? side : has[0],
    mine = list.filter(t => t.type === type),
    kind = type === "income" ? "in" : "out",
    sel = shared(mine, "cat");
  F = { kind: "many", ids, type, cat: sel, page: page || catPageOf(kind, sel) };
  openSheet(
    T("many.catTitle", { count: mine.length }),
    (has.length > 1
      ? '<div class="ringsw" role="group" aria-label="' +
        TH("search.group.kind") +
        '">' +
        has
          .map(
            k =>
              '<button data-act="many-side" data-v="' +
              k +
              '" aria-pressed="' +
              (k === type) +
              '">' +
              (k === "income" ? ic("add") : ic("remove")) +
              "<span>" +
              TH(k === "income" ? "history.kind.in" : "history.kind.out") +
              " · " +
              esc(countText(list.filter(t => t.type === k).length)) +
              "</span></button>"
          )
          .join("") +
        "</div>"
      : "") +
      '<div class="catgrid" id="f-catgrid">' +
      catPageHTML(kind, sel, F.page) +
      "</div>" +
      (stay.length ? '<div class="chsum">' + manyStay(stay) + "</div>" : "")
  );
}
function manySide(type) {
  if (type === F.type) return;
  sheetSwap = true;
  manyCatSheet(F.ids, "", type);
  landFocus(['#sheet [data-act="many-side"][data-v="' + type + '"]']);
}
/* a category is one tap; the one they all have already changes nothing */
function manyCat(id) {
  const { ids } = F;
  if (id === F.cat) closeSheet();
  else manySave(ids, { cat: id }, "sel-cat");
}
/* Add in the grid: the new category is used at once; closed without one, the choice comes back */
function manyCatNew() {
  const { ids, type, page } = F;
  let saved = false;
  BACKTO = { screen: V.screen, open: () => saved || manyCatSheet(ids, page, type) };
  sheetSwap = true;
  catForm(
    null,
    type === "income" ? "in" : "out",
    id => {
      saved = true;
      manySave(ids, { cat: id }, "sel-cat");
    },
    page === "more"
  );
}
function manyAccSheet(ids) {
  const { list, cur } = selCan(ids);
  F = { kind: "many", ids, account: shared(list, "account") };
  openSheet(
    T("many.accTitle", { count: list.length }),
    accChips(
      "f-acc",
      F.account,
      null,
      activeAccounts().filter(a => a.currency === cur[0])
    ) +
      '<div id="many-sum"></div><div class="gap"></div><div class="gap"></div><button class="btn" data-act="many-move"></button>'
  );
  manyAcc(F.account);
}
/* the account picked: the balances it changes, before and after, and the button saying what it does */
function manyAcc(id) {
  F.account = id;
  setPressed("f-acc", id);
  const { list, stay } = selCan(F.ids),
    n = id ? list.filter(t => t.account !== id).length : 0,
    was = balances(),
    then = n ? balancesAfter(() => changeMany(F.ids, { account: id })) : was,
    fig = (b, a) => figHTML(money(b[a.id], a.currency)),
    rows = S.accounts
      .filter(a => a.id === id || (n && list.some(t => t.account === a.id)))
      .filter(() => n)
      .sort((a, b) => +(a.id === id) - +(b.id === id)) // where it goes comes last
      .map(
        a =>
          '<div class="r"><span>' +
          accTag(a) +
          "</span><span>" +
          fig(was, a) +
          " → <b>" +
          fig(then, a) +
          "</b></span></div>"
      )
      .join(""),
    go = /** @type {HTMLButtonElement} */ ($('#sheet [data-act="many-move"]'));
  $("#many-sum").innerHTML = rows || stay.length ? '<div class="chsum">' + rows + manyStay(stay) + "</div>" : "";
  go.disabled = !n;
  go.innerHTML = n ? ic("check") + TH("many.move", { count: n, account: acc(id).name }) : TH("common.pickAccount");
}
function manyMove() {
  const { ids, account } = F,
    change = () => changeMany(ids, { account });
  guardOverdraw(change, firstDip(change) || today(), () => manySave(ids, { account }, "sel-acc"));
}

/* ---- one person written two ways: the loan sheet's rename ---- */
const nameKey = s => curFold(s || "").trim();
/* one loan of each other person, the one with the newest entry first, six at most ("Same person as"); not the names
   taken off the suggestions */
function otherNames(l) {
  const seen = new Set([nameKey(l.person), "", ...hiddenNames("people")]),
    last = x => Math.max(0, ...loanEntries(x.id).map(t => t.ts || 0));
  return S.loans
    .map(x => ({ x, ts: last(x) }))
    .sort((a, b) => b.ts - a.ts)
    .filter(({ x }) => !seen.has(nameKey(x.person)) && seen.add(nameKey(x.person)))
    .slice(0, 6)
    .map(({ x }) => x);
}
/* What joining loan id's person to `name` does: `all`, the loans of the old name (each takes the new one), and `into`,
   the open ones of either name that become one list, by direction and currency: [kept, those emptied into it]. The
   loan on the sheet is the one kept. */
function joinPlan(id, name) {
  const old = nameKey(loan(id).person),
    all = S.loans.filter(l => nameKey(l.person) === old),
    by = new Map();
  S.loans
    .filter(l => all.includes(l) || nameKey(l.person) === nameKey(name))
    .sort((a, b) => +(b.id === id) - +(a.id === id))
    .forEach(l => {
      const i = loanInfo(l),
        k = l.kind + i.cur;
      if (i.open) by.set(k, (by.get(k) || []).concat(l));
    });
  /* only lists the old name is part of: two of the other name alone stay as they are */
  const into = [...by.values()].filter(g => g.length > 1 && g.some(l => all.includes(l)));
  return { all, into: into.map(([keep, ...gone]) => ({ keep, gone })) };
}
/* the name as it is written already, when another person has it and joining would do more than rename this loan; "" else */
function joinName(l, name) {
  const key = nameKey(name),
    old = nameKey(l.person), // none: loans without a name may be anyone's, so naming one is only about that one
    other = !!old && key !== old && S.loans.find(x => nameKey(x.person) === key);
  if (!other) return "";
  const p = joinPlan(l.id, name);
  return p.into.length || p.all.length > 1 ? other.person : "";
}
/* Joins them: no entry is changed but for the list it is in, so no balance moves and what is owed in all stays; the
   lists' notes go one after the other. */
function joinPeople(id, name) {
  const { all, into } = joinPlan(id, name);
  all.forEach(l => (l.person = name));
  into.forEach(({ keep, gone }) => {
    const ids = new Set(gone.map(l => l.id));
    S.txns = S.txns.slice(); // a new list: each loan's entries are found anew (loanEntries)
    S.txns.forEach(t => {
      if (t.type === "loan" && ids.has(t.loan)) t.loan = keep.id;
    });
    keep.note = [...new Set([keep, ...gone].map(l => l.note).filter(Boolean))].join(" · ");
    S.loans = S.loans.filter(l => !ids.has(l.id));
    relinkLoan(keep.id);
  });
}
/* What the question says, worked out on copies: `owed`, each joined list's total; `parts`, where the amounts on top
   counted so far (Extras, charges) change, as payments then go to whichever draw is due first: their sums before and
   after, equal when only the days change. */
function joinSays(id, name) {
  const kept = joinPlan(id, name).into.map(g => ({ id: g.keep.id, ids: [g.keep, ...g.gone].map(l => l.id) })),
    count = ids => {
      LPC = null;
      const mine = loanParts().filter(p => ids.includes((entry(p.of) || {}).loan)),
        days = {};
      mine.forEach(p => (days[p.date] = rnd((days[p.date] || 0) + p.amount)));
      return { sum: rnd(mine.reduce((s, p) => s + p.amount, 0)), days: JSON.stringify(Object.entries(days).sort()) };
    },
    before = kept.map(k => count(k.ids)),
    owed = [],
    parts = [];
  tryChange(() => {
    joinPeople(id, name);
    kept.forEach((k, n) => {
      const l = loan(k.id),
        i = loanInfo(l),
        now = count([k.id]);
      owed.push({ id: k.id, kind: l.kind, left: i.left, cur: i.cur });
      if (now.days !== before[n].days)
        parts.push({ id: k.id, kind: l.kind, cur: i.cur, was: before[n].sum, now: now.sum });
    });
  });
  LPC = null;
  return { owed, parts };
}
function joinAsk(id, name) {
  const old = loan(id).person,
    { owed, parts } = joinSays(id, name),
    fig = (n, p) => hideFig(money(n, p.cur), "loan:" + p.id), // each its own loan's: hidden but for the one that is open
    lines = [
      ...owed.map(o =>
        T(o.kind === "lend" ? "loan.join.lend" : "loan.join.borrow", { who: name, amount: fig(o.left, o) })
      ),
      ...(owed.length ? [] : [T("loan.join.names", { from: old, to: name })]),
      ...parts.map(p => {
        const lend = p.kind === "lend";
        return p.was === p.now
          ? T(lend ? "loan.join.extrasDays" : "loan.join.chargesDays")
          : T(lend ? "loan.join.extras" : "loan.join.charges", {
              before: fig(p.was, p),
              after: fig(p.now, p),
            });
      }),
    ];
  choiceDialog(
    T("loan.join.title", { a: old, b: name }),
    lines.join("\n"),
    [
      { role: "out", label: T("loan.join.keep"), run: () => (loanNamed(id, name), loanTitle(loan(id))) },
      {
        role: "main",
        label: T("loan.join.join"),
        run: () => {
          const back = loanBack(id);
          showName("people", name, old);
          withUndo(T("common.saved"), () => joinPeople(id, name), { row: id }, back);
          loanRedraw();
        },
      },
    ],
    { x: true }
  );
}

/* ---- an account in the wrong currency: its form's currency field ---- */
/* a loan of account id with an entry on another one too, {l, a: that account}: its money can't be in two currencies */
function relabelStop(id) {
  for (const l of accLoans(id)) {
    const t = S.txns.find(x => x.type === "loan" && x.loan === l.id && x.account !== id);
    if (t) return { l, a: acc(t.account) };
  }
  return null;
}
/* Account id was in cur all along: every figure stays. A transfer with an account in another currency gets what arrived
   written down, the same figure, unless it has one. */
function relabel(id, cur) {
  S.txns.forEach(t => {
    if (t.type !== "transfer" || (t.account !== id && t.to !== id) || t.toAmount != null) return;
    const o = acc(t.account === id ? t.to : t.account);
    if (o && o.currency !== cur) t.toAmount = t.amount;
  });
  acc(id).currency = cur;
}
/* what the question says of it, only what applies: its entries, its open loans, the transfers whose two amounts no
   longer go together, cents the new currency doesn't show, loans with so little left that they will read as cleared */
function relabelSays(id, cur) {
  const old = acc(id).currency,
    open = accLoans(id).filter(l => loanInfo(l).open),
    check = S.txns.filter(t => {
      if (t.type !== "transfer" || (t.account !== id && t.to !== id)) return false;
      const o = (acc(t.account === id ? t.to : t.account) || {}).currency;
      return o === old || (o === cur && t.toAmount != null && t.toAmount !== t.amount);
    }).length,
    cents = S.txns.some(
      t =>
        (t.account === id && shown(t.amount, cur) !== t.amount) ||
        (t.to === id && [t.toAmount != null ? t.toAmount : t.amount].some(n => shown(n, cur) !== n))
    );
  let gone = [];
  tryChange(() => {
    relabel(id, cur);
    LPC = null;
    gone = open.filter(l => !loanInfo(loan(l.id)).open);
  });
  LPC = null;
  return [
    T("history.count", { count: accUsers(id).length }),
    open.length && T("account.curLoans", { count: open.length }),
    check && T("account.curCheck", { count: check }),
    cents && T("account.curCents"),
    ...gone.map(l => T("account.curCleared", { who: loanWho(l) })),
  ]
    .filter(Boolean)
    .join(" \u00b7 ");
}
/* asks once, on the form's Save: the balance before and after, then go(); a loan in the way says so instead */
function relabelAsk(id, cur, change, go) {
  const a = acc(id),
    stop = relabelStop(id),
    fig = (n, c) => esc(hideFig(money(n, c), "acc:" + id));
  if (stop)
    return askDialog(
      T("account.curStop", { who: loanWho(stop.l), account: stop.a.name }),
      T("account.curStopFix"),
      T("common.ok"),
      null,
      { only: true }
    );
  const then = balancesAfter(change)[id];
  choiceDialog(
    T("account.curQ", { name: a.name, cur }),
    "",
    [
      { role: "out", label: T("common.cancel") },
      { role: "main", label: T("common.change"), run: go },
    ],
    {
      row: true,
      html:
        '<p class="big">' +
        fig(balances()[id], a.currency) +
        " \u2192 " +
        fig(then, cur) +
        '</p><p class="hint">' +
        esc(relabelSays(id, cur)) +
        "</p>",
    }
  );
}
