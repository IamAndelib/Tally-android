/*
 * search.js — Search, a mode of History (#37) opened from every tab: what a typed word finds (ignoring case and
 * accents; each word must start a word of the entry, in Chinese, Japanese and Thai as `Intl.Segmenter` finds them,
 * except that two characters or more match anywhere in those scripts; a number matches amounts), a payee and an amount
 * as History filters, and the mode itself: `V.find`, the field in History's top bar and the list under it redrawn
 * after typing pauses (`findInput()`, `findDraw()`), Back to where it was opened from (`findBack()`, `findUndo()`), and
 * the suggestions above the list (`findSugs()`: a payee, category, account, person, kind, month or year, an amount that
 * the typed words could mean, each with the entries it would leave; a tap sets it as a filter and takes its words out
 * of the field, `findPick()`; an asset opens instead). An archived entry is found and suggested only while Settings says so (`listRows()`).
 */
"use strict";

/* digits are read alike whichever script they are in (৪৫ is 45), a final sigma as any other, an emoji with or without the
   mark that colours it */
const srFold = s => {
  const f = curFold(s || "")
    .replace(/\uFE0F/g, "")
    .replace(/ς/g, "σ")
    .trim();
  return /(?![0-9])\p{Nd}/u.test(f) ? latinDigits(f) : f;
};
/* a text as search reads it: folded, and once more with a space for each apostrophe: "Facture d'eau" is found by "deau",
   as "McDonald's" by "mcdonalds", and by "eau" */
const srReads = s => {
  const apart = String(s).replace(/['‘’`´ʻʼ]/g, " ");
  return [srFold(s)].concat(apart === s ? [] : srFold(apart)).filter(Boolean);
};
/* scripts written without spaces between words (Chinese, Japanese kana, Thai, Lao, Myanmar, Khmer;
   Korean too: srFold decomposes Hangul into jamo): their word breaks come from Intl.Segmenter. */
const NO_SPACES =
  /[\u0E00-\u0EFF\u1000-\u109F\u1100-\u11FF\u1780-\u17FF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF]/;
/* a folded text's words: letters and digits with their marks. All else, a space, "+" or an emoji, stands between them */
const SR_WORD = /[\p{L}\p{N}][\p{L}\p{M}\p{N}\u200C\u200D]*/gu;
const srSplit = f => f.match(SR_WORD) || [];
/* the signs and codes of the notebook's currencies, as typed beside an amount ("R$", "brl", "kr"), folded too; a few are
   written with a word of their own that Intl doesn't know */
const SR_UNITS = {
  CNY: "元 块",
  TWD: "元",
  HKD: "元",
  JPY: "円",
  KRW: "원",
  RUB: "руб р",
  INR: "rs",
  PKR: "rs",
  BDT: "tk",
};
let SR_CUR = { seq: NaN, set: new Set(), re: /** @type {RegExp} */ (null) };
function srCurs() {
  if (SR_CUR.seq === saveSeq) return SR_CUR;
  const set = new Set();
  new Set([S.settings.cur, ...S.accounts.map(a => a.currency), ...S.assets.map(x => x.currency)]).forEach(c => {
    if (!c) return;
    let sign = "";
    try {
      sign = new Intl.NumberFormat(LOC.fmt, { style: "currency", currency: c })
        .formatToParts(0)
        .find(x => x.type === "currency").value;
    } catch (e) {}
    [c, curSym(c), sign, ...(SR_UNITS[c] || "").split(" ")].forEach(x => {
      const w = String(x || "").replace(/\.$/, ""); // "kr." is "kr"
      set.add(w.toLowerCase()).add(srFold(w));
    });
  });
  set.delete("");
  const any = [...set]
      .sort((a, b) => b.length - a.length)
      .map(x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("|"),
    cur = any ? "(?:" + any + ")" : "(?!)";
  /* an amount with what is written around it: "more than" before it, a currency on either side */
  SR_CUR = {
    seq: saveSeq,
    set,
    re: new RegExp(
      "(?<![\\p{L}\\p{N}.,])(?:[<>＜＞][=＝]?|[≤≥])?\\s*(?:" +
        cur +
        "\\s*)?\\p{Nd}[\\p{Nd}.,'’\0]*(?:\\s*" +
        cur +
        "\\.?(?![\\p{L}\\p{N}]))?",
      "giu"
    ),
  };
  return SR_CUR;
}
/* what was typed, split at spaces; an amount stays one word: a number the phone groups with spaces ("1 250,50"), its
   currency ("R$ 50", "50 kr"), "more than" before it ("> 50") */
const srWords = s =>
  (isGrp(" ") ? s.replace(/(?<![\d.,])\d{1,3}(\s\d{3})+(?!\d)/g, n => n.replace(/\s/g, "\0")) : s)
    .replace(srCurs().re, n => n.trimStart().replace(/\s/g, "\0").padStart(n.length))
    .split(/\s+/)
    .filter(Boolean)
    .map(w => w.replace(/\0/g, " "));
/* the amount a typed word is, folded, or null: {op, lo, hi} as in HF.amt: "eq" from lo up to but not including hi ("50":
   50 to 50.99, "10-20", "$50"), "gt", "lt", "ge" and "le" of lo (">50", "<50", "≥50" or ">=50", "≤50"); num: the number
   alone, when the word is no more than that and a currency */
const srBare = s => s.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
const SR_OPS = { ">": "gt", "<": "lt", ">=": "ge", "≥": "ge", "<=": "le", "≤": "le" };
function srAmount(w) {
  const m = /^([<>]=?|[≤≥])?\s*(.*)$/.exec(w);
  let s = m[2];
  for (const c of srCurs().set) {
    if (s.startsWith(c) && /^\s*\d/.test(s.slice(c.length))) s = s.slice(c.length);
    const e = s.replace(/\.$/, "");
    if (e.endsWith(c) && /\d\s*$/.test(e.slice(0, -c.length))) s = e.slice(0, -c.length);
  }
  s = srBare(s);
  const n = srNum(s);
  if (n) return m[1] ? { op: SR_OPS[m[1]], lo: rnd(n.lo), hi: 0, num: "" } : { op: "eq", ...n, num: s };
  const r = !m[1] && /^([\d.,'’\s]*\d)[-–—‒]([\d.,'’\s]*\d)$/.exec(s),
    lo = r && srNum(r[1]),
    hi = r && srNum(r[2]);
  return lo && hi && hi.lo > lo.lo ? { op: "eq", lo: lo.lo, hi: rnd(hi.lo + 10 ** -srDigits()), num: "" } : null;
}
/* the words typed: {n: the amount it is or null, ps: the words of a text it is ("coca-cola": coca and cola), sym: looked
   for as it is: an emoji or sign typed alone, "2.5"}. A sign that only begins an amount ("-", "$", ">") is nothing yet */
const srTerms = s =>
  srWords(srFold(s)).flatMap(w => {
    const n = srAmount(w),
      ps = n && n.op !== "eq" ? [] : srSplit(w);
    if (n) return [n.num && srSplit(n.num).length > 1 ? { n, ps: [], sym: n.num } : { n, ps, sym: "" }];
    if (ps.length) return [{ n, ps, sym: "" }];
    return /^[-+−–<>=≤≥]+$/.test(w) || srCurs().set.has(w) ? [] : [{ n, ps, sym: w }];
  });
/* the word segmenter of the phone's number and date locale (Chrome 87 on), null where it is missing */
let SEG = null,
  SEG_KEY = "";
function srSegmenter() {
  if (typeof Intl.Segmenter !== "function") return null;
  const key = String(LOC.fmt);
  if (SEG_KEY !== key) {
    SEG_KEY = key;
    try {
      SEG = new Intl.Segmenter(LOC.fmt, { granularity: "word" });
    } catch (e) {
      try {
        SEG = new Intl.Segmenter("en", { granularity: "word" });
      } catch (e2) {
        SEG = null;
      }
    }
  }
  return SEG;
}
/* where the words of a folded text start, when it holds a script written without spaces (else none are needed: the
   words are the pieces between separators): the starts of the pieces and of every word the segmenter finds */
function srStarts(f) {
  const seg = NO_SPACES.test(f) && srSegmenter();
  if (!seg) return [];
  const at = new Set(Array.from(f.matchAll(SR_WORD), m => m.index));
  /* the segmenter does not find the breaks in decomposed kana (バ as ハ + ゛), so it reads the composed text and each
     start is counted back into the folded one */
  let off = 0;
  const found = [];
  for (const g of seg.segment(f.normalize("NFC"))) {
    if (g.isWordLike) found.push(off);
    off += g.segment.normalize("NFD").length;
  }
  // not the same text (else): only the pieces between separators
  if (off === f.length) found.forEach(p => at.add(p));
  return [...at].sort((a, b) => a - b);
}
/* a folded text's words (the pieces between separators), with `.starts` (see srStarts) */
function srInfo(f) {
  const ws = srSplit(f);
  ws.starts = srStarts(f);
  return ws;
}
/* a typed word against one folded text: it starts one of its words, or is a few typos (a letter changed, missing, extra
   or two swapped) from one, when fuzzy: one typo from five letters, two from nine */
function srHitFolded(t, ws, w, fuzzy) {
  if (!t) return false;
  const nospace = NO_SPACES.test(w);
  /* in these scripts two characters or more match anywhere (compounds: スタンド in ガソリンスタンド); one character must
     start a word, which needs Intl.Segmenter (without it, anywhere) */
  if (nospace && (Array.from(w.normalize("NFC")).length >= 2 || !srSegmenter()))
    return t.replace(/\s+/g, "").includes(w);
  if (ws.starts.some(p => t.startsWith(w, p)) || (!nospace && ws.some(x => x.startsWith(w)))) return true;
  return fuzzy && !nospace && ws.some(x => typoNear(w, x));
}
/* the typos a word of this length may have: none under 5 letters, one from 5, two from 9 */
const typoMax = n => (n >= 9 ? 2 : n >= 5 ? 1 : 0);
/* the typed word is within its typos of a word, or of the start of one as long as the typed word */
function typoNear(w, x) {
  const k = typoMax(w.length);
  if (!k) return false;
  if (typos(w, x, k)) return true;
  for (let n = Math.max(1, w.length - k); n <= w.length + k && n < x.length; n++)
    if (typos(w, x.slice(0, n), k)) return true;
  return false;
}
/* Damerau–Levenshtein distance of at most `max` (a letter changed, missing, extra, or two neighbours swapped) */
function typos(a, b, max) {
  if (max <= 1) return oneTypo(a, b);
  if (Math.abs(a.length - b.length) > max) return false;
  let prev2 = null,
    prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, prev2[j - 2] + 1);
      row.push(d);
      if (d < low) low = d;
    }
    if (low > max) return false; // every way on is already too far
    prev2 = prev;
    prev = row;
  }
  return prev[b.length] <= max;
}
/* Damerau–Levenshtein distance of at most 1 */
function oneTypo(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length)
    return (
      a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
    );
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}
/* a typed number, the phone's way ("45", "1,250.50", "1.250,50"): "45" is anything from 45 to 45.99, "45.50" just that
   (up to three decimals, for the currencies that have them) */
