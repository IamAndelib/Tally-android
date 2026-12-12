package app.tally.expenses;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.content.res.Configuration;

import org.junit.Test;

/**
 * When coming back to Tally locks it (AppLock.due), which Lock after values are kept, and the lock screen's light or
 * dark (AppLock.uiModeFor).
 */
public class AppLockTest {
    private static final long T = 86_400_000L; // a day after the phone started: any elapsed-realtime moment

    @Test
    public void aFreshStartAlwaysLocks() {
        assertTrue(AppLock.due(false, -1, T, 0));
        assertTrue(AppLock.due(false, -1, T, 300));
        assertTrue(AppLock.due(false, T - 1, T, 300));
    }

    @Test
    public void notLeftSinceUnlockingNeverLocks() {
        // a recreate (renderer lost, a language change) with Tally on screen the whole time
        assertFalse(AppLock.due(true, -1, T, 0));
    }

    @Test
    public void rightAwayLocksOnAnyReturn() {
        assertTrue(AppLock.due(true, T, T, 0));
        assertTrue(AppLock.due(true, T - 1, T, 0));
    }

    @Test
    public void lockAfterCountsTimeAway() {
        assertFalse(AppLock.due(true, T - 59_999, T, 60));
        assertTrue(AppLock.due(true, T - 60_000, T, 60));
        assertFalse(AppLock.due(true, T - 299_999, T, 300));
        assertTrue(AppLock.due(true, T - 300_000, T, 300));
        assertTrue(AppLock.due(true, T - 3_600_000, T, 300));
    }

    @Test
    public void onlyTheOfferedChoicesAreKept() {
        assertEquals(0, AppLock.validAfter(0));
        assertEquals(60, AppLock.validAfter(60));
        assertEquals(300, AppLock.validAfter(300));
        assertEquals(0, AppLock.validAfter(30));
        assertEquals(0, AppLock.validAfter(-60));
        assertEquals(0, AppLock.validAfter(Integer.MAX_VALUE));
    }

    @Test
    public void theLockScreenTakesTallysThemeNotThePhones() {
        int phoneLight = Configuration.UI_MODE_TYPE_NORMAL | Configuration.UI_MODE_NIGHT_NO,
                phoneDark = Configuration.UI_MODE_TYPE_NORMAL | Configuration.UI_MODE_NIGHT_YES;
        // Tally dark on a light phone, and Tally light on a dark one: the night bits follow Tally, the rest stays
        assertEquals(phoneDark, AppLock.uiModeFor(phoneLight, true));
        assertEquals(phoneLight, AppLock.uiModeFor(phoneDark, false));
        assertEquals(phoneDark, AppLock.uiModeFor(phoneDark, true));
        assertEquals(phoneLight, AppLock.uiModeFor(phoneLight, false));
        int carUndefined = Configuration.UI_MODE_TYPE_CAR | Configuration.UI_MODE_NIGHT_UNDEFINED;
        assertEquals(Configuration.UI_MODE_TYPE_CAR | Configuration.UI_MODE_NIGHT_YES,
                AppLock.uiModeFor(carUndefined, true));
    }
}
