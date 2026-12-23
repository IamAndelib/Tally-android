// Categories: Hide and Delete. The category form ends in ✓ Save changes · Hide (tonal) · Delete (red outline). Hide
// moves a category to "Hidden · tap to bring back", listed under its own kind in Settings (spending under Spending
// categories, received under Received). Delete removes an unused category at once ("Deleted" · Undo); a used one asks
// "Delete Coffee?" with what it holds ("3 entries use it ($12.00 in all). Deleting them puts $12.00 back in Cash."), then
// Move its entries to… (a category picker of the same kind; balances stay) / Delete it and its 3 entries (balances go
// back, as History's Delete) / Cancel. Undo restores all of it. The last shown category of a kind can't be hidden or
// deleted. A deleted built-in stays deleted (settings.goneCats); the received Other takes the spending Other's emblem
// (once: settings.otherIcon).
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const J = JSON.stringify;
const x = (id, ts, date, type, amount, account, extra) => ({ id, ts, date, type, amount, account, note: "", ...extra });
const COFFEE = { id: "ccoffee", name: "Coffee", e: "☕", i: "local_cafe", c: "#a1887f", kind: "out", hidden: false };
/* today is Wed, Jun 17. Coffee holds three entries, all from Cash: $4.00, $3.50 with a $0.50 charge, and an archived
   $4.00 ($12.00 in all) */
const coffee = () => [
  x("k1", 100, "2026-06-15", "expense", 4, "c", { cat: "ccoffee" }),
  x("k2", 200, "2026-06-16", "expense", 3.5, "c", { cat: "ccoffee", feeId: "kc" }),
  x("kc", 201, "2026-06-16", "expense", 0.5, "c", { cat: "ccoffee", feeOf: "k2" }),
  x("k3", 300, "2026-06-10", "expense", 4, "c", { cat: "ccoffee", archived: true }),
];

