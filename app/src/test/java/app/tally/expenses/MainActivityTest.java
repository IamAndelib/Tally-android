package app.tally.expenses;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.os.Bundle;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;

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
}
