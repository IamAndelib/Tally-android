package app.tally.expenses;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowAlarmManager;
import org.robolectric.shadows.ShadowAlarmManager.ScheduledAlarm;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** The reminders: each comes at its time, once, while it applies; none is lost to a restart, and a lock screen tells nothing. */
@RunWith(RobolectricTestRunner.class)
public class ReminderReceiverTest {
    private static final int NUDGE = 1, CHECK = 2;
    private Context ctx;
    private NotificationManager nm;
    private long now;

    @Before
    public void setUp() {
        now = Noon.set();
        ctx = RuntimeEnvironment.getApplication();
        nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        ShadowAlarmManager.setCanScheduleExactAlarms(true);
    }

    @After
    public void tearDown() { Noon.reset(); }

    /** yyyy-MM-dd, {@code days} from today */
    private static String day(int days) {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(ReminderReceiver.dayAt(days, 12, 0).getTime());
    }

    private static long at(int days, int h) { return ReminderReceiver.dayAt(days, h, 0).getTimeInMillis(); }

    private static String daily(int h, String lastEntry) {
        return "{\"daily\":{\"on\":true,\"h\":" + h + ",\"m\":0},\"lastEntry\":\"" + lastEntry + "\"}";
    }

    private static String check(int h, String checked) {
        return "{\"check\":{\"on\":true,\"h\":" + h + ",\"m\":0,\"text\":\"Cash 120\",\"checked\":\"" + checked + "\"}}";
    }

    private static String loan(String id, String date) {
        return "{\"id\":\"" + id + "\",\"date\":\"" + date + "\",\"kind\":\"lend\",\"who\":\"Robin\",\"amount\":\"$75\"}";
    }

    private static String dues(int h, String... loans) {
        return "{\"duesAt\":{\"h\":" + h + ",\"m\":0},\"dues\":[" + String.join(",", loans) + "]}";
    }

    private void sync(String config) { ReminderReceiver.save(ctx, config); }

    private void fire(String action, String id) {
        new ReminderReceiver().onReceive(ctx, new Intent(action).putExtra("id", id));
    }

    private Notification shown(int id) { return shadowOf(nm).getNotification(id); }

    /** The only notice on screen. */
    private Notification only() {
        assertEquals(1, nm.getActiveNotifications().length);
        return nm.getActiveNotifications()[0].getNotification();
    }

    /** The alarms armed for {@code action} (and loan {@code id}). */
    private List<ScheduledAlarm> alarms(String action, String id) {
        List<ScheduledAlarm> out = new ArrayList<>();
        for (ScheduledAlarm a : shadowOf((AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE)).getScheduledAlarms()) {
            Intent i = shadowOf(a.operation).getSavedIntent();
            if (action.equals(i.getAction()) && (id == null || id.equals(i.getStringExtra("id")))) out.add(a);
        }
        return out;
    }

    private void assertArmed(long when, String action, String id) {
        List<ScheduledAlarm> a = alarms(action, id);
        assertEquals(1, a.size());
        assertEquals(when, a.get(0).getTriggerAtMs());
    }

    private void assertArmedInAMinute(String action, String id) {
        List<ScheduledAlarm> a = alarms(action, id);
        assertEquals(1, a.size());
        long in = a.get(0).getTriggerAtMs() - now;
        assertTrue("armed in " + in + " ms", in >= 60_000 && in < 120_000);
    }

    private static String text(Notification n, String key) { return String.valueOf(n.extras.getCharSequence(key)); }

    // ---------- the evening nudge and the balance check ----------

    /** 21:00 was missed (phone off), and landing in the east then makes it 01:30 of the next day: 21:00 is ahead again. */
    @Test
    public void aMissedNudgeWaitsForTheEveningWhenItsTimeIsAheadAgain() {
        sync(daily(21, day(-1)));
        ctx.getSharedPreferences("tally_reminders", Context.MODE_PRIVATE).edit()
                .putLong("due:nudge", now + 60_000).putBoolean("late:nudge", true).commit();
        fire(ReminderReceiver.A_DAILY, null); // the catch-up, at noon here: nothing to show yet
        assertNull(shown(NUDGE));
        assertArmed(at(0, 21), ReminderReceiver.A_DAILY, null);
    }

