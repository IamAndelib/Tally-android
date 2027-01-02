package app.tally.expenses;

/**
 * The weekdays the evening reminder and the balance check come on (ReminderReceiver): 0 is Sunday, 6 Saturday, as in
 * the page. Plain Java, so app/src/test checks it without a phone.
 */
final class CheckDays {
    private CheckDays() { }

    /** The days the page sent, without any that can't be; none at all (a config saved by Tally 1.5.9) is every day. */
    static int[] of(int[] sent) {
        int[] out = new int[7];
        int n = 0;
        for (int d = 0; d < 7; d++) if (sent != null && in(sent, d)) out[n++] = d;
        return n == 0 ? new int[] {0, 1, 2, 3, 4, 5, 6} : java.util.Arrays.copyOf(out, n);
    }

    static boolean in(int[] days, int dow) {
        for (int d : days) if (d == dow) return true;
        return false;
    }

    /** How many days from weekday {@code dow} (today) to the next picked one: 0 is today, unless its time has passed. */
    static int ahead(int[] days, int dow, boolean todayPassed) {
        for (int n = todayPassed ? 1 : 0; n < 7; n++) if (in(days, (dow + n) % 7)) return n;
        return 7;
    }
}
