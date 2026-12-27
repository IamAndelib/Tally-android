/*
 * calculator.js — The calculator that docks under any amount field: its key panel, a synthetic caret that can be moved by
 * tapping (the field is read-only while the calculator is open), and evaluation with × ÷ before + −.
 */
"use strict";

const CALC_ICON =
  '<svg viewBox="0 -960 960 960" class="ic" aria-hidden="true"><path fill="currentColor" d="' +
  (ICONS.calculate ? ICONS.calculate[0] : "") +
  '"/></svg>';
/* a field's calculator button; label: its TalkBack name when the form has more than one (a card's "Calculator for the
   charge"), cls: its look */
const calcBtn = (id, label, cls = "calcbtn") =>
  '<button type="button" class="icon ' +
  cls +
  '" data-act="calc-toggle" data-v="' +
  id +
  '" aria-label="' +
  (label ? esc(label) : TH("calc.open")) +
  '" aria-expanded="false">' +
  CALC_ICON +
  "</button>";
const CALC_KEYS = ["7", "8", "9", "÷", "4", "5", "6", "×", "1", "2", "3", "−", "⌫", "0", ".", "+"];
/* the keypad; its top bar shows the live result (after the field's name while a card is open: calcMirrorSync) and the
   button back to the system keyboard */
const calcPanelHtml = id =>
  '<div class="calc" id="calc-' +
  id +
  '" hidden><div class="calcbar"><span class="calcres" id="cr-' +
  id +
  '"></span><button type="button" class="icon kbdbtn" data-act="calc-kbd" data-v="' +
  id +
  '" aria-label="' +
  TH("calc.keyboard") +
  '">' +
  ic("keyboard") +
  "</button></div>" +
  CALC_KEYS.map(
    k =>
      '<button type="button" class="' +
      (k === "⌫" ? "del" : /[+−×÷]/.test(k) ? "op" : "") +
      '" data-act="calc-key" data-v="' +
      esc(k) +
      '"' +
      (k === "." ? ' aria-label="' + TH("calc.decimal") + '"' : "") +
      ">" +
      esc(k === "." ? NUMSEP.dec : k) + // the phone's decimal separator
      "</button>"
  ).join("") +
  "</div>";
/* a field's amount box: currency label, the input, the calculator toggle, and its (hidden) panel.
   o: {curId} id for the currency label (so it can follow the chosen account), {label} for screen readers (or {labelledBy}, an id), {placeholder},
   {fill} the hint's number (canonical) when the hint is one the field can start from (hintFill), {dp} the decimals it
   keeps when not an amount's 3 (an asset's price: 8) */
function amtField(id, cur, val, o = {}) {
  return (
    '<div class="amtwrap"><span class="cur"' +
    (o.curId ? ' id="' + o.curId + '"' : "") +
    ">" +
    esc(cur) +
    '</span><span class="amtbox"><input id="' +
    id +
    '" inputmode="decimal" autocomplete="off" placeholder="' +
    esc(o.placeholder ?? "0") +
    (o.fill ? '" data-fill="' + esc(o.fill) : "") +
    (o.dp && o.dp !== 3 ? '" data-dp="' + o.dp : "") +
    '" value="' +
    esc(val || "") +
    (o.labelledBy ? '" aria-labelledby="' + o.labelledBy : '" aria-label="' + esc(o.label || T("common.amount"))) +
    '"><span class="caretmirror" id="cm-' +
    id +
    '" data-act="calc-pos" data-v="' +
    id +
    '" hidden aria-hidden="true"></span></span>' +
    calcBtn(id) +
    "</div>" +
    calcPanelHtml(id)
  );
}
/* An empty amount field whose grey hint is a number (data-fill, canonical: the account sheet's balance) can start from
   it: a swipe across the hint fills it in (gestures.js; as Gmail's Smart Compose takes its grey text), and an operator
   typed first, on the keypad (calcKey) or the keyboard (HINT_OPS), starts the sum from it ("2,443.00−"). Below zero,
   − typed first stays a minus sign, so a card's balance can still be typed as it is. False when nothing was filled. */
