/*
 * events.js — Event wiring: one click dispatcher for every [data-act] element, plus input / change / key handlers, the page
 * lock while a layer is open, and resize / return-to-app handling.
 */
"use strict";

/* A second tap right where a tap just changed what is there (a double tap on Save, on a field that opens a picker, on
   the arrow back to Home) would land on whatever is there now: such a tap is dropped. Keyboard and script clicks
   (detail 0) always go through. */
let ghostTap = /** @type {any} */ (null),
  tapWas = "", // what was open when the tap began
  sheetSwap = false; // this tap swapped a sheet or dialog for another of its kind (Add category from the entry form)
const layersUp = () => ["#sheet", "#sheet2", "#pop"].filter(id => $(id).innerHTML).length,
  whatsUp = () => [layersUp(), V.screen, !!V.sel, !!V.find, CALC ? CALC.id : "", F ? F.kind : ""].join();
/* where the press of a tap began: a backdrop closes its layer only when the tap began on it too. A tap on a field can
   end on the backdrop when the layout moves under the finger (the calculator closing as the field takes the focus
   shrinks the sheet), and that must not close the form and lose what was typed */
let tapFrom = null;
["pointerdown", "mousedown"].forEach(t => document.addEventListener(t, ev => (tapFrom = ev.target), true));
const bgTap = (ev, el) => ev.target === el && (!ev.detail || tapFrom === el);
/* fn once the tap under way has done its own part (a field is left at its press, before its click): moving things
   meanwhile would take its target from under the finger. At once when there is no tap */
