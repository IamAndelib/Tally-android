/*
 * gestures.js — Touch and mouse: the pressed look, swipes on the ring and the summary chart, long-press to select History
 * rows, hold-and-drag of category tiles and of rows between sections, drag-to-pick a calendar range, and the swipe that
 * fills an amount from its hint, and the swipe down that closes a sheet.
 */
"use strict";

/* a long-press or drag may end with a click from the same gesture; swallow it (reset by the next press, or after 1s) */
let swallowClick = false,
  swallowT = 0;
function swallowNextClick() {
  swallowClick = true;
  clearTimeout(swallowT);
  swallowT = setTimeout(() => {
    swallowClick = false;
  }, 1000);
}
let sw = null,
  LP = /** @type {any} */ (null), // the press under way: its shape depends on its kind
  smSw = null;
/* true while a dropped ring tile glides into its slot (no new drag until the page has redrawn) */
let ringSettling = false;
/* like a phone keyboard's backspace: after 400 ms held, delete every 70 ms, faster (35 ms) after about a second */
function startRepeat(key) {
  const L = /** @type {any} */ (LP = { kind: "repeat", key, fired: 0 });
  const step = () => {
    if (LP !== L || L.stopped) return;
    if (!CALC || CALC.pos <= 0) return stopRepeat();
    calcKey("⌫");
    if (!L.fired++) buzz("long");
    L.t2 = setTimeout(step, L.fired > 12 ? 35 : 70);
  };
  L.t1 = setTimeout(step, 400);
}
/* stops the repeat but keeps LP until release, so the release's click can be swallowed */
function stopRepeat() {
  if (!LP || LP.kind !== "repeat") return;
  clearTimeout(LP.t1);
  clearTimeout(LP.t2);
  LP.stopped = true;
}
/* the press under way ends without its release: the page was drawn anew under the finger, whose touches then no longer
   reach the document. Nothing moves, and the lifted picture goes */
