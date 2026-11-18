/*
 * rows.js — The entry rows every list shares (Home, History, the entries sheet, search): an entry's title and its row
 * (txTitle, txLine), the row opened in place (txOpenView, with a balance fix's receipt), opening and closing rows, and
 * the lists of days drawn a window at a time (dayList, dayGroups).
 */
"use strict";

/* an account in an entry's row: a dot of its colour, then its name (#37); the name says which account, the colour only
   helps to spot it */
const accTag = a => (a ? '<bdi><span class="adot"' + accVar(a) + "></span>" + hl(a.name) + "</bdi>" : bdi("?"));
/* what an entry was, as its row's first line (HTML, words search matched marked): a purchase's or income's payee · note,
   else its category; a transfer's note, else "Transfer"; a loan's "Lent to Rafi"; a balance fix; a fee met on its own */
function txTitle(t) {
  if (t.type === "transfer") return t.note ? hl(t.note) : esc(T("transfer.title"));
  if (t.type === "adjust") return TH("fix.title");
  if (t.type === "loan") {
    const l = loan(t.loan),
      lend = l && l.kind === "lend";
    return TH("tx." + (t.principal ? (lend ? "lentTo" : "borrowedFrom") : lend ? "theyPaidBack" : "youPaidBack"), {
      who: { html: "<bdi>" + hl(l ? loanWho(l) : "?") + "</bdi>" },
    });
  }
  if (t.feeOf) {
    const host = entry(t.feeOf) || {};
    return t.note && !autoNote(t.note)
      ? hl(t.note)
      : esc(noteShown(t, host.type === "loan" && loan(host.loan) ? "loan.feeNote" : "transfer.feeNote"));
  }
  if (t.payee || t.note)
    return [t.payee, t.note]
      .filter(Boolean)
      .map(x => "<bdi>" + hl(x) + "</bdi>")
      .join(" \u00b7 ");
  return hl(catName(cat(t.cat)));
}
/* An entry's row: two lines. What it was | how much, the money that moved (a purchase: with its charge), with small
   lines under it naming what is inside it or on top of it (docs/specs/charges.md, "History rows": "incl. $150.00
   charge", "+ $10.00 transfer charge", "incl. $150.00 extra" in green; a transfer between currencies: what arrived),
   then its category when the title is a payee or a note (a note, for a loan) and its account with the dot of its
   colour; a transfer: From → To. No balance on the row: tapping it opens it in place (txOpenView), where the balances,
   the time it was written down and the actions are. An add-on has no row of its own (histRows). Every text wraps,
   nothing is cut but a very long title (two lines, three in a tight list). A tight list (fitFigures) gives the title
   the whole width, the amount the line below it, then the second line; so does a row whose title the amount beside it
   would cut (.stacked, fitFigures). Summary's opened rows (smEntries) show the same title and account. */