let tapDown = false;
document.addEventListener(
  "mousedown",
  () => {
    tapDown = true;
    tapWas = whatsUp(); // before the field the tap is on takes the focus, which may close the keypad
  },
  true
);
document.addEventListener("mouseup", () => (tapDown = false), true);
function afterTap(fn) {
  if (tapDown) document.addEventListener("mouseup", () => setTimeout(fn), { once: true });
  else fn();
}
document.addEventListener(
  "click",
  ev => {
    if (!ev.detail) return;
    const g = ghostTap;
    ghostTap = null;
    const same = g && g.up === tapWas; // else something happened since (Back, a notification): a new tap
    if (same && ev.timeStamp - g.t < 300 && Math.abs(ev.clientX - g.x) < 24 && Math.abs(ev.clientY - g.y) < 24) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      return;
    }
    sheetSwap = false;
  },
  true
);
document.addEventListener(
  "click",
  /** @param {MouseEvent & {target: HTMLElement}} ev */ ev => {
    if (swallowClick) {
      swallowClick = false;
      ev.preventDefault();
      ev.stopPropagation();
      return;
    }
    const el = /** @type {HTMLButtonElement} */ (ev.target.closest("[data-act]"));
    if (!el) return;
    const act = el.dataset.act,
      v = el.dataset.v;
    if (act === "sheet-bg") {
      if (bgTap(ev, el)) closeSheet();
      return;
    }
    if (act === "sheet2-bg") {
      if (bgTap(ev, el)) closeSheet2();
      return;
    }
    if (act === "pop-bg") {
      if (bgTap(ev, el)) closePop();
      return;
    }
    /* every tap clicks (the keypad's buttons already did, on touch-down; a time wheel ticks as its rows pass) */
    if (!el.closest(".calc, .wheel")) buzz("tap");
    if (el.matches('.selbar [aria-disabled="true"]')) {
      snack(selWhy(act, V.sel.size, selCan([...V.sel])));
      return;
    }
    switch (act) {
      case "home": // ← on History and Settings
        tabAgain();
        break;
      case "go":
        closePop(); // the ⋮ menu (moreMenu)
        closeSheet();
        if (v === "history") openHistory();
        else {
          leaveTab();
          V.screen = v;
          render();
        }
        scrollTo(0, 0);
        break;
      case "tab":
        V.screen = v;
        FLIP = v;
        render();
        scrollTo(0, 0);
        break;
      case "toggle-cleared":
        V.showCleared = !V.showCleared;
        render();
        break;
      case "loan-new":
        loanForm(v);
        break;
      case "kind":
        kindMenu(el);
        break;
      case "kind-pick":
        pickKind(v);
        break;
      case "pay-loan":
        payPick(v);
        break;
      case "pay-save":
        savePay();
        break;
      case "loan-save":
        saveLoan();
        break;
      case "loan-open":
        loanOpen(v);
        break;
      case "loan-see": // the box on what is still owed, in a loan's entry opened in History, search, a day or the Summary
        openOver(V.open, () => loanOpen(v));
        break;
      case "loan-join": // "Same person as": a name tapped
        $("#l-person").value = (loan(v) || {}).person || "";
        loanRenameDone(true);
        break;
      case "loan-rename":
        loanRename();
        break;
      case "lrow-open":
        loanRowToggle(el, v);
        break;
      case "loan-pay":
        payLoan();
        break;
      case "loandraw-edit":
        loanDrawEdit(v);
        break;
      case "loandraw-save":
        saveLoanDraw();
        break;
      case "ed-acc":
        F.editAcc = v;
        setPressed("ed-acc", v, F.edLayer);
        formPreview();
        break;
      case "loanpay-del":
        deleteLoanEntry(v);
        break;
      case "loan-writeoff":
        writeOffLoan();
        break;
      case "loan-del":
        deleteLoan();
        break;
      case "asset-open":
        PEEK = "asset:" + v;
        assetOpen(v);
        break;
      case "asset-price":
        saveAssetPrice();
        break;
      case "asset-edit": // Edit on its sheet (its figures still show), or a new one
        if (F && F.kind === "asset" && F.id === v) BACKTO = assetBack(v, "");
        assetForm(v);
        break;
      case "asset-qty":
        assetQtyToggle();
        break;
      case "f-unit-pick":
        pickUnit(v);
        break;
      case "pick-assetcur":
        curPicker(F.cur, c => {
          if (F && F.kind === "assetf") {
            F.cur = c;
            $("#f-cur span").textContent = c;
            assetPreview();
          }
        });
        break;
      case "as-paid":
        assetPaidPick(v);
        break;
      case "trade-buy":
        tradeFrom(true);
        break;
      case "trade-sell":
        tradeFrom(false);
        break;
      case "trade-acc":
        F.account = v;
        tradeSync();
        break;
      case "trade-part":
        F.part = !F.part;
        tradeSync();
        if (F.part) $("#f-rest").focus();
        break;
      case "trade-price":
        F.np = !F.np;
        tradePreview();
        break;
      case "trade-save":
        saveTrade();
        break;
      case "toggle-sold":
        V.showSold = !V.showSold;
        render();
        break;
      case "asset-save":
        saveAsset();
        break;
      case "asset-del":
        deleteAsset();
        break;
      case "rem-daily":
        toggleReminder("daily");
        break;
      case "rem-dues":
        toggleReminder("dues");
        break;
      case "rem-check":
        toggleReminder("check");
        break;
      case "rem-fix":
        fixReminders(v);
        break;
      case "bk-day":
        restoreDay(v);
        break;
      case "bk-file": // under the days: any other file
        restoreOther();
        break;
      case "bk-auto":
        toggleAutoBackup();
        break;
      case "bk-folder":
        pickBackupFolder();
        break;
      case "bk-now":
        backupNow();
        break;
      case "restore":
        restoreStart();
        break;
      case "choices":
        choiceMenu(el, v);
        break;
      case "vibe":
        closePop();
        setVibration(+v);
        break;
      /* Lock Tally: Android's prompt first, the answer comes back through window.tallyLock (onLockState) */
      case "lock":
        toggleLock();
        break;
      case "lock-after":
        closePop();
        setLockAfter(+v);
        break;
      /* Settings → Privacy → Hide balances: on or off, the balances start hidden; the widget follows at once */
      case "hide-bal":
        S.settings.hide = S.settings.hide !== true;
        SHOW_HIDDEN = false;
        commit();
        break;
      /* … and how long Tally can be away before balances the eye showed hide again (hideLater) */
      case "hide-after":
        closePop();
        S.settings.hideAfter = +v;
        save();
        render();
        break;
      /* the eye in the top bar: the balances shown until Tally leaves the screen, or hidden again */
      case "eye":
        SHOW_HIDDEN = !SHOW_HIDDEN;
        render();
        break;
      case "more":
        moreMenu(el);
        break;
      /* Settings → History: search finds archived entries too (stored only when on) */
      case "search-arch":
        if (S.settings.searchArch === true) delete S.settings.searchArch;
        else S.settings.searchArch = true;
        save();
        render();
        break;
      case "donut-mode":
        cycleDonut();
        break;
      case "period-open":
        periodDialog(V);
        break;
      case "pd-tab":
        PD.tab = v;
        PD.pick = null;
        pdRender();
        break;
      case "pd-mon":
        PD.month = shiftMonth(PD.month, +v);
        pdRender();
        break;
      case "pd-year":
        PD.year += +v;
        pdRender();
        break;
      case "pd-day":
        setPeriod({ period: "day", anchor: v });
        break;
      case "pd-rday":
        if (!PD.pick) {
          PD.pick = v;
          pdRender();
        } else applyRange(PD.pick, v);
        break;
      case "pd-month":
        setPeriod({ period: "month", anchor: monthSpan(v)[0] });
        break;
      case "pd-years":
        PD.yEnd += +v;
        pdRender();
        break;
      case "pd-yr":
        setPeriod({ period: "year", anchor: v + "-01-01" });
        break;
      case "pd-today":
        setPeriod({ period: "day", anchor: today() }); // always today's figures, whichever tab is open
        break;
      case "pd-close":
        closePop();
        break;
      case "ask-ok": {
        const f = ASK;
        closePop();
        if (f) f();
        if ($("#pop").innerHTML) sheetSwap = true; // it asked the next question in this same tap (choiceTap)
        break;
      }
      case "cd":
        choiceTap(+v);
        break;
      case "ask-alt": {
        const f = ASK_ALT;
        closePop();
        if (f) f();
        break;
      }
      case "many-side":
        manySide(v);
        break;
      case "ring-side":
        V.ring = v;
        render();
        break;
      case "go-today":
        homePeriod();
        render();
        break;
      case "prev":
        shiftPeriod(-1);
        render();
        break;
      case "next":
        if (canNext()) {
          shiftPeriod(1);
          render();
        }
        break;
      case "cur-next": {
        const cs = viewCurs();
        V.cur = cs[(cs.indexOf(viewCur()) + 1) % cs.length];
        render();
        break;
      }
      case "close":
        closeSheet();
        break;
      case "close2":
        closeSheet2();
        break;
      case "undo":
        if (undoFn) {
          const f = undoFn;
          undoFn = null;
          if (f.keep) {
            // a change inside the open form (a name taken out of its suggestions): the form stays
            $("#snack").innerHTML = "";
            f();
            break;
          }
          /* what an open layer shows may be what Undo takes away: back to the screen first */
          closePop();
          BACKTO = null;
          /* the list open when Undo was tapped: the entries sheet, or the Summary as it is (it comes back, withUndo) */
          const was = $("#sheet #ent-list") ? "entries" : $("#sheet #sm") ? smKeep() : null;
          closeSheet();
          f(was);
        }
        break;
      case "check-ok":
        S.settings.lastCheck = today();
        commit();
        snack(T("home.checked"));
        break;
      case "entries":
        entriesSheet();
        break;
      case "summary":
        summarySheet();
        break;
      case "sm-mode":
        SM.mode = v;
        SM.sel = null;
        SM.open = null; // another tab shows other days: an opened row closes
        setPressed("sm-mode", v);
        smRender();
        break;
      case "sm-nav":
        smNav(+v);
        break;
      case "sm-dates":
        smDates();
        break;
      case "sm-pick":
        SM.sel = smOne() && SM.sel === +v ? null : +v; // a month tapped again: the whole year
        SM.open = null;
        smRender();
        break;
      case "sm-open":
        smOpen();
        break;
      case "sm-part":
        smToggle(v);
        break;
      case "sm-all":
        smAll(v);
        scrollTo(0, 0);
        break;
      case "add-out":
        txSheet(null, "expense");
        break;
      case "add-in":
        txSheet(null, "income");
        break;
      case "add-more": // the ring's More tile: the ones under it, nothing picked yet
        txSheet(null, V.ring === "in" ? "income" : "expense", MORE);
        break;
      case "add-cat":
        txSheet(null, cat(v).kind === "in" ? "income" : "expense", v);
        break;
      case "tx-open":
        openEntry(v);
        break;
      case "tx-dup":
        dupEntry(v);
        break;
      case "tx-copy":
        copyEntry(v);
        break;
      case "row-open":
        if (V.find && V.open !== v) recentSession(true); // an entry opened from a search: the search is kept
        rowToggle(el, v);
        break;
      case "search-open":
        openFind();
        break;
      case "find-back":
        findBack();
        break;
      case "find-clear":
        findClear();
        break;
      case "fs-pick":
        findPick(+v);
        break;
      case "rec-use":
        recentUse(+v);
        break;
      case "rec-del":
        recentDel(+v);
        break;
      case "rec-clear":
        recentClear();
        break;
      case "find-fix":
        findFix();
        break;
      case "f-showcats": {
        const g = $("#f-catgrid");
        if (g.hidden) catPage(catPageOf(F.type === "income" ? "in" : "out", F.cat)); // the page the pick is on
        g.hidden = !g.hidden;
        el.setAttribute("aria-expanded", String(!g.hidden));
        break;
      }
      case "f-cat":
        if (F.kind === "many") manyCat(v);
        else pickCat(v);
        break;
      case "f-catpage":
        catPage(v, true);
        break;
      case "f-cat-new":
        if (F.kind === "many") manyCatNew();
        else txQuickAdd("cat");
        break;
      case "form-acc-new":
        formAddAcc();
        break;
      case "f-acc-new":
        txQuickAdd("acc");
        break;
      case "f-acc":
        if (F.kind === "many") manyAcc(v);
        else pickAccount(v);
        break;
      case "tx-save":
        saveTx();
        break;
      case "tx-del":
      case "tr-del":
      case "kind-del": {
        if (el.closest(".txo")) {
          rowDelete(v);
          break;
        }
        const id = F.id;
        deleteAsk([id], arch => {
          const to = !BACKTO && rowsAround([id]); // from the entries sheet, openEntry() places it on its way back
          if (V.open === id) V.open = ""; // its row was opened: it doesn't come back opened (after Unarchive or Undo)
          closeSheet();
          withUndo(T(arch ? "entries.archived" : "common.deleted"), () =>
            arch ? archiveEntries([id], true) : deleteEntries([id])
          );
          if (to) landFocus(to);
        });
        break;
      }
      case "tr-new":
        trSheet();
        break;
      case "tr-from":
        trPickFrom(v);
        break;
      case "tr-to":
        F.to = v;
        trSync();
        break;
      case "tr-swap": {
        /* the accounts and, between two currencies, what was sent and what arrived (a keypad open on one of them
           works its sum out first) */
        if (CALC && (CALC.id === "f-amt" || CALC.id === "f-toamt")) calcClose(CALC.id, calcToggleBtn(CALC.id));
        const x = F.from,
          sent = $("#f-amt"),
          got = $("#f-toamt");
        F.from = F.to;
        F.to = x;
        if (!$("#recv-wrap").hidden) [sent.value, got.value] = [got.value, sent.value];
        else if (F.arrived || F.turned) {
          [F.arrived, F.turned] = [F.turned, F.arrived]; // turned round, what is typed is what was sent; and back
          got.value = "";
        }
        trSync();
        break;
      }
      case "tr-from-new":
        trQuickAdd("from");
        break;
      case "tr-to-new":
        trQuickAdd("to");
        break;
      case "addon-add":
        addOnAdd(el.closest(".p") || document, v);
        break;
      case "addon-remove":
        addOnRemove(el.closest(".p") || document, v);
        break;
      case "tr-save":
        saveTr();
        break;
      case "adj-way":
        F.way = +v;
        setPressed("adj-way", v);
        adjPreview();
        break;
      case "adj-save":
        saveAdj();
        break;
      case "adj-add":
        adjAdd();
        break;
      case "adj-del": {
        const id = F.id;
        deleteAsk([id], arch => {
          closeSheet();
          withUndo(T(arch ? "entries.archived" : "common.deleted"), () =>
            arch ? archiveEntries([id], true) : deleteEntries([id])
          );
        });
        break;
      }
      case "acc-open":
        PEEK = "acc:" + v;
        accOpen(v);
        break;
      case "fix-save":
        saveFix();
        break;
      case "fix-opt":
        fixOptToggle(el);
        break;
      case "hist-acc":
        closeSheet();
        openHistory({ acc: v });
        scrollTo(0, 0);
        break;
      case "acc-form": // Edit on its sheet, or a new one
        if (F && F.kind === "acc" && F.id === v) BACKTO = accBack(v);
        accForm(v);
        break;
      case "card-new": // Liabilities' "Add credit card"
        accForm(null, null, "card");
        break;
      case "f-type":
        pickType(v);
        break;
      case "type-new":
        typeDialog();
        break;
      case "nt-add":
        addType();
        break;
      case "col-new":
        hexDialog();
        break;
      case "hx-ok":
        useHex();
        break;
      case "f-icon":
        iconPicker(F.i, F.col, r => {
          if (r.i) {
            F.i = r.i;
            F.e = "";
          } else {
            F.i = "";
            F.e = r.e;
          }
          F.iSet = true;
          prevUpd();
        });
        break;
      case "ic-pick": {
        const f = ICPICK && ICPICK.onPick;
        closeSheet2();
        if (f) f({ i: v });
        break;
      }
      case "ic-emoji":
        $("#ic-emo-box").hidden = false;
        el.hidden = true;
        $("#ic-emo").focus();
        break;
      case "ic-emo-ok": {
        const e = $("#ic-emo").value.trim();
        if (!e) {
          snack(T("icon.emoji"));
          return;
        }
        const f = ICPICK && ICPICK.onPick;
        closeSheet2();
        if (f) f({ e });
        break;
      }
      case "pick-date":
        datePicker(el);
        break;
      case "dp-mon":
        DP.month = shiftMonth(DP.month, +v);
        dpRender();
        break;
      case "dp-day":
      case "dp-set":
        dpSet(v);
        break;
      case "check-form":
        checkSheet();
        break;
      case "nudge-form":
        checkSheet("nudge");
        break;
      case "check-day":
        checkDay(+v);
        break;
      case "check-time":
        checkTime();
        break;
      case "check-save":
        checkSave();
        break;
      case "pick-time":
        pickTime(v);
        break;
      case "tp-row":
        wheelRow(v);
        break;
      case "tp-ok":
        timeOk();
        break;
      case "pick-acccur":
        curPicker(F.cur, c => {
          if (F && F.kind === "accf") {
            F.cur = c;
            $("#f-cur span").textContent = c;
          }
        });
        break;
      case "pick-maincur":
        pickMainCur();
        break;
      case "week":
        closePop();
        S.settings.week = +v;
        commit();
        break;
      case "ms-open":
        monthStartSheet();
        break;
      case "ms-pick":
        F.ms = v;
        monthStartDraw();
        break;
      case "ms-days":
        monthStartDays();
        break;
      case "ms-day":
        F.day = +v;
        closePop();
        monthStartDraw();
        break;
      case "ms-done": {
        const start = monthStartPicked();
        closeSheet(); // clears F
        setMonthStart(start);
        break;
      }
      case "clock":
        closePop();
        S.settings.clock = v === "12" ? "12" : "24";
        commit();
        break;
      case "home-opens":
        closePop();
        S.settings.home = ["month", "year"].includes(v) ? v : "day";
        homePeriod(); // Home shows it as soon as you go back
        commit();
        break;
      case "cur-pick": {
        const f = CURPICK;
        closeSheet2();
        if (f) f(v);
        break;
      }
      case "acc-save":
        saveAccount();
        break;
      case "acc-arch":
      case "acc-unarch": {
        const id = F.id;
        closeSheet();
        setArchived(id, act === "acc-arch");
        break;
      }
      case "loan-reopen": {
        const id = F.id,
          back = loanBack(id);
        closeSheet();
        reopenLoan(id, back);
        break;
      }
      case "acc-del":
        deleteAccount(F.id);
        if ($("#pop").innerHTML) sheetSwap = true; // the second tap of a double tap must not answer it (choiceTap)
        break;
      case "acc-keep":
        accKeepToggle();
        break;
      case "toggle-arch": // Assets' archived accounts, or (v "cards") Liabilities' archived cards
        if (v === "cards") V.showArchCards = !V.showArchCards;
        else V.showArchived = !V.showArchived;
        render();
        break;
      case "show-arch": // Home with every account archived: where they are (archived cards are on Liabilities)
        if (S.accounts.some(a => a.archived && a.type !== "card")) {
          V.screen = "assets";
          V.showArchived = true;
        } else {
          V.screen = "liabs";
          V.showArchCards = true;
        }
        render();
        break;
      case "hp-open":
        periodDialog(HP);
        break;
      case "hp-all":
        histAllTime();
        render();
        histFocus(".hpl");
        break;
      case "hf-open":
        filtersSheet();
        break;
      case "hfs-acc":
      case "hfs-kind":
      case "hfs-sub":
      case "hfs-pick":
        if (!HFD || el.getAttribute("aria-disabled") === "true") break; // a dimmed option has nothing to leave
        if (act === "hfs-acc") Object.assign(HFD, { acc: v, from: "", to: "" });
        else if (act === "hfs-kind") HFD = hfAs(HFD, v);
        else if (act === "hfs-sub") HFD[el.dataset.k] = v;
        else {
          Object.assign(HFD, hfSide(HFD, HFSIDE, v));
          closePop();
        }
        HFD = histNorm(HFD);
        hfsDraw();
        /* its part went with the choice (what a search picked): the focus goes to the kinds */
        if (act === "hfs-sub" && !hfPart(HFD)) refocus($("#hfs-body"), { act: "hfs-kind", v: "" });
        break;
      case "hfs-from":
      case "hfs-to":
        hfMenu(act === "hfs-from" ? "from" : "to", el);
        break;
      case "hfs-swap":
        if (HFD) HFD = histNorm({ ...HFD, from: HFD.to, to: HFD.from });
        hfsDraw();
        break;
      case "hfs-clear":
        HFD = { ...histBlank(), q: HFD.q, pay: HFD.pay, amt: HFD.amt }; // only the sheet's own choices; words, payee, amount stay
        hfsDraw();
        break;
      case "hfs-show":
        if (!HFD || el.disabled) break;
        HF = { ...HFD };
        closeSheet();
        render();
        break;
      case "hf-del": {
        const chipAt = [...document.querySelectorAll("#app .hchips .hchip")].indexOf(el);
        if (v === "acc")
          Object.assign(HF, { acc: "", from: "", to: "" }); // a side may be the account: both go with it
        else if (v === "from" || v === "to" || v === "pay" || v === "amt") HF[v] = "";
        else if (v === "kind") Object.assign(HF, { kind: "", cat: "", who: "", from: "", to: "" });
        else Object.assign(HF, { cat: "", who: "", from: "", to: "" });
        HF = histNorm(HF);
        findChipGone();
        render();
        histFocus(".hchip", chipAt);
        break;
      }
      case "hf-clear":
        findReset();
        histClear();
        render();
        histFocus(".hfbtn");
        break;
      case "sel-start":
        V.sel = new Set();
        render();
        landFocus(['[data-act="sel-cancel"]']); // the bar's button that ends the selection
        break;
      case "sel-cancel":
        selEnd();
        break;
      case "sel-toggle":
        if (V.sel.has(v)) V.sel.delete(v);
        else V.sel.add(v);
        if (!V.sel.size) selEnd();
        else selSync(el);
        break;
      case "sel-all": {
        const ids = selRows(histList()).map(t => t.id); // a fee goes with its entry; never an archived entry
        V.sel = ids.every(id => V.sel.has(id)) ? new Set() : new Set(ids);
        render();
        break;
      }
      case "sel-cat":
        manyCatSheet([...V.sel]);
        break;
      case "sel-acc":
        manyAccSheet([...V.sel]);
        break;
      case "many-move":
        manyMove();
        break;
      /* archiving asks nothing and is never refused (it changes no balance or loan): the selection goes, with Undo */
      case "sel-arch": {
        if (!V.sel || !V.sel.size) return;
        const ids = [...V.sel],
          to = rowsAround(ids);
        withUndo(T("entries.archived"), () => {
          archiveEntries(ids, true);
          V.sel = null;
        });
        landFocus(to);
        break;
      }
      case "arch-open":
        archOpen();
        break;
      case "arch-back":
        archBack();
        break;
      /* Unarchive (an opened row on the Archived screen, or in search): the entry, with its add-on, is back in History; a
       search keeps listing it, now unmarked */
      case "unarchive": {
        const to = rowsAround([v]),
          l = F && loanSheetOn(F.id) && F.id, // in the loan sheet: it stays, drawn again
          x = F && F.kind === "asset" && $("#sheet .trades") && { id: F.id, peek: PEEK }; // … or an asset's
        withUndo(
          T("archive.back"),
          () => {
            archiveEntries([v], false);
            V.open = "";
          },
          null,
          l ? loanBack(l) : undefined
        );
        if (l) loanRedraw();
        else if (x) assetAgain(x.id, x.peek, $("#sheet .p").scrollTop, v);
        else landFocus(to);
        break;
      }
      case "sel-del": {
        if (!V.sel || !V.sel.size) return;
        const ids = [...V.sel];
        deleteAsk(ids, arch => {
          const no = !arch && loanBlock(ids); // archiving never changes a loan: only Delete can be refused
          if (no) {
            snack(no);
            return;
          }
          /* the rows that went (a deleted loan's payments go with it), archived or not: an add-on is in its entry (as
           Delete in an opened row counts them) */
          let n = 0;
          const to = rowsAround(ids);
          withUndo(
            () => (arch ? T("entries.archived") : T("history.deleted", { count: n })),
            () => {
              n = entryRows(S.txns).length;
              if (arch) archiveEntries(ids, true);
              else deleteEntries(ids);
              n -= entryRows(S.txns).length;
              V.sel = null;
            }
          );
          landFocus(to);
        });
        break;
      }
      case "theme":
        closePop();
        S.settings.theme = v;
        save();
        applyTheme();
        render();
        break;
      case "cat-edit":
        if (v === MORE) moreSheet(el.closest('[data-kind="in"]') ? "in" : "out");
        else if (F && F.kind === "moref") moreEditCat(v);
        else catForm(v);
        break;
      case "cat-new":
        catForm(null, v);
        break;
      case "cat-home":
        catHomeToggle(el);
        break;
      case "home-choose":
        homeSheet(v);
        break;
      case "home-pick":
        homePick(v, el);
        break;
      case "home-new":
        homeNew();
        break;
      case "home-done":
        homeDone();
        break;
      case "more-edit":
        moreEdit(!F.edit);
        break;
      case "more-pick":
        morePick(v, el);
        break;
      case "f-col":
        F.col = v;
        F.cSet = true;
        setPressed("f-col", v);
        prevUpd();
        break;
      case "calc-toggle":
        calcToggle(v, el);
        break;
      case "calc-pos":
        calcTapCaret(v, el, ev.clientX, ev.clientY);
        break;
      case "calc-kbd":
        calcToKeyboard(v);
        break;
      case "calc-key":
        calcKey(v);
        break;
      case "name-hide":
        hideName(v.slice(0, v.indexOf(":")), v.slice(v.indexOf(":") + 1));
        break;
      case "f-payee-pick":
        pickPayee(v);
        break;
      case "f-person-pick": {
        const el2 = $("#f-person");
        if (el2) el2.value = (loan(v) || {}).person || "";
        F.merge = v;
        $("#f-person-sug").hidden = true;
        formPreview(); // the hint and the preview name the tab picked
        if (el2) el2.focus({ preventScroll: true }); // the chips are gone: back to the name, now filled in
        break;
      }
      case "cat-save":
        saveCat();
        break;
      case "cat-del":
        deleteCat();
        break;
      case "cat-mv":
      case "acc-mv":
        pickMoveTo(act, v);
        break;
      case "export":
        exportCsv();
        break;
      case "kept-save": {
        /* one file at a time (the shell saves one at a time): the oldest copy first, gone once saved (the next one is
         offered then) */
        const k = keptKeys().sort()[0];
        saveOut("tally-unreadable-" + today() + ".json", "application/json", localStorage.getItem(k), () => {
          try {
            localStorage.removeItem(k);
          } catch (e) {}
          render();
        });
        break;
      }
      case "lang-open":
        fixReminders("lang"); // Android's language setting for Tally
        break;
      case "kept-del":
        askDialog(
          T("data.kept.deleteQ"),
          T("data.kept.deleteBody"),
          T("common.delete"),
          () => {
            keptKeys().forEach(k => localStorage.removeItem(k));
            render();
          },
          { danger: true }
        );
        break;
      case "backup":
        saveBackup();
        break;
      case "wipe":
        wipeAll();
        break;
    }
  }
);
/* after the tap has been handled (this listener comes after the one above): is something else there now? */
document.addEventListener("click", ev => {
  const up = whatsUp();
  if (ev.detail && (up !== tapWas || sheetSwap)) ghostTap = { x: ev.clientX, y: ev.clientY, t: ev.timeStamp, up };
  sheetSwap = false;
});
/* the calculator and the system keyboard never show together: a text field that isn't the calculator's own closes it */
document.addEventListener(
  "focusin",
  /** @param {FocusEvent & {target: HTMLElement}} ev */ ev => {
    const t = ev.target;
    if (CALC && t !== CALC.inp && t.matches && t.matches("input, textarea, select, [contenteditable]"))
      calcClose(CALC.id, calcToggleBtn(CALC.id));
  }
);
document.addEventListener(
  "input",
  /** @param {InputEvent & {target: HTMLInputElement}} ev */ ev => {
    const id = ev.target.id,
      op = ev.inputType === "insertText" && ev.target.dataset.fill && HINT_OPS[ev.data];
    /* an operator typed first starts from the hint's number (hintFill), else it stays as typed */
    if (op && ev.target.value === ev.data) {
      ev.target.value = "";
      if (!hintFill(ev.target, op)) ev.target.value = ev.data;
    }
    if (ev.target.matches('input[inputmode="decimal"]') && !ev.target.readOnly) formatAmountInput(ev.target, ev);
    if (F && F.kind === "tr" && ["f-amt", "f-toamt", "f-charge"].includes(id)) trPreview();
    else if (F && F.kind === "tx" && ["f-amt", "f-charge"].includes(id)) txPreview();
    else if (F && F.kind === "loan" && ["f-amt", "f-charge", "f-extra", "ed-amt", "ed-charge", "ed-extra"].includes(id))
      loanPreviews();
    else if (F && F.kind === "adj" && id === "f-amt") adjPreview();
    else if (F && F.kind === "trade") tradePreview();
    else if (F && F.kind === "assetf" && ["f-aval", "f-amt", "f-charge"].includes(id)) assetPaidSync();
    else if (id === "f-actual") fixPreview();
    else if (["f-aqty", "f-aunit", "f-aprice"].includes(id)) {
      if (id === "f-aunit") unitSuggest(ev.target.value);
      assetPreview();
    } else if (id === "cur-q") curList(ev.target.value);
    else if (id === "ic-q") icList(ev.target.value);
    else if (id === "find-q") findInput(ev.target.value);
    else if (id === "hx-in") hexPreview();
    else if (id === "f-person" && F && F.kind === "loanf") {
      personMatch();
      formPreview(); // the hint and the preview, which names the person
      personSuggest(ev.target.value);
    } else if (id === "f-payee" && F && F.kind === "tx") payeeSuggest(ev.target.value);
    else if (F && (F.kind === "loanf" || F.kind === "payf") && ["f-amt", "f-charge", "f-extra"].includes(id))
      formPreview();
  }
);
document.addEventListener(
  "change",
  /** @param {Event & {target: HTMLInputElement}} ev */ ev => {
    if (ev.target.id === "restore-file") restoreFile(ev.target);
    else if (ev.target.id === "l-note") {
      loanNoteSave(ev.target);
      snackLetThrough();
    }
  }
);
/* the loan sheet's name field left: the rename is done (loanRenameDone) */
document.addEventListener("focusout", ev => {
  const in_ = e => !!e && !!e.closest && !!e.closest("#l-person, #sheet .joinrow"); // the names to pick are part of it
  if (in_(ev.target) && !in_(ev.relatedTarget)) {
    loanRenameDone(true, true);
    snackLetThrough();
  }
});
document.addEventListener(
  "keydown",
  /** @param {KeyboardEvent & {target: HTMLInputElement}} e */ e => {
    if (e.key === "Escape" && e.target.id === "l-person") loanRenameDone(false);
    else if (e.key === "Escape") goBack();
    else if (e.key === "Enter" && /^(l-person|(l|f|ed)-note)$/.test(e.target.id)) {
      /* the loan sheet's name, and every note: Enter is done with the field, never a payment recorded or a form saved */
      e.preventDefault();
      if (e.target.id === "l-person") loanRenameDone(true);
      else e.target.blur();
    } else if (e.target.classList && e.target.classList.contains("wcol") && /^Arrow(Up|Down)$/.test(e.key)) {
      e.preventDefault();
      wheelStep(e.target.id.slice(3), e.key === "ArrowUp" ? -1 : 1);
    } else if (e.key === "Enter" && (e.target.id === "nt-name" || e.target.id === "hx-in")) {
      e.preventDefault();
      (e.target.id === "nt-name" ? addType : useHex)();
    } else if (e.key === "Enter" && e.target.id === "find-q") {
      if (e.isComposing || e.keyCode === 229) return; // an IME is still composing: Enter is its own
      e.preventDefault();
      findSubmit();
    } else if (e.key === "Enter" && e.target.id === "cur-q") {
      const b = $('#curlist [data-act="cur-pick"]');
      if (b) {
        e.preventDefault();
        b.click();
      }
    } else if (e.key === "Enter" && e.target.id === "ic-emo") {
      e.preventDefault();
      $('#sheet2 [data-act="ic-emo-ok"]').click();
    } else if (e.key === "Enter" && F && e.target.tagName === "INPUT") {
      /* Enter saves the layer the field is in: in the second sheet (editing a loan entry, an emblem search) it never
       saves, or records a payment on, the sheet underneath */
      const two = !!e.target.closest("#sheet2");
      const map = {
        tx: "tx-save",
        tr: "tr-save",
        acc: "fix-save",
        adj: "adj-save",
        accf: "acc-save",
        catf: "cat-save",
        loanf: "loan-save",
        payf: "pay-save",
        loan: "loan-pay",
        assetf: "asset-save",
        asset: "asset-price",
        trade: "trade-save",
      };
      const act = two || F.solo ? (F.kind === "loan" ? "loandraw-save" : "") : map[F.kind],
        b = act && $((two ? "#sheet2" : "#sheet") + ' [data-act="' + act + '"]');
      if (b) {
        e.preventDefault();
        b.click();
      }
    }
  }
);
/* while a sheet or dialog is up, the page behind it doesn't scroll (CSS locks only <html>: see html.lock) */
["#sheet", "#sheet2", "#pop"].forEach(id =>
  new MutationObserver(() => {
    const on = !!($("#sheet").innerHTML || $("#sheet2").innerHTML || $("#pop").innerHTML);
    document.documentElement.classList.toggle("lock", on);
    document.body.classList.toggle("lock", on);
    if (!document.querySelector(".calc:not([hidden])")) document.body.classList.remove("calcopen"); // its sheet went
    layerFocus();
  }).observe($(id), { childList: true })
);
/* Screen readers and keyboards stay in the top layer: what lies behind it is hidden from them (aria-hidden, and inert
   where the WebView knows it), focus moves into a layer as it opens and back to where it was when it closes */
