package app.tally.expenses;

import java.time.YearMonth;

/**
 * The month a day belongs to when months start on payday (Settings, Region), by the page's rule (period.js, monthOf()),
 * for the ring widget after midnight. Plain Java, so app/src/test checks it without a phone.
 */
final class PayMonth {
    private PayMonth() { }

    /**
     * The month ("2026-06") of {@code day} ("2026-06-17"), when months start on day {@code start}, 31 for the last: a
     * shorter month's last day. Up to the 15th it has the name of the month it starts in, later of the one it ends in.
     */
    static String of(String day, int start) {
        YearMonth m = YearMonth.parse(day.substring(0, 7));
        if (start <= 1) return m.toString();
        boolean begun = Integer.parseInt(day.substring(8, 10)) >= Math.min(start, m.lengthOfMonth());
        if (start > 15) return (begun ? m.plusMonths(1) : m).toString();
        return (begun ? m : m.minusMonths(1)).toString();
    }
}
