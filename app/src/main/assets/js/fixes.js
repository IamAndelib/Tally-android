/*
 * fixes.js — A backdated entry taken out of a later balance fix (docs/specs/plan-limits-cards.md §6.2, §10.5; #65):
 * the fix an entry could explain (fixFor), the question on Save (fixAsk), moving money between an entry and its fix
 * (fixApply, fixGiveBack, fixUnlinkGone), the links migrate() keeps (fixLinksCheck), and what opened rows show: a
 * fix's receipt (fixReceipt) and, on an entry, the fixes it is part of (partOfFixes).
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
   in) and isn't at 0. null otherwise. */
function fixFor(t, to) {
  if (!t || (to && t.type !== "transfer")) return null;
  const id = to ? t.to : t.account,
    e = fixEffect(t, id);
  if (!e) return null;
  const f = S.txns
    .filter(x => x.type === "adjust" && x.account === id && x.date >= t.date)
    .reduce((a, x) => (!a || byOldest(x, a) < 0 ? x : a), null);
  return f && f.amount !== 0 && f.amount < 0 === e < 0 ? f : null;
}
/* what entry t takes out of fix f: all of t's effect on f's account (its add-on's too), at most what is left of the fix */
const fixTake = (t, f) => rnd(Math.min(Math.abs(fixEffect(t, f.account)), Math.abs(f.amount)));
/* takes entry t out of fix f: the fix is lowered by what t takes and keeps its first amount, t links to it */
function fixApply(t, f) {
  const k = fixTake(t, f),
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
/* a fix entries (or a later save that day) took all the way to 0: it stays, dim, "Fully explained" */
const fixExplained = f => f.type === "adjust" && f.amount === 0 && (f.was != null || !!f.steps);
/* Folds fix x into fix f, a fix of the same account and day (x the later one: a new save, or one migrate() finds): the
   amounts and first amounts add up, x's steps follow f's, x's links move to f. Where the links no longer hold (the
   first amount 0, or turned to the other side of 0, or less than they took) they end: the fix keeps its amount, so no
   balance changes, and its first step takes up the difference. txns: the entries holding the links. */
function fixFold(f, x, txns) {
  const first = rnd(fixFirst(f) + fixFirst(x)),
    links = f.was != null || x.was != null,
    steps = fixSteps(f).concat(fixSteps(x));
  f.amount = rnd(f.amount + x.amount);
  if (links) f.was = first;
  else delete f.was;
  if (x.note && !autoNote(x.note) && x.note !== f.note)
    f.note = f.note && !autoNote(f.note) ? f.note + " · " + x.note : x.note;
  if (!(f.archived && x.archived)) delete f.archived; // a new save shows
  txns.forEach(t =>
    FIX_SIDES.forEach(([id]) => {
      if (t[id] === x.id) t[id] = f.id;
    })
  );
  const w = f.was;
  if (w != null && (!w || (f.amount !== 0 && (f.amount < 0 !== w < 0 || Math.abs(f.amount) > Math.abs(w) + 0.0005)))) {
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
/* migrate(): a notebook's fixes, one per account per day: the later ones that day fold into the first (its id and
   time stay). Returns the entries without them. */
function fixFoldDays(txns) {
  const first = new Map(),
    gone = new Set();
  txns
    .filter(t => t.type === "adjust")
    .sort(byOldest)
    .forEach(t => {
      const k = t.account + " " + t.date,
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
  const links = fixLinked(f.id),
    steps = f.steps && f.steps.length > 1 ? f.steps : null;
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
/* the fixes entry t was taken out of (a transfer can be part of one on each side) */
const partOfFixes = t => FIX_SIDES.map(([id]) => t[id] && entry(t[id])).filter(f => f && f.type === "adjust");
/* A form's save asks first when its entry could explain a later balance fix (§6.2): pick() returns the entry once
   mutate has run, and go(m, said) saves with m: mutate itself, or mutate that also takes the entry out of its fix(es)
   (one change, so one Undo). Asked for a new entry, and for an edit of a linked one (mutate gives its money back
   first): an edit that leaves the link as it was keeps it without asking, and one that ends it says so (said, the
   snackbar's words). An edit of an entry that was never linked doesn't ask: it was in the balance the fix set. Go back
   (or Back) saves nothing. */
function fixAsk(mutate, pick, go) {
  const was = pick(),
    old = was ? FIX_SIDES.map(([id, amt]) => (was[id] ? { id: was[id], k: was[amt] } : null)) : null;
  if (old && !old.some(Boolean)) {
    go(mutate);
    return;
  }
  const fixesOf = t => [fixFor(t), fixFor(t, true)],
    yes = () => {
      const r = mutate();
      if (r !== false) {
        const t = pick();
        fixesOf(t).forEach(f => f && fixApply(t, f));
      }
      return r;
    };
  const b0 = balances();
  let sides = [],
    bNo = b0,
    bYes = b0;
  tryChange(() => {
    const r = mutate(),
      t = pick();
    sides = fixesOf(t).map(f => f && { f: { ...f }, k: fixTake(t, f), e: Math.abs(fixEffect(t, f.account)) });
    bNo = balances();
    fixesOf(t).forEach(f => f && fixApply(t, f));
    bYes = balances();
    return r;
  });
  const on = sides.filter(Boolean),
    accOf = f => acc(f.account) || { name: "?", currency: S.settings.cur };
  if (!on.length) {
    /* an edit moved it off its fix (another account, a later day, another amount's way) */
    const f = old && old.map(o => o && entry(o.id)).find(Boolean),
      a = f && accOf(f);
    go(mutate, a ? T("fix.ended", { account: a.name, amount: hideFig(money(bNo[f.account], a.currency)) }) : undefined);
    return;
  }
  if (old && sides.every((s, i) => (s ? s.f.id : null) === (old[i] ? old[i].id : null) && (!s || s.k === old[i].k))) {
    go(yes); // nothing the link depends on changed
    return;
  }
  const text = on
    .map(s =>
      T("fix.askText", {
        account: accOf(s.f).name,
        fix: signed(s.f.amount, accOf(s.f).currency),
        day: dayLabel(s.f.date),
      })
    )
    .join(" ");
  let yesL = T("fix.both"),
    noL = T("fix.noBoth");
  if (on.length === 1) {
    const s = on[0],
      a = accOf(s.f),
      id = s.f.account;
    yesL =
      s.k < s.e - 0.0005
        ? T("fix.yesPart", { account: a.name, rest: signed(rnd(bYes[id] - b0[id]), a.currency) })
        : T("fix.yes", { account: a.name, amount: hideFig(money(bYes[id], a.currency)) });
    noL = T("fix.no", { account: a.name, amount: hideFig(money(bNo[id], a.currency)) });
  }
  choiceDialog(T("fix.askTitle"), text, [
    { role: "main", label: yesL, run: () => go(yes) },
    { role: "alt", label: noL, run: () => go(mutate) },
    { role: "out", label: T("common.goBack") },
  ]);
}