function txLine(t) {
  const a = acc(t.account),
    cur = a ? a.currency : S.settings.cur,
    f = addOnOf(t),
    d = txTitle(t);
  let em,
    amt,
    cls = "",
    sub = accTag(a),
    small = "";
  if (t.type === "transfer") {
    const to = acc(t.to);
    em = XFER_EMB;
    cls = "xfer";
    amt = esc(money(t.amount, cur));
    sub += ' <span class="ar">\u2192</span> ' + accTag(to);
    if (t.toAmount != null && to && to.currency !== cur)
      small += "<small>\u2192 " + esc(money(t.toAmount, to.currency)) + "</small>";
  } else if (t.type === "adjust") {
    em = { i: "balance", c: "#7a8190" };
    amt = esc(signed(t.amount, cur));
    cls = t.amount < 0 ? "spent" : "got";
    /* every bit of it taken out by entries, or undone by a later save that day (fixes.js): it stays, dim, at 0,
       saying so */
    if (fixExplained(t)) {
      cls = "";
      sub += " \u00b7 " + TH("fix.explained");
    }
  } else if (t.type === "loan") {
    const lend = (loan(t.loan) || {}).kind === "lend";
    em = LOAN_EMB[lend ? "lend" : "borrow"];
    amt = esc(signed(t.dir === "in" ? t.amount : -t.amount, cur));
    cls = t.dir === "in" ? "got" : "spent";
  } else if (t.feeOf) {
    /* a fee whose transfer or payment is gone (or one met outside History): its own row, never a category's spending */
    const host = entry(t.feeOf) || {},
      l = host.type === "loan" && loan(host.loan);
    cls = "xfer";
    amt = esc(signed(-t.amount, cur));
    em = l ? LOAN_EMB[l.kind === "lend" ? "lend" : "borrow"] : XFER_EMB;
  } else {
    const k = cat(t.cat),
      out = t.type === "expense";
    em = k;
    if (t.payee || t.note) sub = "<bdi>" + hl(catName(k)) + "</bdi> \u00b7 " + sub;
    const sum = out && f && f.type === "expense" ? rnd(t.amount + f.amount) : t.amount; // a purchase with its charge
    amt = esc(signed(out ? -sum : sum, cur));
    cls = out ? "spent" : "got";
  }
  /* what is inside the amount (charges or an extra a payment covered, a purchase's charge), then what is on top of it */
  const top = t.type === "loan" && !t.principal ? topPaidOf(t.id) : 0,
    lendL = t.type === "loan" && (loan(t.loan) || {}).kind === "lend",
    line = (key, amount, extra) => "<small" + (extra ? ' class="xtra"' : "") + ">" + TH(key, { amount }) + "</small>";
  if (top > 0) small += line(lendL ? "tx.extraIncl" : "tx.chargesIncl", money(top, cur), lendL);
  if (f) {
    const fm = money(f.amount, (acc(f.account) || a || {}).currency || cur);
    if (f.type === "income") small += line("tx.extraOn", fm, true);
    else if (t.type === "expense") small += line("tx.chargeIncl", fm);
    else if (t.type === "loan" && t.dir === "in")
      small += line("tx.chargeOff", fm); // a lending payment's older fee
    else small += line("tx.xchargeOn", fm);
  }
  const marked = HARCH && t.archived, // an archived entry that search lists (Settings → History)
    selMode = !!V.sel && V.screen === "history",
    noSel = selMode && marked, // never selected (selRows): in sight, but a tap does nothing
    on = selMode && V.sel.has(t.id),
    isOpen = !selMode && V.open === t.id;
  /* search mode: a loan's or balance fix's note is not on its row; when a word matched it, it is a third line */
  let noteLine = "";
  if (HLW && t.note && (t.type === "loan" || t.type === "adjust")) {
    const n = hl(t.note);
    if (n.includes("<mark"))
      noteLine = '<span class="hnote">' + TH("search.noteLine", { note: { html: "<bdi>" + n + "</bdi>" } }) + "</span>";
  }
  const hw = HLW; // the opened part shows no marks
  HLW = null;
  const opened = isOpen ? txOpenView(t) : "";
  HLW = hw;
  /* written for a repeating item: a small mark, named for screen readers */
  if (t.rep && rep(t.rep))
    sub = '<span class="repmark">' + ic("event") + '<span class="vh">Repeating. </span></span>' + sub;
  /* an archived entry that search lists (Settings → History): its second line starts with the archive box and the word
     "Archived", so it is said, not only seen (docs/specs/history-archive.md, C) */
  if (marked) sub = '<span class="tarch">' + icArchive() + TH("archive.mark") + "</span> \u00b7 " + sub;
  return (
    '<button class="tx en' +
    (on ? " on" : "") +
    (marked ? " txarch" : "") +
    (fixExplained(t) ? " dim" : "") +
    (noSel ? " unsel" : "") +
    (FX.row === t.id ? " flash" : "") +
    '"' +
    (noSel ? "" : ' data-act="' + (selMode ? "sel-toggle" : "row-open") + '"') +
    ' data-v="' +
    t.id +
    '"' +
    (noSel ? ' aria-disabled="true"' : selMode ? ' aria-pressed="' + on + '"' : ' aria-expanded="' + isOpen + '"') +
    ">" +
    (selMode && !noSel ? '<span class="em pick">' + ic(on ? "checked" : "unchecked") + "</span>" : emblem(em, "em")) +
    '<span class="mid"><span class="d" dir="auto">' +
    d +
    '</span><span class="a ' +
    cls +
    '">' +
    amt +
    small +
    '</span><span class="s">' +
    sub +
    "</span>" +
    noteLine +
    "</span></button>" +
    opened
  );
}
/* a loan's parts as chips (lend-refine), [[label key, amount]]: each a small outlined box, its label over its figure */
const partChips = (parts, cur) =>
  '<div class="lparts">' +
  parts
    .map(
      ([k, v]) =>
        '<div class="lpart"><span class="lpc">' +
        TH(k) +
        '</span><span class="lpv">' +
        esc(money(v, cur)) +
        "</span></div>"
    )
    .join("") +
  "</div>";
