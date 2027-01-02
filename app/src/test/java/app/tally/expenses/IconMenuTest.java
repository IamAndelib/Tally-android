package app.tally.expenses;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.app.Application;
import android.content.Intent;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/** Holding Tally's icon: Spending, Received and Transfer, each opening that form. */
@RunWith(RobolectricTestRunner.class)
public class IconMenuTest {
    private final Application app = RuntimeEnvironment.getApplication();

    private List<ShortcutInfo> menu() {
        List<ShortcutInfo> all = new ArrayList<>(app.getSystemService(ShortcutManager.class).getDynamicShortcuts());
        all.sort(Comparator.comparingInt(ShortcutInfo::getRank));
        return all;
    }

    private String names() {
        StringBuilder b = new StringBuilder();
        for (ShortcutInfo s : menu()) b.append(s.getShortLabel()).append(" ");
        return b.toString().trim();
    }

    @Test
    public void offersTheThreeFormsInTheirOrder() {
        IconMenu.set(app);
        IconMenu.set(app); // at every start: still three
        assertEquals("Spending Received Transfer", names());
    }

    /** As the home screen starts it: through OpenActivity, which hands the form to Tally. */
    @Test
    public void eachOpensItsForm() {
        IconMenu.set(app);
        String[] forms = {"add:out", "add:in", "add:tr"};
        for (int i = 0; i < 3; i++) {
            Intent tap = menu().get(i).getIntent();
            assertTrue("Android takes none without an action", tap.getAction() != null);
            assertEquals(OpenActivity.class.getName(), tap.getComponent().getClassName());
            Robolectric.buildActivity(OpenActivity.class, tap).create();
            Intent opened = shadowOf(app).getNextStartedActivity();
            assertEquals(MainActivity.class.getName(), opened.getComponent().getClassName());
            assertEquals(forms[i], opened.getStringExtra("open"));
        }
    }

    @Test
    public void followsTheLanguage() {
        IconMenu.set(app);
        RuntimeEnvironment.setQualifiers("de");
        Lang.syncIfChanged(app);
        assertEquals(app.getString(R.string.qa_out) + " " + app.getString(R.string.qa_in) + " " + app.getString(R.string.qa_tr), names());
        assertTrue(names(), !names().startsWith("Spending"));
    }
}