const LAYERS = ["#app", "#nav", "#sheet", "#sheet2", "#pop"],
  focusBack = {};
function layerFocus() {
  let top = -1,
    back = /** @type {{el: HTMLElement, k: any} | null} */ (null);
  LAYERS.forEach((id, i) => {
    const el = $(id),
      on = i > 1 && !!el.innerHTML;
    if (on) top = i;
    if (on && !el.dataset.up) {
      el.dataset.up = "1";
      const a = document.activeElement;
      focusBack[id] = a && a !== document.body ? { el: a, k: focusKey(a) } : null;
      /* a layer opened later covers the message bar: its Undo goes with it, so a tap meant for the layer can't undo
         the last change (a layer opened by that same change, like the list a saved entry came from, keeps it) */
      if (undoFn && Date.now() - SNACK_AT > 300) hideSnack();
    } else if (!on && el.dataset.up) {
      delete el.dataset.up;
      back = back || focusBack[id]; // several closed at once: the lowest one's, as what the others had is gone too
      focusBack[id] = null;
    }
  });
  LAYERS.forEach((id, i) => {
    const el = $(id),
      below = i < top;
    if (below) el.setAttribute("aria-hidden", "true");
    else el.removeAttribute("aria-hidden");
    el.inert = below;
  });
  const land = LAND; // a change took away what had the focus (landFocus)
  LAND = null;
  if (land && landNow(land)) return;
  /* once what lay behind is reachable again: back to where the focus was before the closed layer opened */
  /* (or to the control that replaced it: saving redraws the screen) */
  if (back && back.el.isConnected) back.el.focus({ preventScroll: true });
  else if (back) refocus(document, back.k);
  if (top < 0) {
    /* never the page: what had the focus is gone, or what opened the layer (a loan's row, the loan deleted) */
    if ((land || back) && document.activeElement === document.body) landNow([], true);
    return;
  }
  const t = $(LAYERS[top]);
  if (t.contains(document.activeElement)) return;
  const d = t.querySelector('[role="dialog"], [role="alertdialog"]');
  if (d) {
    d.tabIndex = -1;
    d.focus({ preventScroll: true });
  }
}
/* the ring is laid out in px from the window: redo it when the width changes (not when an upright phone's keyboard
   opens), any screen when the layout changes (rail, two panes, a phone turned sideways), and on a sideways phone when
   the height comes back (a sheet's keyboard closed) */
