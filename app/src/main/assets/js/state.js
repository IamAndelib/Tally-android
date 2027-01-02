/*
 * state.js — The notebook's data (S) and how it is stored: the default state, migrate() for any older save or backup,
 * loading and saving to localStorage, look-ups, and the balance maths (balances, runBal). Every change to
 * entries goes through withUndo(); saves that take money out go through guardOverdraw().
 */
"use strict";

const LS = "tally:v1";
function blank() {
  return {
    /* 7: entries may have a payee. 8: charges and extras (docs/specs/charges.md): an add-on that moves money is an
       entry linked both ways to its entry (feeOf on it, feeId on the entry: a charge on a transfer, a loan payment or a
       purchase, a tip on a lending's payment, a lend's transfer charge), what only changes what is owed is a draw's
       onTop; a new notebook has no Fees category; an entry may be archived (`archived: true`: hidden from History,
       nothing else, docs/specs/history-archive.md), and search may find archived entries (`settings.searchArch`,
       set only when true). An older Tally restoring a backup warns it's newer (restoreText)
       and drops what it doesn't know: saved again there, the file comes back without onTop, a purchase's charge as a
       plain expense in its category, a lend's transfer charge as a second draw, with Fees and every entry shown; every
       balance (and what is owed, apart from onTop) stays right. */
    v: 8,
    settings: {
      /* the main currency, chosen when the notebook starts ("" until then); weeks start on Monday (0 = Sunday) and
         times show as 24-hour (ISO 8601) until changed in Settings → Region */
      cur: "",
      week: 1,
      monthStart: /** @type {number | "last"} */ (1), // the day a month starts on, 1 to 31 or "last" (period.js, monthOf)
      clock: "24",
      home: "day", // what Home opens on: "day" (today), "month" (this month) or "year" (this year)
      theme: "system",
      haptics: true,
      hapticLevel: 3,
      donut: "both",
      hide: false, // Settings → Privacy → Hide balances (core.js, hidden())
      hideAfter: 0, // … and after how many seconds away those the eye showed hide again: 0, 60 or 300 (hideLater)
      remind: {
        daily: true,
        time: "21:00",
        days: ALL_DAYS.slice(),
        dues: true,
        dueTime: "09:00",
        check: true,
        checkTime: "08:00",
        checkDays: ALL_DAYS.slice(),
      },
      backup: { on: false, time: "23:00" },
      hiddenPeople: [], // folded names taken out of the people suggestions (Lend, Borrow)
      hiddenPayees: [], // … and out of the payee suggestions (Spending, Received)
      hiddenUnits: [], // … and units out of an asset's
      /* the received Other's emblem is the spending Other's (1.5.6): set once migrate() has moved an older notebook's
         add_circle over, so one picked again later stays. settings.goneCats (only when there are some): the built-in
         categories deleted (1.5.6), which migrate() doesn't give back; an older Tally drops the list and gives them
         back, empty. */
      otherIcon: 1,
    },
    accounts: [],
    types: [],
    cats: /** @type {any[]} */ (
      CATS.filter(c => !c.retired)
        .map(c => ({ ...catCopy(c), hidden: false }))
        .concat(RARE_CATS.map(c => ({ ...catCopy(c), hidden: false, home: false })))
    ),
    txns: [],
    loans: [],
    assets: [],
  };
}
/* a note Tally wrote itself on a balance fix or a fee, in any language: never one the user typed. 1.4.1 and earlier
   wrote "Balance fix", "Transfer fee" and "Payment fee"; 1.4.2 writes none. Recognised: the texts of fix.title,
   transfer.feeNote and loan.feeNote today, in every language, and the ones they had in 1.4.2 to 1.5.5 (OLD_AUTO_NOTES,
   kept as written: a reworded key never turns an old note into the user's own) */
const OLD_AUTO_NOTES = [
  ["Balance fix", "Transfer fee", "Payment fee"], // en
  ["Korrektur", "Umbuchungsgebühr", "Zahlungsgebühr"], // de
  ["Ajuste de saldo", "Comisión de transferencia", "Comisión del pago"], // es
  ["Correction de solde", "Frais de virement", "Frais de remboursement"], // fr
  ["Koreksi saldo", "Biaya transfer", "Biaya pembayaran"], // id
  ["Ajuste de saldo", "Taxa de transferência", "Taxa do pagamento"], // pt-BR
  ["Корректировка", "Комиссия за перевод", "Комиссия за платёж"], // ru
  ["Bakiye düzeltme", "Transfer masrafı", "Ödeme masrafı"], // tr
  ["余额校正", "转账手续费", "还款手续费"], // zh-Hans
];
let AUTO_NOTES = null;
const autoNote = n =>
  !!n &&
  (AUTO_NOTES =
    AUTO_NOTES ||
    new Set(
      OLD_AUTO_NOTES.flat().concat(
        ...Object.keys(window.I18N || {}).map(c =>
          ["fix.title", "transfer.feeNote", "loan.feeNote"].map(k => i18nCat(c)[k])
        )
      )
    )).has(n);
/* an entry's note as shown: a balance fix's or a fee's own name (key) in today's language, unless the user wrote one */
const noteShown = (t, key) => (!t.note || autoNote(t.note) ? T(key) : t.note);
/* Brings any saved state or backup (old or new format) to the current shape without changing any balance.
   A backup can come from anywhere, so ids, currencies, colours and numbers are checked here, once. */
