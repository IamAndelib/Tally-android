/*
 * ring.js — Home's category ring: tiles evenly spaced on a circle around a donut of the period's spending, with leader
 * lines from each slice to its category. Also drawn as the Settings preview, where tiles can be dragged between
 * slots.
 */
"use strict";

/* Where n tiles go around the donut: evenly spaced on a circle that hugs the donut.
   More categories → smaller tiles, so the circle stays round and there is never an empty slot.
   Slots come back clockwise, starting just left of 12 o'clock, each with its angle (`at`, a fraction of the circle from
   12 o'clock). One to four tiles sit in the corners instead, the third of three at the bottom middle. */
const RING_FEW = [[], [-1 / 8], [-1 / 8, 1 / 8], [-1 / 8, 1 / 8, 1 / 2], [-1 / 8, 1 / 8, 3 / 8, 5 / 8]];
/* distance from a tile centre to the donut edge, in tile sizes (smaller = bigger donut); checked against every n and width */
const DONUT_GAP = 0.64;
const TAU = 2 * Math.PI;
function ringLayout(n, W) {
  /* biggest tile (92px down to 34px) whose n copies fit around a circle through their centres, 4% apart */
  let u = 92;
  while (u > 34 && (TAU * (W - u)) / 2 / n < u * 0.96) u--;
  const r = (W - u) / 2,
    H = W,
    slots = [];
  for (let i = 0; i < n; i++) {
    const at = RING_FEW[n] ? RING_FEW[n][i] : (i - 0.5) / n,
      th = (at - 1 / 4) * TAU;
    slots.push({ x: W / 2 + r * Math.cos(th), y: H / 2 + r * Math.sin(th), at });
  }
  return { W, H, u, slots, cx: W / 2, cy: H / 2, D: Math.max(2 * (r - DONUT_GAP * u), 90) };
}
const circDist = (a, b) => {
  const x = (((a - b) % 1) + 1) % 1;
  return Math.min(x, 1 - x);
};
/* from one place on the circle to another the short way round, clockwise + (in turns) */
const signedTurn = (a, b) => ((((b - a + 0.5) % 1) + 1) % 1) - 0.5;
/* point of a slice [start,start+w) (fractions of the circle) nearest to angle a, kept a little inside the slice */
function nearestInSlice(a, start, w) {
  const e = Math.min(0.01, w / 2),
    rel = (((a - start) % 1) + 1) % 1;
  if (rel >= e && rel <= w - e) return a;
  return circDist(a, start + e) < circDist(a, start + w - e) ? start + e : start + w - e;
}
/* a slice's colour: its category's, More's, or the grey of the part without one (Charges, Extras) */
/* a part's share of a sum as the ring says it: never 0% for something */
const shareText = (v, sum) => percent(Math.max(1, Math.round((v / sum) * 100)));
const sliceCol = id => (id === CHARGES || id === EXTRAS ? CHARGES_C : id === MORE ? MORE_C : cat(id).c);
let RE = null; /* the Settings preview's layout + order while it is on screen */
let HOME_RING = null; /* what Home's ring was last drawn from, to draw it again smaller (fitChargeLabel) */
/* what the middle of the Home donut shows (settings.donut, always one of these: migrate()); tapping the Settings
   donut steps through them in order */
const DONUT_MODES = ["out", "in", "both", "none"];
function cycleDonut() {
  S.settings.donut = DONUT_MODES[(DONUT_MODES.indexOf(S.settings.donut) + 1) % DONUT_MODES.length];
  save();
  render();
}
/* how wide a ring label is at label size f (as --f writes it), in the labels' font: measured on a canvas, so drawing
   the ring lays nothing out */
let RING_TEXT = null;
function ringTextW(s, f, bold) {
  if (!RING_TEXT) RING_TEXT = { g: document.createElement("canvas").getContext("2d"), family: "" };
  if (!RING_TEXT.family) RING_TEXT.family = getComputedStyle(document.body).fontFamily;
  RING_TEXT.g.font = (bold ? "700 " : "") + f.toFixed(1) + "px " + RING_TEXT.family;
  return RING_TEXT.g.measureText(s).width;
}
/* a name's width on its tile: as measured, or the line's whole width (.rt .cn: 92% of the tile) for one too long for
   it, which ends in "…" (docs/decisions.md, 2026-12-18; the tile's label still says it all) */