let lastW = innerWidth,
  lastH = innerHeight;
const sizeClass = () => (phoneLand() ? 3 : innerWidth >= PANES_AT ? 2 : innerWidth >= RAIL_AT ? 1 : 0);
let lastC = sizeClass(),
  resizeT = 0;
addEventListener("resize", resized);
function resized() {
  clearTimeout(resizeT);
  if (LP) {
    resizeT = setTimeout(resized, 150); // a finger holds something: once it lets go
    return;
  }
  const c = sizeClass(),
    w = innerWidth !== lastW,
    hh = innerHeight !== lastH,
    crossed = c !== lastC;
  lastW = innerWidth;
  lastH = innerHeight;
  lastC = c;
  if (w && $("#pop .hmenu")) closePop(); // a menu sits by its button, which has moved
  if (crossed || (w && (V.screen === "home" || V.screen === "settings"))) render();
  else if (hh && c === 3 && V.screen === "home" && !$("#sheet").innerHTML) render();
  else if (pinLike()) histPinSet(); // a new height (search's keyboard): what History or Settings can keep pinned
  fitCal($("#dp") || $("#pd"));
  fitSmRows();
  smFitOpen();
  /* turned with the keypad open: it moved (below the form ↔ beside it), so the field is brought back into view */
  if (CALC && CALC.inp && CALC.inp.isConnected)
    setTimeout(() => {
      if (CALC && CALC.inp.isConnected) calcKeepFieldVisible(CALC.inp, $("#calc-" + CALC.id));
    }, 0);
}
/* Tally left the screen (with Hide after: for so many minutes, hideLater): balances the eye showed, or a tapped account,
   loan or asset showed in its own sheet (PEEK), are hidden again: on the screen, in an open account's or loan's sheet (drawn anew, with what was typed in it put back),
   in an account's or asset's form (a stored figure not changed yet is emptied: Save keeps it), in the entry and lend
   forms' lines, and in a row opened in a sheet (the entries list: closed); a dialog or the ⋮ menu closes (nothing
   saved is lost: a question is asked again by doing it again). With Hide balances off nothing is hidden: nothing
   changes (a sheet left open to check the bank app keeps what is typed). */
