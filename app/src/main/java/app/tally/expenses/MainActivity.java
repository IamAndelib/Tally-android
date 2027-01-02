package app.tally.expenses;

import android.annotation.SuppressLint;
import android.annotation.TargetApi;
import android.app.Activity;
import android.app.AlarmManager;
import android.app.KeyguardManager;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.drawable.GradientDrawable;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.media.AudioAttributes;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.provider.Settings;
import android.text.format.DateFormat;
import android.view.View;
import android.view.ViewTreeObserver;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewAssetLoader;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Locale;

public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    /** Save dialogs use SAVE_FILE + 0…SAVE_SLOTS-1: each request's waiting file goes with its own code. */
    private static final int SAVE_FILE = 1000, SAVE_SLOTS = 100;
    private static int saveSlot;
    private static final int PICK_FOLDER = 4;
    private static final int PICK_RESTORE = 5;
    private static final int NOTIF_REQ = 3;
    /** Android 10's "confirm your screen lock" screen (App lock), answered in onActivityResult. */
    private static final int CONFIRM_REQ = 6;
    /** Set while the activity is in the background (the WebView pauses once the page has saved what it must). */
    private boolean paused;
    /** The notification prompt came from a Settings "Allow" button: refused for good, it opens the settings page. */
    private boolean notifFromButton;
    /** Android's notification prompt is up (its answer not back yet). */
    private boolean asking;

    private WebView web;
    /** Holds the WebView; padded for the system bars and keyboard, since Android 15 draws apps edge to edge. */
    private FrameLayout root;
    /** True once the page has installed its window.tally* hooks (Android.ready); calls made before wait in queued. */
    private boolean pageUp;
    private final ArrayList<String> queued = new ArrayList<>();
    /** False while the launch screen (the logo) is up: until the page calls Android.ready(), or 3 s at most. */
    private boolean ready;
    /** The page's surface colour from setBars, applied to root once the page is showing (so the logo stays until then). */
    private Integer pageColor;
    /**
     * Whether the page is dark (setBars): Tally's own theme, which may differ from the phone's night mode. The lock screen
     * and the error message take their colours from it (themed()); null until the page has said, then the phone's.
     */
    private Boolean pageDark;
    private final Handler handler = new Handler(Looper.getMainLooper());
    /** For answers from other threads (deliver), whichever activity is on screen then. */
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    /** What the permission prompts remember (the notification prompt asked once, the first-open dialog shown). */
    private static final String PERMS_PREFS = "tally_perms";
    /** History search's recent searches: this phone only, left out of Android's backup and device transfer. */
    private static final String RECENT_PREFS = "tally_recent";
    /** Renderer losses (onRenderProcessGone) in the minute since goneSince; static, since each loss recreates this. */
    private static long goneSince;
    private static int goneCount;
    /** The icon's menu was set since Tally started (IconMenu). */
    private static boolean menuSet;
    /** Between onStart and onStop; relaunch: the renderer went while out of sight, so the page restarts on return. */
    private boolean started, relaunch;
    /**
     * The activity on screen: background threads answer the page through it (deliver), not through one recreated
     * meanwhile. Answers that find none, or a page that went away, wait in orphans for the next one.
     */
    private static MainActivity live;
    private static final ArrayList<String> orphans = new ArrayList<>();

    /*
     * App lock (docs/specs/app-lock.md, AppLock.java). While locked, the lock screen (lockView) lies over the page, which
     * stays hidden from sight and TalkBack, and what the widget, quick add or a reminder asked to open waits in held (the last tap only).
     * unlockedOnce, leftAt, ownTrip and held are static, so a recreate (renderer lost, a language change) neither locks
     * again nor loses what waits; a new process always locks. leftAt: when Tally left the screen, -1 while it is in use.
     * ownTrip: Tally opened one of its own screens (a picker, a settings page), so coming back from it within
     * AppLock.OWN_TRIP_MS doesn't lock.
     */
    private static boolean unlockedOnce, ownTrip;
    private static long leftAt = -1;
    private boolean locked, authing, autoPrompt;
    /** What Android's prompt is confirming. */
    private static final int UNLOCK = 0, TURN_ON = 1, TURN_OFF = 2;
    private int authFor;
    private CancellationSignal authCancel;
    private View lockView;
    /** The lock screen's texts and button, coloured again when the page's theme arrives or changes (paintLock). */
    private TextView lockTitle, lockSub;
    private Button lockBtn;
    private static String held;

    /**
     * Hide after (Settings, Privacy): when balances that show as Tally is left become dots again (elapsed-realtime ms;
     * 0: nothing waits), from when it was left (pausedAt).
     */
    private long hideAt, pausedAt;
    /** A balance shows, or did since Tally was last opened, while Hide balances is on (Bridge.balancesShow). */
    private boolean showing;

    /**
     * How the widget, its quick add and reminders open the app: dressed like the launcher's own intent (MAIN +
     * LAUNCHER), because Android only resumes an already-running app from its last screen for such intents, and shows
     * the splash again for anything else. CLEAR_TOP + SINGLE_TOP still hand {@code open} to onNewIntent.
     */
    static Intent openIntent(Context ctx, String open) {
        Intent i = new Intent(ctx, MainActivity.class)
                .setAction(Intent.ACTION_MAIN)
                .addCategory(Intent.CATEGORY_LAUNCHER)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        // only when there is something to open: a plain tap on the widget must not close a save dialog or a
        // settings page left open on top of Tally
        if (open != null) i.putExtra("open", open).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return i;
    }

    /**
     * Whether another Tally is open already. In the same task: opened from App info or a store, with a screen of its own
     * on top (Restore's file picker), an older Android answers the launcher's tap with a second copy. In a task of its
     * own: another app, or a phone's "open in a new window", asked for one. Each would hold a notebook of its own, and
     * the one used last would save over the other's entries.
     */
    private boolean alreadyOpen(boolean fresh) {
        return live != null && !live.isFinishing() && !live.isDestroyed()
                && (fresh || live.getTaskId() != getTaskId()); // a recreate stays in its task
    }

    /**
     * This launch gives way to the Tally already open. From a task of its own, that one is opened as the launcher does
     * it, with what this one was asked to open; closed first, or Android would hand the intent back to this one.
     */
    private void giveWay(boolean fresh) {
        if (live.getTaskId() == getTaskId()) {
            finish();
            return;
        }
        boolean asked = fresh && (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0;
        boolean trip = ownTrip;
        finishAndRemoveTask();
        startActivity(openIntent(this, asked ? openExtra(getIntent()) : null));
        ownTrip = trip; // opening the other one is no trip of Tally's own: it locks as after any absence
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // the open one sits in the task of the app that started it: Android can't bring that one forward for a launch
        // (giveWay would open one after another), so it closes and this one is the Tally
        if (live != null && live.getTaskId() != getTaskId() && !live.isTaskRoot()) live.finish();
        if (alreadyOpen(savedInstanceState == null)) {
            giveWay(savedInstanceState == null);
            return;
        }
        live = this;
        // answers that arrived while the activity was being recreated; a fresh launch (Tally was closed) drops them
        if (savedInstanceState != null) queued.addAll(orphans);
        else held = null; // a new launch: nothing from a closed Tally waits behind the lock
        orphans.clear();
        dropOldSaves();
        try {
            web = new WebView(this);
        } catch (RuntimeException e) { // Android System WebView missing, disabled or being updated
            showMessage(R.string.no_webview);
            return;
        }
        root = new FrameLayout(this);
        root.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(root);
        secureWindow();
        if (!tripExcused()) checkLock(); // a recreate while one of Tally's own screens is open (a language change)
        // launch screen: the window background (Android 10-11) or the system splash (12+) shows the logo until the
        // page has drawn; the WebView is hidden until then and never shows its default white
        web.setBackgroundColor(getColor(R.color.surface));
        web.setVisibility(View.INVISIBLE);
        if (Build.VERSION.SDK_INT >= 31) {
            final View content = findViewById(android.R.id.content);
            content.getViewTreeObserver().addOnPreDrawListener(new ViewTreeObserver.OnPreDrawListener() {
                @Override
                public boolean onPreDraw() {
                    if (!ready) return false;
                    content.getViewTreeObserver().removeOnPreDrawListener(this);
                    return true;
                }
            });
        }
        handler.postDelayed(this::showPage, 3000);
        if (Build.VERSION.SDK_INT >= 30) {
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                android.graphics.Insets ime = insets.getInsets(WindowInsets.Type.ime());
                v.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, ime.bottom));
                return WindowInsets.CONSUMED;
            });
        }

        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        // hardening: the page is only ever the app's own assets; files are read and written by the shell (Restore,
        // backups), never by the WebView, which gets no file/content access, no location and no mixed content
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setGeolocationEnabled(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        // the page follows the phone's text size itself (fontScale(), capped so layouts hold), not the WebView's
        // text zoom, which would scale text past what the layout was made for
        s.setTextZoom(100);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }

            /**
             * The WebView's renderer crashed or was killed for memory (low-RAM phones, WebView updates). Unhandled, it
             * takes the whole app down; instead the page starts afresh (everything is saved as it happens). The third
             * time within a minute it stays down with a message: a page that stops as it loads would restart forever.
             */
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                if (view != web) return true;
                root.removeView(web);
                web.destroy();
                web = null;
                pageUp = false;
                orphans.addAll(queued); // answers the page hadn't taken yet go to the next one
                queued.clear();
                // a crash, or a loss on screen, counts; a renderer Android ended for memory while Tally was out of
                // sight is restarted when it comes back (restarting it at once would be ended again, and counted)
                if (detail.didCrash() || started) {
                    long now = SystemClock.elapsedRealtime();
                    if (now - goneSince > 60_000) {
                        goneSince = now;
                        goneCount = 0;
                    }
                    if (++goneCount >= 3) {
                        showMessage(R.string.page_stopped);
                        return true;
                    }
                }
                if (started) recreate();
                else relaunch = true;
                return true;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                String scheme = u.getScheme() == null ? "" : u.getScheme().toLowerCase(Locale.ROOT);
                // only the app's own https assets stay in the WebView (WebViewAssetLoader serves nothing over http)
                if ("https".equals(scheme) && HOST.equals(u.getHost())) return false;
                // web links (the About footer) open in the browser; anything else (intent:, content:, file:…) is dropped
                if ("https".equals(scheme) || "http".equals(scheme)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE));
                    } catch (ActivityNotFoundException | SecurityException ignored) { }
                }
                return true;
            }
        });

        web.addJavascriptInterface(new Bridge(), "Android");
        ReminderReceiver.channels(this); // listed in Android's settings from the start, one per kind of reminder
        Lang.syncIfChanged(this); // the language changed while Tally wasn't running: notices and widget follow

        // only a fresh launch opens a form: relaunched from Recents (or recreated), the task's old intent would
        // reopen the quick-add form or payment sheet it once asked for
        if (savedInstanceState == null && (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) {
            open(openExtra(getIntent()));
        }
        // after the process was killed the WebView can come back empty: load the page whenever restoring fails
        if (savedInstanceState == null || web.restoreState(savedInstanceState) == null) {
            web.loadUrl("https://" + HOST + "/assets/index.html");
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        pushTheme();
    }

    @Override
    protected void onResume() {
        super.onResume();
        paused = false;
        // a screen Tally opened that came and went without Tally leaving the screen (a permission prompt, a popup):
        // no trip to excuse a later lock (onStart, which reads it, runs before this)
        ownTrip = false;
        if (web == null) return; // renderer gone: being recreated
        web.resumeTimers();
        web.onResume();
        hideDue();
        hideAt = 0; // in use: nothing waits any more
        pushTheme();
        web.evaluateJavascript("window.tallyResume&&window.tallyResume()", null);
        // Android's prompt opens by itself once per lock (Unlock opens it again after a cancel)
        if (locked && autoPrompt && !authing) {
            autoPrompt = false;
            handler.post(() -> {
                if (locked && !isFinishing()) confirm(UNLOCK);
            });
        }
    }

    /**
     * In the background the page does nothing, so its timers and rendering stop (battery). First the page hands over
     * any data still waiting for the backup (tallyPause → mirrorNow), then the WebView pauses, unless the app came
     * back in the meantime.
     */
    @Override
    protected void onPause() {
        super.onPause();
        paused = true;
        pausedAt = SystemClock.elapsedRealtime();
        if (web == null) return;
        web.evaluateJavascript("window.tallyPause&&window.tallyPause()", v -> {
            if (paused && !isDestroyed() && web != null) {
                web.onPause();
                if (live == this) web.pauseTimers(); // every page's: not those of a newer Tally already on the screen
            }
        });
    }

    @Override
    protected void onStart() {
        super.onStart();
        started = true;
        secureWindow(); // the phone's screen lock may have been removed or set meanwhile
        if (!tripExcused()) checkLock();
        hideDue(); // here, before anything is seen
        ownTrip = false;
        // back in use: a later recreate (renderer lost) must not count the time since this trip as time away; while
        // the switch's prompt is still up, authDone needs it
        if (!locked && !authing) leftAt = -1;
        if (relaunch) {
            relaunch = false;
            recreate();
        }
    }

    @Override
    protected void onStop() {
        super.onStop();
        started = false;
        // a rotation isn't leaving Tally, nor is an old screen that stops once a newer Tally is open
        if (live == this && !isChangingConfigurations() && !locked) {
            leftAt = SystemClock.elapsedRealtime();
            // the Lock Tally switch's prompt took the screen (Android 10's confirm screen): a trip of Tally's own,
            // so a quick one doesn't lock, but leaving it waiting for an hour does (authDone)
            if (authing) ownTrip = true;
        }
    }

    /** The answer to Android's notification prompt: the page re-checks (Settings' card, the first-open dialog). */
    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode != NOTIF_REQ) return;
        asking = false;
        // empty: the request was interrupted (a second one while the prompt was up), not refused
        if (results.length == 0) return;
        boolean granted = results[0] == PackageManager.PERMISSION_GRANTED;
        boolean fromButton = notifFromButton;
        notifFromButton = false;
        // asked from Settings' button and Android didn't show its prompt (denied for good): open the settings page
        if (!granted && fromButton && Build.VERSION.SDK_INT >= 33
                && !shouldShowRequestPermissionRationale("android.permission.POST_NOTIFICATIONS")) {
            openNotifSettings();
        }
        perms();
    }

    private void perms() {
        if (web != null && !isDestroyed()) web.evaluateJavascript("window.tallyPerms&&window.tallyPerms()", null);
    }

    /** Android 13+: shows the system prompt; true if it was asked (the answer then arrives in onRequestPermissionsResult). */
    private boolean askNotifPermission() {
        if (Build.VERSION.SDK_INT < 33
                || checkSelfPermission("android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        if (asking) return true; // its prompt is already up: one Allow, one prompt
        asking = true;
        getSharedPreferences(PERMS_PREFS, MODE_PRIVATE).edit().putBoolean("notif", true).apply();
        requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, NOTIF_REQ);
        return true;
    }

    /** Android 13+'s prompt can still show: never asked on this install, or refused only once so far. */
    private boolean canPromptNotif() {
        return Build.VERSION.SDK_INT >= 33
                && (!getSharedPreferences(PERMS_PREFS, MODE_PRIVATE).getBoolean("notif", false)
                    || shouldShowRequestPermissionRationale("android.permission.POST_NOTIFICATIONS"));
    }

    private void openNotifSettings() {
        Uri pkg = Uri.parse("package:" + getPackageName());
        Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
        try { startActivity(i); }
        catch (ActivityNotFoundException | SecurityException e) {
            try { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)); }
            catch (ActivityNotFoundException | SecurityException ignored) { }
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        // should this ever come before onStart, lock first: the form it asks for waits behind the lock (open) instead
        // of opening in the hidden page
        if (!started && !tripExcused()) checkLock();
        hideDue(); // and hide first: an account tapped on a widget shows its own balance
        open(openExtra(intent));
    }

    /** The "open" extra, or null; another app's intent carrying an unknown Parcelable must not crash Tally here. */
    private static String openExtra(Intent i) {
        try {
            return i == null ? null : i.getStringExtra("open");
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** "loan:<id>[:pay|:due]", "add:out", "check"… from the widget or a reminder: handed to the page (window.tallyOpen). */
    private void open(String what) {
        if (what == null) {
            held = null; // Tally itself was asked for: not what an earlier tap wanted behind the lock
            return;
        }
        String js = "window.tallyOpen&&window.tallyOpen(" + JSONObject.quote(what) + ")";
        if (locked) held = js; // opened once unlocked: a form behind the lock screen would take the keyboard
        else callPage(js);
    }

    /**
     * Runs a window.tally* call in the page, or keeps it until the page is up. After Android reclaimed Tally's memory
     * while a picker was open, the answer arrives while the page is still loading and would otherwise be lost.
     */
    private void callPage(String js) {
        if (pageUp && web != null && !isDestroyed()) web.evaluateJavascript(js, null);
        else queued.add(js);
    }

    /**
     * A message instead of the page (no WebView, or a page that keeps stopping), on the page's colour and with Try
     * again (the launcher icon only brings this same screen back); it ends the launch screen.
     */
    private void showMessage(int text) {
        ready = true;
        int pad = Math.round(24 * getResources().getDisplayMetrics().density);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(android.view.Gravity.CENTER);
        box.setPadding(pad, pad, pad, pad);
        box.setBackgroundColor(pageColor != null ? pageColor : getColor(R.color.surface));
        Context t = themed();
        TextView msg = new TextView(this);
        msg.setText(text);
        msg.setGravity(android.view.Gravity.CENTER);
        msg.setTextSize(16);
        msg.setTextColor(t.getColor(R.color.w_on));
        box.addView(msg);
        Button again = new Button(this);
        again.setText(R.string.try_again);
        pill(again, t);
        again.setOnClickListener(v -> {
            goneCount = 0;
            recreate();
        });
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.topMargin = pad;
        box.addView(again, lp);
        setContentView(box);
    }

    /**
     * Hands a window.tally* call to the page of the activity on screen, from any thread: a background thread's answer
     * then reaches the page even if the activity was recreated meanwhile (renderer lost, text size changed).
     */
    static void deliver(String js) {
        MAIN.post(() -> {
            MainActivity a = live;
            if (a != null && !a.isDestroyed()) a.callPage(js);
            else orphans.add(js);
        });
    }

    /** Exports whose save dialog never answered (the whole notebook, waiting in plain text): gone after a day. */
    private void dropOldSaves() {
        File[] old = getCacheDir().listFiles((dir, name) -> name.startsWith("pending-save"));
        if (old == null) return;
        long day = System.currentTimeMillis() - 24L * 60 * 60 * 1000;
        for (File f : old) if (f.lastModified() < day) f.delete();
    }

    /** Ends the launch screen: called by the page (Android.ready) once it has rendered, or by the 3 s fallback. */
    private void showPage() {
        if (ready || isDestroyed() || web == null) return;
        ready = true;
        if (pageColor != null) root.setBackgroundColor(pageColor);
        if (!locked) web.setVisibility(View.VISIBLE);
    }

    /** Re-sends the phone's light/dark mode and wallpaper palette to the page. */
    private void pushTheme() {
        if (web != null) web.evaluateJavascript("window.tallyTheme&&window.tallyTheme(" + colorsJson() + ")", null);
    }

    /**
     * Light/dark mode plus, on Android 12+, the Material You tonal palettes
     * (accent1-3, neutral1-2), each ordered from tone 100 (white) down to tone 0 (black).
     */
    private String colorsJson() {
        boolean dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        StringBuilder sb = new StringBuilder("{\"dark\":").append(dark);
        if (Build.VERSION.SDK_INT >= 31) {
            String[] names = {"a1", "a2", "a3", "n1", "n2"};
            int[][] ids = {
                {android.R.color.system_accent1_0, android.R.color.system_accent1_10, android.R.color.system_accent1_50,
                 android.R.color.system_accent1_100, android.R.color.system_accent1_200, android.R.color.system_accent1_300,
                 android.R.color.system_accent1_400, android.R.color.system_accent1_500, android.R.color.system_accent1_600,
                 android.R.color.system_accent1_700, android.R.color.system_accent1_800, android.R.color.system_accent1_900,
                 android.R.color.system_accent1_1000},
                {android.R.color.system_accent2_0, android.R.color.system_accent2_10, android.R.color.system_accent2_50,
                 android.R.color.system_accent2_100, android.R.color.system_accent2_200, android.R.color.system_accent2_300,
                 android.R.color.system_accent2_400, android.R.color.system_accent2_500, android.R.color.system_accent2_600,
                 android.R.color.system_accent2_700, android.R.color.system_accent2_800, android.R.color.system_accent2_900,
                 android.R.color.system_accent2_1000},
                {android.R.color.system_accent3_0, android.R.color.system_accent3_10, android.R.color.system_accent3_50,
                 android.R.color.system_accent3_100, android.R.color.system_accent3_200, android.R.color.system_accent3_300,
                 android.R.color.system_accent3_400, android.R.color.system_accent3_500, android.R.color.system_accent3_600,
                 android.R.color.system_accent3_700, android.R.color.system_accent3_800, android.R.color.system_accent3_900,
                 android.R.color.system_accent3_1000},
                {android.R.color.system_neutral1_0, android.R.color.system_neutral1_10, android.R.color.system_neutral1_50,
                 android.R.color.system_neutral1_100, android.R.color.system_neutral1_200, android.R.color.system_neutral1_300,
                 android.R.color.system_neutral1_400, android.R.color.system_neutral1_500, android.R.color.system_neutral1_600,
                 android.R.color.system_neutral1_700, android.R.color.system_neutral1_800, android.R.color.system_neutral1_900,
                 android.R.color.system_neutral1_1000},
                {android.R.color.system_neutral2_0, android.R.color.system_neutral2_10, android.R.color.system_neutral2_50,
                 android.R.color.system_neutral2_100, android.R.color.system_neutral2_200, android.R.color.system_neutral2_300,
                 android.R.color.system_neutral2_400, android.R.color.system_neutral2_500, android.R.color.system_neutral2_600,
                 android.R.color.system_neutral2_700, android.R.color.system_neutral2_800, android.R.color.system_neutral2_900,
                 android.R.color.system_neutral2_1000}
            };
            try {
                for (int p = 0; p < ids.length; p++) {
                    sb.append(",\"").append(names[p]).append("\":[");
                    for (int i = 0; i < ids[p].length; i++) {
                        if (i > 0) sb.append(',');
                        sb.append('"').append(String.format(Locale.ROOT, "#%06X", 0xFFFFFF & getColor(ids[p][i]))).append('"');
                    }
                    sb.append(']');
                }
            } catch (Exception e) {
                return "{\"dark\":" + dark + "}";
            }
        }
        return sb.append('}').toString();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (authCancel != null) authCancel.cancel();
        if (web != null) web.destroy();
        web = null;
        if (live == this) live = null;
        if (isChangingConfigurations()) orphans.addAll(queued); // recreated: the next page takes what this one didn't
        super.onDestroy();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (web != null) web.saveState(out);
    }

    /**
     * An export waiting for Android's save dialog: on disk, so it survives Tally's process being reclaimed meanwhile,
     * one file per request (two saves started together each keep their own text).
     */
    private File pendingSave(int slot) {
        return new File(getCacheDir(), "pending-save-" + slot);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == CONFIRM_REQ) {
            authDone(authFor, resultCode == RESULT_OK);
            return;
        }
        if (requestCode >= SAVE_FILE && requestCode < SAVE_FILE + SAVE_SLOTS) {
            final File f = pendingSave(requestCode - SAVE_FILE);
            final Uri doc = resultCode == RESULT_OK && data != null ? data.getData() : null;
            final Context app = getApplicationContext();
            // written off the UI thread (a slow cloud folder must not freeze the app) and read back like the auto
            // backup: "Saved" only when the file holds exactly the bytes, so Delete all data never goes on after a
            // backup that didn't land (a provider often reports a failed write only when the file is closed)
            new Thread(() -> {
                boolean ok = false;
                if (doc != null && f.exists()) {
                    try { ok = BackupReceiver.put(app.getContentResolver(), doc, BackupReceiver.readFile(f)); }
                    catch (Throwable ignored) { }
                }
                f.delete();
                deliver("window.tallySaved&&window.tallySaved(" + ok + ")");
            }).start();
        } else if (requestCode == PICK_RESTORE) {
            restorePicked(resultCode == RESULT_OK && data != null ? data.getData() : null);
        } else if (requestCode == PICK_FOLDER) {
            Uri tree = resultCode == RESULT_OK && data != null ? data.getData() : null;
            if (tree == null) {
                folderPicked(null);
                return;
            }
            try {
                getContentResolver().takePersistableUriPermission(tree,
                        Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            } catch (SecurityException e) {
                folderPicked("keep_access");
                return;
            }
            // remembered and marked not backed up yet: the first backup comes at the set time (Back up now: at once)
            // on a thread: its app is asked for its name, which a slow cloud drive may take seconds over
            Context app = getApplicationContext();
            new Thread(() -> {
                BackupReceiver.setFolder(app, tree);
                folderPicked("");
            }).start();
        }
    }

    /**
     * Hands a picked backup file's text to the page: window.tallyRestore(text, err). Both null = cancelled. Read here,
     * with the real bytes, rather than through WebView's own file chooser, whose File refuses a document whose size
     * the picker's index reports wrongly (what made an auto backup "can't be opened").
     */
    private void restorePicked(Uri doc) {
        if (doc == null) {
            restoreResult("null,null");
            return;
        }
        final Context app = getApplicationContext();
        new Thread(() -> {
            String text = null, err = null;
            try {
                text = new String(BackupReceiver.readDoc(app.getContentResolver(), doc, BackupReceiver.MAX), StandardCharsets.UTF_8);
                // a photo or a zip picked by mistake: refused here, not quoted for the page (slow, on a big file)
                String head = text.startsWith("\uFEFF") ? text.substring(1).trim() : text.trim();
                if (!head.startsWith("{") || head.indexOf('\u0000') >= 0) {
                    text = null;
                    err = "not_backup";
                }
            } catch (IOException e) {
                err = "too big".equals(e.getMessage()) ? "too_big" : "cant_read";
            } catch (Throwable e) { // SecurityException, or out of memory on a small phone
                err = "cant_read";
            }
            // quoted on this thread too: a backup of a few MB takes a moment
            final String arg = (text == null ? "null" : JSONObject.quote(text)) + "," + (err == null ? "null" : JSONObject.quote(err));
            restoreResult(arg);
        }).start();
    }

    /** window.tallyRestore(text, err), both already quoted: both null = cancelled. */
    private void restoreResult(String args) {
        deliver("window.tallyRestore&&window.tallyRestore(" + args + ")");
    }

    /** Tells the page how picking a backup folder went: null = cancelled, "" = picked, else the problem's code. */
    void folderPicked(String err) {
        String arg = err == null ? "null" : JSONObject.quote(err);
        deliver("window.tallyFolder&&window.tallyFolder(" + arg + ")");
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (web == null || locked) { // locked: Back leaves Tally, the page never hears it
            super.onBackPressed();
            return;
        }
        web.evaluateJavascript("window.tallyBack?window.tallyBack():false", value -> {
            if (!"true".equals(value)) MainActivity.super.onBackPressed();
        });
    }

    /**
     * Every screen Tally opens itself goes through here (startActivity too): a file picker, a save dialog, a settings
     * page. Coming back from one soon doesn't lock (ownTrip); a web link opens another app, which counts as leaving.
     */
    @Override
    public void startActivityForResult(Intent intent, int requestCode, Bundle options) {
        if (requestCode != CONFIRM_REQ && !Intent.ACTION_VIEW.equals(intent.getAction())) ownTrip = true;
        super.startActivityForResult(intent, requestCode, options);
    }

    /**
     * Recent apps shows an empty card and screenshots are blocked while the lock is on (one window flag does both). While
     * a balance shows that will hide again (Bridge.balancesShow), only the card is empty; before Android 13 that takes
     * the same flag.
     */
    private void secureWindow() {
        final boolean own = Build.VERSION.SDK_INT >= 33;
        if (own) setRecentsScreenshotEnabled(!showing);
        if (AppLock.on(this) || showing && !own) getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
    }

    /** Back from a screen Tally opened itself (ownTrip) soon enough: coming back doesn't lock. */
    private boolean tripExcused() {
        return ownTrip && leftAt >= 0 && SystemClock.elapsedRealtime() - leftAt < AppLock.OWN_TRIP_MS;
    }

    /**
     * Back after Hide after's minutes, or at all with Right away: the page makes the balances dots, covered until it has
     * drawn them, as Android first shows what the page last drew. The cover goes after a second at the latest.
     */
    private void hideDue() {
        if (hideAt == 0 || SystemClock.elapsedRealtime() < hideAt) return;
        hideAt = 0;
        if (web == null) return; // its next page starts with them hidden
        final View cover = new View(this);
        cover.setClickable(true); // no tap on what can't be seen
        cover.setBackgroundColor(pageColor != null ? pageColor : getColor(R.color.surface));
        if (!locked) root.addView(cover, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        web.evaluateJavascript("window.tallyHide&&window.tallyHide()", v -> {
            if (web == null) return;
            web.postVisualStateCallback(0, new WebView.VisualStateCallback() {
                @Override
                public void onComplete(long id) { root.removeView(cover); }
            });
        });
        handler.postDelayed(() -> root.removeView(cover), 1000);
    }

    /** Locks if the lock is on and Tally was away long enough (AppLock.due). */
    private void checkLock() {
        if (authing || locked || !AppLock.on(this)) return;
        if (AppLock.due(unlockedOnce, leftAt, SystemClock.elapsedRealtime(), AppLock.after(this))) lock();
    }

    /** The lock screen over the page; the page stays loaded underneath, hidden from sight, TalkBack and the keyboard. */
    private void lock() {
        locked = true;
        autoPrompt = true;
        if (web != null) {
            web.setVisibility(View.INVISIBLE);
            web.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
            web.clearFocus();
        }
        InputMethodManager imm = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
        if (imm != null && root != null) imm.hideSoftInputFromWindow(root.getWindowToken(), 0);
        if (root != null && lockView == null) {
            lockView = lockScreen();
            root.addView(lockView, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT));
        }
        // nothing of the notebook shows while locked, so the launch screen can end now (root shows behind the bars)
        if (!ready && root != null) {
            ready = true;
            root.setBackgroundColor(pageColor != null ? pageColor : getColor(R.color.surface));
        }
    }

    private void unlock() {
        locked = false;
        unlockedOnce = true;
        leftAt = -1;
        if (lockView != null && root != null) root.removeView(lockView);
        lockView = null;
        lockTitle = lockSub = null;
        lockBtn = null;
        if (web != null) {
            web.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
            web.setVisibility(View.VISIBLE);
        }
        String js = held;
        held = null;
        if (js != null) callPage(js);
    }

    /** Tally's icon, "Tally is locked", "Unlock to see your notebook" and Unlock, on the page's colours (paintLock). */
    private View lockScreen() {
        float dp = getResources().getDisplayMetrics().density;
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(android.view.Gravity.CENTER);
        int pad = Math.round(24 * dp);
        box.setPadding(pad, pad, pad, pad);
        ImageView icon = new ImageView(this);
        icon.setImageDrawable(getApplicationInfo().loadIcon(getPackageManager()));
        icon.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        int size = Math.round(88 * dp);
        box.addView(icon, new LinearLayout.LayoutParams(size, size));
        TextView title = new TextView(this);
        title.setText(R.string.lock_title);
        title.setTextSize(22);
        title.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        title.setGravity(android.view.Gravity.CENTER);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.topMargin = Math.round(20 * dp);
        box.addView(title, lp);
        TextView sub = new TextView(this);
        sub.setText(R.string.lock_sub);
        sub.setTextSize(16);
        sub.setGravity(android.view.Gravity.CENTER);
        lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.topMargin = Math.round(6 * dp);
        box.addView(sub, lp);
        Button unlock = new Button(this);
        unlock.setText(R.string.lock_unlock);
        unlock.setOnClickListener(v -> confirm(UNLOCK));
        lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.topMargin = Math.round(28 * dp);
        box.addView(unlock, lp);
        // scrolls when large text meets a short window (a phone held sideways)
        android.widget.ScrollView scroll = new android.widget.ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setBackgroundColor(pageColor != null ? pageColor : getColor(R.color.surface));
        scroll.setClickable(true); // nothing reaches the page underneath
        // no grey film over the screen after key input: Android draws the focus highlight in the phone's theme
        scroll.setDefaultFocusHighlightEnabled(false);
        scroll.addView(box, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.WRAP_CONTENT));
        lockTitle = title;
        lockSub = sub;
        lockBtn = unlock;
        paintLock();
        return scroll;
    }

    /** The lock screen's texts and button in Tally's own light or dark, matching the page colour behind them. */
    private void paintLock() {
        if (lockTitle == null) return;
        Context t = themed();
        lockTitle.setTextColor(t.getColor(R.color.w_on));
        lockSub.setTextColor(t.getColor(R.color.w_muted));
        pill(lockBtn, t);
    }

    /**
     * A context whose resources follow Tally's own theme (pageDark) instead of the phone's night mode, so values-night
     * colours are picked by what the page shows; the phone's own until the page has said.
     */
    private Context themed() {
        if (pageDark == null) return this;
        Configuration c = new Configuration(getResources().getConfiguration());
        c.uiMode = AppLock.uiModeFor(c.uiMode, pageDark);
        return createConfigurationContext(c);
    }

    /** A filled pill button (Unlock, Try again) in the colours of t (themed()). */
    private void pill(Button b, Context t) {
        float dp = getResources().getDisplayMetrics().density;
        b.setAllCaps(false);
        b.setTextSize(16);
        b.setTextColor(t.getColor(R.color.w_btn_fg));
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(100 * dp);
        bg.setColor(t.getColor(R.color.w_btn_bg));
        b.setBackground(bg);
        b.setMinHeight(Math.round(48 * dp));
        b.setPadding(Math.round(32 * dp), 0, Math.round(32 * dp), 0);
    }

    /**
     * Android's own check of the person: fingerprint, face or the screen lock (Android 11+'s prompt), or the screen
     * lock's own screen (Android 10, whose prompt can't open the screen lock on a phone without a fingerprint
     * or face sensor, so androidx.biometric uses this screen there too). Answers in authDone. Without a screen lock
     * there is nothing to check: unlocking goes through (the lock is off then anyway), switching the lock on or off
     * doesn't.
     */
    @SuppressWarnings("deprecation") // the confirm screen (Android 10)
    private void confirm(int what) {
        if (authing) return;
        if (!AppLock.secure(this)) {
            authDone(what, what == UNLOCK);
            return;
        }
        authing = true;
        authFor = what;
        String title = getString(what == UNLOCK ? R.string.lock_prompt : R.string.lock_prompt_change);
        if (Build.VERSION.SDK_INT >= 30) {
            BiometricPrompt.Builder b = new BiometricPrompt.Builder(this).setTitle(title)
                    .setSubtitle(getString(R.string.lock_prompt_how))
                    .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_WEAK
                            | BiometricManager.Authenticators.DEVICE_CREDENTIAL);
            authCancel = new CancellationSignal();
            try {
                b.build().authenticate(authCancel, getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                        authDone(what, true);
                    }

                    @Override
                    public void onAuthenticationError(int code, CharSequence msg) {
                        // Android cancelled it because Tally left the screen: it opens by itself again on return. A
                        // person's own cancel (or too many tries, which Android says itself) leaves the lock screen,
                        // whose Unlock opens it again. Never on a restart alone: on Android 10 the confirm screen
                        // stops Tally, and reopening it there made Back loop.
                        if (code == BiometricPrompt.BIOMETRIC_ERROR_CANCELED && what == UNLOCK) autoPrompt = true;
                        authDone(what, false);
                    }
                });
            } catch (RuntimeException e) {
                authDone(what, false);
            }
        } else {
            KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
            Intent i = km == null ? null : km.createConfirmDeviceCredentialIntent(title, null);
            if (i == null) {
                authDone(what, what == UNLOCK);
                return;
            }
            try {
                startActivityForResult(i, CONFIRM_REQ);
            } catch (ActivityNotFoundException | SecurityException e) {
                authDone(what, false);
            }
        }
    }

    /** Android's answer: unlock, or keep the switch's change; a cancel leaves everything as it was. */
    private void authDone(int what, boolean ok) {
        authing = false;
        authCancel = null;
        if (isDestroyed()) return;
        if (what == UNLOCK) {
            if (ok) unlock();
            return;
        }
        if (ok) {
            AppLock.setWanted(this, what == TURN_ON);
            if (what == TURN_ON) { // whoever just confirmed is the person: no lock until Tally is left
                unlockedOnce = true;
                leftAt = -1;
            }
            secureWindow();
        }
        // back from the switch's prompt after leaving it waiting (onStart skipped the check while it was up): a long
        // trip counts as leaving, so the lock still on locks now (onStart decides if Tally is still in the background)
        if (started && leftAt >= 0 && SystemClock.elapsedRealtime() - leftAt >= AppLock.OWN_TRIP_MS) checkLock();
        if (started && !locked) leftAt = -1;
        lockAnswer();
    }

    /** {"on": the lock in force, "after": seconds, "can": the phone has a screen lock}, for Settings. */
    private String lockJson() {
        return "{\"on\":" + AppLock.on(this) + ",\"after\":" + AppLock.after(this) + ",\"can\":" + AppLock.secure(this) + "}";
    }

    private void lockAnswer() {
        callPage("window.tallyLock&&window.tallyLock(" + lockJson() + ")");
    }

    private Vibrator vibrator; // looked up once, on the first haptic

    @SuppressWarnings("deprecation")
    private Vibrator vibrator() {
        if (vibrator != null) return vibrator;
        if (Build.VERSION.SDK_INT >= 31) {
            VibratorManager m = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
            vibrator = m == null ? null : m.getDefaultVibrator();
        } else vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
        return vibrator;
    }

    /**
     * Pulse length (ms) and amplitude for strengths 1–5: both rise, so a stronger level is never felt as lighter, on
     * any motor (without amplitude control the length alone orders them). The page's browser fallback uses the same
     * lengths (PULSE_MS in js/core.js).
     */
    private static final int[] PULSE_MS = {14, 20, 28, 38, 52};
    private static final int[] PULSE_AMP = {90, 130, 175, 215, 255};
    /** Strengths 1–3 as one click primitive at a rising scale, where the vibrator really has it (see crisp()). */
    private static final float[] CLICK_SCALE = {0.35f, 0.65f, 1f};
    private Boolean crisp;

    /**
     * Whether the vibrator plays a real click primitive (API 30+, reported by the hardware). Not the predefined
     * EFFECT_TICK / CLICK / HEAVY_CLICK: on phones whose hardware lacks those, Android plays the maker's fallback
     * patterns instead, often buzzes of unrelated lengths, and "tick" could feel stronger than "heavy click".
     */
    private boolean crisp(Vibrator v) {
        if (crisp == null) {
            boolean ok = false;
            if (Build.VERSION.SDK_INT >= 30) {
                try {
                    ok = v.areAllPrimitivesSupported(VibrationEffect.Composition.PRIMITIVE_CLICK);
                } catch (RuntimeException ignored) { }
            }
            crisp = ok;
        }
        return crisp;
    }

    /**
     * The haptic for strength n (1–5), each stronger than the one before on every phone: 1–3 are the same click at a
     * rising scale where the hardware has it (crisp and phone-tuned), otherwise a pulse; 4–5 are always longer
     * pulses, which even a basic vibration motor makes clearly felt (and a full click, ~10 ms, is lighter than them).
     */
    private VibrationEffect effect(Vibrator v, int n) {
        if (n <= 3 && crisp(v)) return click(CLICK_SCALE[n - 1]);
        int amp = v.hasAmplitudeControl() ? PULSE_AMP[n - 1] : VibrationEffect.DEFAULT_AMPLITUDE;
        return VibrationEffect.createOneShot(PULSE_MS[n - 1], amp);
    }

    @TargetApi(30)
    private static VibrationEffect click(float scale) {
        return VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_CLICK, scale).compose();
    }

    /**
     * Plays e as media vibration. Without attributes, Android 12+ files short effects under "touch feedback", which the
     * phone's own touch-vibration setting scales down or silences (often off), so taps were barely felt. The app has
     * its own on/off switch and strength instead.
     */
    @SuppressWarnings("deprecation")
    private static void play(Vibrator v, VibrationEffect e) {
        if (Build.VERSION.SDK_INT >= 33) {
            v.vibrate(e, android.os.VibrationAttributes.createForUsage(android.os.VibrationAttributes.USAGE_MEDIA));
        } else {
            v.vibrate(e, new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).build());
        }
    }

    private class Bridge {
        /**
         * Haptic feedback on the vibrator directly (performHapticFeedback follows the phone's touch-feedback switch,
         * often off, so it was never felt). {@code level} is Settings → Vibration, 1 (the phone's lightest tick)
         * … 5 (strong); "long" (a long-press) plays one level up. See {@link #effect} and {@link #play}.
         * The Vibrator is thread-safe: no UI thread needed. The page skips the call when vibration is switched off.
         */
        @JavascriptInterface
        public void haptic(final String kind, final int level) {
            Vibrator v = vibrator();
            if (v == null || !v.hasVibrator()) return;
            int n = Math.max(1, Math.min(5, level + ("long".equals(kind) ? 1 : 0)));
            try {
                play(v, effect(v, n));
            } catch (RuntimeException ignored) { } // a vibrator that refuses must never break the page
        }

        /**
         * Copy in an opened entry: its text on the clipboard. Returns 0 when it couldn't be put there, 1 when it is, 2
         * when it is and the phone shows so itself (Android 13 on), so the page needn't.
         */
        @JavascriptInterface
        public int copyText(final String text) {
            ClipboardManager c = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            if (c == null || text == null) return 0;
            try {
                c.setPrimaryClip(ClipData.newPlainText("Tally", text));
            } catch (RuntimeException e) { // a phone's own clipboard service can refuse
                return 0;
            }
            return Build.VERSION.SDK_INT >= 33 ? 2 : 1;
        }

        /** The page has rendered and installed its hooks: end the launch screen and hand over anything waiting. */
        @JavascriptInterface
        public void ready() {
            runOnUiThread(() -> {
                showPage();
                pageUp = true;
                ArrayList<String> q = new ArrayList<>(queued);
                queued.clear();
                for (String js : q) callPage(js);
                if (!menuSet) IconMenu.set(MainActivity.this); // after the page is up: no start waits for it
                menuSet = true;
            });
        }

        /** True only the first time on this install: the page then shows its Permissions dialog (once, never again). */
        @JavascriptInterface
        public boolean permsIntro() {
            SharedPreferences p = getSharedPreferences(PERMS_PREFS, MODE_PRIVATE);
            if (p.getBoolean("intro", false)) return false;
            p.edit().putBoolean("intro", true).apply();
            return true;
        }

        /** App lock's state for Settings: see lockJson(). */
        @JavascriptInterface
        public String lockState() {
            return lockJson();
        }

        /**
         * Settings' Lock Tally switch: Android's prompt confirms the change first, then the page hears the new state
         * (window.tallyLock), also after a cancel. Turning it off on a phone whose screen lock is gone needs no check.
         */
        @JavascriptInterface
        public void setLock(final boolean on) {
            runOnUiThread(() -> {
                MainActivity a = MainActivity.this;
                if (on == AppLock.wanted(a) || (on && !AppLock.secure(a))) {
                    lockAnswer();
                } else if (!on && !AppLock.secure(a)) {
                    AppLock.setWanted(a, false);
                    secureWindow();
                    lockAnswer();
                } else {
                    confirm(on ? TURN_ON : TURN_OFF);
                }
            });
        }

        /** Settings' Lock after: 0, 60 or 300 seconds away (anything else: right away). */
        @JavascriptInterface
        public void setLockAfter(int sec) {
            AppLock.setAfter(MainActivity.this, sec);
        }

        /** Whether a balance shows while Hide balances is on: no picture of Tally is kept meanwhile (secureWindow). */
        @JavascriptInterface
        public void balancesShow(final boolean on) {
            runOnUiThread(() -> {
                showing = on;
                secureWindow();
            });
        }

        /** Tally is being left: balances that show hide after so many seconds away (hideDue), 0: at once. */
        @JavascriptInterface
        public void hideIn(final int sec) {
            runOnUiThread(() -> {
                hideAt = showing ? pausedAt + sec * 1000L : 0;
                if (paused) return;
                hideDue(); // heard only once Tally was back: as onResume does
                hideAt = 0;
            });
        }

        /** {"ui": the language of Tally's words, "fmt": the locale for numbers and dates}; see {@link Lang}. */
        @JavascriptInterface
        public String getLocale() {
            try {
                return new JSONObject().put("ui", Lang.ui(MainActivity.this))
                        .put("fmt", Lang.fmt(MainActivity.this).toLanguageTag()).toString();
            } catch (JSONException e) {
                return "{}";
            }
        }

        /** The recent searches, a JSON array of strings ("[]" when there are none). Never logged. */
        @JavascriptInterface
        public String recentGet() {
            return getSharedPreferences(RECENT_PREFS, MODE_PRIVATE).getString("list", "[]");
        }

        /**
         * Keeps the recent searches: a JSON array of at most 5 non-empty strings of at most 100 characters each;
         * anything else is ignored. Never logged.
         */
        @JavascriptInterface
        public void recentSet(String json) {
            try {
                JSONArray a = new JSONArray(json);
                if (a.length() > 5) return;
                for (int i = 0; i < a.length(); i++) {
                    Object o = a.get(i);
                    if (!(o instanceof String)) return;
                    String s = (String) o;
                    if (s.length() > 100 || s.trim().isEmpty()) return;
                }
                getSharedPreferences(RECENT_PREFS, MODE_PRIVATE).edit().putString("list", a.toString()).apply();
            } catch (JSONException | RuntimeException ignored) { } // not an array (or null): ignored
        }

        @JavascriptInterface
        public String getVersion() {
            return BuildConfig.VERSION_NAME;
        }

        @JavascriptInterface
        public void setReminders(String json) {
            ReminderReceiver.save(MainActivity.this, json);
        }

        /** What the home-screen widgets show, formatted by the page (js/widgets.js). */
        @JavascriptInterface
        public void setWidget(String json) {
            Widgets.save(MainActivity.this, json);
        }

        /** The keys of the circles' pictures the widgets have, a JSON list, and one more of them. */
        @JavascriptInterface
        public String widgetIcons() {
            return Widgets.icons(MainActivity.this);
        }

        @JavascriptInterface
        public void setWidgetIcon(String key, String png) {
            Widgets.saveIcon(MainActivity.this, key, png);
        }

        @JavascriptInterface
        public String takeActions() {
            return ReminderReceiver.takeActions(MainActivity.this);
        }

        /** The daily backup's settings: {on, h, m}. */
        @JavascriptInterface
        public void setBackup(String json) {
            BackupReceiver.setConfig(MainActivity.this, json);
        }

        /** Every save (state.js save()): the shell's own copy, on disk at once (see SavedCopy). */
        @JavascriptInterface
        public void keepState(int seq, String json) {
            SavedCopy.keep(MainActivity.this, seq, json);
        }

        /** Whether that copy has save {@code seq}: 1 yes, -1 its write failed, 0 not written yet (SavedCopy.status). */
        @JavascriptInterface
        public int keptStatus(int seq) {
            return SavedCopy.status(seq);
        }

        /** That copy, for the page's start-up: the save number, a line break and the data; "" when there is none. */
        @JavascriptInterface
        public String keptState() {
            String s = SavedCopy.read(MainActivity.this);
            return s == null ? "" : s;
        }

        /** The page's data, mirrored after every save while auto backup is on (see BackupReceiver). */
        @JavascriptInterface
        public void setBackupData(String json) {
            BackupReceiver.setData(MainActivity.this, json);
        }

        /** {on, folder, usable, last, error} for Settings and Restore (BackupReceiver.status). */
        @JavascriptInterface
        public String backupStatus() {
            return BackupReceiver.status(MainActivity.this);
        }

        /**
         * "Back up now" (request {@code id}), on a thread of its own so a slow folder (a cloud drive) can't freeze the
         * page: "" when done, else the problem, comes back through window.tallyBackedUp(err, id).
         */
        @JavascriptInterface
        public void backupNow(final int id) {
            final Context app = getApplicationContext();
            new Thread(() -> {
                String err;
                try {
                    err = BackupReceiver.run(app, true);
                } catch (Throwable e) { // out of memory on a small phone: still an answer
                    err = BackupReceiver.E_WRITE;
                }
                deliver("window.tallyBackedUp&&window.tallyBackedUp(" + JSONObject.quote(err == null ? "" : err) + ","
                        + id + ")");
            }).start();
        }

        /**
         * The auto backup's file (request {@code id}), for Settings → Restore and a newly picked folder: {text, when}
         * or {error}, read on a thread of its own and handed to window.tallyAutoBackup(it, id) (as an object: it is
         * JSON).
         */
        @JavascriptInterface
        public void readAutoBackup(final int id) {
            final Context app = getApplicationContext();
            new Thread(() -> {
                String json;
                try {
                    json = BackupReceiver.readAuto(app);
                } catch (Throwable e) {
                    json = "{\"error\":\"" + BackupReceiver.E_READ + "\"}";
                }
                deliver("window.tallyAutoBackup&&window.tallyAutoBackup(" + json + "," + id + ")");
            }).start();
        }

        /**
         * The auto backup of one of its earlier days ("2026-12-14", from readAutoBackup's days), answered as
         * readAutoBackup is: {text, day} or {error}.
         */
        @JavascriptInterface
        public void readBackupDay(final int id, final String day) {
            final Context app = getApplicationContext();
            new Thread(() -> {
                String json;
                try {
                    json = BackupReceiver.readDay(app, day);
                } catch (Throwable e) {
                    json = "{\"error\":\"" + BackupReceiver.E_READ + "\"}";
                }
                deliver("window.tallyAutoBackup&&window.tallyAutoBackup(" + json + "," + id + ")");
            }).start();
        }

        /** Settings → Restore, any file: Android's document picker; the text comes back through window.tallyRestore. */
        @JavascriptInterface
        public void pickRestoreFile() {
            runOnUiThread(() -> {
                // every file: a backup's type is reported differently by different apps; the page checks the content
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try {
                    startActivityForResult(i, PICK_RESTORE);
                } catch (ActivityNotFoundException | SecurityException e) {
                    restoreResult("null," + JSONObject.quote("no_picker"));
                }
            });
        }

        /** Opens Android's folder picker for the daily backup; the answer comes back through window.tallyFolder. */
        @JavascriptInterface
        public void pickBackupFolder() {
            runOnUiThread(() -> {
                try {
                    startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), PICK_FOLDER);
                } catch (ActivityNotFoundException | SecurityException e) {
                    folderPicked("no_folder_picker");
                }
            });
        }

        /**
         * What could keep reminders from arriving on time: {notif} notifications allowed, {exact} exact alarms
         * allowed (Android 12+), {battery} Tally isn't battery-optimised (the phone may otherwise hold its alarms).
         */
        @JavascriptInterface
        public String reminderHealth() {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            // Android 13+: the runtime permission is the real grant; areNotificationsEnabled() also covers "all off"
            boolean notif = (nm == null || nm.areNotificationsEnabled()) && (Build.VERSION.SDK_INT < 33
                    || checkSelfPermission("android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED);
            boolean exact = Build.VERSION.SDK_INT < 31 || am == null || am.canScheduleExactAlarms();
            boolean battery = pm == null || pm.isIgnoringBatteryOptimizations(getPackageName());
            return "{\"notif\":" + notif + ",\"exact\":" + exact + ",\"battery\":" + battery + "}";
        }

        /**
         * Settings' Allow buttons. "notif": Android's own prompt while it can still show it, else Tally's notification
         * settings. "exact": Android's "Alarms & reminders" switch. "battery": Android's "Stop optimising battery
         * usage?" popup. "lang": Android 13+'s language setting for Tally. Anything else, or a phone without that screen:
         * App info.
         */
        @SuppressLint("BatteryLife") // on purpose: reminders and the backup must never be held back
        @JavascriptInterface
        public void openSetting(final String kind) {
            runOnUiThread(() -> {
                Uri pkg = Uri.parse("package:" + getPackageName());
                if ("notif".equals(kind)) {
                    boolean prompt = canPromptNotif();
                    notifFromButton = prompt;
                    if (!(prompt && askNotifPermission())) openNotifSettings();
                    return;
                }
                Intent i;
                if ("exact".equals(kind) && Build.VERSION.SDK_INT >= 31) {
                    i = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkg);
                } else if ("battery".equals(kind)) {
                    i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg);
                } else if ("lock".equals(kind)) {
                    i = new Intent(Settings.ACTION_SECURITY_SETTINGS); // to set a screen lock (App lock needs one)
                } else if ("lang".equals(kind) && Build.VERSION.SDK_INT >= 33) {
                    i = new Intent(Settings.ACTION_APP_LOCALE_SETTINGS, pkg);
                } else {
                    i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg);
                }
                try {
                    startActivity(i);
                } catch (ActivityNotFoundException | SecurityException e) {
                    try { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)); }
                    catch (ActivityNotFoundException | SecurityException ignored) { }
                }
            });
        }

        /** True where Android has a language setting for each app (13+): Settings → Region then offers it. */
        @JavascriptInterface
        public boolean appLanguage() {
            return Build.VERSION.SDK_INT >= 33;
        }

        /** The phone's text size (Settings → Display → Font size), 1 = default. A change restarts the activity. */
        @JavascriptInterface
        public float fontScale() {
            return MainActivity.this.getResources().getConfiguration().fontScale;
        }

        /** The phone's 12 / 24-hour setting: only for saves from before Settings' time format (phoneClock()). */
        @JavascriptInterface
        public boolean is24h() {
            return DateFormat.is24HourFormat(MainActivity.this);
        }

        /**
         * A reminder was switched on: Android 13+'s notification prompt, only while it can still show and the
         * permission is missing (never a settings page unasked). The page hears back through window.tallyPerms.
         */
        @JavascriptInterface
        public void requestNotifications() {
            runOnUiThread(() -> {
                notifFromButton = false;
                if (!(canPromptNotif() && askNotifPermission())) perms();
            });
        }

        @JavascriptInterface
        public String getColors() {
            return colorsJson();
        }

        /** Colours the status and navigation bars to match the page surface. */
        @JavascriptInterface
        public void setBars(final String color, final boolean dark) {
            runOnUiThread(() -> {
                int c;
                try { c = Color.parseColor(color); } catch (Exception e) { return; }
                Window w = getWindow();
                w.setStatusBarColor(c);
                w.setNavigationBarColor(c);
                if (web != null) web.setBackgroundColor(c);
                // root shows behind the (transparent) system bars on Android 15+; it is coloured only once the page
                // shows, so until then the logo in the window background stays visible
                pageColor = c;
                pageDark = dark;
                if (ready) root.setBackgroundColor(c);
                if (lockView != null) lockView.setBackgroundColor(c);
                paintLock(); // its texts and button follow the page's theme, not the phone's
                View decor = w.getDecorView();
                int flags = decor.getSystemUiVisibility();
                int light = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                decor.setSystemUiVisibility(dark ? (flags & ~light) : (flags | light));
            });
        }

        @JavascriptInterface
        public void saveFile(final String name, final String mime, final String content) {
            // written here, on the bridge's own thread: the text waits on disk while Android's save dialog is open
            final int slot;
            synchronized (MainActivity.class) {
                slot = saveSlot;
                saveSlot = (saveSlot + 1) % SAVE_SLOTS;
            }
            boolean parked;
            try (OutputStream os = new FileOutputStream(pendingSave(slot))) {
                os.write(content.getBytes(StandardCharsets.UTF_8));
                parked = true;
            } catch (IOException | RuntimeException e) {
                parked = false;
            }
            if (!parked) {
                deliver("window.tallySaved&&window.tallySaved(false)");
                return;
            }
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType(mime);
                i.putExtra(Intent.EXTRA_TITLE, name);
                try {
                    startActivityForResult(i, SAVE_FILE + slot);
                } catch (ActivityNotFoundException | SecurityException e) {
                    pendingSave(slot).delete();
                    callPage("window.tallySaved&&window.tallySaved(false)");
                }
            });
        }
    }
}