const ringNameW = (c, f, u) => Math.min(ringTextW(catName(c), f), u * 0.92);
/* whether every tile's name fits (docs/decisions.md, 2026-12-18: on every tile or on none): it and the % under it
   (Home) clear of the next tile's icon, name and %, by a pixel across; a line that only reaches into a corner of the
   icon's box is clear of it too, as the icon is a circle. Laid out as .rt does it: the icon (d) 4px from the top, then
   2px apart the name's line (1.3) and the %'s (1.1), each centred (ringLabels). names false: the same for a ring of icons and their % alone. */
function ringLabels(L, cats, d, f, share, names) {
  const { u, slots } = L,
    rect = (x, w, t, h) => ({ l: x - w / 2, r: x + w / 2, t, b: t + h });
  return cats.map((c, i) => {
    const { x, y } = slots[i],
      t = y - u / 2 + 6 + d, // the name's line
      p = share(c),
      lines = names ? [rect(x, ringNameW(c, f, u), t, 1.3 * f)] : [];
    if (p) lines.push(rect(x, ringTextW(p, f, true), names ? t + 1.3 * f + 2 : t, 1.1 * f));
    return { icon: rect(x, d, y - u / 2 + 4, d), lines };
  });
}
function ringNamesFit(L, cats, d, f, share, names = true) {
  const n = cats.length,
    tiles = ringLabels(L, cats, d, f, share, names);
  const meet = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > -1 && Math.min(a.b, b.b) > Math.max(a.t, b.t),
    /* the icon's box, and within a pixel of the circle in it: the line's nearest point to its centre */
    onIcon = (l, c) => {
      const x = (c.l + c.r) / 2,
        y = (c.t + c.b) / 2;
      return (
        meet(l, c) && Math.hypot(Math.max(l.l - x, 0, x - l.r), Math.max(l.t - y, 0, y - l.b)) < (c.r - c.l) / 2 + 1
      );
    },
    clear = (a, b) => a.lines.every(l => !onIcon(l, b.icon) && b.lines.every(m => !meet(l, m)));
  return n < 2 || tiles.every((a, i) => clear(a, tiles[(i + 1) % n]) && clear(tiles[(i + 1) % n], a));
}
/* o: mode "home" (the ring itself, with the period's sums by category in o.by and their total in o.sum) or "edit" (the
   Settings preview), or "pick" (a picture of it, o.w wide, for the first use: nothing to tap, not read out); o.kind:
   "out" (spending) or "in" */
