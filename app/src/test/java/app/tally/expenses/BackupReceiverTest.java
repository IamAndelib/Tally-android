package app.tally.expenses;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.shadows.ShadowAlarmManager.ScheduledAlarm;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;

/** The daily backup: a good backup file is never lost, half-written or replaced by an empty one, and a failure is said. */
@RunWith(RobolectricTestRunner.class)
public class BackupReceiverTest {
    private static final String NAME = BackupReceiver.NAME, TEMP = BackupReceiver.TEMP;
    private static final String EMPTY = "{\"accounts\":[],\"txns\":[],\"loans\":[],\"assets\":[]}";
    private Context ctx;
    private FakeFolder folder;
    private long now;

    @Before
    public void setUp() {
        now = Noon.set();
        ctx = RuntimeEnvironment.getApplication();
        folder = Robolectric.buildContentProvider(FakeFolder.class).create(FakeFolder.AUTHORITY).get();
        BackupReceiver.setConfig(ctx, "{\"on\":false}"); // forgets the last test's data, held in memory
        BackupReceiver.setConfig(ctx, "{\"on\":true,\"h\":23,\"m\":0}");
        BackupReceiver.setFolder(ctx, FakeFolder.TREE);
    }

    @After
    public void tearDown() { Noon.reset(); }

    /** A notebook with one account and a note that makes it as long as needed. */
    private static String notebook(String note) {
        return "{\"accounts\":[{\"id\":\"a\",\"name\":\"" + note + "\"}],\"txns\":[]}";
    }

    private JSONObject status() throws Exception { return new JSONObject(BackupReceiver.status(ctx)); }

    // ---------- the file ----------

    @Test
    public void writesOneFileHoldingExactlyTheData() throws Exception {
        String data = notebook("Café 财布 👛");
        BackupReceiver.setData(ctx, data);
        assertNull(BackupReceiver.run(ctx, false));
        assertEquals(data, folder.text(NAME));
        assertNull(folder.text(TEMP));
        assertTrue(status().getLong("last") >= now);
    }

    @Test
    public void aShorterBackupLeavesNothingOfTheLongerOne() throws Exception {
        BackupReceiver.setData(ctx, notebook("a much longer name than the next one"));
        BackupReceiver.run(ctx, false);
        BackupReceiver.setData(ctx, notebook("b"));
        assertNull(BackupReceiver.run(ctx, false));
        assertEquals(notebook("b"), folder.text(NAME));
    }

    @Test
    public void unchangedDataIsNotWrittenAgainUnlessAsked() {
        BackupReceiver.setData(ctx, notebook("a"));
        BackupReceiver.run(ctx, false);
        folder.written.clear();
        BackupReceiver.setData(ctx, notebook("a")); // every start sends it again
        assertNull(BackupReceiver.run(ctx, false));
        assertTrue(folder.written.isEmpty());
        assertNull(BackupReceiver.run(ctx, true)); // "Back up now"
        assertEquals(Arrays.asList(TEMP, NAME, day(now)), folder.written);
    }

    @Test
    public void anEmptyOrBrokenStateNeverReplacesABackup() throws Exception {
        folder.put(NAME, notebook("kept"));
        for (String bad : new String[]{EMPTY, "{}", "[]", "", "not JSON", "{\"accounts\":[{\"id\":\"a\"}]}"}) {
            BackupReceiver.setData(ctx, bad);
            assertNull(BackupReceiver.run(ctx, false));
            assertEquals(BackupReceiver.E_NOTHING, BackupReceiver.run(ctx, true));
            assertEquals(notebook("kept"), folder.text(NAME));
        }
    }

    // ---------- the last seven days ----------

    private static String day(long ms) { return BackupReceiver.dayName(ms); }

    private static final long DAY = 24 * 3600_000L;

    /** A backup holding {@code note}, made {@code days} days from now (at noon, so a clock change never moves it). */
    private void backUp(int days, String note) {
        BackupReceiver.setData(ctx, notebook(note));
        assertNull(BackupReceiver.run(ctx, false, now + days * DAY));
    }

    private static List<String> days(JSONObject o) throws Exception {
        List<String> out = new ArrayList<>();
        JSONArray a = o.getJSONArray("days");
        for (int i = 0; i < a.length(); i++) out.add(a.getString(i));
        return out;
    }

    private JSONObject readAuto() throws Exception { return new JSONObject(BackupReceiver.readAuto(ctx)); }

    private static String iso(long ms) { return day(ms).substring("Tally backup ".length()).replace(".json", ""); }

