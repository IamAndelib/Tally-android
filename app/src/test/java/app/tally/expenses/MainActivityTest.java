package app.tally.expenses;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.app.Activity;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.os.Looper;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebView;
import android.widget.FrameLayout;

import org.junit.After;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.Shadows;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.Implementation;
import org.robolectric.annotation.Implements;
import org.robolectric.shadow.api.Shadow;
import org.robolectric.shadows.ShadowActivity;
import org.robolectric.shadows.ShadowSystemClock;

import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.time.Duration;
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

    /** Giving way is no trip of Tally's own (a picker, a settings page): the lock asks as it does after any absence. */
    @Test
    public void givingWayDoesNotExcuseTheLock() throws Exception {
        Field trip = MainActivity.class.getDeclaredField("ownTrip");
        trip.setAccessible(true);
        ActivityController<MainActivity> first = Robolectric.buildActivity(MainActivity.class).create();
        for (boolean was : new boolean[] { false, true }) { // a trip that was under way stays one
            trip.setBoolean(null, was);
            assertTrue(Robolectric.buildActivity(Elsewhere.class).create().get().isFinishing());
            assertEquals(was, trip.getBoolean(null));
        }
        trip.setBoolean(null, false);
        first.destroy();
    }

    /**
     * Another app opened Tally inside its own task: Android can't bring that one back for the launcher's tap, so giving
     * way would open the next, and the next. The new one stays and the one inside the other app closes.
     */
    @Test
    public void aTallyInsideAnotherAppsTaskGivesWayToTheNewOne() {
        ActivityController<Guest> first = Robolectric.buildActivity(Guest.class).create();
        ActivityController<MainActivity> second = Robolectric.buildActivity(MainActivity.class).create();
        assertFalse(second.get().isFinishing());
        assertNull(Shadows.shadowOf(second.get()).getNextStartedActivity());
        assertTrue(first.get().isFinishing());
        first.destroy();
        assertTrue(Robolectric.buildActivity(MainActivity.class).create().get().isFinishing()); // the second is the one now
        second.destroy();
    }

    /** A Tally that another app holds in its own task, under which Tally isn't the root. */
    public static class Guest extends Elsewhere {
        @Override
        public boolean isTaskRoot() { return false; }
    }

    /** An old screen's page may answer that it is done only after the new one is open: the new page's clock must go on. */
    @Test
    public void anOldScreenThatPausesLateLeavesTheNewOnesTimers() throws Exception {
        ActivityController<Guest> old = Robolectric.buildActivity(Guest.class).create().start().resume();
        Page page = new Page(old.get());
        page(old.get(), page);
        old.pause();
        ActivityController<MainActivity> next = Robolectric.buildActivity(MainActivity.class).create().start().resume();
        page.answer.onReceiveValue("null");
        assertEquals(0, page.stopped);
        page(next.get(), page = new Page(next.get()));
        next.pause();
        page.answer.onReceiveValue("null"); // left: its own timers do stop
        assertEquals(1, page.stopped);
        old.stop().destroy();
        next.stop().destroy();
    }

    /** An old screen that stops late is no leaving of Tally: the new one on the screen must not lock for it. */
    @Test
    public void anOldScreenThatStopsLateIsNoLeaving() throws Exception {
        Field left = MainActivity.class.getDeclaredField("leftAt");
        left.setAccessible(true);
        ActivityController<Guest> old = Robolectric.buildActivity(Guest.class).create().start().resume();
        ActivityController<MainActivity> next = Robolectric.buildActivity(MainActivity.class).create().start().resume();
        long before = left.getLong(null);
        android.os.SystemClock.setCurrentTimeMillis(android.os.SystemClock.uptimeMillis() + 5000);
        old.pause().stop();
        assertEquals(before, left.getLong(null));
        next.pause().stop(); // leaving the one on the screen is
        assertTrue(left.getLong(null) > before);
        old.destroy();
        next.destroy();
        left.setLong(null, before);
    }

    /** Hide after: the page hears that its balances hide once Tally comes back after those minutes, covered until then. */
    @Test
    public void balancesHideOnceTheMinutesAreOver() throws Exception {
        Page page = onScreen();
        ViewGroup root = (ViewGroup) page.getParent();

        away(page, 60, 59);
        open.start().resume();
        assertFalse("back in time", page.told("tallyHide"));
        assertEquals(1, root.getChildCount());

        away(page, 60, 61);
        open.start().resume();
        assertTrue("too late", page.told("tallyHide"));
        assertTrue("before anything else", page.said.indexOf("tallyHide") < page.said.indexOf("tallyResume"));
        assertEquals("covered", 2, root.getChildCount());
        Shadows.shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(2));
        assertEquals("never for long", 1, root.getChildCount());

        bridge(open.get(), "balancesShow", boolean.class, false);
        away(page, 0, 600);
        open.start().resume();
        assertFalse("nothing showed", page.told("tallyHide"));
    }

    /** Right away: the page hides them as it is left, but Android first shows what it last drew. */
    @Test
    public void rightAwayIsCoveredToo() throws Exception {
        Page page = onScreen();
        bridge(open.get(), "balancesShow", boolean.class, true);
        away(page, 0, 1);
        open.start().resume();
        assertTrue(page.told("tallyHide"));
        assertEquals("covered", 2, ((ViewGroup) page.getParent()).getChildCount());
    }

    /**
     * While a balance shows, Android keeps no picture of Tally: recent apps would show it long after it is hidden, and
     * so would coming back, before Tally itself draws. From Android 13 on, screenshots stay possible.
     */
    @Test
    @Config(shadows = Pictured.class)
    public void noPictureOfABalance() throws Exception {
        onScreen();
        assertTrue(pictured());
        bridge(open.get(), "balancesShow", boolean.class, true);
        assertFalse(pictured());
        assertEquals(Build.VERSION.SDK_INT < 33, secure());
        open.pause().stop().start().resume();
        assertFalse("as long as it shows", pictured());
        bridge(open.get(), "balancesShow", boolean.class, false);
        assertTrue(pictured());
        assertFalse(secure());
    }

    private boolean secure() {
        return (open.get().getWindow().getAttributes().flags & WindowManager.LayoutParams.FLAG_SECURE) != 0;
    }

    private boolean pictured() {
        return !secure() && ((Pictured) Shadow.extract(open.get())).allowed;
    }

    /** Keeps what Android was told about the recent apps' picture (Android 13 on). */
    @Implements(Activity.class)
    public static class Pictured extends ShadowActivity {
        boolean allowed = true;

        @Implementation(minSdk = 33)
        protected void setRecentsScreenshotEnabled(boolean enabled) { allowed = enabled; }
    }

    /** An account tapped on a widget shows its own balance: hidden first, opened after. */
    @Test
    public void hidingComesBeforeWhatWasTapped() throws Exception {
        Page page = onScreen();
        set(open.get(), "pageUp", true);
        away(page, 60, 61);
        open.newIntent(new Intent().putExtra("open", "acc:b")).start().resume();
        assertTrue(page.told("tallyHide"));
        assertTrue(page.said, page.said.indexOf("tallyHide") < page.said.indexOf("tallyOpen"));
    }

    /** The page's word comes late, with Tally already back in time: nothing waits into the next time away. */
    @Test
    public void aWaitHeardLateIsOver() throws Exception {
        Page page = onScreen();
        bridge(open.get(), "balancesShow", boolean.class, true);
        open.pause().resume();
        bridge(open.get(), "hideIn", int.class, 60);
        ShadowSystemClock.advanceBy(Duration.ofSeconds(61));
        page.said = "";
        open.pause().resume(); // a permission's question: the page never heard Tally was left
        assertFalse(page.told("tallyHide"));
    }

    /** Tally on the screen with a page in its frame (there is no web view here: Tally itself shows a message). */
    private Page onScreen() throws Exception {
        open = Robolectric.buildActivity(MainActivity.class).create().start().resume();
        Page page = new Page(open.get());
        FrameLayout root = new FrameLayout(open.get());
        root.addView(page);
        set(open.get(), "root", root);
        page(open.get(), page);
        return page;
    }

    /** Tally left with {@code after} seconds to wait, {@code gone} seconds ago. */
    private void away(Page page, int after, int gone) throws Exception {
        if (after > 0) bridge(open.get(), "balancesShow", boolean.class, true);
        open.pause().stop();
        bridge(open.get(), "hideIn", int.class, after);
        ShadowSystemClock.advanceBy(Duration.ofSeconds(gone));
        page.said = "";
    }

    /** A page that answers when it is told to, keeps what it is told, and counts how often its timers were stopped. */
    private static class Page extends WebView {
        int stopped;
        String said = "";
        ValueCallback<String> answer;

        Page(Context ctx) { super(ctx); }

        @Override
        public void evaluateJavascript(String js, ValueCallback<String> done) {
            said += js + "\n";
            answer = done;
        }

        boolean told(String what) { return said.contains(what); }

        @Override
        public void pauseTimers() { stopped++; }
    }

    private static void page(MainActivity a, WebView w) throws Exception {
        Field web = MainActivity.class.getDeclaredField("web");
        web.setAccessible(true);
        web.set(a, w);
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
        return (int) bridge(open.get(), "copyText", String.class, text);
    }

    /** What the page asks of the shell. */
    private static Object bridge(MainActivity a, String what, Class<?> type, Object with) throws Exception {
        Class<?> c = Class.forName(MainActivity.class.getName() + "$Bridge");
        Constructor<?> make = c.getDeclaredConstructor(MainActivity.class);
        make.setAccessible(true);
        Method m = c.getMethod(what, type);
        m.setAccessible(true);
        return m.invoke(make.newInstance(a), with);
    }

    private String clipped() {
        ClipboardManager c = (ClipboardManager) open.get().getSystemService(Context.CLIPBOARD_SERVICE);
        return c.getPrimaryClip().getItemAt(0).getText().toString();
    }
}
