# Ελληνικά (el)

**Status: contributed** by [OuiDelaportas](https://github.com/OuiDelaportas) for Tally 1.5.6. The texts added since
(deleting an account, assets by quantity, the earlier backups) are drafts that follow its words; the notes at the end
list what to check first.

## Tone and address

Tally addresses the user with the polite plural (*προσθέστε*, *επιλέξτε*, *οφείλετε*). Buttons are mostly nouns
(*Αποθήκευση*, *Διαγραφή*, *Μεταφορά*), hints and messages speak to the user. A question to confirm starts with
*Να* (*Να διαγραφεί αυτή η καταχώριση;*). The question mark is `;`, quotes are « … ».

The user's own names are never inflected. A word before them takes the case instead (*ο λογαριασμός {{name}}*, *του
λογαριασμού {{account}}*), a person gets both genders (*στον/στην {{who}}*), and where neither fits a colon does
(*{{month}}: δεν υπήρξαν έξοδα*), as a month's name comes in the nominative.

## Terms

| English | Ελληνικά |
|---|---|
| entry | καταχώριση |
| account | λογαριασμός |
| balance | υπόλοιπο |
| balance fix | διόρθωση υπολοίπου |
| spending / spent | έξοδα (one entry: έξοδο) / δαπανήθηκαν, ξοδέψατε |
| money in / received / income | έσοδα (one entry: έσοδο) |
| transfer | μεταφορά |
| charge / transfer charge | χρέωση / χρέωση μεταφοράς |
| extra | επιπλέον ποσό |
| loan / borrowed | δάνειο / δανειστήκατε |
| lending / lent | δανεισμός / δανείσατε |
| paid back / got back | εξοφλήσατε / σάς επιστράφηκαν |
| due | λήξη (*Λήγει στις …*, *Χωρίς ημερομηνία λήξης*) |
| written off / forgiven | διαγράφηκε ως ανεπίδεκτο είσπραξης / χαρίστηκε |
| cleared | εξοφλήθηκε, εξοφλημένο |
| asset | περιουσιακό στοιχείο |
| quantity / unit / price of 1 | ποσότητα / μονάδα / τιμή για 1 |
| buy more / sell / sold | αγορά κι άλλου / πώληση / πουλήθηκε |
| Assets / Liabilities (the tabs) | Περιουσία / Οφειλές |
| net worth | καθαρή περιουσία |
| category | κατηγορία |
| archive / archived / unarchive | αρχειοθέτηση / αρχειοθετημένο / άρση αρχειοθέτησης |
| backup / auto backup / restore | αντίγραφο ασφαλείας / αυτόματο αντίγραφο ασφαλείας / επαναφορά |
| evening nudge | βραδινή υπενθύμιση |
| balance check | έλεγχος υπολοίπων |
| notebook | σημειωματάριο |

## For reviewers

- **Texts added after the contribution**: everything under `trade.*`, `asset.*` about quantities and prices, `restore.earlier`,
  `restore.days*`, `restore.dayQ`, and deleting or moving an account (`account.delete*`, `account.move*`,
  `account.keep*`, `tx.moved*`).
- **Changed from the contribution**: *Καλό απόγευμα* for the afternoon and *Καλησπέρα* for the evening; “below zero”
  is *κάτω από το μηδέν* (*θα μηδενίσει* says it becomes zero); “Back in History”, the message after Unarchive, is
  *Ξανά στο Ιστορικό*.
- **Bills** (*cat.bills*) and **accounts** are both *Λογαριασμοί*. Check it is clear enough on the ring.
- **The two tabs** were *Περιουσιακά στοιχεία* and *Υποχρεώσεις*: too long for the title on a 320px phone with large
  text.
- **Written off**: *ανεπίδεκτο είσπραξης* is exact but long and formal for a small label.
