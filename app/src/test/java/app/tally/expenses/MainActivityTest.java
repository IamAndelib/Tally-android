package app.tally.expenses;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.app.Activity;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.os.Looper;

import org.junit.After;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.Shadows;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;

import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.util.List;

/** One Tally at a time: a second copy over the first would hold a notebook of its own, and the older one would win. */
@RunWith(RobolectricTestRunner.class)
public class MainActivityTest {
    @Test
    public void aSecondLaunchOverTheFirstClosesAgain() {
        ActivityController<MainActivity> first = Robolectric.buildActivity(MainActivity.class).create();
        assertFalse(first.get().isFinishing());
        ActivityController<MainActivity> second = Robolectric.buildActivity(MainActivity.class).create();
        assertTrue(second.get().isFinishing());
        second.destroy();
        // the first is still the one: the next launch over it closes too
        assertTrue(Robolectric.buildActivity(MainActivity.class).create().get().isFinishing());
        first.destroy();
    }

    /** Another app, or a phone's "open in a new window", can ask for a Tally in a task of its own. */
    @Test
    public void aSecondLaunchInATaskOfItsOwnGivesWayToTheFirst() {
        ActivityController<MainActivity> first = Robolectric.buildActivity(MainActivity.class).create();
        Intent asked = new Intent().putExtra("open", "add:out");
        Activity second = Robolectric.buildActivity(Elsewhere.class, asked).create().get();
        assertTrue(second.isFinishing());
        Intent on = Shadows.shadowOf(second).getNextStartedActivity(); // the first one opens, with what this one was asked
        assertEquals(MainActivity.class.getName(), on.getComponent().getClassName());
        assertEquals("add:out", on.getStringExtra("open"));
        assertTrue(Robolectric.buildActivity(Elsewhere.class).create(new Bundle()).get().isFinishing()); // brought back from Recents, after an older version left two
        assertFalse(first.get().isFinishing());
        first.destroy();
    }

    /** A Tally in another task than the others here. */
    public static class Elsewhere extends MainActivity {
        @Override
        public int getTaskId() { return 4711; }
    }

    @Test
    public void aLaunchAfterTallyWasClosedOpens() {
        ActivityController<MainActivity> first = Robolectric.buildActivity(MainActivity.class).create();
        first.get().finish(); // Back: on its way out, not destroyed yet
        ActivityController<MainActivity> next = Robolectric.buildActivity(MainActivity.class).create();
        assertFalse(next.get().isFinishing());
        first.destroy();
        next.destroy();
    }

    @Test
    public void aRecreateIsNoSecondLaunch() {
        ActivityController<MainActivity> first = Robolectric.buildActivity(MainActivity.class).create();
        ActivityController<MainActivity> again = Robolectric.buildActivity(MainActivity.class).create(new Bundle());
        assertFalse(again.get().isFinishing());
        first.destroy();
        again.destroy();
    }

    @Test
    @Config(sdk = 29)
    public void copyPutsTheTextOnTheClipboard() throws Exception {
        assertEquals(1, copy("Amount: $4.50")); // the page says "Copied"
        assertEquals("Amount: $4.50", clipped());
    }

    @Test
    @Config(sdk = 35)
    public void copyLeavesItToThePhoneToSaySo() throws Exception {
        assertEquals(2, copy("Date: Jun 3")); // Android 13 on shows the copied text itself
        assertEquals("Date: Jun 3", clipped());
    }

    @Test
    public void nothingToCopyIsNoCopy() throws Exception {
        assertEquals(0, copy(null));
    }

    @Test
    public void onlyTheLastTapWaitsBehindTheLock() throws Exception {
        open = Robolectric.buildActivity(MainActivity.class).create();
        MainActivity a = open.get();
        set(a, "locked", true);
        for (String what : new String[] { "add:out:food", "sum:out", "acc:b" }) {
            Method m = MainActivity.class.getDeclaredMethod("open", String.class);
            m.setAccessible(true);
            m.invoke(a, what);
        }
        assertEquals(0, waiting(a).size()); // nothing reaches the page while locked
        Method unlock = MainActivity.class.getDeclaredMethod("unlock");
        unlock.setAccessible(true);
        unlock.invoke(a);
        assertEquals(1, waiting(a).size()); // not a form, then the Summary, then an account over each other
        assertTrue(waiting(a).get(0).contains("acc:b"));
    }

    @Test
    public void openingTallyItselfForgetsAnEarlierTap() throws Exception {
        open = Robolectric.buildActivity(MainActivity.class).create();
        MainActivity a = open.get();
        set(a, "locked", true);
        Method m = MainActivity.class.getDeclaredMethod("open", String.class);
        m.setAccessible(true);
        m.invoke(a, "acc:b"); // the lock's question is dismissed, and later a widget's own tap comes, which asks for nothing
        m.invoke(a, (Object) null);
        Method unlock = MainActivity.class.getDeclaredMethod("unlock");
        unlock.setAccessible(true);
        unlock.invoke(a);
        assertEquals(0, waiting(a).size());
    }

    /** A slow cloud folder is asked its name on a thread, and Android makes the activity anew meanwhile. */
    @Test
    public void aFolderPickedReachesThePageOfTheActivityOnScreen() throws Exception {
        open = Robolectric.buildActivity(MainActivity.class).create();
        MainActivity before = open.get();
        open.recreate();
        assertTrue(before.isDestroyed());
        before.folderPicked("");
        Shadows.shadowOf(Looper.getMainLooper()).idle();
        assertTrue(String.join(" ", waiting(open.get())).contains("tallyFolder(\"\")"));
    }

    private static void set(MainActivity a, String field, Object v) throws Exception {
        Field f = MainActivity.class.getDeclaredField(field);
        f.setAccessible(true);
        f.set(a, v);
    }

    /** What the page is told once it is up. */
    @SuppressWarnings("unchecked")
    private static List<String> waiting(MainActivity a) throws Exception {
        Field f = MainActivity.class.getDeclaredField("queued");
        f.setAccessible(true);
        return (List<String>) f.get(a);
    }

    private ActivityController<MainActivity> open;

    @After
    public void close() {
        if (open != null) open.destroy(); // one Tally at a time: the next test opens its own
    }

    private int copy(String text) throws Exception {
        open = Robolectric.buildActivity(MainActivity.class).create();
        Class<?> c = Class.forName(MainActivity.class.getName() + "$Bridge");
        Constructor<?> make = c.getDeclaredConstructor(MainActivity.class);
        make.setAccessible(true);
        Method m = c.getMethod("copyText", String.class);
        m.setAccessible(true);
        return (int) m.invoke(make.newInstance(open.get()), text);
    }

    private String clipped() {
        ClipboardManager c = (ClipboardManager) open.get().getSystemService(Context.CLIPBOARD_SERVICE);
        return c.getPrimaryClip().getItemAt(0).getText().toString();
    }
}
