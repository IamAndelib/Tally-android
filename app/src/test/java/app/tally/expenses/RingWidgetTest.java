package app.tally.expenses;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assume.assumeTrue;
import static org.robolectric.Shadows.shadowOf;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.widget.ImageView;
import android.widget.TextView;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/** The month's ring: spent or received, small or with the switch and the biggest parts. */
@RunWith(RobolectricTestRunner.class)
@GraphicsMode(GraphicsMode.Mode.NATIVE) // text measured as a phone does
public class RingWidgetTest {
    private Context ctx;
    private final String month = new SimpleDateFormat("LLLL", Locale.US).format(new Date());

    @Before
    public void setUp() {
        ctx = RuntimeEnvironment.getApplication();
        keep(ReminderReceiver.today().substring(0, 7));
    }

    @After
    public void clear() {
        for (String p : new String[] { "tally_widget", "tally_widget_choice" })
            ctx.getSharedPreferences(p, Context.MODE_PRIVATE).edit().clear().commit();
    }

    private static String part(String name, double share, String fig) {
        return "{\"name\":\"" + name + "\",\"c\":\"#15a06f\",\"share\":" + share + ",\"fig\":\"" + fig + "\"}";
    }

    private void keep(String m) {
        Widgets.save(ctx, "{\"date\":\"" + m + "-01\",\"v\":2,\"accs\":[],\"cats\":[],\"out\":{\"m\":\"" + m
                + "\",\"sum\":\"$1,609\",\"zero\":\"$0.00\",\"parts\":[" + part("Rent", 0.5, "$700") + "," + part("Groceries", 0.2, "$229") + ","
                + part("More", 0.15, "$225") + "," + part("Shopping", 0.1, "$118") + "," + part("Bills", 0.05, "$94") + "]},\"in\":{\"m\":\"" + m
                + "\",\"sum\":\"+$2,750\",\"zero\":\"$0.00\",\"parts\":[" + part("Income", 1, "$2,750") + "]}}");
    }

    private Shown shown(int id, float w, float h) {
        return new Shown(new RingWidget().at(ctx, id, w, h, new Widgets.Pics(ctx)), w, h);
    }

    @Test
    public void theSmallOneIsTheRingItsSumAndTheMonth() {
        Shown s = shown(5, 176, 188);
        assertEquals(Arrays.asList("$1,609", month), s.texts());
        assertNull(s.at(R.id.w_side_in));
    }

    /** Months that start on another day: the page's month and its name, not the calendar's (PayMonth). */
    @Test
    public void aMonthThatStartsOnPaydayIsThePages() {
        int day = Integer.parseInt(ReminderReceiver.today().substring(8, 10)), start = day < 15 ? day + 1 : day;
        assumeTrue(day != 15); // the one day whose month is the calendar's whatever the start
        String m = PayMonth.of(ReminderReceiver.today(), start), calendar = ReminderReceiver.today().substring(0, 7);
        assertFalse(m.equals(calendar));
        keep(m);
        String saved = Widgets.data(ctx).toString();
        Widgets.save(ctx, saved.replace("\"m\":", "\"start\":" + start + ",\"m\":"));
        List<String> t = shown(5, 176, 188).texts();
        assertEquals("$1,609", t.get(0));
        assertFalse(t.get(1).equals(month));
        keep(m); // the same month without its start: the calendar's has begun, with nothing in it yet
        assertEquals(Arrays.asList("$0.00", month), shown(5, 176, 188).texts());
    }

    @Test
    public void theLargeOneHasTheSwitchAndTheBiggestFour() {
        List<String> t = shown(5, 364, 188).texts();
        assertEquals(Arrays.asList("$1,609", month, "−", "Spent", "+", "Received", "Rent", "$700", "Groceries", "$229", "More", "$225", "Shopping", "$118"), t);
    }

    @Test
    public void theSwitchIsKeptForEachWidget() {
        int id = shadowOf(AppWidgetManager.getInstance(ctx)).createWidget(RingWidget.class, R.layout.widget_open);
        Intent tap = Shown.tap(shown(id, 364, 188).at(R.id.w_side_in));
        assertTrue(tap.getComponent().getClassName().endsWith(".RingWidget")); // Tally doesn't open
        new RingWidget().onReceive(ctx, tap);
        assertEquals(Arrays.asList("+$2,750", month), shown(id, 176, 188).texts()); // the small size shows what was picked
        assertTrue(shown(id, 364, 188).texts().contains("Income"));
        assertEquals("$1,609", shown(id + 1, 176, 188).texts().get(0));
        new RingWidget().onReceive(ctx, Shown.tap(shown(id, 364, 188).at(R.id.w_side_out)));
        assertEquals("$1,609", shown(id, 176, 188).texts().get(0));
    }

