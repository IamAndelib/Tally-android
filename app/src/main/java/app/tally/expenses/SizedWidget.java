package app.tally.expenses;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.Build;
import android.os.Bundle;
import android.util.ArrayMap;
import android.util.Log;
import android.util.SizeF;
import android.util.TypedValue;
import android.widget.RemoteViews;

import java.util.ArrayList;

/** A home-screen widget drawn for its size ({@link WidgetFit}) from the data the page sent ({@link Widgets}). */
abstract class SizedWidget extends AppWidgetProvider {
    /** The widget at a size (dp; 0 = unknown). */
    abstract RemoteViews at(Context ctx, int id, float w, float h, Widgets.Pics pics);

    final void draw(Context ctx, AppWidgetManager m, int[] ids) {
        for (int id : ids) {
            try {
                m.updateAppWidget(id, build(ctx, m, id));
            } catch (RuntimeException e) { // refused by Android (too large for it, or for one call): the others still are
                Log.w("Tally", "widget not drawn", e);
            }
        }
    }

    /**
     * The widget for each size the home screen may show it at (Android 12+ picks among them itself), else one for its
     * landscape size and one for its portrait size (the home screen picks by its own orientation, not Tally's).
     */
    @SuppressWarnings("deprecation") // getParcelableArrayList(String): its typed form needs Android 13
    private RemoteViews build(Context ctx, AppWidgetManager m, int id) {
        Bundle o = m.getAppWidgetOptions(id);
        Widgets.Pics pics = new Widgets.Pics(ctx);
        if (Build.VERSION.SDK_INT >= 31) {
            ArrayList<SizeF> sizes = o.getParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES);
            if (sizes != null && !sizes.isEmpty() && sizes.size() <= 16) {
                ArrayMap<SizeF, RemoteViews> each = new ArrayMap<>();
                for (SizeF s : sizes) each.put(s, at(ctx, id, s.getWidth(), s.getHeight(), pics));
                return new RemoteViews(each);
            }
        }
        return new RemoteViews(
                at(ctx, id, o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH), o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT), pics),
                at(ctx, id, o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH), o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT), pics));
    }

    /** Nothing to show yet: no accounts, or Tally not opened since the update. */
    static RemoteViews openTally(Context ctx) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_open);
        v.setTextViewText(R.id.w_open, ctx.getString(R.string.w_open));
        v.setOnClickPendingIntent(R.id.w_root, Widgets.open(ctx, null));
        return v;
    }

    static void size(RemoteViews v, int id, float dp) {
        v.setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_DIP, dp);
    }

    /**
     * Widget added, or the home screen's update after a reboot. Also re-arms the reminders and the backup: on phones
     * that hold back BOOT_COMPLETED (e.g. without "Autostart"), this can be the first chance to after a restart.
     */
    @Override
    public void onUpdate(Context ctx, AppWidgetManager m, int[] ids) {
        draw(ctx, m, ids);
        Widgets.midnight(ctx);
        ReminderReceiver.schedule(ctx);
        BackupReceiver.schedule(ctx);
    }

    /** Resized: what it shows is fitted to the new size. */
    @Override
    public void onAppWidgetOptionsChanged(Context ctx, AppWidgetManager m, int id, Bundle options) {
        draw(ctx, m, new int[] { id });
    }

    @Override
    public void onDeleted(Context ctx, int[] ids) {
        Widgets.forget(ctx, ids);
    }

    /** The last one of its kind went. */
    @Override
    public void onDisabled(Context ctx) {
        Widgets.midnight(ctx);
    }
}