function migrate(o) {
  const s = blank();
  if (!o || typeof o !== "object") return s;
  /* text from a field that may hold anything (an object would make String() throw); a stored amount (one the app
     worked out, like a balance fix, can be past what a field takes, amtOk(); doubles keep its 3 decimals well beyond);
     a real calendar date (2024-02-30 becomes 2024-03-01, as the app itself would read it) */
  const str = v => (typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : ""),
    own = (m, k) => typeof k === "string" && Object.prototype.hasOwnProperty.call(m, k),
    okNum = v => (typeof v === "number" || typeof v === "string") && Number.isFinite(+v) && Math.abs(+v) < 1e15,
    num = v => (okNum(v) ? +v : 0),
    /* a moment in ms (Date.now()), 0 when there is none; not an amount: today's are past a trillion */
    stamp = v => {
      const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? +v : NaN;
      return Number.isFinite(n) && n > 0 && n < 8.64e15 ? Math.round(n) : 0;
    },
    /* each distinct date read once (thousands of entries fall on a few hundred days) */
    days = new Map(),
    day = v => {
      let d = days.get(v);
      if (d === undefined) days.set(v, (d = iso(parseISO(v))));
      return d;
    },
    /* a date of years 1000–9999 that stays one once read (2024-02-30 is 2024-03-01; 9999-12-32 would be year 10000) */
    isDay = v => typeof v === "string" && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(v) && /^[1-9]\d{3}-/.test(day(v)),
    /* the first of each id keeps it, later ones (a hand-made or damaged backup) get their own */
    uniq = list => {
      const seen = new Set();
      list.forEach(x => {
        if (seen.has(x.id)) x.id = "x" + newId();
        seen.add(x.id);
      });
      return list;
    },
    hex = v => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v),
    isCur = v => /^[A-Z]{3}$/.test(v),
    curOf = v => {
      const c = str(v).trim().toUpperCase();
      return isCur(c) ? c : s.settings.cur || "USD";
    };
  /* every id and every reference to one goes through sid(): the app's own ids pass unchanged, anything else
     (quotes, markup, "__proto__", "constructor") is swapped for a fresh id, the same one everywhere it appears */
  const ids = new Map(),
    sid = v => {
      v = str(v);
      if (/^[A-Za-z0-9-]{1,64}$/.test(v) && !(v in Object.prototype)) return v;
      if (!v) return "x" + newId(); // no usable id: nothing can refer to it either
      if (!ids.has(v)) ids.set(v, "x" + newId());
      return ids.get(v);
    };
  /* an entry's links to the balance fixes it was taken out of (fixes.js), as saved: an id and an amount above 0 (a
     transfer's To side too); fixLinksCheck() keeps only those that still hold, once every entry is read */
  const fixLinkRead = (t, t0) =>
    FIX_SIDES.forEach(([id, amt], side) => {
      if (t0[id] && okNum(t0[amt]) && +t0[amt] > 0 && (!side || t.type === "transfer")) {
        t[id] = sid(t0[id]);
        t[amt] = rnd(+t0[amt]);
      }
    });
  const ver = typeof o.v === "number" ? o.v : 0,
    os = o.settings && typeof o.settings === "object" ? o.settings : {};
  /* only the settings Tally knows, each checked below */
  Object.keys(s.settings)
    .concat(["backupAsk", "customCols", "dragTip", "hiddenCols", "hiddenTypes", "lastAcc", "lastAccIn"])
    .concat(["chipOrder", "lastCheck", "savedBackup", "searchArch", "goneCats", "homeAsked", "moreAt", "monthTip"])
    .forEach(k => {
      if (own(os, k)) s.settings[k] = os[k];
    });
  /* a missing or broken main currency: an account's, else still to choose (or USD, for accounts with none valid) */
  if (!isCur(s.settings.cur)) {
    const accs = Array.isArray(o.accounts) ? o.accounts.filter(a => a && a.id) : [];
    s.settings.cur = accs.map(a => str(a.currency).trim().toUpperCase()).find(isCur) || (accs.length ? "USD" : "");
  }
  s.settings.week = Number.isInteger(os.week) && os.week >= 0 && os.week <= 6 ? os.week : 1;
  const ms = s.settings.monthStart;
  if (ms !== "last" && !(Number.isInteger(ms) && ms >= 1 && ms <= 31)) s.settings.monthStart = 1;
  if (!["day", "month", "year"].includes(s.settings.home)) s.settings.home = "day";
  /* saves from before the Time format setting keep what the phone showed them */
  s.settings.clock = os.clock === "12" || os.clock === "24" ? os.clock : phoneClock();
  if (!["system", "light", "dark"].includes(s.settings.theme)) s.settings.theme = "system";
  const obj = v => (v && typeof v === "object" ? v : {}),
    hm = (v, d) => (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : d),
    r = obj(s.settings.remind),
    bk = obj(s.settings.backup);
  s.settings.remind = {
    daily: r.daily !== false,
    time: hm(r.time, "21:00"),
    days: weekDays(r.days),
    dues: r.dues !== false,
    dueTime: hm(r.dueTime, "09:00"),
    check: r.check !== false,
    checkTime: hm(r.checkTime, "08:00"),
    checkDays: weekDays(r.checkDays),
  };
  s.settings.backup = { on: bk.on === true, time: hm(bk.time, "23:00") };
  /* when a backup was last saved here (ms) and when the auto-backup suggestion last showed (YYYY-MM-DD) */
  if (!(Number.isFinite(s.settings.savedBackup) && s.settings.savedBackup > 0)) delete s.settings.savedBackup;
  if (!isDay(s.settings.backupAsk)) delete s.settings.backupAsk;
  if (!isDay(s.settings.lastCheck)) delete s.settings.lastCheck;
  if (s.settings.dragTip !== true) delete s.settings.dragTip;
  if (s.settings.monthTip !== true) delete s.settings.monthTip; // a month was picked once (periodDialog's line)
  /* Settings → History → Archived entries in search (docs/specs/history-archive.md, C): on only when exactly true */
  if (s.settings.searchArch !== true) delete s.settings.searchArch;
  /* the first use's two sheets were shown (firstUse), so they aren't again */
  if (s.settings.homeAsked !== true) delete s.settings.homeAsked;
  /* More's place in each ring, once it was moved (ringCats) */
  const at = s.settings.moreAt || {},
    good = ["out", "in"].filter(k => own(at, k) && Number.isInteger(at[k]) && at[k] >= 0);
  if (good.length) s.settings.moreAt = Object.fromEntries(good.map(k => [k, at[k]]));
  else delete s.settings.moreAt;
  s.settings.hide = s.settings.hide === true;
  if (![60, 300].includes(s.settings.hideAfter)) s.settings.hideAfter = 0;
  s.settings.haptics = s.settings.haptics !== false;
  s.settings.hapticLevel = Math.min(5, Math.max(1, Math.round(num(s.settings.hapticLevel)) || 3));
  if (!DONUT_MODES.includes(s.settings.donut)) s.settings.donut = "both";
  ["lastAcc", "lastAccIn"].forEach(k => {
    if (s.settings[k] != null) s.settings[k] = sid(s.settings[k]);
  });
  s.settings.customCols = (Array.isArray(s.settings.customCols) ? s.settings.customCols : [])
    .filter(c => typeof c === "string" && /^#[0-9a-f]{6}$/.test(c))
    .slice(0, 6);
  s.settings.hiddenCols = (Array.isArray(s.settings.hiddenCols) ? s.settings.hiddenCols : []).filter(c =>
    PALETTE.includes(c)
  );
  s.settings.hiddenTypes = (Array.isArray(s.settings.hiddenTypes) ? s.settings.hiddenTypes : []).filter(k =>
    own(TYPES, k)
  );
  s.types = (Array.isArray(o.types) ? o.types : [])
    .filter(t => t && t.id && str(t.name) && !own(TYPES, t.id))
    .map(t => ({
      id: sid(t.id),
      name: str(t.name).slice(0, 20),
      i: own(ICONS, t.i) ? t.i : "account_balance_wallet",
      c: hex(t.c) ? t.c : "#5f7389",
    }));
  uniq(s.types);
  s.accounts = (Array.isArray(o.accounts) ? o.accounts : [])
    .filter(a => a && a.id)
    .map(a => {
      const type = own(TYPES, a.type) ? a.type : sid(a.type);
      return {
        id: sid(a.id),
        name: str(a.name) || T("account.fallbackName"),
        type: own(TYPES, type) || s.types.some(t => t.id === type) ? type : "bank",
        currency: curOf(a.currency),
        opening: num(a.opening),
        archived: !!a.archived,
        i: own(ICONS, a.i) ? a.i : "",
        e: a.i ? "" : str(a.e),
        c: hex(a.c) ? a.c : "",
      };
    });
  /* the built-in categories deleted (settings.goneCats): built-in ids only, each once */
  const gone = [...new Set((Array.isArray(os.goneCats) ? os.goneCats : []).filter(id => builtIn(id)))];
  /* the built-in Fees is retired from version 8 on: older saves keep it, as every older version gave it back (a 1.0
     save, with no list of its own, too) */
  if (!(ver >= 8)) s.cats = CATS.map(c => ({ ...catCopy(c), hidden: false }));
  if (Array.isArray(o.cats)) {
    const valid = o.cats.filter(c => c && c.id && str(c.name) && c.id !== "transfer");
    if (ver >= 2) {
      s.cats = valid.map(c => ({
        id: sid(c.id),
        name: str(c.name),
        e: str(c.e) || "🏷️",
        c: hex(c.c) ? c.c : "#9AA3B2",
        i: own(ICONS, c.i) ? c.i : "",
        kind: c.kind === "in" ? "in" : "out",
        hidden: !!c.hidden,
        ...(c.home === false ? { home: false } : {}), // off Home, under More (homeCats)
      }));
      if (!(ver >= 4))
        s.cats.forEach(c => {
          const d = CATS.find(x => x.id === c.id);
          if (!d) return;
          if (!c.i && c.e === d.e) c.i = d.i;
          if (String(c.c).toLowerCase() === String(OLD_CAT_COLS[c.id] || "").toLowerCase()) c.c = d.c;
        });
      /* a missing built-in comes back (until 1.5.6 they could only be hidden), unless it was deleted (goneCats) */
      CATS.forEach(d => {
        if ((!d.retired || !(ver >= 8)) && !gone.includes(d.id) && !s.cats.some(c => c.id === d.id))
          s.cats.push(catCopy(d));
      });
    } else {
      valid
        .filter(c => !OLD_DEFAULT_IDS.includes(c.id) && !CATS.some(d => d.id === c.id))
        .forEach(c =>
          s.cats.splice(12, 0, {
            id: sid(c.id),
            name: str(c.name),
            e: str(c.e) || "🏷️",
            c: hex(c.c) ? c.c : "#9AA3B2",
            kind: "out",
          })
        );
    }
  }
  /* the received Other still on its old emblem (add_circle, which looked like an Add button) takes the spending
     Other's, once (settings.otherIcon), so add_circle picked again later stays */
  if (os.otherIcon !== 1)
    s.cats.forEach(c => {
      if (c.id === "otherin" && c.i === "add_circle") c.i = CATS.find(d => d.id === "otherin").i;
    });
  s.settings.otherIcon = 1;
  uniq(s.cats);
  homeSettle(s.cats);
  /* a deleted built-in that is back in the list (Undo, or a hand-made file) is no longer gone */
  const goneNow = gone.filter(id => !s.cats.some(c => c.id === id));
  if (goneNow.length) s.settings.goneCats = goneNow;
  else delete s.settings.goneCats;
  uniq(s.accounts);
  /* Home's own order of its balance chips (account ids, as they were dragged on Home); unknown, repeated or
     broken ids drop out, and none left means the accounts' own order */
  const accIds = new Set(s.accounts.map(a => a.id)),
    seen = new Set();
  s.settings.chipOrder = (Array.isArray(os.chipOrder) ? os.chipOrder : [])
    .filter(v => typeof v === "string")
    .map(sid)
    .filter(id => accIds.has(id) && !seen.has(id) && seen.add(id));
  if (!s.settings.chipOrder.length) delete s.settings.chipOrder;
  /* names taken out of the Lent to / Borrowed from and Paid to / Received from suggestions, and units out of an asset's,
     folded (curFold) and once each; at most 200 */
  ["hiddenPeople", "hiddenPayees", "hiddenUnits"].forEach(k => {
    const once = new Set();
    s.settings[k] = (Array.isArray(os[k]) ? os[k] : [])
      .filter(v => typeof v === "string")
      .map(v => curFold(v).trim())
      .filter(v => v && !once.has(v) && once.add(v))
      .slice(-200); // the newest 200 (hideName adds at the end)
  });
  const okAcc = new Set(s.accounts.map(a => a.id));
  /* an entry added to a backup by hand may have no id: nothing links to it, so it gets one (its time: below) */
  s.txns = (Array.isArray(o.txns) ? o.txns : [])
    .map(t => (t && !t.id ? { ...t, id: newId() } : t))
    .filter(t => t && isDay(t.date) && okNum(t.amount) && okAcc.has(sid(t.account)))
    .map(t0 => {
      const t = {
        id: sid(t0.id),
        ts: stamp(t0.ts),
        date: day(t0.date),
        type: t0.type,
        amount: +t0.amount,
        account: sid(t0.account),
        note: str(t0.note),
      };
      if (t0.archived === true) t.archived = true; // archived: hidden from History, nothing else (only exactly true)
      if (t0.type === "transfer") {
        t.to = sid(t0.to);
        if (t0.toAmount !== "" && okNum(t0.toAmount)) t.toAmount = +t0.toAmount;
        if (t0.feeId) t.feeId = sid(t0.feeId);
        fixLinkRead(t, t0);
      } else if (t0.type === "adjust" && t0.asset && t.amount) {
        tradeRead(t, t0, str, num, sid, isDay); // an asset bought or sold (trade.js)
      } else if (t0.type === "adjust") {
        if (t0.side === true) t.side = true; // the other side of a transfer with a deleted account (dropAccount)
        /* the record of a move (moveAccount): only at 0, with the old account's name, what came and how many entries */
        if (t.amount === 0 && str(t0.movedFrom) && okNum(t0.came) && Number.isInteger(t0.moved) && t0.moved >= 0)
          Object.assign(t, { movedFrom: str(t0.movedFrom), moved: t0.moved, came: rnd(+t0.came) });
        /* signed amount; one that entries were taken out of keeps its first amount (`was`: never 0, nor smaller than
           what is left or on the other side of 0) */
        const w = okNum(t0.was) ? rnd(+t0.was) : 0;
        if (w && (t.amount === 0 || (t.amount < 0 === w < 0 && Math.abs(t.amount) <= Math.abs(w)))) t.was = w;
        /* the saves it was set in that day (fixes.js, fixFold): two or more, each a time (0 for a fix saved before
           entries had one) and an amount, adding up to its first amount; otherwise none (only these lines of its
           receipt go) */
        const st = Array.isArray(t0.steps)
          ? t0.steps.map(x => (x && okNum(x.amount) ? { ts: stamp(x.ts), amount: rnd(+x.amount) } : null))
          : [];
        if (
          st.length > 1 &&
          st.every(Boolean) &&
          Math.abs(st.reduce((a, x) => a + x.amount, 0) - (t.was != null ? t.was : t.amount)) < 0.0005 * st.length
        )
          t.steps = st;
      } else if (t0.type === "loan") {
        if (!t0.loan) return null;
        t.dir = t0.dir === "in" ? "in" : "out";
        t.loan = sid(t0.loan);
        if (t0.principal) t.principal = true;
        if (t0.principal && isDay(t0.due)) t.due = day(t0.due);
        if (t0.feeId) t.feeId = sid(t0.feeId); // a payment's charge or tip, a draw's transfer charge (checked below)
        if (t0.feeOf) t.feeOf = sid(t0.feeOf); // a lend's transfer charge
        /* what a draw owes on top (a lend's extra, a borrow's charges): a number above 0 that a field takes, or none */
        const top = okNum(t0.onTop) ? rnd(+t0.onTop) : 0;
        if (t0.principal && top > 0 && amtOk(top) != null) t.onTop = top;
      } else if (t0.type === "expense" || t0.type === "income") {
        if (t0.cat === "transfer") {
          // v1 imported one-sided "own transfer" rows: keep their balance effect, never count as spending
          t.type = "adjust";
          t.amount = t0.type === "expense" ? -Math.abs(t.amount) : Math.abs(t.amount);
          if (!t.note) t.note = T("transfer.untracked");
        } else {
          let c = t0.cat ? sid(t0.cat) : t0.type === "income" ? "income" : "other";
          if (t0.type === "income" && c === "family") c = "gift";
          if (t0.type === "income" && c === "other") c = "otherin";
          t.cat = c;
          if (t0.feeOf) t.feeOf = sid(t0.feeOf);
          if (t0.type === "expense" && t0.feeId) t.feeId = sid(t0.feeId); // a purchase's charge
          const p = str(t0.payee); // who was paid, or who paid: kept as written, only when there is one (not an add-on)
          if (p.trim()) t.payee = p;
          fixLinkRead(t, t0);
        }
      } else return null;
      return t;
    })
    .filter(Boolean);
  uniq(s.txns);
  /* entries without a time (1.3.1 read times as amounts and dropped them all) get one on their own day, in the order
     they were written, so the newest still comes first; balances don't depend on it */
  s.txns.forEach((t, i) => {
    if (!t.ts) t.ts = parseISO(t.date).getTime() + i;
  });
  /* a loan's account is its newest draw's; if the saved one is gone, take it from the draws rather than lose the loan */
  const drawsOf = new Map();
  s.txns.forEach(t => {
    if (t.type === "loan" && t.principal) drawsOf.set(t.loan, (drawsOf.get(t.loan) || []).concat(t));
  });
  const newestDraw = id => (drawsOf.get(id) || []).slice().sort(byOldest).pop();
  s.loans = (Array.isArray(o.loans) ? o.loans : [])
    .filter(l => l && l.id && (l.kind === "borrow" || l.kind === "lend") && (ver >= 6 || okNum(l.amount)))
    .map(l => {
      const id = sid(l.id),
        draw = newestDraw(id),
        account = okAcc.has(sid(l.account)) ? sid(l.account) : draw ? draw.account : null;
      if (!account) return null;
      return {
        id,
        ts: stamp(l.ts),
        kind: l.kind,
        person: str(l.person),
        account,
        date: isDay(l.date) ? day(l.date) : today(),
        note: str(l.note),
        status: l.status === "writeoff" ? "writeoff" : "open",
      };
    })
    .filter(Boolean);
  uniq(s.loans);
  /* An entry and its add-on point at each other (feeId on the entry, feeOf on the add-on), and only the pairs
     addOnFits() allows are kept; an add-on never carries one of its own (in a chain, every link after the first goes).
     Any other link is dropped from both ends and the former add-on stands as what it is: a plain expense or income in
     its stored category, or a draw of its loan. A kept add-on has no payee, due day or amount on top, and a purchase's
     charge has its purchase's category (only older versions and the CSV read it). Amounts, accounts, dates and so
     every balance stay as they are. */
  const byId = new Map(s.txns.map(t => [t.id, t])),
    lends = new Set(s.loans.filter(l => l.kind === "lend").map(l => l.id)),
    hostOf = new Map();
  s.txns.forEach(a => {
    const h = a.feeOf && byId.get(a.feeOf);
    if (h && h !== a && h.feeId === a.id && addOnFits(a, h, id => lends.has(id))) hostOf.set(a, h);
  });
  const kept = new Map([...hostOf].filter(([, h]) => !hostOf.has(h))),
    hosts = new Set(kept.values());
  s.txns.forEach(t => {
    if (!kept.has(t)) delete t.feeOf;
    if (!hosts.has(t)) delete t.feeId;
  });
  kept.forEach((h, a) => {
    delete a.payee;
    delete a.due;
    delete a.onTop;
    if (h.type === "expense") a.cat = h.cat;
    /* an add-on is archived and unarchived with its entry (archiveEntries) */
    if (h.archived) a.archived = true;
    else delete a.archived;
  });
  s.txns = fixFoldDays(s.txns); // one balance fix per account per day (a backup from before 1.5.3 may have more)
  fixLinksCheck(s.txns); // once add-ons are linked: what an entry took from a fix includes its charge
  /* v6: a loan's due date used to live on the loan itself; move it onto its (first/only) principal draw */
  if (!(ver >= 6) && Array.isArray(o.loans))
    o.loans.forEach(ol => {
      if (!ol || !isDay(ol.due)) return;
      const draw = s.txns.find(t => t.type === "loan" && t.principal && !t.feeOf && t.loan === sid(ol.id));
      if (draw && !draw.due) draw.due = day(ol.due);
    });
  s.assets = (Array.isArray(o.assets) ? o.assets : [])
    .filter(x => x && x.id)
    .map(x => ({
      id: sid(x.id),
      name: str(x.name) || T("asset.fallbackName"),
      e: x.e && x.e !== "💎" ? str(x.e) : "",
      i: own(ICONS, x.i) ? x.i : !x.e || x.e === "💎" ? "diamond" : "",
      c: hex(x.c) ? x.c : "#a646c9",
      value: num(x.value),
      currency: curOf(x.currency),
      ...assetQty(x, num(x.value)),
      ...assetSold(x, num(x.value)),
      ...(isDay(x.asOf) && day(x.asOf) === x.asOf ? { asOf: x.asOf } : {}), // a day that never was is no day
    }));
  uniq(s.assets);
  /* a category that isn't there (a file changed by hand): Other, as cat() shows it, or the first of its kind. Add-ons and
     free charges don't count in theirs. */
  const okCat = new Set(s.cats.map(c => c.id)),
    catOr = (id, type) => {
      const [other, kind] = type === "income" ? ["otherin", "in"] : ["other", "out"];
      return okCat.has(id) ? id : okCat.has(other) ? other : (s.cats.find(c => c.kind === kind) || { id: other }).id;
    };
  s.txns.forEach(t => {
    if (t.cat && !t.feeOf && t.cat !== FREE_CHARGE) t.cat = catOr(t.cat, t.type);
  });
  return s;
}
let S = blank();
/* raw text of saved data that couldn't be read at start-up (kept aside under LS+":unreadable" and offered as a file),
   and whether that copy could be kept (it needs as much room again) */
