// Rare paths found by reading the whole code: a new notebook after data that couldn't be read, hidden balances after
// leaving Tally, a second finger during a drag, a form open while a reminder is put off, Back from a loan's note, and
// figures at their edges.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const J = x => JSON.stringify(x);

(async () => {
  const browser = await chromium.launch(launchOptions),
    errors = [];
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "en-US", hasTouch: true });
  await ctx.addInitScript(() => {
    window.SENT = [];
    window.Android = {
      setBackupData: d => window.SENT.push(["data", d]),
      setBackup: c => window.SENT.push(["set", c]),
      pickBackupFolder() {},
      backupStatus: () => J2({ on: true, folder: "Files", usable: true, last: 5, error: "" }),
    };
    window.J2 = JSON.stringify;
  });
  /* each part on its own page: one that fails doesn't stop the others */
  const part = async (name, run) => {
    const page = await ctx.newPage();
    page.setDefaultTimeout(4000);
    page.on("pageerror", e => errors.push(e.message));
    try {
      await page.goto(appUrl);
      await page.evaluate(() => {
        const d = blank(),
          ago = n => addDays(today(), -n),
          x = (id, n, type, amount, account, o) => ({
            id,
            ts: Date.parse(ago(n) + "T10:00:00"),
            date: ago(n),
            type,
            amount,
            account,
            note: "",
            ...o,
          });
        window.fill = (o = {}) => {
          S = migrate({
            ...blank(),
            settings: { ...d.settings, cur: "USD", lastCheck: today(), backupAsk: today(), ...o.settings },
            accounts: [
              { id: "b", name: "Bank", type: "bank", currency: "USD", opening: 5000 },
              { id: "c", name: "Cash", type: "cash", currency: "USD", opening: 900 },
            ],
            loans: o.loans || [],
            assets: o.assets || [],
            txns: (o.txns || []).map(a => x(...a)),
          });
          commit();
        };
        window.ago = ago;
      });
      await run(page);
    } catch (e) {
      ok(false, name + ": " + e.message.split("\n")[0]);
    }
    await page.close();
  };

  await part("unreadable", async page => {
    const r = await page.evaluate(() => {
      unreadable = "{broken";
      S = blank();
      commit();
      const still = unreadable;
      SENT.length = 0;
      fill();
      S.settings.backup.on = true;
      syncBackup();
      commit();
      mirrorNow();
      const sent = SENT.filter(s => s[0] === "data").length,
        set = SENT.some(s => s[0] === "set" && JSON.parse(s[1]).on);
      wipeNow();
      return { still, sent, set, kept: localStorage.getItem(LS) };
    });
    ok(r.still === "{broken", "the stand-in alone leaves the text that couldn't be read where it is");
    ok(r.sent > 0 && r.set, "a new notebook begun after it is backed up in the same session: " + J([r.sent, r.set]));
    ok(!r.kept.includes("broken"), "Delete all data doesn't bring the unreadable text back: " + r.kept.slice(0, 20));
    const w = await page.evaluate(() => {
      unreadable = "{broken";
      S = blank();
      wipeNow();
      return localStorage.getItem(LS);
    });
    ok(!w.includes("broken"), "… nor when nothing had been added yet");
    /* the shell still runs an auto backup, which the blank stand-in knows nothing of */
    const on = await page.evaluate(() => {
      const last = () => JSON.parse(SENT.filter(x => x[0] === "set").pop()[1]).on,
        begin = () => {
          unreadable = "{broken";
          S = blank();
          SENT.length = 0;
        };
      begin();
      S.accounts.push({ id: "n", name: "New", type: "cash", currency: "USD", opening: 5 });
      commit();
      mirrorNow();
      const added = [last(), S.settings.backup.on, SENT.some(x => x[0] === "data" && x[1].includes('"New"'))];
      begin();
      wipeNow();
      syncBackup();
      const wiped = [last(), S.settings.backup.on];
      const was = Android.backupStatus;
      Android.backupStatus = () => J2({ on: false });
      begin();
      S.accounts.push({ id: "n", name: "New", type: "cash", currency: "USD", opening: 5 });
      commit();
      const off = [last(), S.settings.backup.on];
      Android.backupStatus = was;
      return { added, wiped, off };
    });
    ok(
      on.added.every(Boolean),
      "auto backup that was on stays on for the new notebook, which it follows: " + J(on.added)
    );
    ok(on.wiped.every(Boolean), "… and after Delete all data: " + J(on.wiped));
    ok(!on.off.some(Boolean), "one that was off stays off: " + J(on.off));
  });

  await part("hidden fix", async page => {
    const r = await page.evaluate(() => {
      fill({ settings: { hide: true }, txns: [["f", 1, "adjust", -20, "c"]] });
      SHOW_HIDDEN = true;
      render();
      adjSheet("f");
      const before = $("#adj-prev").textContent;
      hideAgain();
      return { before, after: $("#adj-prev").textContent };
    });
    ok(/900/.test(r.before) && !/900|880/.test(r.after), "Edit balance fix, left and back: no balance shows: " + J(r));
  });

  await part("second finger", async page => {
    const r = await page.evaluate(async () => {
      fill();
      V.screen = "assets";
      commit();
      const row = $('[data-src="acc"] [data-id], [data-src="acc"] .tx, [data-src="acc"] button'),
        b = row.getBoundingClientRect(),
        touch = (id, y) => new Touch({ identifier: id, target: row, clientX: b.left + 90, clientY: y }),
        send = (type, ts) =>
          row.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: ts, changedTouches: ts }));
      send("touchstart", [touch(1, b.top + 20)]);
      await new Promise(f => setTimeout(f, 700));
      const lifted = document.querySelectorAll(".ghost").length;
      send("touchstart", [touch(1, b.top + 20), touch(2, b.top + 200)]);
      send("touchend", []);
      return { lifted, left: document.querySelectorAll(".ghost,.placeholder,.dropok").length };
    });
    ok(r.lifted === 1 && r.left === 0, "a second finger while a row is lifted puts it back: " + J(r));
  });

  await part("due put off", async page => {
    const r = await page.evaluate(() => {
      fill({
        settings: { hide: true },
        loans: [{ id: "l", kind: "lend", person: "Sam", account: "b", date: ago(9), note: "", status: "open" }],
        txns: [["d", 9, "loan", 50, "b", { loan: "l", dir: "out", principal: true, due: ago(-1) }]],
      });
      loanOpen("l");
      loanDrawEdit("d");
      hideAgain();
      entry("d").due = ago(-8); // +1 week on the notification
      save();
      saveLoanDraw();
      return { due: entry("d").due, want: ago(-8) };
    });
    ok(r.due === r.want, "a due day put off while the entry's form is open stays put off: " + J(r));
  });

  await part("note and Back", async page => {
    for (const way of ["goBack()", "closeSheet()"]) {
      await page.evaluate(() => {
        fill({
          loans: [{ id: "l", kind: "lend", person: "Sam", account: "b", date: ago(9), note: "", status: "open" }],
          txns: [["d", 9, "loan", 50, "b", { loan: "l", dir: "out", principal: true }]],
        });
        loanOpen("l");
      });
      await page.waitForTimeout(400);
      await page.click("#l-note");
      await page.keyboard.type("for the trip");
      await page.evaluate(way);
      await page.waitForTimeout(100);
      const note = await page.evaluate(() => loan("l").note);
      ok(note === "for the trip", "a loan's note typed, then " + way + ": it is kept: " + J(note));
    }
  });

  await part("buy and sale deleted", async page => {
    const r = await page.evaluate(() =>
      [
        ["s", "p"],
        ["p", "s"],
      ].map(ids => {
        fill({
          assets: [{ id: "x", name: "Laptop", i: "devices", e: "", c: "#123456", currency: "USD", value: 500 }],
          txns: [
            [
              "p",
              9,
              "adjust",
              -1000,
              "b",
              { side: true, aname: "Laptop", asset: "x", start: true, past: true, worth: 1000 },
            ],
            ["s", 2, "adjust", 300, "b", { side: true, aname: "Laptop", asset: "x", worth: 300 }],
          ],
        });
        const from = S.txns.length;
        deleteEntries(ids);
        return [from, S.txns.length, S.assets.map(a => a.value)];
      })
    );
    ok(
      r.every(x => J(x) === J([2, 0, [800]])),
      "an asset whose worth was typed by hand stays when its buy and sale are deleted together: " + J(r)
    );
  });

  await part("payment", async page => {
    const r = await page.evaluate(() =>
      ["66.67", "66.68"].map(v => {
        fill({
          loans: [{ id: "l", kind: "lend", person: "Sam", account: "b", date: ago(9), note: "", status: "open" }],
          txns: [
            ["d", 9, "loan", 66.667, "b", { loan: "l", dir: "out", principal: true }],
            ["p", 3, "loan", 50, "b", { loan: "l", dir: "in" }],
          ],
        });
        loanOpen("l");
        loanDrawEdit("p");
        $("#ed-amt").value = v;
        saveLoanDraw();
        return entry("p").amount;
      })
    );
    ok(
      r[0] === 66.67 && r[1] === 50,
      "a payment edited to exactly what is shown as owed is taken, a cent more isn't: " + J(r)
    );
  });

  await part("charge alone", async page => {
    const r = await page.evaluate(() => {
      fill({ txns: [["f", 2, "expense", 5, "b", { cat: "charges" }]] });
      const list = S.txns.filter(t => HIST_MORE[0][1](t));
      return { listed: list.length, sums: JSON.stringify(histLines(list, "charges")) };
    });
    ok(r.listed === 1 && /5/.test(r.sums), "History's Charges: a charge on its own counts in the headings: " + J(r));
  });

  await part("zero", async page => {
    const r = await page.evaluate(() => {
      fill({ txns: [["z", 0, "expense", 0, "b", { cat: "food" }]] });
      summarySheet();
      return $("#sheet").textContent;
    });
    ok(!/NaN/.test(r), "Summary of nothing but a 0 entry has no NaN");
  });

  await part("inside More", async page => {
    const r = await page.evaluate(() => {
      fill();
      S.cats.forEach(c => c.kind === "in" && (c.hidden = true));
      commit();
      const id = S.cats.find(c => c.kind === "in").id;
      moreSheet("in");
      const el = document.createElement("button");
      const was = F.on.has(id);
      morePick(id, el);
      const now = F.on.has(id);
      $('#sheet [data-act="home-done"]').click();
      return [was, now, homeCats("in").map(c => c.id === id)];
    });
    ok(
      r[0] !== r[1] && J(r[2]) === "[true]",
      "Inside More with every category hidden: one can be brought back: " + J(r)
    );
  });

  await part("clock", async page => {
    const r = await page.evaluate(() => {
      fill({
        settings: { backupAsk: "2031-01-01" },
        txns: [1, 2, 3].map(n => ["e" + n, n, "expense", 5, "b", { cat: "food" }]),
      });
      closePop();
      backupNudge();
      return $("#pop").textContent;
    });
    ok(r.length > 0, "a day stored while the phone's clock was wrong doesn't silence the backup hint for years");
  });

  /* the forms and sheets that change what is already written, with Hide balances on: after leaving Tally and coming
     back, no figure of an account or a loan is left in sight */
  await part("hidden changes", async page => {
    const r = await page.evaluate(() => {
      const out = {},
        look = (name, open, figs) => {
          fill({
            settings: { hide: true },
            loans: [
              { id: "l", kind: "lend", person: "Sam", account: "b", date: ago(9), note: "", status: "open" },
              { id: "m", kind: "borrow", person: "Maya", account: "b", date: ago(8), note: "", status: "open" },
            ],
            txns: [
              ["d", 9, "loan", 57, "b", { loan: "l", dir: "out", principal: true }],
              ["d2", 8, "loan", 163, "b", { loan: "m", dir: "in", principal: true }],
              ["e", 1, "expense", 20, "c", { cat: "food" }],
            ],
          });
          SHOW_HIDDEN = true;
          render();
          open();
          const before = $("#sheet").textContent;
          hideAgain();
          const after = $("#sheet").textContent;
          out[name] = [figs.every(x => before.includes(x)), figs.filter(x => after.includes(x))];
        };
      look("account", () => (manyAccSheet(["e"]), manyAcc("b")), ["880", "5,106"]);
      look("spending from a loan", () => (loanOpen("l"), loanDrawEdit("d"), pickKind("out")), ["owes you $57.00"]);
      look("paid back", () => (txSheet("e"), pickKind("paid"), payPick("m")), ["163.00", "143.00"]);
      out.picked = $('#sheet [data-act="pay-loan"][aria-pressed="true"]') !== null;
      return out;
    });
    for (const k of ["account", "spending from a loan", "paid back"])
      ok(r[k][0] && !r[k][1].length, "left and back, hidden again: " + k + ": " + J(r[k]));
    ok(r.picked, "… the person picked stays picked");
  });

  await part("the loan's note", async page => {
    const r = await page.evaluate(() =>
      [
        ["lunch", "lunch", "rent"],
        ["lunch", "lunch", ""],
        ["other", "lunch", "rent"],
      ].map(([ln, tn, to]) => {
        fill({
          loans: [{ id: "l", kind: "lend", person: "Sam", account: "b", date: ago(9), note: ln, status: "open" }],
          txns: [["d", 9, "loan", 50, "b", { loan: "l", dir: "out", principal: true, note: tn }]],
        });
        toKind("d", "borrowed", { amount: 50, account: "b", date: ago(9), note: to, person: "Sam" });
        LOANIX = null;
        return [S.loans[0].kind, entry("d").note, S.loans[0].note];
      })
    );
    ok(
      J(r) ===
        J([
          ["borrow", "rent", "rent"],
          ["borrow", "", ""],
          ["borrow", "rent", "other"],
        ]),
      "Lent made Borrowed: the note its loan shares with it changes with it: " + J(r)
    );
  });

  await part("small sale", async page => {
    const r = await page.evaluate(() => {
      fill({
        assets: [{ id: "x", name: "Pens", i: "edit", e: "", c: "#123456", currency: "USD", value: 9 }],
        txns: [
          ["s", 2, "adjust", 0.4, "b", { side: true, asset: "x", aname: "Pens", worth: 1 }],
          ["p", 3, "adjust", -0.4, "b", { side: true, asset: "x", aname: "Pens", worth: 1 }],
        ],
      });
      relabel("b", "JPY");
      commit();
      return ["s", "p"].map(id => {
        tradeSheet(null, false, id);
        $("#f-note").value = "changed";
        saveTrade();
        const o = [entry(id).note, entry(id).amount, $("#snack").textContent];
        closeSheet();
        return o;
      });
    });
    ok(
      r.every(x => x[0].endsWith("changed")) && r[0][1] === 0.4 && r[1][1] === -0.4,
      "a buy or sale smaller than the account's smallest coin can still be edited: " + J(r)
    );
  });

  await part("an extra left alone", async page => {
    const r = await page.evaluate(() => {
      fill({
        loans: [{ id: "l", kind: "lend", person: "Sam", account: "b", date: ago(9), note: "", status: "open" }],
        txns: [
          ["d", 9, "loan", 50, "b", { loan: "l", dir: "out", principal: true }],
          ["p", 2, "loan", 20, "b", { loan: "l", dir: "in", feeId: "x" }],
          ["x", 2, "income", 3, "b", { feeOf: "p", cat: "otherin" }],
        ],
      });
      S.cats = S.cats.filter(c => c.id !== "otherin");
      toKind("p", "in", { amount: 20, account: "b", date: ago(2), note: "", cat: "income" });
      const c = S.cats.find(c => c.id === entry("x").cat);
      return [entry("x").cat, c && c.kind];
    });
    ok(r[1] === "in", "an extra that starts to stand alone has a category that exists: " + J(r));
  });

  await part("other separators", async page => {
    const de = await browser.newContext({ locale: "de-DE", viewport: { width: 393, height: 852 } }),
      p = await de.newPage();
    await p.goto(appUrl);
    const r = await p.evaluate(() => {
      const d = blank(),
        t = (id, type, o) => ({ id, ts: 1, date: today(), type, amount: 1234.5, account: "b", note: "", ...o });
      S = migrate({
        ...d,
        settings: { ...d.settings, cur: "EUR", lastCheck: today(), backupAsk: today() },
        accounts: [
          { id: "b", name: "B", type: "bank", currency: "EUR", opening: 90000 },
          { id: "u", name: "U", type: "bank", currency: "USD", opening: 0 },
        ],
        txns: [t("e", "expense", { cat: "food" }), t("t", "transfer", { to: "u", toAmount: 2345.6 })],
      });
      commit();
      return ["e", "t"].map(id => {
        dupEntry(id);
        const o = [$("#f-amt").value, evalAmt($("#f-amt").value)],
          got = [...document.querySelectorAll("#sheet input")].map(i => evalAmt(i.value)).includes(2345.6);
        closeSheet();
        return [...o, got];
      });
    });
    ok(
      J(r) ===
        J([
          ["1.234,50", 1234.5, false],
          ["1.234,50", 1234.5, true],
        ]),
      "Duplicate with a comma for decimals: " + J(r)
    );
    await de.close();
  });

  /* a change to many entries that fails part way must not leave its first half for the next save to store */
  await part("a change that fails half way", async page => {
    const r = await page.evaluate(() => {
      const d = blank(),
        t = (id, o) => ({
          id,
          ts: 1,
          date: today(),
          type: "expense",
          amount: 5,
          account: "a",
          note: "",
          cat: "food",
          ...o,
        }),
        all = () =>
          JSON.stringify([
            S.txns,
            S.loans,
            S.accounts,
            S.assets,
            S.cats,
            balances(),
            S.loans.map(l => loanInfo(l).left),
          ]);
      S = migrate({
        ...d,
        settings: { ...d.settings, cur: "USD", lastCheck: today(), backupAsk: today() },
        accounts: ["a", "b"].map(id => ({ id, name: id, type: "bank", currency: "USD", opening: 100 })),
        loans: [{ id: "l", ts: 1, kind: "lend", person: "Ann", account: "a", date: today(), note: "", status: "open" }],
        txns: [t("x"), t("y"), t("d", { type: "loan", loan: "l", dir: "out", principal: true, cat: undefined })],
      });
      commit();
      const was = all(),
        fail = f => {
          try {
            withUndo("x", () => {
              f();
              runBal(); // the figures kept while drawing are worked out on the half-made change
              loanParts();
              throw new Error("half way");
            });
            return "no error";
          } catch (e) {
            return e.message;
          }
        },
        said = [
          fail(() => changeMany(["x"], { account: "b" })),
          fail(() => toKind("d", "out", { amount: 9, account: "b", date: today(), note: "", cat: "food" })),
        ],
        now = all();
      commit(); // the next save, of anything
      return {
        said,
        same: now === was,
        saved:
          JSON.stringify(migrate(JSON.parse(localStorage.getItem(LS))).txns) === JSON.stringify(JSON.parse(was)[0]),
      };
    });
    ok(J(r.said) === J(["half way", "half way"]), "the error is still said: " + J(r.said));
    ok(r.same && r.saved, "the notebook is as it was, also after the next save: " + J(r));
  });

  ok(!errors.length, "no page errors " + errors.join(" | "));
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
