/*
 * fixes.js — A backdated entry taken out of a later balance fix (docs/specs/plan-limits-cards.md §6.2, §10.5; #65):
 * the fix an entry could explain (fixFor), the entry form's switch for it (fixOptOn, fixOptions, fixSave), moving
 * money between an entry and its fix (fixApply, fixGiveBack, fixLetGo, fixUnlinkGone), one fix per account per day (fixFold),
 * the links migrate() keeps (fixLinksCheck), editing a fix's amount (fixTook, fixFrom, fixSetFirst), and what opened
 * rows show: a fix's receipt (fixReceipt) and, on an entry, the fixes it is part of (partOfFixes).
 *
 * Stored so that an older Tally shows the same balances: the fix's `amount` is lowered (towards 0, never past it) and
 * its first amount kept in `was`; the entry keeps a link to the fix and what it took, as flat fields (Undo copies
 * entries shallowly): `fromFix`/`fixAmt` for its account, and `fromFix2`/`fixAmt2` for a transfer's To side.
 *
 * One fix per account per day: a second one that day folds into the first (fixFold), which lists each save in
 * `steps` ([{ts, amount}], the first the fix's own ts and first amount; stored only from two on). The steps add up to
 * the fix's first amount (`was`, else `amount`). The array is never changed in place, only replaced, so Undo's shallow
 * copies stay exact; an older Tally ignores it and shows one ordinary fix.
 */
"use strict";

/* the link fields of entry t's side on account id: a transfer's To side has its own pair */
const FIX_SIDES = [
  ["fromFix", "fixAmt"],
  ["fromFix2", "fixAmt2"],
];
const fixKeys = (t, id) => FIX_SIDES[t.type === "transfer" && id === t.to ? 1 : 0];
/* how entry t moves account id's money, with its add-on there (a purchase's charge, a transfer's charge on From: a
   missing receipt's charge was missing too): below 0 out, above 0 in, 0 when it doesn't (or isn't a kind a fix can
   hold: only spending, income and transfers, never an add-on on its own). find: an entry by id (migrate() passes its
   own). */
function fixEffect(t, id, find = entry) {
  if (t.feeOf) return 0;
  let e = 0;
  if (t.type === "expense") e = t.account === id ? -t.amount : 0;
  else if (t.type === "income") e = t.account === id ? t.amount : 0;
  else if (t.type === "transfer")
    e = t.account === id ? -t.amount : t.to === id ? (t.toAmount != null ? t.toAmount : t.amount) : 0;
  const a = e && t.feeId ? find(t.feeId) : null;
  if (a && a.feeOf === t.id && a.account === id && (a.type === "expense" || a.type === "income"))
    e += a.type === "income" ? a.amount : -a.amount;
  return rnd(e);
}
/* The balance fix entry t could explain: the nearest fix dated on or after its day on its account (to: on a
   transfer's To account), when that fix moved money the same way as t (a fix below 0 for money out, above 0 for money
   in) and isn't at 0. null otherwise. Never a deleted account's side of a transfer (side: dropAccount) or a move's
   record (isMoved), which are no fixes the person set. old (an edit: fixWas): the fix it is already part of stays its
   fix while it could be, unless the entry moved to an earlier day, so a fix that came in between since (moveAccount)
   changes nothing. */
function fixFor(t, to, old) {
  if (!t || (to && t.type !== "transfer")) return null;
  const id = to ? t.to : t.account,
    e = fixEffect(t, id);
  if (!e) return null;
  const fits = f => !!f && f.amount !== 0 && f.amount < 0 === e < 0,
    was = old && t.date >= old.date && old.ids.map(x => x && entry(x)).find(x => x && x.account === id); // either side: a kind change moves it
  if (was && was.type === "adjust" && was.date >= t.date && fits(was)) return was;
  const f = S.txns
    .filter(x => x.type === "adjust" && !x.side && !isMoved(x) && !isTrade(x) && x.account === id && x.date >= t.date)
    .reduce((a, x) => (!a || byOldest(x, a) < 0 ? x : a), null);
  return fits(f) ? f : null;
}
/* what an edit remembers of its entry t before it changes: by side, the fixes it is linked to, what it took out of each and
   how it moved the account there; and its day. null for a new entry */
const fixWas = t =>
  t
    ? {
        ids: FIX_SIDES.map(([id]) => t[id] || null),
        took: FIX_SIDES.map(([, amt]) => +t[amt] || 0),
        moved: [t.account, t.to].map(id => (id ? fixEffect(t, id) : 0)),
        date: t.date,
      }
    : null;
/* the fix on each side of entry t (its account or a transfer's From, then a transfer's To), or null */
const fixesFor = (t, old) => [fixFor(t, false, old), fixFor(t, true, old)];
/* what entry t takes out of fix f: all of t's effect on f's account (its add-on's too), at most what is left of the fix.
   An edit that leaves that effect as it was takes what it took (old: fixWas()): the fix may have grown since, and a
   note typed must not move the balance */
