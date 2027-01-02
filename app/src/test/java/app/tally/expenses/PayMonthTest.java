package app.tally.expenses;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

/** The month a day belongs to when months start on payday (PayMonth), as the page names it. */
public class PayMonthTest {
    private static void is(String month, String day, int start) {
        assertEquals(day + " from " + start, month, PayMonth.of(day, start));
    }

    @Test
    public void fromTheFirstItIsTheCalendars() {
        is("2026-06", "2026-06-01", 1);
        is("2026-06", "2026-06-30", 1);
        is("2026-06", "2026-06-30", 0); // data saved before there was a choice
    }

    @Test
    public void upToThe15thItHasTheNameOfTheMonthItStartsIn() {
        is("2026-05", "2026-06-14", 15);
        is("2026-06", "2026-06-15", 15);
        is("2025-12", "2026-01-09", 10);
    }

    @Test
    public void laterItHasTheNameOfTheMonthItEndsIn() {
        is("2026-06", "2026-06-24", 25);
        is("2026-07", "2026-06-25", 25);
        is("2027-01", "2026-12-25", 25);
    }

    @Test
    public void aShorterMonthStartsOnItsLastDay() {
        is("2026-02", "2026-02-27", 31);
        is("2026-03", "2026-02-28", 31);
        is("2028-02", "2028-02-28", 30);
        is("2028-03", "2028-02-29", 30);
        is("2026-06", "2026-06-29", 31);
        is("2026-07", "2026-06-30", 31);
    }
}