let unreadable = null,
  unreadableKept = false;
/* the copies kept aside, until the user saves or deletes them (Settings → Your data) */
const keptKeys = () => {
  try {
    return Object.keys(localStorage).filter(k => k.startsWith(LS + ":unreadable"));
  } catch (e) {
    return [];
  }
};
/* the text save() last stored, handed as is to the backup mirror (no second JSON.stringify of the whole notebook) */
let savedJson = "";
/* Every save is numbered, here (LS + ":seq") and in the shell's own copy (Android.keepState, SavedCopy.java). WebView
   writes localStorage to disk a few seconds late, so a save made just before the phone ends Tally (swiped away) can be
   missing from it, but not from the shell's copy: start-up takes whichever has the higher number. */
let saveSeq = 0;
/* a save number as stored: a whole number the shell's int can carry, else 0 */
const seqOf = v => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 && n < 2 ** 31 ? n : 0;
};
/* the shell's copy: {seq, text}, or null (none yet, or no shell) */
function shellCopy() {
  try {
    const t = window.Android && Android.keptState ? Android.keptState() : "",
      i = typeof t === "string" ? t.indexOf("\n") : -1;
    return i > 0 ? { seq: seqOf(t.slice(0, i)), text: t.slice(i + 1) } : null;
  } catch (e) {
    return null;
  }
}
/* a saved notebook's text read through migrate(), or null when it isn't one (not JSON, or not an object) */
function readNotebook(t) {
  try {
    const o = JSON.parse(String(t).replace(/^\uFEFF/, "")); // a byte-order mark from an editor
    return o && typeof o === "object" && !Array.isArray(o) ? migrate(o) : null;
  } catch (e) {
    return null;
  }
}
/* keeps text that couldn't be read aside (Settings offers it as a file), once; whether it is kept */
function keepAside(t) {
  try {
    const keys = keptKeys(),
      k = LS + ":unreadable";
    if (!keys.some(x => localStorage.getItem(x) === t))
      localStorage.setItem(keys.includes(k) ? k + ":" + Date.now() : k, t);
    return keptKeys().some(x => localStorage.getItem(x) === t);
  } catch (e) {
    return false;
  }
}
/* localStorage brought up to the shell's newer copy, so what was changed or deleted since doesn't stay in it (#93) */
function catchUp(kept) {
  try {
    localStorage.setItem(LS, kept.text);
    localStorage.setItem(LS + ":seq", String(kept.seq)); // after the data, as in save()
  } catch (e) {} // full or blocked: the shell's copy has it all, and wins again at the next start
}
/* Loads the saved notebook. Called once from the start-up code at the end, after every constant migrate() uses exists.
   Both copies are read, localStorage's and the shell's: the newer first (a tie: localStorage's), and the other when
   that one can't be read. Text that can't be read is kept aside, never dropped; with no readable copy at all the
   notebook in use is a blank stand-in (`unreadable`) until the user decides. */
