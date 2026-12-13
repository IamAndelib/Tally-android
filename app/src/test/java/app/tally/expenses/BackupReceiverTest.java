package app.tally.expenses;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.app.AlarmManager;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.shadows.ShadowAlarmManager.ScheduledAlarm;

import java.util.Arrays;
import java.util.List;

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
        assertEquals(Arrays.asList(TEMP, NAME), folder.written);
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
        // Android 7 keeps the reason to itself and hands back no file at all
        assertEquals(Build.VERSION.SDK_INT < 26 ? BackupReceiver.E_UNWRITABLE : BackupReceiver.E_WRITE,
                BackupReceiver.run(ctx, false));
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
        return shadowOf((AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE)).getScheduledAlarms();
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
}
