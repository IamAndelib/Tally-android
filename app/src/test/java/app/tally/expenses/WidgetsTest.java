package app.tally.expenses;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.app.AlarmManager;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.util.Base64;
import android.graphics.Rect;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.shadows.ShadowAlarmManager;

import java.io.ByteArrayOutputStream;
import java.util.List;

/** What the widgets share (the kept data, choices, pictures, midnight), and the balance widget. */
@RunWith(RobolectricTestRunner.class)
@GraphicsMode(GraphicsMode.Mode.NATIVE) // text measured as a phone does
public class WidgetsTest {
    private Context ctx;

    @Before
    public void setUp() {
        ctx = RuntimeEnvironment.getApplication();
    }

    @After
    public void clear() {
        for (String p : new String[] { "tally_widget", "tally_widget_choice" })
            ctx.getSharedPreferences(p, Context.MODE_PRIVATE).edit().clear().commit();
    }

    // ---- the data, as the page sends it

    static String acc(String id, String name, String bal, String spent) {
        return "{\"id\":\"" + id + "\",\"name\":\"" + name + "\",\"bal\":\"" + bal + "\",\"spent\":\"" + spent
                + "\",\"zero\":\"$0.00\",\"icon\":\"" + id + "-2a78d6\",\"c\":\"#2a78d6\"}";
    }

    /** 1.5.12's data of a day, with these accounts. */
    static String data(String day, String... accs) {
        return "{\"date\":\"" + day + "\",\"balance\":\"$5,297.70\",\"spent\":\"$36.00\",\"zero\":\"$0.00\",\"v\":2,\"accs\":["
                + String.join(",", accs) + "],\"cats\":[],\"out\":{\"m\":\"" + day.substring(0, 7)
                + "\",\"sum\":\"$0.00\",\"zero\":\"$0.00\",\"parts\":[]},\"in\":{\"m\":\"" + day.substring(0, 7)
                + "\",\"sum\":\"$0.00\",\"zero\":\"$0.00\",\"parts\":[]}}";
    }

    private static final String BANK = acc("b", "Bank", "$4,178.20", "$30.00"), CASH = acc("c", "Cash", "$219.50", "$6.00");

    private void keep(String json) {
        Widgets.save(ctx, json);
    }

    private Shown shown(int id, float w, float h) {
        return new Shown(new TallyWidget().at(ctx, id, w, h, new Widgets.Pics(ctx)), w, h);
    }

    private static List<String> list(String... s) {
        return java.util.Arrays.asList(s);
    }

    // ---- the balance widget

    @Test
    public void dataOfTheVersionBeforeStillShowsTheTotal() {
        keep("{\"date\":\"" + ReminderReceiver.today() + "\",\"balance\":\"$5,297.70\",\"spent\":\"$36.00\",\"zero\":\"$0.00\"}");
        Shown s = shown(7, 364, 92);
        assertEquals(list("Tally · Today", "$5,297.70", "Spent today", "$36.00"), s.texts());
        assertNull(s.at(R.id.w_down)); // nothing to pick from yet
        assertNull(Shown.tap(s.at(R.id.w_name)).getStringExtra("open"));
        assertTrue(Shown.tap(s.at(R.id.w_name)).getComponent().getClassName().endsWith(".OpenActivity"));
    }

    @Test
    public void withoutDataOrAccountsItSaysOpenTally() {
        assertEquals(list("Open Tally"), shown(7, 364, 92).texts());
        keep("not json");
        assertEquals(list("Open Tally"), shown(7, 364, 92).texts());
        keep("{\"date\":\"2026-06-17\",\"v\":2,\"accs\":[],\"cats\":[]}");
        Shown s = shown(7, 176, 196);
        assertEquals(list("Open Tally"), s.texts());
        assertTrue(Shown.tap(s.root).getComponent().getClassName().endsWith(".OpenActivity"));
    }

    @Test
    public void theTotalUntilAnAccountIsPicked() {
        keep(data(ReminderReceiver.today(), BANK, CASH));
        assertEquals(list("Total", "$5,297.70", "Spent today", "$36.00"), shown(7, 364, 92).texts());
        Widgets.choose(ctx, 7, "b");
        assertEquals(list("Bank", "$4,178.20", "Spent today", "$30.00"), shown(7, 364, 92).texts());
        assertEquals(list("Bank", "$4,178.20", "Spent today", "$30.00"), shown(7, 176, 196).texts());
        assertEquals(list("Bank", "$4,178.20"), shown(7, 180, 60).texts());
        assertEquals("Total", shown(8, 364, 92).texts().get(0)); // the choice is this widget's own
        Widgets.choose(ctx, 7, null);
        assertEquals("Total", shown(7, 364, 92).texts().get(0));
    }

    @Test
    public void anArchivedAccountGivesTheTotalAndComesBack() {
        Widgets.choose(ctx, 7, "c");
        keep(data(ReminderReceiver.today(), BANK));
        assertEquals(list("Total", "$5,297.70", "Spent today", "$36.00"), shown(7, 364, 92).texts());
        keep(data(ReminderReceiver.today(), BANK, CASH));
        assertEquals("Cash", shown(7, 364, 92).texts().get(0));
    }

