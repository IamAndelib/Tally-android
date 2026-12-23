package app.tally.expenses;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONObject;

/**
 * The balance widget: one picked account's balance or the total, what was spent today and a + that opens
 * {@link QuickAddActivity}. The name opens the list to pick from, the rest opens Tally. Too small for both it is the + alone;
 * {@link PlusWidget} is the same widget, starting there. Never rename or move this class:
 * Android would take the widgets people have placed off their home screens.
 */
public class TallyWidget extends SizedWidget {
    static final String A_TICK = "app.tally.expenses.WIDGET_TICK";
    /** The layouts' text sizes (sp), and the room beside the figure (dp): the edges and the +. */
    private static final float T_TITLE = 12, T_TITLE_TALL = 14, T_BALANCE = 22, T_SPENT = 13;
    private static final int EDGES = 30, PLUS = 64;
    /** The name's tap at least, and its arrow with the space before it. */
    private static final int NAME = 72, ARROW = 18;

    @Override
    public void onReceive(Context ctx, Intent in) {
        super.onReceive(ctx, in);
        String a = in.getAction();
        if (A_TICK.equals(a) || Intent.ACTION_TIME_CHANGED.equals(a) || Intent.ACTION_TIMEZONE_CHANGED.equals(a)) {
            Widgets.refresh(ctx);
        }
    }

    @Override
    public void onRestored(Context ctx, int[] from, int[] to) {
        Widgets.moveAccounts(ctx, from, to);
    }

    /** Whether it is the + alone where the home screen doesn't say its size. */
    boolean startsAsPlus() {
        return false;
    }

    /**
     * With the screen on its side a widget is wider and lower: its upright size decides, so it stays what it is. Only a
     * size with no room for both (a foldable's other screen) is the + even so: the balance never stands without it.
     */
    private boolean plusAlone(Context ctx, int id, float w, float h) {
        Bundle o = AppWidgetManager.getInstance(ctx).getAppWidgetOptions(id);
        int upW = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH), upH = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
        if (upW <= 0 && w <= 0) return startsAsPlus();
        int screen = ctx.getResources().getConfiguration().smallestScreenWidthDp;
        return upW > 0 && WidgetFit.plusAlone(upW, upH > 0 ? upH : h, screen) || w > 0 && WidgetFit.plusAlone(w, h, screen);
    }

    /** It needs nothing of the notebook. */
    private static RemoteViews plus(Context ctx) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_plus);
        v.setContentDescription(R.id.w_root, ctx.getString(R.string.w_add));
        v.setOnClickPendingIntent(R.id.w_root, Widgets.add(ctx));
        return v;
    }

    @Override
    RemoteViews at(Context ctx, int id, float w, float h, Widgets.Pics pics) {
        if (plusAlone(ctx, id, w, h)) return plus(ctx);
        JSONObject d = Widgets.data(ctx);
        if (!d.has("balance")) return openTally(ctx);
        JSONObject acc = Widgets.account(ctx, d, id);
        boolean ready = Widgets.ready(d); // else data of 1.5.11: the total, with nothing to pick from
        String name = acc != null ? acc.optString("name") : ctx.getString(ready ? R.string.w_total : R.string.w_label);
        String figure = acc != null ? acc.optString("bal") : d.optString("balance"), spent = Widgets.spent(d, acc != null ? acc : d);

        float title = Widgets.dp(ctx, T_TITLE), bal = Widgets.dp(ctx, T_BALANCE), sp = Widgets.dp(ctx, T_SPENT);
        WidgetFit.Balance f = WidgetFit.balance(w, h, title, bal, sp, acc != null);
        RemoteViews v = new RemoteViews(ctx.getPackageName(), f.tall ? R.layout.widget_tally_tall : R.layout.widget_tally);

        float room = w <= 0 ? 0 : w - EDGES - (f.tall ? 0 : PLUS), size = Math.min(f.most, f.size(bal, T_BALANCE));
        v.setTextViewText(R.id.w_balance, figure);
        v.setContentDescription(R.id.w_balance, Widgets.said(acc != null ? acc : d));
        size(v, R.id.w_balance, WidgetFit.line(size, Widgets.width(figure, size, true), room));

        v.setViewVisibility(R.id.w_name, f.name ? View.VISIBLE : View.GONE);
        v.setTextViewText(R.id.w_title, name);
        size(v, R.id.w_title, f.tall ? f.size(Widgets.dp(ctx, T_TITLE_TALL), T_TITLE_TALL) : f.size(title, T_TITLE));
        v.setViewVisibility(R.id.w_down, ready ? View.VISIBLE : View.GONE);
        v.setContentDescription(R.id.w_name, ready ? name + ", " + ctx.getString(R.string.w_pick) : name);
        v.setOnClickPendingIntent(R.id.w_name, ready ? Widgets.pick(ctx, id) : Widgets.open(ctx, null));
        if (!f.tall) {
            float px = ctx.getResources().getDisplayMetrics().density, ts = f.size(title, T_TITLE);
            /* the arrow beside a short name too, the rest of the tap's width after it */
            float after = Math.max(0, NAME - Widgets.width(name, ts, false) - (ready ? ARROW : 0));
            v.setViewPadding(R.id.w_name, 0, 0, Math.round(after * px), 0);
            /* the name's tap reaches up to the edge; as much is held free under the lines */
            v.setViewVisibility(R.id.w_under, f.name ? View.VISIBLE : View.GONE);
        }
        if (f.tall) {
            Bitmap icon = acc == null ? null : pics.icon(acc.optString("icon"));
            if (icon != null) v.setImageViewBitmap(R.id.w_icon, icon);
            else v.setImageViewResource(R.id.w_icon, R.drawable.ic_w_total);
        }

        v.setViewVisibility(R.id.w_spent_row, f.spent ? View.VISIBLE : f.tall ? View.INVISIBLE : View.GONE);
        /* the tall one's row keeps its width for the +, but not two empty lines' height */
        v.setViewVisibility(R.id.w_spent_label, f.spent ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.w_spent, f.spent ? View.VISIBLE : View.GONE);
        // the labels in the app's language: the layout's own would follow the home screen's (no per-app language)
        v.setTextViewText(R.id.w_spent_label, ctx.getString(R.string.w_spent));
        v.setTextViewText(R.id.w_spent, spent);
        float ss = f.size(sp, T_SPENT);
        size(v, R.id.w_spent_label, ss);
        v.setInt(R.id.w_spent_label, "setMaxLines", f.wrap ? 2 : 1);
        size(v, R.id.w_spent, WidgetFit.line(ss, Widgets.width(spent, ss, true), f.tall && w > 0 ? room - PLUS : room));

        v.setContentDescription(R.id.w_add, ctx.getString(R.string.w_add));
        v.setOnClickPendingIntent(R.id.w_add, Widgets.add(ctx));
        v.setOnClickPendingIntent(R.id.w_root, Widgets.open(ctx, null));
        return v;
    }
}