function srNum(w) {
  if (!/^\d[\d.,'’\s]*$/.test(w)) return null;
  const v = evalAmt(w);
  if (v == null) return null;
  const m = /[.,](\d{1,3})$/.exec(w),
    grp = m && m[1].length === 3 && !!NUMSEP.grp && w.charAt(w.length - 4) === NUMSEP.grp, // "1,250": thousands
    d = m && !grp ? m[1].length : 0;
  return { lo: v, hi: d === 0 ? v + 1 : d === 3 ? +(v + 0.0005).toFixed(4) : v + 0.005 };
}
/* ---- marks: the part of a title or second line that a typed word matched, found while a row's markup is built (no
   walk over the drawn DOM). `HLW` holds the folded words while History's rows are drawn in search mode (histMonths),
   else null. The match is the filter's (a word starts a word of the text, by Intl.Segmenter in scripts without spaces;
   accents and capitals ignored; numbers never) laid over the text as written: a character that folds to several (ß →
   ss, & → " and ") is marked only when the match takes all of it. */
let HLW = null;
const hlTerms = q => {
  const w = srTerms(q).flatMap(x => (x.n ? [] : x.ps));
  return w.length ? w : null;
};
function hl(raw) {
  const s = String(raw == null ? "" : raw);
  if (!HLW || !s) return esc(s);
  let f = "",
    pos = 0;
  const cp = [], // per character: where it is in the folded text and in the original
    at = [], // per folded letter: its character
    apart = []; // where a word starts after an apostrophe (srReads)
  for (const ch of s) {
    const g = curFold(ch).replace(/ς/g, "σ"),
      o = pos;
    pos += ch.length;
    if (!g) {
      if (/\p{M}/u.test(ch)) {
        if (cp.length) cp[cp.length - 1].oe = pos; // a combining mark belongs to the letter before it
      } else apart.push(f.length);
      continue;
    }
    cp.push({ fa: f.length, fb: f.length + g.length, os: o, oe: pos });
    for (let i = 0; i < g.length; i++) at.push(cp.length - 1);
    f += g;
  }
  const R = [],
    add = (a, b) => {
      const x = cp[at[a]],
        y = cp[at[b - 1]];
      if (x && y && x.fa === a && y.fb === b) R.push([x.os, y.oe]);
    };
  const seg = srSegmenter(),
    starts = seg ? srStarts(f) : [];
  for (const w of HLW) {
    const nospace = NO_SPACES.test(w);
    if (nospace && (Array.from(w.normalize("NFC")).length >= 2 || !seg)) {
      for (let i = f.indexOf(w); i >= 0; i = f.indexOf(w, i + w.length)) add(i, i + w.length);
      continue;
    }
    /* the segmenter's words, the text's own and those after an apostrophe */
    const hits = new Set(starts.concat(nospace ? [] : apart).filter(p => f.startsWith(w, p)));
    if (!nospace) for (const m of f.matchAll(SR_WORD)) if (m[0].startsWith(w)) hits.add(m.index);
    hits.forEach(i => add(i, i + w.length));
  }
  if (!R.length) return esc(s);
  R.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  let h = "",
    last = 0;
  R.forEach(([a, b]) => {
    if (a < last) {
      if (b <= last) return;
      a = last;
    }
    h += esc(s.slice(last, a)) + '<mark class="hl">' + esc(s.slice(a, b)) + "</mark>";
    last = b;
  });
  return h + esc(s.slice(last));
}
/* what an entry can be found by: its payee, note, category, accounts, the loan's person (its note, by what was lent or
   borrowed) and the asset bought or sold. An add-on's stored category is only for older versions, never one it is in */
function srTexts(t) {
  const trade = isTrade(t),
    out = [t.payee, trade ? t.memo : t.note, (acc(t.account) || {}).name, t.to && (acc(t.to) || {}).name];
  if (trade) out.push(tradeName(t), tradeNote(t));
  if (t.cat && !isAddOn(t)) out.push(catName(cat(t.cat)));
  const l = t.type === "loan" && loan(t.loan);
  if (l) out.push(loanWho(l), t.principal && l.note);
  return out.filter(Boolean);
}
/* each entry's texts folded (and split into words, by Intl.Segmenter where needed) once, kept until the next save(): a
   keystroke then only compares */
let SR_CACHE = new Map(),
  SR_SEQ = -1;
function srCached(t) {
  if (SR_SEQ !== saveSeq) {
    SR_CACHE = new Map();
    SR_SEQ = saveSeq;
  }
  let c = SR_CACHE.get(t.id);
  if (!c) {
    const texts = /** @type {string[] & {words?: any[]}} */ (srTexts(t).flatMap(srReads));
    texts.words = texts.map(srInfo); // each text's words and where they start, for srHitFolded
    c = { texts, pay: t.payee ? srFold(t.payee) : "" };
    SR_CACHE.set(t.id, c);
  }
  return c;
}
const srFolded = t => srCached(t).texts;
/* the cache filled while search waits for its first letter, a slice of idle time at a time, so the first keystroke
   only compares (at 10,000 entries, folding them all took most of its time); it stops when search closes or a save
   empties the cache, and starts again with the next opening */
function srWarm() {
  const list = S.txns,
    seq = saveSeq,
    idle =
      window.requestIdleCallback || (f => setTimeout(() => f(/** @type {any} */ ({ timeRemaining: () => 8 })), 40));
  let i = 0;
  const step = d => {
    if (!V.find || seq !== saveSeq || list !== S.txns) return;
    while (i < list.length && d.timeRemaining() > 1) srCached(list[i++]);
    if (i < list.length) idle(step);
  };
  idle(step);
}
/* The figures a number finds an entry by (docs/specs/charges.md, "Search"): what its row and its opened part show of it,
   its own amounts (a transfer: what was sent and what arrived), its add-on's (a charge, a tip, a lend's transfer
   charge), a purchase's total with its charge, a draw's amount on top (a chip) and what a payment covered on top (with
   a tip, the Extra box's sum); a balance fix's without its sign, and the amount it was set to (its receipt's "Fixed
   by"). srRowFigs: the row's figure (a purchase: with its charge), which "more than" and "less than" compare. */
function srRowFigs(t) {
  const a = addOnOf(t);
  if (isMoved(t)) return hidden() ? [] : [Math.abs(t.came)]; // a whole balance: not found while balances are hidden
  if (t.type === "adjust") return [Math.abs(t.amount)];
  return [t.type === "expense" && a && a.type === "expense" ? rnd(t.amount + a.amount) : t.amount, t.toAmount].filter(
    v => v != null
  );
}
function srFigs(t) {
  if (isMoved(t)) return srRowFigs(t);
  if (t.type === "adjust" && !isTrade(t)) return [Math.abs(t.amount), Math.abs(fixFirst(t))];
  const a = addOnOf(t),
    out = srRowFigs(t).concat(Math.abs(t.amount));
  if (a) out.push(a.amount);
  if (t.type === "loan" && t.principal && t.onTop) out.push(t.onTop);
  const top = t.type === "loan" && !t.principal ? topPaidOf(t.id) : 0;
  if (top) out.push(top, rnd(top + (a && a.type === "income" ? a.amount : 0)));
  return out;
}
/* is one of the entry's figures the amount (srAmount, HF.amt): a typed number is any figure of it (srFigs), more and less
   than compare its row's (srRowFigs) */
function srAmountHit(t, n) {
  if (n.op === "eq") return srFigs(t).some(a => a >= n.lo - 1e-9 && a < n.hi);
  return srRowFigs(t).some(a =>
    n.op === "gt" ? a > n.lo : n.op === "lt" ? a < n.lo : n.op === "ge" ? a >= n.lo - 1e-9 : a <= n.lo + 1e-9
  );
}
/* an entry is found by its own words and figures, or by its add-on's words (an add-on has no row of its own: it is
   shown inside its entry, so that is the hit, listed once) */
function srEntryHit(t, q, fuzzy) {
  const fee = addOnOf(t),
    any = f => f(srFolded(t)) || (!!fee && f(srFolded(fee)));
  return q.every(x => {
    if (x.n && srAmountHit(t, x.n)) return true;
    if (x.sym) return any(tx => tx.some(s => s.includes(x.sym) && !/\d$/.test(s.slice(0, s.indexOf(x.sym)))));
    return x.ps.length > 0 && x.ps.every(p => any(tx => tx.some((s, i) => srHitFolded(s, tx.words[i], p, fuzzy))));
  });
}
/* ---- the payee and amount filters of History (`HF.pay`, `HF.amt`) */
/* "out:<folded payee>" is money spent there, "in:…" money received from them */
function srPayHit(t, pay) {
  const i = pay.indexOf(":"),
    out = pay.slice(0, i) === "out";
  return (out ? isSpend(t) : t.type === "income") && !!t.payee && srCached(t).pay === pay.slice(i + 1);
}
/* the payee as last written (a name is one whatever its capitals or accents), "" when no entry has it: as written on
   an entry search lists (an archived one only while Settings lets search find it), else on any */
function srPayName(pay) {
  const i = pay.indexOf(":"),
    arch = findArch();
  let best = /** @type {any} */ (null);
  const seen = t => arch || !t.archived;
  S.txns.forEach(t => {
    if (!srPayHit(t, pay)) return;
    if (best && seen(best) && !seen(t)) return;
    if (
      !best ||
      (seen(t) && !seen(best)) ||
      cmpDay(t.date, best.date) > 0 ||
      (t.date === best.date && (t.ts || 0) >= (best.ts || 0))
    )
      best = t;
  });
  return i < 0 || !best ? "" : best.payee.trim();
}
/* HF.amt, "op:lo" or "eq:lo:hi", as a typed amount (srAmount) */
function srAmtHit(t, amt) {
  const [op, lo, hi] = amt.split(":");
  return srAmountHit(t, { op, lo: +lo, hi: +hi });
}
/* the currency every account has, or "", and how many decimals an amount shows then */
const srCur = () =>
  S.accounts.length && S.accounts.every(a => a.currency === S.accounts[0].currency) ? S.accounts[0].currency : "";
function srDigits() {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency: srCur() }).resolvedOptions()
      .maximumFractionDigits;
  } catch (e) {
    return 2;
  }
}
/* the chip's words: "$50.00 to $50.99", "More than $50.00", "Less than $50.00", "At least $50.00", "At most $50.00". In the notebook's currency when every
   account has it, else the plain number in the phone's format. */