    @Test
    public void aDaysFileIsNamedByItsDateInAnyLanguage() {
        assertTrue(day(now), day(now).matches("Tally backup \\d{4}-\\d{2}-\\d{2}\\.json"));
        Locale was = Locale.getDefault();
        try {
            Locale.setDefault(Locale.forLanguageTag("ar-EG-u-nu-arab"));
            assertTrue(day(now), day(now).matches("Tally backup [0-9]{4}-[0-9]{2}-[0-9]{2}\\.json"));
        } finally {
            Locale.setDefault(was);
        }
    }

    @Test
    public void keepsOneFileADay() throws Exception {
        backUp(0, "morning");
        backUp(0, "evening");
        backUp(1, "next day");
        assertEquals(notebook("evening"), folder.text(day(now)));
        assertEquals(notebook("next day"), folder.text(day(now + DAY)));
        assertEquals(notebook("next day"), folder.text(NAME));
        assertEquals(3, folder.names().size());
    }

    @Test
    public void keepsTheNewestSeven() throws Exception {
        for (int d = 0; d < 9; d++) backUp(d * 3, "day " + d); // days nothing changed don't count
        assertEquals(Arrays.asList(day(now), day(now + 3 * DAY)), folder.deleted.stream()
                .filter(n -> !n.equals(TEMP)).collect(Collectors.toList()));
        assertEquals(notebook("day 8"), folder.text(NAME));
        List<String> want = new ArrayList<>();
        for (int d = 8; d > 1; d--) want.add(iso(now + d * 3 * DAY));
        assertEquals(want, days(readAuto()));
    }

    @Test
    public void onlyItsOwnDatedFilesAreDeleted() throws Exception {
        String[] others = {"Tally backup 2020-01-01 (1).json", "Tally backup 2020-01-01.json.bak",
                "tally-backup-2020-01-01.json", "My Tally backup 2020-01-01.json", "Tally backup 20-01-01.json", "photo.jpg"};
        for (String n : others) folder.put(n, "kept");
        folder.put("Tally backup 2020-01-01.json", notebook("old"));
        for (int d = 0; d < 9; d++) backUp(d, "day " + d);
        for (String n : others) assertEquals("kept", folder.text(n));
        assertNull(folder.text("Tally backup 2020-01-01.json"));
        assertEquals(BackupReceiver.DAYS, days(readAuto()).size());
    }

    @Test
    public void aDatedFileThatCantBeWrittenIsNoFailure() throws Exception {
        for (int d = 0; d < 7; d++) backUp(d, "day " + d);
        folder.deleted.clear();
        folder.locked = day(now + 7 * DAY);
        backUp(7, "day 7");
        assertEquals(notebook("day 7"), folder.text(NAME));
        assertEquals("", status().getString("error"));
        assertEquals(Arrays.asList(TEMP), folder.deleted); // no earlier day goes before today's is there
        assertEquals(7, days(readAuto()).size());
    }

    @Test
    public void aDatedFileThatDidNotLandDeletesNothing() throws Exception {
        for (int d = 0; d < 7; d++) backUp(d, "day " + d);
        folder.put(day(now + 7 * DAY), "half of a ba");
        folder.locked = day(now + 7 * DAY);
        folder.deleted.clear();
        backUp(7, "day 7");
        assertEquals(Arrays.asList(TEMP), folder.deleted);
        assertEquals(notebook("day 0"), folder.text(day(now)));
    }

    @Test
    public void aPhoneSetToAnOldDateKeepsTodaysFile() throws Exception {
        for (int d = 0; d < 7; d++) backUp(d, "day " + d);
        backUp(-3000, "clock set back");
        assertEquals(notebook("clock set back"), folder.text(day(now - 3000 * DAY)));
        assertNull(folder.text(day(now))); // the oldest of the others made room
        assertEquals(notebook("day 6"), folder.text(day(now + 6 * DAY)));
        assertEquals(7, days(readAuto()).size());
    }

    @Test
    public void theDaysAreListedWhenTheMainFileIsGoneOrBroken() throws Exception {
        assertEquals(0, days(readAuto()).size());
        backUp(0, "first");
        backUp(1, "second");
        List<String> want = Arrays.asList(iso(now + DAY), iso(now));
        assertEquals(want, days(readAuto()));
        folder.put(NAME, "{\"accou");
        assertEquals("{\"accou", readAuto().getString("text"));
        assertEquals(want, days(readAuto()));
        folder.remove(NAME);
        assertTrue(readAuto().getBoolean("none"));
        assertEquals(want, days(readAuto()));
        folder.broken = new SecurityException("not allowed");
        assertFalse(readAuto().has("days"));
    }