(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "en-US" });
  await ctx.addInitScript(() => {
    window.Android = { getColors: () => null, setBars() {}, setWidget() {}, setReminders() {} };
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  const cl = s => String(s).replace(/⁠/g, "").replace(/\s+/g, " ").trim();
  const tap = async sel => {
    await page.click(sel);
    await page.waitForTimeout(320);
  };
  /* a notebook with Cash and Bank (USD) and Euro (EUR), the built-in categories with Coffee after the spending ones,
     and the entries given */
  const load = (txns, more) =>
    page.evaluate(
      ([txns, more, COFFEE]) => {
        closeSheet2();
        closeSheet();
        closePop();
        hideSnack();
        const o = blank();
        const cats = o.cats.slice();
        cats.splice(cats.map(c => c.kind === "out").lastIndexOf(true) + 1, 0, COFFEE);
        S = migrate({
          ...o,
          settings: { ...o.settings, cur: "USD", lastCheck: "2026-06-17", week: 1, clock: "24" },
          accounts: [
            { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 100, archived: false },
            { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 1000, archived: false },
            { id: "e", name: "Euro", type: "bank", currency: "EUR", opening: 500, archived: false },
          ],
          cats,
          txns,
          ...(more || {}),
        });
        RBC = LPC = null;
        histClear();
        commit();
        V.screen = "settings";
        V.open = "";
        render();
      },
      [txns, more || null, COFFEE]
    );
  const db = () =>
    page.evaluate(() =>
      JSON.parse(
        JSON.stringify({ txns: S.txns, cats: S.cats, bal: balances(), v: S.v, sheet: !!$("#sheet").innerHTML })
      )
    );
  const snackText = () => page.evaluate(() => $("#snack").textContent).then(cl);
  const undo = async () => {
    await tap('#snack [data-act="undo"]');
  };
  const form = async id => {
    await page.evaluate(id => catForm(id), id);
    await page.waitForTimeout(250);
  };
  /* the question a used category's Delete asks: title, text and its buttons (label, look) */
  const dialog = () =>
    page.evaluate(() => {
      const d = $("#pop .dialog");
      if (!d) return null;
      return {
        title: d.querySelector(".dlg-t").textContent,
        text: (d.querySelector(".dlg-x") || { textContent: "" }).textContent,
        btns: [...d.querySelectorAll(".btn")].map(b => [b.textContent, b.className.replace(/\bbtn\b/, "").trim()]),
      };
    });

  // 1. the form's foot: ✓ Save changes · Hide · Delete for an existing category; a new one has only Add category
  await load(coffee());
  await form("ccoffee");
  let foot = await page.evaluate(() =>
    [...document.querySelectorAll("#sheet .p .btn")].map(b => [b.dataset.act, b.textContent, b.className])
  );
  ok(J(foot.map(f => f[0])) === J(["cat-save", "cat-hide", "cat-del"]), "the foot: Save, Hide, Delete " + J(foot));
  ok(
    foot[0][1] === "Save changes" && (await page.evaluate(() => !!$('#sheet [data-act="cat-save"] svg'))),
    "✓ Save changes " + J(foot[0])
  );
  ok(foot[1][1] === "Hide" && /\btonal\b/.test(foot[1][2]), "Hide is tonal " + J(foot[1]));
  ok(foot[2][1] === "Delete" && /\bdanger\b/.test(foot[2][2]), "Delete is red " + J(foot[2]));
  await page.evaluate(() => catForm(null, "out"));
  await page.waitForTimeout(250);
  foot = await page.evaluate(() =>
    [...document.querySelectorAll("#sheet .p .btn")].map(b => [b.dataset.act, b.textContent])
  );
  ok(J(foot) === J([["cat-save", "Add category"]]), "a new category: Add category alone " + J(foot));

  // 2. b14: "{{name}} added" for a new one, "Saved" · Undo for a change, the empty name as an asset's
  await page.fill("#f-cname", "Tea");
  await tap('#sheet [data-act="cat-save"]');
  let d = await db();
  ok(
    d.cats.some(c => c.name === "Tea" && c.kind === "out"),
    "Tea added"
  );
  ok((await snackText()) === "Tea added", "snackbar “Tea added” " + J(await snackText()));
  await form("ccoffee");
  await page.fill("#f-cname", "Coffee & tea");
  await tap('#sheet [data-act="cat-save"]');
  ok((await snackText()) === "SavedUndo", "a change: “Saved” · Undo " + J(await snackText()));
  ok((await db()).cats.find(c => c.id === "ccoffee").name === "Coffee & tea", "the new name is kept");
  await undo();
  ok((await db()).cats.find(c => c.id === "ccoffee").name === "Coffee", "Undo gives the old name back");
  await form("ccoffee");
  await page.fill("#f-cname", "  ");
  await tap('#sheet [data-act="cat-save"]');
  ok((await snackText()) === "Give it a name", "an empty name: “Give it a name” " + J(await snackText()));
  await page.evaluate(() => closeSheet());

  // 3. Hide: under its own kind, "Hidden · tap to bring back"; Undo; bring back
  await load(coffee());
  await form("ccoffee");
  await tap('#sheet [data-act="cat-hide"]');
  d = await db();
  ok(d.cats.find(c => c.id === "ccoffee").hidden === true && !d.sheet, "Hide hides it and closes the form");
  ok((await snackText()) === "Coffee hiddenUndo", "snackbar “Coffee hidden” · Undo " + J(await snackText()));
  ok(J(d.txns) === J((await db()).txns) && d.txns.every(t => t.cat !== "x"), "its entries stay");
  await undo();
  ok((await db()).cats.find(c => c.id === "ccoffee").hidden === false, "Undo shows it again");
  await page.evaluate(() => {
    S.cats.find(c => c.id === "ccoffee").hidden = true;
    S.cats.find(c => c.id === "gift").hidden = true;
    commit();
  });
  const lists = await page.evaluate(() => {
    const secs = [...document.querySelectorAll("#app .sec")].map(s => s.textContent);
    const all = [...document.querySelectorAll('#app [data-act="cat-back"]')].map(b => b.dataset.v);
    const inHead = [...document.querySelectorAll("#app .sec")].find(s => /Received categories/.test(s.textContent));
    const after = el => !!(inHead.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
    const hints = [...document.querySelectorAll("#app p.hint")]
      .map(p => p.textContent)
      .filter(t => /bring back/.test(t));
    return {
      secs: secs.length,
      all,
      coffeeAfterIn: after($('#app [data-act="cat-back"][data-v="ccoffee"]')),
      giftAfterIn: after($('#app [data-act="cat-back"][data-v="gift"]')),
      hints,
    };
  });
  ok(
    lists.all.length === 2 && !lists.coffeeAfterIn && lists.giftAfterIn,
    "hidden spending under Spending categories, hidden received under Received " + J(lists)
  );
  ok(
    J(lists.hints) === J(["Hidden · tap to bring back", "Hidden · tap to bring back"]),
    "each list is “Hidden · tap to bring back” " + J(lists.hints)
  );
  await tap('#app [data-act="cat-back"][data-v="ccoffee"]');
  ok((await db()).cats.find(c => c.id === "ccoffee").hidden === false, "tapping it brings it back");

  // 4. the last shown category of a kind can't be hidden or deleted
  await load([]);
  await page.evaluate(() => {
    S.cats.forEach(c => c.kind === "in" && c.id !== "income" && (c.hidden = true));
    commit();
  });
  for (const act of ["cat-hide", "cat-del"]) {
    await form("income");
    await tap('#sheet [data-act="' + act + '"]');
    d = await db();
    ok(
      d.cats.find(c => c.id === "income").hidden === false &&
        (await snackText()) === "Keep at least one category on Home",
      act + " on the last received category: refused, and said why " + J(await snackText())
    );
  }
  await page.evaluate(() => closeSheet());
  /* the last one on Home counts, not the last one shown; one under More can go */
  await load([]);
  await page.evaluate(() => {
    setHome("in", ["income"]);
    commit();
  });
  for (const act of ["cat-hide", "cat-del"]) {
    await form("income");
    await tap('#sheet [data-act="' + act + '"]');
    d = await db();
    ok(
      d.cats.some(c => c.id === "income" && !c.hidden) && /on Home$/.test(await snackText()),
      act + " on the last one on Home, others under More: refused"
    );
  }
  await form("gift");
  await tap('#sheet [data-act="cat-hide"]');
  await tap('#app [data-act="cat-back"][data-v="gift"]');
  d = await db();
  ok(
    d.cats.some(c => c.id === "gift" && !c.hidden && c.home === false),
    "one under More hides, and comes back under More"
  );
  /* brought back while Home is full: under More */
  await load([]);
  await page.evaluate(() => {
    S.cats.find(c => c.id === "fun").hidden = true;
    for (let i = homeCats("out").length; i < 24; i++)
      S.cats.push({ id: "z" + i, name: "Z" + i, e: "", i: "label", c: "#2a78d6", kind: "out", hidden: false });
    commit();
  });
  await tap('#app [data-act="cat-back"][data-v="fun"]');
  d = await db();
  ok(
    d.cats.some(c => c.id === "fun" && !c.hidden && c.home === false),
    "brought back while 24 are on Home: under More"
  );

  // 5. an unused category deletes at once: "Deleted" · Undo, which puts it back in place
  await load([]);
  let before = await db();
  await form("ccoffee");
  await tap('#sheet [data-act="cat-del"]');
  d = await db();
  ok(!d.cats.some(c => c.id === "ccoffee") && !d.sheet, "unused Coffee deleted at once, the form closed");
  ok(!(await page.evaluate(() => !!$("#pop .dialog"))), "… without a question");
  ok((await snackText()) === "DeletedUndo", "snackbar “Deleted” · Undo " + J(await snackText()));
  /* the focus goes to a neighbouring tile, not to the page (TalkBack), and back to the tile on Undo */
  await page.waitForTimeout(300);
  const focused = () =>
    page.evaluate(() => {
      const a = document.activeElement;
      return a && a !== document.body ? (a.dataset.act || "") + ":" + (a.dataset.v || "") : "body";
    });
  let f = await focused();
  ok(/^cat-(edit|new):/.test(f) && f !== "cat-edit:ccoffee", "after Delete the focus is on the next category " + f);
  await undo();
  await page.waitForTimeout(300);
  f = await focused();
  ok(f === "cat-edit:ccoffee", "after Undo it is on the category again " + f);
  ok(J((await db()).cats) === J(before.cats), "Undo puts it back exactly: place, colour, emblem");
  /* a hidden one, and a built-in one */
  await page.evaluate(() => {
    S.cats.find(c => c.id === "ccoffee").hidden = true;
    commit();
  });
  before = await db();
  await form("ccoffee");
  await tap('#sheet [data-act="cat-del"]');
  ok(!(await db()).cats.some(c => c.id === "ccoffee"), "a hidden unused category deletes too");
  await undo();
  ok(J((await db()).cats) === J(before.cats), "… and Undo brings it back hidden, in place");
  await form("fun");
  await tap('#sheet [data-act="cat-del"]');
  d = await page.evaluate(() => ({ fun: S.cats.some(c => c.id === "fun"), gone: S.settings.goneCats }));
  ok(!d.fun && J(d.gone) === J(["fun"]), "a built-in category can be deleted, and is remembered as deleted " + J(d));
  await undo();
  d = await page.evaluate(() => ({ fun: S.cats.some(c => c.id === "fun"), gone: S.settings.goneCats }));
  ok(d.fun && d.gone === undefined, "Undo brings it back and forgets it was deleted " + J(d));
  await form("fun");
  await tap('#sheet [data-act="cat-del"]');
  /* a deleted built-in stays deleted across a restart and a backup round-trip; a save without the list (older
     versions) still gets missing built-ins back, as it always did */
  await page.reload();
  await page.waitForTimeout(300);
  d = await page.evaluate(() => ({ v: S.v, fun: S.cats.some(c => c.id === "fun"), gone: S.settings.goneCats }));
  ok(d.v === 8 && !d.fun && J(d.gone) === J(["fun"]), "after a restart (still data v8), Fun stays deleted " + J(d));
  await page.evaluate(() => restoreText(JSON.stringify(S)));
  await page.waitForTimeout(300);
  const newer = (await page.textContent("#pop")).includes("newer version");
  await tap("#pop .cd-keep");
  d = await page.evaluate(() => ({ fun: S.cats.some(c => c.id === "fun"), gone: S.settings.goneCats }));
  ok(!newer && !d.fun && J(d.gone) === J(["fun"]), "a backup restored: Fun stays deleted, nothing “newer” " + J(d));
  d = await page.evaluate(() => {
    const o = JSON.parse(JSON.stringify(S));
    delete o.settings.goneCats;
    const odd = JSON.parse(JSON.stringify(S));
    odd.settings.goneCats = ["fun", "fun", "ccoffee", 7, "groceries"];
    const m = migrate(odd);
    return {
      old: migrate(o).cats.some(c => c.id === "fun"),
      odd: m.settings.goneCats,
      groceries: m.cats.some(c => c.id === "groceries"),
    };
  });
  ok(d.old, "a save without the list gets Fun back, as before " + J(d));
  ok(
    J(d.odd) === J(["fun"]) && d.groceries,
    "the list keeps built-in ids once, and only ones missing from the list of categories " + J(d)
  );
  /* Delete all data: a fresh notebook, every built-in back */
  d = await page.evaluate(() => {
    wipeNow();
    return { fun: S.cats.some(c => c.id === "fun"), gone: S.settings.goneCats, icon: S.settings.otherIcon };
  });
  ok(
    d.fun && d.gone === undefined && d.icon === 1,
    "Delete all data: every built-in back in the fresh notebook " + J(d)
  );

  // 6. a used category asks: its entries, what deleting them does, three answers
  await load(coffee());
  await form("ccoffee");
  await tap('#sheet [data-act="cat-del"]');
  let q = await dialog();
  ok(q && q.title === "Delete Coffee?", "the question: “Delete Coffee?” " + J(q && q.title));
  ok(
    q && cl(q.text) === "3 entries use it ($12.00 in all). Deleting them puts $12.00 back in Cash.",
    "the entries (archived ones count, a purchase's charge is in its purchase) and the money " + J(q && q.text)
  );
  ok(
    q &&
      J(q.btns) ===
        J([
          ["Move its entries to…", "cd-keep"],
          ["Delete it and its 3 entries", "cd-destroy"],
          ["Cancel", "cd-out"],
        ]),
    "Move (green), Delete it and its 3 entries (red), Cancel " + J(q && q.btns)
  );
  await tap("#pop .cd-out");
  d = await db();
  ok(d.cats.some(c => c.id === "ccoffee") && d.txns.length === 4 && d.sheet, "Cancel changes nothing");
  /* the text in other cases */
  const ask = (txns, more) =>
    page
      .evaluate(
        async ([txns, more]) => {
          closePop();
          if (more) Object.assign(S.settings, more);
          S.txns = txns;
          commit();
          F = { id: txns.find(t => t.cat).cat };
          deleteCat();
          const d = $("#pop .dialog");
          return d
            ? [d.querySelector(".dlg-x").textContent, [...d.querySelectorAll(".btn")].map(b => b.textContent)]
            : null;
        },
        [txns, more]
      )
      .then(r => r && [cl(r[0]), r[1]]);
  let r = await ask([x("k1", 100, "2026-06-15", "expense", 4, "c", { cat: "ccoffee" })]);
  ok(
    r &&
      r[0] === "1 entry uses it ($4.00). Deleting it puts $4.00 back in Cash." &&
      r[1][0] === "Move its entry to…" &&
      r[1][1] === "Delete it and its 1 entry",
    "one entry " + J(r)
  );
  r = await ask([
    x("k1", 100, "2026-06-15", "expense", 4, "c", { cat: "ccoffee" }),
    x("k2", 100, "2026-06-15", "expense", 6, "b", { cat: "ccoffee" }),
  ]);
  ok(
    r && r[0] === "2 entries use it ($10.00 in all). Deleting them puts $10.00 back in their accounts.",
    "two accounts " + J(r)
  );
  r = await ask([
    x("k1", 100, "2026-06-15", "expense", 4, "c", { cat: "ccoffee" }),
    x("k2", 100, "2026-06-15", "expense", 6, "e", { cat: "ccoffee" }),
  ]);
  ok(r && r[0] === "2 entries use it. Deleting changes the account balances.", "two currencies: no total " + J(r));
  r = await ask([
    x("i1", 100, "2026-06-15", "income", 40, "b", { cat: "gift" }),
    x("i2", 100, "2026-06-16", "income", 10, "b", { cat: "gift" }),
  ]);
  ok(
    r && r[0] === "2 entries use it ($50.00 in all). Deleting them takes $50.00 out of Bank.",
    "a received category: the money comes out " + J(r)
  );
  r = await ask([x("k1", 100, "2026-06-15", "expense", 4, "c", { cat: "ccoffee" })], { hide: true });
  ok(r && r[0] === "1 entry uses it. Deleting changes the account balance.", "balances hidden: no figures " + J(r));
  await page.evaluate(() => {
    closePop();
    S.settings.hide = false;
    commit();
  });
  /* an entry that took its money from a balance fix gives it back to the fix: the balance stays */
  r = await ask([
    x("fx", 50, "2026-06-14", "adjust", -6, "c", { was: -10 }),
    x("k1", 100, "2026-06-13", "expense", 4, "c", { cat: "ccoffee", fromFix: "fx", fixAmt: 4 }),
  ]);
  ok(
    r && r[0] === "1 entry uses it ($4.00). The balance stays: the amount goes back into the fix.",
    "taken from a fix " + J(r)
  );
  await page.evaluate(() => closePop());

  // 7. Delete it and its entries: entries (with the charge) and the category go, the money goes back; Undo restores all
  await load(coffee(), { loans: [] });
  await page.evaluate(() => {
    HF.cat = "ccoffee"; // History filtered by it
    HF.kind = "out";
  });
  before = await db();
  await form("ccoffee");
  await tap('#sheet [data-act="cat-del"]');
  await tap("#pop .cd-destroy");
  d = await db();
  ok(!d.cats.some(c => c.id === "ccoffee") && d.txns.length === 0 && !d.sheet, "Coffee and its 4 rows deleted");
  ok(d.bal.c === 100 && before.bal.c === 88, "Cash gets its $12.00 back " + J([before.bal.c, d.bal.c]));
  ok(
    (await snackText()) === "Coffee and 3 entries deletedUndo",
    "snackbar “Coffee and 3 entries deleted” · Undo " + J(await snackText())
  );
  ok(await page.evaluate(() => HF.cat === ""), "History's filter on Coffee is dropped");
  await undo();
  d = await db();
  ok(
    J(d.txns) === J(before.txns) && J(d.cats) === J(before.cats) && J(d.bal) === J(before.bal),
    "Undo restores entries, links, category, balances"
  );
  /* with a fix link */
  await load([
    x("fx", 50, "2026-06-14", "adjust", -6, "c", { was: -10 }),
    x("k1", 100, "2026-06-13", "expense", 4, "c", { cat: "ccoffee", fromFix: "fx", fixAmt: 4 }),
  ]);
  before = await db();
  await form("ccoffee");
  await tap('#sheet [data-act="cat-del"]');
  await tap("#pop .cd-destroy");
  d = await db();
  ok(
    d.txns.length === 1 && d.txns[0].amount === -10 && d.bal.c === before.bal.c,
    "the fix gets back what the entry took " + J(d.txns)
  );
  await undo();
  ok(J((await db()).txns) === J(before.txns), "Undo restores the fix and its link");

  // 8. Move its entries to…: a picker of the same kind; the entries (and the charge) move, balances stay, it goes
  await load(coffee());
  before = await db();
  await form("ccoffee");
  await tap('#sheet [data-act="cat-del"]');
  await tap("#pop .cd-keep");
  const pick = await page.evaluate(() => {
    const d = $("#pop .dialog");
    return {
      title: d.querySelector(".dlg-t").textContent,
      text: d.querySelector(".dlg-x").textContent,
      tiles: [...d.querySelectorAll('[data-act="cat-mv"]')].map(b => b.dataset.v),
      ok: [...d.querySelectorAll(".dlg-act .btn")].map(b => [b.textContent, b.disabled]),
    };
  });
  const outShown = before.cats.filter(c => c.kind === "out" && !c.hidden && c.id !== "ccoffee").map(c => c.id);
  ok(pick.title === "Move 3 entries to" && pick.text === "Then Coffee is deleted.", "“Move 3 entries to” " + J(pick));
  ok(J(pick.tiles) === J(outShown), "the other spending categories to pick from " + J(pick.tiles));
  ok(
    J(pick.ok) ===
      J([
        ["Cancel", false],
        ["Move", true],
      ]),
    "Cancel · Move, Move off until one is picked " + J(pick.ok)
  );
  await tap('#pop [data-act="cat-mv"][data-v="food"]');
  ok(
    await page.evaluate(
      () =>
        $('#pop [data-act="cat-mv"][data-v="food"]').getAttribute("aria-pressed") === "true" &&
        !$('#pop [data-act="ask-ok"]').disabled
    ),
    "picked: marked, and Move on"
  );
  await tap('#pop [data-act="ask-ok"]');
  d = await db();
  ok(!d.cats.some(c => c.id === "ccoffee") && !d.sheet, "Coffee deleted");
  ok(
    d.txns.length === 4 && d.txns.every(t => t.cat === "food"),
    "its entries and the charge now in Eating out " + J(d.txns.map(t => t.cat))
  );
  ok(J(d.bal) === J(before.bal), "balances stay");
  ok(d.txns.find(t => t.id === "k3").archived === true, "the archived one stays archived");
  ok(
    (await snackText()) === "Coffee deleted · 3 entries movedUndo",
    "snackbar “Coffee deleted · 3 entries moved” · Undo " + J(await snackText())
  );
  await undo();
  d = await db();
  ok(J(d.txns) === J(before.txns) && J(d.cats) === J(before.cats), "Undo restores the entries' category and Coffee");

  // 9. only spending and received entries carry a category: transfers, loans and fixes never do, and a transfer's
  //    charge (stored in the old Fees) doesn't make Fees used
  const kinds = await page.evaluate(() => {
    const m = migrate({
      v: 7,
      settings: { cur: "USD" },
      accounts: [
        { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 100 },
        { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 100 },
      ],
      loans: [{ id: "L", kind: "lend", person: "Sam", account: "c", date: "2026-06-01", status: "open" }],
      txns: [
        {
          id: "t1",
          ts: 1,
          date: "2026-06-02",
          type: "transfer",
          amount: 5,
          account: "c",
          to: "b",
          cat: "food",
          feeId: "t2",
        },
        { id: "t2", ts: 2, date: "2026-06-02", type: "expense", amount: 1, account: "c", cat: "fees", feeOf: "t1" },
        { id: "t3", ts: 3, date: "2026-06-03", type: "adjust", amount: 2, account: "c", cat: "food" },
        {
          id: "t4",
          ts: 4,
          date: "2026-06-01",
          type: "loan",
          dir: "out",
          loan: "L",
          principal: true,
          amount: 9,
          account: "c",
          cat: "food",
        },
      ],
    });
    const keep = S;
    S = m;
    const used = catUsers("fees").length;
    S = keep;
    return {
      cats: m.txns.filter(t => t.type !== "expense" && t.type !== "income").map(t => t.cat),
      fees: m.cats.some(c => c.id === "fees"),
      used,
    };
  });
  ok(
    kinds.cats.every(c => c === undefined),
    "transfers, fixes and loan entries carry no category " + J(kinds)
  );
  ok(kinds.fees && kinds.used === 0, "a transfer's charge stored in Fees doesn't count as using it " + J(kinds));

  // 10. q13: the received Other takes the spending Other's emblem; an old notebook's untouched one moves to it
  const em = await page.evaluate(() => {
    const b = blank().cats.find(c => c.id === "otherin");
    const old = migrate({
      v: 8,
      settings: { cur: "USD" },
      cats: blank().cats.map(c =>
        c.id === "otherin" ? { ...c, i: "add_circle" } : c.id === "gift" ? { ...c, i: "add_circle" } : c
      ),
    });
    const mine = migrate({
      ...old,
      cats: old.cats.map(c => (c.id === "otherin" ? { ...c, i: "add_circle" } : c)),
    });
    return {
      fresh: b.i,
      out: blank().cats.find(c => c.id === "other").i,
      oldOther: old.cats.find(c => c.id === "otherin").i,
      oldGift: old.cats.find(c => c.id === "gift").i,
      mine: mine.cats.find(c => c.id === "otherin").i,
      marks: [b && blank().settings.otherIcon, old.settings.otherIcon, old.v],
    };
  });
  ok(
    em.fresh === em.out && em.fresh === "category",
    "a new notebook: received Other has the spending Other's emblem " + J(em)
  );
  ok(em.oldOther === "category", "a v8 notebook's received Other on the old add_circle moves to it " + J(em));
  ok(em.oldGift === "add_circle", "… but add_circle picked for another category stays " + J(em));
  ok(
    J(em.marks) === J([1, 1, 8]),
    "… once: marked done (settings.otherIcon), new notebooks too, data still v8 " + J(em)
  );
  ok(em.mine === "add_circle", "… so add_circle picked again later stays " + J(em));

  // 11. an entry form's draft whose category was deleted starts without one
  await load([]);
  const draftCat = await page.evaluate(() => {
    txSheet(null, "expense", null, { cat: "gone", account: "c", amt: "", note: "", payee: "", date: "", now: true });
    const c = F.cat;
    closeSheet();
    return c;
  });
  ok(draftCat === null, "a draft's deleted category isn't picked " + J(draftCat));

  ok(errors.length === 0, "no page errors " + J(errors));

  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exitCode = fails ? 1 : 0;
})().catch(e => {
  console.error(e);
  process.exit(1);
});