function loadState() {
  let local = null;
  try {
    local = localStorage.getItem(LS);
    saveSeq = seqOf(localStorage.getItem(LS + ":seq"));
  } catch (e) {} // storage blocked: the shell's copy may still have it all
  const kept = shellCopy(),
    newer = kept && kept.seq > saveSeq,
    texts = [...new Set(newer ? [kept.text, local] : [local, kept && kept.text])].filter(t => t);
  if (kept) saveSeq = Math.max(saveSeq, kept.seq);
  for (const t of texts) {
    const n = readNotebook(t);
    if (n) {
      S = n;
      texts.slice(0, texts.indexOf(t)).forEach(keepAside); // a newer copy that couldn't be read: offered in Settings
      if (newer && t === kept.text) catchUp(kept);
      return;
    }
  }
  if (!texts.length) return;
  texts.slice(1).forEach(keepAside);
  unreadable = texts[0];
  unreadableKept = keepAside(texts[0]);
}
/* a real notebook in place of the stand-in: auto backup follows it from here, on if the shell still runs it (the blank
   stand-in's "off" was never the user's) */
function realAgain() {
  if (unreadable && (backupStatus() || {}).on) S.settings.backup.on = true;
  unreadable = null;
}
/* a save that fails (the phone's storage for Tally is full or blocked) is said in a dialog, which the change's own
   message can't cover, every time: the change may be lost when Tally closes unless it's saved as a file */