    /** The phone's clock moves to a zone {@code hours} further east; {@link Noon#reset} puts the old one back. */
    private void flyEast(int hours) {
        int off = java.util.TimeZone.getDefault().getRawOffset() + hours * 3600_000;
        java.util.TimeZone.setDefault(new java.util.SimpleTimeZone(off, "East"));
        new BootReceiver().onReceive(ctx, new Intent(Intent.ACTION_TIMEZONE_CHANGED));
    }

    /** 15:00 was ahead at noon; five hours east it is 17:00, while the moment it was armed for still lies ahead. */
    @Test
    public void aNudgePassedByFlyingEastStillComesToday() {
        sync(daily(15, day(-1)));
        flyEast(5);
        assertArmedInAMinute(ReminderReceiver.A_DAILY, null);
        List<ScheduledAlarm> a = alarms(ReminderReceiver.A_DAILY, null);
        new BootReceiver().onReceive(ctx, new Intent(Intent.ACTION_TIME_CHANGED)); // the catch-up keeps its moment
        assertArmed(a.get(0).getTriggerAtMs(), ReminderReceiver.A_DAILY, null);
        fire(ReminderReceiver.A_DAILY, null);
        assertNotNull(shown(NUDGE));
        assertArmed(at(1, 15), ReminderReceiver.A_DAILY, null);
    }

    /** Far enough east, the moment it was armed for is tomorrow already. */
    @Test
    public void aCheckPassedByFlyingFarEastStillComesOnItsDay() {
        sync(checkOn(21, day(-1), dow(0)));
        flyEast(11);
        assertArmedInAMinute(ReminderReceiver.A_CHECK, null);
    }

    /** Set to an earlier time of today: that time was never armed, so it starts tomorrow. */
    @Test
    public void aNudgeSetToATimeAlreadyPastWaitsForTomorrow() {
        sync(daily(15, day(-1)));
        sync(daily(11, day(-1)));
        assertArmed(at(1, 11), ReminderReceiver.A_DAILY, null);
    }

    @Test
    public void nudgesOnceWhenNothingIsWrittenToday() {
        sync(daily(11, day(-1)));
        fire(ReminderReceiver.A_DAILY, null);
        assertNotNull(shown(NUDGE));
        nm.cancel(NUDGE); // dismissed
        fire(ReminderReceiver.A_DAILY, null);
        assertNull(shown(NUDGE));
        assertArmed(at(1, 11), ReminderReceiver.A_DAILY, null);
    }

    @Test
    public void noNudgeOnceSomethingIsWrittenOrBeforeItsTime() {
        sync(daily(11, day(0)));
        fire(ReminderReceiver.A_DAILY, null);
        assertNull(shown(NUDGE));
        sync(daily(21, day(-1))); // yesterday's alarm, delivered late: today's time hasn't come
        fire(ReminderReceiver.A_DAILY, null);
        assertNull(shown(NUDGE));
        assertArmed(at(0, 21), ReminderReceiver.A_DAILY, null);
    }

    @Test
    public void writingSomethingTakesTheNudgeAway() {
        sync(daily(11, day(-1)));
        fire(ReminderReceiver.A_DAILY, null);
        sync(daily(11, day(0)));
        assertNull(shown(NUDGE));
    }

    @Test
    public void asksForABalanceCheckUntilConfirmedToday() {
        sync(check(8, day(0)));
        fire(ReminderReceiver.A_CHECK, null);
        assertNull(shown(CHECK));
        sync(check(8, day(-1)));
        fire(ReminderReceiver.A_CHECK, null);
        assertEquals("Cash 120", text(shown(CHECK), Notification.EXTRA_TEXT));
        sync(check(8, day(0))); // "All match"
        assertNull(shown(CHECK));
    }