function hideAgain() {
  if (BACKTO) BACKTO.hide = true; // the sheet this one goes back to comes back hidden (closeSheet)
  if (!S.settings.hide) {
    SHOW_HIDDEN = false;
    PEEK = "";
    return;
  }
  if (!SHOW_HIDDEN && !PEEK) return;
  SHOW_HIDDEN = false;
  PEEK = "";
  const said = $("#snack .snack span"); // "Sam owes you $50.00", written while it could be seen; its Undo stays
  if (said && /\p{Nd}/u.test(said.textContent)) said.textContent = T("common.saved");
  closePop();
  if ($("#sheet .txo")) {
    V.open = "";
    rowsClose($("#sheet"));
  }
  render();
  if (!$("#sheet").innerHTML || !F) return;
  if (F.kind === "acc" || F.kind === "asset" || (F.kind === "loan" && !F.solo)) {
    const { kind, id } = F;
    keepTyped(() => (kind === "acc" ? accOpen(id) : kind === "asset" ? assetOpen(id) : loanOpen(id, false, true)));
  } else if (F.kind === "assetf") assetHide();
  else if (F.kind === "accf") {
    const el = $("#f-open"),
      kept = F.id && acc(F.id).opening,
      way = F.type === "card" ? -1 : 1; // a card's field shows what it owes
    if (el && el.value.trim() && typeof kept === "number" && evalAmt(el.value) === way * kept) {
      el.value = "";
      el.placeholder = HIDE_DOTS;
      F.keep = true;
    }
  } else if (F.kind === "trade") tradeHide();
  else if (F.kind === "many" && $("#many-sum")) manyAcc(F.account);
  else {
    if (F.kind === "payf") payNames();
    formPreview(); // a spending's or transfer's: its fix option and what the change of kind says, too
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    /* Home's ring is back on Spent, also under an open sheet: the next look never shows income by surprise */
    if (V.ring === "in") {
      V.ring = "out";
      if (V.screen === "home") render();
    }
    if (!hideLater()) hideAgain();
  } else {
    if (SHOWING && !(S.settings.hide && (SHOW_HIDDEN || PEEK))) balancesShow(false);
    catchUpToday();
  }
});