function pressDrop() {
  if (!LP) return;
  stopRepeat();
  clearTimeout(LP.timer);
  if (LP.ghost) LP.ghost.remove();
  LP = null;
}
let scrolled = [0, 0, 0]; // the last three times something moved: a rolling list does at every frame, a jump only once
document.addEventListener("scroll", () => (scrolled = [...scrolled.slice(1), Date.now()]), {
  capture: true,
  passive: true,
});
function pressStart(x, y, target) {
  pressDrop();
  swallowClick = false;
  const layer = !!($("#sheet").innerHTML || $("#pop").innerHTML);
  sw = !layer && target.closest("#ring") ? { x, y } : null;
  smSw = target.closest("#sm .smchart:not(.smy)") ? { x, y } : null; // the year's bars scroll sideways instead
  /* holding the calculator's ⌫ keeps deleting (a quick tap is still one delete, through the click) */
  const bs = CALC && target.closest('.calc [data-act="calc-key"][data-v="⌫"]');
  if (bs) {
    startRepeat(bs);
    return;
  }
  /* a press on an empty amount field with a number as its hint: a swipe to the right across it fills it in (hintFill);
     empty, the keypad's caret has nowhere to go */
  const hb = target.closest(".amtbox"),
    hint = hb && /** @type {HTMLInputElement} */ (hb.querySelector("input[data-fill]"));
  if (hint && !hint.value) {
    LP = { kind: "fill", inp: hint, x, y, w: hb.getBoundingClientRect().width };
    return;
  }
  /* a press on the calculator's caret grabs it (elsewhere on the display, a swipe scrolls and a tap places it) */
  const mirror = CALC && target.closest(".caretmirror");
  const caret = mirror && mirror.querySelector(".blink");
  if (caret) {
    const r = caret.getBoundingClientRect();
    if (Math.abs(x - (r.left + r.width / 2)) <= 28) {
      LP = { kind: "caret", mirror, x, y, moved: false };
      return;
    }
  }
  const rc = PD && PD.tab === "range" && target.closest("#pd .dd");
  if (rc) {
    LP = rc.disabled ? null : { kind: "range", x, y, from: rc.dataset.v, cur: rc.dataset.v, moved: false };
    return;
  }
  /* a row long-pressed starts a selection, but not an archived match in search (it can't be selected: selRows) */
  const tile = !ringSettling && target.closest(".cgrid .tile, .ring.edit .tile"),
    row = V.screen === "history" && !V.sel && target.closest('.tx[data-act="row-open"]:not(.txarch)');
  const mv =
    (V.screen === "assets" || V.screen === "liabs" || V.screen === "home") &&
    (target.closest(".tx[data-drag]") || target.closest('.strip .acc[data-act="acc-open"]'));
  const hold = target.closest("#sheet .chip[data-ctype]") || target.closest('#f-dots .dot[data-act="f-col"]');
  if (hold) {
    LP = { x, y, cx: x, cy: y, el: hold, kind: "hold", active: false };
    LP.timer = setTimeout(() => {
      if (!LP) return;
      swallowNextClick();
      buzz("long");
      const el = LP.el;
      LP = null;
      pressOff(true);
      if (el.classList.contains("dot")) removeColour(el.dataset.v);
      else removeType(el.dataset.v);
    }, 500);
    return;
  }
  if (!tile && !row && !mv) return;
  if (Date.now() - scrolled[0] < 150) return; // a finger that stops a rolling list holds nothing
  LP = {
    x,
    y,
    cx: x,
    cy: y,
    el: tile || row || mv,
    kind: tile ? "drag" : row ? "sel" : mv && mv.matches(".acc") ? "chip" : "move",
    active: false,
  };
  LP.timer = setTimeout(
    () => {
      if (!LP || !LP.el.isConnected) return pressDrop();
      LP.active = true;
      swallowNextClick();
      buzz("long");
      if (LP.kind === "sel") {
        const id = LP.el.dataset.v;
        V.sel = new Set([id]);
        render();
        landFocus([{ row: id }, '[data-act="sel-cancel"]']); // the row held, now ticked
        LP = null;
      } else dragBegin();
    },
    tile || mv ? 350 : 450
  );
}
function pressMove(x, y, ev) {
  if (!LP) return;
  if (LP.kind === "repeat") {
    const r = LP.key.getBoundingClientRect();
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) stopRepeat(); // slid off the key
    return;
  }
  if (LP.kind === "caret") {
    if (ev.cancelable) ev.preventDefault();
    if (!LP.moved && Math.abs(x - LP.x) < 4) return;
    LP.moved = true;
    calcDragCaret(LP.mirror, x);
    return;
  }
  if (LP.kind === "fill") {
    /* decided by the direction: up or down is the sheet's scroll (let go), to the left nothing; to the right is the
       swipe, which the sheet doesn't scroll for, and fills once it has crossed 40% of the field */
    const dx = x - LP.x,
      dy = y - LP.y;
    if ((Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) || dx < -10) {
      LP = null;
      return;
    }
    if (dx > 10 && ev.cancelable) ev.preventDefault();
    if (dx >= LP.w * 0.4) {
      const inp = LP.inp;
      LP = null;
      if (hintFill(inp)) buzz("tick");
    }
    return;
  }
  if (LP.kind === "range") {
    if (ev.cancelable) ev.preventDefault();
    const hit = document.elementFromPoint(x, y),
      c = /** @type {HTMLButtonElement} */ (hit && hit.closest("#pd .dd"));
    if (!LP.moved && Math.hypot(x - LP.x, y - LP.y) < 12) return; /* not a drag yet: finger jitter on a tap */
    if (c && !c.disabled && c.dataset.v !== LP.cur) {
      LP.cur = c.dataset.v;
      LP.moved = true;
      pdPaint(LP.from < LP.cur ? LP.from : LP.cur, LP.from < LP.cur ? LP.cur : LP.from);
    }
    return;
  }
  LP.cx = x;
  LP.cy = y;
  if (!LP.active) {
    if (Math.hypot(x - LP.x, y - LP.y) > 10) {
      clearTimeout(LP.timer);
      LP = null;
    }
    return;
  }
  if (ev.cancelable) ev.preventDefault();
  dragMove(x, y);
}
/* gone: not let go of, but taken away (by the system, or by a second finger) */
function pressEnd(x, y, gone) {
  if (sw && x != null) {
    const dx = x - sw.x,
      dy = y - sw.y;
    if (
      !(LP && LP.active) &&
      Math.abs(dx) > 60 &&
      Math.abs(dy) < 50 &&
      V.screen === "home" &&
      !$("#sheet").innerHTML &&
      !$("#pop").innerHTML
    ) {
      if (dx > 0) {
        shiftPeriod(-1);
        render();
        buzz("tick");
      } else if (canNext()) {
        shiftPeriod(1);
        render();
        buzz("tick");
      }
    }
  }
  sw = null;
  /* swipe the summary chart: earlier / later, like the ‹ › above it */
  if (smSw && x != null && SM) {
    const dx = x - smSw.x,
      dy = y - smSw.y;
    if (Math.abs(dx) > 60 && Math.abs(dy) < 50) {
      const nb = $('#sm [data-act="sm-nav"][data-v="1"]');
      if (dx > 0) smNav(-1);
      else if (nb && !nb.disabled) smNav(1);
      buzz("tick");
      swallowNextClick();
    }
  }
  smSw = null;
  if (LP && LP.kind === "repeat") {
    stopRepeat();
    if (LP.fired) swallowNextClick(); // the release shouldn't delete one more
    LP = null;
    return;
  }
  if (LP && LP.kind === "caret") {
    if (LP.moved) swallowNextClick();
    LP = null;
    return;
  }
  if (LP && LP.kind === "range") {
    const L = LP;
    LP = null;
    if (L.moved) {
      swallowNextClick();
      if (!gone && L.cur !== L.from) applyRange(L.from, L.cur);
      else pdRender();
    }
    return;
  }
  if (LP) {
    clearTimeout(LP.timer);
    if (LP.active && LP.kind === "drag") dragEnd();
    else if (LP.active && (LP.kind === "move" || LP.kind === "chip")) rowDrop();
    LP = null;
  }
}
function dragBegin() {
  const el = LP.el,
    r = el.getBoundingClientRect(),
    g = el.cloneNode(true);
  g.classList.add("ghost");
  g.classList.remove("pressed");
  g.removeAttribute("data-act");
  Object.assign(g.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
  document.body.appendChild(g);
  el.classList.add("placeholder");
  Object.assign(LP, {
    ghost: g,
    dx: LP.cx - r.left,
    dy: LP.cy - r.top,
    w: r.width,
    h: r.height,
    grid: el.closest(".cgrid"),
    ring: el.closest(".ring.edit"),
  });
  if (LP.kind === "chip") g.classList.add("gh-chip"); // lifted at its own size, like a row
  if (LP.kind === "move") {
    g.classList.add("gh-row");
    LP.to = ZONE_TO[el.closest("[data-src]").dataset.src]; // none for a list that only reorders
    if (LP.to) document.querySelectorAll('.dropbox[data-zone="' + LP.to + '"]').forEach(z => z.classList.add("dropok"));
  }
}
/* where a row may be dropped (source list data-src -> slot data-zone): archived <-> accounts (Assets) or cards
   (Liabilities), cleared <-> open */
const ZONE_TO = {
  acc: "arch",
  arch: "acc",
  cards: "card-arch",
  "card-arch": "cards",
  "lend-done": "lend-open",
  "borrow-done": "borrow-open",
  "lend-open": "lend-done",
  "borrow-open": "borrow-done",
};
/* a dropped row (or Home balance chip): onto its section's box, it moves there (archived, cleared, active again); among
   its own list's rows, the list keeps the new order (accounts, loans and other assets are listed in the order they're
   kept; Home's chips in an order of their own, settings.chipOrder); anywhere else, nothing changes */
function rowDrop() {
  const L = LP,
    ok = !!L.over;
  document.querySelectorAll(".dropok,.dropover").forEach(z => z.classList.remove("dropok", "dropover"));
  L.el.classList.remove("placeholder");
  L.ghost.remove();
  if (ok) {
    const [type, id] = L.el.dataset.drag.split(":");
    S.settings.dragTip = true;
    buzz("confirm");
    if (type === "acc") setArchived(id, /arch$/.test(L.to));
    else if (/-done$/.test(L.to)) clearLoan(id);
    else reopenLoan(id);
    return;
  }
  if (!L.moved) return;
  const sib = [...L.el.parentNode.children].filter(e => e.matches("[data-drag], .acc[data-v]")),
    ids = sib.map(e => (e.dataset.drag ? e.dataset.drag.split(":")[1] : e.dataset.v));
  /* Home (its chips, or its account list on a wide screen) keeps an order of its own; elsewhere the kept lists' order */
  if (L.kind === "chip" || L.el.closest('[data-src="home"]')) S.settings.chipOrder = ids;
  else {
    const key = { acc: "accounts", loan: "loans", asset: "assets" }[L.el.dataset.drag.split(":")[0]];
    S[key] = keepOrder(S[key], ids);
  }
  buzz("confirm");
  commit();
}
/* list with the items named by ids in that order, in the places those items held (the others stay where they are) */
function keepOrder(list, ids) {
  const set = new Set(ids),
    q = ids.map(id => list.find(x => x.id === id)).filter(Boolean);
  let k = 0;
  return list.map(x => (set.has(x.id) && q[k] ? q[k++] : x));
}
function dragMove(x, y) {
  const L = LP;
  L.ghost.style.left = x - L.dx + "px";
  L.ghost.style.top = y - L.dy + "px";
  /* near an edge the page scrolls along; for the ring only while part of it is still off-screen that way, so a ring
     that fits never creeps under the finger. The top edge is below what a screen keeps pinned there (Settings' bar
     and section heading: the room scroll-padding-top keeps, histPinSet), so a ring hidden under it scrolls too */
  const rb = L.ring && L.ring.getBoundingClientRect(),
    pinned = parseFloat(document.documentElement.style.scrollPaddingTop) || 0,
    low = innerHeight - (document.body.classList.contains("hasnav") ? 150 : 70),
    sheet = L.grid && L.grid.closest(".p"); // Inside More's grid: the sheet scrolls, not the page behind it
  if (sheet) {
    const r = sheet.getBoundingClientRect();
    if (y < r.top + 70) sheet.scrollTop -= 10;
    else if (y > r.bottom - 70) sheet.scrollTop += 10;
  } else if (y < pinned + 70 && (!rb || rb.top < pinned)) scrollBy(0, -10);
  else if (y > low && (!rb || rb.bottom > low)) scrollBy(0, 10);
  if (L.kind === "chip") {
    /* Home's balance chips: sideways, the strip scrolling along near its ends */
    L.ghost.style.top = L.el.getBoundingClientRect().top + "px";
    const strip = L.el.parentNode,
      sr = strip.getBoundingClientRect();
    if (x < sr.left + 32) strip.scrollLeft -= 8;
    else if (x > sr.right - 32) strip.scrollLeft += 8;
    /* once the held chip's leading edge (not the finger) passes the middle of the chip beside it, it takes that
       chip's place, with one tick per switch; wherever the finger holds it, a wide chip needs no longer drag */
    const gl = x - L.dx,
      gr = gl + L.w,
      side = el => (el && el.matches(".acc[data-v]") ? el : null),
      mid = el => {
        const r = el.getBoundingClientRect();
        return r.left + r.width / 2;
      },
      next = side(L.el.nextElementSibling),
      prev = side(L.el.previousElementSibling);
    if (next && gr > mid(next)) {
      next.after(L.el);
      L.moved = true;
      buzz("tick");
    } else if (prev && gl < mid(prev)) {
      prev.before(L.el);
      L.moved = true;
      buzz("tick");
    }
    return;
  }
  if (L.kind === "move") {
    const hit = document.elementFromPoint(x, y),
      z = /** @type {HTMLElement} */ (hit && hit.closest(".dropbox")),
      ok = !!z && !!L.to && z.dataset.zone === L.to;
    if (ok !== !!L.over || (ok && L.overEl !== z)) {
      document.querySelectorAll(".dropover").forEach(e => e.classList.remove("dropover"));
      if (ok) z.classList.add("dropover");
    }
    L.over = ok;
    L.overEl = ok ? z : null;
    /* over another row of the same list: the held row takes its place (above it in its top half, below in its bottom) */
    const t = !ok && hit && hit.closest(".tx[data-drag]");
    if (t && t !== L.el && t.parentNode === L.el.parentNode) {
      const r = t.getBoundingClientRect(),
        above = y < r.top + r.height / 2;
      if (above ? t.previousElementSibling !== L.el : t.nextElementSibling !== L.el) {
        if (above) t.before(L.el);
        else t.after(L.el);
        L.moved = true;
        buzz("tick");
      }
    }
    return;
  }
  if (L.ring) {
    ringDragTo(L, x, y);
    return;
  }
  const hit = document.elementFromPoint(x, y),
    t = hit && hit.closest(".tile");
  if (!t || t === L.el || t.parentNode !== L.grid) return;
  const tiles = [...L.grid.querySelectorAll(".tile")];
  if (tiles.indexOf(L.el) < tiles.indexOf(t)) t.after(L.el);
  else t.before(L.el);
  buzz("tick");
}
/* Settings ring: the lifted tile's slot follows the angle of its centre around the ring, so there is no dead zone
   between slots; it changes only once the tile is well into the next slot (no flicker on a border), and the tiles
   in between shift the shorter way round the circle, like beads on a string, never the long way across the top */
function ringDragTo(L, x, y) {
  const lay = RE.L,
    n = RE.order.length,
    rr = L.ring.getBoundingClientRect(),
    gx = x - L.dx + L.w / 2 - rr.left - lay.cx,
    gy = y - L.dy + L.h / 2 - rr.top - lay.cy;
  if (n < 2 || Math.hypot(gx, gy) < lay.u * 0.6) return; // over the middle of the donut: stay where it is
  const id = L.el.dataset.v,
    cur = RE.order.indexOf(id),
    circ = d => d - Math.round(d / n) * n, // signed distance around the ring, in slots
    a = Math.atan2(gy, gx) / TAU + 1 / 4, // the tile's angle, as a slot's `at` (ringLayout)
    turn = d => d - Math.round(d), // the shorter way round, as a part of the circle
    off = turn(a - lay.slots[cur].at),
    side = Math.sign(off),
    next = lay.slots[(cur + side + n) % n].at, // the slot on that side, and how far off it is
    gap = ((((next - lay.slots[cur].at) * side) % 1) + 1) % 1;
  if (!side || Math.abs(off) < 0.65 * gap) return;
  let k = cur;
  lay.slots.forEach((s, i) => {
    if (circDist(a, s.at) < circDist(a, lay.slots[k].at)) k = i;
  });
  const step = Math.sign(circ(k - cur));
  if (!step) return;
  for (let i = cur; i !== k; i = (i + step + n) % n) RE.order[i] = RE.order[(i + step + n) % n];
  RE.order[k] = id;
  L.ring.querySelectorAll(".tile").forEach(b => {
    const s = lay.slots[RE.order.indexOf(b.dataset.v)];
    b.style.left = s.x - lay.u / 2 + "px";
    b.style.top = s.y - lay.u / 2 + "px";
  });
  buzz("tick");
}
function dragEnd() {
  const L = LP;
  if (L.ring) {
    /* saved at once; the lifted tile glides into its slot, then the page redraws */
    keepTiles("out", RE.order);
    save();
    const lay = RE.L,
      rr = L.ring.getBoundingClientRect(),
      s = lay.slots[RE.order.indexOf(L.el.dataset.v)];
    ringSettling = true;
    L.ghost.classList.add("settle");
    L.ghost.style.left = rr.left + s.x - lay.u / 2 + "px";
    L.ghost.style.top = rr.top + s.y - lay.u / 2 + "px";
    setTimeout(() => {
      ringSettling = false;
      L.ghost.remove();
      L.el.classList.remove("placeholder");
      commit();
    }, 200);
    return;
  }
  L.ghost.remove();
  L.el.classList.remove("placeholder");
  keepTiles(
    L.grid.dataset.kind,
    [...L.grid.querySelectorAll(".tile")].map(b => b.dataset.v),
    L.el.dataset.v
  );
  commit();
}
/* Settings → Feel → Strength slider: press or drag to the nearest of its 5 stops; every stop crossed plays its level */
let MS = null;
function msLevel(el, x) {
  const r = el.getBoundingClientRect();
  return Math.round(Math.min(1, Math.max(0, (x - r.left - 2) / (r.width - 4))) * 4) + 1;
}
document.addEventListener(
  "pointerdown",
  /** @param {PointerEvent & {target: HTMLElement}} e */ e => {
    const el = e.target.closest && e.target.closest(".mslider");
    if (!el || el.classList.contains("off")) return;
    MS = { el, id: e.pointerId };
    try {
      el.setPointerCapture(e.pointerId);
    } catch (x) {}
    el.classList.add("drag");
    setHapticLevel(msLevel(el, e.clientX), true); // the level under the finger, felt at once
  }
);
document.addEventListener("pointermove", e => {
  if (MS && e.pointerId === MS.id) setHapticLevel(msLevel(MS.el, e.clientX));
});
const msEnd = e => {
  if (!MS || e.pointerId !== MS.id) return;
  MS.el.classList.remove("drag");
  MS = null;
};
document.addEventListener("pointerup", msEnd);
document.addEventListener("pointercancel", msEnd);
/* A sheet closes with a swipe down, as Android's bottom sheets do: it follows the finger from its handle and title,
   or from its body when that (and whatever scrolls under the finger) is at the top, so the content's own scroll comes
   first. Let go past a third of its height or with a flick down, it slides away and closes as ✕ does; otherwise it
   springs back. Only a sheet showing its handle moves (not the centred dialog from 840px, not a phone held sideways),
   only the top one, never while its calculator keypad is open or another press is under way; sideways is not a swipe
   down (the hint's fill swipe). Touch only: Back, ✕ and TalkBack stay the ways that don't need it. */
let SD = /** @type {any} */ (null),
  sheetLeaving = null; // the sheet sliding away: a touch on it doesn't catch it again
function sheetDragStart(x, y, target) {
  SD = null;
  if ($("#pop").innerHTML) return;
  const layer = $("#sheet2").innerHTML ? $("#sheet2") : $("#sheet").innerHTML ? $("#sheet") : null,
    p = layer && /** @type {HTMLElement} */ (layer.querySelector(".p")),
    handle = p && p.querySelector(".handle");
  if (!p || p === sheetLeaving || !p.contains(target) || !handle || getComputedStyle(handle).display === "none") return;
  if (CALC && CALC.inp && p.contains(CALC.inp)) return; // the keypad is open: Back closes it first, then the sheet
  if (!target.closest(".handle, .h"))
    for (let el = target; el && el !== layer; el = el.parentElement) if (el.scrollTop > 0) return;
  const scrim = /** @type {HTMLElement} */ (p.parentElement),
    a = (getComputedStyle(scrim).backgroundColor.match(/[\d.]+/g) || []).map(Number);
  SD = { layer, p, scrim, rgb: a.slice(0, 3).join(","), alpha: a.length > 3 ? a[3] : 1, x, y, dy: 0, on: false };
  SD.pts = [[y, Date.now()]];
}
function sheetDragMove(x, y, ev) {
  if (!SD) return;
  const dx = x - SD.x,
    dy = y - SD.y;
  if (!SD.on) {
    /* undecided: up is the content's scroll, sideways another gesture; down wins once past the touch slop */
    if (dy < -10 || (Math.abs(dx) > 10 && Math.abs(dx) > dy)) {
      SD = null;
      return;
    }
    if (dy > 0 && dy >= Math.abs(dx) && ev.cancelable) ev.preventDefault(); // no scroll starts under it
    if (dy <= 10) return;
    /* a hold already did its thing (a type or colour's Remove dialog is up), or another drag is under way */
    if ($("#pop").innerHTML || swallowClick || (LP && LP.active)) {
      SD = null;
      return;
    }
    pressOff(true);
    SD.on = true;
    SD.h = SD.p.offsetHeight;
    SD.p.style.transition = SD.scrim.style.transition = "none";
  }
  if (ev.cancelable) ev.preventDefault();
  SD.dy = Math.max(0, dy);
  SD.p.style.transform = "translateY(" + SD.dy + "px)";
  SD.scrim.style.backgroundColor = "rgba(" + SD.rgb + "," + SD.alpha * (1 - Math.min(1, SD.dy / SD.h)) + ")";
  const now = Date.now();
  SD.pts.push([y, now]);
  while (SD.pts.length > 2 && now - SD.pts[0][1] > 100) SD.pts.shift(); // the speed of the last 100ms
}
function sheetDragEnd(cancel) {
  const D = SD;
  SD = null;
  if (!D || !D.on) return; // (no click to swallow: a finger moved this far never makes one)
  const now = Date.now();
  D.pts.push([D.pts[D.pts.length - 1][0], now]); // held still before letting go: no flick
  while (D.pts.length > 2 && now - D.pts[0][1] > 100) D.pts.shift();
  const [y0, t0] = D.pts[0],
    [y1, t1] = D.pts[D.pts.length - 1],
    v = t1 > t0 ? (y1 - y0) / (t1 - t0) : 0; // px per ms, down; Material's flick is 500dp a second
  /* as Android's: a flick down closes it, a flick back up keeps it, whatever the distance */
  const close = !cancel && v > -0.5 && (D.dy > D.h / 3 || v >= 0.5);
  const quick = matchMedia("(prefers-reduced-motion: reduce)").matches;
  D.p.style.transition = "transform 0.2s cubic-bezier(" + (close ? "0.3, 0, 1, 1" : "0.2, 0, 0, 1") + ")";
  D.scrim.style.transition = "background-color 0.2s";
  if (!close) {
    D.p.style.transform = D.scrim.style.backgroundColor = "";
    setTimeout(() => (D.p.style.transition = D.scrim.style.transition = ""), 220);
    return;
  }
  D.p.style.transform = "translateY(100%)";
  D.scrim.style.backgroundColor = "rgba(" + D.rgb + ",0)";
  sheetLeaving = D.p;
  setTimeout(
    () => {
      if (sheetLeaving === D.p) sheetLeaving = null;
      if (!D.p.isConnected) return; // closed some other way meanwhile
      if (D.layer.id === "sheet2") closeSheet2();
      else closeSheet();
    },
    quick ? 0 : 200
  );
}
let lastTouch = 0;
const fromTouch = () => Date.now() - lastTouch < 800;
/* pressed look: on at touch-down, off at release (kept ~90ms so a quick tap is still seen), off at once if the finger scrolls */
let PRESS = null,
  pressAt = 0,
  pressXY = null;
function pressOn(t, x, y) {
  pressOff(true);
  const b = t && t.closest && t.closest("button");
  if (!b || b.disabled) return;
  PRESS = b;
  if (b.closest(".calc")) buzz("key"); // keypad keys click on touch-down, like the phone's keyboard
  pressAt = Date.now();
  pressXY = [x, y];
  b.classList.add("pressed");
}
function pressOff(now) {
  const b = PRESS;
  if (!b) return;
  PRESS = null;
  const w = now ? 0 : Math.max(0, 90 - (Date.now() - pressAt));
  if (w) setTimeout(() => b.classList.remove("pressed"), w);
  else b.classList.remove("pressed");
}
const pressMoved = (x, y) => {
  if (PRESS && pressXY && Math.hypot(x - pressXY[0], y - pressXY[1]) > 10) pressOff(true);
};
/* A swipe sideways over what takes it itself (css: touch-action pan-y) is claimed at its first move. Left to the web view
   it "coasts" for most of a second after a flick, though nothing moves, and the next tap only stops that: the first tap
   after a swipe over Home's ring did nothing (Android's web view; no browser on a computer does it) */
const SIDEWAYS = ".ring, .smchart:not(.smy), .cal, .mslider";
let SIDE = /** @type {any} */ (null); // where a finger came down on one of them
function sideways(x, y, e) {
  if (SIDE && e.cancelable && Math.abs(x - SIDE.x) > Math.abs(y - SIDE.y)) e.preventDefault();
}
document.addEventListener(
  "touchstart",
  e => {
    lastTouch = Date.now();
    if (e.touches.length === 1) pressOn(e.target, e.touches[0].clientX, e.touches[0].clientY);
    else pressOff(true);
    const f = e.touches[0],
      on = /** @type {Element} */ (e.target);
    SIDE = e.touches.length === 1 && on.closest(SIDEWAYS) ? { x: f.clientX, y: f.clientY } : null;
    if (e.touches.length === 1) {
      pressStart(e.touches[0].clientX, e.touches[0].clientY, e.target);
      sheetDragStart(e.touches[0].clientX, e.touches[0].clientY, e.target);
    } else {
      /* a second finger (a pinch) ends every swipe */
      sheetDragEnd(true);
      sw = null;
      smSw = null;
      if (LP && (LP.ghost || LP.kind === "range"))
        pressEnd(null, null, true); // a row in the air lands where it is, a range goes back
      else pressDrop();
    }
  },
  { passive: true }
);
document.addEventListener(
  "touchmove",
  e => {
    const t = e.touches[0];
    if (t) pressMoved(t.clientX, t.clientY);
    if (t) pressMove(t.clientX, t.clientY, e);
    if (t) sheetDragMove(t.clientX, t.clientY, e);
    if (t) sideways(t.clientX, t.clientY, e);
  },
  { passive: false }
);
document.addEventListener(
  "touchend",
  e => {
    lastTouch = Date.now();
    pressOff();
    const t = e.changedTouches[0];
    pressEnd(t ? t.clientX : null, t ? t.clientY : null);
    sheetDragEnd(false);
  },
  { passive: true }
);
document.addEventListener(
  "touchcancel",
  () => {
    pressOff(true);
    pressEnd(null, null, true);
    sheetDragEnd(true);
  },
  { passive: true }
);
document.addEventListener("mousedown", e => {
  if (e.button !== 0 || fromTouch()) return;
  pressOn(e.target, e.clientX, e.clientY);
  pressStart(e.clientX, e.clientY, e.target);
});
document.addEventListener("mousemove", e => {
  if (LP && !fromTouch()) pressMove(e.clientX, e.clientY, e);
});
document.addEventListener("mouseup", () => {
  if (!fromTouch()) {
    pressOff();
    pressEnd(null, null);
  }
});
document.addEventListener(
  "contextmenu",
  /** @param {MouseEvent & {target: HTMLElement}} e */ e => {
    if (e.target.closest(".tile,.tx,.dd,.chip,.dot,.calc,.amtwrap.calcing,.aorow.calcing")) e.preventDefault();
  }
);
