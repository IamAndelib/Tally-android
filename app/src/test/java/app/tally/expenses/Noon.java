package app.tally.expenses;

import android.os.SystemClock;

import java.util.SimpleTimeZone;
import java.util.TimeZone;

/**
 * The tests' clock: the real time, in a time zone where it is noon now, so "earlier today" and "later today" exist
 * whatever time the tests run at.
 */
final class Noon {
    private static final long DAY = 24 * 60 * 60_000L;
    private static TimeZone before;

    private Noon() { }

    /** Returns now, in milliseconds. */
    static long set() {
        long now = System.currentTimeMillis();
        before = TimeZone.getDefault();
        TimeZone.setDefault(new SimpleTimeZone((int) (DAY / 2 - now % DAY), "Noon"));
        SystemClock.setCurrentTimeMillis(now); // Robolectric's own clock starts in 1970
        return now;
    }

    static void reset() { TimeZone.setDefault(before); }
}
