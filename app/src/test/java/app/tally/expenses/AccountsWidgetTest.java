package app.tally.expenses;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.os.Build;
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

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** The account list: a row each with its balance, the total under them, and how many more there are. */
@RunWith(RobolectricTestRunner.class)
@GraphicsMode(GraphicsMode.Mode.NATIVE) // text measured as a phone does (from Android 8 on; before, a stand-in)
public class AccountsWidgetTest {
    private Context ctx;
    private static final String[] NAMES = { "Bank", "Cash", "Savings", "Travel card", "Mobile wallet", "Euros" };

    @Before
    public void setUp() {
        ctx = RuntimeEnvironment.getApplication();
    }

    @After
    public void clear() {
        ctx.getSharedPreferences("tally_widget", Context.MODE_PRIVATE).edit().clear().commit();
    }

    private void accounts(int n) {
        String[] a = new String[n];
        for (int i = 0; i < n; i++) a[i] = WidgetsTest.acc("a" + i, NAMES[i], "$" + (i + 1) + ",000.00", "$0.00");
        Widgets.save(ctx, WidgetsTest.data("2026-06-17", a));
    }

    private Shown shown(float w, float h) {
        return new Shown(new AccountsWidget().at(ctx, 5, w, h, new Widgets.Pics(ctx)), w, h);
    }

    private static List<View> rows(View v) {
        List<View> out = new ArrayList<>();
        if (v.getId() == R.id.wa_row) out.add(v);
        else if (v instanceof ViewGroup) for (int i = 0; i < ((ViewGroup) v).getChildCount(); i++) out.addAll(rows(((ViewGroup) v).getChildAt(i)));
        return out;
    }

    @Test
    public void everyAccountAndTheTotal() {
        accounts(3);
        assertEquals(Arrays.asList("Bank", "$1,000.00", "Cash", "$2,000.00", "Savings", "$3,000.00", "Total", "$5,297.70"), shown(364, 188).texts());
        assertEquals(Arrays.asList("Bank", "$1,000.00", "Cash", "$2,000.00", "Savings", "$3,000.00"), shown(176, 188).texts());
    }

    @Test
    public void whatDoesNotFitIsCounted() {
        accounts(5);
        List<String> t = shown(364, 188).texts();
        assertEquals(Arrays.asList("Bank", "$1,000.00", "Cash", "$2,000.00", "+ 3 more", "Total", "$5,297.70"), t);
        assertEquals(12, shown(364, 300).texts().size());
    }

    @Test
    public void eachRowOpensItsAccountAndTheRestTally() {
        accounts(5);
        Shown s = shown(364, 188);
        List<View> r = rows(s.root);
        for (int i = 0; i < r.size(); i++) {
            assertEquals("acc:a" + i, Shown.tap(r.get(i)).getStringExtra("open"));
            assertEquals(NAMES[i] + ", $" + (i + 1) + ",000.00", r.get(i).getContentDescription().toString());
            if (Build.VERSION.SDK_INT >= 26) assertTrue(i + ": " + s.high(r.get(i)), s.high(r.get(i)) >= 47.5);
        }
        assertNull(Shown.tap(s.text("+ 3 more")).getStringExtra("open"));
        assertNull(Shown.tap(s.text("Total")).getStringExtra("open"));
    }

    @Test
    public void hiddenBalancesAreDotsReadOutInWords() {
        String a = WidgetsTest.acc("a0", "Bank", "••••", "$0.00").replace("\"spent\"", "\"said\":\"balance hidden\",\"spent\"");
        Widgets.save(ctx, WidgetsTest.data("2026-06-17", a).replace("\"balance\":\"$5,297.70\"", "\"balance\":\"••••\",\"said\":\"balance hidden\""));
        Shown s = shown(364, 188);
        assertEquals(Arrays.asList("Bank", "••••", "Total", "••••"), s.texts());
        assertEquals("Bank, balance hidden", rows(s.root).get(0).getContentDescription().toString());
        assertEquals("Total, balance hidden", s.at(R.id.wa_total).getContentDescription().toString());
    }

    @Test
    public void aLongNameGivesWayNeverTheFigure() {
        String a = WidgetsTest.acc("a0", "The household’s everyday spending account", "−$1,234,567.89", "$0.00");
        Widgets.save(ctx, WidgetsTest.data("2026-06-17", a));
        for (float[] z : new float[][] { { 364, 188 }, { 250, 188 }, { 150, 188 }, { 110, 110 } }) {
            Shown s = shown(z[0], z[1]);
            TextView f = (TextView) s.text("−$1,234,567.89");
            float room = f.getWidth() - f.getPaddingLeft() - f.getPaddingRight();
            assertTrue(z[0] + ": " + f.getPaint().measureText("−$1,234,567.89") + " in " + room, f.getPaint().measureText("−$1,234,567.89") <= room + 1);
        }
    }

    @Test
    @Config(sdk = 35, fontScale = 2f) // measured text: not on the oldest one's stand-in
    public void inVeryLargeTextTheBalanceGoesUnderTheName() {
        String a = WidgetsTest.acc("a0", "Mobile wallet", "$12,345,678.90", "$0.00");
        Widgets.save(ctx, WidgetsTest.data("2026-06-17", a));
        Shown s = shown(364, 188);
        View n = s.text("Mobile wallet"), f = s.text("$12,345,678.90");
        assertTrue(n + " " + f, n.getBottom() <= f.getTop() + 1 && n.getLeft() == f.getLeft());
    }

    private void wholeAtEverySize() {
        accounts(5);
        for (float w : new float[] { 110, 150, 176, 250, 364 })
            for (float h = 110; h <= 300; h += 10) {
                Shown s = shown(w, h);
                for (View row : rows(s.root)) {
                    TextView v = row.findViewById(R.id.wa_bal);
                    assertTrue(w + "x" + h + " " + v.getText(), WidgetsTest.high(s, v) && WidgetsTest.whole(v));
                }
                TextView t = (TextView) s.at(R.id.wa_total_bal);
                if (t != null) assertTrue("total " + w + "x" + h, WidgetsTest.high(s, t) && WidgetsTest.whole(t));
            }
    }

    @Test
    @Config(sdk = 35)
    public void figuresAreWholeAtEverySize() {
        wholeAtEverySize();
    }

    @Test
    @Config(sdk = 35, fontScale = 2f)
    public void figuresAreWholeAtEverySizeInVeryLargeText() {
        wholeAtEverySize();
    }

    @Test
    public void withoutAccountsItOpensTally() {
        assertEquals(Arrays.asList("Open Tally"), shown(364, 188).texts());
        accounts(0);
        assertEquals(Arrays.asList("Open Tally"), shown(364, 188).texts());
    }

    @Test
    @Config(sdk = 35)
    public void nothingIsCutWhereTheHomeScreenSaysTooMuch() {
        accounts(5);
        StringBuilder cut = new StringBuilder();
        for (float w : new float[] { 130, 176, 266, 364 })
            for (float h = 116; h <= 300; h += 3) {
                Shown s = new Shown(new AccountsWidget().at(ctx, 5, w, h, new Widgets.Pics(ctx)), w, h - 5);
                cut.append(WidgetsTest.cut(s, s.root));
            }
        assertEquals("", cut.toString());
    }
}