function fixTake(t, f, old) {
  const e = fixEffect(t, f.account),
    i = old ? old.ids.indexOf(f.id) : -1;
  return rnd(Math.min(i >= 0 && old.moved[i] === e ? old.took[i] : Math.abs(e), Math.abs(f.amount)));
}
/* takes entry t out of fix f: the fix is lowered by what t takes and keeps its first amount, t links to it */
function fixApply(t, f, old) {
  const k = fixTake(t, f, old),
    [id, amt] = fixKeys(t, f.account);
  if (!(k > 0)) return;
  if (f.was == null) f.was = f.amount;
  f.amount = rnd(f.amount - Math.sign(f.amount || f.was) * k);
  t[id] = f.id;
  t[amt] = k;
}
/* gives what entry t took back to its fix(es) (a fix that is gone is skipped) and ends its links; a fix whole again
   loses its `was` */
function fixGiveBack(t) {
  FIX_SIDES.forEach(([id, amt]) => {
    if (!t[id]) return;
    const f = entry(t[id]);
    if (f && f.type === "adjust" && f.was != null) {
      const n = rnd(f.amount + Math.sign(f.was) * (+t[amt] || 0));
      f.amount = Math.abs(n) > Math.abs(f.was) - 0.0005 ? f.was : n; // never past where it started
      if (f.amount === f.was) delete f.was;
    }
    delete t[id];
    delete t[amt];
  });
}
/* ends entry t's links WITHOUT giving anything back, for an entry whose effect on the account is kept in another way (its
   account is deleted or joined to another: moveAccount, dropAccount): the fix keeps its amount, so no balance changes,
   and its first amount drops by what t took; a fix with nothing left to it goes */
function fixLetGo(t) {
  FIX_SIDES.forEach(([id, amt]) => {
    if (!t[id]) return;
    const f = entry(t[id]);
    if (f && f.type === "adjust" && f.was != null) {
      f.was = rnd(f.was - Math.sign(f.was) * (+t[amt] || 0));
      delete f.steps; // they added up to the old first amount
      if (f.was === f.amount) delete f.was;
      if (!f.amount && f.was == null) S.txns = S.txns.filter(x => x !== f);
    }
    delete t[id];
    delete t[amt];
  });
}
/* after a delete: entries whose fix is gone lose their links (the entries stay) */
function fixUnlinkGone() {
  const fixes = new Set(S.txns.filter(t => t.type === "adjust").map(t => t.id));
  S.txns.forEach(t =>
    FIX_SIDES.forEach(([id, amt]) => {
      if (t[id] && !fixes.has(t[id])) {
        delete t[id];
        delete t[amt];
      }
    })
  );
}
/* the entries linked to fix id (on either side), oldest first */
const fixLinked = id => S.txns.filter(t => t.fromFix === id || t.fromFix2 === id).sort(byOldest);
/* migrate(): keeps a link only where it still holds: to a fix with its `was`, on the side's account and dated on or
   after the entry's day, the fix moving money the same way, for no more than the entry moved; any other link goes (the fix's
   amount stays, so no balance changes). `txns` are migrate()'s own entries. */
function fixLinksCheck(txns) {
  const all = new Map(txns.map(t => [t.id, t])),
    fixes = new Map(txns.filter(t => t.type === "adjust").map(t => [t.id, t]));
  txns.forEach(t =>
    FIX_SIDES.forEach(([id, amt], side) => {
      if (!t[id]) return;
      const f = fixes.get(t[id]),
        on = side ? t.to : t.account,
        e = fixEffect(t, on, x => all.get(x));
      if (
        !f ||
        f.was == null ||
        f.account !== on ||
        !(f.date >= t.date) ||
        !e ||
        f.was < 0 !== e < 0 ||
        !(t[amt] > 0) ||
        t[amt] > Math.abs(e) + 0.0005
      ) {
        delete t[id];
        delete t[amt];
      }
    })
  );
}
/* fix f's first amount (all it set, before entries were taken out of it), and the saves it was set in (fixFold) */
const fixFirst = f => (f.was != null ? f.was : f.amount);
const fixSteps = f => (f.steps && f.steps.length > 1 ? f.steps : [{ ts: f.ts, amount: fixFirst(f) }]);
/* what the entries linked to fix f took out of it, in all (0 and up) */
const fixTook = f =>
  rnd(
    fixLinked(f.id).reduce(
      (s, t) => s + (t.fromFix === f.id ? +t.fixAmt || 0 : 0) + (t.fromFix2 === f.id ? +t.fixAmt2 || 0 : 0),
      0
    )
  );
