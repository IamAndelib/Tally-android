package app.tally.expenses;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.Arrays;

/** The slices of a ring: [start, sweep] in degrees, clockwise from the top. */
public class RingTest {
    private static float drawn(float[][] a) {
        float q = 0;
        for (float[] x : a) q += x[1];
        return q;
    }

    @Test
    public void theSlicesAndTheirGapsMakeTheWholeCircle() {
        float[][] a = Ring.arcs(new double[] { 0.5, 0.3, 0.2 });
        assertEquals(360 - 3 * Ring.GAP, drawn(a), 0.01);
        assertEquals(180 - Ring.GAP, a[0][1], 0.01);
        assertEquals(a[0][0] + a[0][1] + Ring.GAP, a[1][0], 0.01);
        assertEquals(360 + a[0][0], a[2][0] + a[2][1] + Ring.GAP, 0.01);
    }

    @Test
    public void onePartIsAClosedRing() {
        assertArrayEquals(new float[] { 0, 360 }, Ring.arcs(new double[] { 1 })[0], 0);
    }

    @Test
    public void nothingIsNoSlice() {
        assertEquals(0, Ring.arcs(new double[0]).length);
        assertEquals(0, Ring.arcs(new double[] { 0, 0 }).length);
    }

    @Test
    public void aTinyShareStaysVisibleAndNothingOverlaps() {
        double[] s = new double[25];
        Arrays.fill(s, 0.0001);
        s[0] = 0.9976;
        float[][] a = Ring.arcs(s);
        assertEquals(360 - 25 * Ring.GAP, drawn(a), 0.05);
        for (int i = 0; i < a.length; i++) {
            assertTrue(a[i][1] >= Ring.TINY - 0.001);
            if (i > 0) assertEquals(a[i - 1][0] + a[i - 1][1] + Ring.GAP, a[i][0], 0.05);
        }
    }

    @Test
    public void sharesThatDontQuiteAddUpStillClose() {
        assertEquals(360 - 3 * Ring.GAP, drawn(Ring.arcs(new double[] { 0.3333, 0.3333, 0.3333 })), 0.01);
        assertEquals(360 - 2 * Ring.GAP, drawn(Ring.arcs(new double[] { 0.7, 0.4 })), 0.01);
    }
}