    @Test
    public void theRestOpensTheSummaryOrHomeOnReceived() {
        for (float[] z : new float[][] { { 176, 188 }, { 364, 188 } }) {
            Widgets.side(ctx, 5, "out");
            assertEquals("sum:out", Shown.tap(shown(5, z[0], z[1]).root).getStringExtra("open"));
            Widgets.side(ctx, 5, "in");
            assertEquals("sum:in", Shown.tap(shown(5, z[0], z[1]).root).getStringExtra("open"));
        }
    }

    @Test
    public void aPastMonthIsEmptyInTheNewOne() {
        keep("2020-01");
        Shown s = shown(5, 364, 188);
        assertEquals(Arrays.asList("$0.00", month, "−", "Spent", "+", "Received"), s.texts());
        assertFalse(((ImageView) s.at(R.id.w_ring)).getDrawable() instanceof BitmapDrawable);
    }

    @Test
    public void whatIsReadOut() {
        assertEquals("Spent, " + month + ": $1,609. Rent $700, Groceries $229, More $225", shown(5, 176, 188).root.getContentDescription().toString());
        Shown s = shown(5, 364, 188);
        assertEquals("Spent, selected", s.at(R.id.w_side_out).getContentDescription().toString());
        assertEquals("Received", s.at(R.id.w_side_in).getContentDescription().toString());
        keep("2020-01");
        assertEquals("Spent, " + month + ": $0.00", shown(5, 176, 188).root.getContentDescription().toString());
    }

    @Test
    public void theSwitchIsBigEnoughToTap() {
        for (float w : new float[] { 250, 300, 364 }) {
            Shown s = shown(5, w, 188);
            for (int id : new int[] { R.id.w_side_out, R.id.w_side_in })
                assertTrue(w + ": " + s.wide(s.at(id)) + "x" + s.high(s.at(id)), s.wide(s.at(id)) >= 47.5 && s.high(s.at(id)) >= 47.5);
        }
    }

    @Test
    @Config(sdk = 35)
    public void theSumFitsInsideTheRing() {
        for (float[] z : new float[][] { { 176, 188 }, { 364, 188 }, { 110, 110 }, { 250, 110 }, { 364, 300 } }) {
            Shown s = shown(5, z[0], z[1]);
            TextView v = (TextView) s.at(R.id.w_sum_out);
            assertTrue(WidgetsTest.whole(v) && WidgetsTest.whole((TextView) s.at(R.id.w_month)));
            float hole = Math.min(s.wide(s.at(R.id.w_ring)), s.high(s.at(R.id.w_ring))) * (1 - 2 * Ring.THICK);
            assertTrue(z[0] + "x" + z[1] + ": " + s.wide(v) + " in " + hole, s.wide(v) < hole * 0.95f);
        }
    }

    @Test
    @Config(sdk = 35, qualifiers = "de")
    public void theSwitchSaysItsWordsInLongLanguagesToo() {
        Shown s = shown(5, 364, 188);
        for (int id : new int[] { R.id.w_side_out_word, R.id.w_side_in_word }) assertTrue(WidgetsTest.whole((TextView) s.at(id)));
    }

    @Test
    @Config(sdk = 35, fontScale = 2f)
    public void inVeryLargeTextTheNamesBesideItAreStillReadable() {
        Shown s = shown(5, 364, 188);
        for (String n : new String[] { "Rent", "Groceries" }) assertTrue(n, WidgetsTest.whole((TextView) s.text(n)));
    }

    private void partsAreWholeAtEverySize() {
        int seen = 0;
        Widgets.save(ctx, "{\"date\":\"2026-06-17\",\"v\":2,\"accs\":[],\"cats\":[],\"out\":{\"m\":\"" + ReminderReceiver.today().substring(0, 7)
                + "\",\"sum\":\"Rp\u00a01.234.567.890\",\"zero\":\"Rp\u00a00\",\"parts\":[" + part("Rent", 0.6, "Rp\u00a0834.567.890") + ","
                + part("Groceries", 0.4, "Rp\u00a0400.000.000") + "]}}");
        for (float w = 250; w <= 400; w += 10)
            for (float h : new float[] { 110, 130, 160, 188, 220, 300 }) {
                Shown s = shown(5, w, h);
                for (String f : new String[] { "Rp\u00a0834.567.890", "Rp\u00a0400.000.000" }) {
                    TextView v = (TextView) s.text(f);
                    if (v != null) seen++;
                    if (v != null) assertTrue(w + "x" + h + " " + f + " " + v.getWidth() + " " + v.getPaint().measureText(f) + " " + v.getTextSize(), WidgetsTest.whole(v) && WidgetsTest.high(s, v));
                }
            }
        assertTrue("" + seen, seen > 100);
    }