function srAmtLabel(amt) {
  const p = amt.split(":"),
    cur = srCur(),
    digits = srDigits();
  const show = n =>
    cur
      ? money(n, cur)
      : new Intl.NumberFormat(LOC.fmt, { minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(n);
  const key = { gt: "history.amtMore", lt: "history.amtLess", ge: "history.amtLeast", le: "history.amtMost" }[p[0]];
  if (key) return T(key, { amount: show(+p[1]) });
  const lo = +p[1],
    hi = rnd(+p[2] - 10 ** -digits);
  return hi <= lo + 1e-9 || +p[2] - lo < 1 - 1e-9 // a single amount (its range is narrower than a whole unit)
    ? show(lo)
    : T("history.amtRange", { from: show(lo), to: show(hi) });
}
/* ---- the mode: History with a field in its top bar (V.find). It always opens clean (all time, no filters, no words);
   from History its own filters and period wait in `keep` and come back with Back. */
/* steps: what each suggestion tapped changed, for Back; sugs: those suggestions as kept in the recent list, slot: the
   one recent search this search fills (recentSession) */
let FIND = { from: "home", keep: null, y: 0, steps: [], sugs: [], slot: null },
  FIND_BACK = false, // findBack is drawing: render() keeps no row of the search list in view
  FIND_T = 0,
  FIND_SAID = ""; // what the status for TalkBack (#find-live) says now
function openFind() {
  if (V.find) return;
  /* where it was left: History's filters, period, scroll, opened row and drawn rows; a tab's scroll */
  FIND = {
    from: V.screen,
    steps: [],
    sugs: [],
    slot: null,
    y: scrollY,
    keep:
      V.screen === "history"
        ? { hf: { ...HF }, hp: { ...HP }, y: scrollY, open: V.open, n: HSHOW.n, a: rowAnchor($("#app")) }
        : null,
  };
  HF = histBlank();
  histAllTime();
  HSHOW.sig = "";
  FIND_SAID = "";
  Object.assign(V, { find: true, screen: "history", sel: null, open: "" });
  render();
  srWarm();
  scrollTo(0, 0);
  const inp = $("#find-q");
  if (inp) inp.focus();
}
/* search mode ends (Back, or History left another way): the search is kept as it was left when it found something
   (recentSession), the mode's words, payee and amount are forgotten and History's period is put back: its own when
   search was opened from History, else all time (the caller sets the screen) */
function findEnd() {
  if (listRows(HLIST).length) recentSession(true);
  clearTimeout(FIND_T);
  V.find = false;
  if (FIND.keep) Object.assign(HP, FIND.keep.hp);
  else histAllTime();
  FIND.keep = null;
}
/* Android's Back in search mode: the last suggestion tapped is undone (its filter comes off, its words go back in the
   field at the places they were, the caret at the end); what was chosen or typed since stays. Returns false when no
   suggestion is left to undo. */
function findUndo() {
  const st = FIND.steps.pop();
  if (!st) return false;
  FIND.sugs.pop();
  const back = {};
  Object.keys(st.hf).forEach(k => {
    if (HF[k] === st.hf[k][1]) back[k] = st.hf[k][0]; // not if it was changed again since
  });
  const words = srWords(HF.q);
  st.words.forEach(([i, raw]) => words.splice(Math.min(i, words.length), 0, raw));
  HF = histNorm({ ...HF, ...back, q: words.join(" ") });
  if (st.hp && Object.keys(st.hp).every(k => HP[k] === st.hp[k][1]))
    Object.keys(st.hp).forEach(k => (HP[k] = st.hp[k][0]));
  recentSession(false); // the slot goes back to the suggestion before, if any (words alone wait to be used)
  HSHOW.sig = "";
  const inp = $("#find-q"),
    c = $('#app [data-act="find-clear"]');
  if (inp) inp.value = HF.q;
  if (c) c.hidden = !HF.q;
  findDraw();
  if (inp) {
    inp.focus({ preventScroll: true });
    try {
      inp.setSelectionRange(inp.value.length, inp.value.length);
    } catch (e) {}
  }
  return true;
}
/* the top bar's arrow: search mode ends at once, whatever suggestions were tapped */
function findBack() {
  const { from, keep, y } = FIND;
  findEnd();
  V.sel = null;
  V.open = "";
  HSHOW.sig = "";
  if (keep) {
    HF = keep.hf;
    V.screen = "history";
    HSHOW = { sig: histSig(), n: keep.n, from: 0 }; // the rows drawn so far, so the place can be reached
    if (keep.open && entry(keep.open)) V.open = keep.open;
  } else {
    V.screen = from; // drawScreen forgets History's filters
  }
  FIND_BACK = true;
  try {
    render();
  } finally {
    FIND_BACK = false;
  }
  scrollTo(0, keep ? keep.y : y);
  // the rows far down only have an estimated height until they are seen
  if (keep && keep.a) toAnchor(keep.a, $("#app"));
}
/* a word typed: the list under the bar follows after a short pause; the field itself is never redrawn (its caret, focus
   and an IME's composition stay) */
function findInput(v) {
  HF.q = v;
  const c = $('#app [data-act="find-clear"]');
  if (c) c.hidden = !v;
  clearTimeout(FIND_T);
  FIND_T = setTimeout(findDraw, 120);
}
function findDraw() {
  clearTimeout(FIND_T);
  if (!V.find || V.screen !== "history" || !$("#hbody")) return;
  histDrop();
  const p = histParts();
  $("#hhead").innerHTML = p.head;
  $("#hbody").innerHTML = p.body;
  scrollTo(0, 0);
  fitFigures($("#app"));
  histCenter($("#app"));
  histPinSet(); // the month headings drawn anew: the room kept above a row scrolled to
  histWatch();
  /* the count, said once typing has paused (this is that pause) and only when it changed */
  const live = $("#find-live"),
    said = findSaid(p);
  if (live && said !== FIND_SAID) live.textContent = FIND_SAID = said;
}
/* search mode, with something to look for: a sign that only begins an amount ("$", ">") is nothing yet */
const findAsked = () => !!V.find && srTermsOf(HF.q).length > 0;
/* what TalkBack hears of the result: how many entries; when there are none, how many suggestions, or the word that would
   find some */
function findSaid(p) {
  if (!p.body || p.idle) return "";
  const count = listRows(HLIST).length;
  if (!count && SUGS.length && HF.q.trim()) return T("search.sugCount", { count: SUGS.length });
  if (!count && FIXW && FIXW.q === HF.q) return T("search.fixBtn", { word: FIXW.word, count: FIXW.count });
  return T("history.count", { count });
}
/* a reset (the field's ✕, Clear all): Back does not undo the suggestions tapped before it, and what is searched next
   fills a slot of its own, so the search made before the reset stays kept */
function findReset() {
  FIND.steps = [];
  FIND.sugs = [];
  FIND.slot = null;
}
/* a filter chip removed by hand: a suggestion whose filters are all gone is no longer part of the search, so it isn't
   kept with what is typed next (FIND.sugs and FIND.steps go in step, one per suggestion tapped) */
function findChipGone() {
  FIND.steps.forEach((st, i) => {
    const ks = Object.keys(st.hf);
    if (ks.length && ks.every(k => HF[k] !== st.hf[k][1])) FIND.sugs[i] = "";
  });
}
function findClear() {
  findReset();
  HF.q = "";
  const inp = $("#find-q");
  if (inp) {
    inp.value = "";
    inp.focus();
  }
  const c = $('#app [data-act="find-clear"]');
  if (c) c.hidden = true;
  findDraw();
}
/* nothing found, in search mode: what was typed, a word one typo away that would find entries (never swapped in by
   itself), then Clear all */
let FIXW = null;
function findNone() {
  const q = HF.q.trim();
  let h = q ? TH("search.nothing", { q }) : TH("history.noMatch");
  FIXW = q ? findTypo() : null;
  if (FIXW)
    h +=
      '<div class="gap"></div><button class="btn tonal" data-act="find-fix">' +
      TH("search.fixBtn", { word: FIXW.word, count: FIXW.count }) +
      "</button>";
  return h + '<div class="gap"></div>' + histClearBtn();
}
/* a text's words as written: "d'électricité" is itself and "électricité" */
const rawWords = tx =>
  (tx.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}\u200C\u200D'’]*/gu) || []).flatMap(w => [
    w.replace(/['’]+$/, ""),
    ...(/['’]./.test(w) ? w.split(/['’]/) : []),
  ]);
/* the typed word (five letters or more) that a few typos (see typoMax) from a word of the entries would find most of
   them: {i (its place among the words), word, count, q (the field it was made for)} */
function findTypo() {
  const toks = srWords(HF.q),
    terms = toks.map(tk => srBare(srFold(tk)));
  for (let i = 0; i < terms.length; i++) {
    const w = terms[i];
    if (w.length < 5 || NO_SPACES.test(w) || srNum(w) != null) continue;
    const others = toks.filter((x, j) => j !== i && terms[j]).join(" "), // as typed: ">50" stays more than 50
      seen = new Map(); // folded word -> {raw, n (entries with it)}
    histPick({ ...HF, q: others }).forEach(t => {
      if (t.archived && !findArch()) return; // search leaves an archived entry out, unless Settings says otherwise
      const own = new Set();
      srTexts(t).forEach(tx =>
        rawWords(tx).forEach(raw => {
          const f = srFold(raw);
          if (!f || /\s/.test(f) || own.has(f) || !typoNear(w, f)) return;
          own.add(f);
          const c = seen.get(f) || { raw: raw.toLowerCase(), n: 0 };
          c.n++;
          seen.set(f, c);
        })
      );
    });
    let best = /** @type {any} */ (null);
    [...seen.values()]
      .sort((a, b) => b.n - a.n)
      .slice(0, 5)
      .forEach(c => {
        const n = listRows(histPick({ ...HF, q: (others + " " + srFold(c.raw)).trim() })).length;
        if (n && (!best || n > best.count)) best = { i, word: c.raw, count: n };
      });
    if (best) return { ...best, q: HF.q };
  }
  return null;
}
/* the button: that word takes the misspelt one's place in the field */
function findFix() {
  const f = FIXW;
  if (!f || f.q !== HF.q || f.i < 0) return findDraw(); // the field moved on: the list is about to follow
  const toks = srWords(HF.q);
  toks[f.i] = f.word;
  HF.q = toks.join(" ");
  const inp = $("#find-q");
  if (inp) inp.value = HF.q;
  const c = $('#app [data-act="find-clear"]');
  if (c) c.hidden = !HF.q;
  findDraw();
  if (inp) {
    inp.focus({ preventScroll: true });
    try {
      inp.setSelectionRange(inp.value.length, inp.value.length);
    } catch (e) {}
  }
}
/* the top bar of search mode: Back, the field (its ✕ only while there are words) and, with hidden balances, the eye */
function findBar() {
  return (
    '<header class="appbar"><button class="icon" data-act="find-back" aria-label="' +
    TH("common.back") +
    '">' +
    ic("back") +
    '</button><h1 class="vh">' +
    TH("search.field") +
    '</h1><div class="srbox">' +
    ic("search") +
    '<input id="find-q" type="search" enterkeyhint="search" autocomplete="off" placeholder="' +
    TH("search.field") +
    '" aria-label="' +
    TH("search.field") +
    '" value="' +
    esc(HF.q) +
    '"><button class="icon" data-act="find-clear" aria-label="' +
    TH("search.clear") +
    '"' +
    (HF.q ? "" : " hidden") +
    ">" +
    ic("close") +
    "</button></div>" +
    eyeBtn() +
    "</header>"
  );
}
/* the field as it is now (focus and caret), to be put back after the screen is drawn anew */
function findKeep() {
  const i = $("#find-q");
  return i && document.activeElement === i ? { a: i.selectionStart, b: i.selectionEnd } : null;
}
function findRestore(k) {
  const i = $("#find-q");
  if (!k || !i) return;
  if (document.activeElement !== i) i.focus({ preventScroll: true });
  try {
    i.setSelectionRange(k.a, k.b);
  } catch (e) {}
}

/* ---- suggestions: what the typed words could mean as a filter. Each one is {g (group), title, emb, idx (the typed
   words that found it), apply() → {f, p} (the filters, and the period if it changes, that tapping sets)}; one that is
   no filter but something to open has {about (its line), open()} instead. */
let SUGS = [];
const SUG_MAX = 3, // shown per group
  SUG_LOOK = 8; // counted per group before the three with entries are picked
/* the typed words: as typed, the amount each may be, and folded for a name (nothing for "more than 50") */
function sugTokens(q) {
  return srWords(q).map(raw => {
    const w = srFold(raw),
      n = srAmount(w);
    return { raw, n, f: n && n.op !== "eq" ? "" : srBare(w) };
  });
}
/* which typed words find a name, by the rule of the entries (srHitFolded): it starts one of its words, or, in scripts
   without spaces, a word of two characters or more is anywhere in it. `whole`: from 3 letters on, or the whole name,
   for the short fixed names (a month, a kind). */
function sugHits(name, toks, whole) {
  const forms = srReads(name).map(f => ({ f, ws: srInfo(f) })),
    out = [];
  toks.forEach((t, i) => {
    if (Array.from(t.f).length < 2 && !NO_SPACES.test(t.f)) return; // from two typed letters (one character is a word in scripts without spaces)
    const ps = srSplit(t.f), // "coca-cola" finds the name by each of its words
      starts = ps.length > 0 && ps.every(p => forms.some(x => srHitFolded(x.f, x.ws, p, false)));
    if (whole ? forms.some(x => x.f === t.f) || (t.f.length >= 3 && starts) : starts) out.push(i);
  });
  return out;
}
/* the entries a choice would leave, as History counts them: rows, in that period */
function sugCount(f, p) {
  const [s, e] = range(p);
  return listRows(S.txns.filter(t => t.date >= s && t.date <= e && histMatch(t, f))).length;
}
const MONTH_DTF = {};
/* the phone's own way with dates: the 12 months' names, alone, short ("Jun." loses its dot) and as a date has them
   ("14 июня"); the words between ("14 de junio de 2026"); whether the month comes first in figures ("6/14/2026") */
function sugMonths() {
  const key = String(DATE_LOC);
  if (!MONTH_DTF[key]) {
    const make = o => {
      try {
        return new Intl.DateTimeFormat(DATE_LOC, o); // the Gregorian calendar, as every month label is
      } catch (e) {
        return new Intl.DateTimeFormat("en", o);
      }
    };
    const between = new Set(),
      names = Array.from({ length: 12 }, () => new Set());
    [{ month: "long" }, { month: "short" }].forEach(o => {
      [o, { ...o, day: "numeric", year: "numeric" }, { ...o, year: "numeric" }].forEach(x => {
        const f = make(x);
        names.forEach((set, m) =>
          f.formatToParts(new Date(2021, m, 15)).forEach(p => {
            if (p.type === "month") set.add(p.value.replace(/\.$/, ""));
            else if (p.type === "literal") srSplit(srFold(p.value)).forEach(w => between.add(w));
          })
        );
      });
    });
    const order = make({ day: "numeric", month: "numeric", year: "numeric" })
      .formatToParts(new Date(2021, 0, 15))
      .map(p => p.type);
    MONTH_DTF[key] = {
      names: names.map(s => [...s]),
      between,
      monthFirst: order.indexOf("month") < order.indexOf("day"),
    };
  }
  return MONTH_DTF[key];
}
/* what each typed word is of a date: {y, ms (the months it can be), d}, all of them in "2026-06-14", or null */
function sugDateParts(toks) {
  const mon = sugMonths(),
    named = toks.map(() => []);
  mon.names.forEach((ns, m) => new Set(ns.flatMap(n => sugHits(n, toks, true))).forEach(i => named[i].push(m + 1)));
  const part = (y, m, d) => {
    if ((m && (+m < 1 || +m > 12)) || (d && (+d < 1 || +d > 31))) return null;
    return { y: y || "", ms: m ? [+m] : [], d: +d || 0, figures: true };
  };
  return toks.map((t, i) => {
    if (named[i].length) return { y: "", ms: named[i], d: 0, figures: false };
    const w = latinDigits(t.raw.normalize("NFKC")).replace(/[.,]$/, "");
    let m = /^(\d{4})([-/.])(\d{1,2})(?:\2(\d{1,2}))?$/.exec(w);
    if (m) return part(m[1], m[3], m[4]);
    m = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4})$/.exec(w);
    if (m) {
      const swap = m[2] !== "." && (mon.monthFirst ? +m[1] <= 12 : +m[3] > 12);
      return swap ? part(m[4], m[1], m[3]) : part(m[4], m[3], m[1]);
    }
    m = /^(\d{1,2})[-/.](\d{4})$/.exec(w);
    if (m) return part(m[2], m[1], 0);
    m = /^(?:(\d{4})[年년])?(?:(\d{1,2})[月월])?(?:(\d{1,2})[日号號일])?$/.exec(w);
    if (m && m[0]) return part(m[1], m[2], m[3]);
    if (/^\d{4}$/.test(w)) return { y: w, ms: [], d: 0, figures: false };
    m = /^(\d{1,2})(?:st|nd|rd|th|er|o|a|e)?$/i.exec(w);
    return m && +m[1] >= 1 && +m[1] <= 31 ? { y: "", ms: [], d: +m[1], figures: false } : null;
  });
}
/* the periods the typed words name, among the dates that have entries: {title, idx, p, first (before the other groups)}.
   Today and yesterday; a month with a year or a day beside it is one period ("may 2025" the month, "jun 14" the day in
   each year that has entries on it, newest first, "jun 14 2026" that day) and takes the words it used, "de" in "14 de
   junio" too, so the plain month and year of the same words are left out; else a month, for each year that has entries
   in it, newest first; a year */
