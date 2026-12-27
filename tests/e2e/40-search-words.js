// What a typed word means in search, where 42-search.js has the mode itself: words after an apostrophe or beside a symbol,
// emoji, amounts with a currency's sign or code, more/less than and a range, numbers inside a note, dates the way Tally
// writes them in each language, today and yesterday, the words an entry's row uses for its kind, what an add-on never
// is, two categories of one name, a loan's own note, recent searches and what TalkBack hears.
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
  /* a page in a language, with a notebook: txns ([id, fields]), its currency, loans, and more of S */
  const open = async (locale, uiLang, book) => {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale, uiLang }),
      page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(appUrl);
    await page.evaluate(b => {
      const d = blank(),
        cur = b.cur || "USD";
      S = migrate({
        ...d,
        ...(b.more || {}),
        settings: { ...d.settings, cur, lastCheck: today(), backupAsk: today() },
        accounts: [{ id: "b", name: "Bank", type: "bank", currency: cur, opening: 5000 }].concat(b.accounts || []),
        loans: b.loans || [],
        txns: b.txns.map(([id, o], i) => ({
          id,
          ts: i + 1,
          date: "2026-06-10",
          type: "expense",
          cat: "food",
          account: "b",
          amount: 7,
          note: "",
          ...o,
        })),
      });
      commit();
      window.find = q => {
        if (!V.find) openFind();
        HF = histBlank();
        histAllTime();
        FIND_SAID = "";
        HF.q = q;
        $("#find-q").value = q;
        findDraw();
        return {
          ids: listRows(HLIST)
            .map(t => t.id)
            .sort()
            .join(" "),
          sug: [...document.querySelectorAll("#hbody .sug")].map(
            x => x.querySelector(".sgt").textContent + " | " + x.querySelector(".s").textContent
          ),
          marks: [...document.querySelectorAll("#hbody mark.hl")].map(x => x.textContent),
          said: $("#find-live").textContent,
          idle: !!histParts().idle,
        };
      };
    }, book);
    return { ctx, page, find: q => page.evaluate(x => find(x), q) };
  };
  /* one check per typed text: the entries it lists */
  const lists = async (o, name, table) => {
    for (const [q, ids, marks] of table) {
      const r = await o.find(q);
      ok(
        r.ids === ids && (!marks || J(r.marks) === J(marks)),
        name + " “" + q + "” lists " + (ids || "nothing") + " " + J([r.ids, r.marks])
      );
    }
  };
  const has = (r, text) => r.sug.some(s => s.startsWith(text));

  // ---- 1. words: after an apostrophe, beside a symbol, a symbol alone, a capital final sigma
  let o = await open("fr-FR", "fr", {
    cur: "EUR",
    txns: [
      ["a", { note: "Facture d'électricité" }],
      ["b", { note: "Facture d’eau" }],
      ["c", { note: "x", payee: "Café de l'école" }],
      ["d", { note: "Pain", payee: "McDonald's" }],
    ],
  });
  await lists(o, "French", [
    ["électricité", "a", ["électricité"]],
    ["eau", "b", ["eau"]],
    ["ecole", "c", ["école"]],
    ["d'eau", "b", ["d’eau"]],
    ["mcdonalds", "d", ["McDonald's"]],
    ["mcdonald", "d", ["McDonald"]],
  ]);
  ok(has(await o.find("école"), "Café de l'école"), "the payee is suggested by the word after its apostrophe");
  await o.ctx.close();
  o = await open("el-GR", "el", {
    cur: "EUR",
    txns: [
      ["a", { payee: "Κώστας" }],
      ["b", { note: "x", date: "2026-06-14" }],
    ],
  });
  await lists(o, "Greek", [
    ["ΚΩΣ", "a", ["Κώσ"]],
    ["κωστας", "a", ["Κώστας"]],
  ]);
  let r = await o.find("Ιούνιος 2026"),
    r2 = await o.find("14 Ιουνίου");
  ok(r.sug.some(s => / 2$|2 /.test(s)) && r.sug.length > 0, "Greek: the month as its heading writes it " + J(r.sug));
  ok(r2.sug.length > 0, "Greek: a day and month " + J(r2.sug));
  await o.ctx.close();

  o = await open("en-US", "en", {
    txns: [
      ["a", { note: "Pizza 🍕 night", amount: 12.5 }],
      ["b", { payee: "☕Coffee", amount: 50 }],
      ["c", { note: "Bread+milk", amount: 50.4 }],
      ["d", { note: "rice 2.5 kg", amount: 15 }],
      ["e", { note: "24/7 shop", amount: 20 }],
      ["f", { note: "", amount: 300, type: "transfer", to: "s", feeId: "f2", date: "2026-06-16" }],
      ["f2", { note: "Transfer fee", amount: 1.5, cat: "fees", feeOf: "f", date: "2026-06-16" }],
      ["g", { note: "Bonus", type: "income", cat: "otherin", amount: 900 }],
      ["h", { note: "Pens", cat: "other", amount: 100, date: "2026-06-17" }],
      ["l", { type: "loan", dir: "out", principal: true, loan: "l1", amount: 60, cat: undefined }],
    ],
    accounts: [{ id: "s", name: "Savings", type: "savings", currency: "USD", opening: 0 }],
    loans: [{ id: "l1", kind: "lend", person: "Sam", note: "concert tickets", status: "open" }],
  });
  await lists(o, "English", [
    ["🍕", "a"],
    ["🍔", ""],
    ["coffee", "b", ["Coffee"]],
    ["milk", "c", ["milk"]],
    ["2.5", "d"],
    ["2.5 kg", "d"],
    ["24/7", "e"],
    ["other", "g h"],
    ["concert", "l"],
    ["$50", "b c"],
    ["50 USD", "b c"],
    ["usd50", "b c"],
    [">50", "c f g h l"],
    ["> 50", "c f g h l"],
    ["≥50", "b c f g h l"],
    [">=50", "b c f g h l"],
    ["＞50", "c f g h l"],
    ["<= 15", "a d"],
    ["< 15", "a"],
    ["10-20", "a d e"],
    ["10–20", "a d e"],
    ["20-10", ""],
  ]);
  r = await o.page.evaluate(() => {
    find("concert");
    return (document.querySelector("#hbody .hnote") || {}).textContent;
  });
  ok(r === "Note: concert tickets", "the row says it was the loan's note " + J(r));
  for (const q of ["-", "$", ">", "≥ "]) {
    r = await o.find(q);
    ok(r.idle && !r.ids, "“" + q + "” alone is not a search yet: the recent ones stay " + J([r.idle, r.ids]));
  }
  r = await o.find("10-20");
  ok(has(r, "$10.00 to $20.00") && r.sug[0].includes("3 entries"), "a range is suggested as an amount " + J(r.sug));
  r = await o.find(">=50");
  ok(J(r.sug) === J(["At least $50.00 | Amount · 6 entries"]), "at least, once " + J(r.sug));
  r = await o.find("≤15");
  ok(J(r.sug) === J(["At most $15.00 | Amount · 2 entries"]), "at most, once " + J(r.sug));
  r = await o.page.evaluate(() => {
    find(">=50");
    findPick(0);
    return [HF.amt, HF.q, listRows(HLIST).length, $("#hhead").textContent.includes("At least $50.00")];
  });
  ok(J(r) === J(["ge:50", "", 6, true]), "tapped, it is a filter with its chip " + J(r));

  // ---- 2. dates in figures, today and yesterday
  for (const [q, title] of [
    ["2026-06-16", "Tue, Jun 16, 2026"],
    ["6/16/2026", "Tue, Jun 16, 2026"],
    ["16.6.2026", "Tue, Jun 16, 2026"],
    ["June 16th", "Tue, Jun 16, 2026"],
    ["06/2026", "June 2026"],
    ["2026-06", "June 2026"],
    ["today", "Today"],
    ["yesterday", "Yesterday"],
  ]) {
    r = await o.find(q);
    ok(r.sug.length > 0 && r.sug[0].startsWith(title + " | Period"), "“" + q + "” suggests " + title + " " + J(r.sug));
  }
  r = await o.page.evaluate(() => {
    find("yesterday");
    findPick(0);
    return [HP.period, HP.anchor, HF.q, listRows(HLIST).map(t => t.id)];
  });
  ok(J(r) === J(["day", "2026-06-16", "", ["f"]]), "yesterday, tapped: that day " + J(r));

  // ---- 3. the words rows use for a kind
  for (const [q, title] of [
    ["lent", "Lending"],
    ["borrowed", "Loan"],
    ["loan", "Loan"],
    ["expense", "Spending"],
    ["income", "Received"],
    ["fee", "Charges"],
  ]) {
    r = await o.find(q);
    const kinds = r.sug.filter(s => s.includes("| Kind") || s.includes("| Type"));
    ok(
      q === "borrowed" ? !kinds.length : kinds.length > 0,
      "“" + q + "” suggests the kind (" + title + ") if there is one " + J(r.sug)
    );
  }

  // ---- 4. two categories of one name
  r = await o.find("other");
  ok(
    r.sug.length === 2 &&
      r.sug.some(s => s.startsWith("Other | Spending category")) &&
      r.sug.some(s => s.startsWith("Other | Received category")),
    "both are offered, each saying which it is " + J(r.sug)
  );
  r = await o.page.evaluate(() => {
    recentSave([]);
    const out = [];
    for (const id of ["other", "otherin"]) {
      find("other");
      FIND.sugs = [];
      FIND.steps = [];
      FIND.slot = null;
      const i = SUGS.findIndex(s => s.apply({ ...HF }).f.cat === id);
      findPick(i);
      findClear();
      recentUse(0);
      out.push(HF.cat);
      findClear();
    }
    return out;
  });
  ok(J(r) === J(["other", "otherin"]), "a recent one opens the one it was " + J(r));

  // ---- 5. a kept suggestion is applied also when others would be shown before it
  r = await o.page.evaluate(() => {
    const t0 = S.txns.length;
    ["Corner A", "Corner B", "Corner C"].forEach((n, k) => {
      for (let i = 0; i < 4; i++)
        S.txns.push({
          id: "n" + k + i,
          ts: 99 + i,
          date: "2026-06-1" + i,
          type: "expense",
          cat: "food",
          account: "b",
          amount: 3,
          note: "",
          payee: n,
        });
    });
    S.txns.push({
      id: "deli",
      ts: 98,
      date: "2026-06-01",
      type: "expense",
      cat: "food",
      account: "b",
      amount: 3,
      note: "",
      payee: "Corner Deli",
    });
    commit();
    recentSave([REC_SEP + ["pay", "", "Corner Deli", "corner"].join(REC_SEP)]);
    findClear();
    HF = histBlank();
    recentUse(0);
    const out = [HF.pay, HF.q, listRows(HLIST).map(t => t.id), $("#find-q").value];
    S.txns.length = t0;
    commit();
    return out;
  });
  ok(J(r) === J(["out:corner deli", "", ["deli"], ""]), "the fourth by use, kept as recent: it is what opens " + J(r));

  // ---- 6. what TalkBack hears
  r = await o.find("june");
  ok(/^\d suggestions?$/.test(r.said), "nothing listed but suggestions: they are what is said " + J(r.said));
  r = await o.find("coffee");
  ok(r.said === "1 entry", "entries listed: their count, as before " + J(r.said));
  /* a picker's search: accents ignored, the count said */
  r = await o.page.evaluate(() => [iconSearch("café")[0] === iconSearch("cafe")[0], iconSearch("café").length > 0]);
  ok(J(r) === "[true,true]", "icons are found with an accent typed " + J(r));
  for (const [q, said] of [
    ["japan", "1 result"],
    ["zzz", "No currency found"],
    ["", ""],
  ]) {
    await o.page.evaluate(x => {
      if (!$("#cur-q")) curPicker("USD", () => {});
      $("#cur-q").value = x;
      $("#cur-q").dispatchEvent(new Event("input", { bubbles: true }));
    }, q);
    await o.page.waitForTimeout(700);
    r = await o.page.evaluate(() => $("#qsaid").textContent);
    ok(r === said, "currency “" + q + "”: said " + J(r));
  }
  await o.ctx.close();

  // ---- 7. Back puts the words back where they were, a number with spaces whole
  o = await open("fr-FR", "fr", { cur: "EUR", txns: [["a", { note: "loyer", amount: 1250.5, date: "2026-05-03" }]] });
  r = await o.page.evaluate(() => {
    find("loyer 1 250,50 mai");
    const i = SUGS.findIndex(s => s.g === "period");
    findPick(i);
    const q = HF.q;
    goBack();
    return [i >= 0, q, HF.q];
  });
  ok(J(r) === J([true, "loyer 1 250,50", "loyer 1 250,50 mai"]), "Back after a suggestion: the words as typed " + J(r));
  await o.ctx.close();

  // ---- 8. amounts as a row writes them, in other currencies
  for (const [locale, lang, cur, table] of [
    [
      "pt-BR",
      "pt-BR",
      "BRL",
      [
        ["50,00", "a"],
        ["R$ 50,00", "a"],
        ["R$50,00", "a"],
        ["50 reais", ""],
      ],
    ],
    [
      "id-ID",
      "id",
      "IDR",
      [
        ["Rp 50.000", "b"],
        ["Rp50.000", "b"],
        ["rp 50.000", "b"],
      ],
    ],
    [
      "zh-CN",
      "zh-Hans",
      "CNY",
      [
        ["50元", "a"],
        ["¥50", "a"],
      ],
    ],
    [
      "de-CH",
      "de",
      "CHF",
      [
        ["CHF 50", "a"],
        ["50 chf", "a"],
      ],
    ],
    [
      "da-DK",
      "en",
      "DKK",
      [
        ["50 kr", "a"],
        ["50 kr.", "a"],
        ["> 60 kr", "b"],
      ],
    ],
    [
      "tr-TR",
      "tr",
      "TRY",
      [
        ["₺50", "a"],
        ["50 ₺", "a"],
      ],
    ],
  ]) {
    o = await open(locale, lang, {
      cur,
      txns: [
        ["a", { amount: 50, note: "Kaffee" }],
        ["b", { amount: 50000, note: "kira" }],
      ],
    });
    await lists(o, locale, table);
    await o.ctx.close();
  }
  o = await open("es-PE", "es", {
    cur: "PEN",
    txns: [
      ["a", { amount: 50, note: "2 pen azul" }],
      ["b", { amount: 2, note: "x" }],
    ],
  });
  await lists(o, "a word that is also a currency's code", [
    ["pen", "a"],
    ["2 pen", "a b"],
    ["azul 2 pen", "a"],
  ]);
  await o.ctx.close();

  // ---- 9. months and days as Tally writes them
  for (const [locale, lang, qs] of [
    ["ru-RU", "ru", ["14 июня", "14 июня 2026", "июнь 2026", "июнь 2026 г.", "14 июня 2026 г."]],
    ["es-ES", "es", ["junio de 2026", "14 de junio", "14 de junio de 2026", "14 junio"]],
    ["pt-BR", "pt-BR", ["junho de 2026", "14 de junho", "14 de junho de 2026", "14/06/2026"]],
    ["zh-CN", "zh-Hans", ["2026年6月", "6月14日", "2026年6月14日", "6月"]],
    ["de-DE", "de", ["14. Juni", "Juni 2026", "14.06.2026", "14. Juni 2026"]],
    ["fr-FR", "fr", ["14 juin", "juin 2026", "14/06/2026"]],
    ["tr-TR", "tr", ["14 Haziran", "Haziran 2026"]],
    ["id-ID", "id", ["14 Juni", "Juni 2026"]],
    ["el-GR", "el", ["Ιούνιος 2026", "14 Ιουνίου 2026", "ιουν"]],
  ]) {
    o = await open(locale, lang, {
      txns: [
        ["a", { date: "2026-06-14", note: "x" }],
        ["b", { date: "2026-05-14", note: "y" }],
      ],
    });
    for (const q of qs) {
      r = await o.page.evaluate(x => {
        find(x);
        const n = SUGS.length;
        if (!n || SUGS[0].g !== "period") return [SUGS.map(s => s.title)];
        findPick(0);
        return [HP.period, HP.anchor.slice(0, 7), HF.q, listRows(HLIST).map(t => t.id)];
      }, q);
      const day = /14/.test(q);
      ok(
        J(r) === J([day ? "day" : "month", "2026-06", "", ["a"]]),
        locale + " “" + q + "”: that " + (day ? "day" : "month") + ", no word left over " + J(r)
      );
    }
    await o.ctx.close();
  }
  o = await open("de-DE", "de", { txns: [["a", { date: "2026-06-14" }]] });
  r = await o.find("14.06.2026");
  ok(r.sug.length === 1, "German: a date is not an amount of fourteen million " + J(r.sug));
  await o.ctx.close();
  o = await open("zh-CN", "zh-Hans", { cur: "CNY", txns: [["a", { note: "超市" }]] });
  r = await o.page.evaluate(() => [recentWords("超市"), recentWords("市"), recentWords("ab")]);
  ok(J(r) === J(["超市", "", ""]), "Chinese: a word of two characters is kept as a recent search " + J(r));
  await o.ctx.close();

  ok(!errors.length, "no page errors " + J(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "all passed");
  process.exit(fails ? 1 : 0);
})();
