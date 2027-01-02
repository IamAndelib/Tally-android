package app.tally.expenses;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.provider.DocumentsContract;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The daily automatic backup: one file, "Tally backup.json", in a folder the user picked once (kept after Tally is
 * uninstalled), rewritten at the chosen time whenever the data changed since. The page mirrors its data to
 * files/snapshot.json (Android.setBackupData) after every save while auto backup is on, so the alarm needs no WebView.
 * Beside it, one file for each of the last {@link #DAYS} days that were backed up ("Tally backup 2026-12-14.json"), so a
 * mistake noticed days later isn't in the only copy.
 * The file is exactly the manual backup, so Settings → Restore reads it (natively: readAuto, MainActivity's picker).
 * An empty state (after "Delete all data", or a start that couldn't read the saved data) never overwrites it.
 */
public class BackupReceiver extends BroadcastReceiver {
    static final String A_BACKUP = "app.tally.expenses.BACKUP";
    static final String NAME = "Tally backup.json", TEMP = "Tally backup (new).json";
    /** How many days keep a file of their own. */
    static final int DAYS = 7;
    /** A day's file: these and no others are ever deleted (the oldest beyond DAYS), whatever else the folder holds. */
    private static final Pattern DAY_FILE = Pattern.compile("Tally backup ([0-9]{4}-[0-9]{2}-[0-9]{2})\\.json");
    /**
     * What went wrong, as a code: kept in prefs and handed to the page, which says it in its language (native.err.*);
     * the notification says it with R.string.bk_err_*. Never a sentence, so a language change finds no stale English.
     */
    static final String E_NO_FOLDER = "no_folder", E_NOT_READY = "not_ready", E_NOTHING = "nothing",
            E_UNWRITABLE = "unwritable", E_WRITE = "write_failed", E_TEMP = "saved_temp", E_NO_ACCESS = "no_access",
            E_GONE = "folder_gone", E_NO_FILE = "no_file", E_READ = "read_failed";
    /** the problems that need the folder picked again (the notification says so) */
    private static final List<String> FOLDER_ERRORS = Arrays.asList(E_NO_FOLDER, E_UNWRITABLE, E_NO_ACCESS, E_GONE);
    private static final String PREFS = "tally_backup";
    private static final int REQ = 3, NOTE_ID = 3;
    /** The largest notebook mirrored or backup read back: at about 130 bytes an entry, far past years of daily
     *  entries (a real one is a few hundred KB); anything larger isn't a notebook. */
    static final int MAX = 64 * 1024 * 1024;
    /** snapshot.json and its "dirty" mark: held only for quick file work, so a save never waits on a slow folder */
    private static final Object DATA = new Object();
    /** one write (and read-back) of the backup file, or read of it, at a time */
    private static final Object RUN = new Object();
    /** bumped by every setData that changed the snapshot: a save during a backup's write stays "not backed up" */
    private static int gen;
    /** a daily backup is under way in this process: the "began" mark is its own (see schedule) */
    private static volatile boolean running;
    /** the thread a daily backup runs on */
    static final String THREAD = "backup";
    /** ms between two looks into a folder whose app is still loading its list */
    static long loadWait = 1000;
    /** until when this backup or restore waits for such a folder (under RUN): ten looks in all */
    private static long waitUntil;
    /** A look ended with the folder still loading: what it didn't show may be there all the same. */
    private static boolean unsure;

    private static void startWait() {
        waitUntil = SystemClock.elapsedRealtime() + 10 * loadWait;
        unsure = false;
    }

    /** What snapshot.json holds, once read or written (under DATA): compared in memory, not re-read at every save. */
    private static String held;

    @Override
    public void onReceive(Context ctx, Intent in) {
        if (!A_BACKUP.equals(in.getAction())) return;
        final PendingResult pr = goAsync();
        final Context app = ctx.getApplicationContext();
        new Thread(() -> {
            try {
                // the next one first: if Android ends this process mid-write, tomorrow's backup is still armed
                running = true;
                prefs(app).edit().putLong("ran", System.currentTimeMillis()).putBoolean("began", true).apply();
                schedule(app);
                String err = run(app, false);
                if (err != null) failed(app, err);
            } catch (Throwable e) { // out of memory on a small phone: never a crash; tomorrow's is armed
                prefs(app).edit().putString("error", E_WRITE).apply();
                failed(app, E_WRITE);
            } finally {
                prefs(app).edit().remove("began").apply();
                running = false;
                pr.finish();
            }
        }, THREAD).start();
    }

    /** "Tally couldn't back up": a lost folder needs a new pick; otherwise Settings says what happened. */
    private static void failed(Context ctx, String err) {
        ReminderReceiver.show(ctx, ReminderReceiver.CH_BACKUP, NOTE_ID, ctx.getString(R.string.bk_failed),
                errorText(ctx, err) + " " + ctx.getString(FOLDER_ERRORS.contains(err) ? R.string.bk_tap_folder : R.string.bk_tap_settings),
                ReminderReceiver.openApp(ctx, "backup", NOTE_ID), null);
    }

    // ---------- called from the page (MainActivity bridge) ----------

    /** {on, h, m}: arms (or cancels) the daily alarm; turning it off also drops the mirrored data. */
    static void setConfig(Context ctx, String json) {
        try {
            JSONObject o = new JSONObject(json);
            SharedPreferences p = prefs(ctx);
            SharedPreferences.Editor e = p.edit().putBoolean("on", o.optBoolean("on")).putInt("h", o.optInt("h", 23))
                    .putInt("m", o.optInt("m", 0));
            // just switched on: the first backup comes at the set time, not at once (see schedule)
            if (o.optBoolean("on") && !p.getBoolean("on", false)) e.putLong("ran", System.currentTimeMillis());
            e.apply();
            if (!o.optBoolean("on")) {
                synchronized (DATA) {
                    snapshot(ctx).delete();
                    held = null;
                }
                clearNotice(ctx);
            }
        } catch (JSONException ignored) { }
        schedule(ctx);
    }

    /** The page's latest data (JSON.stringify(S)): written atomically, and marked as not backed up yet. */
    static void setData(Context ctx, String json) {
        if (json == null || json.length() > MAX) return; // never a real notebook: a backup couldn't be read back anyway
        synchronized (DATA) {
            File f = snapshot(ctx), tmp = new File(f.getPath() + ".tmp");
            if (held == null) held = read(f);
            if (json.equals(held)) return; // unchanged (e.g. every app start): nothing new to back up, no write
            try (OutputStream os = new FileOutputStream(tmp)) {
                os.write(json.getBytes(StandardCharsets.UTF_8));
            } catch (IOException e) {
                return;
            }
            if (tmp.renameTo(f)) {
                held = json;
                gen++;
                prefs(ctx).edit().putBoolean("dirty", true).apply();
            }
        }
    }

    /** A folder picked with ACTION_OPEN_DOCUMENT_TREE (its permission already taken): remembered, and the old one released. */
    static void setFolder(Context ctx, Uri tree) {
        SharedPreferences p = prefs(ctx);
        String old = p.getString("tree", null);
        if (old != null && !old.equals(tree.toString())) {
            try {
                ctx.getContentResolver().releasePersistableUriPermission(Uri.parse(old),
                        Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            } catch (SecurityException ignored) { }
        }
        SharedPreferences.Editor e = p.edit().putString("tree", tree.toString()).putString("label", providerName(ctx, tree))
                .putBoolean("dirty", true).putLong("ran", System.currentTimeMillis()).remove("error");
        // another folder: nothing of this install's is in it yet (the page asks before writing over what is there)
        if (old == null || !old.equals(tree.toString())) e.remove("last");
        e.apply();
        clearNotice(ctx);
        schedule(ctx);
    }

    /** Takes away the "Tally couldn't back up" notification. */
    private static void clearNotice(Context ctx) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(NOTE_ID);
    }

    /**
     * {on, folder, usable, last (ms, 0 = never), error} for Settings and Restore. The folder is remembered while auto backup is off;
     * usable = Tally still holds its write permission, so switching auto backup back on needs no new pick.
     */
    static String status(Context ctx) {
        SharedPreferences p = prefs(ctx);
        String tree = p.getString("tree", null);
        boolean usable = false;
        for (UriPermission u : ctx.getContentResolver().getPersistedUriPermissions()) {
            if (tree != null && u.isWritePermission() && tree.equals(u.getUri().toString())) usable = true;
        }
        try {
            return new JSONObject().put("on", p.getBoolean("on", false)).put("folder", folderLabel(ctx, p)).put("usable", usable)
                    .put("last", p.getLong("last", 0)).put("error", p.getString("error", "")).toString();
        } catch (JSONException e) {
            return "{}";
        }
    }

    // ---------- the backup ----------

    static boolean on(Context ctx) {
        SharedPreferences p = prefs(ctx);
        return p.getBoolean("on", false) && p.getString("tree", null) != null;
    }

    static void schedule(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        SharedPreferences p = prefs(ctx);
        // the last one was cut short: Android ended the process. Settings says so, and it counts as not run (see below)
        if (!running && p.getBoolean("began", false)) {
            p.edit().remove("began").putLong("ran", 0).putString("error", E_WRITE).apply();
        }
        Intent i = new Intent(ctx, BackupReceiver.class).setAction(A_BACKUP);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, REQ, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (on(ctx)) {
            int h = p.getInt("h", 23), m = p.getInt("m", 0);
            long now = System.currentTimeMillis(), at = ReminderReceiver.nextAt(h, m),
                    due = ReminderReceiver.dayAt(0, h, m).getTimeInMillis();
            if (due > now) due = ReminderReceiver.dayAt(-1, h, m).getTimeInMillis();
            // the backup time passed without a run (the phone was off, or re-arming at a start or a reboot replaced an
            // alarm still waiting, e.g. an inexact one), with changes not backed up: in a minute, not a day later
            if (p.getBoolean("dirty", false) && p.getLong("ran", now) < due) at = now + 60_000;
            ReminderReceiver.arm(am, at, pi);
        } else {
            am.cancel(pi);
        }
        Widgets.midnight(ctx);
    }

    /**
     * Writes the backup file when the data changed since the last one (or always, with {@code force}: "Back up now").
     * Returns null when done or when there was nothing to do, else a short reason.
     */
    static String run(Context ctx, boolean force) { return run(ctx, force, System.currentTimeMillis()); }

    /** The same at {@code now}: the day whose file it writes, and when the last backup was. */
    static String run(Context ctx, boolean force, long now) {
        synchronized (RUN) {
            startWait();
            SharedPreferences p = prefs(ctx);
            String tree = p.getString("tree", null);
            if (tree == null) return E_NO_FOLDER;
            String data;
            int g;
            synchronized (DATA) {
                data = read(snapshot(ctx));
                g = gen;
            }
            if (data == null) return force ? E_NOT_READY : null;
            if (!force && !p.getBoolean("dirty", false)) return null;
            if (!worthKeeping(data)) return force ? E_NOTHING : null;
            String err = write(ctx, Uri.parse(tree), data.getBytes(StandardCharsets.UTF_8), now);
            synchronized (DATA) {
                SharedPreferences.Editor e = p.edit();
                if (err == null) {
                    e.putLong("last", now).remove("error");
                    if (gen == g) e.putBoolean("dirty", false); // saved again meanwhile: still to back up
                } else e.putString("error", err);
                e.apply();
            }
            if (err == null) clearNotice(ctx); // an earlier "couldn't back up" no longer applies
            return err;
        }
    }

    /**
     * Writes {@code bytes} as NAME in the folder. NAME stays one and the same document, rewritten in place: replacing
     * it (delete + rename) left the picker's index with a stale size, and then WebView refused to read it for Restore.
     * The data goes to TEMP first and is read back; only then is NAME rewritten and read back, and TEMP deleted. If
     * NAME can't be written, TEMP stays as a full copy. The day's own file comes last (keepDay).
     */
    private static String write(Context ctx, Uri tree, byte[] bytes, long now) {
        ContentResolver cr = ctx.getContentResolver();
        try {
            Uri dir = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
            Uri tmp = find(cr, tree, TEMP);
            // TEMP from last time is the only whole copy (NAME couldn't be written): the day's file holds the new
            // backup before it is written over
            if (tmp != null && whole(cr, tmp) && !whole(cr, find(cr, tree, NAME))) {
                Uri day = find(cr, tree, dayName(now));
                if (day == null) day = DocumentsContract.createDocument(cr, dir, "application/json", dayName(now));
                if (day == null || !put(cr, day, bytes)) return E_WRITE;
            }
            if (tmp == null) tmp = DocumentsContract.createDocument(cr, dir, "application/json", TEMP);
            if (tmp == null) return E_UNWRITABLE;
            if (!put(cr, tmp, bytes)) return E_WRITE;
            Uri main = find(cr, tree, NAME);
            if (main == null) main = DocumentsContract.createDocument(cr, dir, "application/json", NAME);
            if (main == null || !put(cr, main, bytes)) return E_TEMP;
            // the backup is written and checked: a temp file the provider won't delete is no failure
            try { DocumentsContract.deleteDocument(cr, tmp); } catch (Exception ignored) { }
            try { keepDay(cr, tree, dir, bytes, dayName(now)); } catch (Exception ignored) { } // NAME is safe: this is no failure
            return null;
        } catch (SecurityException e) {
            return E_NO_ACCESS;
        } catch (Exception e) { // FileNotFoundException, IllegalArgumentException: the folder or card is gone, or full
            return answers(cr, tree) ? E_WRITE : E_GONE;
        }
    }

    /** Whether {@code doc} is there and holds a backup worth keeping. */
    private static boolean whole(ContentResolver cr, Uri doc) {
        try {
            return doc != null && worthKeeping(new String(readDoc(cr, doc, MAX), StandardCharsets.UTF_8));
        } catch (IOException e) {
            return false;
        }
    }

    /**
     * Today's file with the same backup, written in place and read back; only once it is there do the oldest days beyond
     * the newest DAYS go. Today's own stays even when the clock was set back and it looks the oldest.
     */
    private static void keepDay(ContentResolver cr, Uri tree, Uri dir, byte[] bytes, String today) throws IOException {
        Uri doc = find(cr, tree, today);
        if (doc == null) doc = DocumentsContract.createDocument(cr, dir, "application/json", today);
        if (doc == null || !put(cr, doc, bytes)) return;
        TreeMap<String, Uri> days = days(cr, tree);
        days.remove(dayOf(today));
        while (days.size() > DAYS - 1) DocumentsContract.deleteDocument(cr, days.pollFirstEntry().getValue());
    }

    /** The file of the day {@code ms} falls on, by the phone's own clock: "Tally backup 2026-12-14.json". */
    static String dayName(long ms) {
        return "Tally backup " + new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(new Date(ms)) + ".json";
    }

    /** The day ("2026-12-14") whose file is called {@code name}, or null when it isn't a day's file. */
    private static String dayOf(String name) {
        Matcher m = DAY_FILE.matcher(name == null ? "" : name);
        return m.matches() ? m.group(1) : null;
    }

    /** The days' files in the picked folder, by day, oldest first. */
    private static TreeMap<String, Uri> days(ContentResolver cr, Uri tree) {
        TreeMap<String, Uri> out = new TreeMap<>();
        listAll(cr, tree, (name, doc) -> {
            String day = dayOf(name);
            if (day != null) out.put(day, doc);
            return false;
        });
        return out;
    }

    /** Whether the picked folder is still there: it can be listed. */
    private static boolean answers(ContentResolver cr, Uri tree) {
        try {
            find(cr, tree, NAME);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * Replaces a document's content with {@code bytes} and reads it back: true only if it now holds exactly those
     * bytes. "rw" + truncate first, since a bare "w" doesn't truncate on some Android versions (a shorter backup
     * would keep the old tail and stop being valid JSON); "wt" where "rw" isn't offered.
     */
    static boolean put(ContentResolver cr, Uri doc, byte[] bytes) {
        boolean wrote = false;
        try {
            ParcelFileDescriptor pfd = cr.openFileDescriptor(doc, "rw");
            if (pfd != null) {
                // the stream owns the descriptor and closes it once (a second close would trip Android's fd checks)
                try (FileOutputStream os = new ParcelFileDescriptor.AutoCloseOutputStream(pfd)) {
                    os.write(bytes);
                    os.getChannel().truncate(bytes.length);
                    os.getFD().sync();
                    wrote = true;
                }
            }
        } catch (Exception ignored) { } // not a seekable file (a cloud or pipe provider): try "wt"
        if (!wrote) {
            try (OutputStream os = cr.openOutputStream(doc, "wt")) {
                if (os == null) return false;
                os.write(bytes);
            } catch (Exception e) {
                return false;
            }
        }
        try {
            return Arrays.equals(readDoc(cr, doc, bytes.length + 1), bytes);
        } catch (IOException e) {
            return false;
        }
    }

    /** A document's bytes, reading at most {@code max} (a longer one throws). Used for Restore too. */
    static byte[] readDoc(ContentResolver cr, Uri doc, int max) throws IOException {
        try (InputStream in = cr.openInputStream(doc)) {
            if (in == null) throw new IOException("no stream");
            return readAll(in, max);
        }
    }

    private static byte[] readAll(InputStream in, int max) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        for (int r; (r = in.read(buf)) != -1; ) {
            out.write(buf, 0, r);
            if (out.size() > max) throw new IOException("too big");
        }
        return out.toByteArray();
    }

    /**
     * The auto backup file's text for Settings → Restore and a newly picked folder, read straight from the folder:
     * {text, when (ms, the last backup)} or {error}, with none: true when the folder holds no backup file. Either way
     * days: the days with a file of their own, newest first, when the folder can be listed (readDay reads one).
     * A whole TEMP is read before NAME: the copy write() leaves when NAME couldn't be written, so the newer one.
     */
    static String readAuto(Context ctx) {
        synchronized (RUN) { // never half-way through a backup's rewrite of the file
            startWait();
            return readAutoNow(ctx);
        }
    }

    private static String readAutoNow(Context ctx) {
        SharedPreferences p = prefs(ctx);
        String tree = p.getString("tree", null);
        JSONObject o = new JSONObject();
        try {
            try {
                if (tree == null) return o.put("error", E_NO_FOLDER).toString();
                List<String> days = new ArrayList<>(days(ctx.getContentResolver(), Uri.parse(tree)).keySet());
                Collections.reverse(days);
                o.put("days", new JSONArray(days));
                String text = null;
                long when = p.getLong("last", 0);
                IOException unread = null;
                try {
                    text = text(ctx, tree, NAME);
                } catch (IOException e) { // there, but it can't be opened
                    unread = e;
                }
                // the copy is there only when the last backup got no further than it: never older than NAME
                String copy = null;
                try {
                    copy = text(ctx, tree, TEMP);
                } catch (IOException ignored) { // NAME is all there is then
                } catch (RuntimeException e) { // the folder's app failed: NAME, if it was read, is enough
                    if (text == null) throw e;
                }
                if (copy != null && !copy.equals(text) && worthKeeping(copy)) {
                    text = copy;
                    when = 0; // newer than the last one that went well
                }
                if (text == null && unread != null) throw unread;
                if (text == null && unsure) return o.put("error", E_READ).toString(); // not "none": the page asks first
                if (text == null) return o.put("none", true).put("error", E_NO_FILE).toString();
                return o.put("text", text).put("when", when).toString();
            } catch (SecurityException e) {
                return o.put("error", E_NO_ACCESS).toString();
            } catch (Exception e) {
                return o.put("error", E_READ).toString();
            }
        } catch (JSONException e) {
            return "{}";
        }
    }

    /** The text of a file in the picked folder, or null when there is none of that name. */
    private static String text(Context ctx, String tree, String name) throws IOException {
        Uri doc = find(ctx.getContentResolver(), Uri.parse(tree), name);
        return doc == null ? null : new String(readDoc(ctx.getContentResolver(), doc, MAX), StandardCharsets.UTF_8);
    }

    /** The backup of {@code day} ("2026-12-14", one readAuto listed): {text, day} or {error}. */
    static String readDay(Context ctx, String day) {
        JSONObject o = new JSONObject();
        String tree = prefs(ctx).getString("tree", null), name = "Tally backup " + day + ".json";
        try {
            try {
                if (tree == null) return o.put("error", E_NO_FOLDER).toString();
                if (dayOf(name) == null) return o.put("error", E_NO_FILE).toString(); // not a day: nothing is looked up
                synchronized (RUN) {
                    startWait();
                    String text = text(ctx, tree, name);
                    if (text == null) return o.put("error", E_NO_FILE).toString();
                    return o.put("text", text).put("day", day).toString();
                }
            } catch (SecurityException e) {
                return o.put("error", E_NO_ACCESS).toString();
            } catch (Exception e) {
                return o.put("error", E_READ).toString();
            }
        } catch (JSONException e) {
            return "{}";
        }
    }

    /** A file directly in the picked folder, by its exact name. */
    private static Uri find(ContentResolver cr, Uri tree, String name) {
        Uri[] found = {null};
        listAll(cr, tree, (n, doc) -> {
            if (name.equals(n)) found[0] = doc;
            return found[0] != null;
        });
        return found[0];
    }

    /** list(), again while a cloud folder is still loading its files, until the wait of this backup or restore is over. */
    private static void listAll(ContentResolver cr, Uri tree, Each each) {
        while (list(cr, tree, each)) {
            if (SystemClock.elapsedRealtime() >= waitUntil) {
                unsure = true;
                return;
            }
            SystemClock.sleep(loadWait);
        }
    }

    /** Handed each file of a folder; true ends the listing. */
    private interface Each { boolean file(String name, Uri doc); }

    /** Whether the folder's app is still loading: more files may be there than it handed out. */
    private static boolean list(ContentResolver cr, Uri tree, Each each) {
        Uri kids = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
        String[] cols = {DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME};
        try (Cursor c = cr.query(kids, cols, null, null, null)) {
            if (c == null) throw new IllegalStateException("no answer"); // not the same as an empty folder
            while (c.moveToNext()) {
                if (each.file(c.getString(1), DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0)))) return false;
            }
            Bundle more = c.getExtras();
            return more != null && more.getBoolean(DocumentsContract.EXTRA_LOADING);
        }
    }

    /**
     * The folder as Settings names it, in the app's language at the time it's read: "Documents/Tally" for phone
     * storage, "SD card/Backups" for a card, else the folder's own name from its app (remembered when it was picked).
     */
    private static String folderLabel(Context ctx, SharedPreferences p) {
        String t = p.getString("tree", null);
        if (t == null) return "";
        try {
            Uri tree = Uri.parse(t);
            String id = DocumentsContract.getTreeDocumentId(tree);
            int colon = id.indexOf(':');
            if ("com.android.externalstorage.documents".equals(tree.getAuthority()) && colon >= 0) {
                String path = id.substring(colon + 1);
                if (id.startsWith("primary:")) return path.isEmpty() ? ctx.getString(R.string.bk_folder_phone) : path;
                // Android 10's "Documents" root in the picker (phone storage too)
                if (id.startsWith("home:"))
                    return path.isEmpty() ? ctx.getString(R.string.bk_folder_docs) : ctx.getString(R.string.bk_folder_docs_path, path);
                return path.isEmpty() ? ctx.getString(R.string.bk_folder_sd) : ctx.getString(R.string.bk_folder_sd_path, path);
            }
        } catch (Exception ignored) { }
        String name = p.getString("label", "");
        // "Chosen folder": what Tally 1.4.1 and earlier stored when the folder's app gave no name
        return name.isEmpty() || "Chosen folder".equals(name) ? ctx.getString(R.string.bk_folder_other) : name;
    }

    /** The folder's own name, from the app it lives in (a cloud drive's folder), or "" when it has none. */
    private static String providerName(Context ctx, Uri tree) {
        try {
            Uri doc = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
            String[] cols = {DocumentsContract.Document.COLUMN_DISPLAY_NAME};
            try (Cursor c = ctx.getContentResolver().query(doc, cols, null, null, null)) {
                if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
            }
        } catch (Exception ignored) { }
        return "";
    }

    /** The "couldn't back up" notice, still on screen after a language change, said again in the new one, quietly. */
    static void refreshNotice(Context ctx) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        String err = prefs(ctx).getString("error", null);
        if (nm == null || err == null) return;
        try {
            for (android.service.notification.StatusBarNotification s : nm.getActiveNotifications()) {
                if (s.getId() == NOTE_ID) {
                    ReminderReceiver.show(ctx, ReminderReceiver.CH_BACKUP, NOTE_ID, ctx.getString(R.string.bk_failed),
                            errorText(ctx, err) + " " + ctx.getString(FOLDER_ERRORS.contains(err) ? R.string.bk_tap_folder
                                    : R.string.bk_tap_settings), ReminderReceiver.openApp(ctx, "backup", NOTE_ID), null, true);
                    return;
                }
            }
        } catch (RuntimeException ignored) { } // some ROMs refuse to list notifications
    }

    /** A problem's code said in the app's language; a sentence an older Tally stored is shown as it is. */
    static String errorText(Context ctx, String code) {
        switch (code) {
            case E_NO_FOLDER: return ctx.getString(R.string.bk_err_no_folder);
            case E_NOT_READY: return ctx.getString(R.string.bk_err_not_ready);
            case E_NOTHING: return ctx.getString(R.string.bk_err_nothing);
            case E_UNWRITABLE: return ctx.getString(R.string.bk_err_unwritable);
            case E_WRITE: return ctx.getString(R.string.bk_err_write_failed);
            case E_TEMP: return ctx.getString(R.string.bk_err_saved_temp, TEMP);
            case E_NO_ACCESS: return ctx.getString(R.string.bk_err_no_access);
            case E_GONE: return ctx.getString(R.string.bk_err_folder_gone);
            case E_NO_FILE: return ctx.getString(R.string.bk_err_no_file, NAME);
            case E_READ: return ctx.getString(R.string.bk_err_read_failed);
            default: return code;
        }
    }

    /**
     * Whether the page's data is worth writing: a Tally backup (it parses, with accounts and entries lists) holding at
     * least one account, entry, loan or other asset. Anything else never replaces a good backup.
     */
    private static boolean worthKeeping(String data) {
        try {
            JSONObject o = new JSONObject(data);
            if (o.optJSONArray("accounts") == null || o.optJSONArray("txns") == null) return false;
            for (String k : new String[]{"accounts", "txns", "loans", "assets"}) {
                JSONArray a = o.optJSONArray(k);
                if (a != null && a.length() > 0) return true;
            }
            return false;
        } catch (JSONException e) {
            return false;
        }
    }

    /** A file's bytes. */
    static byte[] readFile(File f) throws IOException {
        try (InputStream in = new FileInputStream(f)) {
            return readAll(in, Integer.MAX_VALUE);
        }
    }

    /** A file's text, or null when there is none or it can't be read. */
    static String read(File f) {
        if (!f.exists()) return null;
        try {
            return new String(readFile(f), StandardCharsets.UTF_8);
        } catch (IOException e) {
            return null;
        }
    }

    private static File snapshot(Context ctx) { return new File(ctx.getFilesDir(), "snapshot.json"); }

    private static SharedPreferences prefs(Context ctx) { return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }
}