function sugPeriods(toks, dates) {
  const parts = sugDateParts(toks),
    { between } = sugMonths(),
    out = [],
    usedMon = new Set(),
    usedYear = new Set(),
    add = (period, anchor, title, idx, first) =>
      out.push({ title, idx, first, p: { period, anchor, rs: null, re: null } });
  /* the words between two parts of the date, or after the last ("2026 г.") */
  const all = idx => {
    const on = new Set(idx);
    toks.forEach((t, i) => on.has(i - 1) && between.has(t.f) && (on.has(i + 1) || i === toks.length - 1) && on.add(i));
    return [...on];
  };
  [
    ["today", today()],
    ["yesterday", addDays(today(), -1)],
  ].forEach(([k, d]) => {
    const idx = sugHits(T("day." + k), toks, true);
    if (idx.length) add("day", d, T("day." + k), idx);
  });
  const alone = k => parts.flatMap((x, j) => (x && x[k] && !x.ms.length && !(k === "d" ? x.y : x.d) ? [j] : []));
  const months = new Set(parts.flatMap(x => (x ? x.ms : [])));
  months.forEach(m => {
    const i = parts.findIndex(x => x && x.ms.includes(m)),
      own = parts[i],
      ds = own.d ? [i] : alone("d"),
      ys = own.y ? [i] : alone("y");
    ds.forEach(j =>
      (ys.length ? ys : [-1]).forEach(k => {
        const at = "-" + pad(m) + "-" + pad(parts[j].d);
        dates
          .filter(d => d.slice(4) === at && (k < 0 || d.slice(0, 4) === parts[k].y))
          .forEach(d => {
            add("day", d, dayFull(d), all([i, j].concat(k < 0 ? [] : k)), true);
            usedMon.add(m);
            if (k >= 0) usedYear.add(k);
          });
      })
    );
    if (!ds.length)
      ys.forEach(k => {
        const ym = parts[k].y + "-" + pad(m);
        if (!dates.some(d => monthOf(d) === ym)) return;
        add("month", monthSpan(ym)[0], capFirst(monthLabel(ym, true)), all([i, k]), true);
        usedMon.add(m);
        usedYear.add(k);
      });
  });
  [...new Set(dates.map(monthOf))].forEach(ym => {
    const m = +ym.slice(5),
      idx = parts.flatMap((x, i) => (x && x.ms.includes(m) && !x.y && !x.d ? [i] : []));
    if (idx.length && !usedMon.has(m)) add("month", monthSpan(ym)[0], capFirst(monthLabel(ym, true)), idx);
  });
  parts.forEach((x, i) => {
    if (x && x.y && !x.ms.length && !usedYear.has(i) && dates.some(d => d.slice(0, 4) === x.y))
      add("year", x.y + "-01-01", x.y, [i]);
  });
  return { list: out, figures: parts.map(x => !!x && x.figures) };
}
const SUG_KIND_EMB = {
  out: { i: "payments", c: "#5f7389" },
  in: { i: "savings", c: "#15a06f" },
  xfer: XFER_EMB,
  lend: LOAN_EMB.lend,
  borrow: LOAN_EMB.borrow,
  fix: { i: "build", c: "#7a8190" },
  charges: { i: "request_quote", c: CHARGES_C },
  extras: { i: "add_circle", c: CHARGES_C },
};
const SUG_AMT_EMB = { i: "paid", c: "#7a8190" };
const SUG_PERIOD_EMB = { i: "event", c: "#4b5fd6" };
const catLabel = c => (c.kind === "in" ? "catIn" : "catOut");
/* every suggestion the typed words give, in the order of the groups (not yet counted) */
function sugFind(toks) {
  const out = [],
    add = (g, title, emb, idx, use, apply, set, label) => out.push({ g, title, emb, idx, use, apply, set, label });
  const pays = new Map(),
    cats = new Map(),
    accs = new Map(),
    whos = new Map();
  const arch = findArch(),
    listed = S.txns.filter(t => arch || !t.archived); // an archived entry is suggested only while search finds it
  listed.forEach(t => {
    if (t.feeOf && entry(t.feeOf)) return;
    if (t.cat) cats.set(t.cat, (cats.get(t.cat) || 0) + 1);
    accs.set(t.account, (accs.get(t.account) || 0) + 1);
    if (t.to) accs.set(t.to, (accs.get(t.to) || 0) + 1);
    const lo = t.loan && loan(t.loan);
    if (lo && lo.person) whos.set(lo.person, (whos.get(lo.person) || 0) + 1);
    if (!t.payee || !srCached(t).pay) return;
    const way = isSpend(t) ? "out:" : t.type === "income" ? "in:" : "";
    if (!way) return;
    const key = way + srCached(t).pay;
    const p = pays.get(key);
    if (!p) pays.set(key, { name: t.payee.trim(), best: t, n: 1 });
    else {
      p.n++;
      if (cmpDay(t.date, p.best.date) > 0 || (t.date === p.best.date && (t.ts || 0) >= (p.best.ts || 0))) {
        p.best = t;
        p.name = t.payee.trim();
      }
    }
  });
  const hit = (name, whole) => sugHits(name, toks, whole);
  ["out", "in"].forEach(kind =>
    pays.forEach((p, key) => {
      if (!key.startsWith(kind + ":")) return;
      const idx = hit(p.name);
      if (idx.length)
        add(
          kind === "out" ? "pay" : "payIn",
          p.name,
          cat(p.best.cat) || XFER_EMB,
          idx,
          p.n,
          f => ({ f: { ...f, pay: key } }),
          () => HF.pay === key
        );
    })
  );
  /* a category; two of one name (Other for spending and for received) each say which they are */
  S.cats.forEach(c => {
    const name = catName(c),
      idx = hit(name),
      same = x => x !== c && srFold(catName(x)) === srFold(name);
    if (idx.length)
      add(
        "cat",
        name,
        c,
        idx,
        cats.get(c.id) || 0,
        f => ({ f: { ...f, cat: c.id } }),
        () => HF.cat === c.id,
        S.cats.some(same) ? catLabel(c) : ""
      );
  });
  histAccs().forEach(a => {
    const idx = hit(a.name);
    if (idx.length)
      add(
        "acc",
        a.name,
        accEmb(a),
        idx,
        accs.get(a.id) || 0,
        f => ({ f: { ...f, acc: a.id, from: "", to: "" } }),
        () => HF.acc === a.id
      );
  });
  /* a person of lendings, of loans, or both: "Lent to", "Borrowed from" or just "Person" on the row */
  const kinds = new Map();
  S.loans.forEach(l => {
    if (l.person) kinds.set(l.person, new Set([...(kinds.get(l.person) || []), l.kind]));
  });
  kinds.forEach((ks, person) => {
    const idx = hit(person),
      emb = LOAN_EMB[ks.size === 1 ? [...ks][0] : "lend"];
    if (idx.length)
      add(
        "who",
        person,
        emb,
        idx,
        whos.get(person) || 0,
        f => ({ f: { ...f, who: person } }),
        () => HF.who === person,
        ks.size === 1 ? (ks.has("lend") ? "whoLend" : "whoBorrow") : "who"
      );
  });
  /* what is owned, by its name (every typed word is in it): no filter, a tap opens it; sold ones come last */
  S.assets.forEach(x => {
    const idx = hit(x.name);
    if (idx.length === toks.length)
      out.push({
        g: "asset",
        title: x.name,
        emb: x,
        idx,
        use: x.sold ? 0 : 1,
        set: () => false,
        about: TH("asset.kind") + " · " + (x.sold ? TH("trade.soldOut") : figHTML(money(x.value, x.currency))),
        open: () => {
          PEEK = "asset:" + x.id; // its own sheet shows its figures (core.js)
          assetOpen(x.id);
        },
      });
  });
  /* a kind by its name, or by other words for it ("lent", "income", "fee": history.kindWords, comma-separated) */
  HIST_KINDS.concat(HIST_MORE).forEach(([k]) => {
    const name = T("history.kind." + k),
      also = T("history.kindWords." + k).split(/[,，、]/),
      idx = [...new Set([name].concat(also).flatMap(w => (w.trim() ? hit(w.trim(), true) : [])))];
    if (idx.length)
      add(
        "kind",
        name,
        SUG_KIND_EMB[k],
        idx,
        0,
        f => ({ f: { ...f, kind: k, cat: "", who: "", from: "", to: "" } }),
        () => HF.kind === k
      );
  });
  const days = [...new Set(listed.map(t => t.date))].sort().reverse(),
    periods = sugPeriods(toks, days);
  periods.list.forEach(({ title, idx, p, first }) => {
    const of = { day: d => d, month: monthOf, year: d => d.slice(0, 4) }[p.period];
    add(
      "period",
      title,
      SUG_PERIOD_EMB,
      idx,
      0,
      f => ({ f, p }),
      () => {
        return HP.period === p.period && of(HP.anchor) === of(p.anchor);
      }
    );
    out[out.length - 1].first = first; // listed before the other groups
  });
  /* an amount: a bare number gives the amount itself, more than and less than; ">50" or "10-20" just that one; a date in
     figures is none */
  toks.forEach(({ n }, i) => {
    if (!n || periods.figures[i]) return;
    const lo = rnd(n.lo),
      eq = "eq:" + n.lo + ":" + n.hi;
    (n.op !== "eq" ? [n.op + ":" + lo] : n.num ? [eq, "gt:" + lo, "lt:" + lo] : [eq]).forEach(amt =>
      add(
        "amount",
        srAmtLabel(amt),
        SUG_AMT_EMB,
        [i],
        0,
        f => ({ f: { ...f, amt } }),
        () => HF.amt === amt
      )
    );
  });
  return out;
}
/* a suggestion made ready to be tapped: the words it leaves in the field, what it sets; how many entries that leaves */
function sugReady(s, toks) {
  s.q = HF.q;
  s.left = toks
    .filter((_, i) => !s.idx.includes(i))
    .map(t => t.raw)
    .join(" ");
  s.r = s.apply({ ...HF, q: s.left });
  return sugCount(histNorm(s.r.f), s.r.p ? { ...HP, ...s.r.p } : HP);
}
const SUG_GROUPS = ["pay", "payIn", "cat", "acc", "who", "asset", "kind", "period", "amount"];
/* the suggestions for the words in the field, counted, as markup (at most three a group; one already set, or leaving no
   entry, is left out); "" when there are none */