    @Test
    public void yesterdaysSpendingIsZeroToday() {
        keep(data("2020-01-01", BANK));
        assertEquals("$0.00", shown(7, 364, 92).texts().get(3));
        Widgets.choose(ctx, 7, "b");
        assertEquals("$0.00", shown(7, 364, 92).texts().get(3));
        assertEquals("$4,178.20", shown(7, 364, 92).texts().get(1));
    }

    @Test
    public void hiddenBalancesAreReadOutInWords() {
        keep(data(ReminderReceiver.today(), BANK.replace("$4,178.20\"", "••••\",\"said\":\"Balance hidden\"")));
        Widgets.choose(ctx, 7, "b");
        assertEquals("Balance hidden", shown(7, 364, 92).at(R.id.w_balance).getContentDescription().toString());
        Widgets.choose(ctx, 7, null);
        assertNull(shown(7, 364, 92).at(R.id.w_balance).getContentDescription());
    }

    @Test
    public void eachPartOpensItsOwnThing() {
        keep(data(ReminderReceiver.today(), BANK));
        for (float[] z : new float[][] { { 364, 92 }, { 176, 196 }, { 180, 92 } })
            for (int id : new int[] { 7, 8 }) {
                Shown s = shown(id, z[0], z[1]);
                Intent pick = Shown.tap(s.at(R.id.w_name));
                assertTrue(pick.getComponent().getClassName().endsWith(".WidgetPickActivity"));
                assertEquals(id, pick.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0));
                assertTrue(Shown.tap(s.at(R.id.w_balance)).getComponent().getClassName().endsWith(".OpenActivity"));
                assertTrue(Shown.tap(s.at(R.id.w_add)).getComponent().getClassName().endsWith(".QuickAddActivity"));
                assertTrue(s.at(R.id.w_name).getContentDescription().toString().startsWith("Total, "));
            }
    }

    @Test
    public void theNameIsLargeEnoughToTap() {
        keep(data(ReminderReceiver.today(), BANK));
        Shown s = shown(7, 176, 196);
        assertTrue(s.high(s.at(R.id.w_name)) >= 48 && s.wide(s.at(R.id.w_name)) >= 48);
        s = shown(7, 364, 92); // in one row it has the room above the figure, more than WCAG's 24
        assertTrue("" + s.high(s.at(R.id.w_name)), s.high(s.at(R.id.w_name)) >= 24 && s.wide(s.at(R.id.w_name)) >= 48);
    }

    @Test
    public void aLongNameEndsInDotsAndTheArrowStays() {
        keep(data(ReminderReceiver.today(), acc("b", "The household’s everyday spending account", "$4,178.20", "$0.00")));
        Widgets.choose(ctx, 7, "b");
        for (float[] z : new float[][] { { 364, 92 }, { 176, 196 }, { 130, 140 }, { 180, 92 } }) {
            Shown s = shown(7, z[0], z[1]);
            View n = s.at(R.id.w_name), arrow = s.at(R.id.w_down);
            assertTrue(arrow.getWidth() > 0 && arrow.getRight() <= n.getWidth());
        }
    }

    /** Whether a text is whole where it stands. */
    static boolean whole(TextView v) {
        return v.getPaint().measureText(v.getText().toString()) <= v.getWidth() - v.getPaddingLeft() - v.getPaddingRight() + 1
                && v.getLayout().getEllipsisCount(0) == 0;
    }

    @Test
    public void figuresAreNeverCut() {
        keep(data(ReminderReceiver.today(), acc("b", "Bank", "−Rp\u00a01.234.567.890,00", "Rp\u00a01.234.567,00")));
        Widgets.choose(ctx, 7, "b");
        for (float w = 110; w <= 400; w += 10)
            for (float h : new float[] { 56, 92, 140, 196 }) {
                if (w < 180 && h < 130) continue; // the + alone
                Shown s = shown(7, w, h);
                assertTrue(w + "x" + h, whole((TextView) s.at(R.id.w_balance)));
                if (s.at(R.id.w_spent) != null) assertTrue("spent " + w + "x" + h, whole((TextView) s.at(R.id.w_spent)));
            }
    }

    @Test
    @Config(sdk = 35, fontScale = 2f)
    public void inVeryLargeTextNothingIsCut() {
        keep(data(ReminderReceiver.today(), BANK));
        Widgets.choose(ctx, 7, "b");
        for (float[] z : new float[][] { { 364, 92 }, { 364, 70 }, { 300, 110 }, { 176, 196 }, { 150, 150 }, { 130, 140 }, { 180, 80 } }) {
            Shown s = shown(7, z[0], z[1]);
            assertEquals("Bank", s.texts().get(0));
            int bottom = 0;
            for (int id : new int[] { R.id.w_title, R.id.w_balance, R.id.w_spent }) {
                TextView v = (TextView) s.at(id);
                if (v == null) continue;
                Rect r = new Rect(0, 0, v.getWidth(), v.getHeight());
                ((ViewGroup) s.root).offsetDescendantRectToMyCoords(v, r);
                assertTrue(z[0] + "x" + z[1] + " " + v.getText() + " " + r + " after " + bottom, r.top >= bottom - 2 && r.bottom <= s.root.getHeight() + 2 && r.height() > 10);
                bottom = r.bottom;
            }
        }
    }

    private static int[] span(Shown s, int id) {
        View v = s.at(id);
        Rect r = new Rect(0, 0, v.getWidth(), v.getHeight());
        ((ViewGroup) s.root).offsetDescendantRectToMyCoords(v, r);
        return new int[] { r.left, r.top, r.right, r.bottom };
    }

    @Test
    public void theTextsStandInTheMiddleWithALineLeftOut() {
        keep(data(ReminderReceiver.today(), BANK));
        Widgets.choose(ctx, 7, "b");
        middle(180, 60, 60, R.id.w_title, R.id.w_balance);
        middle(180, 60, 92, R.id.w_title, R.id.w_balance); // Android shows the nearest smaller size it was sent
        middle(364, 92, 110, R.id.w_title, R.id.w_spent);
        middle(364, 109, 104, R.id.w_title, R.id.w_spent); // Android 15's home screen says 109 and gives 104
        Widgets.choose(ctx, 7, "");
        middle(364, 48, 56, R.id.w_balance, R.id.w_spent);
    }

    private void middle(float w, float drawnFor, float h, int first, int last) {
        Shown s = new Shown(new TallyWidget().at(ctx, 7, w, drawnFor, new Widgets.Pics(ctx)), w, h);
        int above = span(s, first)[1], under = s.root.getHeight() - span(s, last)[3];
        assertTrue(w + "x" + h + ": " + above + " above, " + under + " under", above >= 0 && Math.abs(above - under) <= 3);
    }

    @Test
    public void theArrowStandsBesideTheNameAndItsTapIsWide() {
        keep(data(ReminderReceiver.today(), BANK, acc("c", "The household’s everyday spending account", "$1.00", "$0.00")));
        for (String who : new String[] { "", "b", "c" })
            for (float w : new float[] { 180, 364 }) {
                Widgets.choose(ctx, 7, who);
                Shown s = shown(7, w, 92);
                TextView n = (TextView) s.at(R.id.w_title);
                float end = span(s, R.id.w_title)[0] + Math.min(n.getWidth(), n.getPaint().measureText(n.getText().toString()));
                float gap = (span(s, R.id.w_down)[0] - end) / ctx.getResources().getDisplayMetrics().density;
                assertTrue(who + " " + w + ": " + gap, gap >= 0 && gap <= 4);
                assertTrue(s.wide(s.at(R.id.w_name)) >= 71);
                assertTrue(span(s, R.id.w_down)[2] <= span(s, R.id.w_name)[2]);
            }
    }

    @Test
    @Config(sdk = 35, qualifiers = "de")
    public void aLongLabelTakesASecondLineWhereThereIsRoom() {
        keep(data(ReminderReceiver.today(), BANK));
        TextView v = (TextView) shown(7, 176, 188).at(R.id.w_spent_label);
        assertEquals("Heute ausgegeben", v.getText().toString());
        assertEquals(2, v.getLineCount());
        assertEquals(0, v.getLayout().getEllipsisCount(1));
        assertEquals(1, ((TextView) shown(7, 176, 144).at(R.id.w_spent_label)).getLineCount());
    }

    /** Whether a line is whole in its height too, with everything around it (the letters' own height; its spare room may go). */
    static boolean high(Shown s, TextView v) {
        Rect r = new Rect();
        float base = v.getBaseline(), top = base + v.getPaint().ascent() * 0.8f, bottom = base + v.getTextSize() * 0.16f; // the tail of a comma: cut, "9,350" reads "9.350"
        Rect line = new Rect(0, Math.round(top), 1, Math.round(bottom));
        for (View x = v; ; x = (View) x.getParent()) {
            r.set(0, 0, x.getWidth(), x.getHeight());
            if (line.top < r.top - 1 || line.bottom > r.bottom + 1) return false;
            if (x == s.root) return true;
            line.offset(0, x.getTop());
        }
    }

    private void balanceIsWholeAtEveryHeight() {
        keep(data(ReminderReceiver.today(), BANK));
        Widgets.choose(ctx, 7, "b");
        for (float w : new float[] { 150, 176, 180, 300 })
            for (float h = w < 180 ? 130 : 56; h <= 220; h += 6) { // lower and narrower it is the + alone
                Shown s = shown(7, w, h);
                TextView v = (TextView) s.at(R.id.w_balance);
                assertTrue(w + "x" + h + ": " + v.getTextSize() + ", " + v.getHeight() + " high in " + ((View) v.getParent()).getHeight() + ", wide " + v.getPaint().measureText(v.getText().toString()) + " in " + v.getWidth(), high(s, v) && whole(v));
            }
    }

    @Test
    @Config(sdk = 35)
    public void theBalanceIsWholeAtEveryHeight() {
        balanceIsWholeAtEveryHeight();
    }

    @Test
    @Config(sdk = 35, fontScale = 2f)
    public void theBalanceIsWholeAtEveryHeightInVeryLargeText() {
        balanceIsWholeAtEveryHeight();
    }

    /** The texts shown that are cut in their height. */
    static String cut(Shown s, View v) {
        if (v.getVisibility() != View.VISIBLE) return "";
        if (v instanceof TextView) return ((TextView) v).length() == 0 || high(s, (TextView) v) ? "" : s.root.getWidth() + "x" + s.root.getHeight() + " " + ((TextView) v).getText() + "; ";
        StringBuilder out = new StringBuilder();
        if (v instanceof ViewGroup) for (int i = 0; i < ((ViewGroup) v).getChildCount(); i++) out.append(cut(s, ((ViewGroup) v).getChildAt(i)));
        return out.toString();
    }

    /** Every text shown is whole, also where the home screen gives less height than it says (Android 15's: 5 dp less). */
    private void nothingIsCutInLessHeight() {
        full();
        StringBuilder cut = new StringBuilder();
        for (String who : new String[] { "", "b" })
            for (float w : new float[] { 176, 180, 266, 364 })
                for (float h = w < 179 ? 136 : 62; h <= 480; h += h < 220 ? 3 : 7) {
                    Widgets.choose(ctx, 7, who);
                    Shown s = new Shown(new TallyWidget().at(ctx, 7, w, h, new Widgets.Pics(ctx)), w, h - 5);
                    cut.append(cut(s, s.root));
                }
        assertEquals("", cut.toString());
    }

    @Test
    @Config(sdk = 35)
    public void nothingIsCutWhereTheHomeScreenSaysTooMuch() {
        nothingIsCutInLessHeight();
    }

    @Test
    @Config(sdk = 35, fontScale = 1.3f)
    public void nothingIsCutWhereTheHomeScreenSaysTooMuchInLargeText() {
        nothingIsCutInLessHeight();
    }

    @Test
    @Config(sdk = 35, fontScale = 1.5f)
    public void nothingIsCutWhereTheHomeScreenSaysTooMuchInLargerText() {
        nothingIsCutInLessHeight();
    }

    @Test
    @Config(sdk = 35, fontScale = 2f)
    public void nothingIsCutWhereTheHomeScreenSaysTooMuchInVeryLargeText() {
        nothingIsCutInLessHeight();
    }

    // ---- the choices

    @Test
    public void aRemovedWidgetIsForgotten() {
        Widgets.choose(ctx, 7, "b");
        Widgets.choose(ctx, 8, "c");
        Widgets.side(ctx, 7, "in");
        new TallyWidget().onDeleted(ctx, new int[] { 7 });
        assertNull(Widgets.chosen(ctx, 7));
        assertEquals("out", Widgets.side(ctx, 7));
        assertEquals("c", Widgets.chosen(ctx, 8));
    }

    @Test
    public void aRestoredHomeScreenMovesTheChoices() {
        Widgets.choose(ctx, 1, "b");
        Widgets.choose(ctx, 2, "c");
        newPhone();
        new TallyWidget().onRestored(ctx, new int[] { 1, 2, 3 }, new int[] { 2, 3, 1 }); // old and new numbers overlap
        assertEquals("b", Widgets.chosen(ctx, 2));
        assertEquals("c", Widgets.chosen(ctx, 3));
        assertNull(Widgets.chosen(ctx, 1));
    }

    @Test
    public void aRestoredKindLeavesTheOthersChoices() {
        for (boolean ringFirst : new boolean[] { false, true }) {
            Widgets.forget(ctx, new int[] { 5, 9, 12 });
            Widgets.choose(ctx, 5, "b");
            Widgets.side(ctx, 9, "in");
            newPhone();
            /* each kind is told on its own: the balance's new number is the ring's old one */
            if (ringFirst) new RingWidget().onRestored(ctx, new int[] { 9 }, new int[] { 12 });
            new TallyWidget().onRestored(ctx, new int[] { 5 }, new int[] { 9 });
            if (!ringFirst) new RingWidget().onRestored(ctx, new int[] { 9 }, new int[] { 12 });
            assertEquals("b", Widgets.chosen(ctx, 9));
            assertEquals("in", Widgets.side(ctx, 12));
        }
    }

    /** A backup brought here from another phone: what was chosen there is stored, under that phone's numbers. */
    private void newPhone() {
        assertTrue(new java.io.File(ctx.getNoBackupFilesDir(), "widget_choices").delete());
    }

    /** The old phone had a balance widget 5 and a ring 6 that its home screen never brought along; here 5 and 6 are new ones. */
    @Test
    public void aNewWidgetDoesNotTakeAnOldPhonesChoice() {
        Widgets.choose(ctx, 5, "b");
        Widgets.side(ctx, 6, "in");
        newPhone();
        assertNull(Widgets.chosen(ctx, 5));
        assertEquals("out", Widgets.side(ctx, 6));
        Widgets.choose(ctx, 5, "c"); // picked here, before the home screen is restored
        new TallyWidget().onRestored(ctx, new int[] { 5 }, new int[] { 8 });
        assertEquals("b", Widgets.chosen(ctx, 8));
        assertEquals("c", Widgets.chosen(ctx, 5));
        newPhone(); // and on to a third phone
        new TallyWidget().onRestored(ctx, new int[] { 8, 5 }, new int[] { 1, 2 });
        assertEquals("b", Widgets.chosen(ctx, 1));
        assertEquals("c", Widgets.chosen(ctx, 2));
    }

    // ---- the balance widget and the + are one widget, each starting at its own size

    private static boolean plus(Shown s) {
        return s.texts().isEmpty() && Shown.tap(s.root).getComponent().getClassName().endsWith(".QuickAddActivity");
    }

    private Shown of(TallyWidget kind, int id, float w, float h) {
        return new Shown(kind.at(ctx, id, w, h, new Widgets.Pics(ctx)), w, h);
    }

    private int placed(Class<? extends TallyWidget> kind) {
        int id = shadowOf(AppWidgetManager.getInstance(ctx)).createWidget(kind, R.layout.widget_plus);
        android.appwidget.AppWidgetProviderInfo i = new android.appwidget.AppWidgetProviderInfo();
        i.provider = new android.content.ComponentName(ctx, kind);
        shadowOf(AppWidgetManager.getInstance(ctx)).addBoundWidget(id, i);
        return id;
    }

    @Test
    public void aRowIsThePlusUntilTheBalanceFitsBesideIt() {
        keep(data("2026-06-17", BANK, CASH));
        for (TallyWidget kind : new TallyWidget[] { new TallyWidget(), new PlusWidget() }) {
            for (float[] z : new float[][] { { 57, 44 }, { 57, 57 }, { 78, 92 }, { 102, 118 }, { 78, 196 }, { 110, 60 }, { 130, 92 }, { 176, 92 } }) assertTrue(z[0] + "x" + z[1], plus(of(kind, 5, z[0], z[1])));
            for (float[] z : new float[][] { { 180, 92 }, { 270, 92 }, { 364, 92 }, { 130, 170 }, { 176, 196 } }) {
                Shown s = of(kind, 5, z[0], z[1]);
                assertEquals(z[0] + "x" + z[1], new Shown(new TallyWidget().at(ctx, 6, z[0], z[1], new Widgets.Pics(ctx)), z[0], z[1]).texts(), s.texts());
                assertTrue(s.at(R.id.w_balance) != null);
                assertEquals(View.VISIBLE, s.at(R.id.w_add).getVisibility()); // never a balance without it
            }
        }
    }

    @Test
    public void noSizeShowsTheBalanceWithoutThePlus() {
        keep(data("2026-06-17", BANK, CASH));
        int id = placed(TallyWidget.class);
        android.os.Bundle o = new android.os.Bundle();
        o.putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 150); // two high upright, and lower on a foldable's other screen
        o.putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 140);
        AppWidgetManager.getInstance(ctx).updateAppWidgetOptions(id, o);
        for (int one : new int[] { id, 6 })
            for (float w = 40; w <= 400; w += 10)
                for (float h = 40; h <= 220; h += 10) {
                    Shown s = of(new TallyWidget(), one, w, h);
                    assertTrue(w + "x" + h, plus(s) || s.at(R.id.w_balance) != null && s.at(R.id.w_add) != null);
                }
    }

    @Test
    public void onePlusNeedsNoDataAndASizeNotSaidIsTheWidgetsOwn() {
        assertTrue(plus(of(new PlusWidget(), 5, 57, 57)));
        assertTrue(plus(of(new TallyWidget(), 5, 57, 57)));
        keep(data("2026-06-17", BANK, CASH));
        assertTrue(plus(new Shown(new PlusWidget().at(ctx, 5, 0, 0, new Widgets.Pics(ctx)), 70, 80)));
        assertTrue(new Shown(new TallyWidget().at(ctx, 5, 0, 0, new Widgets.Pics(ctx)), 364, 92).at(R.id.w_balance) != null);
    }

    @Test
    public void itStaysWhatItIsWithTheScreenOnItsSide() {
        keep(data("2026-06-17", BANK, CASH));
        android.os.Bundle o = new android.os.Bundle();
        o.putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 78);
        o.putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, 142);
        for (TallyWidget kind : new TallyWidget[] { new TallyWidget(), new PlusWidget() }) {
            int id = placed(kind.getClass());
            AppWidgetManager.getInstance(ctx).updateAppWidgetOptions(id, o);
            assertTrue(plus(of(kind, id, 142, 56)));
            o.putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 176);
            o.putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, 290);
            o.putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 92);
            AppWidgetManager.getInstance(ctx).updateAppWidgetOptions(id, o);
            assertTrue(plus(of(kind, id, 290, 56)));
            o.putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 196); // two high: the balance either way
            AppWidgetManager.getInstance(ctx).updateAppWidgetOptions(id, o);
            assertTrue(of(kind, id, 176, 196).at(R.id.w_balance) != null);
            assertTrue(of(kind, id, 290, 88).at(R.id.w_balance) != null);
            o.putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 78);
        }
    }

    @Test
    public void aHeightNotSaidIsTheOneDrawn() {
        keep(data("2026-06-17", BANK, CASH));
        int id = placed(TallyWidget.class);
        android.os.Bundle o = new android.os.Bundle();
        o.putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 140);
        AppWidgetManager.getInstance(ctx).updateAppWidgetOptions(id, o);
        assertTrue(of(new TallyWidget(), id, 140, 190).at(R.id.w_balance) != null);
        assertTrue(plus(of(new TallyWidget(), id, 140, 90)));
    }

    @Test
    @Config(qualifiers = "sw800dp")
    public void aTabletsOneCellIsWiderAndStillThePlus() {
        keep(data("2026-06-17", BANK, CASH));
        assertTrue(plus(of(new PlusWidget(), 5, 135, 130)));
        assertTrue(of(new PlusWidget(), 5, 280, 130).at(R.id.w_balance) != null);
    }

    @Test
    public void aPlusMadeWiderKeepsItsOwnAccountThroughARestore() {
        int tally = placed(TallyWidget.class), wide = placed(PlusWidget.class);
        for (boolean plusFirst : new boolean[] { false, true }) {
            Widgets.forget(ctx, new int[] { tally, wide, 77 });
            Widgets.choose(ctx, wide, "c");
            assertEquals("c", Widgets.chosen(ctx, wide));
            Widgets.choose(ctx, 77, "b"); // a balance widget's number on the old phone
            newPhone();
            int next = placed(PlusWidget.class);
            /* the balance's new number is the +'s old one */
            if (plusFirst) new PlusWidget().onRestored(ctx, new int[] { wide }, new int[] { next });
            new TallyWidget().onRestored(ctx, new int[] { 77 }, new int[] { wide });
            if (!plusFirst) new PlusWidget().onRestored(ctx, new int[] { wide }, new int[] { next });
            assertEquals("c", Widgets.chosen(ctx, next));
            assertNull(Widgets.chosen(ctx, wide)); // the number is a +'s here: the balance's choice isn't taken for its own
            new PlusWidget().onDeleted(ctx, new int[] { next });
            assertNull(Widgets.chosen(ctx, next));
        }
    }

    @Test
    public void bothCanBeMadeAsSmallAsTheOther() throws Exception {
        for (int xml : new int[] { R.xml.tally_widget_info, R.xml.plus_widget_info }) {
            android.content.res.XmlResourceParser p = ctx.getResources().getXml(xml);
            while (p.next() != org.xmlpull.v1.XmlPullParser.START_TAG);
            String ns = "http://schemas.android.com/apk/res/android";
            assertEquals("40.0dip", p.getAttributeValue(ns, "minResizeWidth"));
            assertEquals("40.0dip", p.getAttributeValue(ns, "minResizeHeight"));
        }
    }

    @Test
    @Config(qualifiers = "w240dp-h320dp-mdpi")
    public void allIconsFitTheSmallestScreensLimit() {
        Widgets.saveIcon(ctx, "b-2a78d6", png());
        assertTrue(new Widgets.Pics(ctx).icon("b-2a78d6").getByteCount() * 12 + 600 * 600 < 6 * 240 * 320 + 600 * 600);
        assertEquals(54, new Widgets.Pics(ctx).icon("b-2a78d6").getWidth());
    }

    // ---- made taller: categories, then the latest entries

    private static String day(int ago) {
        return ReminderReceiver.fmt().format(ReminderReceiver.dayAt(-ago, 0, 0).getTime());
    }

    private static String entry(String id, String name, String fig, String k, int ago) {
        return "{\"id\":\"" + id + "\",\"name\":\"" + name + "\",\"fig\":\"" + fig + "\",\"k\":\"" + k + "\",\"date\":\"" + day(ago)
                + "\",\"day\":\"day " + ago + "\",\"icon\":\"" + id + "-2a78d6\"}";
    }

    /** The data with cats categories and the first entries of eight; Bank has the last two of them. */
    private void full(int cats, int entries) {
        String[] all = { entry("e0", "Groceries", "−$36.00", "out", 0), entry("e1", "Transport", "−$4.50", "out", 1),
                entry("e2", "Freelance", "+$520.00", "in", 2), entry("e3", "Transfer", "$50.00", "", 3), entry("e4", "Bills", "−$42.00", "out", 4),
                entry("e5", "Rent", "−$1,700.00", "out", 5), entry("e6", "Gifts", "−$20.00", "out", 6), entry("e7", "Pets", "−$9.90", "out", 7) };
        StringBuilder c = new StringBuilder();
        for (int i = 0; i < cats; i++) c.append(i > 0 ? "," : "").append("{\"id\":\"c" + i + "\",\"name\":\"Cat " + i + "\",\"icon\":\"c" + i + "-2a78d6\"}");
        String last = "\"last\":[" + String.join(",", java.util.Arrays.copyOf(all, entries)) + "]";
        String bank = BANK.substring(0, BANK.length() - 1) + ",\"last\":[" + (entries < 8 ? "" : all[6] + "," + all[7]) + "]}";
        String d = data(ReminderReceiver.today(), bank, CASH).replace("\"cats\":[]", "\"cats\":[" + c + "]");
        keep(d.substring(0, d.length() - 1) + "," + last + ",\"words\":{\"today\":\"Today\",\"yesterday\":\"Yesterday\"}}");
    }

    private void full() {
        full(12, 8);
    }

    private static List<View> all(View v, int id) {
        List<View> out = new java.util.ArrayList<>();
        if (v.getVisibility() != View.VISIBLE) return out;
        if (v.getId() == id) out.add(v);
        else if (v instanceof ViewGroup) for (int i = 0; i < ((ViewGroup) v).getChildCount(); i++) out.addAll(all(((ViewGroup) v).getChildAt(i), id));
        return out;
    }

    private String rows(int id, float w, float h) {
        Shown s = shown(id, w, h);
        return all(s.root, R.id.wq_cell).size() + "+" + all(s.root, R.id.we_row).size();
    }

    @Test
    @Config(sdk = 35)
    public void tallerItHasCategoriesThenTheLatestEntries() {
        full();
        assertEquals("0+0", rows(7, 334, 80)); // a Galaxy M35's sizes
        assertEquals("5+0", rows(7, 334, 177));
        assertEquals("5+2", rows(7, 334, 276));
        assertEquals("5+4", rows(7, 334, 375));
        assertEquals("0+0", rows(7, 156, 177));
        assertEquals("4+0", rows(7, 156, 276));
        assertEquals("4+2", rows(7, 156, 375));
        assertEquals("6+0", rows(7, 245, 276)); // three cells wide
        assertEquals("0+0", rows(7, 0, 0)); // a size not said
        Shown s = shown(7, 334, 276);
        assertEquals(list("Total", "$5,297.70", "Spent today", "$36.00", "Cat 0", "Cat 1", "Cat 2", "Cat 3", "Cat 4",
                "Groceries", "Today", "−$36.00", "Transport", "Yesterday", "−$4.50"), s.texts());
        assertEquals(list("Groceries", "−$36.00"), shown(7, 156, 375).texts().subList(6, 8)); // no room for its day
        assertEquals("Groceries, −$36.00, Today", all(s.root, R.id.we_row).get(0).getContentDescription().toString());
        assertEquals("day 2", shown(7, 334, 375).texts().get(16));
        assertEquals(1, all(shown(7, 334, 375).root, R.id.we_in).size());
        assertEquals(1, all(shown(7, 334, 375).root, R.id.we_fig).size());
    }

    @Test
    @Config(sdk = 35)
    public void anAccountPickedHasItsOwnEntriesAndItsFormToAdd() {
        full();
        Shown s = shown(7, 334, 375);
        assertEquals("add:out:c1", Shown.tap(all(s.root, R.id.wq_cell).get(1)).getStringExtra("open"));
        assertEquals("tx:e1", Shown.tap(all(s.root, R.id.we_row).get(1)).getStringExtra("open"));
        Widgets.choose(ctx, 7, "b");
        s = shown(7, 334, 375);
        assertEquals("add:out:c1:b", Shown.tap(all(s.root, R.id.wq_cell).get(1)).getStringExtra("open"));
        assertEquals("tx:e7:b", Shown.tap(all(s.root, R.id.we_row).get(1)).getStringExtra("open"));
        Widgets.choose(ctx, 7, "c");
        assertEquals("12+0", rows(7, 334, 375)); // nothing written there yet: more categories instead
    }

    @Test
    @Config(sdk = 35)
    public void withoutEntriesThereAreMoreCategories() {
        full(12, 0); // as while balances are hidden
        assertEquals("5+0", rows(7, 334, 177));
        assertEquals("12+0", rows(7, 334, 276));
        assertEquals("12+0", rows(7, 334, 375));
        full(3, 0);
        assertEquals("3+0", rows(7, 334, 375));
        full(12, 1);
        assertEquals("12+1", rows(7, 334, 375));
        keep(data(ReminderReceiver.today(), BANK)); // data without either
        assertEquals("0+0", rows(7, 334, 375));
    }

    private void everyPlaceIsLargeEnough() {
        full();
        for (float w : new float[] { 156, 176, 245, 250, 334, 420, 640 })
            for (float h = 130; h <= 560; h += 3.7f) {
                Shown s = new Shown(new TallyWidget().at(ctx, 7, w, h, new Widgets.Pics(ctx)), w, h - 5);
                List<View> v = all(s.root, R.id.wq_cell);
                v.addAll(all(s.root, R.id.we_row));
                v.add(s.at(R.id.w_add));
                for (View x : v) {
                    assertTrue(w + "x" + h + ": " + s.wide(x) + "x" + s.high(x), s.wide(x) >= 47 && s.high(x) >= 47);
                    Rect r = new Rect(0, 0, x.getWidth(), x.getHeight());
                    ((ViewGroup) s.root).offsetDescendantRectToMyCoords(x, r);
                    assertTrue(w + "x" + h + ": " + r, r.left >= 0 && r.right <= s.root.getWidth() && r.top >= 0 && r.bottom <= s.root.getHeight());
                }
            }
    }

    @Test
    @Config(sdk = 35)
    public void everyRowIsLargeEnoughToTap() {
        everyPlaceIsLargeEnough();
    }

    @Test
    @Config(sdk = 35, fontScale = 2f)
    public void everyRowIsLargeEnoughToTapInVeryLargeText() {
        everyPlaceIsLargeEnough();
    }

    @Test
    public void theHeadKeepsItsEdges() {
        full();
        for (float h : new float[] { 80, 276 }) {
            Shown s = shown(7, 334, h);
            Rect r = new Rect();
            ((ViewGroup) s.root).offsetDescendantRectToMyCoords(s.at(R.id.w_balance), r);
            float d = ctx.getResources().getDisplayMetrics().density;
            assertEquals(18, r.left / d, 1);
            r.set(0, 0, s.at(R.id.w_add).getWidth(), 0);
            ((ViewGroup) s.root).offsetDescendantRectToMyCoords(s.at(R.id.w_add), r);
            assertEquals(334 - 12, r.right / d, 1);
        }
    }

    @Test
    @Config(sdk = 35)
    public void theNarrowOnesRowsReachIntoItsEdgesUncut() {
        full();
        ViewGroup root = (ViewGroup) shown(7, 156, 375).root;
        assertTrue(root.findViewById(R.id.w_more).getLeft() < root.getPaddingLeft());
        assertFalse(root.getClipToPadding());
    }

    @Test
    public void anEntrysPictureIsKept() {
        for (String k : new String[] { "e0-2a78d6", "e7-2a78d6", "x-2a78d6" }) Widgets.saveIcon(ctx, k, png());
        full();
        String kept = Widgets.icons(ctx);
        assertTrue(kept, kept.contains("e0-") && kept.contains("e7-") && !kept.contains("x-"));
    }

    // ---- the pictures

    static String png() {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        Bitmap.createBitmap(144, 144, Bitmap.Config.ARGB_8888).compress(Bitmap.CompressFormat.PNG, 100, o);
        return Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP);
    }

    @Test
    public void picturesAreKeptWhileTheDataNamesThem() {
        Widgets.saveIcon(ctx, "b-2a78d6", png());
        Widgets.saveIcon(ctx, "old-2a78d6", png());
        keep(data(ReminderReceiver.today(), BANK));
        assertEquals("[\"b-2a78d6\"]", Widgets.icons(ctx));
        Widgets.Pics pics = new Widgets.Pics(ctx);
        assertNotNull(pics.icon("b-2a78d6"));
        assertTrue(pics.icon("b-2a78d6") == pics.icon("b-2a78d6")); // one bitmap for every size of an update
        assertNull(pics.icon("old-2a78d6"));
    }

    @Test
    public void onlyAPictureOfItsOwnNameIsWritten() {
        for (String bad : new String[] { "../x", "a/b", "", "A", null }) Widgets.saveIcon(ctx, bad, png());
        Widgets.saveIcon(ctx, "ok", "not base64 ***");
        Widgets.saveIcon(ctx, "ok2", null);
        assertEquals("[]", Widgets.icons(ctx));
        assertNull(new Widgets.Pics(ctx).icon("../x"));
    }

    // ---- midnight

    private ShadowAlarmManager.ScheduledAlarm tick() {
        for (ShadowAlarmManager.ScheduledAlarm a : shadowOf((AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE)).getScheduledAlarms())
            if (TallyWidget.A_TICK.equals(shadowOf(a.operation).getSavedIntent().getAction())) return a;
        return null;
    }

    @Test
    public void aMidnightAlarmWhileThereIsAnyWidget() {
        AppWidgetManager m = AppWidgetManager.getInstance(ctx);
        Widgets.refresh(ctx);
        assertNull(tick());
        int id = shadowOf(m).createWidget(TallyWidget.class, R.layout.widget_tally);
        Widgets.refresh(ctx);
        assertNotNull(tick());
        assertNotEquals(0, id);
    }

    /** Taking "Alarms & reminders" back drops every exact alarm without a word: the one at midnight arms them again. */
    @Test
    public void midnightArmsTheRemindersAndTheBackupAgain() {
        ReminderReceiver.save(ctx, "{\"daily\":{\"on\":true,\"h\":21,\"m\":0}}");
        assertNotNull(tick()); // also without a widget
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        for (ShadowAlarmManager.ScheduledAlarm a : new java.util.ArrayList<>(shadowOf(am).getScheduledAlarms())) am.cancel(a.operation);
        new TallyWidget().onReceive(ctx, new Intent(TallyWidget.A_TICK));
        java.util.Set<String> armed = new java.util.HashSet<>();
        for (ShadowAlarmManager.ScheduledAlarm a : shadowOf(am).getScheduledAlarms()) armed.add(shadowOf(a.operation).getSavedIntent().getAction());
        assertTrue(armed.toString(), armed.contains(ReminderReceiver.A_DAILY) && armed.contains(TallyWidget.A_TICK));
        ReminderReceiver.save(ctx, "{\"daily\":{\"on\":false}}");
        assertNull(tick()); // nothing left to arm
    }
}