function save() {
  /* while the saved data can't be read, the blank stand-in isn't stored over it: the text found stays as it was, so
     the next start asks again (Undo of a restore leads back here too), until something is added: a new notebook */
  const standIn = unreadable && !S.accounts.length && !S.txns.length && !S.loans.length && !S.assets.length;
  if (unreadable && !standIn) {
    realAgain();
    syncBackup();
  }
  savedJson = standIn ? unreadable : JSON.stringify(S);
  saveSeq++;
  const shell = !!(window.Android && Android.keepState);
  try {
    if (shell) Android.keepState(saveSeq, savedJson);
  } catch (e) {}
  let stored = true;
  try {
    localStorage.setItem(LS, savedJson);
    localStorage.setItem(LS + ":seq", String(saveSeq)); // after the data: a number never claims data that didn't fit
  } catch (e) {
    stored = false; // full (a notebook of tens of thousands of entries) or blocked
  }
  /* With the shell's copy, which gets this save moments later and wins at the next start (its number is higher),
     nothing is lost when localStorage refuses. The shell's refusal counts alone too: on a full phone localStorage
     takes the save in memory, and it is gone once Tally closes. */
  if (shell) whenKept(saveSeq, 0, stored);
  else if (!stored) setTimeout(saveFailed);
  mirrorSoon();
}
const saveFailed = () =>
  askDialog(T("data.saveFailed.title"), T("data.saveFailed.body"), T("backup.save"), () => saveBackup(), {
    cancel: T("common.notNow"),
  });
/* the shell writes its copy on a thread of its own: asked again until it says written (1) or failed (-1), for 5 s;
   no answer (0) is a failure only when localStorage didn't take the save either (stored) */
function whenKept(seq, tries, stored) {
  let st = stored ? 0 : -1;
  try {
    st = Android.keptStatus(seq);
  } catch (e) {}
  if (st === 0 && tries < 25) setTimeout(() => whenKept(seq, tries + 1, stored), 200);
  else if (st === -1 || (st === 0 && !stored)) saveFailed();
}
function commit() {
  dropUndo(); // an Undo still on screen would restore its snapshot over this newer change
  save();
  render();
  syncReminders();
  syncWidget();
}
/* an entry by its id, from a map kept while S.txns stays the same list (as loanEntries) */
let TXIX = null;
function entry(id) {
  if (!TXIX || TXIX.list !== S.txns || TXIX.n !== S.txns.length)
    TXIX = { list: S.txns, n: S.txns.length, m: new Map(S.txns.map(t => [t.id, t])) };
  return TXIX.m.get(id);
}
const cat = id =>
  S.cats.find(c => c.id === id) ||
  (id === FREE_CHARGE && { id, name: T("summary.charges"), e: "", i: "account_balance", c: CHARGES_C, kind: "out" }) ||
  S.cats.find(c => c.id === "other") ||
  CATS[11];
const acc = id => S.accounts.find(a => a.id === id);
const activeAccounts = () => S.accounts.filter(a => !a.archived);
/* the active accounts in Home's order (its balance chips, dragged there): settings.chipOrder first, then the others in
   the accounts' own order (Assets, pickers), so a new account comes last */
function homeAccounts() {
  const order = S.settings.chipOrder || [],
    at = a => (order.includes(a.id) ? order.indexOf(a.id) : order.length + S.accounts.indexOf(a));
  return activeAccounts().sort((x, y) => at(x) - at(y));
}
/* The counting rule (docs/specs/charges.md, "Counting"), which every total follows: every expense is spending, a
   charge (an expense linked to its entry, feeOf ↔ feeId) included, plus the parts of loans worked out by loanParts().
   A charge counts in its purchase's category, any other one in CHARGES, which is no category: ids are [A-Za-z0-9-]
   only (sid()), so it can never be one. A charge's stored category ("fees" but on a purchase) is only for older
   versions and the CSV: Tally never files an entry under a category by itself, since a built-in one keeps its id when
   renamed into anything. The movement itself (a transfer, a loan's draws and payments, a balance fix) never counts. */
const CHARGES = "_charges";
/* the grey of the Charges part (Home's slice and its label's dot, Summary's): never a text colour, it passes 3:1 only */
const CHARGES_C = "#7a8190";
/* the stored category of a charge whose entry is gone (freeCharge): it stays in the Charges part, as it was, and cat()
   gives it that name; an older Tally, which doesn't know it, shows Other */
const FREE_CHARGE = "charges";
const isFreeCharge = t => t.type === "expense" && t.cat === FREE_CHARGE && !isAddOn(t);
const isSpend = t => t.type === "expense";
/* the part expense t counts in: a category, or CHARGES */
function spendCat(t) {
  if (!t.feeOf) return t.cat === FREE_CHARGE ? CHARGES : t.cat;
  const h = entry(t.feeOf);
  return h && h.type === "expense" && h.feeId === t.id ? h.cat : CHARGES;
}
/* Whether entry a may be entry h's add-on (docs/specs/charges.md, "Allowed links"): an expense charge on a transfer, a
   loan payment (a lending payment's only as the paid fee an older version recorded), an expense or an asset bought or
   sold; an income tip on a lending's payment; a loan entry, a lend's transfer charge, on a draw of the same lending (lend(id): whether loan id
   is a lending). Whether either is itself an add-on is for the caller to check. */
function addOnFits(a, h, lend) {
  if (a.type === "expense")
    return h.type === "transfer" || h.type === "expense" || (h.type === "loan" && !h.principal) || isTrade(h);
  if (a.type === "income") return h.type === "loan" && !h.principal && h.dir === "in";
  return (
    a.type === "loan" &&
    !!a.principal &&
    a.dir === "out" &&
    h.type === "loan" &&
    !!h.principal &&
    h.dir === "out" &&
    a.loan === h.loan &&
    lend(h.loan)
  );
}
/* whether entry t is another entry's add-on (a charge, a tip, a lend's transfer charge) */
const isAddOn = t => !!t && !!t.feeOf && !!entry(t.feeOf);
/* the word (its key) for add-on t where its note is none of the user's (noteShown: History's title, the CSV's note): a
   transfer's "Transfer charge", a loan payment's "Payment charge", a purchase's or an asset's "Charge", a lend's transfer charge, a
   tip's "Extra" */
const addOnWord = t => {
  const h = entry(t.feeOf) || {};
  if (t.type === "income") return "csv.extraNote";
  if (t.type === "loan") return "csv.xchargeNote";
  return h.type === "loan"
    ? "loan.feeNote"
    : h.type === "expense" || isTrade(h)
      ? "csv.chargeNote"
      : "transfer.feeNote";
};
/* entry t's linked add-on, or null */
const addOnOf = t => {
  const a = t && t.feeId ? entry(t.feeId) : null;
  return a && a.feeOf === t.id ? a : null;
};
/* Gives entry t its add-on of one kind, or takes it away: "charge" (money paid with it, an expense from its account on
   a transfer, a loan payment or a purchase, in the purchase's category or else "fees"; on a lend's draw a loan entry of
   the same lending), "extra" (a tip on a lending's payment: an income into its account, in Other) or "top" (a draw's
   amount on top, onTop: a lend's extra or a borrow's charges). An amount above 0 makes the add-on or updates it with
   the entry's account, day and category, just after the entry (ts + 1; one already there keeps its note and, but on a
   purchase, its category); anything else removes it. An entry has one
   add-on: another kind already there is never replaced. A lending payment's new add-on is an extra, so "charge" there
   only changes or removes the paid fee an older version recorded. False (and nothing changed) when t can't take it or
   amount isn't a number a field takes (only a real 0 or less removes). */