function hintFill(inp, op = "") {
  const n = inp && inp.dataset.fill;
  if (!n || inp.value || (op && /[-−]/.test(op) && n[0] === "-")) return false;
  if (CALC && CALC.inp === inp) {
    CALC.expr = n.replace("-", "−").replace(".", NUMSEP.dec) + op;
    CALC.pos = CALC.expr.length;
    inp.value = calcShown(CALC.expr);
    calcMirrorSync(CALC.id);
  } else {
    inp.value = groupDigits(n) + op;
    if (document.activeElement !== inp) inp.focus();
    const end = inp.value.length;
    try {
      inp.setSelectionRange(end, end);
    } catch (e) {}
  }
  inp.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
}
/* the keyboard's operators as an amount field writes them */
const HINT_OPS = { "+": "+", "-": "-", "−": "−", "×": "×", "÷": "÷", "*": "×", "/": "÷" };
/* left-to-right with standard × ÷ before + − precedence (no parentheses — this is a phone calculator, not a parser).
   expr is canonical, or the keypad's own text (the phone's decimal separator, no grouping); dp as evalAmt()'s */
function calcEval(expr, dp = 3) {
  const m = String(expr || "")
    .split(NUMSEP.dec)
    .join(".")
    .replace(/−/g, "-")
    .match(/\d+\.?\d*|\.\d+|[+\-×÷]/g);
  if (!m || !m.length) return null;
  let i = 0,
    sign = 1;
  if (m[i] === "-") {
    sign = -1;
    i++;
  } else if (m[i] === "+") {
    i++;
  }
  if (i >= m.length || !/^[\d.]/.test(m[i])) return null;
  let val = parseFloat(m[i]);
  if (isNaN(val)) return null;
  i++;
  const terms = [];
  while (i < m.length) {
    const op = m[i];
    if (op === "×" || op === "÷") {
      const n = parseFloat(m[i + 1]);
      if (isNaN(n)) return null;
      if (op === "÷") {
        if (!n) return null;
        val /= n;
      } else val *= n;
      i += 2;
    } else if (op === "+" || op === "-") {
      terms.push(sign * val);
      sign = op === "-" ? -1 : 1;
      val = parseFloat(m[i + 1]);
      if (isNaN(val)) return null;
      i += 2;
    } else return null;
  }
  terms.push(sign * val);
  const tot = terms.reduce((a, b) => a + b, 0);
  return amtOk(keepDp(tot, dp));
}
let CALC = null;
/* the decimals a field's sums keep (amtField's dp) */
const calcDp = inp => +((inp && inp.dataset.dp) || 3);
/* CALC.expr is the keypad's own text (the phone's decimal separator, no grouping); it is shown with every number
   grouped the phone's way ("1,250+300", "1.250+300"). Shown text only adds group separators, so a caret position maps
   across by skipping them. */
const calcShown = expr => groupDigits(expr.split(NUMSEP.dec).join("."));
function calcShownPos(disp, expr, pos) {
  let i = 0,
    j = 0;
  while (i < pos && j < disp.length) {
    if (disp[j] === expr[i]) i++;
    j++;
  }
  return j;
}
const calcExprPos = (disp, at) => [...disp.slice(0, at)].filter(ch => !NUMSEP.grp || ch !== NUMSEP.grp).length;
/* the calculator's amount field is readOnly (so it can't show a native caret) — this mirrors its text with a
   blinking synthetic one on top while the calculator is open */
