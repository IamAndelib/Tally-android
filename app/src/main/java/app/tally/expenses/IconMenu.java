package app.tally.expenses;

import android.content.Context;
import android.content.Intent;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.graphics.drawable.Icon;

import java.util.Arrays;

/**
 * What holding Tally's icon offers: Spending, Received and Transfer, each opening that form as a widget's tap does
 * ({@link OpenActivity}). Set by code, not in a file, so it follows the app's own language (Android 13+) and a test
 * build's id. Android keeps it, also over a restart; set again at every start and when the language changes ({@link Lang}).
 */
final class IconMenu {
    private IconMenu() { }

    static void set(Context ctx) {
        ShortcutManager sm = ctx.getSystemService(ShortcutManager.class);
        if (sm == null) return;
        try {
            sm.setDynamicShortcuts(Arrays.asList(
                    item(ctx, 0, "out", R.string.qa_out, R.drawable.ic_s_out),
                    item(ctx, 1, "in", R.string.qa_in, R.drawable.ic_s_in),
                    item(ctx, 2, "tr", R.string.qa_tr, R.drawable.ic_s_tr)));
        } catch (RuntimeException ignored) { } // the phone isn't unlocked yet after a restart, or a maker's own quirk
    }

    private static ShortcutInfo item(Context ctx, int rank, String form, int name, int icon) {
        return new ShortcutInfo.Builder(ctx, "add-" + form)
                .setShortLabel(ctx.getString(name))
                .setRank(rank)
                .setIcon(Icon.createWithResource(ctx, icon))
                .setIntent(new Intent(ctx, OpenActivity.class).setAction(Intent.ACTION_VIEW).putExtra("open", "add:" + form))
                .build();
    }
}