    @Test
    public void aDayIsReadBackAndNothingElse() throws Exception {
        backUp(0, "first");
        backUp(1, "second");
        JSONObject o = new JSONObject(BackupReceiver.readDay(ctx, iso(now)));
        assertEquals(notebook("first"), o.getString("text"));
        assertEquals(iso(now), o.getString("day"));
        folder.put("Tally backup x.json", "other");
        for (String bad : new String[]{"../x", "", "x", "2026-12-14.json", "2020-01-01", null})
            assertEquals(bad, BackupReceiver.E_NO_FILE, new JSONObject(BackupReceiver.readDay(ctx, bad)).getString("error"));
        folder.broken = new SecurityException("not allowed");
        assertEquals(BackupReceiver.E_NO_ACCESS, new JSONObject(BackupReceiver.readDay(ctx, iso(now))).getString("error"));
        assertEquals(BackupReceiver.E_NO_FILE, new JSONObject(BackupReceiver.readDay(ctx, "../x")).getString("error"));
    }

    // ---------- failures ----------

    @Test
    public void whenTheBackupCantBeWrittenTheNewDataIsKeptBesideIt() throws Exception {
        folder.put(NAME, notebook("old"));
        folder.locked = NAME;
        BackupReceiver.setData(ctx, notebook("new"));
        assertEquals(BackupReceiver.E_TEMP, BackupReceiver.run(ctx, false));
        assertEquals(notebook("old"), folder.text(NAME));
        assertEquals(notebook("new"), folder.text(TEMP));
        assertEquals(BackupReceiver.E_TEMP, status().getString("error"));
    }

    @Test
    public void aWriteThatDidNotLandIsNoticedBeforeTheBackupIsTouched() throws Exception {
        folder.put(NAME, notebook("old"));
        folder.losesWrites = true;
        BackupReceiver.setData(ctx, notebook("new"));
        assertEquals(BackupReceiver.E_WRITE, BackupReceiver.run(ctx, false));
        assertEquals(notebook("old"), folder.text(NAME));
        assertFalse(folder.written.contains(NAME));
    }

    @Test
    public void aFullPhoneIsNotAMissingFolder() throws Exception {
        folder.put(NAME, notebook("old"));
        folder.full = true;
        BackupReceiver.setData(ctx, notebook("new"));
        assertEquals(BackupReceiver.E_WRITE, BackupReceiver.run(ctx, false));
        assertEquals(notebook("old"), folder.text(NAME));
    }

    @Test
    public void aFailedBackupIsTriedAgainAndItsErrorCleared() throws Exception {
        BackupReceiver.setData(ctx, notebook("a"));
        folder.broken = new SecurityException("not allowed");
        assertEquals(BackupReceiver.E_NO_ACCESS, BackupReceiver.run(ctx, false));
        folder.broken = new IllegalArgumentException("no such folder");
        assertEquals(BackupReceiver.E_GONE, BackupReceiver.run(ctx, false));
        assertEquals(0, status().getLong("last"));
        folder.broken = null;
        assertNull(BackupReceiver.run(ctx, false));
        assertEquals(notebook("a"), folder.text(NAME));
        assertEquals("", status().getString("error"));
    }

    @Test
    public void whatIsSavedDuringABackupGoesIntoTheNext() throws Exception {
        BackupReceiver.setData(ctx, notebook("first"));
        folder.onWrite = () -> BackupReceiver.setData(ctx, notebook("second"));
        assertNull(BackupReceiver.run(ctx, false));
        assertEquals(notebook("first"), folder.text(NAME));
        assertNull(BackupReceiver.run(ctx, false));
        assertEquals(notebook("second"), folder.text(NAME));
    }

    // ---------- Restore ----------

    @Test
    public void restoreReadsTheBackupBack() throws Exception {
        assertTrue(new JSONObject(BackupReceiver.readAuto(ctx)).getBoolean("none"));
        BackupReceiver.setData(ctx, notebook("a"));
        BackupReceiver.run(ctx, false);
        assertEquals(notebook("a"), new JSONObject(BackupReceiver.readAuto(ctx)).getString("text"));
        folder.broken = new SecurityException("not allowed");
        JSONObject o = new JSONObject(BackupReceiver.readAuto(ctx));
        assertEquals(BackupReceiver.E_NO_ACCESS, o.getString("error"));
        assertFalse(o.has("none")); // "no backup here" and "can't look" are told apart
    }

    // ---------- the alarm ----------

