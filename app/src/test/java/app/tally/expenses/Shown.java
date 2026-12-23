package app.tally.expenses;

import static org.robolectric.Shadows.shadowOf;

import android.app.Application;
import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.RemoteViews;
import android.widget.TextView;

import org.robolectric.RuntimeEnvironment;

import java.util.ArrayList;
import java.util.List;

/** A widget as a home screen shows it: laid out at its size, what can be read on it, and what a tap starts. */
final class Shown {
    final View root;
    private final float d;

    Shown(RemoteViews v, float w, float h) {
        Context ctx = RuntimeEnvironment.getApplication();
        d = ctx.getResources().getDisplayMetrics().density;
        FrameLayout home = new FrameLayout(ctx);
        root = v.apply(ctx, home);
        home.addView(root);
        int pw = Math.round(w * d), ph = Math.round(h * d);
        home.measure(View.MeasureSpec.makeMeasureSpec(pw, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(ph, View.MeasureSpec.EXACTLY));
        home.layout(0, 0, pw, ph);
    }

    /** Every text on it, top to bottom. */
    List<String> texts() {
        List<String> out = new ArrayList<>();
        walk(root, out);
        return out;
    }

    private static void walk(View v, List<String> out) {
        if (v.getVisibility() != View.VISIBLE) return;
        if (v instanceof TextView && ((TextView) v).getText().length() > 0) out.add(((TextView) v).getText().toString());
        if (v instanceof ViewGroup) for (int i = 0; i < ((ViewGroup) v).getChildCount(); i++) walk(((ViewGroup) v).getChildAt(i), out);
    }

    View at(int id) {
        View v = root.findViewById(id);
        for (View x = v; x != null; x = x.getParent() instanceof View ? (View) x.getParent() : null)
            if (x.getVisibility() != View.VISIBLE) return null;
        return v;
    }

    /** What a tap on it (or on what holds it) starts. */
    static Intent tap(View v) {
        while (v != null && !v.hasOnClickListeners()) v = v.getParent() instanceof View ? (View) v.getParent() : null;
        if (v == null) return null;
        Application app = RuntimeEnvironment.getApplication();
        while (shadowOf(app).getNextStartedActivity() != null) { }
        v.performClick();
        Intent i = shadowOf(app).getNextStartedActivity();
        if (i != null) return i;
        List<Intent> sent = shadowOf(app).getBroadcastIntents();
        return sent.isEmpty() ? null : sent.get(sent.size() - 1);
    }

    /** The first view that shows this text. */
    View text(String s) {
        return text(root, s);
    }

    private static View text(View v, String s) {
        if (v.getVisibility() != View.VISIBLE) return null;
        if (v instanceof TextView && s.contentEquals(((TextView) v).getText())) return v;
        if (v instanceof ViewGroup)
            for (int i = 0; i < ((ViewGroup) v).getChildCount(); i++) {
                View f = text(((ViewGroup) v).getChildAt(i), s);
                if (f != null) return f;
            }
        return null;
    }

    float wide(View v) {
        return v.getWidth() / d;
    }

    float high(View v) {
        return v.getHeight() / d;
    }
}
