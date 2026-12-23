package app.tally.expenses;

/** The slices of a ring, for {@link RingWidget}. Plain arithmetic. */
final class Ring {
    /** Between two slices, and the smallest slice drawn, in degrees. */
    static final float GAP = 2.5f, TINY = 1.6f;
    /** How thick it is, of its whole width. */
    static final float THICK = 0.115f;

    private Ring() { }

    /** Each share's slice as {start, sweep} in degrees, clockwise from the top; together with their gaps the whole circle. */
    static float[][] arcs(double[] shares) {
        double sum = 0;
        for (double s : shares) sum += Math.max(0, s);
        if (sum <= 0) return new float[0][];
        int n = shares.length;
        if (n == 1) return new float[][] { { 0, 360 } };
        /* what is too small to be seen gets the smallest slice, which the others make room for in their proportion */
        double left = 360, rest = sum;
        double[] slot = new double[n];
        boolean more = true;
        while (more) {
            more = false;
            for (int i = 0; i < n; i++)
                if (slot[i] == 0 && Math.max(0, shares[i]) / rest * left < GAP + TINY) {
                    slot[i] = GAP + TINY;
                    left -= slot[i];
                    rest -= Math.max(0, shares[i]);
                    more = true;
                    break; // the others' room changed
                }
        }
        float[][] out = new float[n][];
        double at = 0;
        for (int i = 0; i < n; i++) {
            double w = slot[i] > 0 ? slot[i] : shares[i] / rest * left;
            out[i] = new float[] { (float) at, (float) (w - GAP) };
            at += w;
        }
        return out;
    }
}
