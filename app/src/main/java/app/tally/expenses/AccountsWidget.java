package app.tally.expenses;

import android.content.Context;
import android.graphics.Bitmap;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONObject;

/** The open accounts in Home's order with their balances, as many as fit, and the total under them; a tap opens the account. */
public class AccountsWidget extends SizedWidget {
    private static final float T_TEXT = 15, T_SMALL = 12;
    /** The room beside the texts (dp): the edges, the emblem and the space after it; and the least a name needs at the normal text size. */
    private static final int EDGES = 32, EMBLEM = 48, NAME = 72;

    @Override
    RemoteViews at(Context ctx, int id, float w, float h, Widgets.Pics pics) {
        JSONObject d = Widgets.data(ctx);
        JSONObject[] accs = Widgets.list(d, "accs", Integer.MAX_VALUE);
        if (accs.length == 0) return openTally(ctx);
        if (w <= 0) w = 250; // not said: the widget's own (res/xml)
        if (h <= 0) h = 110;
        float text = Widgets.dp(ctx, T_TEXT), small = Widgets.dp(ctx, T_SMALL), widest = 0;
        for (JSONObject a : accs) widest = Math.max(widest, Widgets.width(a.optString("bal"), text, true));
        float room = w - EDGES - EMBLEM;
        WidgetFit.Rows f = WidgetFit.accounts(w, h, text, small, accs.length, widest + NAME * text / T_TEXT <= room);

        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_accounts);
        v.removeAllViews(R.id.wa_rows);
        for (int i = 0; i < f.rows; i++) {
            JSONObject a = accs[i];
            RemoteViews row = new RemoteViews(ctx.getPackageName(), f.stacked ? R.layout.widget_account_stacked : R.layout.widget_account);
            Bitmap icon = pics.icon(a.optString("icon"));
            if (icon != null) row.setImageViewBitmap(R.id.wa_icon, icon);
            else row.setImageViewResource(R.id.wa_icon, R.drawable.ic_w_total);
            row.setTextViewText(R.id.wa_name, a.optString("name"));
            size(row, R.id.wa_name, f.stacked ? small : text);
            figure(row, R.id.wa_bal, a.optString("bal"), text, room);
            row.setContentDescription(R.id.wa_row, a.optString("name") + ", " + said(a, "bal"));
            row.setOnClickPendingIntent(R.id.wa_row, Widgets.open(ctx, "acc:" + a.optString("id")));
            v.addView(R.id.wa_rows, row);
        }
        v.setViewVisibility(R.id.wa_more, f.more > 0 ? View.VISIBLE : View.GONE);
        v.setTextViewText(R.id.wa_more, ctx.getString(R.string.n_line_more, String.format(Lang.fmt(ctx), "%d", f.more)));
        size(v, R.id.wa_more, small);

        String total = ctx.getString(R.string.w_total);
        int shown = f.total ? View.VISIBLE : View.GONE;
        v.setViewVisibility(R.id.wa_line, shown);
        v.setViewVisibility(R.id.wa_total, shown);
        v.setTextViewText(R.id.wa_total_name, total);
        size(v, R.id.wa_total_name, text);
        figure(v, R.id.wa_total_bal, d.optString("balance"), text, w - EDGES - NAME);
        v.setContentDescription(R.id.wa_total, total + ", " + said(d, "balance"));
        v.setOnClickPendingIntent(R.id.w_root, Widgets.open(ctx, null));
        return v;
    }

    private static String said(JSONObject o, String figure) {
        String s = Widgets.said(o);
        return s != null ? s : o.optString(figure);
    }

    private static void figure(RemoteViews v, int id, String s, float size, float room) {
        v.setTextViewText(id, s);
        size(v, id, WidgetFit.line(size, Widgets.width(s, size, true), room));
    }
}
