package app.tally.expenses;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.TextView;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** The widget of categories, the + widget, and the three buttons it opens. */
@RunWith(RobolectricTestRunner.class)
@GraphicsMode(GraphicsMode.Mode.NATIVE) // text measured as a phone does (from Android 8 on; before, a stand-in)
public class QuickAddWidgetTest {
    private Context ctx;
    private static final String[] NAMES = { "Groceries", "Eating out", "Transport", "Shopping", "Bills", "Fun", "Health", "Family", "Rent", "Gifts", "Pets", "Travel" };

    @Before
    public void setUp() {
        ctx = RuntimeEnvironment.getApplication();
    }

    @After
    public void clear() {
        ctx.getSharedPreferences("tally_widget", Context.MODE_PRIVATE).edit().clear().commit();
    }

    /** The data with the first n categories c0, c1, … */
    private void cats(int n) {
        List<String> c = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            c.add("{\"id\":\"c" + i + "\",\"name\":\"" + NAMES[i] + "\",\"icon\":\"i" + i + "-2a78d6\",\"c\":\"#2a78d6\"}");
            Widgets.saveIcon(ctx, "i" + i + "-2a78d6", WidgetsTest.png());
        }
        Widgets.save(ctx, "{\"date\":\"2026-06-17\",\"v\":2,\"accs\":[],\"cats\":[" + String.join(",", c) + "]}");
    }

    private Shown shown(float w, float h) {
        return new Shown(new QuickAddWidget().at(ctx, 5, w, h, new Widgets.Pics(ctx)), w, h);
    }

    /** The places one can tap, in reading order. */
    private static List<View> cells(View v) {
        List<View> out = new ArrayList<>();
        if (v.getId() == R.id.wq_cell) out.add(v);
        else if (v instanceof ViewGroup) for (int i = 0; i < ((ViewGroup) v).getChildCount(); i++) out.addAll(cells(((ViewGroup) v).getChildAt(i)));
        return out;
    }

    @Test
    public void theFirstCategoriesAsManyAsFit() {
        cats(12);
        assertEquals(Arrays.asList(NAMES).subList(0, 5), shown(364, 92).texts());
        assertEquals(Arrays.asList(NAMES).subList(0, 4), shown(176, 196).texts());
        assertEquals(Arrays.asList(NAMES).subList(0, 8), shown(364, 196).texts());
    }

    @Test
    public void twoCellsOfATightHomeScreenShowTwoSideBySide() {
        cats(12);
        assertEquals(2, cells(shown(130, 80).root).size());
        assertEquals(4, cells(shown(130, 170).root).size());
    }

    @Test
    public void eachOpensTheFormWithItsOwnCategory() {
        cats(12);
        List<View> c = cells(shown(364, 196).root);
        assertEquals(8, c.size());
        for (int i = 0; i < c.size(); i++) {
            Intent in = Shown.tap(c.get(i));
            assertTrue(in.getComponent().getClassName().endsWith(".OpenActivity"));
            assertEquals("add:out:c" + i, in.getStringExtra("open"));
            assertEquals("Add " + NAMES[i], c.get(i).getContentDescription().toString());
        }
    }

    @Test
    public void theyAreBigEnoughToTapAndHaveTheirPicture() {
        cats(12);
        for (float[] z : new float[][] { { 364, 92 }, { 300, 80 }, { 176, 196 }, { 364, 196 }, { 110, 60 } }) {
            Shown s = shown(z[0], z[1]);
            for (View c : cells(s.root)) {
                assertTrue(z[0] + "x" + z[1] + ": " + s.wide(c) + "x" + s.high(c), s.wide(c) >= 47.5 && s.high(c) >= 47.5);
                assertNotNull(((ImageView) c.findViewById(R.id.wq_icon)).getDrawable());
            }
        }
    }

    @Test
    public void aLowOneKeepsTheCirclesAndDropsTheNames() {
        cats(12);
        Shown s = shown(364, 56);
        assertTrue(s.texts().isEmpty());
        assertEquals(5, cells(s.root).size());
        assertEquals("Add Groceries", cells(s.root).get(0).getContentDescription().toString());
    }

    @Test
    public void fewCategoriesSpreadOut() {
        cats(3);
        Shown s = shown(364, 92);
        assertEquals(3, cells(s.root).size());
        assertTrue(s.wide(cells(s.root).get(0)) > 110);
        cats(5); // three over two: the last row's stand under the first row's
        s = shown(364, 196);
        List<View> c = cells(s.root);
        assertEquals(5, c.size());
        assertEquals(s.wide(c.get(0)), s.wide(c.get(4)), 1);
    }

    @Test
    public void withoutCategoriesItOpensTally() {
        assertEquals(Arrays.asList("Open Tally"), shown(364, 92).texts());
        cats(0);
        assertEquals(Arrays.asList("Open Tally"), shown(364, 92).texts());
        // data of 1.5.11
        Widgets.save(ctx, "{\"date\":\"2026-06-17\",\"balance\":\"$1.00\",\"spent\":\"$0.00\",\"zero\":\"$0.00\"}");
        assertEquals(Arrays.asList("Open Tally"), shown(364, 92).texts());
    }

    // ---- the + widget and the three buttons

    @Test
    public void thePlusOpensTheThreeButtonsWithoutAnyData() {
        Shown s = new Shown(new PlusWidget().at(ctx, 5, 70, 80, new Widgets.Pics(ctx)), 70, 80);
        assertTrue(Shown.tap(s.root).getComponent().getClassName().endsWith(".QuickAddActivity"));
        assertEquals("Quick add", s.root.getContentDescription().toString());
        assertTrue(s.texts().isEmpty());
    }

    @Test
    public void theThreeButtonsSayWhatTheyAreAndOpenIt() {
        String[][] all = { { "Spending", "add:out" }, { "Transfer", "add:tr" }, { "Received", "add:in" } };
        int[] ids = { R.id.qa_out, R.id.qa_tr, R.id.qa_in };
        for (int i = 0; i < 3; i++) {
            QuickAddActivity a = Robolectric.buildActivity(QuickAddActivity.class).setup().get();
            View b = a.findViewById(ids[i]);
            assertEquals(all[i][0], b.getContentDescription().toString());
            b.performClick();
            assertEquals(all[i][1], shadowOf(a).getNextStartedActivity().getStringExtra("open"));
            assertTrue(a.isFinishing());
        }
    }

    @Test
    public void theWidgetsTapReachesTally() {
        OpenActivity a = Robolectric.buildActivity(OpenActivity.class, new Intent().putExtra("open", "add:out:food")).create().get();
        assertEquals("add:out:food", shadowOf(a).getNextStartedActivity().getStringExtra("open"));
        a = Robolectric.buildActivity(OpenActivity.class, new Intent()).create().get();
        assertNull(shadowOf(a).getNextStartedActivity().getStringExtra("open"));
        assertFalse(!a.isFinishing());
    }

    @Test
    @Config(sdk = 35, fontScale = 2f)
    public void inVeryLargeTextANameIsWholeWhereItCanBe() {
        cats(12);
        assertTrue(WidgetsTest.whole((TextView) shown(176, 210).text("Groceries")));
    }

    @Test
    @Config(sdk = 35)
    public void nothingIsCutWhereTheHomeScreenSaysTooMuch() {
        cats(12);
        StringBuilder cut = new StringBuilder();
        for (float w : new float[] { 130, 176, 266, 364 })
            for (float h = 62; h <= 300; h += 3) {
                Shown s = new Shown(new QuickAddWidget().at(ctx, 5, w, h, new Widgets.Pics(ctx)), w, h - 5);
                cut.append(WidgetsTest.cut(s, s.root));
            }
        assertEquals("", cut.toString());
    }
}