function findSugs() {
  const q = HF.q,
    toks = sugTokens(q);
  SUGS = [];
  if (!toks.length) return "";
  const seen = new Set(),
    all = sugFind(toks).filter(s => {
      if (s.g !== "period" && s.g !== "amount") return true;
      const k = s.g + "|" + s.title; // "2026 2026" is one suggestion
      return !seen.has(k) && !!seen.add(k);
    });
  let rows = "";
  (all.some(s => s.first) ? ["period"].concat(SUG_GROUPS.filter(g => g !== "period")) : SUG_GROUPS).forEach(g => {
    const mine = all.filter(s => s.g === g && !s.set());
    /* the most used first (the months already newest first), then counted: the first few that leave something */
    /* a name that is the typed words themselves comes first, whatever its use, so the cut to three never drops it */
    const typed = toks.map(t => t.f).join(" "),
      exact = s => +(!!typed && srFold(s.title) === typed);
    if (g !== "period" && g !== "amount")
      mine.sort((a, b) => exact(b) - exact(a) || b.idx.length - a.idx.length || b.use - a.use);
    let kept = 0;
    mine.slice(0, SUG_LOOK).forEach(s => {
      if (kept >= SUG_MAX) return;
      s.q = q;
      const n = s.open ? 0 : sugReady(s, toks),
        group = s.open ? "" : T("search.group." + (s.label || g));
      if (!n && !s.open) return;
      kept++;
      rows +=
        '<button class="sug" data-act="fs-pick" data-v="' +
        SUGS.length +
        (s.open ? "" : '" aria-label="' + esc(T("search.sugLabel", { group, title: s.title, count: n }))) +
        '">' +
        emblem(s.emb, "em") +
        '<span class="mid"><span class="sgt" dir="auto">' +
        esc(s.title) +
        '</span><span class="s">' +
        (s.about || TH("search.sugLine", { group, count: n })) +
        "</span></span></button>";
      SUGS.push(s);
    });
  });
  return rows
    ? '<div class="sec" role="heading" aria-level="2">' +
        TH("search.suggestions") +
        '</div><div class="list">' +
        rows +
        "</div>"
    : "";
}
/* a suggestion tapped: its filter is set, the words that found it leave the field (the rest stay) and the field keeps
   the focus, the caret at its end; an asset opens, the search staying as it is */