/* A balance fix's receipt (fixReceipt): words on the left, which wrap, figures in one column on the right, which don't;
   a hairline, then what is still not found. Entry amounts, not balances: shown while balances are hidden too. A list,
   so TalkBack steps through it line by line, each read "words, figure" (a hidden comma between the two). */
function fixReceiptHTML(rc, cur) {
  if (!rc) return "";
  const line = (cls, html, fig) => ({ cls, html, fig });
  /* what set it: one save ("Fixed by"), or each save of the day with its time */
  const lines = (
    rc.steps
      ? rc.steps.map(x =>
          line(
            "top",
            x.ts // an old save without a time: "Fixed by"
              ? TH("fix.at", { time: { html: '<span class="rd">' + esc(clockTime(x.ts)) + "</span>" } })
              : TH("fix.setBy"),
            signed(x.amount, cur)
          )
        )
      : [line("top", TH("fix.setBy"), signed(rc.was, cur))]
  )
    .concat(
      rc.lines.map(l => {
        const day = shortDay(l.date);
        return line(
          "sub",
          TH("fix.line", { what: { html: bdi(l.what) }, day: { html: '<span class="rd">' + esc(day) + "</span>" } }),
          signed(l.took, cur)
        );
      })
    )
    .concat(rc.rest ? line("rest", TH("fix.notFound"), signed(rc.rest, cur)) : line("rest", TH("fix.explained"), ""));
  return (
    '<ul class="rcpt" role="list">' +
    lines
      .map(
        l =>
          '<li class="rl ' +
          l.cls +
          '"><span>' +
          l.html +
          (l.fig ? '<span class="vh">, </span>' : "") +
          "</span>" +
          (l.fig ? "<b>" + esc(l.fig) + "</b>" : "") +
          "</li>"
      )
      .join("") +
    "</ul>"
  );
}
/* What an opened row adds to what the row shows: when it was written down, the balance it left (after its add-on), what a
   transfer or a loan adds, and the actions. A box is a small label over a bold figure; an account is named only to tell
   two balances apart. Never a total beside one of its parts (docs/specs/charges.md, "History rows"): the first box may
   repeat the row's figure, so the boxes read "this, plus that" ("Sent | Transfer charge"); a part a payment covered
   (an extra, charges) is a box of its own with what it counted as. A loan's box says what is owed, with a draw's own
   parts as chips inside it (lend-refine) or, on a payment while both are left, chips for what is left of the money
   and then on top.
   Built on demand: the tap that opens a row puts it after the row (rowToggle). */