/* The balance fix f started from (the Edit balance fix sheet's line): its account's balance just before it, with what
   entries counted before it took out of it put back, so that what it starts from plus its first amount is what it set.
   null when its account isn't counted. */
function fixFrom(f) {
  const r = runBal()[f.id];
  if (!r) return null;
  const early = fixLinked(f.id)
    .filter(t => byOldest(t, f) < 0)
    .reduce((s, t) => s + (t.fromFix === f.id ? +t.fixAmt || 0 : 0) + (t.fromFix2 === f.id ? +t.fixAmt2 || 0 : 0), 0);
  return rnd(r.a - f.amount - Math.sign(fixFirst(f)) * early);
}
/* Edit balance fix's Save: fix f's first amount becomes n (not 0; the same way as before, and at least what its entries
   took, while they hold: the sheet refuses anything else). Its entries stay linked and keep what they took, so what is
   left of it follows; set once now, its saves of the day (steps) go. The same n changes nothing. */
function fixSetFirst(f, n) {
  if (n === fixFirst(f)) return;
  const k = fixTook(f);
  f.amount = rnd(n - Math.sign(n) * k);
  if (k > 0) f.was = n;
  else delete f.was;
  delete f.steps;
}
/* a fix entries (or a later save that day) took all the way to 0: it stays, dim, "Fully explained" */
const fixExplained = f => f.type === "adjust" && f.amount === 0 && (f.was != null || !!f.steps);
/* Folds fix x into fix f, a fix of the same account and day (x the later one: a new save, or one migrate() finds): the
   amounts and first amounts add up, x's steps follow f's, x's links move to f. Where the links no longer hold (the
   first amount 0, or turned to the other side of 0, or less than they took; or entries were taken out of both, one
   fix adding money and the other removing it: moveAccount) they end: the fix keeps its amount, so no balance changes,
   and its first step takes up the difference. txns: the entries holding the links. */
function fixFold(f, x, txns) {
  const first = rnd(fixFirst(f) + fixFirst(x)),
    links = f.was != null || x.was != null,
    apart = f.was != null && x.was != null && f.was < 0 !== x.was < 0,
    steps = fixSteps(f).concat(fixSteps(x));
  f.amount = rnd(f.amount + x.amount);
  if (links) f.was = first;
  else delete f.was;
  if (!(f.archived && x.archived)) delete f.archived; // a new save shows
  txns.forEach(t =>
    FIX_SIDES.forEach(([id]) => {
      if (t[id] === x.id) t[id] = f.id;
    })
  );
  const w = f.was;
  if (
    w != null &&
    (!w || apart || (f.amount !== 0 && (f.amount < 0 !== w < 0 || Math.abs(f.amount) > Math.abs(w) + 0.0005)))
  ) {
    txns.forEach(t =>
      FIX_SIDES.forEach(([id, amt]) => {
        if (t[id] === f.id) {
          delete t[id];
          delete t[amt];
        }
      })
    );
    steps[0] = { ts: steps[0].ts, amount: rnd(steps[0].amount + f.amount - w) };
    delete f.was;
  } else if (w != null && w === f.amount) delete f.was;
  f.steps = steps;
}
/* a fix that folds with the others of its account and day: one Tally saved, which has no note or one Tally wrote
   (autoNote). A one-sided "own transfer" row from version 1 keeps its note (the user's, or "Transfer (not tracked)"),
   so migrate() keeps it as its own row (state.js). */
const fixFolds = t => t.type === "adjust" && !isTrade(t) && (!t.note || autoNote(t.note));
/* migrate(): a notebook's fixes, one per account per day: the later ones that day fold into the first (its id and
   time stay). Returns the entries without them. */
function fixFoldDays(txns) {
  const first = new Map(),
    gone = new Set();
  txns
    .filter(fixFolds)
    .sort(byOldest)
    .forEach(t => {
      const k = t.account + " " + t.date + (t.archived ? " a" : ""), // an archived fix folds only with archived ones
        f = first.get(k);
      if (!f) first.set(k, t);
      else {
        fixFold(f, t, txns);
        gone.add(t);
      }
    });
  return gone.size ? txns.filter(t => !gone.has(t)) : txns;
}
/* the opened fix row's receipt (docs/specs/plan-limits-cards.md §6.2): the fix as first set (each save of the day with
   its time, when there were several), one line per entry taken out of it (oldest first: its title, its day, what it
   took, with the fix's own sign), then what is still not found (0: fully explained). null for a fix of one save that
   nothing was taken out of. */