function findPick(i) {
  const s = SUGS[i];
  if (!s || s.q !== HF.q) return findDraw(); // the field moved on: the list is about to follow
  if (s.open) {
    recentSession(true); // the words found it, as they find an entry
    return s.open();
  }
  recentKeepSug(s);
  /* what the tap changes, to be undone alone: each filter and period field as [before, set], the words it takes out of
     the field with their places */
  const next = histNorm(s.r.f),
    tk = sugTokens(s.q),
    step = { hf: {}, hp: null, words: s.idx.map(n => [n, tk[n].raw]) };
  Object.keys(next).forEach(k => {
    if (k !== "q" && next[k] !== HF[k]) step.hf[k] = [HF[k], next[k]];
  });
  if (s.r.p) {
    const hp = {};
    Object.keys(s.r.p).forEach(k => {
      if (s.r.p[k] !== HP[k]) hp[k] = [HP[k], s.r.p[k]];
    });
    step.hp = hp;
  }
  FIND.steps.push(step);
  HF = next;
  if (s.r.p) Object.assign(HP, s.r.p);
  recentSession(true);
  HSHOW.sig = "";
  const inp = $("#find-q");
  if (inp) inp.value = HF.q;
  const c = $('#app [data-act="find-clear"]');
  if (c) c.hidden = !HF.q;
  findDraw();
  if (inp) {
    inp.focus({ preventScroll: true });
    try {
      inp.setSelectionRange(inp.value.length, inp.value.length);
    } catch (e) {}
  }
}
/* ---- recent searches: up to five, newest first, kept by the shell (recentLoad / recentSave, bridge.js) when a search
   is used: a suggestion or an entry tapped, or search mode closed. One search fills one slot (FIND.slot): what it
   keeps later replaces what it kept before, so a search is kept once, as it was left. The same search again (the same
   words, curFold, or the same suggestion) moves to the top, as written last. */
