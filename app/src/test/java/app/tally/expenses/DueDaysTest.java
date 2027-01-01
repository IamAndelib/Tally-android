package app.tally.expenses;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/** A loan's due days as the shell keeps them while Tally is closed: what has come, what is put off, and its figures. */
public class DueDaysTest {
    private static List<DueDays.Day> days(Object... dateAmount) {
        List<DueDays.Day> out = new ArrayList<>();
        for (int i = 0; i < dateAmount.length; i += 2)
            out.add(new DueDays.Day((String) dateAmount[i], ((Number) dateAmount[i + 1]).doubleValue()));
        return out;
    }

    private static String say(List<DueDays.Day> days) {
        StringBuilder b = new StringBuilder();
        for (DueDays.Day d : days) b.append(b.length() == 0 ? "" : " ").append(d.date.substring(8)).append(":").append(d.amount);
        return b.toString();
    }

    @Test
    public void onlyTheDaysThatCameAreAskedFor() {
        List<DueDays.Day> d = days("2026-06-03", 50, "2026-06-10", 40, "2026-06-17", 30, "2026-06-20", 80);
        assertEquals("", say(DueDays.came(d, "2026-06-02")));
        assertEquals("03:50.0", say(DueDays.came(d, "2026-06-09")));
        assertEquals("03:50.0 10:40.0 17:30.0", say(DueDays.came(d, "2026-06-17")));
        assertEquals(120, DueDays.sum(DueDays.came(d, "2026-06-17")), 0);
        assertEquals("03:50.0 10:40.0 17:30.0 20:80.0", say(DueDays.came(d, "2026-07-01")));
    }

    @Test
    public void puttingOffMovesEveryDayThatCameAndNoOther() {
        List<DueDays.Day> d = days("2026-06-03", 50, "2026-06-10", 40, "2026-06-20", 80);
        assertEquals("18:90.0 20:80.0", say(DueDays.putOff(d, "2026-06-18", "2026-06-17")));
        assertEquals("20:80.0 24:90.0", say(DueDays.putOff(d, "2026-06-24", "2026-06-17"))); // past the one still ahead
        assertEquals("20:170.0", say(DueDays.putOff(d, "2026-06-20", "2026-06-17"))); // onto it: one day
        assertEquals("03:50.0 10:40.0 20:80.0", say(d)); // the list given is left alone
    }

    @Test
    public void allPutOffTwiceWhileTallyStaysClosed() {
        List<DueDays.Day> d = days("2026-06-03", 50, "2026-06-10", 40, "2026-06-20", 80);
        d = DueDays.putOff(d, "2026-06-18", "2026-06-17");
        assertEquals("18:90.0", say(DueDays.came(d, "2026-06-18")));
        d = DueDays.putOff(d, "2026-06-25", "2026-06-18");
        assertEquals("20:80.0 25:90.0", say(d));
        assertEquals("20:80.0", say(DueDays.came(d, "2026-06-20")));
        d = DueDays.putOff(d, "2026-06-27", "2026-06-20");
        assertEquals("25:90.0 27:80.0", say(d));
    }

    @Test
    public void withNothingDueYetTheFirstDayMoves() {
        List<DueDays.Day> d = days("2026-06-20", 80, "2026-06-25", 10);
        assertEquals("21:80.0 25:10.0", say(DueDays.putOff(d, "2026-06-21", "2026-06-17")));
    }

    @Test
    public void eightDaysAndTheCentsOfEach() {
        List<DueDays.Day> d = new ArrayList<>();
        for (int i = 1; i <= 8; i++) d.add(new DueDays.Day("2026-06-0" + i, 0.1));
        assertEquals(8, DueDays.came(d, "2026-06-17").size());
        assertEquals(0.8, DueDays.sum(d), 0);
        assertEquals("18:0.8", say(DueDays.putOff(d, "2026-06-18", "2026-06-17")));
    }

    /** The page writes these with its own money() (tests/e2e/78-due-days.js keeps the file): the same figure, to the letter. */
    @Test
    public void aFigureIsWrittenAsThePageWritesIt() throws Exception {
        int n = 0;
        try (BufferedReader r = new BufferedReader(new InputStreamReader(
                getClass().getResourceAsStream("/figures.tsv"), StandardCharsets.UTF_8))) {
            for (String line; (line = r.readLine()) != null; n++) {
                String[] c = line.split("\t", -1);
                DueDays.Money m = new DueDays.Money(c[1], c[2], c[3], c[4], Integer.parseInt(c[5]), Integer.parseInt(c[6]),
                        Integer.parseInt(c[7]), Integer.parseInt(c[8]), c[9]);
                assertEquals(c[0] + " " + c[10], c[11], DueDays.figure(Double.parseDouble(c[10]), m));
            }
        }
        assertTrue("only " + n + " figures", n > 100);
    }
}
