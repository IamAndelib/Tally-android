package app.tally.expenses;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** What fits a widget: sizes in dp, text sizes in dp as the phone shows them (its own text size already in them). */
public class WidgetFitTest {
    /** Name, balance and "Spent today" at a text size k times the normal one. */
    private static WidgetFit.Balance bal(float w, float h, float k, boolean picked) {
        return WidgetFit.balance(w, h, 12 * k, 22 * k, 13 * k, picked);
    }

    // ---- balance

    @Test
    public void aUsualOneRowWidgetShowsAllThreeLines() {
        WidgetFit.Balance f = bal(364, 92, 1, true);
        assertFalse(f.tall);
        assertTrue(f.name && f.spent);
        assertEquals(1, f.scale, 0);
    }

    @Test
    public void aLittleTooLowTheTextShrinksBeforeALineGoes() {
        WidgetFit.Balance f = bal(364, 70, 1, true);
        assertTrue(f.name && f.spent);
        assertTrue(f.scale < 1 && f.scale >= 0.85f);
    }

    @Test
    public void aPickedAccountKeepsItsNameAndLosesSpentToday() {
        WidgetFit.Balance f = bal(364, 60, 1, true);
        assertTrue(f.name);
        assertFalse(f.spent);
        f = bal(364, 80, 2, true); // a very large text size
        assertTrue(f.name);
        assertFalse(f.spent);
    }

    @Test
    public void theTotalKeepsSpentTodayAsItAlwaysDid() {
        WidgetFit.Balance f = bal(364, 60, 1, false);
        assertFalse(f.name);
        assertTrue(f.spent);
    }

    @Test
    public void textNeverGetsSmallerThan85PercentOfItsNormalSize() {
        for (float k : new float[] { 0.85f, 1, 1.3f, 2 })
            for (float h = 20; h < 300; h += 7)
                assertTrue(bal(364, h, k, true).size(22 * k, 22) >= 0.85f * 22 - 0.01f);
    }

    @Test
    public void allLinesFitTheHeight() {
        for (float k : new float[] { 1, 1.3f, 1.6f, 2 })
            for (float h = 56; h < 130; h += 3) {
                WidgetFit.Balance f = bal(364, h, k, true);
                float text = WidgetFit.LINE * ((f.name ? f.size(12 * k, 12) : 0) + f.size(22 * k, 22) + (f.spent ? f.size(13 * k, 13) : 0));
                assertTrue(k + "x at " + h + ": " + text, text <= h);
            }
    }

    @Test
    public void aRowTooShortForBothIsThePlusAlone() {
        assertTrue(WidgetFit.plusAlone(170, 92, 400));
        assertFalse(WidgetFit.plusAlone(180, 92, 400)); // the smallest a placed one could be before: it stays the balance
        assertFalse(WidgetFit.plusAlone(179, 92, 400)); // … also where it lost a little to whole pixels, or to a whole dp
        assertFalse(WidgetFit.plusAlone(130, 140, 400)); // two high it has both
        assertTrue(WidgetFit.plusAlone(100, 196, 400)); // one cell wide
        assertTrue(WidgetFit.plusAlone(140, 196, 800)); // … on a large tablet
        WidgetFit.Balance f = bal(180, 92, 1, true);
        assertTrue(f.name && f.spent);
    }

    @Test
    public void twoByTwoIsTheTallOne() {
        WidgetFit.Balance f = bal(176, 196, 1, true);
        assertTrue(f.tall && f.name && f.spent);
        assertFalse(bal(364, 196, 1, true).tall); // wide: one row, as it was
        assertFalse(bal(176, 110, 1, true).tall); // too low for its three parts
        f = bal(176, 180, 2, true); // a very large text size
        assertTrue(f.tall && f.name);
        assertFalse(f.spent);
    }

    @Test
    public void unknownSizeIsAsLaidOut() {
        WidgetFit.Balance f = bal(0, 0, 1, false);
        assertTrue(f.name && f.spent);
        assertEquals(1, f.scale, 0);
    }

    // ---- a taller balance widget

    private static String more(float w, float room, float k, int cats, int last) {
        WidgetFit.More m = WidgetFit.more(w, room, 11.5f * k, WidgetFit.LINE * 26.5f * k + 6, cats, last);
        return m.adds + "x" + m.cols + (m.names ? " names " : " ") + m.entries;
    }

    @Test
    public void categoriesFirstThenEntriesThenMoreCategories() {
        assertEquals("0x0 0", more(334, 40, 1, 12, 8));
        assertEquals("1x5 0", more(334, 50, 1, 12, 8)); // the circles alone
        assertEquals("1x5 names 0", more(334, 90, 1, 12, 8));
        assertEquals("1x5 names 2", more(334, 193, 1, 12, 8));
        assertEquals("2x4 names 1", more(334, 193, 1, 12, 1));
        assertEquals("3x4 names 0", more(334, 193, 1, 12, 0));
        assertEquals("1x3 names 0", more(334, 193, 1, 3, 0));
        assertEquals("1x2 names 0", more(156, 90, 1, 12, 8)); // two cells wide: a second row before the entries
        assertEquals("2x2 names 0", more(156, 128, 1, 12, 8));
        assertEquals("2x2 names 2", more(156, 227, 1, 12, 8));
        assertEquals("1x5 names 1", more(334, 230, 2, 12, 8)); // very large text: fewer rows
    }

    // ---- quick add

    private static String add(float w, float h, float k, int n) {
        WidgetFit.Grid g = WidgetFit.quickAdd(w, h, 11.5f * k, n);
        return g.cols + "x" + g.rows + (g.names ? " names" : "") + " " + g.count;
    }

