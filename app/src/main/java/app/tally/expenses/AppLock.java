package app.tally.expenses;

import android.app.KeyguardManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;

/**
 * App lock (docs/specs/app-lock.md): what Settings → Privacy → Lock Tally keeps, and when coming back locks. The lock
 * screen and Android's prompt are in MainActivity. Kept on this phone only (left out of Android's backup and device
 * transfer): a lock set on one phone means nothing on another.
 */
final class AppLock {
    static final String PREFS = "tally_lock";
    /** The "Lock after" choices, in seconds away from Tally: right away, 1 minute, 5 minutes. */
    static final int[] AFTER = {0, 60, 300};
    /** Back from one of Tally's own screens (a file picker, a settings page) within this long: no lock. */
    static final long OWN_TRIP_MS = 10 * 60 * 1000L;

    private AppLock() { }

    /**
     * Whether coming back to Tally locks it. {@code unlocked}: unlocked once since Tally's process started (a fresh
     * start always locks); {@code leftAt}: when Tally last left the screen (elapsed-realtime ms, -1 = not since
     * unlocking); {@code afterSec}: the Lock after choice. The elapsed-realtime clock can't be moved by the person, and
     * never runs back within one process.
     */
    static boolean due(boolean unlocked, long leftAt, long now, int afterSec) {
        if (!unlocked) return true;
        if (leftAt < 0) return false;
        return now - leftAt >= afterSec * 1000L;
    }

    /**
     * The phone's uiMode with its night bits set to Tally's own theme ({@code dark}: what the page shows), the rest kept:
     * the lock screen's colours come from the resources of that mode (MainActivity.themed), so its texts and button
     * match the page's colour behind them even when the phone's night mode differs.
     */
    static int uiModeFor(int uiMode, boolean dark) {
        return (uiMode & ~Configuration.UI_MODE_NIGHT_MASK)
                | (dark ? Configuration.UI_MODE_NIGHT_YES : Configuration.UI_MODE_NIGHT_NO);
    }

    /** A Lock after value from the page, or right away for anything that isn't one of the choices. */
    static int validAfter(int sec) {
        for (int a : AFTER) if (a == sec) return sec;
        return 0;
    }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** The switch as the person set it. */
    static boolean wanted(Context c) {
        return prefs(c).getBoolean("on", false);
    }

    static void setWanted(Context c, boolean on) {
        prefs(c).edit().putBoolean("on", on).apply();
    }

    static int after(Context c) {
        return validAfter(prefs(c).getInt("after", 0));
    }

    static void setAfter(Context c, int sec) {
        prefs(c).edit().putInt("after", validAfter(sec)).apply();
    }

    /** The phone has a screen lock (PIN, pattern, password): without one there is nothing to unlock with. */
    static boolean secure(Context c) {
        KeyguardManager km = (KeyguardManager) c.getSystemService(Context.KEYGUARD_SERVICE);
        return km != null && km.isDeviceSecure();
    }

    /**
     * The lock in force: switched on, on a phone with a screen lock. Once Tally sees that the phone's screen lock was
     * removed, the switch turns off (nobody is ever locked out of their own notebook): Settings shows it off, and
     * setting a screen lock again later doesn't bring the lock back by itself while the widget and notifications
     * show what they show with the lock off.
     */
    static boolean on(Context c) {
        if (!wanted(c)) return false;
        if (secure(c)) return true;
        setWanted(c, false);
        return false;
    }
}
