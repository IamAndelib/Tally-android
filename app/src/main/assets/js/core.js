/*
 * core.js — Shared building blocks: built-in categories and account types, the small inline SVG icons (P / ic), DOM and
 * date helpers, money formatting, the amount parser, and the snackbar / haptic feedback everything else uses.
 */
"use strict";

const CATS = [
  { id: "groceries", name: "Groceries", e: "🛒", c: "#15a06f", i: "shopping_cart", kind: "out" },
  { id: "food", name: "Eating out", e: "🍔", c: "#c98500", i: "restaurant", kind: "out" },
  { id: "transport", name: "Transport", e: "🚌", c: "#0a91b8", i: "directions_bus", kind: "out" },
  { id: "housing", name: "Rent", e: "🏠", c: "#7c9a0d", i: "home", kind: "out" },
  { id: "bills", name: "Bills", e: "📱", c: "#a646c9", i: "receipt_long", kind: "out" },
  { id: "shopping", name: "Shopping", e: "🛍️", c: "#e0578c", i: "shopping_bag", kind: "out" },
  { id: "education", name: "Study", e: "📚", c: "#4b5fd6", i: "school", kind: "out" },
  { id: "health", name: "Health", e: "💊", c: "#e0504f", i: "medication", kind: "out" },
  { id: "fun", name: "Fun", e: "🎬", c: "#2a78d6", i: "movie", kind: "out" },
  { id: "family", name: "Family", e: "🎁", c: "#df5f2b", i: "family_restroom", kind: "out" },
  /* retired (data v8): a new notebook has no Fees, since charges count in their purchase's category or in Charges;
     an older notebook keeps it, its name and its entries (migrate()), and catName() still says it in Tally's language */
  { id: "fees", name: "Fees", e: "🏦", c: "#00897b", i: "account_balance", kind: "out", retired: true },
  { id: "other", name: "Other", e: "🧾", c: "#b0671f", i: "category", kind: "out" },
  { id: "income", name: "Income", e: "💰", c: "#15a06f", i: "payments", kind: "in" },
  { id: "gift", name: "Gift", e: "🎁", c: "#e0578c", i: "redeem", kind: "in" },
  /* the spending Other's emblem (until 1.5.5 add_circle, which looked like an Add button: migrate() moves an untouched
     one over) */
  { id: "otherin", name: "Other", e: "➕", c: "#5f7389", i: "category", kind: "in" },
];
/* rarer ones a new notebook starts with under More (blank()), off Home. A list of their own: an older notebook never gets
   them (migrate() gives back only CATS), and a deleted one stays deleted */
const RARE_CATS = [
  { id: "travel", name: "Travel", e: "✈️", c: "#00897b", i: "flight", kind: "out" },
  { id: "carrepair", name: "Car repair", e: "🔧", c: "#a1887f", i: "car_repair", kind: "out" },
  { id: "vet", name: "Vet", e: "🐾", c: "#689f38", i: "pets", kind: "out" },
  { id: "insurance", name: "Insurance", e: "🛡️", c: "#0288d1", i: "shield", kind: "out" },
  { id: "taxes", name: "Taxes", e: "🏛️", c: "#7c9a0d", i: "account_balance", kind: "out" },
  { id: "haircut", name: "Haircut", e: "💇", c: "#c2185b", i: "content_cut", kind: "out" },
  { id: "furniture", name: "Furniture", e: "🪑", c: "#6a3fb5", i: "chair", kind: "out" },
  { id: "charity", name: "Charity", e: "🤝", c: "#e0504f", i: "volunteer_activism", kind: "out" },
  { id: "freelance", name: "Freelance", e: "💻", c: "#2a78d6", i: "laptop_windows", kind: "in" },
  { id: "interest", name: "Interest", e: "🏦", c: "#c98500", i: "savings", kind: "in" },
  { id: "refund", name: "Refund", e: "↩️", c: "#a646c9", i: "receipt", kind: "in" },
  { id: "sold", name: "Sold things", e: "🏷️", c: "#df5f2b", i: "sell", kind: "in" },
];
/* the built-in category with that id, from either list */
const builtIn = id => CATS.find(d => d.id === id) || RARE_CATS.find(d => d.id === id);
/* a built-in category as a notebook stores it (CATS' marks, like retired, are never saved) */
const catCopy = d => ({ id: d.id, name: d.name, e: d.e, c: d.c, i: d.i, kind: d.kind });
/* colours the built-in categories had before emblems (v<4), to upgrade only untouched ones */
const OLD_CAT_COLS = {
  groceries: "#2E9E6B",
  food: "#E08A2E",
  transport: "#3A7BD5",
  housing: "#8E5BD0",
  bills: "#D04E7C",
  shopping: "#C9A227",
  education: "#2BA3A3",
  health: "#D65A45",
  fun: "#6E7BE0",
  family: "#B8577E",
  fees: "#7A8190",
  other: "#9AA3B2",
  income: "#1D8A62",
  gift: "#B8577E",
  otherin: "#5E8A7A",
};
const OLD_DEFAULT_IDS = [
  "groceries",
  "food",
  "transport",
  "housing",
  "bills",
  "shopping",
  "education",
  "health",
  "fun",
  "fees",
  "family",
  "other",
  "income",
  "transfer",
];
const ICONS = window.TALLY_ICONS || {};
/* a category's name as shown: a built-in one still called by its English default speaks Tally's language (cat.<id>);
   one the user named shows as typed. The stored name stays the English default, so a backup reads the same in every
   version and language. */