function calcMirrorSync(id) {
  const mirror = $("#cm-" + id);
  if (!mirror) return;
  if (!CALC) {
    mirror.innerHTML = "";
    const res = $("#cr-" + id);
    if (res) {
      res.textContent = "";
      res.classList.remove("named");
    }
    return;
  }
  const disp = calcShown(CALC.expr),
    p = calcShownPos(disp, CALC.expr, Math.max(0, Math.min(CALC.expr.length, CALC.pos)));
  mirror.innerHTML = esc(disp.slice(0, p)) + '<span class="blink"></span>' + esc(disp.slice(p));
  calcCaretIntoView(mirror);
  const res = $("#cr-" + id);
  if (res) {
    const dp = calcDp(CALC.inp),
      v = /[+−×÷]/.test(CALC.expr.slice(1)) ? calcEval(CALC.expr, dp) : null,
      eq = v == null ? "" : "= " + v.toLocaleString(LOC.fmt, { maximumFractionDigits: dp }),
      name = calcName(CALC.inp);
    /* while a card is open the bar names its field, the result right after the name (under it when they don't fit) */
    res.classList.toggle("named", !!name);
    res.innerHTML = name
      ? '<span class="calcname">' + esc(name) + "</span>" + (eq ? '<span class="calceq">' + esc(eq) + "</span>" : "")
      : esc(eq);
  }
}
/* a form with a charge or extra card open (docs/specs/charges.md → The card): the scroller holding inp, or null */
function calcCardForm(inp) {
  const form = inp && inp.isConnected ? inp.closest(".p") : null;
  return form && form.querySelector(".aocard:not([hidden])") ? form : null;
}
/* the name of the field the keypad fills, only while its form has a card open: the field's own label for TalkBack
   ("Transfer charge", "Amount sent", "Amount") */
function calcName(inp) {
  if (!calcCardForm(inp)) return "";
  const by = inp.getAttribute("aria-labelledby"),
    l = by && $("#" + by);
  return l ? l.textContent : inp.getAttribute("aria-label") || "";
}
/* while the keypad fills one amount of a form with a card open, its other amounts look idle (a thin grey line, grey
   figures); the field being filled is marked by .calcing */
function calcLooks() {
  document.querySelectorAll(".aoidle").forEach(e => e.classList.remove("aoidle"));
  const inp = CALC && CALC.inp,
    form = calcCardForm(inp);
  if (form) form.querySelectorAll(".amtwrap, .aorow").forEach(w => w.contains(inp) || w.classList.add("aoidle"));
}
/* keeps the caret in view: as the expression grows the display slides left, like a calculator's */
function calcCaretIntoView(mirror) {
  const caret = mirror.querySelector(".blink");
  if (!caret) return;
  const x = caret.offsetLeft,
    w = mirror.clientWidth,
    room = 12;
  if (x + room > mirror.scrollLeft + w) mirror.scrollLeft = x + room - w;
  else if (x - room < mirror.scrollLeft) mirror.scrollLeft = Math.max(0, x - room);
}
/* holding the caret and dragging it (see gestures.js); near either edge the display scrolls along */
function calcDragCaret(mirror, x) {
  if (!CALC) return;
  const r = mirror.getBoundingClientRect(),
    edge = 24;
  if (x < r.left + edge) mirror.scrollLeft -= 8;
  else if (x > r.right - edge) mirror.scrollLeft += 8;
  const pos = calcPosFromPoint(mirror, Math.max(r.left + 1, Math.min(r.right - 1, x)), r.top + r.height / 2);
  if (pos != null && pos !== CALC.pos) {
    CALC.pos = pos;
    calcMirrorSync(CALC.id);
  }
}
/* maps a tap's screen point to a character offset in CALC.expr, via the mirror's own (grouped) text nodes */
function calcPosFromPoint(mirror, x, y) {
  if (!document.caretRangeFromPoint) return null;
  const r = document.caretRangeFromPoint(x, y);
  if (!r || !mirror.contains(r.startContainer)) return null;
  let pos = 0;
  for (const n of mirror.childNodes) {
    if (n === r.startContainer) return calcExprPos(mirror.textContent, pos + r.startOffset);
    pos += n.nodeType === 3 ? n.textContent.length : 0;
  }
  return CALC ? CALC.expr.length : 0;
}
function calcOpen(id, btn) {
  if (CALC && CALC.id !== id) calcClose(CALC.id, calcToggleBtn(CALC.id)); // one calculator at a time: the other's sum is worked out
  document.querySelectorAll(".calc:not([hidden])").forEach((/** @type {HTMLElement} */ p) => (p.hidden = true));
  document
    .querySelectorAll('[data-act="calc-toggle"][aria-expanded="true"]')
    .forEach(b => b.setAttribute("aria-expanded", "false"));
  /* the expression keeps the phone's decimal separator and no grouping (calcShown groups it on screen) */
  const inp = $("#" + id),
    start = inp
      ? amtCanon(inp.value)
          .replace(/[-*/]/g, k => ({ "-": "−", "*": "×", "/": "÷" })[k]) // typed on the keyboard
          .replace(/[^0-9.+×÷−]/g, "")
          .replace(/\./g, NUMSEP.dec)
      : "";
  /* inp: the field this calculator belongs to; once its sheet is gone the calculator is stale (see goBack) */
  CALC = { id, expr: start, pos: start.length, inp };
  if (inp) {
    inp.readOnly = true;
    inp.setAttribute("inputmode", "none");
    inp.focus({ preventScroll: true });
    const box = inp.closest(".amtbox"),
      wrap = inp.closest(".amtwrap, .aorow");
    if (box) box.classList.add("calcing");
    if (wrap) wrap.classList.add("calcing");
    const sh = inp.closest(".sheet");
    if (sh) sh.classList.add("calcing"); // a centred sheet (tablet) settles on the keypad
    document.body.classList.add("calcopen");
  }
  calcLooks();
  const mirror = $("#cm-" + id);
  if (mirror) mirror.hidden = false;
  calcMirrorSync(id);
  const panel = $("#calc-" + id);
  if (panel) panel.hidden = false;
  if (btn) btn.setAttribute("aria-expanded", "true");
  if (inp) setTimeout(() => calcKeepFieldVisible(inp, panel), 0);
}
/* the keypad docks over the bottom of the screen: give the sheet room below its content and scroll the amount
   line (a card's field: the whole card, its preview at the bottom) so it sits whole between the form's top and the
   keypad; a card taller than the room (two rows, large text) puts the row being filled whole at the form's top, scrolling
   back to it when it is cut off above */