function setAddOn(t, kind, amount) {
  if (!t || isAddOn(t) || typeof amount !== "number" || !Number.isFinite(amount)) return false;
  const n = rnd(amount);
  if (n > 0 && amtOk(n) == null) return false; // past what a field takes (migrate() would drop an onTop like it)
  if (kind === "top") {
    if (!(t.type === "loan" && t.principal)) return false;
    if (n > 0) t.onTop = n;
    else delete t.onTop;
    return true;
  }
  const old = addOnOf(t),
    lend = t.type === "loan" && !!t.principal && t.dir === "out" && (loan(t.loan) || {}).kind === "lend",
    shape =
      kind === "extra"
        ? { type: "income", cat: "otherin" }
        : kind !== "charge"
          ? null
          : lend
            ? { type: "loan", dir: "out", loan: t.loan, principal: true }
            : { type: "expense", cat: t.type === "expense" ? t.cat : "fees" };
  if (!shape || !addOnFits(shape, t, () => lend)) return false;
  if (old && (old.type === "income") !== (kind === "extra")) return !(n > 0); // another kind: never replaced
  if (n > 0 && !old && kind === "charge" && t.type === "loan" && t.dir === "in") return false;
  if (!(n > 0)) {
    if (old) S.txns = S.txns.filter(x => x !== old);
    delete t.feeId;
    return true;
  }
  const a = old || { id: newId(), ts: (t.ts || Date.now()) + 1 },
    /* one already there keeps what it was written with: its note, and its category unless it is a purchase's charge,
       which follows the purchase's */
    kept = old
      ? { note: old.note || "", ...(old.cat && shape.cat && t.type !== "expense" ? { cat: old.cat } : {}) }
      : {};
  Object.keys(a).forEach(k => k === "id" || k === "ts" || delete a[k]);
  Object.assign(a, { date: t.date, type: shape.type, amount: n, account: t.account, note: "" }, shape, kept, {
    feeOf: t.id,
  });
  if (t.archived) a.archived = true; // archived and unarchived with its entry (archiveEntries)
  if (!old) S.txns.push(a);
  t.feeId = a.id;
  return true;
}
/* whether entry t is in currency cur (its account's) */
const inCur = (t, cur) => (acc(t.account) || {}).currency === cur;
/* The counting rule for spending, in one place: every expense of txns, in its part (spendCat()), and every part of a
   loan worked out as spending (loanParts(), in CHARGES), each given to f as {date, amount, cur, acc, cat, of, at}: acc is
   the account it left, of the entry it comes from (the expense, or the loan entry the part is worked out on) and at the
   draw it is dated on when that isn't of's day (loanParts()). Summary (spendItems) counts with it. */
function eachSpend(txns, f) {
  txns.forEach(
    t =>
      isSpend(t) &&
      f({
        date: t.date,
        amount: t.amount,
        cur: (acc(t.account) || {}).currency,
        acc: t.account,
        cat: spendCat(t),
        of: t.id,
      })
  );
  loanParts().forEach(
    p =>
      p.as === "spend" &&
      f({
        date: p.date,
        amount: p.amount,
        cur: p.cur,
        acc: (entry(p.of) || {}).account,
        cat: CHARGES,
        of: p.of,
        ...(p.at ? { at: p.at } : {}),
      })
  );
}
/* what counts as spending in currency cur, each as {date, amount, cat, of, at} (for Summary's opened rows: smPartRows) */
function spendItems(cur) {
  const out = [];
  eachSpend(S.txns, x => {
    if (x.cur !== cur) return;
    delete x.cur;
    delete x.acc;
    out.push(x);
  });
  return out;
}
/* The part of what came in that has no category: a tip on a payback and the extras paid back on lendings (loanParts());
   like CHARGES, never a category's id. A tip's stored "otherin" is only for older versions and the CSV. */
const EXTRAS = "_extras";
/* what counts as received in currency cur, each as {date, amount, cat, of, at} (as spendItems()): money received and the
   extras; never a loan's own movement */
function receivedItems(cur) {
  const out = [];
  S.txns.forEach(
    t =>
      t.type === "income" &&
      inCur(t, cur) &&
      out.push({ date: t.date, amount: t.amount, cat: isAddOn(t) ? EXTRAS : t.cat, of: t.id })
  );
  loanParts().forEach(
    p =>
      p.as === "income" &&
      p.cur === cur &&
      out.push({ date: p.date, amount: p.amount, cat: EXTRAS, of: p.of, ...(p.at ? { at: p.at } : {}) })
  );
  return out;
}
/* … and its sum from day s to day e */
const gotIn = (cur, s, e) =>
  rnd(
    receivedItems(cur)
      .filter(x => x.date >= s && x.date <= e)
      .reduce((q, x) => q + x.amount, 0)
  );
/* what was spent on day d in currency cur (the widget, the morning check), and the active accounts' total in it
   (b: balances()) */
const spentOn = (d, cur) =>
  rnd(
    spendItems(cur)
      .filter(x => x.date === d)
      .reduce((q, x) => q + x.amount, 0)
  );
const balanceIn = (cur, b) =>
  rnd(
    activeAccounts()
      .filter(a => a.currency === cur)
      .reduce((q, a) => q + b[a.id], 0)
  );
/* The categories to pick from, of one kind ("out" or "in"), in order: the hidden ones take no new entries. Up to 24 of
   each kind are on Home; the rest (`home: false`, stored only on them) are under "More", on the ring and in the entry
   form (homecats.js). Only where they are picked differs: totals, History, search and the CSV don't know about More. */
const shownCats = kind => S.cats.filter(c => c.kind === kind && !c.hidden);
const HOME_MAX = 24;
const homeCats = kind => shownCats(kind).filter(c => c.home !== false);
const moreCats = kind => shownCats(kind).filter(c => c.home === false);
const homeFull = kind => homeCats(kind).length >= HOME_MAX;
/* exactly these categories of a kind on Home, each in its own place in the order */
function setHome(kind, ids) {
  shownCats(kind).forEach(c => {
    if (ids.includes(c.id)) delete c.home;
    else c.home = false;
  });
  homeSettle(S.cats);
}
/* between 1 and 24 of each kind on Home: past 24 the first ones stay, and with none the first one comes back */
function homeSettle(cats) {
  ["out", "in"].forEach(kind => {
    const list = cats.filter(c => c.kind === kind && !c.hidden),
      home = list.filter(c => c.home !== false);
    home.slice(HOME_MAX).forEach(c => (c.home = false));
    if (!home.length && list.length) delete list[0].home;
  });
}
/* balance of each account right after each entry (date, then time order) and, for a loan's entries, what was still
   owed after it (r.left: every draw so far with its transfer charge and amount on top, less every payment so far).
   Cached until the next render. */
let RBC = null;
function runBal() {
  if (RBC) return RBC;
  const b = openingBalances(),
    m = {},
    paid = {},
    amt = {},
    all = {};
  S.loans.forEach(l => {
    amt[l.id] = 0;
    paid[l.id] = 0;
    all[l.id] = 0;
  });
  S.txns.forEach(t => {
    if (t.type === "loan" && t.principal && t.loan in all) all[t.loan] += t.amount + (t.onTop || 0);
  });
  S.txns
    .slice()
    .sort(byOldest)
    .forEach(t => {
      if (!applyEntry(b, t)) return;
      const r = { a: rnd(b[t.account]), t: t.type === "transfer" && t.to in b ? rnd(b[t.to]) : null };
      /* what was still owed on the loan after each of its entries */
      if (t.type === "loan" && t.loan in amt) {
        let owed = amt[t.loan];
        if (t.principal) owed = amt[t.loan] += t.amount + (t.onTop || 0);
        else {
          paid[t.loan] += t.amount;
          /* a payment before what it pays (saved by an older version) is measured against the whole tab */
          if (paid[t.loan] > amt[t.loan] + 0.0005) owed = all[t.loan];
        }
        r.left = Math.max(0, rnd(owed - paid[t.loan]));
        if (shown(r.left, (acc(t.account) || {}).currency) <= 0) r.left = 0; // as loanInfo: nothing that shows
      }
      m[t.id] = r;
    });
  return (RBC = m);
}
/* The parts of loans and lendings that count as income or spending with no entry of their own (docs/specs/charges.md,
   "Counting"), worked out by loanInfo() of every loan: the amount on top each payment covered (a lending's extra:
   income; a loan's charges: spending, in Charges) on the payment's day (a later draw's, covered by credit, on the
   draw's day: topOn), and a written-off lending's transfer charge
   still unpaid (spending, in Charges) on its draw's day. Each is {of: the entry whose row it is in, date, cur (that
   entry's account's), amount, as: "income" | "spend", and at: the draw it is dated on, only when that isn't its payment's
   day (credit), so that History shows a heading there}. Cached until the next
   render, as runBal(). */
let LPC = null;
function loanParts() {
  if (LPC) return LPC;
  const out = [],
    add = (t, date, i, amount, as, more) =>
      out.push({ of: t.id, date, cur: (acc(t.account) || {}).currency || i.cur, amount, as, ...more });
  S.loans.forEach(l => {
    const i = loanInfo(l);
    i.topOn.forEach(
      ([p, day, n, d]) =>
        n > 0 && add(p, day, i, n, l.kind === "lend" ? "income" : "spend", day === p.date ? {} : { at: d.id })
    );
    i.draws.forEach(t => i.feeLeft[t.id] > 0 && add(t, t.date, i, i.feeLeft[t.id], "spend"));
  });
  return (LPC = out);
}
/* what loan payment id covered of its loan's amounts on top (loanInfo()'s topPaid: a lending's extra or a loan's
   charges paid back), 0 for any other entry; from loanParts(), so worked out once per render */