const catName = c => {
  const d = builtIn(c.id);
  return d && c.name === d.name ? T("cat." + c.id) : c.name;
};
const TYPES = { bank: "Bank", wallet: "Mobile wallet", cash: "Cash", card: "Credit card", savings: "Savings" };
const P = {
  save: "M17 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7l-4-4zm-5 16a3 3 0 1 1 0-6 3 3 0 0 1 0 6zm3-10H5V5h10v4z",
  left: "M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z",
  right: "M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z",
  back: "M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z",
  swap: "M6.99 11 3 15l3.99 4v-3H14v-2H6.99v-3zM21 9l-3.99-4v3H10v2h7.01v3L21 9z",
  swapv: "M16 17.01V10h-2v7.01h-3L15 21l4-3.99h-3zM9 3 5 6.99h3V14h2V6.99h3L9 3z",
  add: "M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z",
  remove: "M19 13H5v-2h14v2z",
  close: "M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z",
  check: "M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z",
  list: "M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z",
  tune: "M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h2V7h4V5h-4V3h-2v6z",
  down: "M16.59 8.59 12 13.17 7.41 8.59 6 10l6 6 6-6z",
  checked:
    "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z",
  unchecked:
    "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8z",
  delete: "M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z",
  checklist:
    "M22 7h-9v2h9V7zm0 8h-9v2h9v-2zM5.54 11 2 7.46l1.41-1.41 2.12 2.12 4.24-4.24 1.41 1.41L5.54 11zm0 8L2 15.46l1.41-1.41 2.12 2.12 4.24-4.24 1.41 1.41L5.54 19z",
  selectall:
    "M3 5h2V3c-1.1 0-2 .9-2 2zm0 8h2v-2H3v2zm4 8h2v-2H7v2zM3 9h2V7H3v2zm10-6h-2v2h2V3zm6 0v2h2c0-1.1-.9-2-2-2zM5 21v-2H3c0 1.1.9 2 2 2zm-2-4h2v-2H3v2zM9 3H7v2h2V3zm2 18h2v-2h-2v2zm8-8h2v-2h-2v2zm0 8c1.1 0 2-.9 2-2h-2v2zm0-12h2V7h-2v2zm0 8h2v-2h-2v2zm-4 4h2v-2h-2v2zm0-16h2V3h-2v2zM7 17h10V7H7v10zm2-8h6v6H9V9z",
  home: "M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z",
  wallet:
    "M21 18v1c0 1.1-.9 2-2 2H5c-1.11 0-2-.9-2-2V5c0-1.1.89-2 2-2h14c1.1 0 2 .9 2 2v1h-9c-1.11 0-2 .9-2 2v8c0 1.1.89 2 2 2h9zm-9-2h10V8H12v8zm4-2.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z",
  card: "M20 4H4c-1.11 0-1.99.89-1.99 2L2 18c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V6c0-1.11-.89-2-2-2zm0 14H4v-6h16v6zm0-10H4V6h16v2z",
  event:
    "M17 12h-5v5h5v-5zM16 1v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2h-1V1h-2zm3 18H5V8h14v11z",
  schedule:
    "M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z",
  search:
    "M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z",
  history:
    "M13 3c-4.97 0-9 4.03-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42C8.27 19.99 10.51 21 13 21c4.97 0 9-4.03 9-9s-4.03-9-9-9zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12z",
  settings:
    "M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z",
  reset:
    "M12 5V2L8 6l4 4V7c3.31 0 6 2.69 6 6 0 2.97-2.17 5.43-5 5.91v2.02c3.95-.49 7-3.85 7-7.93 0-4.42-3.58-8-8-8zm-6 8c0-1.65.67-3.15 1.76-4.24L6.34 7.34C4.9 8.79 4 10.79 4 13c0 4.08 3.05 7.44 7 7.93v-2.02c-2.83-.48-5-2.94-5-5.91z",
  keyboard:
    "M20 5H4c-1.1 0-1.99.9-1.99 2L2 17c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm-9 3h2v2h-2V8zm0 3h2v2h-2v-2zM8 8h2v2H8V8zm0 3h2v2H8v-2zm-1 2H5v-2h2v2zm0-3H5V8h2v2zm9 7H8v-2h8v2zm0-4h-2v-2h2v2zm0-3h-2V8h2v2zm3 3h-2v-2h2v2zm0-3h-2V8h2v2z",
  edit: "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34a.9959.9959 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z",
  eye: "M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z",
  eyeOff:
    "M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92c1.51-1.26 2.7-2.89 3.43-4.75-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7zM2 4.27l2.28 2.28.46.46C3.08 8.3 1.78 10.02 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27zM7.53 9.8l1.55 1.55c-.05.21-.08.43-.08.65 0 1.66 1.34 3 3 3 .22 0 .44-.03.65-.08l1.55 1.55c-.67.33-1.41.53-2.2.53-2.76 0-5-2.24-5-5 0-.79.2-1.53.53-2.2zm4.31-.78 3.15 3.15.02-.16c0-1.66-1.34-3-3-3l-.17.01z",
  lock: "M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z",
  more: "M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z",
};
const ic = n => '<svg viewBox="0 0 24 24" class="ic" aria-hidden="true"><path d="' + P[n] + '"/></svg>';
/* the Clear selection glyph: Material Symbols' deselect (Rounded, filled; viewBox "0 -960 960 960"), a UI icon kept out
   of icons.js, which is the emblem picker's set */
