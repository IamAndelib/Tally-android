/*
 * change.js — An entry already written, used again or put right (#82): its details copied as text (entryText), and the
 * same entry once more for today (dupEntry).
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
      if (t.toAmount != null && to && to.currency !== cur) amt += " \u2192 " + money(t.toAmount, to.currency);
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
  const f = addOnOf(t),
    cur = x => (acc(x) || {}).currency,
    account = dupAcc(t.account),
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
      trSheet(null, { ...d, from: account, to, toAmt: fig(t.toAmount, cur(t.to), cur(to)) });
    } else if (t.type === "loan") {
      const l = loan(t.loan);
      loanForm(l.kind, { ...d, person: l.person || "", merge: l.id, top: t.onTop ? own(t.onTop) : undefined });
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