const RECENT_MAX = 5,
  RECENT_LEN = 100; // the shell refuses longer ones
/* words as a recent search keeps them: at most RECENT_LEN, never half of a surrogate pair; "" for a fragment */
function recentWords(text) {
  let t = String(text || "")
    .trim()
    .slice(0, RECENT_LEN);
  if (/[\uD800-\uDBFF]$/.test(t)) t = t.slice(0, -1); // not half of a pair
  t = t.trim();
  return Array.from(t).length < (NO_SPACES.test(t) ? 2 : 3) ? "" : t; // a fragment is not a search
}
/* a suggestion tapped is kept as that suggestion: a text of its group, label, name and the words that found it, then
   the words typed beside it (when any), apart by U+0001 (the shell keeps plain strings); shown with its emblem and
   applied again when tapped, the other words back in the field */
const REC_SEP = "\u0001";
function recentSug(x) {
  if (x.charAt(0) !== REC_SEP) return null;
  const p = x.split(REC_SEP),
    ok =
      (p.length === 5 || (p.length === 6 && p[5].trim())) &&
      SUG_GROUPS.includes(p[1]) &&
      ["", "who", "whoLend", "whoBorrow", "catOut", "catIn"].includes(p[2]) &&
      p[3].trim() &&
      p[4].trim();
  return ok ? { g: p[1], label: p[2], title: p[3], words: p[4], rest: p[5] || "" } : { bad: true }; // else junk
}
/* the same search: the same suggestion (whatever was typed beside it), or the same words */
const recentBase = x => (recentSug(x) ? x.split(REC_SEP).slice(0, 5).join(REC_SEP) : curFold(x));
/* the search as it stands, in this search's one slot: its latest suggestion with the words beside it, else the words
   when they found something (found); nothing is kept for a fragment */