function ringHTML(cats, o) {
  const home = o.mode === "home",
    pick = o.mode === "pick",
    inc = o.kind === "in",
    W = Math.max(240, o.w || RINGW || $("#app").clientWidth - 24),
    L = ringLayout(Math.max(cats.length, 1), W);
  const { u, D, cx, cy, H } = L,
    rows = home ? 1.3 + 1.1 : 1.3, // line heights under the icon: the name, and on Home its % (see .rt .cn / .cp)
    /* label size: from the tile size and following the phone's text size like the rest; 10px at least, 9px in a full
       ring (more than 16 categories) */
    f = Math.max(
      cats.length > 16 ? 9 : 10,
      Math.min(12, u * 0.13) * ((parseFloat(document.documentElement.style.fontSize) || 16) / 16)
    ),
    /* the icon gives up a little room (down to 42% of the tile) so the lines fit under it; if they still don't, the
       names are left out (the button's label still names each) */
    /* room under the icon: within the tile, and within the distance to its neighbour (closer than a tile in a full
       ring), so nothing reaches the next icon */
    pitch = L.slots.length > 1 ? Math.hypot(L.slots[1].x - L.slots[0].x, L.slots[1].y - L.slots[0].y) : u,
    room = Math.min(u, pitch - 2) - 4 - f * rows,
    d0 = Math.round(u * (u < 70 ? 0.5 : 0.56)),
    dfit = Math.round(Math.max(u * 0.42, Math.min(d0, room))),
    /* and across: every name clear of the next tile, or no name on the whole ring */
    share = c => {
      const v = home ? o.by[c.id] || 0 : 0;
      return v ? shareText(v, o.sum) : "";
    },
    dmin = Math.ceil(u * 0.42);
  /* before the names are left out, the icons give up more room, a pixel at a time down to dmin, until every name and
     % is clear of its neighbours: a % touching the next icon by a pixel hid every name (issue #85) */
  let dn = room >= dfit - 1 ? dfit : 0;
  while (dn && !ringNamesFit(L, cats, dn, f, share)) dn = dn > dmin ? dn - 1 : 0;
  const names = dn > 0;
  /* no name: only the % on Home, which still has to fit, clear of the next icon on the diagonal too (a small ring on a
     phone held sideways): the name's line less a little, then a pixel or two off the icons where one still touches */
  let d = names ? dn : Math.round(Math.max(u * 0.42, Math.min(d0, room + (home ? 1 * f : f * rows))));
  while (home && !names && d > u * 0.36 && !ringNamesFit(L, cats, d, f, share, false)) d--;
  const pos = cats.map((c, i) => {
    const s = L.slots[i];
    return {
      c,
      x: s.x,
      top: s.y - u / 2,
      ix: s.x,
      iy: s.y - u / 2 + 4 + d / 2,
      ang: (((Math.atan2(s.y - cy, s.x - cx) / TAU + 0.25) % 1) + 1) % 1,
    };
  });
  /* the tile an entry just saved counts in: its category's, or More */
  const popped = FX.cat && moreCats(o.kind).some(c => c.id === FX.cat) ? MORE : FX.cat;
  const tile = p => {
    const v = share(p.c),
      more = p.c.id === MORE;
    return (
      (pick ? "<span" : "<button") +
      ' class="cat rt' +
      (home ? (popped === p.c.id ? " saved" : "") : pick ? "" : " tile") +
      '" style="left:' +
      (p.x - u / 2).toFixed(1) +
      "px;top:" +
      p.top.toFixed(1) +
      "px;width:" +
      u.toFixed(1) +
      "px;height:" +
      u.toFixed(1) +
      "px;--d:" +
      d +
      "px;--f:" +
      f.toFixed(1) +
      'px"' +
      (pick
        ? ""
        : ' data-act="' + (home ? (more ? "add-more" : "add-cat") : "cat-edit") + '" data-v="' + esc(p.c.id) + '"') +
      (home
        ? ' aria-label="' +
          (more
            ? v
              ? TH(inc ? "ring.addMoreShareIn" : "ring.addMoreShare", { share: v })
              : TH(inc ? "ring.addMoreIn" : "ring.addMore")
            : v
              ? TH(inc ? "ring.addShareIn" : "ring.addShare", { cat: catName(p.c), share: v })
              : TH(inc ? "ring.addIn" : "ring.add", { cat: catName(p.c) })) +
          '"'
        : more
          ? moreSays(o.kind)
          : pick
            ? ""
            : ' aria-label="' + esc(catName(p.c)) + '"') +
      ">" +
      emblem(p.c, "ci") +
      (names
        ? '<span class="cn" dir="auto"' +
          /* cut to "…" on purpose: fitFigures leaves it be */
          (ringTextW(catName(p.c), f) > u * 0.92 - 1 ? " data-cut" : "") +
          ">" +
          esc(catName(p.c)) +
          "</span>"
        : "") +
      (home
        ? '<span class="cp" style="color:' +
          inkOn(p.c.c) + // the category's colour, readable on the surface
          '">' +
          esc(v) +
          "</span>"
        : "") +
      (pick ? "</span>" : "</button>")
    );
  };
  /* the period's charges outside purchases (docs/specs/charges.md, Home), or on Received its extras: a grey slice after
     the categories', true to size, and a label in the ring's top right corner (or on a line of its own: fitChargeLabel) */
  const grey = inc ? EXTRAS : CHARGES,
    chg = home && o.sum > 0 ? rnd(o.by[grey] || 0) : 0;
  if (home) HOME_RING = [cats, o];
  const R = 40,
    C = 2 * Math.PI * R,
    Rout = (D / 2) * 0.92; /* stroke outer edge: (40+6)/50 of the radius */
  let segs = "",
    lines = "",
    rot = -90;
  if (home && o.sum > 0) {
    /* slices follow the tiles clockwise (not size), so leader lines never cross */
    const posOf = id => pos.find(p => p.c.id === id);
    const ent = Object.entries(o.by)
      .filter(([, v]) => v > 0)
      .map(([id, v]) => ({ id, v, w: v / o.sum, p: posOf(id), start: 0, at: 0, d: 0, way: undefined }))
      /* a hidden category (no tile) after the tiles' slices, and the grey one last of all */
      .sort((a, b) => (a.p ? a.p.ang : a.id === grey ? 3 : 2) - (b.p ? b.p.ang : b.id === grey ? 3 : 2));
    let off = 0;
    ent.forEach(s => {
      s.start = off;
      off += s.w;
    });
    /* turn the whole donut so each slice sits as close as possible to its category, and never let two lines cross */
    const linked = ent.filter(s => s.p);
    let phi = 0,
      bestCost = Infinity;
    for (let k = 0; k < 360; k++) {
      const ph = k / 360;
      let cost = 0;
      const turn = linked.map(s => {
        const by = signedTurn(s.p.ang, nearestInSlice(s.p.ang, s.start + ph, s.w));
        cost += by * by;
        return by;
      });
      /* two lines cross when their ends on the donut are not in their tiles' order */
      for (let i = 0; i < linked.length; i++)
        for (let j = i + 1; j < linked.length; j++) {
          const t = linked[j].p.ang - linked[i].p.ang + turn[j] - turn[i];
          if (t < 0 || t > 1) cost += 10;
        }
      if (cost < bestCost - 1e-12) {
        bestCost = cost;
        phi = ph;
      }
    }
    rot = phi * 360 - 90;
    /* every name and % on the ring, with 2px of air: a line stops before the first it would cross */
    const words = ringLabels(L, cats, d, f, share, names).flatMap(t =>
      t.lines.map(l => ({ l: l.l - 2, r: l.r + 2, t: l.t - 2, b: l.b + 2 }))
    );
    const gap = ent.length > 1 ? 1.4 : 0;
    /* where each line meets its slice (at), and how far round that is from its tile (d, + clockwise) */
    linked.forEach(s => {
      s.at = nearestInSlice(s.p.ang, s.start + phi, Math.max(s.w - gap / C, 0.001));
      s.d = signedTurn(s.p.ang, s.at);
    });
    /* a slice the tile can't see past the donut's edge: a straight line would run under the donut and seem to belong to
       another slice, so it follows the edge from the slice to where the tile is in sight, outside the lines that end on
       its way (r: the radius it follows). */
    const route = s => {
      if (s.way !== undefined) return s.way; // worked out once
      s.way = null;
      const under = linked
          .filter(q => q !== s && q.d * s.d > 0 && ((s.at - q.at) * Math.sign(s.d) + 1) % 1 < Math.abs(s.d))
          .map(route)
          .filter(Boolean),
        r = Math.max(Rout, ...under.map(q => q.r)) + 2.5,
        see = Math.acos(Math.min(1, r / Math.hypot(s.p.ix - cx, s.p.iy - cy))) / TAU;
      /* turn: how far round it follows the edge; one in sight only steps out over the lines ending beside it */
      const turn = Math.max(0, Math.abs(s.d) - see);
      return (s.way = turn || under.length ? { r, turn } : null);
    };
    ent.forEach(s => {
      const len = s.w * C,
        l = Math.max(len - gap, 0.6);
      segs +=
        '<circle r="' +
        R +
        '" cx="50" cy="50" fill="none" stroke="' +
        sliceCol(s.id) +
        '" stroke-width="12" stroke-dasharray="' +
        l.toFixed(2) +
        " " +
        (C - l).toFixed(2) +
        '" stroke-dashoffset="' +
        (-s.start * C).toFixed(2) +
        '"/>';
      if (!s.p) return;
      const p = s.p,
        way = route(s),
        on = (a, r) => [cx + r * Math.cos(a * TAU - TAU / 4), cy + r * Math.sin(a * TAU - TAU / 4)],
        [x0, y0] = on(s.at, Rout),
        /* where its straight part starts: on the slice, or where the edge lets the tile be seen */
        [x1, y1] = way ? on(s.at - Math.sign(s.d) * way.turn, way.r) : [x0, y0];
      let x2, y2;
      const yb = p.top + u - 2;
      const kb = y1 > yb + 2 ? (yb - y1) / (p.iy - y1) : -1,
        xb = x1 + (p.ix - x1) * kb;
      if (kb > 0 && kb < 1 && Math.abs(xb - p.x) < u / 2 - 6) {
        x2 = xb;
        y2 = yb;
      } /* coming up from below: stop under the labels */
      else {
        const dx = p.ix - x1,
          dy = p.iy - y1,
          Ln = Math.hypot(dx, dy) || 1,
          rr = d / 2 + 3;
        x2 = p.ix - (dx / Ln) * rr;
        y2 = p.iy - (dy / Ln) * rr;
      }
      /* the first word the line meets (Liang–Barsky): it ends there */
      let k = 1;
      for (const w of words) {
        let lo = 0,
          hi = k;
        for (const [q, e] of [
          [x1 - x2, x1 - w.l],
          [x2 - x1, w.r - x1],
          [y1 - y2, y1 - w.t],
          [y2 - y1, w.b - y1],
        ]) {
          if (!q) {
            if (e < 0) hi = -1;
          } else if (q < 0) lo = Math.max(lo, e / q);
          else hi = Math.min(hi, e / q);
        }
        if (lo < hi) k = lo;
      }
      x2 = x1 + (x2 - x1) * k;
      y2 = y1 + (y2 - y1) * k;
      if (Math.hypot(x2 - x1, y2 - y1) < 4) return;
      const col = sliceCol(s.id);
      if (way)
        lines +=
          '<path d="M' +
          [x0, y0].map(n => n.toFixed(1)).join(" ") +
          "L" +
          on(s.at, way.r)
            .map(n => n.toFixed(1))
            .join(" ") +
          "A" +
          [way.r.toFixed(1), way.r.toFixed(1), 0, +(way.turn > 0.5), +(s.d < 0)].join(" ") +
          " " +
          [x1, y1].map(n => n.toFixed(1)).join(" ") +
          '" fill="none" stroke="' +
          col +
          '" stroke-width="1.25" stroke-opacity=".85" stroke-linecap="round"/>';
      lines +=
        '<line x1="' +
        x1.toFixed(1) +
        '" y1="' +
        y1.toFixed(1) +
        '" x2="' +
        x2.toFixed(1) +
        '" y2="' +
        y2.toFixed(1) +
        '" stroke="' +
        col +
        '" stroke-width="1.25" stroke-opacity=".85" stroke-linecap="round"/>' +
        '<circle cx="' +
        x0.toFixed(1) +
        '" cy="' +
        y0.toFixed(1) +
        '" r="2.2" fill="' +
        col +
        '"/>';
    });
  }
  const donut =
    '<svg viewBox="0 0 100 100" class="donut" aria-hidden="true"><circle r="34" cx="50" cy="50" style="fill:var(--surface)"/><g transform="rotate(' +
    rot.toFixed(2) +
    ' 50 50)"><circle r="' +
    R +
    '" cx="50" cy="50" fill="none" style="stroke:var(--surface-highest)" stroke-width="12"/>' +
    segs +
    "</g></svg>";
  const box =
    "left:" +
    (cx - D / 2).toFixed(1) +
    "px;top:" +
    (cy - D / 2).toFixed(1) +
    "px;width:" +
    D.toFixed(1) +
    "px;height:" +
    D.toFixed(1) +
    "px;--D:" +
    D.toFixed(1) +
    "px";
  /* amount font: as large as fits inside the hole (about 62% of the donut) */
  const fit = txt =>
    Math.max(11, Math.min(22, D * 0.11, (0.62 * D) / (Math.max(3, String(txt).length) * 0.6))).toFixed(1) + "px";
  let center;
  if (home) {
    const cs = viewCurs(),
      mode = S.settings.donut;
    /* what the middle shows (Settings: tap the donut): spent, received, both, or nothing; the ring itself never changes.
       On Received: what came in, unless it is nothing */
    const big = (n, cls, sign) =>
      '<div class="s' +
      (n ? cls : " zero") +
      '" style="font-size:' +
      fit(money(n, o.cur, true)) +
      '">' +
      (n && sign ? sign : "") +
      esc(money(n, o.cur, true)) +
      "</div>";
    let mid = "";
    const hint = '<div class="hint">' + TH("ring.tapCat") + "</div>";
    if (inc) mid = mode === "none" ? "" : o.got ? big(o.got, " in", "+") : hint;
    else if (mode === "out") mid = big(o.spent, "") + (!o.spent ? hint : "");
    else if (mode === "in") mid = big(o.got, " in", "+");
    else if (mode === "both")
      mid =
        (o.got ? '<div class="g">+' + esc(money(o.got, o.cur, true)) + "</div>" : "") +
        big(o.spent, "") +
        (!o.spent && !o.got ? hint : "");
    center =
      '<button class="dwrap" data-act="summary" aria-label="' +
      TH(
        inc
          ? chg > 0
            ? "ring.summaryInExtras"
            : "ring.summaryIn"
          : chg > 0
            ? o.got
              ? "ring.summaryChargesGot"
              : "ring.summaryCharges"
            : o.got
              ? "ring.summaryGot"
              : "ring.summary",
        {
          spent: money(o.spent, o.cur),
          got: money(o.got, o.cur),
          charges: money(chg, o.cur),
          extras: money(chg, o.cur),
        }
      ) +
      '" style="' +
      box +
      '">' +
      donut +
      '<div class="dcenter">' +
      mid +
      (cs.length > 1 ? '<span class="curbtn" data-act="cur-next" aria-hidden="true">' + esc(o.cur) + " ⇄</span>" : "") +
      "</div></button>" +
      /* the same switch for screen readers and keyboards, as a button of its own (not one inside the donut's) */
      (cs.length > 1
        ? '<button class="vh" data-act="cur-next">' +
          TH("ring.switchCur", { cur: o.cur, next: cs[(cs.indexOf(o.cur) + 1) % cs.length] }) +
          "</button>"
        : "");
  } else if (pick) {
    center =
      '<span class="dwrap" style="' +
      box +
      '">' +
      donut +
      '<span class="dcenter"><span class="dhole"></span><span class="dmode">' +
      esc(countText(cats.length)) +
      '</span><span class="hint">' +
      TH("first.onHome") +
      "</span></span></span>";
  } else {
    RE = { L, order: cats.map(c => c.id) };
    center =
      '<button class="dwrap" data-act="donut-mode" aria-label="' +
      TH("donut.label") +
      '" style="' +
      box +
      '">' +
      donut +
      '<div class="dcenter"><span class="dhole"></span><div class="dmode">' +
      TH("donut." + S.settings.donut) +
      '</div><div class="hint">' +
      TH("donut.tap") +
      "</div></div></button>";
  }
  return (
    '<div class="ring' +
    (home ? "" : " edit") +
    '"' +
    (home ? ' id="ring"' : "") +
    ' style="' +
    (pick ? "width:" + W.toFixed(1) + "px;margin:0 auto;" : "") +
    // centred in its pane (sideways phone: vertically too, the pane being the window's height)
    (home && RINGW
      ? "width:" +
        W.toFixed(1) +
        "px;margin:" +
        (document.body.classList.contains("land")
          ? "0 auto"
          : document.body.classList.contains("short") && chg <= 0 // the Charges label keeps its room
            ? "-4px auto 0"
            : "4px auto 0") +
        ";"
      : "") +
    "height:" +
    H.toFixed(1) +
    'px">' +
    '<svg class="leaders" width="' +
    W.toFixed(1) +
    '" height="' +
    H.toFixed(1) +
    '" viewBox="0 0 ' +
    W.toFixed(1) +
    " " +
    H.toFixed(1) +
    '" aria-hidden="true">' +
    lines +
    "</svg>" +
    center +
    pos.map(tile).join("") +
    /* not a button nor a tile: a grey dot, the word and the amount under it, the size of the tiles' names; TalkBack
       hears it in the donut's label */
    (chg > 0
      ? '<div class="rchg" aria-hidden="true" style="--f:' +
        f.toFixed(1) +
        'px"><i style="background:' +
        CHARGES_C +
        '"></i><span dir="auto">' +
        TH(inc ? "ring.extras" : "ring.charges") +
        "</span><b>" +
        esc(money(chg, o.cur, true)) +
        "</b></div>"
      : "") +
    "</div>"
  );
}
/* Home's Charges label (measured: fitFigures). The tiles leave the ring's top right corner free in most rings, but not
   all: with 4 to 7 tiles, or many on a phone held sideways, a large text size or a long word reaches the tile just
   right of 12 o'clock. Then the label takes a line of its own above the ring, right-aligned: the ring moves down by
   it (still 6px under the account chips). On a phone held sideways the ring stays centred in the window's height and
   the label sits in the room above it; where that room is too small, the ring is drawn again smaller by just what the
   label needs. It is never left out: the grey slice is never shown by its colour alone. */
