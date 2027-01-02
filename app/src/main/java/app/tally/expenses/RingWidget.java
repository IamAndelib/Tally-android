package app.tally.expenses;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.StyleSpan;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.GregorianCalendar;
import java.util.Locale;

/**
 * This month as a ring, spent or received. The large size has a switch between the two, kept for each widget, and the
 * biggest parts; the small one goes on showing what was picked there.
 */
public class RingWidget extends SizedWidget {
    static final String A_SIDE = "app.tally.expenses.WIDGET_SIDE";
    private static final float T_SUM = 18, T_MONTH = 12, T_SIDE = 12, T_PART = 13.5f;
    /** The switch's half: its edges, and the sign with the space after it. */
    private static final int HALF_PAD = 10, SIGN = 12;
    /** Beside a part's name and figure: its edges, its dot, the space between. */
    private static final int PART_PAD = 30;
    /** What a longer name needs beside its figure, in its text's size: about seven letters and the "…". */
    private static final float NAME = 4;
    /** The space between a name and the figure beside it. */
    private static final int FIG_GAP = 6;
    private static final String OUT = "out", IN = "in";

    @Override
    public void onReceive(Context ctx, Intent in) {
        super.onReceive(ctx, in);
        if (!A_SIDE.equals(in.getAction())) return;
        int id = in.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        Widgets.side(ctx, id, IN.equals(in.getStringExtra("side")) ? IN : OUT);
        AppWidgetManager m = AppWidgetManager.getInstance(ctx);
        if (m != null && id != AppWidgetManager.INVALID_APPWIDGET_ID) draw(ctx, m, new int[] { id });
    }

    /** The month's name ("2026-06"), as the phone writes it. */
    private static String month(Context ctx, String ym) {
        Locale l = Lang.fmt(ctx);
        Date first = new GregorianCalendar(Integer.parseInt(ym.substring(0, 4)), Integer.parseInt(ym.substring(5, 7)) - 1, 1).getTime();
        String s = new SimpleDateFormat("LLLL", l).format(first);
        return s.isEmpty() ? s : s.substring(0, 1).toUpperCase(l) + s.substring(1);
    }

    @Override
    public void onRestored(Context ctx, int[] from, int[] to) {
        Widgets.moveSides(ctx, from, to);
    }