    private List<ScheduledAlarm> alarms() {
        List<ScheduledAlarm> out = new ArrayList<>(shadowOf((AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE)).getScheduledAlarms());
        out.removeIf(a -> !BackupReceiver.A_BACKUP.equals(shadowOf(a.operation).getSavedIntent().getAction())); // the midnight one
        return out;
    }

    @Test
    public void armedForItsTimeAndOnlyWhileOn() {
        assertEquals(1, alarms().size());
        assertEquals(ReminderReceiver.dayAt(0, 23, 0).getTimeInMillis(), alarms().get(0).getTriggerAtMs());
        BackupReceiver.setConfig(ctx, "{\"on\":true,\"h\":8,\"m\":30}"); // gone by today
        assertEquals(1, alarms().size());
        assertEquals(ReminderReceiver.dayAt(1, 8, 30).getTimeInMillis(), alarms().get(0).getTriggerAtMs());
        BackupReceiver.setConfig(ctx, "{\"on\":false}");
        assertTrue(alarms().isEmpty());
    }

    @Test
    public void aBackupMissedWhileThePhoneWasOffComesWithinAMinuteOfStarting() {
        BackupReceiver.setConfig(ctx, "{\"on\":true,\"h\":8,\"m\":0}");
        BackupReceiver.setData(ctx, notebook("a"));
        ctx.getSharedPreferences("tally_backup", Context.MODE_PRIVATE).edit()
                .putLong("ran", ReminderReceiver.dayAt(-1, 8, 0).getTimeInMillis()).commit();
        new BootReceiver().onReceive(ctx, new Intent(Intent.ACTION_BOOT_COMPLETED));
        long in = alarms().get(0).getTriggerAtMs() - now;
        assertTrue("armed in " + in + " ms", in >= 60_000 && in < 120_000);
    }

