package app.tally.expenses;

import android.content.Context;

/** {@link TallyWidget} starting as its + in one cell; made wider, it shows the balance. */
public class PlusWidget extends TallyWidget {
    @Override
    boolean startsAsPlus() {
        return true;
    }

    @Override
    public void onRestored(Context ctx, int[] from, int[] to) {
        Widgets.movePlus(ctx, from, to);
    }
}