    @Override
    RemoteViews at(Context ctx, int id, float w, float h, Widgets.Pics pics) {
        JSONObject d = Widgets.data(ctx);
        String side = Widgets.side(ctx, id);
        boolean in = IN.equals(side);
        JSONObject r = d.optJSONObject(side);
        if (!Widgets.ready(d) || r == null) return openTally(ctx);
        /* the month has passed since Tally was open: nothing yet in this one */
        String is = PayMonth.of(ReminderReceiver.today(), r.optInt("start", 1));
        boolean now = is.equals(r.optString("m"));
        JSONObject[] parts = now ? Widgets.list(r, "parts", 25) : new JSONObject[0];
        String sum = r.optString(now ? "sum" : "zero"), month = month(ctx, is);

        float part = Widgets.dp(ctx, T_PART);
        WidgetFit.Rings f = WidgetFit.ring(w, h, part, parts.length);
        if (f.large && part > T_PART) {
            /* large text: rather the normal size than a name cut to a letter */
            float need = 0;
            for (int i = 0; i < Math.min(WidgetFit.PARTS, parts.length); i++)
                need = Math.max(need, Widgets.width(parts[i].optString("name"), part, false) + Widgets.width(parts[i].optString("fig"), part, true));
            part = Math.max(T_PART, WidgetFit.line(part, need, w - f.ring - WidgetFit.RING_EDGES - PART_PAD));
            f = WidgetFit.ring(w, h, part, parts.length);
        }
        float room = w - f.ring - WidgetFit.RING_EDGES - PART_PAD;
        for (int i = 0; i < f.parts && !f.two; i++)
            if (room - Widgets.width(parts[i].optString("fig"), part, true) < Math.min(Widgets.width(parts[i].optString("name"), part, false), NAME * part))
                WidgetFit.two(f, h, part, parts.length);
        RemoteViews v = new RemoteViews(ctx.getPackageName(), f.large ? R.layout.widget_ring_wide : R.layout.widget_ring);

        double[] shares = new double[parts.length];
        int[] colors = new int[parts.length];
        for (int i = 0; i < parts.length; i++) {
            shares[i] = parts[i].optDouble("share", 0);
            colors[i] = color(parts[i]);
        }
        Bitmap ring = pics.ring(side, shares, colors);
        if (ring != null) v.setImageViewBitmap(R.id.w_ring, ring);
        else v.setImageViewResource(R.id.w_ring, R.drawable.widget_ring_none);
        if (f.large) v.setInt(R.id.w_ring, "setMaxWidth", Math.round(f.ring * ctx.getResources().getDisplayMetrics().density));

        /* the sum and the month inside it: in two thirds of its hole's width, and of its height */
        float hole = f.ring * (1 - 2 * Ring.THICK), st = Widgets.dp(ctx, T_SUM), mt = Widgets.dp(ctx, T_MONTH);
        float k = Math.min(1, hole * 0.66f / (WidgetFit.LINE * (st + mt)));
        st *= k;
        mt *= k;
        int shown = in ? R.id.w_sum_in : R.id.w_sum_out;
        v.setViewVisibility(R.id.w_sum_out, in ? View.GONE : View.VISIBLE);
        v.setViewVisibility(R.id.w_sum_in, in ? View.VISIBLE : View.GONE);
        v.setTextViewText(shown, sum);
        size(v, shown, WidgetFit.line(st, Widgets.width(sum, st, true), hole * 0.86f));
        v.setTextViewText(R.id.w_month, month);
        size(v, R.id.w_month, WidgetFit.line(mt, Widgets.width(month, mt, false), hole * 0.78f));

        String out = ctx.getString(R.string.w_side_out), got = ctx.getString(R.string.w_side_in);
        StringBuilder say = new StringBuilder(in ? got : out).append(", ").append(month).append(": ").append(sum);
        for (int i = 0; i < Math.min(3, parts.length); i++)
            say.append(i == 0 ? ". " : ", ").append(parts[i].optString("name")).append(' ').append(parts[i].optString("fig"));
        v.setContentDescription(R.id.w_root, say);
        v.setOnClickPendingIntent(R.id.w_root, Widgets.open(ctx, in ? "sum:in" : "sum:out"));
        if (!f.large) return v;

        /* sign and word, the word alone, or the sign alone: the most that fits its half */
        float half = (w - f.ring - WidgetFit.RING_EDGES) / 2, t = Widgets.dp(ctx, T_SIDE), need = Math.max(Widgets.width(out, t, true), Widgets.width(got, t, true));
        boolean words = need * WidgetFit.MIN * T_SIDE / t <= half - HALF_PAD, signs = !words || need * WidgetFit.MIN * T_SIDE / t <= half - HALF_PAD - SIGN;
        float ts = Math.max(WidgetFit.MIN * T_SIDE, WidgetFit.line(t, need, half - HALF_PAD - (signs ? SIGN : 0)));
        half(ctx, v, id, OUT, !in, out, words, signs, ts, R.id.w_side_out, R.id.w_side_out_sign, R.id.w_side_out_word);
        half(ctx, v, id, IN, in, got, words, signs, ts, R.id.w_side_in, R.id.w_side_in_sign, R.id.w_side_in_word);

        v.removeAllViews(R.id.w_parts);
        for (int i = 0; i < f.parts; i++) {
            RemoteViews row = new RemoteViews(ctx.getPackageName(), f.two ? R.layout.widget_ring_part_two : R.layout.widget_ring_part);
            row.setInt(R.id.wr_dot, "setColorFilter", colors[i]);
            row.setTextViewText(R.id.wr_name, parts[i].optString("name"));
            String fig = parts[i].optString("fig");
            row.setTextViewText(R.id.wr_fig, fig);
            size(row, R.id.wr_name, part);
            size(row, R.id.wr_fig, WidgetFit.line(part, Widgets.width(fig, part, true), f.two ? room + FIG_GAP : room));
            v.addView(R.id.w_parts, row);
        }
        return v;
    }

    private static void half(Context ctx, RemoteViews v, int id, String side, boolean on, String word, boolean words, boolean signs, float size, int box, int sign, int text) {
        SpannableString s = new SpannableString(word);
        if (on) s.setSpan(new StyleSpan(Typeface.BOLD), 0, s.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        v.setTextViewText(text, s);
        v.setViewVisibility(text, words ? View.VISIBLE : View.GONE);
        v.setViewVisibility(sign, signs ? View.VISIBLE : View.GONE);
        size(v, sign, words ? size : size * 1.3f);
        size(v, text, size);
        v.setInt(box, "setBackgroundResource", on ? R.drawable.widget_side_on : 0);
        v.setContentDescription(box, on ? ctx.getString(R.string.w_selected, word) : word);
        v.setOnClickPendingIntent(box, Widgets.side(ctx, RingWidget.class, id, side));
    }

    private static int color(JSONObject part) {
        try {
            return Color.parseColor(part.optString("c"));
        } catch (IllegalArgumentException e) {
            return 0xff7a8190;
        }
    }
}