const DESELECT =
  "M822-50 586-285H345q-24.75 0-42.37-17.63Q285-320.25 285-345v-241L59-812q-9-8.5-9-21.25T58.61-855q9.39-9 21.86-9 12.46 0 21.53 9L865-92q9 9 9 21t-9 21.39Q856-41 843.5-41T822-50ZM526-345 345-526v181h181Zm149-22-60-60v-188H427l-60-60h248q24.75 0 42.38 17.62Q675-639.75 675-615v248ZM293.5-788.68q-8.5-8.67-8.5-21.5 0-12.82 8.68-21.32 8.67-8.5 21.5-8.5 12.82 0 21.32 8.68 8.5 8.67 8.5 21.5 0 12.82-8.68 21.32-8.67 8.5-21.5 8.5-12.82 0-21.32-8.68Zm165 0q-8.5-8.67-8.5-21.5 0-12.82 8.68-21.32 8.67-8.5 21.5-8.5 12.82 0 21.32 8.68 8.5 8.67 8.5 21.5 0 12.82-8.68 21.32-8.67 8.5-21.5 8.5-12.82 0-21.32-8.68Zm165 0q-8.5-8.67-8.5-21.5 0-12.82 8.68-21.32 8.67-8.5 21.5-8.5 12.82 0 21.32 8.68 8.5 8.67 8.5 21.5 0 12.82-8.68 21.32-8.67 8.5-21.5 8.5-12.82 0-21.32-8.68Zm165 0q-8.5-8.67-8.5-21.5 0-12.82 8.68-21.32 8.67-8.5 21.5-8.5 12.82 0 21.32 8.68 8.5 8.67 8.5 21.5 0 12.82-8.68 21.32-8.67 8.5-21.5 8.5-12.82 0-21.32-8.68Zm-660 165q-8.5-8.67-8.5-21.5 0-12.82 8.68-21.32 8.67-8.5 21.5-8.5 12.82 0 21.32 8.68 8.5 8.67 8.5 21.5 0 12.82-8.68 21.32-8.67 8.5-21.5 8.5-12.82 0-21.32-8.68Zm660 0q-8.5-8.67-8.5-21.5 0-12.82 8.68-21.32 8.67-8.5 21.5-8.5 12.82 0 21.32 8.68 8.5 8.67 8.5 21.5 0 12.82-8.68 21.32-8.67 8.5-21.5 8.5-12.82 0-21.32-8.68Zm-660 165q-8.5-8.67-8.5-21.5 0-12.82 8.68-21.32 8.67-8.5 21.5-8.5 12.82 0 21.32 8.68 8.5 8.67 8.5 21.5 0 12.82-8.68 21.32-8.67 8.5-21.5 8.5-12.82 0-21.32-8.68Zm660 0q-8.5-8.67-8.5-21.5 0-12.82 8.68-21.32 8.67-8.5 21.5-8.5 12.82 0 21.32 8.68 8.5 8.67 8.5 21.5 0 12.82-8.68 21.32-8.67 8.5-21.5 8.5-12.82 0-21.32-8.68Zm-660 165q-8.5-8.67-8.5-21.5 0-12.82 8.68-21.32 8.67-8.5 21.5-8.5 12.82 0 21.32 8.68 8.5 8.67 8.5 21.5 0 12.82-8.68 21.32-8.67 8.5-21.5 8.5-12.82 0-21.32-8.68Zm660 0q-8.5-8.67-8.5-21.5 0-12.82 8.68-21.32 8.67-8.5 21.5-8.5 12.82 0 21.32 8.68 8.5 8.67 8.5 21.5 0 12.82-8.68 21.32-8.67 8.5-21.5 8.5-12.82 0-21.32-8.68Zm-660 165q-8.5-8.67-8.5-21.5 0-12.82 8.68-21.32 8.67-8.5 21.5-8.5 12.82 0 21.32 8.68 8.5 8.67 8.5 21.5 0 12.82-8.68 21.32-8.67 8.5-21.5 8.5-12.82 0-21.32-8.68Zm165 0q-8.5-8.67-8.5-21.5 0-12.82 8.68-21.32 8.67-8.5 21.5-8.5 12.82 0 21.32 8.68 8.5 8.67 8.5 21.5 0 12.82-8.68 21.32-8.67 8.5-21.5 8.5-12.82 0-21.32-8.68Zm165 0q-8.5-8.67-8.5-21.5 0-12.82 8.68-21.32 8.67-8.5 21.5-8.5 12.82 0 21.32 8.68 8.5 8.67 8.5 21.5 0 12.82-8.68 21.32-8.67 8.5-21.5 8.5-12.82 0-21.32-8.68Zm165 0q-8.5-8.67-8.5-21.5 0-12.82 8.68-21.32 8.67-8.5 21.5-8.5 12.82 0 21.32 8.68 8.5 8.67 8.5 21.5 0 12.82-8.68 21.32-8.67 8.5-21.5 8.5-12.82 0-21.32-8.68Z";
const icSym = d => '<svg viewBox="0 -960 960 960" class="ic" aria-hidden="true"><path d="' + d + '"/></svg>';
const icDeselect = () => icSym(DESELECT);
/* Material Symbols' archive and unarchive (outlined, the same viewBox): an archive box with an arrow into it (Archive,
   History's way to its archived entries, Archive selected) or out of it (Unarchive), for entries and accounts alike */
const ARCH_BOX =
  "M200-640v440h560v-440H200Zm0 520q-33 0-56.5-23.5T120-200v-499q0-14 4.5-27t13.5-24l50-61q11-14 27.5-21.5T250-840h460q18 0 34.5 7.5T772-811l50 61q9 11 13.5 24t4.5 27v499q0 33-23.5 56.5T760-120H200Zm16-600h528l-34-40H250l-34 40Z";