function fitChargeLabel(root) {
  const lab = root.querySelector("#ring .rchg");
  if (!lab) return;
  const ring = lab.parentNode;
  lab.classList.remove("up");
  lab.style.top = "";
  if (ring.dataset.mt != null) ring.style.marginTop = ring.dataset.mt;
  const L = lab.getBoundingClientRect(),
    box = e => {
      const b = e.getBoundingClientRect();
      if (e.classList.contains("ci")) return b;
      const r = document.createRange(); // a name's or a %'s text, not its box
      r.selectNodeContents(e);
      const t = r.getBoundingClientRect();
      return { left: Math.max(b.left, t.left), right: Math.min(b.right, t.right), top: t.top, bottom: t.bottom };
    };
  const taken = [...ring.querySelectorAll(".rt .ci, .rt .cn, .rt .cp")].some(e => {
    if (!e.getClientRects().length || (!e.classList.contains("ci") && !e.textContent.trim())) return false;
    const b = box(e);
    return (
      Math.min(b.right, L.right + 2) > Math.max(b.left, L.left - 2) &&
      Math.min(b.bottom, L.bottom + 2) > Math.max(b.top, L.top - 2)
    );
  });
  if (!taken) return;
  const h = Math.ceil(L.height);
  if (document.body.classList.contains("land")) {
    const pane = ring.parentNode,
      room = ring.getBoundingClientRect().top - pane.getBoundingClientRect().top;
    /* once per render: the ring a little smaller, centred as before, with the room above it the label needs; never
       under 240px, so in a window too short for that (about 336px tall at the largest text) the label comes closer
       to the top than 6px (5px at 800×336) */
    if (room < h + 8 && !ring.dataset.cut && HOME_RING && RINGW) {
      RINGW = Math.max(240, RINGW - Math.ceil(2 * (h + 8 - room)));
      ring.outerHTML = ringHTML(HOME_RING[0], HOME_RING[1]);
      pane.querySelector("#ring").dataset.cut = "1";
      fitFigures(pane);
      return;
    }
  } else {
    if (ring.dataset.mt == null) ring.dataset.mt = ring.style.marginTop;
    ring.style.marginTop = parseFloat(getComputedStyle(ring).marginTop) + h + 4 + "px";
  }
  lab.classList.add("up");
  lab.style.top = -(h + 2) + "px";
}