    // ---------- the balance check on picked weekdays ----------

    /** The weekday (0 = Sunday), {@code days} from today. */
    private static int dow(int days) {
        return ReminderReceiver.dayAt(days, 12, 0).get(java.util.Calendar.DAY_OF_WEEK) - 1;
    }

    private static String checkOn(int h, String checked, int... dows) {
        StringBuilder d = new StringBuilder();
        for (int x : dows) d.append(d.length() == 0 ? "" : ",").append(x);
        return check(h, checked).replace("\"on\":true", "\"on\":true,\"days\":[" + d + "]");
    }

    @Test
    public void theCheckIsArmedForTheNextPickedDay() {
        sync(checkOn(8, day(-1), dow(3), dow(5)));
        assertArmed(at(3, 8), ReminderReceiver.A_CHECK, null);
        sync(checkOn(20, day(-1), dow(0), dow(5)));
        assertArmed(at(0, 20), ReminderReceiver.A_CHECK, null); // today, its time still ahead
        sync(checkOn(8, day(-1), dow(0)));
        assertArmed(at(7, 8), ReminderReceiver.A_CHECK, null); // today, its time gone: in a week
    }

    @Test
    public void withoutDaysTheCheckIsDaily() {
        sync(check(8, day(-1)));
        assertArmed(at(1, 8), ReminderReceiver.A_CHECK, null);
        sync(check(20, day(-1)));
        assertArmed(at(0, 20), ReminderReceiver.A_CHECK, null);
    }

    /** Held back past midnight (an inexact alarm, a battery saver): not about a day that wasn't picked. */
    @Test
    public void aCheckArrivingOnADayNotPickedShowsNothingAndArmsTheNext() {
        sync(checkOn(8, day(-1), dow(-1), dow(2)));
        fire(ReminderReceiver.A_CHECK, null);
        assertNull(shown(CHECK));
        assertArmed(at(2, 8), ReminderReceiver.A_CHECK, null);
    }

    private void missedAt(long when) { missedAt("due:check", when); }

    private void missedAt(String mark, long when) {
        ctx.getSharedPreferences("tally_reminders", Context.MODE_PRIVATE).edit().putLong(mark, when).commit();
        new BootReceiver().onReceive(ctx, new Intent(Intent.ACTION_BOOT_COMPLETED));
    }

    @Test
    public void aCheckMissedTodayComesInAMinute() {
        sync(checkOn(11, day(-1), dow(0)));
        missedAt(at(0, 11));
        assertArmedInAMinute(ReminderReceiver.A_CHECK, null);
    }

    /** Off for two nights: yesterday's never came, and today's time has passed as well. */
    @Test
    public void aCheckMissedForDaysComesTodayWhenItIsADayForIt() {
        sync(checkOn(11, day(-2), dow(-1), dow(0)));
        missedAt(at(-1, 11));
        assertArmedInAMinute(ReminderReceiver.A_CHECK, null);
    }

    @Test
    public void aCheckMissedYesterdayWaitsForItsTimeToday() {
        sync(checkOn(15, day(-2), dow(-1), dow(0)));
        missedAt(at(-1, 15));
        assertArmed(at(0, 15), ReminderReceiver.A_CHECK, null);
    }

    @Test
    public void aCheckMissedYesterdayWaitsForTheNextPickedDay() {
        sync(checkOn(11, day(-2), dow(-1)));
        missedAt(at(-1, 11));
        assertArmed(at(6, 11), ReminderReceiver.A_CHECK, null);
    }