function recentSession(found) {
  const base = FIND.sugs.filter(Boolean).pop() || "",
    rest = recentWords(HF.q);
  let item = base ? (rest && base.length + rest.length < RECENT_LEN ? base + REC_SEP + rest : base) : found ? rest : "";
  if (!item || item === FIND.slot) return; // already kept as it stands (and never brought back once removed)
  const same = recentBase(item);
  recentSave(
    [item, ...recentLoad().filter(x => x !== FIND.slot && !(recentSug(x) || {}).bad && recentBase(x) !== same)].slice(
      0,
      RECENT_MAX
    )
  );
  FIND.slot = item;
}
function recentKeepSug(s) {
  const tk = sugTokens(s.q),
    item = REC_SEP + [s.g, s.label || "", s.title, s.idx.map(i => tk[i].raw).join(" ")].join(REC_SEP);
  /* findPick keeps it (recentSession) once its words left the field; "" for one too long to keep, so FIND.sugs stays
     in step with FIND.steps */
  FIND.sugs.push(item.length < RECENT_LEN ? item : "");
}
/* the recent searches to show: words as they are, a kept suggestion only while it still exists (a payee, category,
   account or person that is gone, or a malformed value, is left out) */
const recentList = () =>
  recentLoad().filter(x => {
    const r = recentSug(x);
    return !r || (!r.bad && !!recentFind(r));
  });
/* is suggestion x the one a kept suggestion r stands for (same group, name and label; a category says which kind it is
   only while two share a name, so one kept without it, or with it, is found all the same) */
const sameSug = (x, r) =>
  x.g === r.g &&
  srFold(x.title) === srFold(r.title) &&
  (x.g === "cat" ? !r.label || r.label === catLabel(x.emb) : (x.label || "") === (r.label || ""));
/* the suggestion a kept one stands for now (None when the notebook has changed): found again from its words */
let REC_FIND = new Map(),
  REC_SIG = "";
function recentFind(r) {
  /* the recent list is drawn twice per opening (recentList, recentView) and each look-up is a whole sugFind: each kept
     suggestion is found once, until the next save(), archive switch or day */
  const sig = saveSeq + REC_SEP + findArch() + REC_SEP + today(),
    key = [r.g, r.label, r.title, r.words].join(REC_SEP);
  if (sig !== REC_SIG) {
    REC_FIND = new Map();
    REC_SIG = sig;
  }
  if (!REC_FIND.has(key)) REC_FIND.set(key, sugFind(sugTokens(r.words)).find(x => sameSug(x, r)) || null);
  return REC_FIND.get(key);
}
/* what a kept suggestion says: its filter's own chip */
function recentText(r) {
  if (r.g === "pay" || r.g === "payIn") return T(r.g === "pay" ? "history.payOut" : "history.payIn", { name: r.title });
  if (r.label === "whoLend" || r.label === "whoBorrow")
    return T(r.label === "whoLend" ? "history.lentTo" : "history.borrowedFrom", { who: r.title });
  return r.title;
}
/* what the empty field shows: "" when there are none */
function recentView() {
  const list = recentList();
  if (!list.length) return "";
  return (
    '<div class="rechead"><div class="sec" role="heading" aria-level="2">' +
    TH("search.recent") +
    '</div><button class="recall" data-act="rec-clear" aria-label="' +
    TH("search.clearRecent") +
    '">' +
    TH("history.clearAll") +
    '</button></div><div class="list">' +
    list
      .map((t, i) => {
        const r = recentSug(t),
          f = r && recentFind(r),
          text = r ? recentText(r) + (r.rest ? " · " + r.rest : "") : t;
        return (
          '<div class="rec"><button class="recq" data-act="rec-use" data-v="' +
          i +
          '">' +
          (f ? emblem(f.emb, "recem") : ic("schedule")) +
          '<span class="recw" dir="auto">' +
          esc(text) +
          '</span></button><button class="icon recx" data-act="rec-del" data-v="' +
          i +
          '" aria-label="' +
          esc(T("search.forget", { text })) +
          '">' +
          ic("close") +
          "</button></div>"
        );
      })
      .join("") +
    "</div>"
  );
}
/* a recent search tapped: words are typed into the field (caret at its end, focus kept) and the list follows; a kept
   suggestion is applied as a suggestion again (its words typed, then it tapped) and the words kept beside it go back
   in the field, or all its words are typed when it no longer exists */
function recentUse(i) {
  const item = recentList()[i];
  if (item === undefined) return;
  const r = recentSug(item),
    f = r && recentFind(r);
  findType(r ? r.words : item);
  if (f) {
    findDraw();
    let at = SUGS.findIndex(x => sameSug(x, f));
    if (at < 0 && sugReady(f, sugTokens(HF.q))) at = SUGS.push(f) - 1; // not among the few shown for its words
    if (at >= 0) {
      findPick(at);
      if (r.rest) {
        findType((HF.q + " " + r.rest).trim());
        recentSession(true); // the slot it fills is this one, with its words
        findDraw(); // the list follows the words put back
      }
      return;
    }
  }
  if (r && r.rest) findType(r.words + " " + r.rest);
  findDraw();
  const inp = $("#find-q");
  if (inp) {
    inp.focus({ preventScroll: true });
    try {
      inp.setSelectionRange(inp.value.length, inp.value.length);
    } catch (e) {}
  }
}
/* the field set to t, as if typed (its ✕ shown while it holds something) */
function findType(t) {
  HF.q = t;
  const inp = $("#find-q"),
    c = $('#app [data-act="find-clear"]');
  if (inp) inp.value = t;
  if (c) c.hidden = !t;
}
/* its ✕: forgotten; the focus goes to the next row's ✕, or to the field when none is left */
function recentDel(i) {
  const list = recentList(),
    before = recentLoad();
  if (i < 0 || i >= list.length) return;
  list.splice(i, 1);
  recentSave(list);
  findDraw();
  const next = $('#hbody .recx[data-v="' + Math.min(i, list.length - 1) + '"]'),
    inp = $("#find-q");
  const to = list.length ? next : inp;
  if (to) to.focus({ preventScroll: true });
  recentUndo(before, T("search.forgotten"));
}
/* Clear all: the list is emptied and the field takes the focus */
function recentClear() {
  const before = recentLoad();
  if (!before.length) return;
  recentSave([]);
  findDraw();
  const inp = $("#find-q");
  if (inp) inp.focus({ preventScroll: true });
  recentUndo(before, T("search.clearedAll"));
}
/* the message with an Undo that puts the list back as it was (the search stays open) */
function recentUndo(before, msg) {
  const undo = () => {
    recentSave(before);
    if (V.find) findDraw();
    snack(T("common.undone"));
  };
  undo.keep = true;
  snack(msg, undo);
}
/* Enter: the list follows at once and the keyboard closes. A page cannot close the keyboard and keep the focus on the
   field, and a blurred field would leave TalkBack's focus on nothing, so it moves to the heading of what is shown
   ("Suggestions", else "Entries", else the first month's; made focusable, no outline, so nothing in the list is ringed and TalkBack reads it),
   else to the first button. */
function findSubmit() {
  findDraw();
  const inp = $("#find-q");
  if (inp) inp.blur();
  const head = $("#hbody .sec[role='heading']") || $("#hbody .hmon[role='heading']");
  if (head) head.setAttribute("tabindex", "-1");
  const first = head || $("#hbody .sug, #hbody [data-act='row-open'], #hbody button");
  if (first) first.focus({ preventScroll: true });
}