const icArchive = () => icSym("M480-240l160-160-56-56-64 64v-168h-80v168l-64-64-56 56 160 160Z" + ARCH_BOX);
const icUnarchive = () => icSym("M440-240h80v-168l64 64 56-56-160-160-160 160 56 56 64-64v168Z" + ARCH_BOX);
/* Material Icons' content copy and add to photos (24 px viewBox, as ic()'s): an opened entry's Copy and Duplicate */
const icPath = d => '<svg viewBox="0 0 24 24" class="ic" aria-hidden="true"><path d="' + d + '"/></svg>';
const icCopy = () =>
  icPath(
    "M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"
  );
const icDuplicate = () =>
  icPath(
    "M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H8V4h12v12zm-7-2h2v-3h3V9h-3V6h-2v3h-3v2h3z"
  );
/* Material Symbols' ios share (Rounded, filled, the same viewBox): out of a box and up, Settings' Export */
const icExport = () =>
  icSym(
    "M220-80q-24 0-42-18t-18-42v-469q0-24 18-42t42-18h139q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H220v469h520v-469H599q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h141q24 0 42 18t18 42v469q0 24-18 42t-42 18H220Zm237.5-275.63Q449-364.25 449-377v-427l-67 67q-9 9-21 9t-21.39-9q-8.61-9-8.61-21.5t9-21.5l118-119q5-5 10.13-7 5.14-2 11-2 5.87 0 10.87 2 5 2 10 7l119 119q9 9 9 21.16t-8.61 21Q610-729 597.53-729q-12.46 0-21.53-9l-67-66v427q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63Z"
  );
const $ = s => document.querySelector(s);
const esc = s =>
  String(s ?? "").replace(
    /[&<>"']/g,
    c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );
/* a name inside one of the app's own sentences, isolated: a right-to-left one can't turn the sentence around */
const bdi = s => "<bdi>" + esc(s) + "</bdi>";
const newId = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-5);
const pad = n => String(n).padStart(2, "0");
const iso = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const today = () => iso(new Date());
const parseISO = s => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (s, n) => {
  const d = parseISO(s);
  d.setDate(d.getDate() + n);
  return iso(d);
};
/* whole days from date a to date b (rounded: a daylight-saving day is still one) */
const daysBetween = (a, b) => Math.round((+parseISO(b) - +parseISO(a)) / 864e5);
/* how many days month m ("2026-02") has, and its last date */
const monthDays = m => new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate();
/* a weekday's name in the phone's language, 0 = Sunday (2024-01-07 was one); style "narrow" (M) or "long" (Monday) */
const weekdayName = (d, style) => parseISO(addDays("2024-01-07", d)).toLocaleDateString(DATE_LOC, { weekday: style });
/* the balance check's weekdays, 0 (Sunday) to 6: what was stored, sorted, without any that can't be; none is every day */
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
function weekDays(v) {
  const on = ALL_DAYS.filter(d => Array.isArray(v) && v.includes(d));
  return on.length ? on : ALL_DAYS.slice();
}
/* amounts are kept to 3 decimals, the most any currency uses (dinars); "+ 0" turns −0 into 0 */
const rnd = n => Math.round(n * 1000) / 1000 + 0;
/* a number as plain text ("0.00000001", "1234.5"), never with an exponent as String(1e-8) has: at most dp decimals, and
   no more than the 15 digits a number really keeps (123456789.123, not 123456789.12300000) */
function numText(n, dp = 8) {
  const whole = String(Math.trunc(Math.abs(n))).length,
    s = n.toFixed(Math.max(0, Math.min(dp, 15 - whole))),
    t = s.includes(".") ? s.replace(/\.?0+$/, "") : s;
  return +t === 0 ? "0" : t;
}
/* n kept to dp decimals: an amount's 3, or the 8 of a quantity and its price (a coin's smallest part) */
const keepDp = (n, dp) => (dp === 3 ? rnd(n) : +numText(n, dp));
/* whether the phone has a font for every non-ASCII character of s. A missing glyph ("tofu") draws exactly like a code
   point no font has (U+10FFFD), so compare the two on a tiny canvas; the answer is cached per string. */
const DRAWN = new Map();
let INK0 = null;
function canDraw(s) {
  s = String(s || "");
  if (!/[^\x20-\x7e]/.test(s)) return true;
  if (DRAWN.has(s)) return DRAWN.get(s);
  let ok = true;
  try {
    const cv = document.createElement("canvas"),
      g = cv.getContext("2d");
    cv.width = cv.height = 32;
    const ink = t => {
      g.clearRect(0, 0, 32, 32);
      g.font = "24px Onest, sans-serif";
      g.textBaseline = "middle";
      if (t) g.fillText(t, 4, 16);
      return g.getImageData(0, 0, 32, 32).data.join("");
    };
    INK0 = INK0 || { tofu: ink("\u{10FFFD}"), blank: ink("") };
    ok = [...s]
      .filter(ch => /[^\x20-\x7e]/.test(ch) && !/\s/.test(ch))
      .every(ch => {
        const p = ink(ch);
        return p !== INK0.tofu && p !== INK0.blank;
      });
  } catch (e) {}
  DRAWN.set(s, ok);
  return ok;
}
/* currency signs the phone's data leaves out (Android's web view ships a trimmed copy): the sign each currency has in
   its home country's own locale data (B/. in Panama, S/ in Peru), used only where the phone would show the bare code.
   Only signs no other currency uses, so two accounts never look alike. */
const LOCAL_SYM = {
  ANG: "NAf.",
  AWG: "Afl.",
  BIF: "FBu",
  KES: "Ksh",
  MOP: "MOP$",
  MWK: "MK",
  PAB: "B/.",
  PEN: "S/",
  SCR: "SR",
  TZS: "TSh",
  UGX: "USh",
  VES: "Bs.S",
  XCG: "Cg.",
};
/* f's text for v, with LOCAL_SYM's sign in place of a bare code (f.sym, set in money()); a negative amount's minus is
   the true one, "−", kept on the amount's line (a word joiner), as signed() writes it */