let TOPC = null;
function topPaidOf(id) {
  const parts = loanParts();
  if (!TOPC || TOPC.parts !== parts) {
    TOPC = { parts, m: new Map() };
    parts.forEach(p => {
      const t = entry(p.of);
      if (t && !t.principal) TOPC.m.set(p.of, rnd((TOPC.m.get(p.of) || 0) + p.amount));
    });
  }
  return TOPC.m.get(id) || 0;
}
/* Account balances from starting balance + every entry. With `before`, only entries dated earlier (start of that day). */
function balances(before) {
  const b = openingBalances();
  S.txns.forEach(t => {
    if (!before || t.date < before) applyEntry(b, t);
  });
  for (const k in b) b[k] = rnd(b[k]);
  return b;
}
const openingBalances = () => {
  const b = {};
  S.accounts.forEach(a => (b[a.id] = +a.opening || 0));
  return b;
};
/* How one entry moves money: adds its effect to the running balances `b` (account id -> amount).
   False when the entry's account is unknown (then it moves nothing). */
function applyEntry(b, t) {
  if (!(t.account in b)) return false;
  if (t.type === "expense") b[t.account] -= t.amount;
  else if (t.type === "income" || t.type === "adjust") b[t.account] += t.amount;
  else if (t.type === "transfer") {
    b[t.account] -= t.amount;
    if (t.to in b) b[t.to] += t.toAmount != null ? t.toAmount : t.amount;
  } else if (t.type === "loan") b[t.account] += t.dir === "in" ? t.amount : -t.amount;
  return true;
}
function currencies() {
  return [...new Set(activeAccounts().map(a => a.currency))];
}
/* currency codes in the order every total is listed in: the notebook's own first, the others by code (History's
   headings, Home's balance bar) */
const mainFirst = (a, b) => (a === S.settings.cur ? -1 : b === S.settings.cur ? 1 : a < b ? -1 : 1);
/* Every add/edit/delete of entries goes through here: snapshot entries, loans, accounts, assets and categories, apply
   the change, save + render once with the feedback `fx`, and offer Undo in the snackbar to restore the snapshot
   exactly (any later commit() drops that Undo). msg may be a function, read after the change. */
function withUndo(msg, change, fx, after) {
  applyNativeActions(); // a +1 day tapped meanwhile goes in first, so this Undo can't take it back
  const copy = list => list.map(x => ({ ...x })), // flat objects: a deep copy
    before = {
      txns: copy(S.txns),
      loans: copy(S.loans),
      accounts: copy(S.accounts),
      assets: copy(S.assets),
      cats: copy(S.cats),
    },
    goneCats = S.settings.goneCats,
    row = fx && fx.row,
    drawn = () => !!$("#app").querySelector('.tx.en[data-v="' + CSS.escape(row) + '"]'),
    hist = V.screen === "history",
    near = row && (hist || drawn()) ? rowsAround([row]) : null; // where an entry saved out of its list goes
  try {
    change();
  } catch (e) {
    /* failed part way: what it did so far goes, or the next save would store half a change */
    Object.assign(S, before);
    TXIX = LOANIX = LPC = RBC = null; // worked out on the half-made one
    throw e;
  }
  FX = fx || {};
  commit();
  FX = {};
  if (fx && fx.land) landFocus(fx.land); // a tile or row the change took away (an account, a category): its neighbour
  let said = typeof msg === "function" ? msg() : msg;
  /* an entry saved out of the list it was opened from (History's filters, Home's period): its row is gone, the focus
     goes to the next one; History says so */
  if (near && (hist ? histGone(row) : !drawn())) {
    if (hist && said === T("common.saved")) said = T("history.savedGone");
    landFocus(near);
  }
  snack(said, was => {
    /* the rows Undo brings back or changes again (an add-on's in its entry's), the first in the list taking the focus */
    const now = new Map(S.txns.map(t => [t.id, t])),
      same = (a, b) =>
        !!b && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => a[k] === b[k]),
      back = before.txns.filter(t => !same(t, now.get(t.id))).sort(byNewest);
    Object.assign(S, before);
    /* a category this brings back is no longer deleted, nor one that was only offered (Inside More's pencil) */
    if (goneCats) S.settings.goneCats = goneCats;
    else delete S.settings.goneCats;
    commit();
    if (was && was.sm) smBack(was); // the Summary was open when Undo was tapped: it comes back as it was
    if (after) after(was); // the list open when Undo was tapped ("entries", the Summary's smKeep()); closed by then
    snack(T("common.undone"));
    landFocus([
      ...((fx && fx.back) || []), // what the change took away, back in its place
      ...back.flatMap(t => [{ row: t.id }, t.feeOf && { row: t.feeOf }]),
      ...(V.screen === "archive" ? ['.tx[data-act="row-open"]', '[data-act="arch-back"]'] : [".hfbtn"]),
    ]);
  });
}
/* a form's save: the low-balance question when it applies, then the form closes and the change is made with its Undo */
const saveChecked = (mutate, date, msg, fx) =>
  guardOverdraw(mutate, date, () => {
    closeSheet();
    withUndo(msg, mutate, fx);
  });
/* whether change() would go through (it returns false when it can't): tried on copies of the entries, loans, accounts and assets,
   as guardOverdraw() tries one, so nothing is changed */
function tryChange(change) {
  const { txns, loans, accounts, assets } = S;
  S.txns = txns.map(t => ({ ...t }));
  S.loans = loans.map(l => ({ ...l }));
  S.accounts = accounts.map(a => ({ ...a }));
  S.assets = assets.map(x => ({ ...x }));
  try {
    return change() !== false;
  } finally {
    Object.assign(S, { txns, loans, accounts, assets });
  }
}
/* every account's balance as it would be after a change, tried on copies so the real data is never touched */
function balancesAfter(change) {
  const { txns, loans, accounts, assets } = S;
  /* entries, loans, accounts and assets are flat objects: copying each is a deep copy, ~10x quicker than a JSON round trip */
  S.txns = txns.map(t => ({ ...t }));
  S.loans = loans.map(l => ({ ...l }));
  S.accounts = accounts.map(a => ({ ...a }));
  S.assets = assets.map(x => ({ ...x }));
  try {
    change();
    return balances();
  } finally {
    Object.assign(S, { txns, loans, accounts, assets });
  }
}
/* a balance below zero and lower than it was */
const sinks = (n, o) => n < -0.0005 && n < o - 0.0005;
/* the first day at whose end change() leaves an account (not a card) below zero and lower than it was, or "": for a
   change to entries of several days, which can dip on any day in between. change() must leave every entry's day alone. */
function firstDip(change) {
  let after = [];
  const ends = () => {
      const b = openingBalances(),
        out = [];
      [...S.txns]
        .sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0))
        .forEach((t, i, all) => {
          applyEntry(b, t);
          if (!all[i + 1] || all[i + 1].date !== t.date) out.push({ date: t.date, b: { ...b } });
        });
      return out;
    },
    before = ends(),
    own = S.accounts.filter(a => a.type !== "card");
  balancesAfter(() => {
    change();
    after = ends();
  });
  const d = after.find((x, i) => own.some(a => sinks(x.b[a.id], before[i].b[a.id])));
  return d ? d.date : "";
}
/* Money sources (not credit cards) shouldn't go below zero. Try the change on a copy first; if it would take an account
   below zero (now, or at the end of that day) and lower than it already was, ask before saving. */