    @Test
    public void switchedOffTakesTheCouldntBackUpNoticeAway() {
        android.app.NotificationManager nm = (android.app.NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        ReminderReceiver.show(ctx, ReminderReceiver.CH_BACKUP, 3, "t", "x", ReminderReceiver.openApp(ctx, "backup", 3), null);
        assertEquals(1, nm.getActiveNotifications().length);
        BackupReceiver.setConfig(ctx, "{\"on\":false}");
        assertEquals(0, nm.getActiveNotifications().length);
    }

    // ---------- cut short ----------

    private Notification notice() {
        return shadowOf((NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE)).getNotification(3);
    }

    /** The alarm comes, and its work is done. */
    private void nightly() throws Exception {
        ctx.sendBroadcast(new Intent(ctx, BackupReceiver.class).setAction(BackupReceiver.A_BACKUP));
        shadowOf(Looper.getMainLooper()).idle();
        for (Thread t : Thread.getAllStackTraces().keySet()) if (BackupReceiver.THREAD.equals(t.getName())) t.join(10_000);
    }

    /** Out of memory half-way: said, as any other failure is, and gone once a backup lands. */
    @Test
    public void aBackupThatRanOutOfMemoryIsSaid() throws Exception {
        BackupReceiver.setData(ctx, notebook("a"));
        folder.onWrite = () -> { throw new OutOfMemoryError("test"); };
        nightly();
        assertEquals(BackupReceiver.E_WRITE, status().getString("error"));
        assertNotNull(notice());
        nightly();
        assertEquals(notebook("a"), folder.text(NAME));
        assertEquals("", status().getString("error"));
        assertNull(notice());
    }

    /** Android ended Tally in the middle of one: the next time Tally runs it is said, and tried again. */
    @Test
    public void aBackupCutShortIsTriedAgain() throws Exception {
        BackupReceiver.setConfig(ctx, "{\"on\":true,\"h\":11,\"m\":0}"); // an hour ago
        BackupReceiver.setData(ctx, notebook("a"));
        ctx.getSharedPreferences("tally_backup", Context.MODE_PRIVATE).edit().putLong("ran", now).putBoolean("began", true).commit();
        BackupReceiver.schedule(ctx);
        long in = alarms().get(0).getTriggerAtMs() - now;
        assertTrue("armed in " + in + " ms", in >= 60_000 && in < 120_000);
        assertEquals(BackupReceiver.E_WRITE, status().getString("error"));
        nightly();
        assertEquals("", status().getString("error"));
        BackupReceiver.schedule(ctx);
        assertTrue(alarms().get(0).getTriggerAtMs() - now > 22 * 3600_000L); // tomorrow's
    }

    // ---------- the copy beside it, and a folder still loading ----------

    @Test
    public void theCopyBesideItIsReadWhenTheBackupIsMissingOrBroken() throws Exception {
        folder.put(TEMP, notebook("newest"));
        ctx.getSharedPreferences("tally_backup", Context.MODE_PRIVATE).edit().putLong("last", now).commit(); // the last one that went well
        assertEquals(notebook("newest"), readAuto().getString("text"));
        assertEquals("newer than that, no day known", 0, readAuto().getLong("when"));
        assertFalse(readAuto().has("none"));
        folder.put(NAME, notebook("newest").substring(0, 20)); // the write stopped here
        assertEquals(notebook("newest"), readAuto().getString("text"));
        folder.put(NAME, notebook("older")); // whole, but the last backup got no further than the copy
        assertEquals(notebook("newest"), readAuto().getString("text"));
        assertEquals(0, readAuto().getLong("when"));
        folder.put(NAME, notebook("newest")); // written too, only the copy couldn't be deleted
        assertEquals(notebook("newest"), readAuto().getString("text"));
        assertEquals(now, readAuto().getLong("when"));
        folder.unreadable = TEMP;
        assertEquals(notebook("newest"), readAuto().getString("text"));
        folder.unreadable = null;
        folder.faulty = TEMP; // the folder's app fails on the copy alone: the backup itself is there
        assertEquals(notebook("newest"), readAuto().getString("text"));
        folder.faulty = null;
        folder.remove(NAME);
        folder.put(TEMP, notebook("newest").substring(0, 20)); // no use either
        assertTrue(readAuto().getBoolean("none"));
    }

    @Test
    public void theCopyIsReadWhenTheBackupCantBeOpened() throws Exception {
        folder.put(NAME, notebook("old"));
        folder.unreadable = NAME;
        assertEquals(BackupReceiver.E_READ, readAuto().getString("error"));
        folder.put(TEMP, notebook("newest"));
        assertEquals(notebook("newest"), readAuto().getString("text"));
    }

    @Test
    public void theOnlyWholeCopyIsNeverWrittenOverFirst() throws Exception {
        folder.put(NAME, notebook("newest").substring(0, 20)); // the write stopped here, the copy beside it is whole
        folder.put(TEMP, notebook("newest"));
        BackupReceiver.setData(ctx, notebook("later"));
        folder.locked = day(now); // no room for one more file
        assertEquals(BackupReceiver.E_WRITE, BackupReceiver.run(ctx, false));
        assertEquals(notebook("newest"), folder.text(TEMP));
        folder.locked = null;
        assertNull(BackupReceiver.run(ctx, false));
        assertEquals(day(now), folder.written.get(0)); // whole there, before the copy goes
        assertEquals(notebook("later"), folder.text(NAME));
        assertNull(folder.text(TEMP));
    }

    @Test
    public void theDaysOfAFolderStillLoadingAreWaitedFor() throws Exception {
        folder.put(day(now), notebook("a"));
        BackupReceiver.loadWait = 1;
        folder.loading = 3;
        JSONObject o = readAuto();
        assertTrue(o.getBoolean("none"));
        assertEquals(1, o.getJSONArray("days").length());
        folder.loading = 1000; // one that never ends is not waited for at every look
        long at = android.os.SystemClock.elapsedRealtime();
        readAuto();
        assertTrue(android.os.SystemClock.elapsedRealtime() - at <= 11);
        folder.loading = 0;
    }

    @Test
    public void aFolderStillLoadingIsAskedAgain() throws Exception {
        folder.put(NAME, notebook("a"));
        BackupReceiver.loadWait = 1;
        folder.loading = 3;
        assertEquals(notebook("a"), readAuto().getString("text"));
        BackupReceiver.setData(ctx, notebook("b"));
        folder.loading = 2;
        assertNull(BackupReceiver.run(ctx, false));
        assertEquals(Arrays.asList(day(now), NAME), folder.names()); // no second file beside it
    }

    /** Ten looks and still loading: a backup may be there, so the folder isn't called empty (the page then asks). */
    @Test
    public void aFolderThatNeverStopsLoadingIsNotAnEmptyOne() throws Exception {
        BackupReceiver.loadWait = 1;
        folder.loading = 100000;
        JSONObject o = readAuto();
        folder.loading = 0;
        assertFalse(o.has("none"));
        assertEquals(BackupReceiver.E_READ, o.getString("error"));
        assertTrue(readAuto().getBoolean("none")); // loaded, and really empty
    }

    @Test
    public void aFolderWhoseAppDoesNotAnswerIsNotAnEmptyOne() throws Exception {
        folder.silent = true;
        assertFalse(readAuto().has("none"));
        assertEquals(BackupReceiver.E_READ, readAuto().getString("error"));
    }
}
