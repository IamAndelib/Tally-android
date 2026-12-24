package app.tally.expenses;

import android.content.Context;
import android.graphics.Bitmap;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONObject;

/** The first spending categories on Home, as many as fit: a tap opens the form with that one picked. */
public class QuickAddWidget extends SizedWidget {
    private static final float T_NAME = 11.5f;

    @Override
    RemoteViews at(Context ctx, int id, float w, float h, Widgets.Pics pics) {
        JSONObject[] cats = Widgets.list(Widgets.data(ctx), "cats", 12);
        if (cats.length == 0) return openTally(ctx);
        float name = nameSize(ctx);
        /* a size the home screen doesn't say: the widget's own (res/xml) */
        WidgetFit.Grid g = WidgetFit.quickAdd(w > 0 ? w : 250, h > 0 ? h : 80, name, cats.length);
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_quick);
        v.removeAllViews(R.id.w_root);
        rows(ctx, v, R.id.w_root, cats, g.rows, g.cols, g.names, w > 0 ? w : 250, "", pics);
        return v;
    }

    static float nameSize(Context ctx) {
        return Widgets.dp(ctx, T_NAME);
    }

    /** Adds rows of categories to a widget w wide; from: ":" and the account their form starts with, or nothing. */
    static void rows(Context ctx, RemoteViews v, int into, JSONObject[] cats, int rows, int cols, boolean names, float w, String from, Widgets.Pics pics) {
        int count = Math.min(cats.length, rows * cols);
        float name = names ? nameSize(ctx) : 0;
        if (name > T_NAME) {
            /* large text: rather the normal size than a name cut */
            float need = 0;
            for (int i = 0; i < count; i++) need = Math.max(need, Widgets.width(cats[i].optString("name"), name, false));
            name = Math.max(T_NAME, WidgetFit.line(name, need, (w - 2 * WidgetFit.GRID_PAD) / cols - 4));
        }
        for (int r = 0; r < rows; r++) {
            RemoteViews row = new RemoteViews(ctx.getPackageName(), R.layout.widget_quick_row);
            row.removeAllViews(R.id.wq_row);
            for (int c = 0; c < cols; c++) {
                int i = r * cols + c;
                row.addView(R.id.wq_row, i < count ? cell(ctx, cats[i], name, from, pics)
                        : new RemoteViews(ctx.getPackageName(), R.layout.widget_quick_blank));
            }
            v.addView(into, row);
        }
    }

    private static RemoteViews cell(Context ctx, JSONObject cat, float nameSize, String from, Widgets.Pics pics) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_quick_cell);
        String name = cat.optString("name");
        Bitmap icon = pics.icon(cat.optString("icon"));
        if (icon != null) v.setImageViewBitmap(R.id.wq_icon, icon);
        else v.setImageViewResource(R.id.wq_icon, R.drawable.ic_w_plus);
        v.setViewVisibility(R.id.wq_name, nameSize > 0 ? View.VISIBLE : View.GONE);
        v.setTextViewText(R.id.wq_name, name);
        size(v, R.id.wq_name, nameSize);
        v.setContentDescription(R.id.wq_cell, ctx.getString(R.string.w_add_to, name));
        v.setOnClickPendingIntent(R.id.wq_cell, Widgets.open(ctx, "add:out:" + cat.optString("id") + from));
        return v;
    }
}
