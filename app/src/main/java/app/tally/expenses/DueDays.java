package app.tally.expenses;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;

/**
 * A loan's due days as the page last sent them (ReminderReceiver), kept going while Tally stays closed: which have come,
 * what +1 day and +1 week move (as the page's extendLoan() does), and their sums written as the page writes money. Plain
 * Java, so app/src/test checks it without a phone.
 */
final class DueDays {
    private DueDays() { }

    /** What is due on one day (yyyy-MM-dd). */
    static final class Day {
        final String date;
        final double amount;

        Day(String date, double amount) {
            this.date = date;
            this.amount = amount;
        }
    }

    /** The days that have come by {@code today}, oldest first as given. */
    static List<Day> came(List<Day> days, String today) {
        List<Day> out = new ArrayList<>();
        for (Day d : days) if (d.date.compareTo(today) <= 0) out.add(d);
        return out;
    }

    /** Every day that has come (or, with none, the first) moves to {@code to}; days that meet become one. */
    static List<Day> putOff(List<Day> days, String to, String today) {
        List<Day> move = came(days, today), out = new ArrayList<>();
        if (move.isEmpty() && !days.isEmpty()) move.add(days.get(0));
        double amount = sum(move);
        boolean placed = move.isEmpty();
        for (Day d : days) {
            if (move.contains(d)) continue;
            if (!placed && d.date.compareTo(to) >= 0) {
                boolean meet = d.date.equals(to);
                out.add(new Day(to, meet ? round(amount + d.amount) : amount));
                placed = true;
                if (meet) continue;
            }
            out.add(d);
        }
        if (!placed) out.add(new Day(to, amount));
        return out;
    }

    static double sum(List<Day> days) {
        double s = 0;
        for (Day d : days) s = round(s + d.amount);
        return s;
    }

    /** To 3 decimals, as every amount in Tally. */
    private static double round(double n) { return Math.round(n * 1000) / 1000.0; }

    /**
     * How the page writes an amount of a currency: what stands before and after the figure, the decimal and the group
     * separator, the size of the last group and of those before it (3 and 2 in India), how many digits the first group
     * needs (2: 1234,00 but 12.345,00), the decimals, and the digit zero.
     */
    static final class Money {
        final String pre, suf, dec, grp;
        final int g1, g2, min, dp, zero;

        Money(String pre, String suf, String dec, String grp, int g1, int g2, int min, int dp, String zero) {
            this.pre = pre;
            this.suf = suf;
            this.dec = dec;
            this.grp = grp;
            this.g1 = Math.max(1, g1);
            this.g2 = Math.max(1, g2);
            this.min = min;
            this.dp = Math.max(0, Math.min(3, dp));
            this.zero = zero.isEmpty() ? '0' : zero.codePointAt(0);
        }
    }

    static String figure(double n, Money m) {
        String s = BigDecimal.valueOf(round(Math.abs(n))).setScale(m.dp, RoundingMode.HALF_UP).toPlainString();
        int dot = s.indexOf('.'), len = dot < 0 ? s.length() : dot;
        boolean group = !m.grp.isEmpty() && len >= m.g1 + m.min;
        StringBuilder b = new StringBuilder(m.pre);
        for (int i = 0; i < s.length(); i++) {
            if (i == dot) {
                b.append(m.dec);
                continue;
            }
            int left = len - i; // whole digits from here on
            if (group && i > 0 && i < len && left >= m.g1 && (left - m.g1) % m.g2 == 0) b.append(m.grp);
            b.appendCodePoint(m.zero + (s.charAt(i) - '0'));
        }
        return b.append(m.suf).toString();
    }
}