    @Test
    public void aCheckOnScreenGoesOnceItsDayIsNoLongerPicked() {
        sync(checkOn(8, day(-1), dow(0), dow(3)));
        fire(ReminderReceiver.A_CHECK, null);
        assertNotNull(shown(CHECK));
        sync(checkOn(9, day(-1), dow(0), dow(3))); // another time, the same days
        assertNotNull(shown(CHECK));
        sync(checkOn(9, day(-1), dow(3)));
        assertNull(shown(CHECK));
    }

    /** Shown yesterday and still there: today isn't picked, but yesterday was. */
    @Test
    public void aCheckLeftOnScreenStaysTheDayAfter() {
        sync(checkOn(8, day(-2), dow(-1), dow(0)));
        fire(ReminderReceiver.A_CHECK, null);
        ctx.getSharedPreferences("tally_reminders", Context.MODE_PRIVATE).edit().putString("shown:check", day(-1)).commit();
        sync(checkOn(8, day(-2), dow(-1)));
        assertNotNull(shown(CHECK));
        sync(checkOn(8, day(-2), dow(2)));
        assertNull(shown(CHECK));
    }

    // ---------- the evening reminder on picked weekdays ----------

    private static String dailyOn(int h, String lastEntry, int... dows) {
        StringBuilder d = new StringBuilder();
        for (int x : dows) d.append(d.length() == 0 ? "" : ",").append(x);
        return daily(h, lastEntry).replace("\"on\":true", "\"on\":true,\"days\":[" + d + "]");
    }

    @Test
    public void theNudgeIsArmedForTheNextPickedDay() {
        sync(dailyOn(21, day(-1), dow(3), dow(5)));
        assertArmed(at(3, 21), ReminderReceiver.A_DAILY, null);
        sync(dailyOn(21, day(-1), dow(0), dow(5)));
        assertArmed(at(0, 21), ReminderReceiver.A_DAILY, null); // today, its time still ahead
        sync(dailyOn(8, day(-1), dow(0)));
        assertArmed(at(7, 8), ReminderReceiver.A_DAILY, null); // today, its time gone: in a week
    }

    @Test
    public void aNudgeComesOnAPickedDayOnly() {
        sync(dailyOn(8, day(-1), dow(-1), dow(2)));
        fire(ReminderReceiver.A_DAILY, null); // held back past midnight
        assertNull(shown(NUDGE));
        assertArmed(at(2, 8), ReminderReceiver.A_DAILY, null);
        sync(dailyOn(8, day(-1), dow(0)));
        fire(ReminderReceiver.A_DAILY, null);
        assertNotNull(shown(NUDGE));
    }

    /** The phone was off at its time: a minute after starting on a picked day, else on the next one. */
    @Test
    public void aMissedNudgeComesOnlyOnAPickedDay() {
        sync(dailyOn(11, day(-1), dow(0), dow(4)));
        missedAt("due:nudge", at(0, 11));
        assertArmedInAMinute(ReminderReceiver.A_DAILY, null);
        sync(dailyOn(11, day(-1), dow(-1)));
        missedAt("due:nudge", at(-1, 11));
        assertArmed(at(6, 11), ReminderReceiver.A_DAILY, null);
    }

    @Test
    public void aNudgeOnScreenGoesOnceItsDayIsNoLongerPicked() {
        sync(dailyOn(8, day(-1), dow(0), dow(3)));
        fire(ReminderReceiver.A_DAILY, null);
        sync(dailyOn(9, day(-1), dow(0), dow(3))); // another time, the same days
        assertNotNull(shown(NUDGE));
        sync(dailyOn(9, day(-1), dow(3)));
        assertNull(shown(NUDGE));
    }