    @Test
    public void fiveInARowOnAnyHomeScreen() {
        assertEquals("5x1 names 5", add(364, 92, 1, 12)); // four cells of a home screen four wide
        assertEquals("5x1 names 5", add(300, 92, 1, 12)); // … and of one five wide
        assertEquals("6x1 names 6", add(440, 92, 1, 12));
        assertEquals("2x1 names 2", add(176, 92, 1, 12));
    }

    @Test
    public void twoByTwoHoldsFourAndFourByTwoEight() {
        assertEquals("2x2 names 4", add(176, 196, 1, 12));
        assertEquals("2x2 names 4", add(146, 180, 1, 12));
        assertEquals("4x2 names 8", add(364, 196, 1, 12));
        assertEquals("4x3 names 12", add(364, 300, 1, 12));
    }

    @Test
    public void namesGoBeforeTheCirclesGetTooSmallToTap() {
        assertEquals("5x1 5", add(364, 56, 1, 12));
        assertEquals("5x1 5", add(364, 92, 2.6f, 12));
        for (float w = 110; w < 700; w += 13)
            for (float h = 48; h < 400; h += 11)
                for (float k : new float[] { 1, 1.3f, 2 }) {
                    WidgetFit.Grid g = WidgetFit.quickAdd(w, h, 11.5f * k, 12);
                    assertTrue(w + "x" + h, (w - 2 * WidgetFit.GRID_PAD) / g.cols >= 48);
                    assertTrue(w + "x" + h, (h - (h < 60 ? 0 : 2 * WidgetFit.GRID_PAD)) / g.rows >= 48);
                    assertTrue(g.count <= 12 && g.count >= 1);
                }
    }

    @Test
    public void fewerCategoriesThanPlacesSpreadOut() {
        assertEquals("3x1 names 3", add(364, 92, 1, 3));
        assertEquals("3x2 names 5", add(364, 196, 1, 5));
        assertEquals("1x1 names 1", add(364, 196, 1, 1));
        assertEquals(0, WidgetFit.quickAdd(364, 92, 11.5f, 0).count);
    }

    // ---- ring

    @Test
    public void theLargeRingHasTheSwitchAndFourParts() {
        WidgetFit.Rings f = WidgetFit.ring(364, 188, 13.5f, 9);
        assertTrue(f.large);
        assertEquals(4, f.parts);
        assertEquals(2, WidgetFit.ring(364, 188, 13.5f, 2).parts);
    }

    @Test
    public void lowerOrInLargerTextFewerPartsAreListed() {
        assertTrue(WidgetFit.ring(364, 188, 27, 9).parts < 4);
        assertTrue(WidgetFit.ring(364, 120, 13.5f, 9).parts < 4);
    }

    @Test
    public void theSmallRingIsJustTheRing() {
        assertFalse(WidgetFit.ring(176, 188, 13.5f, 9).large);
        assertFalse(WidgetFit.ring(364, 80, 13.5f, 9).large); // no room for a switch one can tap
        assertFalse(WidgetFit.ring(0, 0, 13.5f, 9).large);
        assertEquals(88, WidgetFit.ring(0, 0, 13.5f, 9).ring, 0.1); // a size not said: the smallest it can have
    }

    // ---- accounts

    private static String acc(float w, float h, float k, int n) {
        WidgetFit.Rows f = WidgetFit.accounts(w, h, 15 * k, 12 * k, n, true);
        return f.rows + (f.more > 0 ? "+" + f.more : "") + (f.total ? " total" : "") + (f.stacked ? " stacked" : "");
    }

    @Test
    public void threeAccountsAndTheTotalOnFourByTwo() {
        assertEquals("3 total", acc(364, 188, 1, 3));
        assertEquals("1 total", acc(364, 188, 1, 1));
    }

    @Test
    public void whatDoesNotFitIsCounted() {
        assertEquals("2+3 total", acc(364, 188, 1, 5));
        assertEquals("5 total", acc(364, 300, 1, 5));
    }

    @Test
    public void theSmallOneHasNoTotal() {
        assertEquals("3 stacked", acc(176, 188, 1, 3));
        assertEquals("3+1 stacked", acc(176, 188, 1, 4));
    }

    @Test
    public void neverMoreThanTwelveRowsAndAlwaysOne() {
        assertEquals("12+18 total", acc(364, 900, 1, 30));
        assertEquals("1", acc(364, 60, 1, 5)); // too low for the total, and for the count under a whole row
        for (float h = 40; h < 700; h += 9)
            for (int n = 1; n < 20; n++) {
                WidgetFit.Rows f = WidgetFit.accounts(364, h, 15, 12, n, true);
                assertTrue(h + "/" + n, f.rows + f.more == n || f.more == 0 && f.rows * 48 + f.moreH > h - 8);
                assertTrue(f.rows >= 1 && f.rows <= 12);
                if (f.rows > 1) assertTrue(h + "/" + n, f.rows * 48 + (f.more > 0 ? f.moreH : 0) + (f.total ? f.totalH : 0) <= h);
            }
    }

    @Test
    public void rowsGrowWithTheTextSize() {
        assertEquals("1+2 stacked", acc(176, 188, 2, 3));
        assertEquals("2+1 stacked", acc(176, 210, 2, 3));
    }

    // ---- text in a line

    @Test
    public void aFigureShrinksToItsRoomAndIsNeverMadeLarger() {
        assertEquals(22, WidgetFit.line(22, 100, 200), 0);
        assertEquals(11, WidgetFit.line(22, 200, 100), 0.01);
        assertEquals(22, WidgetFit.line(22, 200, 0), 0); // room not known
    }
}
