package app.tally.expenses;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.graphics.Bitmap;
import android.os.Bundle;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.TextView;

import org.json.JSONObject;

/** The balance widget's name was tapped: a small list over the home screen, the total and each open account, for that widget. */
public class WidgetPickActivity extends Activity {
    private int id;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        id = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        setContentView(R.layout.widget_pick);
        ViewGroup list = findViewById(R.id.wp_list);
        JSONObject d = Widgets.data(this), now = Widgets.account(this, d, id);
        Widgets.Pics pics = new Widgets.Pics(this);
        row(list, null, getString(R.string.w_total), null, now == null);
        for (JSONObject a : Widgets.list(d, "accs", Integer.MAX_VALUE)) {
            String acc = a.optString("id");
            row(list, acc, a.optString("name"), pics.icon(a.optString("icon")), now != null && acc.equals(now.optString("id")));
        }
    }

    private void row(ViewGroup list, String account, String name, Bitmap icon, boolean on) {
        View v = LayoutInflater.from(this).inflate(R.layout.widget_pick_row, list, false);
        ((TextView) v.findViewById(R.id.wp_name)).setText(name);
        ImageView i = v.findViewById(R.id.wp_icon);
        if (icon != null) i.setImageBitmap(icon);
        else i.setImageResource(R.drawable.ic_w_total);
        v.setSelected(on); // TalkBack says so, and the row's colours follow it
        v.findViewById(R.id.wp_check).setVisibility(on ? View.VISIBLE : View.GONE);
        v.setOnClickListener(x -> {
            Widgets.choose(this, id, account);
            Widgets.refresh(this);
            finish();
        });
        list.addView(v);
    }
}
