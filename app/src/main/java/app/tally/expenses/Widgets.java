package app.tally.expenses;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.net.Uri;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.util.TypedValue;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.Calendar;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/**
 * What the home-screen widgets share. The page is the source of truth: it sends one JSON of ready-formatted texts, colours
 * and shares (js/widgets.js, widgetData()), which is kept here and drawn from while Tally is closed. Its "spent" figures
 * count for its date only and its rings for their month, so after midnight a widget shows zero until Tally is opened.
 */
final class Widgets {
    /** The data (as sent), and what was chosen on each widget: its account's id, and "ring:id" → "in" or "out". */
    private static final String PREFS = "tally_widget", CHOICE = "tally_widget_choice", RING = "ring:", PLUS = "plus:", OLD = "old:";
    static final Class<?>[] ALL = { TallyWidget.class, QuickAddWidget.class, RingWidget.class, AccountsWidget.class, PlusWidget.class };

    private Widgets() { }

    // ---- the data

    static void save(Context ctx, String json) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("data", json).apply();
        dropIcons(ctx, data(ctx));
        refresh(ctx);
    }

    /** The data the page sent last; empty when there is none, or it can't be read. */
    static JSONObject data(Context ctx) {
        try {
            return new JSONObject(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("data", "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    /** Whether it is of 1.5.12 or later: until Tally is opened once after the update it isn't. */
    static boolean ready(JSONObject d) {
        return d.optInt("v") >= 2;
    }

    /** The items of one of its lists ("accs", "cats", a ring's "parts"), at most max. */
    static JSONObject[] list(JSONObject d, String key, int max) {
        JSONArray a = d.optJSONArray(key);
        int n = a == null ? 0 : Math.min(max, a.length());
        JSONObject[] out = new JSONObject[n];
        for (int i = 0; i < n; i++) {
            out[i] = a.optJSONObject(i);
            if (out[i] == null) out[i] = new JSONObject();
        }
        return out;
    }

    /** o's "spent" on the data's own day, else its zero. */
    static String spent(JSONObject d, JSONObject o) {
        return o.optString(ReminderReceiver.today().equals(d.optString("date")) ? "spent" : "zero");
    }

    /** An entry's day: Today or Yesterday, worked out here so it is right after midnight, else as the page wrote it. */
    static String day(JSONObject d, JSONObject entry) {
        JSONObject words = d.optJSONObject("words");
        String day = entry.optString("date"), word = "";
        if (words != null && day.equals(ReminderReceiver.today())) word = words.optString("today");
        else if (words != null && day.equals(ReminderReceiver.fmt().format(ReminderReceiver.dayAt(-1, 0, 0).getTime()))) word = words.optString("yesterday");
        return word.isEmpty() ? entry.optString("day") : word;
    }

    /** What a screen reader says for a balance: the words for hidden dots, or null for the figure itself. */
    static String said(JSONObject o) {
        return o.has("said") ? o.optString("said") : null;
    }

    // ---- what was chosen on a widget

    /**
     * The choices, each under its widget's number. The first time on this phone, those already here came with a backup
     * from another one: they are set aside (OLD) until its home screen says which widget is which (move), or a new
     * widget that happens to get such a number would start on that choice. The mark that says so is never backed up.
     */
    private static synchronized SharedPreferences choices(Context ctx) {
        SharedPreferences p = ctx.getSharedPreferences(CHOICE, Context.MODE_PRIVATE);
        File here = new File(ctx.getNoBackupFilesDir(), "widget_choices");
        try {
            if (here.exists() || !here.createNewFile()) return p;
        } catch (IOException e) {
            return p; // no room: tried again next time
        }
        SharedPreferences.Editor e = p.edit().clear();
        for (Map.Entry<String, ?> c : p.getAll().entrySet())
            if (!c.getKey().startsWith(OLD)) e.putString(OLD + c.getKey(), String.valueOf(c.getValue()));
        e.apply();
        return p;
    }

    /** Where a widget's account is kept: a +'s apart from the balance widgets', which a restored home screen moves on their own. */
    private static String key(Context ctx, int id) {
        AppWidgetProviderInfo i = AppWidgetManager.getInstance(ctx).getAppWidgetInfo(id);
        return i != null && i.provider != null && PlusWidget.class.getName().equals(i.provider.getClassName()) ? PLUS + id : String.valueOf(id);
    }

    /** The account picked for a widget, or null for the total. Kept while the account is archived or gone: it may be back. */
    static String chosen(Context ctx, int id) {
        return choices(ctx).getString(key(ctx, id), null);
    }

    static void choose(Context ctx, int id, String account) {
        choices(ctx).edit().putString(key(ctx, id), account).apply(); // null removes it
    }

    /** The picked account's data, or null: none picked, or it isn't among the open ones. */
    static JSONObject account(Context ctx, JSONObject d, int id) {
        String want = chosen(ctx, id);
        if (want != null) for (JSONObject a : list(d, "accs", Integer.MAX_VALUE)) if (want.equals(a.optString("id"))) return a;
        return null;
    }

    /** What a widget's ring shows: "out" (spent) or "in" (received). */
    static String side(Context ctx, int id) {
        return "in".equals(choices(ctx).getString(RING + id, null)) ? "in" : "out";
    }

    static void side(Context ctx, int id, String side) {
        choices(ctx).edit().putString(RING + id, side).apply();
    }

    static void forget(Context ctx, int[] ids) {
        SharedPreferences.Editor e = choices(ctx).edit();
        for (int id : ids) e.remove(String.valueOf(id)).remove(PLUS + id).remove(RING + id);
        e.apply();
    }

    static void moveAccounts(Context ctx, int[] from, int[] to) {
        move(ctx, "", from, to);
    }

    static void movePlus(Context ctx, int[] from, int[] to) {
        move(ctx, PLUS, from, to);
    }

    static void moveSides(Context ctx, int[] from, int[] to) {
        move(ctx, RING, from, to);
    }

    /**
     * A home screen restored on a new phone gives its widgets new numbers, which can be another's old one. Each kind of
     * widget is told on its own, so it takes its own choices only out of those set aside.
     */
    private static void move(Context ctx, String kind, int[] from, int[] to) {
        SharedPreferences.Editor e = choices(ctx).edit();
        for (int i = 0; i < Math.min(from.length, to.length); i++) {
            String was = OLD + kind + from[i];
            e.putString(kind + to[i], choices(ctx).getString(was, null)).remove(was); // null removes it
        }
        e.apply();
    }

    // ---- the pictures of the accounts' and categories' circles

    private static File iconDir(Context ctx) {
        return new File(ctx.getFilesDir(), "widget_icons");
    }

    private static File iconFile(Context ctx, String key) {
        return key != null && key.matches("[a-z0-9_-]{1,80}") ? new File(iconDir(ctx), key + ".png") : null;
    }

    /** Keeps a picture the page drew (base64 of a PNG), under a key that says what is on it. */
    static void saveIcon(Context ctx, String key, String png) {
        File f = iconFile(ctx, key);
        if (f == null || png == null) return;
        byte[] b;
        try {
            b = Base64.decode(png, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            return;
        }
        if (b.length < 8 || b[1] != 'P' || b[2] != 'N' || b[3] != 'G') return;
        File tmp = new File(iconDir(ctx), key + ".tmp");
        iconDir(ctx).mkdirs();
        try (FileOutputStream o = new FileOutputStream(tmp)) {
            o.write(b);
        } catch (IOException e) {
            tmp.delete();
            return;
        }
        if (!tmp.renameTo(f)) tmp.delete();
    }

    /** The keys of the kept pictures, a JSON list: the page sends only the others. */
    static String icons(Context ctx) {
        JSONArray a = new JSONArray();
        String[] names = iconDir(ctx).list();
        if (names != null) for (String n : names) if (n.endsWith(".png")) a.put(n.substring(0, n.length() - 4));
        return a.toString();
    }

    private static void dropIcons(Context ctx, JSONObject d) {
        if (!ready(d)) return;
        Set<String> used = new HashSet<>();
        for (String k : new String[] { "accs", "cats", "last" })
            for (JSONObject o : list(d, k, Integer.MAX_VALUE)) {
                used.add(o.optString("icon") + ".png");
                for (JSONObject e : list(o, "last", Integer.MAX_VALUE)) used.add(e.optString("icon") + ".png");
            }
        File[] files = iconDir(ctx).listFiles();
        if (files != null) for (File f : files) if (!used.contains(f.getName())) f.delete();
    }

    /**
     * One update's bitmaps: each made once and shared by every size of the widget, as all of an update's bitmaps
     * together must stay under a limit (about 1.5 times the screen).
     */
    static final class Pics {
        private final Context ctx;
        private final Map<String, Bitmap> made = new HashMap<>();

        Pics(Context ctx) {
            this.ctx = ctx;
        }

        /** The picture of a circle, or null when it wasn't sent. */
        Bitmap icon(String key) {
            if (made.containsKey(key)) return made.get(key);
            File f = iconFile(ctx, key);
            Bitmap b = f == null || !f.exists() ? null : BitmapFactory.decodeFile(f.getPath());
            /* no more points than this screen shows: twelve full ones are over a small screen's limit */
            int px = Math.round(WidgetFit.CIRCLE * ctx.getResources().getDisplayMetrics().density);
            if (b != null && b.getWidth() > px) b = Bitmap.createScaledBitmap(b, px, px, true);
            /* drawn WidgetFit.CIRCLE dp large at most, whatever the screen's density (centerInside never enlarges) */
            if (b != null) b.setDensity(Math.round(b.getWidth() * 160f / WidgetFit.CIRCLE));
            made.put(key, b);
            return b;
        }

        /** A month's ring, or null for one without anything in it; see-through between and inside, so it fits light and dark. */
        Bitmap ring(String side, double[] shares, int[] colors) {
            String key = "ring:" + side;
            if (made.containsKey(key)) return made.get(key);
            float[][] arcs = Ring.arcs(shares);
            Bitmap b = null;
            if (arcs.length > 0) {
                int px = Math.min(600, Math.round(220 * ctx.getResources().getDisplayMetrics().density));
                b = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888);
                Canvas g = new Canvas(b);
                Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
                p.setStyle(Paint.Style.STROKE);
                p.setStrokeWidth(px * Ring.THICK);
                float in = px * Ring.THICK / 2 + 1;
                RectF box = new RectF(in, in, px - in, px - in);
                for (int i = 0; i < arcs.length; i++) {
                    p.setColor(colors[i]);
                    g.drawArc(box, arcs[i][0] - 90, arcs[i][1], false, p);
                }
            }
            made.put(key, b);
            return b;
        }
    }

    // ---- text

    /** A text size (sp) as the phone shows it, in dp: Android 14+ scales large text less than in proportion. */
    static float dp(Context ctx, float sp) {
        DisplayMetrics dm = ctx.getResources().getDisplayMetrics();
        return TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, sp, dm) / dm.density;
    }

    /** How wide a text is at a size (both dp), a little over for a phone whose home screen draws in another font. */
    static float width(String text, float size, boolean bold) {
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setTypeface(bold ? Typeface.DEFAULT_BOLD : Typeface.DEFAULT);
        p.setTextSize(size * 4); // measured large: whole pixels would round a small one
        return p.measureText(text) / 4 * 1.06f;
    }

    // ---- what a tap opens; each an intent of its own (its data), or every one would open what the last one does

    private static PendingIntent activity(Context ctx, Class<?> to, String what, Intent extras) {
        Intent i = new Intent(ctx, to).setData(Uri.fromParts("tally-widget", what, null));
        if (extras != null) i.putExtras(extras);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_MULTIPLE_TASK);
        return PendingIntent.getActivity(ctx, 40, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /**
     * Opens Tally, on what a word says (bridge.js, openFromNative) or as it was left (null). Through OpenActivity: the
     * home screen starts widget taps with a plain-colour splash, so the app itself is started one step later, from our
     * own activity, and gets its logo.
     */
    static PendingIntent open(Context ctx, String what) {
        return activity(ctx, OpenActivity.class, "open:" + what, what == null ? null : new Intent().putExtra("open", what));
    }

    /** The three buttons over the home screen. */
    static PendingIntent add(Context ctx) {
        return activity(ctx, QuickAddActivity.class, "add", null);
    }

    /** The list to pick a balance widget's account from. */
    static PendingIntent pick(Context ctx, int id) {
        return activity(ctx, WidgetPickActivity.class, "pick:" + id, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id));
    }

    /** The ring's switch, without opening Tally. */
    static PendingIntent side(Context ctx, Class<?> to, int id, String side) {
        Intent i = new Intent(ctx, to).setAction(RingWidget.A_SIDE).setData(Uri.fromParts("tally-widget", "side:" + id + ":" + side, null))
                .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id).putExtra("side", side);
        return PendingIntent.getBroadcast(ctx, 43, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    // ---- drawing them again

    private static int[] ids(Context ctx, AppWidgetManager m, Class<?> c) {
        int[] ids = m.getAppWidgetIds(new ComponentName(ctx, c));
        return ids == null ? new int[0] : ids;
    }

    /** Every widget on the home screen, drawn again from the kept data. */
    static void refresh(Context ctx) {
        AppWidgetManager m = AppWidgetManager.getInstance(ctx);
        if (m == null) return; // a device without home-screen widgets
        for (Class<?> c : ALL) {
            int[] ids = ids(ctx, m, c);
            if (ids.length == 0) continue;
            try {
                ((SizedWidget) c.getDeclaredConstructor().newInstance()).draw(ctx, m, ids);
            } catch (ReflectiveOperationException e) {
                throw new IllegalStateException(e); // each has the constructor Android itself uses
            }
        }
        midnight(ctx);
    }

    /**
     * Shortly after midnight: "Spent today" and the month start anew even if Tally isn't opened, and the reminders and
     * the backup are armed again (Android drops exact alarms without a word when "Alarms & reminders" is taken back).
     * Inexact, and only while there is a widget, a reminder or a backup.
     */
    static void midnight(Context ctx) {
        AppWidgetManager m = AppWidgetManager.getInstance(ctx);
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (m == null || am == null) return;
        int n = 0;
        for (Class<?> c : ALL) n += ids(ctx, m, c).length;
        PendingIntent tick = PendingIntent.getBroadcast(ctx, 42, new Intent(ctx, TallyWidget.class).setAction(TallyWidget.A_TICK),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (n == 0 && !ReminderReceiver.on(ctx) && !BackupReceiver.on(ctx)) {
            am.cancel(tick);
            return;
        }
        Calendar c = ReminderReceiver.dayAt(1, 0, 0);
        c.add(Calendar.SECOND, 5);
        am.set(AlarmManager.RTC, c.getTimeInMillis(), tick);
    }
}