function calcKeepFieldVisible(inp, panel) {
  const sheet = inp.closest(".p"),
    line = inp.closest(".aocard") || inp.closest(".amtwrap") || inp;
  if (document.body.classList.contains("land")) panel = null; // sideways phone: the keypad sits beside the form
  if (sheet) sheet.style.paddingBottom = panel ? panel.offsetHeight + 16 + "px" : "";
  /* the snackbar rises above the keypad (css: body.calcopen .snack) */
  document.body.style.setProperty("--calc-h", panel ? panel.offsetHeight + "px" : "0px");
  /* where the keypad will end up, from its layout: it is still sliding up (up to 40px lower) when this runs, so its
     bounding box would put the limit too low and leave the field half behind it */
  const r = line.getBoundingClientRect(),
    limit = innerHeight - (panel ? panel.offsetHeight : 0) - 12,
    scroller = sheet || document.scrollingElement;
  const row = inp.closest(".aorow"),
    top = (sheet ? sheet.getBoundingClientRect().top : 0) + 8,
    low = r.bottom - limit, // how far the line's bottom is under the keypad (below 0: room to spare)
    high = r.top - top, // how far its top is below the form's top (below 0: cut off above)
    rowTop = (row ? row.getBoundingClientRect().top : r.top) - top,
    by = low <= high ? (low > 0 ? low : high < 0 ? high : 0) : Math.min(low, rowTop);
  if (by) scroller.scrollTop += by;
}
/* the open calculator's field was hidden: it closes, its sum worked out. Once: closing it sends its field an input
   event, which may bring the caller back here. */