const fmtSym = (f, v) =>
  f.sym || v < 0
    ? f
        .formatToParts(v)
        .map(p => (p.type === "currency" && f.sym ? f.sym : p.type === "minusSign" ? "−\u2060" : p.value))
        .join("")
    : f.format(v);
/* formatters are slow to build and money() runs for every row, so each kind is built once */
const NF = new Map();
/* short: the narrow sign and, from 1,000 up, no cents (Home's ring) */
function money(n, cur, short) {
  cur = cur || S.settings.cur;
  const big = !!short && Math.abs(n) >= 1000,
    k = cur + (short ? (big ? "|s0" : "|s") : "");
  let f = NF.get(k);
  if (!f) {
    const o = /** @type {Intl.NumberFormatOptions} */ ({ style: "currency", currency: cur }); // the currency's own decimals: ¥1,250, $12.50, KD 1.250
    if (short) {
      o.currencyDisplay = "narrowSymbol";
      if (big) {
        o.maximumFractionDigits = 0;
        o.minimumFractionDigits = 0;
      }
    }
    try {
      f = new Intl.NumberFormat(LOC.fmt, o);
      /* a currency sign this phone has no font for (e.g. the Kyrgyz som ⃀) would show as a box: use the code */
      const sym = (f.formatToParts(0).find(p => p.type === "currency") || {}).value;
      if (sym && !canDraw(sym)) f = new Intl.NumberFormat(LOC.fmt, Object.assign(o, { currencyDisplay: "code" }));
      else if (sym === cur && LOCAL_SYM[cur]) f.sym = LOCAL_SYM[cur];
    } catch (e) {
      /* no currency chosen yet (a new notebook), or one this phone doesn't know */
      return (cur ? cur + " " : "") + rnd(n).toLocaleString(LOC.fmt);
    }
    f.dp = 10 ** f.resolvedOptions().maximumFractionDigits;
    NF.set(k, f);
  }
  return fmtSym(f, toDp(n, f.dp));
}
/* Hide balances (Settings → Privacy, #54; docs/specs/plan-limits-cards.md §6.1, §10.6): while S.settings.hide is on,
   every figure that tells what someone has or owes (balances, totals, net worth, asset values, what is left on a loan)
   shows as dots; entry amounts and spending stay. The eye in the top bar shows them (SHOW_HIDDEN) until Tally leaves
   the screen (visibilitychange, events.js) or starts again. What reaches outside Tally (the widget, notifications)
   follows privateOut() (bridge.js: this setting or Lock Tally), never the eye. Hiding is for a glance: tapping an
   account, a loan or an asset opens its own sheet with its figures shown (PEEK, "acc:ID" / "loan:ID" / "asset:ID",
   set by that tap in events.js; the sheet's code passes its key as k), until the sheet closes or Tally leaves the
   screen. */
const HIDE_DOTS = "••••";
let SHOW_HIDDEN = false;
let PEEK = "";
let SHOWING = false; // one showed while Hide balances is on, and the shell knows (balancesShow, bridge.js)
const hidden = k => {
  if (!S.settings.hide) return false;
  const h = !SHOW_HIDDEN && !(k && k === PEEK);
  if (!h && !SHOWING) balancesShow(true);
  return h;
};
const hideFig = (text, k) => (hidden(k) ? HIDE_DOTS : text);
/* a screen reader's words for a figure (an aria-label's part) */
const hideLabel = text => (hidden() ? T("privacy.hiddenLabel") : text);
/* a figure as HTML: while hidden, the dots on screen and "balance hidden" for screen readers */
const figHTML = (text, k) =>
  hidden(k)
    ? '<span aria-hidden="true">' + HIDE_DOTS + '</span><span class="vh">' + TH("privacy.hiddenLabel") + "</span>"
    : esc(text);
/* a whole percentage the phone's way: 12%, 12 %, %12 */
let PCT_NF = null;
const percent = n => (PCT_NF = PCT_NF || new Intl.NumberFormat(LOC.fmt, { style: "percent" })).format(n / 100);
/* n rounded to 1/dp the way Intl shows it: halves away from zero, past float error (1.005 → 1.01), and −0 as 0 */
const toDp = (n, dp) => (Math.sign(n) * Math.round(Math.abs(n) * dp + 1e-7)) / dp + 0;
/* n as money() shows it in that currency: ¥666.667 is 667, $0.004 is 0 */
function shown(n, cur) {
  money(0, cur);
  const f = NF.get(cur || S.settings.cur);
  return f ? toDp(n, f.dp) : rnd(n);
}
/* an amount put into a field (a form for an entry already saved, an amount worked out): the currency's own decimals
   ("4167.50" for 4167.5 dollars, "4167" for yen), more when the amount has more (kept to 3), in the canonical form the
   field groups when the sheet opens */
function amtPre(n, cur) {
  if (n == null || n === "") return "";
  const v = rnd(n);
  money(0, cur);
  const f = NF.get(cur || S.settings.cur),
    dp = f ? Math.round(Math.log10(f.dp)) : 0,
    own = (String(v).split(".")[1] || "").length;
  return f ? v.toFixed(Math.max(dp, own)) : String(v);
}
/* "+$5.00" / "−$5.00": the sign of what's shown, so a rounded-away amount has none, where the phone's language puts it
   (€ −5,00 in Dutch, beside the number in Arabic), as a true minus or a plus, kept on the amount's line (a word joiner) */