function txOpenView(t) {
  const a = acc(t.account),
    cur = a ? a.currency : S.settings.cur,
    RB = runBal(),
    r = RB[t.id] || {},
    f = addOnOf(t),
    fc = f ? (acc(f.account) || a || {}).currency || cur : cur,
    after = (f && RB[f.id]) || r, // the balance after the entry and its add-on
    M = (v, c) => esc(money(v, c)),
    H = (v, c) => figHTML(money(v, c)); // a balance or what is owed: hidden with the balances
  const box = (cap, val, extra, cls) =>
    '<div class="fbox"><div class="bcap">' +
    cap +
    '</div><div class="bval' +
    (cls ? " " + cls : "") +
    '">' +
    val +
    "</div>" +
    (extra || "") +
    "</div>";
  const note = key => '<div class="bin">' + TH(key) + "</div>";
  const bal = (x, v) =>
    x && v != null
      ? box(
          TH("tx.leftAfter"),
          H(v, x.currency),
          '<div class="bin">' + TH("tx.inAcc", { account: { html: accTag(x) } }) + "</div>"
        )
      : "";
  const row = boxes => (boxes ? '<div class="frow">' + boxes + "</div>" : "");
  let h = "";
  if (t.ts) {
    const w = new Date(t.ts),
      time = "<b>" + esc(clockTime(t.ts)) + "</b>";
    h +=
      '<div class="added">' +
      ic("schedule") +
      "<span>" +
      (iso(w) !== t.date
        ? TH("tx.addedOn", {
            date: { html: "<b>" + esc(w.toLocaleDateString(DATE_LOC, { day: "numeric", month: "short" })) + "</b>" },
            time: { html: time },
          })
        : TH("tx.addedAt", { time: { html: time } })) +
      "</span></div>";
  }
  /* an entry taken out of a balance fix says so, one line per fix (a transfer can be part of one on each side) */
  partOfFixes(t).forEach(x => {
    h +=
      '<div class="added">' +
      icSym(ICONS.balance[0]) +
      "<span>" +
      TH("fix.partOf", { date: { html: "<b>" + esc(monthDay(x.date)) + "</b>" } }) +
      "</span></div>";
  });
  /* a loan's or fix's note lives here only; an expense's, income's and transfer's is their title */
  if (t.note && !autoNote(t.note) && (t.type === "loan" || t.type === "adjust"))
    h += '<div class="onote" dir="auto">' + bdi(t.note) + "</div>";
  if (t.type === "transfer") {
    const to = acc(t.to);
    h += row(f ? box(TH("tx.sent"), M(t.amount, cur)) + box(TH("tx.xcharge"), M(f.amount, fc)) : "");
    h += row(bal(a, after.a) + bal(to, r.t));
  } else if (t.type === "loan" && loan(t.loan)) {
    const l = loan(t.loan),
      i = loanInfo(l),
      lend = l.kind === "lend",
      who = { html: bdi(loanWho(l)) },
      /* what is still owed; written off or forgiven, the money still unpaid (what is unpaid on top is let go) */
      owed = i.st === "writeoff" ? i.left : i.unpaid,
      paid = Math.max(0, rnd(i.total - i.unpaid)),
      pct = i.total ? Math.min(100, Math.round((paid / i.total) * 100)) : 0;
    let inBox = "",
      boxes = [];
    if (t.principal) {
      /* the draw's own parts, when it has more than its amount: Lent or Borrowed, a lend's transfer charge, the extra
         or charges on top */
      const parts = [[lend ? "tx.lent" : "tx.borrowed", t.amount]];
      if (f && f.type === "loan") parts.push(["tx.xcharge", f.amount]);
      if (t.onTop) parts.push([lend ? "tx.extra" : "tx.charges", t.onTop]);
      if (parts.length > 1) inBox = partChips(parts, cur);
      if (t.due && i.rem[t.id] > 0) boxes.push(box(TH("tx.due"), esc(shortDay(t.due))));
    } else {
      /* what is left, in the order it is paid: the money, then what is on top (the draw's chips, read the same way) */
      if (i.open && i.moneyLeft > 0 && i.topLeft > 0 && !hidden())
        inBox = partChips(
          [
            ["tx.moneyLeft", i.moneyLeft],
            [lend ? "tx.thenExtra" : "tx.thenCharges", i.topLeft],
          ],
          i.cur
        );
      const top = topPaidOf(t.id),
        tip = f && f.type === "income" ? f.amount : 0;
      /* what the payment covered on top (with a tip, one Extra box with their sum), then its charge; the amount itself
         only beside what is on top of it, never beside a part of it */
      if (rnd(top + tip) > 0)
        boxes.push(
          lend
            ? box(TH("tx.extra"), esc(signed(rnd(top + tip), cur)), note("tx.asIncome"), "got")
            : box(TH("tx.charges"), M(top, cur), note("tx.asSpending"))
        );
      if (f && f.type === "expense") boxes.push(box(TH(lend ? "tx.charge" : "tx.xcharge"), M(f.amount, fc)));
      if (boxes.length && !top) boxes.unshift(box(TH(lend ? "tx.gotBack" : "tx.paidBack"), M(t.amount, cur)));
    }
    h +=
      '<div class="lbox"><div class="lhead"><span>' +
      (owed > 0
        ? TH(lend ? "tx.owesYou" : "tx.youOwe", { who })
        : i.st === "writeoff" // nothing of the money left, only what was on top: let go, never "owes" or "Cleared"
          ? TH(lend ? "loan.st.writtenOff" : "loan.st.forgiven")
          : TH("tx.cleared")) +
      "</span>" +
      (owed > 0 ? "<b>" + H(owed, i.cur) + "</b>" : "") +
      "</div>" +
      /* how much is paid back (hidden: what is left would follow from it) */
      (hidden()
        ? ""
        : '<div class="ltrack" aria-hidden="true"><span style="width:' +
          pct +
          '%"></span></div><div class="lfoot">' +
          TH(lend ? "tx.backOf" : "tx.paidOf", { paid: money(paid, i.cur), total: money(i.total, i.cur) }) +
          "</div>") +
      inBox +
      "</div>";
    h += boxes.length > 1 ? row(boxes.join("")) + row(bal(a, after.a)) : row(boxes.join("") + bal(a, after.a));
  } else if (t.type === "adjust") {
    h += fixReceiptHTML(fixReceipt(t), cur);
    /* the balance around the fix: not for a fix that moved nothing (the same figure twice), nor while hidden (dots) */
    if (after.a != null && t.amount !== 0 && !hidden())
      h += row(box(TH("tx.before"), H(after.a - t.amount, cur)) + box(TH("tx.after"), H(after.a, cur)));
  } else if (t.type === "expense" && f) h += row(box(TH("tx.charge"), M(f.amount, fc)) + bal(a, after.a));
  else h += row(bal(a, after.a));
  return (
    '<div class="txo" data-v="' +
    t.id +
    '">' +
    h +
    /* an archived entry (the Archived screen, or search) is unarchived or deleted, not edited */
    '<div class="acts"><button class="btn tonal" data-act="' +
    (t.archived ? "unarchive" : "tx-open") +
    '" data-v="' +
    t.id +
    '">' +
    (t.archived ? icUnarchive() + TH("archive.unarchive") : ic("edit") + TH("common.edit")) +
    '</button><button class="btn text dng" data-act="tx-del" data-v="' +
    t.id +
    '">' +
    ic("delete") +
    TH("common.delete") +
    "</button></div></div>"
  );
}
/* the rows opened in a list, closed (not V.open: the caller says which one stays) */
function rowsClose(scope) {
  scope.querySelectorAll(".txo").forEach(x => x.remove());
  scope.querySelectorAll('.tx[aria-expanded="true"]').forEach(x => x.setAttribute("aria-expanded", "false"));
}
/* a tap on a row: it opens in place (the one open before closes), or closes. Only that row's part is added or removed,
   not the whole (long) list drawn anew. One row is open at a time, in the list that was tapped (the page or
   the entries sheet, never the page behind a sheet): a list in a sheet starts with none open and the page's row behind
   it is closed (entriesSheet), and closing that sheet leaves none open (closeSheet). */
