package app.tally.expenses;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.content.Context;

import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;

import java.io.File;

/** The shell's own copy of the saved data: the newest save is the one kept, and a failed write leaves the last one whole. */
@RunWith(RobolectricTestRunner.class)
public class SavedCopyTest {
    /** Save numbers only ever rise, across the tests too (SavedCopy remembers the last one written). */
    private static int seq;
    private Context ctx;

    @Before
    public void setUp() { ctx = RuntimeEnvironment.getApplication(); }

    @Test
    public void noneBeforeTheFirstSave() { assertNull(SavedCopy.read(ctx)); }

    @Test
    public void holdsTheSaveNumberAndTheData() {
        int n = ++seq;
        assertEquals(0, SavedCopy.status(n));
        SavedCopy.keep(ctx, n, "{\"note\":\"Café 👛\"}");
        assertEquals(n + "\n{\"note\":\"Café 👛\"}", SavedCopy.read(ctx));
        assertEquals(1, SavedCopy.status(n));
    }

    @Test
    public void ofManyQuickSavesTheNewestIsKept() {
        for (int i = 0; i < 200; i++) SavedCopy.keep(ctx, ++seq, "{\"n\":" + seq + "}");
        assertEquals(seq + "\n{\"n\":" + seq + "}", SavedCopy.read(ctx));
        assertEquals(1, SavedCopy.status(seq));
    }

    @Test
    public void aFailedWriteIsSaidAndLeavesTheLastCopyWhole() {
        int good = ++seq;
        SavedCopy.keep(ctx, good, "{}");
        assertEquals(good + "\n{}", SavedCopy.read(ctx));
        // a folder where the new copy would be written: the write fails, as on a full disk
        assertTrue(new File(ctx.getFilesDir(), "saved.json.tmp/x").mkdirs());
        int bad = ++seq;
        SavedCopy.keep(ctx, bad, "{\"new\":true}");
        assertEquals(good + "\n{}", SavedCopy.read(ctx));
        assertEquals(-1, SavedCopy.status(bad));
        assertEquals(1, SavedCopy.status(good));
        // room again, and a page started anew counts on from the last save it has: the same number, not failed yet
        assertTrue(new File(ctx.getFilesDir(), "saved.json.tmp/x").delete());
        assertTrue(new File(ctx.getFilesDir(), "saved.json.tmp").delete());
        SavedCopy.keep(ctx, bad, "{\"again\":true}");
        assertTrue(SavedCopy.status(bad) >= 0);
        assertEquals(bad + "\n{\"again\":true}", SavedCopy.read(ctx));
        assertEquals(1, SavedCopy.status(bad));
    }
}
