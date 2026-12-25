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

    private void missedAt(long when) {
        ctx.getSharedPreferences("tally_reminders", Context.MODE_PRIVATE).edit().putLong("due:check", when).commit();
        new BootReceiver().onReceive(ctx, new Intent(Intent.ACTION_BOOT_COMPLETED));
    }

    @Test
    public void aCheckMissedTodayComesInAMinute() {
        sync(checkOn(11, day(-1), dow(0)));
        missedAt(at(0, 11));
        assertArmedInAMinute(ReminderReceiver.A_CHECK, null);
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