function rowToggle(row, id) {
  const was = V.open === id;
  rowsClose(row.closest("#sheet, #app") || document);
  V.open = was ? "" : id;
  const t = entry(id);
  if (was || !t) return;
  row.setAttribute("aria-expanded", "true");
  row.insertAdjacentHTML("afterend", txOpenView(t));
  const o = row.nextElementSibling;
  if (!o) return;
  fitFigures(o);
  if (o.scrollIntoView) o.scrollIntoView({ block: "nearest" });
}
function loanPill(t) {
  const r = t.type === "loan" && runBal()[t.id];
  if (!r || !r.ls) return "";
  return '<span class="st ' + r.ls + '">' + TH(r.ls === "cleared" ? "loan.st.cleared" : "loan.st.partly") + "</span> ";
}
/* a period's rows by day (Home's two panes: box "#app"; the entries sheet: "#sheet"), or why there are none: nothing
   written down, or every entry archived (archived entries count in the day totals, never as rows). A year is
   thousands of rows: they are drawn in History's chunks, at least `n` entries (drawTo) and whole days, then a marker
   (.dmore) after which the rest follows as it comes near (dayWatch, dayMore), from the list kept in DAYL[box]. */
const DAYL = {},
  DAYIO = {};
function dayList(list, box, n) {
  if (!histRows(list).length)
    return (
      '<div class="empty">' + TH(list.some(t => t.archived) ? "history.none.archived" : "home.nothingYet") + "</div>"
    );
  DAYL[box] = list;
  return dayChunk(list, 0, Math.max(n || 0, HIST_CHUNK));
}
/* how many entries box's day list has drawn (0: all of them, or none drawn) */
const dayDrawn = box => {
  const end = $(box + " .dmore");
  return end ? +end.dataset.next : 0;
};
/* list[i..] for about `budget` entries, ending with a day (a day's total is the whole day's), then the marker */
function dayChunk(list, i, budget) {
  let e = Math.min(list.length, i + budget);
  while (e < list.length && list[e].date === list[e - 1].date) e++;
  return dayGroups(list.slice(i, e)) + (e < list.length ? '<div class="dmore" data-next="' + e + '"></div>' : "");
}
/* the rest of a day list is drawn when its marker comes within a few screens of the view (the sheet's panel, which
   scrolls itself, or the page) */