function guardOverdraw(mutate, date, proceed) {
  let d1 = /** @type {any} */ ({}); // balances by account id
  const b0 = balances(),
    d0 = balances(addDays(date, 1)),
    b1 = balancesAfter(() => {
      mutate();
      d1 = balances(addDays(date, 1));
    });
  const bad = S.accounts.find(a => a.type !== "card" && (sinks(b1[a.id], b0[a.id]) || sinks(d1[a.id], d0[a.id])));
  if (!bad) {
    proceed();
    return;
  }
  const now = sinks(b1[bad.id], b0[bad.id]),
    had = now ? b0[bad.id] : d0[bad.id],
    will = now ? b1[bad.id] : d1[bad.id];
  const v = { account: bad.name, had: money(had, bad.currency), will: signed(will, bad.currency), day: dayLabel(date) },
    h = hidden(); // balances hidden: "below zero", without figures
  askDialog(
    T("overdraw.title", v),
    now ? T(h ? "overdraw.nowHidden" : "overdraw.now", v) : T(h ? "overdraw.thatDayHidden" : "overdraw.thatDay", v),
    T("common.saveAnyway"),
    proceed,
    { cancel: T("common.goBack") }
  );
}
/* delete entries by id, keeping transfers + fees and loans + their payments consistent: a loan goes (with its
   payments) only when every one of its draws is deleted; otherwise it follows its remaining draws */
function deleteEntries(ids) {
  ids = new Set(ids);
  /* a lend's transfer charge is part of its draw: deleted with it, never a draw that keeps the lending */
  const isDraw = t => t.type === "loan" && t.principal && !isAddOn(t),
    hit = new Set(S.txns.filter(t => ids.has(t.id) && isDraw(t)).map(t => t.loan)),
    gone = new Set([...hit].filter(lid => S.txns.every(t => !(isDraw(t) && t.loan === lid) || ids.has(t.id))));
  if (gone.size) {
    S.txns.forEach(t => {
      if (t.type === "loan" && gone.has(t.loan)) ids.add(t.id);
    });
    S.loans = S.loans.filter(l => !gone.has(l.id));
  }
  S.txns.forEach(t => {
    if (ids.has(t.id) && t.feeId) ids.add(t.feeId);
  });
  const out = S.txns.filter(t => ids.has(t.id));
  S.txns = S.txns.filter(t => !ids.has(t.id));
  S.txns.forEach(t => {
    if (t.feeId && ids.has(t.feeId)) delete t.feeId;
  });
  /* a balance fix gets back what a deleted entry took out of it; entries of a deleted fix lose their links */
  out.forEach(fixGiveBack);
  fixUnlinkGone();
  tradesGone(out.filter(isTrade)); // and an asset what a deleted buy or sale did to it
  hit.forEach(lid => {
    if (!gone.has(lid)) relinkLoan(lid);
  });
}
/* account id's entries as History's rows (its own and the transfers into it, archived ones too): an add-on counts in its
   entry's row when that is on the account as well */
const accUsers = id => {
  const on = t => !!t && (t.account === id || t.to === id);
  return S.txns.filter(t => on(t) && !(t.feeOf && on(entry(t.feeOf))));
};
/* transfer t has an amount of its own for what arrived: between two currencies, or one that differs from what left
   (an account's currency put right since: relabel()) */
const arrivedOwn = t =>
  t.toAmount != null && (t.toAmount !== t.amount || (acc(t.account) || {}).currency !== (acc(t.to) || {}).currency);
/* the loans and lendings that hold account id: one with an entry on it, cleared ones too */
const accLoans = id => S.loans.filter(l => S.txns.some(t => t.type === "loan" && t.loan === l.id && t.account === id));
/* transfer t is going, but the money its charge cost stays spent: the charge stands on its own, still in Charges */
function freeCharge(t) {
  const a = addOnOf(t);
  if (a) {
    delete a.feeOf;
    a.cat = FREE_CHARGE;
    if (!a.note) a.note = T("transfer.feeNote");
  }
  delete t.feeId;
}
/* Joins account `from` to account `to`, of the same currency, and deletes it (its Delete's "Move its entries to…"): the
   starting balances add up, every entry and loan of the one is the other's, and a transfer between the two, which now
   moves nothing, goes (its charge stays spent). The two balances add up to the same as before. The move leaves its own
   line in History, today (isMoved): `movedFrom` the old name, `came` its balance, `moved` how many entries. */
function moveAccount(from, to) {
  const a = acc(from),
    b = acc(to),
    came = rnd(balances()[from] || 0),
    moved = accUsers(from).length,
    gone = new Set(); // dropped together at the end: a new list each time would have entry() index the notebook again
  b.opening = rnd((+b.opening || 0) + (+a.opening || 0));
  S.txns
    .filter(t => t.type === "transfer" && ((t.account === from && t.to === to) || (t.account === to && t.to === from)))
    .forEach(t => {
      fixLetGo(t);
      freeCharge(t);
      const lost = rnd((t.toAmount != null ? t.toAmount : t.amount) - t.amount);
      delete t.to;
      delete t.toAmount;
      if (lost) Object.assign(t, { type: "adjust", amount: lost, account: to });
      else gone.add(t);
    });
  S.txns = S.txns.filter(t => !gone.has(t));
  S.txns.forEach(t => {
    if (t.account === from) t.account = to;
    if (t.to === from) t.to = to;
  });
  S.loans.forEach(l => {
    if (l.account === from) l.account = to;
  });
  S.accounts = S.accounts.filter(x => x.id !== from);
  S.txns = fixFoldDays(S.txns); // one balance fix per account per day
  S.txns.push({
    id: newId(),
    ts: Date.now(),
    date: today(),
    type: "adjust",
    amount: 0,
    account: to,
    note: T("account.fromDeleted", { name: a.name }), // for older versions: a fix of 0 with this note
    movedFrom: a.name,
    moved,
    came,
  });
}
/* the record a move leaves (moveAccount): it says what came from a deleted account and moves nothing itself, as its
   entries and starting balance are the account's own now. Shown like a transfer; it can only be archived or deleted. */
const isMoved = t => t.type === "adjust" && !!t.movedFrom;
/* Deletes account id with its entries (never one that holds a loan: accLoans). keep: the other accounts' balances stay
   as they are, so the other side of each transfer stays as a balance fix, "To Old wallet (deleted)" (its note keeps it
   out of that day's real fix: fixFolds; side: true, out of the fixes an entry could be part of: fixFor); otherwise the
   transfers go as if they had never happened. An asset bought or sold from it stays as it is: it is still owned. */
function dropAccount(id, keep) {
  const { name } = acc(id);
  if (keep)
    S.txns
      .filter(t => t.type === "transfer" && (t.account === id) !== (t.to === id))
      .forEach(t => {
        const out = t.to === id, // money the other account sent
          other = out ? t.account : t.to,
          fee = addOnOf(t);
        if (!acc(other)) return;
        fixLetGo(t);
        if (fee && fee.account !== id) freeCharge(t);
        delete t.feeId;
        Object.assign(t, {
          type: "adjust",
          amount: out ? -t.amount : t.toAmount != null ? t.toAmount : t.amount,
          account: other,
          note: [t.note, T(out ? "account.toDeleted" : "account.fromDeleted", { name })].filter(Boolean).join(" · "),
          side: true,
        });
        delete t.to;
        delete t.toAmount;
      });
  S.txns.filter(t => isTrade(t) && t.account === id).forEach(t => delete t.asset); // so deleting them leaves it alone
  deleteEntries(S.txns.filter(t => t.account === id || t.to === id).map(t => t.id));
  S.loans.filter(l => l.account === id).forEach(l => relinkLoan(l.id)); // one filed here with no entry on it
  S.accounts = S.accounts.filter(a => a.id !== id);
}
/* Archiving hides entries from History and changes nothing else (docs/specs/history-archive.md, B): on sets each one's
   mark (`archived: true`), off takes it away. An entry and its add-on (a charge, a tip, a lend's transfer charge) are
   archived and unarchived together. Amounts, accounts, dates, categories and links stay, so every balance, loan and
   total does too; History's rows, search and the Filters sheet's counts leave archived entries out (histRows()),
   unless Settings lets search find them (listRows()). */
function archiveEntries(ids, on) {
  const all = new Set(ids);
  ids.forEach(id => {
    const t = entry(id);
    if (t && t.feeId) all.add(t.feeId);
    if (t && t.feeOf) all.add(t.feeOf);
  });
  S.txns.forEach(t => {
    if (!all.has(t.id)) return;
    if (on) t.archived = true;
    else delete t.archived;
  });
}