function fixReceipt(f) {
  /* a step at 0 is a save its entries had fully explained before a later save that day ended their links (fixFold):
     nothing to show */
  const links = fixLinked(f.id),
    kept = (f.steps || []).filter(x => x.amount !== 0),
    steps = kept.length > 1 ? kept : null;
  if (!steps && (f.was == null || !links.length)) return null;
  const sign = Math.sign(fixFirst(f));
  return {
    was: fixFirst(f),
    steps: steps ? steps.map(x => ({ ts: x.ts, amount: x.amount })) : null,
    lines: links.map(t => ({
      what:
        t.type === "transfer"
          ? t.note || T("transfer.title")
          : [t.payee, t.note].filter(Boolean).join(" · ") || catName(cat(t.cat)),
      date: t.date,
      took: rnd(sign * (+(t.fromFix === f.id ? t.fixAmt : t.fixAmt2) || 0)),
    })),
    rest: f.amount,
  };
}
/* entry t (not an add-on alone) is all taken out of fixes: on each side it moves money, its fix took all of it, so
   deleting it leaves the balances as they are (the money goes back to the fix) */
const fixCovers = t =>
  FIX_SIDES.some(([id]) => t[id]) &&
  [t.account, t.type === "transfer" ? t.to : null].every(a => {
    const e = a ? fixEffect(t, a) : 0,
      [id, amt] = a ? fixKeys(t, a) : FIX_SIDES[0];
    return !e || (!!t[id] && Math.abs(Math.abs(e) - (+t[amt] || 0)) < 0.0005);
  });
/* the fixes entry t was taken out of (a transfer can be part of one on each side) */
const partOfFixes = t => FIX_SIDES.map(([id]) => t[id] && entry(t[id])).filter(f => f && f.type === "adjust");
/* The fix option (docs/specs/plan-limits-cards.md §6.2): a switch in the entry form for each side of its entry (0 its
   account or a transfer's From, 1 a transfer's To) that has a fix it could be part of (fixFor). On when the person
   switched it on for that fix (st: the form's switches, [{id, on}] by side); otherwise on for an edit of an entry
   linked to that fix (old: fixWas()), or for a new entry dated
   before the fix's day when the fix already took in another entry (catching up, receipt after receipt); off for
   anything else (an edit of an entry that wasn't part of it: the fix's figure already counts it). */
function fixOptOn(i, f, t, old, st) {
  const s = st && st[i];
  if (s && s.id === f.id) return s.on;
  if (old) return old.ids.includes(f.id);
  return t.date < f.date && fixLinked(f.id).some(x => x.id !== t.id);
}
/* what each side's switch would do, worked out on copies (nothing changes): null for a side without a fix, else the
   fix as it stands once the edit has given back what it took (f), how the entry moves its account (e), what it would
   take out of the fix (k), whether the switch is on, and the account's balance now, after Save with the switch off and
   after Save with it on. mutate: the form's change; pick(): its entry */
function fixOptions(mutate, pick, st) {
  const out = [null, null],
    b0 = balances(),
    txs = S.txns,
    L = S.loans;
  S.txns = txs.map(t => ({ ...t }));
  S.loans = L.map(l => ({ ...l }));
  try {
    const old = fixWas(pick());
    if (mutate() === false) return out;
    const t = pick(),
      off = balances();
    fixesFor(t, old).forEach((f, i) => {
      if (!f) return;
      const id = f.account,
        o = { f: { ...f }, e: fixEffect(t, id), k: fixTake(t, f, old), on: fixOptOn(i, f, t, old, st), now: b0[id] };
      fixApply(t, f, old);
      out[i] = { ...o, off: off[id], yes: balances()[id] };
    });
  } finally {
    S.txns = txs;
    S.loans = L;
  }
  return out;
}
/* A form's save with its fix option: m runs mutate, then takes the entry (pick()) out of each fix whose switch is on
   (one change, so one Undo; and what guardOverdraw() judges). said(): the snackbar's words once saved, msg (text, or a
   function giving it), or, when an edit ended a link (switched off, moved after its fix's day or to another account),
   "Out of the fix · Cash now $X". The switches are read now: the form is closed before m runs again. */
function fixSave(mutate, pick, msg) {
  const old = fixWas(pick()),
    st = ((F && F.fixOpt) || []).slice(),
    m = () => {
      const r = mutate();
      if (r !== false) {
        const t = pick();
        fixesFor(t, old).forEach((f, i) => f && fixOptOn(i, f, t, old, st) && fixApply(t, f, old));
      }
      return r;
    },
    said = () => {
      const t = pick(),
        i = old ? old.ids.findIndex(o => o && !(t && FIX_SIDES.some(([id]) => t[id] === o))) : -1,
        f = i >= 0 ? entry(old.ids[i]) : null,
        a = f && acc(f.account);
      if (a) return T("fix.ended", { account: a.name, amount: hideFig(money(balances()[a.id], a.currency)) });
      return typeof msg === "function" ? msg() : msg;
    };
  return { m, said };
}