    /** The night the clock goes forward or back lies between: still at the set time of the picked day. */
    @Test
    public void theCheckKeepsItsTimeAcrossAClockChange() {
        java.util.TimeZone was = java.util.TimeZone.getDefault();
        try {
            java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("Europe/Berlin"));
            for (String change : new String[] {"2027-03-26T12:00:00Z", "2026-10-23T12:00:00Z"}) { // Fridays before one
                java.util.Calendar c = java.util.Calendar.getInstance();
                c.setTimeInMillis(java.time.Instant.parse(change).toEpochMilli());
                c.add(java.util.Calendar.DAY_OF_MONTH, 2);
                c.set(java.util.Calendar.HOUR_OF_DAY, 8);
                assertEquals(c.getTimeInMillis(),
                        ReminderReceiver.nextAt(java.time.Instant.parse(change).toEpochMilli(), 8, 0, new int[] {0}));
            }
        } finally {
            java.util.TimeZone.setDefault(was);
        }
    }

    @Test
    public void switchedOffMeansNoAlarm() {
        sync(daily(21, day(-1)));
        assertEquals(1, alarms(ReminderReceiver.A_DAILY, null).size());
        sync("{\"daily\":{\"on\":false}}");
        assertTrue(alarms(ReminderReceiver.A_DAILY, null).isEmpty());
    }

    @Test
    public void switchedOffTakesTheEveningNoticeAway() {
        sync(daily(9, day(-1)));
        fire(ReminderReceiver.A_DAILY, null);
        assertEquals(1, nm.getActiveNotifications().length);
        sync("{\"daily\":{\"on\":false},\"lastEntry\":\"" + day(-1) + "\"}");
        assertEquals(0, nm.getActiveNotifications().length);
    }

    // ---------- loans ----------

    @Test
    public void aLoanIsRemindedOnItsDayThenDailyWhileOpen() {
        sync(dues(9, loan("a", day(3))));
        assertArmed(at(3, 9), ReminderReceiver.A_DUE, "a");
        sync(dues(15, loan("a", day(0))));
        assertArmed(at(0, 15), ReminderReceiver.A_DUE, "a");
        fire(ReminderReceiver.A_DUE, "a");
        assertTrue(text(only(), Notification.EXTRA_TITLE).contains("Robin"));
        assertArmed(at(1, 15), ReminderReceiver.A_DUE, "a");
    }

    @Test
    public void anOverdueLoanWhoseTimeHasPassedComesInAMinute() {
        sync(dues(9, loan("a", day(-2))));
        assertArmedInAMinute(ReminderReceiver.A_DUE, "a");
    }

    @Test
    public void aPaidLoanLeavesTheScreenAndTheAlarms() {
        sync(dues(9, loan("a", day(0)), loan("b", day(0))));
        fire(ReminderReceiver.A_DUE, "a");
        fire(ReminderReceiver.A_DUE, "b");
        assertEquals(2, nm.getActiveNotifications().length);
        sync(dues(9, loan("b", day(0))));
        assertEquals(1, nm.getActiveNotifications().length);
        assertTrue(alarms(ReminderReceiver.A_DUE, "a").isEmpty());
        assertEquals(1, alarms(ReminderReceiver.A_DUE, "b").size());
    }

    @Test
    public void aDismissedReminderStaysAwayWhenTheLoanChanges() {
        sync(dues(9, loan("a", day(0))));
        fire(ReminderReceiver.A_DUE, "a");
        nm.cancelAll();
        sync(dues(9, loan("a", day(0)).replace("$75", "$50")));
        assertEquals(0, nm.getActiveNotifications().length);
    }

    @Test
    public void twoLoansNeverShareAReminder() {
        assertEquals("Aa".hashCode(), "BB".hashCode());
        sync(dues(9, loan("Aa", day(0)), loan("BB", day(0))));
        assertEquals(2, alarms(ReminderReceiver.A_DUE, null).size());
        fire(ReminderReceiver.A_DUE, "Aa");
        fire(ReminderReceiver.A_DUE, "BB");
        assertEquals(2, nm.getActiveNotifications().length);
        assertNotEquals(nm.getActiveNotifications()[0].getId(), nm.getActiveNotifications()[1].getId());
    }

    @Test
    public void aWeekLaterMovesTheReminderAndTellsThePageOnce() throws Exception {
        sync(dues(9, loan("a", day(-2))));
        fire(ReminderReceiver.A_DUE, "a");
        new ReminderReceiver().onReceive(ctx, new Intent(ReminderReceiver.A_EXTEND).putExtra("id", "a").putExtra("days", 7));
        assertEquals(0, nm.getActiveNotifications().length);
        assertArmed(at(7, 9), ReminderReceiver.A_DUE, "a"); // from today, not from the day it was due
        JSONArray q = new JSONArray(ReminderReceiver.takeActions(ctx));
        assertEquals(1, q.length());
        JSONObject o = q.getJSONObject(0);
        assertEquals("a", o.getString("id"));
        assertEquals(7, o.getInt("days"));
        assertEquals(day(0), o.getString("on"));
        assertEquals("[]", ReminderReceiver.takeActions(ctx));
    }

    /** A tab with two due days, as the page sends it: $100 on the first, $300 more on the second. */
    private static String twoDays(int first, int second) {
        return "{\"id\":\"a\",\"date\":\"" + day(first) + "\",\"kind\":\"lend\",\"who\":\"Robin\",\"amount\":\"$100\","
                + "\"total\":\"$400\",\"next\":{\"date\":\"" + day(second) + "\",\"amount\":\"$300\",\"total\":\"$400\","
                + "\"both\":\"$400\",\"bothTotal\":\"\"}}";
    }

    private void putOff(int days) {
        new ReminderReceiver().onReceive(ctx, new Intent(ReminderReceiver.A_EXTEND).putExtra("id", "a").putExtra("days", days));
    }

    private void assertSays(String has, String hasNot) {
        fire(ReminderReceiver.A_DUE, "a");
        String title = only().extras.getString(Notification.EXTRA_TITLE);
        assertTrue(title, title.contains(has));
        assertFalse(title, title.contains(hasNot));
    }

    @Test
    public void puttingOffOneDueDayKeepsTheNext() {
        sync(dues(9, twoDays(0, 2)));
        assertSays("$100", "$400");
        putOff(7);
        assertArmed(at(2, 9), ReminderReceiver.A_DUE, "a");
        assertSays("$300", "$100");
        putOff(1); // the second, from its day: the first, put off to day 7, still comes after it
        assertArmed(at(3, 9), ReminderReceiver.A_DUE, "a");
        putOff(7);
        assertArmed(at(7, 9), ReminderReceiver.A_DUE, "a");
        assertSays("$100", "$300");
    }

    @Test
    public void aDueDayPutOffToTheNextBecomesOne() {
        sync(dues(9, twoDays(0, 7)));
        putOff(7);
        assertArmed(at(7, 9), ReminderReceiver.A_DUE, "a");
        assertSays("$400", "$100");
    }

    @Test
    public void aDueDayPutOffBeforeTheNextKeepsBoth() {
        sync(dues(9, twoDays(0, 4)));
        putOff(1);
        assertArmed(at(1, 9), ReminderReceiver.A_DUE, "a");
        assertSays("$100", "$400");
        putOff(7); // from day 1, past the second
        assertArmed(at(4, 9), ReminderReceiver.A_DUE, "a");
    }

    @Test
    public void onceBothDaysHaveComeTheReminderAsksForBoth() {
        sync(dues(9, twoDays(-3, 0)));
        assertSays("$400", "$100");
        putOff(1);
        assertArmed(at(1, 9), ReminderReceiver.A_DUE, "a");
        assertSays("$400", "$100");
    }

    // ---------- every amount that is due, day by day ----------

    /** A tab as the page sends it: what is due on each day ({days from today, dollars}), and all that is left. */
    private static String tab(double left, double[]... due) {
        StringBuilder d = new StringBuilder();
        for (double[] x : due)
            d.append(d.length() == 0 ? "" : ",").append("{\"date\":\"").append(day((int) x[0])).append("\",\"amount\":")
                    .append(x[1]).append("}");
        return "{\"id\":\"a\",\"date\":\"" + day((int) due[0][0]) + "\",\"kind\":\"lend\",\"who\":\"Maya\",\"days\":[" + d
                + "],\"left\":" + left + ",\"fmt\":{\"pre\":\"$\",\"suf\":\"\",\"dec\":\".\",\"grp\":\",\",\"g1\":3,\"g2\":3,"
                + "\"min\":1,\"dp\":2,\"zero\":\"0\"}}";
    }

    private static double[] on(int days, double amount) { return new double[] {days, amount}; }

    private static String pretty(int days) {
        String p = android.text.format.DateFormat.getBestDateTimePattern(Locale.US, "EEEdMMM"); // the phone's own order
        return new SimpleDateFormat(p, Locale.US).format(ReminderReceiver.dayAt(days, 12, 0).getTime());
    }

    private String title() { return text(only(), Notification.EXTRA_TITLE); }

    private String big() { return text(only(), Notification.EXTRA_BIG_TEXT); }

    @Test
    @Config(qualifiers = "en-rUS")
    public void everyAmountThatIsDueHasItsLine() {
        sync(dues(9, tab(1150, on(-14, 50), on(-7, 40), on(0, 30), on(3, 1030))));
        fire(ReminderReceiver.A_DUE, "a");
        assertEquals("Maya owes you $120.00", title());
        assertEquals("$50.00 was due " + pretty(-14) + "\n$40.00 was due " + pretty(-7) + "\n$30.00 due today\n$1,150.00 in all",
                big());
    }

    @Test
    @Config(qualifiers = "en-rUS")
    public void oneDueDayReadsAsBefore() {
        sync(dues(9, tab(150, on(-7, 90), on(3, 60))));
        fire(ReminderReceiver.A_DUE, "a");
        assertEquals("Maya owes you $90.00", title());
        assertEquals("Was due " + pretty(-7) + " · $150.00 in all", big());
        sync(dues(9, tab(90, on(0, 90))));
        assertEquals("Due today", big());
    }

    @Test
    @Config(qualifiers = "en-rUS")
    public void pastSixDaysTheOldestFiveAndHowManyMore() {
        double[][] d = new double[8][];
        for (int i = 0; i < 8; i++) d[i] = on(i - 8, 10);
        sync(dues(9, tab(80, d)));
        fire(ReminderReceiver.A_DUE, "a");
        String[] said = big().split("\n");
        assertEquals("Maya owes you $80.00", title());
        assertEquals(6, said.length);
        assertEquals("$10.00 was due " + pretty(-8), said[0]);
        assertEquals("+ 3 more", said[5]);
        sync(dues(9, tab(60, java.util.Arrays.copyOf(d, 6))));
        assertEquals(6, big().split("\n").length);
        assertFalse(big(), big().contains("more"));
    }

    @Test
    public void puttingOffTakesEveryAmountShownAndNoOther() throws Exception {
        sync(dues(9, tab(200, on(-14, 50), on(-7, 40), on(3, 110))));
        fire(ReminderReceiver.A_DUE, "a");
        putOff(1);
        assertArmed(at(1, 9), ReminderReceiver.A_DUE, "a");
        putOff(7); // tapped twice, or again from day 1: past the one on day 3
        assertArmed(at(3, 9), ReminderReceiver.A_DUE, "a");
        JSONObject d = new JSONObject(ctx.getSharedPreferences("tally_reminders", Context.MODE_PRIVATE)
                .getString("config", "")).getJSONArray("dues").getJSONObject(0);
        assertEquals(2, d.getJSONArray("days").length());
        assertEquals(90, d.getJSONArray("days").getJSONObject(1).getDouble("amount"), 0);
        assertEquals(2, new JSONArray(ReminderReceiver.takeActions(ctx)).length());
    }

    /** A payment written while the notice is up: its lines follow, quietly. */
    @Test
    public void aPaymentRewritesTheLines() {
        sync(dues(9, tab(120, on(-14, 50), on(-7, 40), on(0, 30))));
        fire(ReminderReceiver.A_DUE, "a");
        sync(dues(9, tab(70, on(-7, 40), on(0, 30))));
        assertTrue(title(), title().contains("$70.00"));
        assertEquals(2, big().split("\n").length);
        assertTrue((only().flags & Notification.FLAG_ONLY_ALERT_ONCE) != 0);
        sync(dues(9, tab(30, on(0, 30))));
        assertEquals(1, big().split("\n").length);
    }

    /** Balances hidden: the page sends the days without figures. */
    @Test
    public void hiddenBalancesShowDotsOnEveryLine() {
        sync(dues(9, "{\"id\":\"a\",\"date\":\"" + day(-3) + "\",\"kind\":\"lend\",\"who\":\"\",\"days\":[{\"date\":\"" + day(-3)
                + "\"},{\"date\":\"" + day(0) + "\"}]}"));
        fire(ReminderReceiver.A_DUE, "a");
        assertTrue(title(), title().contains("••••"));
        assertEquals(2, big().split("\n").length);
        assertFalse(title() + big(), (title() + big()).contains("0.00"));
        assertTrue(big(), big().startsWith("••••"));
    }

    // ---------- the lock screen, restarts and alarm permission ----------

    @Test
    public void aLockScreenShowsNoNamesOrAmounts() {
        sync(dues(9, loan("a", day(0))));
        fire(ReminderReceiver.A_DUE, "a");
        Notification pub = only().publicVersion;
        assertNotNull(pub);
        String said = text(pub, Notification.EXTRA_TITLE) + " " + text(pub, Notification.EXTRA_TEXT);
        assertFalse(said, said.contains("Robin") || said.contains("75"));
    }

    @Test
    public void aRestartArmsEverythingAgain() {
        sync("{\"daily\":{\"on\":true,\"h\":21,\"m\":0},\"duesAt\":{\"h\":9,\"m\":0},\"dues\":[" + loan("a", day(3)) + "]}");
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        for (ScheduledAlarm a : new ArrayList<>(shadowOf(am).getScheduledAlarms())) am.cancel(a.operation);
        new BootReceiver().onReceive(ctx, new Intent(Intent.ACTION_BOOT_COMPLETED));
        assertArmed(at(0, 21), ReminderReceiver.A_DAILY, null);
        assertArmed(at(3, 9), ReminderReceiver.A_DUE, "a");
    }

    @Test
    public void aNudgeMissedWhileThePhoneWasOffComesWithinAMinuteOfStarting() {
        sync(daily(11, day(-1)));
        ctx.getSharedPreferences("tally_reminders", Context.MODE_PRIVATE).edit().putLong("due:nudge", at(0, 11)).commit();
        new BootReceiver().onReceive(ctx, new Intent(Intent.ACTION_BOOT_COMPLETED));
        assertArmedInAMinute(ReminderReceiver.A_DAILY, null);
    }

    @Test
    @Config(sdk = 35)
    public void withoutTheAlarmPermissionItIsStillArmed() {
        sync(daily(21, day(-1)));
        assertEquals(ShadowAlarmManager.WINDOW_EXACT, alarms(ReminderReceiver.A_DAILY, null).get(0).getWindowLengthMs());
        ShadowAlarmManager.setCanScheduleExactAlarms(false);
        sync(daily(21, day(-1))); // the same settings: only the permission changed
        ScheduledAlarm a = alarms(ReminderReceiver.A_DAILY, null).get(0);
        assertEquals(ShadowAlarmManager.WINDOW_HEURISTIC, a.getWindowLengthMs());
        assertEquals(at(0, 21), a.getTriggerAtMs());
        assertTrue(a.isAllowWhileIdle());
    }
}