    /** A long figure leaves no room beside a name: then the name stands over it. */
    private void namesAreReadBesideLongFigures() {
        for (String fig : new String[] { "$12.50", "Rp\u00a0834.567.890", "\u20b9\u00a012,34,56,789.00" }) {
            Widgets.save(ctx, "{\"date\":\"2026-06-17\",\"v\":2,\"accs\":[],\"cats\":[],\"out\":{\"m\":\"" + ReminderReceiver.today().substring(0, 7)
                    + "\",\"sum\":\"" + fig + "\",\"zero\":\"$0\",\"parts\":[" + part("Rent", 0.6, fig) + "," + part("Groceries", 0.4, fig) + "]}}");
            for (float w = 250; w <= 400; w += 10)
                for (float h : new float[] { 110, 130, 160, 188, 220, 300 }) {
                    Shown s = shown(5, w, h);
                    TextView v = (TextView) s.text("Rent");
                    if (v == null) continue; // no row fits
                    float need = v.getPaint().measureText("Rent");
                    assertTrue(w + "x" + h + " " + fig + ": " + v.getWidth() + " of " + need, WidgetsTest.whole(v) && WidgetsTest.high(s, v));
                    assertTrue(w + "x" + h + " " + fig, WidgetsTest.whole((TextView) s.text(fig)));
                }
        }
    }

    @Test
    @Config(sdk = 35)
    public void aNameBesideALongFigureIsRead() {
        namesAreReadBesideLongFigures();
    }

    @Test
    @Config(sdk = 35, fontScale = 1.3f)
    public void aNameBesideALongFigureIsReadInLargeText() {
        namesAreReadBesideLongFigures();
    }

    @Test
    @Config(sdk = 35)
    public void longFiguresBesideItAreWhole() {
        partsAreWholeAtEverySize();
    }

    @Test
    @Config(sdk = 35, fontScale = 2f)
    public void longFiguresBesideItAreWholeInVeryLargeText() {
        partsAreWholeAtEverySize();
    }

    @Test
    public void beforeTheFirstOpenAfterTheUpdate() {
        Widgets.save(ctx, "{\"date\":\"2026-06-17\",\"balance\":\"$1.00\",\"spent\":\"$0.00\",\"zero\":\"$0.00\"}");
        assertEquals(Arrays.asList("Open Tally"), shown(5, 176, 188).texts());
    }

    private int bitmap() {
        Drawable d = ((ImageView) shown(5, 176, 188).at(R.id.w_ring)).getDrawable();
        Bitmap b = ((BitmapDrawable) d).getBitmap();
        assertEquals(b.getWidth(), b.getHeight());
        return b.getByteCount();
    }

    @Test
    @Config(qualifiers = "w320dp-h533dp-hdpi")
    public void theRingFitsASmallScreensLimit() {
        assertTrue("" + bitmap(), bitmap() < 6 * 480 * 800 / 2);
    }

    @Test
    @Config(qualifiers = "w411dp-h891dp-xxxhdpi")
    public void theRingFitsASharpScreensLimit() {
        assertTrue("" + bitmap(), bitmap() <= 600 * 600 * 4);
    }

    @Test
    public void everySizeOfAnUpdateSharesOneRing() {
        Widgets.Pics pics = new Widgets.Pics(ctx);
        assertNotNull(pics.ring("out", new double[] { 1 }, new int[] { 0xff15a06f }));
        assertTrue(pics.ring("out", null, null) == pics.ring("out", null, null));
    }

    @Test
    @Config(sdk = 35)
    public void nothingIsCutWhereTheHomeScreenSaysTooMuch() {
        StringBuilder cut = new StringBuilder();
        for (float w : new float[] { 130, 176, 266, 364 })
            for (float h = 116; h <= 300; h += 3) {
                Shown s = new Shown(new RingWidget().at(ctx, 5, w, h, new Widgets.Pics(ctx)), w, h - 5);
                cut.append(WidgetsTest.cut(s, s.root));
            }
        assertEquals("", cut.toString());
    }
}