const signed = (n, cur) => {
  const v = shown(n, cur);
  if (!v) return money(0, cur);
  const f = NF.get(cur || S.settings.cur),
    sign = (v > 0 ? "+" : "−") + "\u2060";
  if (!f) return sign + money(Math.abs(v), cur); // a currency this phone doesn't know
  return f
    .formatToParts(-Math.abs(v))
    .map(p => (p.type === "minusSign" ? sign : p.type === "currency" && f.sym ? f.sym : p.value))
    .join("");
};
/* the phone's language for dates, on the Gregorian calendar Tally counts in (a phone set to another calendar, such as
   the Persian, Hijri or Buddhist one, would otherwise name a Gregorian month after one of its own), keeping the rest of
   its choices (such as Latin digits in Arabic) */
const gregorian = loc => {
  try {
    return new Intl.Locale(loc, { calendar: "gregory" }).toString();
  } catch (e) {
    return loc.replace(/-u-.*$/, "") + "-u-ca-gregory";
  }
};
const DATE_LOC = (() => {
  try {
    return gregorian(new Intl.DateTimeFormat(LOC.fmt).resolvedOptions().locale);
  } catch (e) {
    return undefined;
  }
})();
function shiftMonth(m, d) {
  let [y, mo] = m.split("-").map(Number);
  mo += d;
  while (mo < 1) {
    mo += 12;
    y--;
  }
  while (mo > 12) {
    mo -= 12;
    y++;
  }
  return y + "-" + pad(mo);
}
/* a date label standing on its own starts with a capital, as a heading does ("Июнь 2026 г.", "Lun. 15 juin") */
const capFirst = s => (s ? s.charAt(0).toLocaleUpperCase(LOC.fmt) + s.slice(1) : s);
function monthLabel(m, always) {
  const [y, mo] = m.split("-").map(Number);
  const o = /** @type {Intl.DateTimeFormatOptions} */ ({ month: "long" });
  /* Greek has the month alone in the form for "of May" (Μαΐου), right only beside a day: the year comes along there */
  if (always || y !== new Date().getFullYear() || /^el\b/.test(DATE_LOC || "")) o.year = "numeric";
  return new Date(y, mo - 1, 1).toLocaleDateString(DATE_LOC, o);
}
/* a day at midnight UTC, for a formatter kept for long: it stays in the time zone it was made in, so a day in the
   phone's own would be named a day early after a flight east. Those formatters and their days are both in UTC. */