function calcGone() {
  const c = CALC;
  if (!c || !c.inp || c.inp.offsetParent || c.going) return;
  c.going = true;
  calcClose(c.id, calcToggleBtn(c.id));
}
function calcClose(id, btn) {
  stopRepeat();
  const inp = $("#" + id);
  if (CALC && CALC.id === id && CALC.inp === inp && CALC.expr) {
    const dp = calcDp(inp),
      val = calcEval(CALC.expr, dp);
    if (val != null && inp) inp.value = groupDigits(dp === 3 ? String(val) : numText(val, dp));
  }
  if (inp) {
    inp.readOnly = false;
    inp.setAttribute("inputmode", "decimal");
    inp.dispatchEvent(new Event("input", { bubbles: true }));
    const box = inp.closest(".amtbox"),
      wrap = inp.closest(".amtwrap, .aorow");
    if (box) box.classList.remove("calcing");
    if (wrap) wrap.classList.remove("calcing");
    const sh = inp.closest(".sheet");
    if (sh) sh.classList.remove("calcing");
  }
  const mirror = $("#cm-" + id);
  if (mirror) {
    mirror.hidden = true;
    mirror.innerHTML = "";
  }
  const panel = $("#calc-" + id);
  if (panel) panel.hidden = true;
  const sheet = inp && inp.closest(".p");
  if (sheet) sheet.style.paddingBottom = "";
  if (btn) btn.setAttribute("aria-expanded", "false");
  if (CALC && CALC.id === id) CALC = null;
  if (!CALC) document.body.classList.remove("calcopen");
  calcLooks();
}
/* the field's calculator icon: opens the calculator, or evaluates, uses the result and closes it */
function calcToggle(id, btn) {
  const panel = $("#calc-" + id);
  if (!panel) return;
  if (panel.hidden) calcOpen(id, btn);
  else calcClose(id, btn);
}
const calcToggleBtn = id => document.querySelector('[data-act="calc-toggle"][data-v="' + id + '"]');
/* the keypad's keyboard button: applies the result, closes the calculator and opens the system keyboard */
function calcToKeyboard(id) {
  calcClose(id, calcToggleBtn(id));
  const inp = $("#" + id);
  if (!inp) return;
  inp.focus();
  const n = inp.value.length;
  try {
    inp.setSelectionRange(n, n);
  } catch (e) {}
}
/* a tap on the field while the calculator is open moves the caret there */
function calcTapCaret(id, mirror, x, y) {
  if (!CALC || CALC.id !== id) return;
  const pos = calcPosFromPoint(mirror, x, y);
  if (pos != null) {
    CALC.pos = pos;
    calcMirrorSync(id);
  }
}
/* one calculator key, applied at the caret: ⌫ deletes before it, an operator next to another replaces it,
   a number gets at most one decimal point, a leading operator can only be − */
function calcKey(k) {
  if (!CALC) return;
  const before = CALC.expr.slice(0, CALC.pos),
    after = CALC.expr.slice(CALC.pos),
    OP = /[+−×÷]/;
  if (k === "⌫") {
    if (!before) return;
    CALC.expr = before.slice(0, -1) + after;
    CALC.pos--;
  } else if (OP.test(k)) {
    if (!CALC.expr && hintFill(CALC.inp, k)) return; // the sum starts from the field's hint
    if (!before && k !== "−") return;
    if (before && OP.test(before.slice(-1))) {
      if (before.length === 1 && k !== "−") return; // a lone leading − can't become × ÷ +
      CALC.expr = before.slice(0, -1) + k + after;
    } else if (before && OP.test(after.charAt(0))) {
      CALC.expr = before + k + after.slice(1); // right before another operator: replaces that one
      CALC.pos++;
    } else {
      CALC.expr = before + k + after;
      CALC.pos++;
    }
  } else if (k === ".") {
    const d = NUMSEP.dec,
      isNum = ch => /\d/.test(ch) || ch === d;
    let a = before.length,
      b = 0;
    while (a > 0 && isNum(before[a - 1])) a--;
    while (b < after.length && isNum(after[b])) b++;
    if ((before.slice(a) + after.slice(0, b)).includes(d)) return;
    CALC.expr = before + d + after;
    CALC.pos++;
  } else {
    CALC.expr = before + k + after;
    CALC.pos++;
  }
  const inp = $("#" + CALC.id);
  if (inp) {
    inp.value = calcShown(CALC.expr);
    inp.dispatchEvent(new Event("input", { bubbles: true }));
  }
  calcMirrorSync(CALC.id);
}