function dayWatch(box) {
  if (DAYIO[box]) DAYIO[box].disconnect();
  DAYIO[box] = null;
  const end = $(box + " .dmore");
  if (!end || typeof IntersectionObserver === "undefined") return;
  DAYIO[box] = new IntersectionObserver(es => es.some(e => e.isIntersecting) && dayMore(box), {
    root: end.closest(".p"),
    rootMargin: "1500px 0px",
  });
  DAYIO[box].observe(end);
}
function dayMore(box) {
  const end = $(box + " .dmore"),
    list = DAYL[box];
  if (!end || !list) return dayWatch(box);
  end.insertAdjacentHTML("beforebegin", "<div>" + dayChunk(list, +end.dataset.next, HIST_CHUNK) + "</div>");
  const part = end.previousElementSibling,
    next = part.querySelector(".dmore");
  end.remove();
  if (next) part.after(next); // the marker stays last, after the rows
  fitFigures(part);
  dayWatch(box); // still near the end? this says so again
}
/* the rows of a list by day, under day headings: History's (hist), each with its words; the Archived screen's (hist
   "arch"), the archived entries' rows under headings without totals; elsewhere, each day's spending */
function dayGroups(list, hist) {
  const arch = hist === "arch",
    whole = new Map(); // History's day words count the fees too (histLines)
  if (hist) list.forEach(x => whole.set(x.date, (whole.get(x.date) || []).concat(x)));
  /* elsewhere (Home, the entries sheet: the whole period), each day's spending per currency by the counting rule, the
     charges inside the rows and the worked-out parts included, in one pass (a year is thousands of rows) */
  const days = new Map(),
    rows = new Map(),
    spend = (d, c, v) => {
      const sp = days.get(d) || {};
      sp[c] = (sp[c] || 0) + v;
      days.set(d, sp);
    };
  if (!hist) eachSpend(list, x => spend(x.date, x.cur, x.amount));
  list = arch ? archRows(list) : hist ? listRows(list) : histRows(list); // a fee is shown inside what it was charged on
  let h = "",
    cur = "";
  list.forEach(x => rows.set(x.date, (rows.get(x.date) || 0) + 1));
  list.forEach(t => {
    if (t.date !== cur) {
      if (cur) h += "</div>";
      cur = t.date;
      const tot = Object.entries(days.get(cur) || {})
        .filter(e => rnd(e[1]))
        .sort((a, b) => mainFirst(a[0], b[0]))
        .map(([c, v]) => signed(-rnd(v), c))
        .join(" · ");
      const title = capFirst(dayLabel(t.date)),
        lines = hist && !arch ? histLines(whole.get(cur) || [], HF.kind, [cur, cur]) : [];
      h +=
        (hist
          ? '<div class="day dayh" role="heading" aria-level="3" aria-label="' +
            esc(histHeadSay(title, lines)) +
            '"><span aria-hidden="true">' +
            esc(title) +
            "</span>" +
            histColumn(lines)
          : '<div class="day"><span>' + esc(title) + "</span><span>" + esc(tot) + "</span>") +
        '</div><div class="list dl" style="contain-intrinsic-size:0 ' +
        rows.get(cur) * 5 + // an estimate (a row of two or three lines), in rem: it grows with the text size
        'rem">';
    }
    h += txLine(t);
  });
  return cur ? h + "</div>" : h;
}
/* a row ticked or unticked in History's selection: that row and the count change, not the whole (long) list */
function selSync(b) {
  const on = V.sel.has(b.dataset.v),
    n = V.sel.size;
  b.classList.toggle("on", on);
  b.setAttribute("aria-pressed", on);
  b.querySelector(".em.pick").innerHTML = ic(on ? "checked" : "unchecked");
  $("#app .appbar h1").outerHTML = selTitle(n);
  $('#app [data-act="sel-del"]').disabled = $('#app [data-act="sel-arch"]').disabled = !n;
  const all = $('#app [data-act="sel-all"]'),
    every = histAllSelected();
  all.setAttribute("aria-label", T(every ? "history.clearSel" : "history.selAll"));
  all.innerHTML = every ? icDeselect() : ic("selectall");
}
