package app.tally.expenses;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.service.notification.StatusBarNotification;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.text.NumberFormat;
import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.Date;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Shows Tally's reminders. The page sends its reminder settings with Android.setReminders(json):
 *   {daily:{on,h,m,days}, lastEntry:"yyyy-MM-dd", check:{on,h,m,days,text,checked}, duesAt:{h,m},
 *    dues:[{id,date,kind:"borrow"|"lend",who,days:[{date,amount}],left,fmt} | {id,monthly,since,kind,who,amount}]}
 * - daily: at h:m, "Nothing written today" if lastEntry is not today; only on the weekdays in days (0 is Sunday; none:
 *   every day, see {@link CheckDays}).
 * - check: at h:m, "Do your balances still match?" with the balances in text, unless checked (the day the balances
 *   were last confirmed) is today. Only on the weekdays in its days. Tapping it opens the balance check on Home.
 * - dues: on the due date at duesAt (and each day while overdue), with "Record payment", "+1 day", "+1 week".
 *   days is what is due on each day still ahead or missed, date the first of them; left the whole tab, said when it is
 *   more than what has come. The shell adds them up as days come and are put off while Tally stays closed, and writes
 *   the sums with fmt ({@link DueDays}). No amounts, left or fmt while balances are hidden: dots.
 *   One saved by 1.5.10, read until the page has synced once, has finished texts instead: amount, total and next.
 *   The +N buttons move the stored date and queue {type:"extend",id,days} for the page (Android.takeActions()).
 *   A loan with no payback day comes with monthly (the day of the month it was lent) and since (that date) instead of
 *   a date: once a month at duesAt, with "Record payment" and "Set a due date"; one whose day passed while the phone
 *   was off comes a minute after the next re-arm (see {@link MonthlyDue}).
 * Every alarm is exact when the phone allows it (see {@link #arm}); each daily notice shows at most once a day.
 */
public class ReminderReceiver extends BroadcastReceiver {
    static final String A_DAILY = "app.tally.expenses.DAILY";
    static final String A_CHECK = "app.tally.expenses.CHECK";
    static final String A_DUE = "app.tally.expenses.DUE";
    static final String A_EXTEND = "app.tally.expenses.EXTEND";
    private static final String PREFS = "tally_reminders";
    /** Channels: loan due days keep the original id (and whatever the user set for it). */
    static final String CH_DUES = "reminders", CH_NUDGE = "nudge", CH_CHECK = "check", CH_BACKUP = "backup";
    private static final int DAILY_ID = 1, CHECK_ID = 2;
    /** The config (plus exact-alarm ability) this process last armed: an unchanged sync re-arms nothing. In memory
     *  only, so the first sync after a force-stop or reboot (when Android has dropped the alarms) always re-arms. */
    private static String armedFor;

    @Override
    public void onReceive(Context ctx, Intent in) {
        String a = in.getAction();
        SharedPreferences p = prefs(ctx);
        String t = today();
        if (A_DAILY.equals(a)) {
            JSONObject dl = config(ctx).optJSONObject("daily");
            if (dl != null && dl.optBoolean("on") && reached(dl, 21) && CheckDays.in(daysOf(dl), dow(new Date()))
                    && !t.equals(p.getString("lastEntry", ""))
                    && !t.equals(p.getString("shown:nudge", ""))) {
                show(ctx, CH_NUDGE, DAILY_ID, ctx.getString(R.string.n_nudge_title),
                        ctx.getString(R.string.n_nudge_text), openApp(ctx, null, DAILY_ID), null);
                p.edit().putString("shown:nudge", t).apply();
            }
        } else if (A_CHECK.equals(a)) {
            JSONObject ck = config(ctx).optJSONObject("check");
            if (ck != null && ck.optBoolean("on") && reached(ck, 8) && CheckDays.in(daysOf(ck), dow(new Date()))
                    && !t.equals(ck.optString("checked"))
                    && !t.equals(p.getString("shown:check", ""))) {
                show(ctx, CH_CHECK, CHECK_ID, ctx.getString(R.string.n_check_title), ck.optString("text"),
                        openApp(ctx, "check", CHECK_ID), null);
                p.edit().putString("shown:check", t).apply();
            }
        } else if (A_DUE.equals(a)) {
            JSONObject d = findDue(ctx, in.getStringExtra("id"));
            if (d != null) showDue(ctx, d, false);
        } else if (A_EXTEND.equals(a)) {
            extend(ctx, in.getStringExtra("id"), in.getIntExtra("days", 1));
        }
        schedule(ctx);
    }

    /**
     * Whether today's h:m has come. An alarm delivered late (inexact, or the clock changed) after midnight must not
     * say "Nothing written today" about a day that has just begun; it only re-arms.
     */
    private static boolean reached(JSONObject o, int defH) {
        Calendar c = dayAt(0, o.optInt("h", defH), o.optInt("m", 0));
        return System.currentTimeMillis() >= c.getTimeInMillis() - 60_000; // a minute's slack for clock drift
    }

    // ---------- called from the page (MainActivity bridge) ----------

    /** The page's reminder settings (after every save and on resume): stored and armed, unless nothing changed. */
    static synchronized void save(Context ctx, String json) {
        String cfg;
        try {
            cfg = new JSONObject(json).toString();
        } catch (JSONException e) {
            return;
        }
        SharedPreferences p = prefs(ctx);
        String key = cfg + canExact(ctx);
        if (key.equals(armedFor) && cfg.equals(p.getString("config", null))) return;
        p.edit().putString("config", cfg).putString("lastEntry", config(cfg).optString("lastEntry", "")).apply();
        schedule(ctx);
        armedFor = key;
        refreshShown(ctx, config(cfg));
    }

    static synchronized String takeActions(Context ctx) {
        SharedPreferences p = prefs(ctx);
        String q = p.getString("actions", "[]");
        p.edit().putString("actions", "[]").apply();
        return q;
    }

    // ---------- alarms ----------

    /**
     * Arms one alarm: exact when allowed (always before Android 12; on 12+ once "Alarms & reminders" is allowed),
     * otherwise inexact, which Android may deliver minutes (or, for a rarely used app, hours) late. Beyond the alarms
     * Android lets an app hold at once (500), it is left out: each one that comes arms the rest again.
     */
    static void arm(AlarmManager am, long when, PendingIntent pi) {
        if (canExact(am)) {
            try {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pi);
                return;
            } catch (SecurityException ignored) { // permission withdrawn in between: fall back
            } catch (IllegalStateException e) {
                return;
            }
        }
        try {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pi);
        } catch (IllegalStateException ignored) { }
    }

    private static boolean canExact(AlarmManager am) {
        return Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
    }

    private static boolean canExact(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        return am != null && canExact(am);
    }

    /** h:m:00 local time, {@code days} after today; out-of-range values are clamped, never rolled over. */
    static Calendar dayAt(int days, int h, int m) {
        return dayAt(System.currentTimeMillis(), days, h, m);
    }

    private static Calendar dayAt(long now, int days, int h, int m) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(now);
        c.add(Calendar.DAY_OF_MONTH, days); // the day first: a time set on a day that skips it (DST) isn't carried over
        c.set(Calendar.HOUR_OF_DAY, Math.max(0, Math.min(23, h)));
        c.set(Calendar.MINUTE, Math.max(0, Math.min(59, m)));
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        return c;
    }

    /** The next h:m from now: today if still ahead, else tomorrow. */
    static long nextAt(int h, int m) {
        return nextAt(System.currentTimeMillis(), h, m, CheckDays.of(null));
    }

    /** The next h:m after now on one of the weekdays: today if it is one and h:m is still ahead. */
    static long nextAt(long now, int h, int m, int[] days) {
        boolean passed = dayAt(now, 0, h, m).getTimeInMillis() <= now + 1000;
        return dayAt(now, CheckDays.ahead(days, dow(new Date(now)), passed), h, m).getTimeInMillis();
    }

    /** The weekday of a day, 0 (Sunday) to 6. */
    private static int dow(Date day) {
        Calendar c = Calendar.getInstance();
        c.setTime(day);
        return c.get(Calendar.DAY_OF_WEEK) - 1;
    }

    /** The weekdays in the page's "daily" or "check" settings. */
    private static int[] daysOf(JSONObject o) {
        JSONArray a = o == null ? null : o.optJSONArray("days");
        int[] days = new int[a == null ? 0 : a.length()];
        for (int i = 0; i < days.length; i++) days[i] = a.optInt(i, -1);
        return CheckDays.of(days);
    }

    /** Whether any reminder is on. */
    static boolean on(Context ctx) {
        JSONObject cfg = config(ctx), dl = cfg.optJSONObject("daily"), ck = cfg.optJSONObject("check");
        JSONArray dues = cfg.optJSONArray("dues");
        return dl != null && dl.optBoolean("on") || ck != null && ck.optBoolean("on") || dues != null && dues.length() > 0;
    }

    static void schedule(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        JSONObject cfg = config(ctx);
        long now = System.currentTimeMillis();

        // nothing until the page has said what's on (a widget can arm this before Tally was ever opened)
        String t = today();
        JSONObject ck = cfg.optJSONObject("check");
        armDaily(ctx, am, cfg.optJSONObject("daily"), A_DAILY, DAILY_ID, 21, "nudge",
                !t.equals(prefs(ctx).getString("lastEntry", "")));
        armDaily(ctx, am, ck, A_CHECK, CHECK_ID, 8, "check", ck != null && !t.equals(ck.optString("checked")));

        JSONObject at = cfg.optJSONObject("duesAt");
        int dh = at == null ? 9 : at.optInt("h", 9), dm = at == null ? 0 : at.optInt("m", 0); // dayAt clamps them
        SharedPreferences p = prefs(ctx);
        try {
            JSONArray armed = new JSONArray(p.getString("armed", "[]"));
            for (int i = 0; i < armed.length(); i++) am.cancel(broadcast(ctx, A_DUE, armed.getString(i), code(ctx, armed.getString(i))));
        } catch (JSONException ignored) { }
        JSONArray nowArmed = new JSONArray();
        Set<String> keep = new HashSet<>(Arrays.asList("shown:nudge", "shown:check"));
        JSONArray dues = cfg.optJSONArray("dues");
        boolean past = now >= dayAt(0, dh, dm).getTimeInMillis(); // today's reminder time has gone by
        SharedPreferences.Editor marks = p.edit();
        for (int i = 0; dues != null && i < dues.length(); i++) {
            JSONObject d = dues.optJSONObject(i);
            if (d == null) continue;
            String id = d.optString("id"), date = dueDate(p, d, t, past);
            Calendar c = parse(date);
            if (id.isEmpty() || c == null) continue;
            boolean monthly = d.has("monthly");
            String shown = p.getString("shown:" + id, ""), month = p.getString("month:" + id, "");
            long when;
            if (monthly && MonthlyDue.missed(t, shown, month)) {
                // its day passed while the phone was off: now, not at the set time or next month; a catch-up already
                // waiting keeps its time, so syncs meanwhile (entries a few seconds apart) don't keep pushing it back
                long was = p.getLong("soon:" + id, 0);
                when = was > now && was <= now + 60_000 ? was : now + 60_000;
                marks.putLong("soon:" + id, when);
                keep.add("soon:" + id);
            } else if (date.compareTo(t) > 0) {
                c.set(Calendar.HOUR_OF_DAY, Math.max(0, Math.min(23, dh)));
                c.set(Calendar.MINUTE, Math.max(0, Math.min(59, dm)));
                when = c.getTimeInMillis();
            } else if (!t.equals(shown)) {
                // due today or overdue and not shown yet today: at the set time, or in a minute if that has passed
                when = Math.max(dayAt(0, dh, dm).getTimeInMillis(), now + 60_000);
            } else {
                // already reminded today: again tomorrow at the set time while it stays open
                when = dayAt(1, dh, dm).getTimeInMillis();
            }
            arm(am, when, broadcast(ctx, A_DUE, id, code(ctx, id)));
            nowArmed.put(id);
            keep.add("shown:" + id);
            if (monthly) { // the day it is armed for, so a day that passes unshown is known as missed (MonthlyDue)
                marks.putString("month:" + id, MonthlyDue.mark(t, shown, month, date));
                keep.add("month:" + id);
            }
        }
        marks.apply();
        SharedPreferences.Editor e = p.edit().putString("armed", nowArmed.toString());
        // the marks of loans no longer reminded about (cleared, deleted, due date set or removed) are dropped
        for (String k : p.getAll().keySet()) {
            if ((k.startsWith("shown:") || k.startsWith("month:") || k.startsWith("soon:")) && !keep.contains(k))
                e.remove(k);
        }
        e.apply();
        Widgets.midnight(ctx);
    }

    /**
     * A once-a-day notice (the nudge, the balance check): armed at its h:m on the next of its weekdays while on,
     * cancelled when off. Its time passing today without the alarm (the phone was off, re-arming replaced an inexact
     * one still waiting, or the clock moved to a zone further east) brings it a minute later, while it still applies
     * (today picked, and applies: nothing written / the balances not confirmed today) and hasn't shown today;
     * switching it on after its time doesn't (only a time it was armed for counts).
     */
    private static void armDaily(Context ctx, AlarmManager am, JSONObject o, String action, int req, int defH,
                                 String kind, boolean applies) {
        PendingIntent pi = broadcast(ctx, action, null, req);
        SharedPreferences p = prefs(ctx);
        if (o == null || !o.optBoolean("on")) {
            am.cancel(pi);
            p.edit().remove("due:" + kind).remove("late:" + kind).remove("for:" + kind).apply();
            return;
        }
        long now = System.currentTimeMillis(), was = p.getLong("due:" + kind, 0);
        int h = o.optInt("h", defH), m = o.optInt("m", 0);
        int[] days = daysOf(o);
        String t = today(), time = " " + h + ":" + m;
        boolean waiting = p.getBoolean("late:" + kind, false); // its catch-up is armed
        // the moment it was armed for has gone by, today or on a day the phone was off as well; reached: a clock or zone
        // change can put the time ahead again, and onReceive shows nothing before it
        boolean missed = was > 0 && (was <= now || waiting && t.equals(fmt().format(new Date(was)))) && reached(o, defH);
        // or its time today has, while that moment lies ahead: the clock is in a zone further east now
        boolean jumped = (t + time).equals(p.getString("for:" + kind, "")) && dayAt(now, 0, h, m).getTimeInMillis() <= now;
        boolean late = applies && CheckDays.in(days, dow(new Date(now))) && !t.equals(p.getString("shown:" + kind, "")) && (missed || jumped);
        long at = !late ? nextAt(now, h, m, days) : waiting && was > now && was <= now + 60_000 ? was : now + 60_000;
        arm(am, at, pi);
        p.edit().putLong("due:" + kind, at).putBoolean("late:" + kind, late)
                .putString("for:" + kind, (late ? t : fmt().format(new Date(at))) + time).apply();
    }

    // ---------- notifications ----------

    /** quiet: re-writes one already on screen (new amount, total or date), without a sound or a "shown" mark. */
    private static void showDue(Context ctx, JSONObject d, boolean quiet) {
        if (nextCame(d, today())) joinNext(d);
        String id = d.optString("id"), date = d.optString("date"), who = d.optString("who"), amount = d.optString("amount");
        String total = d.optString("total");
        List<DueDays.Day> came = null;
        DueDays.Money money = null;
        if (d.has("days")) {
            List<DueDays.Day> days = days(d);
            came = DueDays.came(days, today());
            if (came.isEmpty() && !days.isEmpty()) came.add(days.get(0));
            money = money(d.optJSONObject("fmt"));
            double due = DueDays.sum(came);
            amount = figure(due, money);
            total = d.optDouble("left", 0) > due + 0.0005 ? figure(d.optDouble("left"), money) : "";
        }
        if (who.isEmpty()) who = ctx.getString(R.string.n_someone); // a loan without a name
        boolean lend = "lend".equals(d.optString("kind")), monthly = d.has("monthly");
        boolean dueToday = date.equals(today());
        int base = code(ctx, id);
        String title, text, lines = null;
        Notification.Action[] actions;
        if (monthly) {
            title = ctx.getString(lend ? R.string.n_still_owes_you : R.string.n_you_still_owe, who, amount);
            text = ctx.getString(lend ? R.string.n_lent_on : R.string.n_borrowed_on, pretty(ctx, d.optString("since")));
            actions = new Notification.Action[] {
                    action(ctx, ctx.getString(R.string.n_record), openApp(ctx, "loan:" + id + ":pay", base + 1)),
                    action(ctx, ctx.getString(R.string.n_set_due), openApp(ctx, "loan:" + id + ":due", base + 2)),
            };
        } else {
            title = ctx.getString(lend ? R.string.n_owes_you : R.string.n_you_owe, who, amount);
            // one wording both ways: the title already says who owes whom
            text = (dueToday ? ctx.getString(R.string.n_due_today) : ctx.getString(R.string.n_due_was, pretty(ctx, date)))
                    + (total.isEmpty() ? "" : " · " + ctx.getString(R.string.n_in_all, total));
            if (came != null && came.size() > 1) lines = lines(ctx, came, money, total);
            actions = new Notification.Action[] {
                    action(ctx, ctx.getString(R.string.n_record), openApp(ctx, "loan:" + id + ":pay", base + 1)),
                    action(ctx, ctx.getString(R.string.n_plus_day), extendIntent(ctx, id, 1, base + 2)),
                    action(ctx, ctx.getString(R.string.n_plus_week), extendIntent(ctx, id, 7, base + 3)),
            };
        }
        show(ctx, CH_DUES, base, title, text, lines, openApp(ctx, "loan:" + id, base), actions, quiet);
        if (!quiet) prefs(ctx).edit().putString("shown:" + id, today()).apply();
    }

    /** Several days that came: each amount with its day, oldest first (past six, five and how many more), then all. */
    private static String lines(Context ctx, List<DueDays.Day> came, DueDays.Money money, String total) {
        int n = came.size(), said = n > 6 ? 5 : n;
        StringBuilder b = new StringBuilder();
        for (DueDays.Day d : came.subList(0, said)) {
            String fig = figure(d.amount, money);
            b.append(b.length() == 0 ? "" : "\n").append(d.date.equals(today())
                    ? ctx.getString(R.string.n_line_today, fig) : ctx.getString(R.string.n_line_was, fig, pretty(ctx, d.date)));
        }
        if (n > said) b.append("\n").append(ctx.getString(R.string.n_line_more, NumberFormat.getInstance(Lang.fmt(ctx)).format(n - said)));
        if (!total.isEmpty()) b.append("\n").append(ctx.getString(R.string.n_in_all, total));
        return b.toString();
    }

    private static String figure(double n, DueDays.Money money) { return money == null ? "••••" : DueDays.figure(n, money); }

    private static List<DueDays.Day> days(JSONObject d) {
        JSONArray a = d.optJSONArray("days");
        List<DueDays.Day> out = new ArrayList<>();
        for (int i = 0; a != null && i < a.length(); i++) {
            JSONObject x = a.optJSONObject(i);
            if (x != null) out.add(new DueDays.Day(x.optString("date"), x.optDouble("amount", 0)));
        }
        return out;
    }

    private static DueDays.Money money(JSONObject f) {
        return f == null ? null : new DueDays.Money(f.optString("pre"), f.optString("suf"), f.optString("dec", "."),
                f.optString("grp"), f.optInt("g1", 3), f.optInt("g2", 3), f.optInt("min", 1), f.optInt("dp", 2), f.optString("zero", "0"));
    }

    /**
     * Notices still on screen follow the page's latest sync: re-written quietly while they still apply (a spending
     * changes the balances in the check, a payment the amount due), removed once they don't (something written today,
     * "All match", either switched off or its weekday no longer picked, a loan paid off or no longer due). One the user dismissed never comes back,
     * and the "shown today" marks stay as they are.
     */
    private static void refreshShown(Context ctx, JSONObject cfg) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        Set<Integer> up = new HashSet<>();
        try {
            for (StatusBarNotification s : nm.getActiveNotifications()) up.add(s.getId());
        } catch (RuntimeException e) {
            return; // some ROMs refuse this; the notices then just stay as they were
        }
        String t = today();
        if (up.contains(DAILY_ID)) {
            JSONObject dl = cfg.optJSONObject("daily");
            if (dl == null || !dl.optBoolean("on") || t.equals(cfg.optString("lastEntry")) || !cameOn(ctx, "nudge", dl)) nm.cancel(DAILY_ID);
            else show(ctx, CH_NUDGE, DAILY_ID, ctx.getString(R.string.n_nudge_title), ctx.getString(R.string.n_nudge_text),
                    openApp(ctx, null, DAILY_ID), null, true); // the same, in the app's language now
        }
        if (up.contains(CHECK_ID)) {
            JSONObject ck = cfg.optJSONObject("check");
            if (ck == null || !ck.optBoolean("on") || t.equals(ck.optString("checked")) || !cameOn(ctx, "check", ck)) nm.cancel(CHECK_ID);
            else show(ctx, CH_CHECK, CHECK_ID, ctx.getString(R.string.n_check_title), ck.optString("text"),
                    openApp(ctx, "check", CHECK_ID), null, true);
        }
        Set<Integer> due = new HashSet<>();
        JSONArray dues = cfg.optJSONArray("dues");
        for (int i = 0; dues != null && i < dues.length(); i++) {
            JSONObject d = dues.optJSONObject(i);
            String id = d == null ? "" : d.optString("id");
            // not due (any more); a monthly one still on screen applies until the loan is paid or gets a payback day
            if (id.isEmpty() || (!d.has("monthly") && d.optString("date").compareTo(t) > 0)) continue;
            due.add(code(ctx, id));
            if (up.contains(code(ctx, id))) showDue(ctx, d, true);
        }
        for (int id : up) {
            if (id >= 1000 && !due.contains(id)) nm.cancel(id); // loan notices (code() ≥ 1000) no longer due
        }
    }

    /** Whether a notice on screen came on a day still picked: that day, not today, as one left there stands the day after. */
    private static boolean cameOn(Context ctx, String kind, JSONObject o) {
        Calendar came = parse(prefs(ctx).getString("shown:" + kind, today()));
        return CheckDays.in(daysOf(o), dow(came == null ? new Date() : came.getTime()));
    }

    /** The notices on screen written again in the app's language (Lang.syncIfChanged), quietly. */
    static void refreshShown(Context ctx) {
        refreshShown(ctx, config(ctx));
    }

    /**
     * Creates (or renames, in the app's language) Tally's channels, so each kind can be silenced on its own in
     * Android's settings.
     */
    static void channels(Context ctx) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        int imp = NotificationManager.IMPORTANCE_DEFAULT;
        nm.createNotificationChannels(Arrays.asList(
                new NotificationChannel(CH_NUDGE, ctx.getString(R.string.ch_nudge), imp),
                new NotificationChannel(CH_CHECK, ctx.getString(R.string.ch_check), imp),
                new NotificationChannel(CH_DUES, ctx.getString(R.string.ch_dues), imp),
                new NotificationChannel(CH_BACKUP, ctx.getString(R.string.ch_backup), imp)));
    }

    static void show(Context ctx, String channel, int nid, String title, String text, PendingIntent tap, Notification.Action[] actions) {
        show(ctx, channel, nid, title, text, tap, actions, false);
    }

    /** quiet: replaces the notice with this id in place, without sound or vibration (setOnlyAlertOnce). */
    static void show(Context ctx, String channel, int nid, String title, String text, PendingIntent tap,
                     Notification.Action[] actions, boolean quiet) {
        show(ctx, channel, nid, title, text, null, tap, actions, quiet);
    }

    /** big: what the opened notice says instead of text (null: the same). */
    private static void show(Context ctx, String channel, int nid, String title, String text, String big, PendingIntent tap,
                             Notification.Action[] actions, boolean quiet) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        channels(ctx);
        Notification.Builder b = new Notification.Builder(ctx, channel);
        b.setSmallIcon(R.drawable.ic_notif).setContentTitle(title).setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(big == null ? text : big))
                .setAutoCancel(true).setContentIntent(tap).setOnlyAlertOnce(quiet)
                // on a lock screen that hides sensitive content: which kind of reminder, never names or amounts
                .setPublicVersion(new Notification.Builder(ctx, channel).setSmallIcon(R.drawable.ic_notif).setContentTitle("Tally")
                        .setContentText(publicText(ctx, channel)).build());
        if (actions != null) for (Notification.Action a : actions) b.addAction(a);
        try { nm.notify(nid, b.build()); } catch (SecurityException ignored) { } // notifications not allowed
    }

    private static String publicText(Context ctx, String channel) {
        switch (channel) {
            case CH_CHECK: return ctx.getString(R.string.pub_check);
            case CH_DUES: return ctx.getString(R.string.pub_dues);
            case CH_BACKUP: return ctx.getString(R.string.pub_backup);
            default: return ctx.getString(R.string.pub_nudge);
        }
    }

    private static Notification.Action action(Context ctx, String label, PendingIntent pi) {
        return new Notification.Action.Builder(Icon.createWithResource(ctx, R.drawable.ic_notif), label, pi).build();
    }

    /** Synchronized with {@link #takeActions}: both rewrite the queued "actions" list. */
    private static synchronized void extend(Context ctx, String id, int days) {
        if (id == null) return;
        SharedPreferences p = prefs(ctx);
        JSONObject cfg = config(ctx);
        JSONArray dues = cfg.optJSONArray("dues");
        try {
            for (int i = 0; dues != null && i < dues.length(); i++) {
                JSONObject d = dues.getJSONObject(i);
                if (!id.equals(d.optString("id"))) continue;
                String due = d.optString("date"), t = today();
                Calendar c = parse(due.compareTo(t) > 0 ? due : t); // same rule as the page: from the later of due and today
                if (c == null) break;
                c.add(Calendar.DAY_OF_MONTH, days);
                putOff(d, fmt().format(c.getTime()), t);
            }
            JSONArray q = new JSONArray(p.getString("actions", "[]"));
            // the day it was tapped: the page counts from it, not from when Tally is next opened
            q.put(new JSONObject().put("type", "extend").put("id", id).put("days", days).put("on", today()));
            p.edit().putString("config", cfg.toString()).putString("actions", q.toString()).remove("shown:" + id).apply();
        } catch (JSONException ignored) { }
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(code(ctx, id));
    }

    /*
     * Before "days" (a config 1.5.10 saved, until the page syncs), a loan's "next" is its due day after the first:
     * {date, amount, total} what is due on it alone, {both, bothTotal} what is due with the first.
     */

    /** Whether the loan's second due day has come too. */
    private static boolean nextCame(JSONObject d, String t) {
        JSONObject n = d.optJSONObject("next");
        return n != null && n.optString("date").compareTo(t) <= 0;
    }

    /** Both due days count as one: what is due is the two together. */
    private static void joinNext(JSONObject d) {
        JSONObject n = d.optJSONObject("next");
        try {
            d.put("amount", n.optString("both")).put("total", n.optString("bothTotal")).remove("next");
        } catch (JSONException ignored) { }
    }

    /** What was due by {@code t} (or by its day) moves to {@code to}; a due day before that comes first. */
    private static void putOff(JSONObject d, String to, String t) throws JSONException {
        if (d.has("days")) {
            boolean hidden = !d.has("fmt");
            JSONArray days = new JSONArray();
            for (DueDays.Day x : DueDays.putOff(days(d), to, t)) {
                JSONObject o = new JSONObject().put("date", x.date);
                days.put(hidden ? o : o.put("amount", x.amount));
            }
            d.put("days", days).put("date", days.getJSONObject(0).optString("date"));
            return;
        }
        if (nextCame(d, t)) joinNext(d);
        JSONObject n = d.optJSONObject("next");
        String was = d.optString("date");
        d.put("date", to);
        if (n == null) return;
        String first = n.optString("date");
        // the page moves everything due by the later of the first due day and today
        if (first.compareTo(was) <= 0 || first.equals(to)) joinNext(d);
        else if (first.compareTo(to) < 0) {
            JSONObject moved = new JSONObject().put("date", to).put("amount", d.optString("amount"))
                    .put("total", d.optString("total")).put("both", n.optString("both"))
                    .put("bothTotal", n.optString("bothTotal"));
            d.put("date", first).put("amount", n.optString("amount")).put("total", n.optString("total")).put("next", moved);
        }
    }

    // ---------- helpers ----------

    static PendingIntent openApp(Context ctx, String open, int req) {
        return PendingIntent.getActivity(ctx, req, MainActivity.openIntent(ctx, open),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent extendIntent(Context ctx, String id, int days, int req) {
        Intent i = new Intent(ctx, ReminderReceiver.class).setAction(A_EXTEND).putExtra("id", id).putExtra("days", days);
        return PendingIntent.getBroadcast(ctx, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent broadcast(Context ctx, String action, String id, int req) {
        Intent i = new Intent(ctx, ReminderReceiver.class).setAction(action);
        if (id != null) i.putExtra("id", id);
        return PendingIntent.getBroadcast(ctx, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static JSONObject findDue(Context ctx, String id) {
        JSONArray dues = config(ctx).optJSONArray("dues");
        for (int i = 0; id != null && dues != null && i < dues.length(); i++) {
            JSONObject d = dues.optJSONObject(i);
            if (d != null && id.equals(d.optString("id"))) return d;
        }
        return null;
    }

    /**
     * Four request codes per loan (notification/tap, Record payment, +1 day, +1 week), from a slot kept per loan id,
     * so two loans never share one: a hash alone can collide, and the second loan's reminder would replace the first's.
     * A loan's first slot is still its hash's, so alarms armed before this keep their codes.
     */
    private static synchronized int code(Context ctx, String id) {
        SharedPreferences p = prefs(ctx);
        JSONObject m;
        try { m = new JSONObject(p.getString("codes", "{}")); } catch (JSONException e) { m = new JSONObject(); }
        if (m.has(id)) return m.optInt(id);
        Set<Integer> used = new HashSet<>();
        for (Iterator<String> k = m.keys(); k.hasNext(); ) used.add(m.optInt(k.next()));
        int slot = id.hashCode() & 0xffff, c;
        while (used.contains(c = 1000 + slot * 4)) slot = (slot + 1) & 0xffff;
        try { m.put(id, c); } catch (JSONException ignored) { }
        p.edit().putString("codes", m.toString()).apply();
        return c;
    }

    private static SharedPreferences prefs(Context ctx) { return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    private static JSONObject config(Context ctx) {
        return config(prefs(ctx).getString("config", "{}"));
    }

    private static JSONObject config(String json) {
        try { return new JSONObject(json); }
        catch (JSONException e) { return new JSONObject(); }
    }

    static SimpleDateFormat fmt() { return new SimpleDateFormat("yyyy-MM-dd", Locale.US); }

    static String today() { return fmt().format(new Date()); }

    /** When a due reminder is next due: its date, or for a loan with no payback day, its monthly day (MonthlyDue). */
    private static String dueDate(SharedPreferences p, JSONObject d, String t, boolean past) {
        if (!d.has("monthly")) return d.optString("date");
        String id = d.optString("id");
        return MonthlyDue.date(d.optInt("monthly"), d.optString("since"), t, p.getString("shown:" + id, ""),
                p.getString("month:" + id, ""), past);
    }

    private static Calendar parse(String s) {
        try {
            Calendar c = Calendar.getInstance();
            c.setTime(fmt().parse(s));
            return c;
        } catch (ParseException | NullPointerException e) {
            return null;
        }
    }

    /** "Mon, Jun 15" / "Mon 15 Jun" / "6月15日(月)": weekday, day and month in the phone's own order */
    private static String pretty(Context ctx, String s) {
        Calendar c = parse(s);
        if (c == null) return s;
        Locale loc = Lang.fmt(ctx);
        return new SimpleDateFormat(android.text.format.DateFormat.getBestDateTimePattern(loc, "EEEdMMM"), loc)
                .format(c.getTime());
    }
}
