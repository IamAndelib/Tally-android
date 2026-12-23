package app.tally.expenses;

import android.content.Context;
import android.widget.RemoteViews;

/** One cell with a +, for the three buttons ({@link QuickAddActivity}); it needs nothing of the notebook. */
public class PlusWidget extends SizedWidget {
    @Override
    RemoteViews at(Context ctx, int id, float w, float h, Widgets.Pics pics) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_plus);
        v.setContentDescription(R.id.w_root, ctx.getString(R.string.w_add));
        v.setOnClickPendingIntent(R.id.w_root, Widgets.add(ctx));
        return v;
    }
}