const utcDay = d => new Date(d + "T00:00:00Z");
/* toLocaleDateString builds a formatter on every call (History calls this once per day shown): built once instead */
const DAY_DTF = {};
function dayLabel(d) {
  const x = utcDay(d),
    y = x.getUTCFullYear() !== new Date().getFullYear() ? "y" : "n";
  if (!DAY_DTF[y]) {
    const o = /** @type {Intl.DateTimeFormatOptions} */ ({
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
    if (y === "y") o.year = "numeric";
    DAY_DTF[y] = new Intl.DateTimeFormat(DATE_LOC, o);
  }
  return isNaN(+x) ? "" : DAY_DTF[y].format(x); // no date (an open loan without a due day): nothing to write
}
/* a day in full, with its year whichever it is: "Sun, Jun 14, 2026" */
let FULL_DTF = null,
  FULL_KEY = "";
function dayFull(d) {
  const x = utcDay(d);
  if (isNaN(+x)) return "";
  if (FULL_KEY !== String(DATE_LOC)) {
    FULL_KEY = String(DATE_LOC);
    FULL_DTF = new Intl.DateTimeFormat(DATE_LOC, {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }
  return FULL_DTF.format(x);
}
/* a day's name: Today, Yesterday, else "Mon, 15 Jun" */
const dayName = d => (d === today() ? T("day.today") : d === addDays(today(), -1) ? T("day.yesterday") : dayLabel(d));
/* a date range the phone's way: "3 – 9 Jun", "Jun 3 – 9", "28 May – 3 Jun 2025" (the year when it isn't this one) */
function rangeLabel(a, b) {
  const s = parseISO(a),
    e = parseISO(b),
    y = new Date().getFullYear(),
    o = /** @type {Intl.DateTimeFormatOptions} */ ({ day: "numeric", month: "short" });
  if (s.getFullYear() !== y || e.getFullYear() !== y) o.year = "numeric";
  try {
    return new Intl.DateTimeFormat(DATE_LOC, o).formatRange(s, e);
  } catch (x) {
    return s.toLocaleDateString(DATE_LOC, o) + " – " + e.toLocaleDateString(DATE_LOC, o);
  }
}
/* Amount fields write numbers the phone's way: "1,234.5" (en), "1.234,5" (de), "1 234,5" (fr), "1’234.5" (de-CH),
   always in Latin digits (those the keyboard types). Inside, an amount's text is "canonical": "." for the decimal point
   and no grouping, as calcEval() and evalAmt() read it. */
const NUMSEP = (() => {
  let p = [];
  try {
    p = new Intl.NumberFormat(LOC.fmt, { numberingSystem: "latn" }).formatToParts(12345.6);
  } catch (e) {}
  const get = t => (p.find(x => x.type === t) || {}).value;
  const dec = get("decimal") || ".",
    grp = get("group") || "";
  return { dec, grp };
})();
/* a group separator as the phone writes it, or one typed like it (any space for a space, ' for ’) */
const isGrp = ch =>
  !!NUMSEP.grp &&
  (ch === NUMSEP.grp || (/\s/.test(NUMSEP.grp) && /\s/.test(ch)) || (/['’]/.test(NUMSEP.grp) && /['’]/.test(ch)));
/* the integer part grouped as the phone groups it (Indian lakhs, Spanish 4-digit numbers…), digits unchanged */
let GROUPER = null;
function groupInt(n) {
  if (!n || n[0] === "0" || n.length > 15) return n;
  try {
    GROUPER = GROUPER || new Intl.NumberFormat(LOC.fmt, { numberingSystem: "latn", maximumFractionDigits: 0 });
    const out = GROUPER.formatToParts(+n)
      .map(x => (x.type === "integer" ? x.value : x.type === "group" ? NUMSEP.grp : ""))
      .join("");
    return out.replace(new RegExp("[^0-9" + NUMSEP.grp.replace(/[\\\]^-]/g, "\\$&") + "]", "g"), "") === "" ? n : out;
  } catch (e) {
    return n;
  }
}
/* other scripts' digits (Arabic-Indic, Devanagari, Bengali, Thai, Tibetan, Myanmar, Khmer, Mongolian, full-width…)
   as 0–9 */
const DIGIT0 = [
  0x660, 0x6f0, 0x7c0, 0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0xde6, 0xe50, 0xed0, 0xf20,
  0x1040, 0x17e0, 0x1810, 0xff10,
];
const latinDigits = s =>
  String(s ?? "").replace(/[^\x00-\x7f]/g, ch => {
    const c = ch.codePointAt(0),
      z = DIGIT0.find(d0 => c >= d0 && c <= d0 + 9);
    return z != null
      ? String(c - z)
      : c === 0xff0c || c === 0x60c
        ? ","
        : c === 0x66b
          ? NUMSEP.dec
          : c === 0xff0e
            ? "."
            : c === 0x66c
              ? NUMSEP.grp
              : ch;
  });
/* field text → canonical: group separators out, the decimal separator as "." */
function amtCanon(s) {
  let out = "";
  for (const ch of latinDigits(s)) {
    if (isGrp(ch)) continue;
    out += ch === NUMSEP.dec ? "." : ch;
  }
  return NUMSEP.dec === "." ? out.replace(/,/g, "") : out; // an old-style "1,250" where commas aren't the phone's
}
/* canonical → field text: "1234567.891" → "1,234,567.891" (or "1.234.567,891", …) in every number of the text */
function groupDigits(s) {
  return String(s ?? "").replace(/\d+(?:\.\d*)?|\.\d*/g, n => {
    const [i, f] = n.split(".");
    return groupInt(i) + (f != null ? NUMSEP.dec + f : "");
  });
}
/* Amount inputs (every input[inputmode=decimal]) regroup their digits as you type, keeping the caret beside the same
   digit. Either separator key ("." or ",") types the decimal point, or nothing if the number already has one. */
function formatAmountInput(inp, ev) {
  let v = latinDigits(inp.value),
    caret = inp.selectionStart ?? v.length;
  const dec = NUMSEP.dec,
    numCh = ch => /\d/.test(ch) || ch === dec || isGrp(ch),
    typed = latinDigits(ev && ev.data), // "،" or "，" from the keyboard is a comma like ","
    /* text that didn't come key by key: pasted, dropped, or a keyboard's clipboard chip or voice typing at once */
    inserted =
      ev &&
      (/^insertFrom|^insertReplacement/.test(ev.inputType || "") ||
        (ev.inputType === "insertText" && typed.length > 1));
  if (ev && ev.inputType === "insertText" && /^[.,]$/.test(typed) && caret > 0 && v[caret - 1] === typed) {
    const before = v.slice(0, caret - 1),
      after = v.slice(caret);
    let a = before.length,
      b = 0;
    while (a > 0 && numCh(before[a - 1])) a--;
    while (b < after.length && numCh(after[b])) b++;
    const put = (before.slice(a) + after.slice(0, b)).includes(dec) ? "" : dec;
    v = before + put + after;
    caret = before.length + put.length;
  } else if (inserted) {
    /* written elsewhere: the last "." or "," is the decimal point when both appear ("1,234.567", "1.234,56"), when it
       follows a 0 ("0,250") or doesn't stand before exactly 3 digits ("12,50"), or is the only separator and the
       phone's decimal point; otherwise they group thousands ("1,234,567"). A currency sign or code around one amount
       ("$12.50", "12,50 €") goes, with the dot or slash in it ("Rs.500", "kr. 500", "B/. 500"). */
    const p = v
      .replace(/\p{L}[\p{L}\p{M}./]*/gu, "")
      .replace(/\d[\d.,'’\s]*\d|\d/g, n => {
        const last = Math.max(n.lastIndexOf("."), n.lastIndexOf(",")),
          head = n.slice(0, Math.max(last, 0)),
          tail = last < 0 ? "" : n.slice(last + 1),
          once = n.split(n[last]).length === 2,
          frac =
            last >= 0 &&
            (/\./.test(n) && /,/.test(n) ? once : /^0+$/.test(head) || tail.length !== 3 || (once && n[last] === dec));
        if (!/[.,'’\s]/.test(n)) return n;
        return frac ? groupDigits(head.replace(/\D/g, "") + "." + tail) : groupDigits(n.replace(/\D/g, ""));
      })
      .replace(/[^\d.,'’\s+\-−×÷]/g, "")
      .trim();
    if (p !== v) {
      caret += p.length - v.length;
      v = p;
    }
  }
  let keep = 0;
  for (const ch of v.slice(0, caret)) if (!isGrp(ch)) keep++;
  const out = groupDigits(amtCanon(v));
  if (out === inp.value) return;
  inp.value = out;
  let i = 0;
  for (let n = 0; i < out.length && n < keep; i++) if (!isGrp(out[i])) n++;
  try {
    inp.setSelectionRange(i, i);
  } catch (e) {}
}
/* an amount is a finite number below 9 trillion, where doubles still keep its 3 decimals exactly (room for a flat
   priced in Iranian rial; a pasted run of digits would otherwise save as Infinity) */
const amtOk = n => (n != null && isFinite(n) && Math.abs(n) < 9e12 ? n : null);
/* amount field: accepts the field's own text ("1,250.50", or "1.250,50" on a German phone), "12,50" and "12.50" alike,
   quick sums like "12+3.5", and the calculator's own expression ("12×3", "50−5") when Save is tapped with the keypad
   still open. dp: the decimals it keeps (an asset's quantity and price: 8) */
function evalAmt(v, dp = 3) {
  let s = latinDigits(v).replace(/−/g, "-");
  const t = s.replace(/\s+/g, "");
  if (!t) return null;
  /* one separator before one or two digits is the decimal point, whatever the phone writes */
  s = /^[-+]?\d+[.,]\d{1,2}$/.test(t) ? t.replace(",", ".") : amtCanon(s).replace(/\s+/g, "");
  if (/[×÷]/.test(s)) return /^[\d.+\-×÷]+$/.test(s) ? amtOk(calcEval(s, dp)) : null;
  if (!/^[-+]?(\d+\.?\d*|\.\d+)([-+](\d+\.?\d*|\.\d+))*$/.test(s)) return null;
  let tot = 0;
  s.replace(/([-+]?)(\d+\.?\d*|\.\d+)/g, (m, sg, n) => {
    tot += (sg === "-" ? -1 : 1) * parseFloat(n);
    return m;
  });
  return amtOk(keepDp(tot, dp));
}
let snackT = null,
  undoFn = null,
  SNACK_AT = 0;
/* a newer change makes the Undo on screen stale: it goes, the message stays */
function dropUndo() {
  if (!undoFn) return;
  undoFn = null;
  const b = $('#snack [data-act="undo"]');
  if (b) b.remove();
}
function snack(msg, undo) {
  undoFn = undo || null;
  SNACK_AT = Date.now();
  $("#snack").innerHTML =
    '<div class="snack" role="status"><span>' +
    esc(msg) +
    "</span>" +
    (undo ? '<button data-act="undo">' + TH("common.undo") + "</button>" : "") +
    "</div>";
  clearTimeout(snackT);
  snackT = setTimeout(
    () => {
      $("#snack").innerHTML = "";
      undoFn = null;
    },
    undo ? 5000 : 2600
  );
}
/* the message bar lets taps through for a moment: a field saved because something else was tapped shows it in the middle
   of that tap, which is for the button under it */
function snackLetThrough() {
  const el = /** @type {HTMLElement | null} */ ($("#snack .snack"));
  if (!el) return;
  el.style.pointerEvents = "none";
  setTimeout(() => (el.style.pointerEvents = ""), 700);
}
/* the message bar goes now, with its Undo */
function hideSnack() {
  clearTimeout(snackT);
  $("#snack").innerHTML = "";
  undoFn = null;
}
/* FX: one-shot feedback for the next render (FX.row flashes a row, FX.cat pops that category's Home ring tile) */
let FX = {};
/* haptic feedback through Android.haptic(kind, level): the level is Settings → Vibration, 1 (the phone's lightest
   tick) … 5 (a strong pulse); "long" (a long-press) plays one level up. Kinds: "tap" any tap, "key" a keypad key,
   "tick" a drag passing a slot or a swipe, "long" a long-press, "confirm" a save. A plain vibration of the same
   length where the shell has no haptic() (a browser). */
const PULSE_MS = [14, 20, 28, 38, 52]; // per strength 1–5, rising, as MainActivity's pulses
const buzz = kind => {
  if (S.settings.haptics === false) return; // Settings → Look and feel → Vibration
  const level = S.settings.hapticLevel || 3; // 1 (very light) … 5 (very strong)
  try {
    if (window.Android && Android.haptic) Android.haptic(kind, level);
    else if (navigator.vibrate) navigator.vibrate(PULSE_MS[Math.min(5, level + (kind === "long" ? 1 : 0)) - 1]);
  } catch (e) {}
};
/* short label for date fields: Today / Yesterday / Tomorrow / 22 Sep (year only if not this year) */
function shortDay(d) {
  const t = today();
  if (d === t) return T("day.today");
  if (d === addDays(t, -1)) return T("day.yesterday");
  if (d === addDays(t, 1)) return T("day.tomorrow");
  return monthDay(d);
}
/* a day as a date, never Today or Yesterday (for "on {{date}}"): 22 Sep, the year only if not this year */
function monthDay(d) {
  const x = parseISO(d),
    o = /** @type {Intl.DateTimeFormatOptions} */ ({ day: "numeric", month: "short" });
  if (x.getFullYear() !== new Date().getFullYear()) o.year = "numeric";
  return x.toLocaleDateString(DATE_LOC, o);
}
/* the time of day of timestamp ts (when an entry was written down), written as every time is (timeLabel: 09:05 or
   9:05 AM, on the clock Settings → Region chose) */
const clockTime = ts => {
  const d = new Date(ts);
  return timeLabel(pad(d.getHours()) + ":" + pad(d.getMinutes()));
};
/* ISO dates (YYYY-MM-DD) sort as plain strings; localeCompare runs ICU collation on every comparison */
const cmpDay = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
/* oldest first: by day, then by when written (the order balances add entries up in) */
const byOldest = (a, b) => cmpDay(a.date, b.date) || (a.ts || 0) - (b.ts || 0);
/* newest first; a fee saved with its transfer's own time (before 1.4) comes just above it, as balances count it */
const byNewest = (a, b) => cmpDay(b.date, a.date) || (b.ts || 0) - (a.ts || 0) || (b.feeOf ? 1 : 0) - (a.feeOf ? 1 : 0);
