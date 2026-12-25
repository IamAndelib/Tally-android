package app.tally.expenses;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** The weekdays the balance check comes on (CheckDays): 0 is Sunday, 6 Saturday. */
public class CheckDaysTest {
    private static final int[] SUNDAY = {0}, SOME = {0, 1, 3, 5}, ALL = {0, 1, 2, 3, 4, 5, 6};

    @Test
    public void onlySundayAskedOnEachDay() {
        int[] ahead = {0, 6, 5, 4, 3, 2, 1};
        for (int d = 0; d < 7; d++) assertEquals("from " + d, ahead[d], CheckDays.ahead(SUNDAY, d, false));
    }

    @Test
    public void aPickedDayWhoseTimeHasPassedIsAWeekAway() {
        assertEquals(0, CheckDays.ahead(SUNDAY, 0, false));
        assertEquals(7, CheckDays.ahead(SUNDAY, 0, true));
        assertEquals(5, CheckDays.ahead(SUNDAY, 2, true)); // today isn't one: its time doesn't matter
    }

    @Test
    public void severalDays() {
        int[] before = {0, 0, 1, 0, 1, 0, 1}, after = {1, 2, 1, 2, 1, 2, 1};
        for (int d = 0; d < 7; d++) {
            assertEquals("from " + d, before[d], CheckDays.ahead(SOME, d, false));
            assertEquals("after its time on " + d, after[d], CheckDays.ahead(SOME, d, true));
        }
    }

    @Test
    public void everyDay() {
        for (int d = 0; d < 7; d++) {
            assertEquals(0, CheckDays.ahead(ALL, d, false));
            assertEquals(1, CheckDays.ahead(ALL, d, true));
        }
    }

    @Test
    public void picked() {
        assertTrue(CheckDays.in(SOME, 3));
        assertFalse(CheckDays.in(SOME, 2));
    }

    /** What the page sent: only days that can be; none at all (a config saved by 1.5.9) is every day. */
    @Test
    public void whatThePageSent() {
        assertArrayEquals(new int[] {1, 5}, CheckDays.of(new int[] {1, 5}));
        assertArrayEquals(ALL, CheckDays.of(null));
        assertArrayEquals(ALL, CheckDays.of(new int[0]));
        assertArrayEquals(ALL, CheckDays.of(new int[] {7, -1}));
        assertArrayEquals(new int[] {2}, CheckDays.of(new int[] {2, 9}));
    }
}
