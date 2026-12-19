package com.hongguo.tablet;

import android.content.Context;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.graphics.Canvas;
import android.graphics.Point;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.GestureDetector;
import android.view.Gravity;
import android.view.LayoutInflater;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowMetrics;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.GridLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.PlaybackParameters;
import androidx.media3.common.Player;
import androidx.media3.common.VideoSize;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.RenderersFactory;
import androidx.media3.exoplayer.source.ProgressiveMediaSource;
import androidx.media3.ui.PlayerView;

import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;

import java.io.File;
import java.util.ArrayList;

/**
 * 内置播放页：只有一条播放路径 —— ExoPlayer + SurfaceView + MediaCodec 硬件解码。
 *
 * 交互：
 *  - 单击画面 → 呼出/收起控制器：左上角「‹ 剧名 第N集」返回，底部右下角「选集」
 *  - 点「选集」→ 右侧滑出选集抽屉，画面自动缩到左边；再点 X 或按返回键收起
 *  - 播放期间保持屏幕常亮；播完自动请求 JS 准备下一集
 */
public class PlayerActivity extends AppCompatActivity {

    /** 当前最上层的播放页。自动连播时新页面会把旧页面结束掉，避免堆栈里堆一串播放页。 */
    private static PlayerActivity sTop;

    /** 用户手动选的屏幕方向：0=按视频分辨率自动、1=横屏、2=竖屏。
     *  连播换集时保持（每集都是新 Activity），退出播放页时清零。 */
    private static int sUserOrientation = 0;

    /** 最近一次实际请求宿主的方向（1=横 2=竖，0=还没定过）。
     *  按钮切换拿它取反，避免依赖半透明窗口里会滞后的 Configuration.orientation：
     *  短剧本来就是竖屏，滞后值会让每次点击都算成"切竖屏"，看起来就是按钮没反应。 */
    private static int sAppliedOrientation = 0;

    private static final int TIP_MS = 1800;
    private static final int PICK_TIMEOUT_MS = 25000;
    private static final int COLS = 5;          // 选集抽屉每行格子数
    private static final int SEEK_BAR_W_DP = 190; // 快进/快退提示框内进度条宽度
    private static final int LONG_PRESS_MS = 500; // 长按进入 3 倍速的阈值

    private ExoPlayer player;
    private PlayerView playerView;
    private FrameLayout root;
    private FrameLayout videoBox;
    private View scrim;                 // 抽屉打开时铺满左侧的空透明层，点一下就收起抽屉
    private LinearLayout topBar;
    private LinearLayout drawer;
    private GridLayout grid;
    private TextView drawerTitle;
    private TextView favButton;
    private TextView epButtonFallback;
    private TextView tip;
    private GestureDetector gestureDetector;
    private final Handler handler = new Handler(Looper.getMainLooper());

    // ---- 水平滑动快进 / 快退（B站式）----
    private boolean seeking = false;
    private long seekStartPos = 0;            // 手指按下时的播放位置
    private long seekTargetPos = 0;           // 预览中的目标位置
    private float seekStartX = 0;
    private LinearLayout seekBox;             // 居中的半透明提示框
    private TextView seekDeltaText;
    private TextView seekTimeText;
    private View seekFill;
    private final Runnable hideSeekBox = () -> {
        if (!seeking && seekBox != null) seekBox.setVisibility(View.GONE);
    };

    // ---- 长按 3 倍速 ----
    private boolean longPressing = false;
    private float touchDownX = 0, touchDownY = 0;
    private final Runnable startLongPress = () -> {
        // 用 this. 限定：这些状态字段声明在下面，避免字段初始化器里的 illegal forward reference
        if (this.drawerOpened || this.seeking || this.player == null || this.ended || this.released) return;
        this.longPressing = true;
        this.player.setPlaybackParameters(new PlaybackParameters(3.0f));
        showTip("3.0× 倍速播放中 · 松手恢复", false);
    };

    // ---- 上/下滑切集（抖音式）----
    private boolean episodeSwiping = false;
    private int swipeTargetIndex = 0;
    private boolean swipeIsPrev = false;
    private TextView swipeBox;
    private final Runnable hideSwipeBox = () -> {
        if (!this.episodeSwiping && this.swipeBox != null) this.swipeBox.setVisibility(View.GONE);
    };

    // ---- 横竖屏 ----
    private boolean autoOrientDone = false;
    private ImageView orientationFallback;

    private File file;
    private int index = 0;            // 当前集的 vid_index
    private int total = 0;
    private String seriesTitle = "";
    private final ArrayList<Integer> episodes = new ArrayList<>();

    private boolean ended = false;
    private boolean released = false;
    private boolean drawerOpened = false;
    private boolean picking = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // 播放期间不要锁屏/息屏
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        String path = getIntent().getStringExtra("path");
        index = getIntent().getIntExtra("index", 0);
        total = getIntent().getIntExtra("total", 0);
        seriesTitle = getIntent().getStringExtra("title");
        if (seriesTitle == null) seriesTitle = "";
        file = path == null ? null : new File(path);
        readEpisodes(getIntent().getStringExtra("episodes"));

        // 自动连播：新实例起来后把上一个播放页关掉
        PlayerActivity prev = sTop;
        sTop = this;
        if (prev != null && prev != this) {
            try { prev.finish(); } catch (Throwable ignore) { }
        }

        buildUi();
        // 半透明窗口可能透出底层首页，播放期间让它盖黑底兜底。
        try { MainActivity.setPlayShade(true); } catch (Throwable ignore) { }
        // 用户上一集手动切过方向：连播换集时立即沿用，别闪一下又变回自动判断。
        // 用前台请求路径（宿主同步），否则新页刚起宿主仍 paused，方向可能被系统回退。
        if (sUserOrientation != 0) {
            autoOrientDone = true;
            applyUserOrientation(sUserOrientation);
        }
        hideSystemBars();
        keepWebViewAlive();

        if (file == null || !file.exists() || file.length() <= 0) {
            showTip("视频文件不存在，请返回重试", false);
            return;
        }
        startPlayback();
        // 播放页一起来就上报「实际在播第几集」。这是历史进度的权威来源：
        // 不管是 JS 起播、选集、还是原生 pre-armed 直切下一集，只要新页起来了就写准，
        // 不再依赖 ended / playing 事件有没有在正确的时机送达（修自动连播后集数不记录）。
        VideoOpenerPlugin.notifyPlaying(index, true);
    }

    /** episodes 用 JSON 数组传进来（vid_index 不一定从 1 连续递增），缺失时退回 1..total */
    private void readEpisodes(String json) {
        if (json != null && !json.isEmpty()) {
            try {
                JSONArray arr = new JSONArray(json);
                for (int i = 0; i < arr.length(); i++) episodes.add(arr.getInt(i));
            } catch (Exception ignore) { }
        }
        if (episodes.isEmpty() && total > 0) {
            for (int i = 1; i <= total; i++) episodes.add(i);
        }
    }

    // ------------------------------------------------------------------ UI

    private void buildUi() {
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        setContentView(root);

        videoBox = new FrameLayout(this);
        root.addView(videoBox, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        playerView = (PlayerView) LayoutInflater.from(this)
                .inflate(R.layout.player_texture, videoBox, false);
        playerView.setUseController(true);
        // 切集后控制栏不要自动弹出来：它带着一层半透明黑遮罩，会把刚出画的视频压得黑黑的。
        // 只有用户单击画面时才显示，且 2.5 秒后自动收起（原来 4 秒 + 缓冲时自动重新弹出）。
        playerView.setControllerAutoShow(false);
        playerView.setControllerShowTimeoutMs(2500);
        // 本地文件几乎瞬时就绪，不需要在画面中央盖一层 buffering 遮罩
        playerView.setShowBuffering(PlayerView.SHOW_BUFFERING_NEVER);
        playerView.setShutterBackgroundColor(Color.TRANSPARENT);
        playerView.setBackgroundColor(Color.TRANSPARENT);
        // 控制栏显示时也只做很淡的压暗，别让整个画面变黑
        softenControllerBackground();
        // 中央的上一集/下一集/快进/快退用不上，去掉免得误触
        playerView.setShowNextButton(false);
        playerView.setShowPreviousButton(false);
        playerView.setShowRewindButton(false);
        playerView.setShowFastForwardButton(false);
        videoBox.addView(playerView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        // 手势层：双击暂停/继续、水平滑动快进/快退（B站式）、长按 3 倍速。
        // 平时只"旁听"不消费，单击呼出控制器、进度条拖动、按钮点击都不受影响；
        // 一旦识别出滑动 seek / 长按倍速，就自己消费后续事件，免得 PlayerView 把它当成单击。
        gestureDetector = new GestureDetector(this, new GestureDetector.SimpleOnGestureListener() {
            @Override public boolean onDown(MotionEvent e) { return true; }

            @Override
            public boolean onDoubleTap(MotionEvent e) {
                if (drawerOpened || seeking || longPressing || episodeSwiping) return false;
                togglePlayPause();
                return true;
            }

            @Override
            public boolean onScroll(MotionEvent e1, MotionEvent e2, float distanceX, float distanceY) {
                // 横向为主 → 快进/快退；纵向为主 → 切集。两者不会同时触发
                if (onSeekScroll(e1, e2)) return true;
                return onEpisodeSwipe(e1, e2);
            }
        });
        // 长按自己用 Handler 判定，关掉 GestureDetector 的长按以免两套逻辑打架
        gestureDetector.setIsLongpressEnabled(false);
        playerView.setOnTouchListener((v, ev) -> {
            if (gestureDetector != null && !drawerOpened) gestureDetector.onTouchEvent(ev);
            int action = ev.getActionMasked();
            if (action == MotionEvent.ACTION_DOWN) {
                touchDownX = ev.getX();
                touchDownY = ev.getY();
                swipeTargetIndex = 0;
                if (!drawerOpened && player != null && !ended) {
                    handler.removeCallbacks(startLongPress);
                    handler.postDelayed(startLongPress, LONG_PRESS_MS);
                }
            } else if (action == MotionEvent.ACTION_MOVE) {
                // 手指一移动就取消长按判定（那是滑动 seek / 切集 / 普通滚动）
                if (Math.abs(ev.getX() - touchDownX) > dp(12)
                        || Math.abs(ev.getY() - touchDownY) > dp(12)) {
                    handler.removeCallbacks(startLongPress);
                }
            } else if (action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL) {
                handler.removeCallbacks(startLongPress);
                if (longPressing) {
                    stopLongPress();
                    return true;   // 长按结束不要顺带弹出控制栏
                }
                if (episodeSwiping) {
                    finishSwipe(action == MotionEvent.ACTION_UP);
                    return true;   // 切集滑动结束不要顺带弹出控制栏
                }
                if (seeking) {
                    finishSeek(action == MotionEvent.ACTION_UP);
                    return true;   // 滑动结束不要顺带弹出控制栏
                }
            }
            return seeking || longPressing || episodeSwiping;
        });

        // 抽屉打开时的遮罩：铺满整屏（在抽屉下层），点左侧任意非抽屉位置就收起抽屉
        scrim = new View(this);
        scrim.setBackgroundColor(Color.TRANSPARENT);
        scrim.setClickable(true);
        scrim.setVisibility(View.GONE);
        scrim.setOnClickListener(v -> closeDrawer());
        root.addView(scrim, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        buildTopBar();
        refreshFavoriteButton();
        buildEpisodeButton();
        buildOrientationButton();
        buildDrawer();

        // 顶部返回栏跟着控制器一起显示/隐藏（用匿名类避免两个重载的歧义）
        playerView.setControllerVisibilityListener(new PlayerView.ControllerVisibilityListener() {
            @Override
            public void onVisibilityChanged(int visibility) {
                boolean show = visibility == View.VISIBLE && !drawerOpened;
                if (topBar != null) topBar.setVisibility(show ? View.VISIBLE : View.GONE);
                if (epButtonFallback != null) epButtonFallback.setVisibility(show ? View.VISIBLE : View.GONE);
                if (orientationFallback != null) orientationFallback.setVisibility(show ? View.VISIBLE : View.GONE);
            }
        });

        tip = new TextView(this);
        tip.setTextColor(Color.WHITE);
        tip.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        tip.setShadowLayer(6f, 0f, 1f, Color.BLACK);
        tip.setGravity(Gravity.CENTER);
        FrameLayout.LayoutParams tlp = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.TOP | Gravity.CENTER_HORIZONTAL);
        tlp.topMargin = dp(64);
        root.addView(tip, tlp);

        buildSeekBox();
        buildSwipeBox();
    }

    /** 控制栏默认会给整个画面盖一层 60% 左右的黑色遮罩（截图里"黑黑的"就是它）。
     *  不同 media3 版本这个 View 的 id 略有差异，用资源名动态找，找不到就跳过，
     *  主修复（不自动弹出 + 快速收起）不依赖这里。 */
    private void softenControllerBackground() {
        try {
            int id = getResources().getIdentifier("exo_controller", "id", getPackageName());
            View ctrl = id != 0 ? playerView.findViewById(id) : null;
            if (ctrl != null) ctrl.setBackgroundColor(0x26000000);
            int bgId = getResources().getIdentifier("exo_controller_background", "id", getPackageName());
            View cbg = bgId != 0 ? playerView.findViewById(bgId) : null;
            if (cbg != null) cbg.setBackgroundColor(0x26000000);
        } catch (Throwable ignore) { }
    }

    /** 快进/快退的居中提示框：目标时间 / 总时长 + 进度条 + 快进(退)了多少 */
    private void buildSeekBox() {
        seekBox = new LinearLayout(this);
        seekBox.setOrientation(LinearLayout.VERTICAL);
        seekBox.setGravity(Gravity.CENTER_HORIZONTAL);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xDD14141A);
        bg.setCornerRadius(dp(14));
        seekBox.setBackground(bg);
        seekBox.setPadding(dp(22), dp(14), dp(22), dp(16));
        seekBox.setVisibility(View.GONE);
        seekBox.setClickable(false);

        seekDeltaText = new TextView(this);
        seekDeltaText.setTextColor(0xFFFFC79A);
        seekDeltaText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        seekDeltaText.setGravity(Gravity.CENTER);
        seekBox.addView(seekDeltaText, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        seekTimeText = new TextView(this);
        seekTimeText.setTextColor(Color.WHITE);
        seekTimeText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 21);
        seekTimeText.setGravity(Gravity.CENTER);
        seekTimeText.setShadowLayer(4f, 0f, 1f, Color.BLACK);
        LinearLayout.LayoutParams tlp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        tlp.topMargin = dp(6);
        tlp.bottomMargin = dp(12);
        seekBox.addView(seekTimeText, tlp);

        int barW = dp(SEEK_BAR_W_DP), barH = dp(4);
        FrameLayout bar = new FrameLayout(this);
        View track = new View(this);
        GradientDrawable tbg = new GradientDrawable();
        tbg.setColor(0x66FFFFFF);
        tbg.setCornerRadius(dp(2));
        track.setBackground(tbg);
        bar.addView(track, new FrameLayout.LayoutParams(barW, barH));

        seekFill = new View(this);
        GradientDrawable fbg = new GradientDrawable();
        fbg.setColor(0xFFE08A45);
        fbg.setCornerRadius(dp(2));
        seekFill.setBackground(fbg);
        bar.addView(seekFill, new FrameLayout.LayoutParams(0, barH));
        seekBox.addView(bar, new LinearLayout.LayoutParams(barW, barH));

        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER);
        root.addView(seekBox, lp);
    }

    /** 上/下滑切集时的居中提示框 */
    private void buildSwipeBox() {
        swipeBox = new TextView(this);
        swipeBox.setTextColor(Color.WHITE);
        swipeBox.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        swipeBox.setGravity(Gravity.CENTER);
        swipeBox.setShadowLayer(4f, 0f, 1f, Color.BLACK);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xDD14141A);
        bg.setCornerRadius(dp(14));
        swipeBox.setBackground(bg);
        swipeBox.setPadding(dp(22), dp(13), dp(22), dp(13));
        swipeBox.setVisibility(View.GONE);
        swipeBox.setClickable(false);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER);
        root.addView(swipeBox, lp);
    }

    private void buildTopBar() {
        topBar = new LinearLayout(this);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setGravity(Gravity.CENTER_VERTICAL);
        topBar.setVisibility(View.GONE);

        TextView back = new TextView(this);
        back.setText("‹");
        back.setTextColor(Color.WHITE);
        back.setTextSize(TypedValue.COMPLEX_UNIT_SP, 30);
        back.setShadowLayer(6f, 0f, 1f, Color.BLACK);
        back.setGravity(Gravity.CENTER);
        back.setPadding(0, 0, 0, dp(4));
        back.setOnClickListener(v -> exitToHome());
        topBar.addView(back, new LinearLayout.LayoutParams(dp(40), dp(40)));

        TextView title = new TextView(this);
        title.setText(buildTitle());
        title.setTextColor(Color.WHITE);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        title.setShadowLayer(6f, 0f, 1f, Color.BLACK);
        title.setSingleLine(true);
        LinearLayout.LayoutParams tlp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        tlp.leftMargin = dp(2);
        topBar.addView(title, tlp);

        // 收藏按钮直接调 WebView 里 Player.jsx 暴露的官方账号接口，
        // 与网页版播放页共用同一套红果云端收藏状态。
        favButton = new TextView(this);
        favButton.setText("☆ 收藏");
        favButton.setTextColor(Color.WHITE);
        favButton.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        favButton.setShadowLayer(6f, 0f, 1f, Color.BLACK);
        favButton.setGravity(Gravity.CENTER);
        favButton.setPadding(dp(8), dp(4), dp(8), dp(4));
        favButton.setOnClickListener(v -> requestFavoriteToggle());
        LinearLayout.LayoutParams fvp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        fvp.leftMargin = dp(8);
        topBar.addView(favButton, fvp);

        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.TOP | Gravity.START);
        lp.setMargins(dp(18), dp(14), 0, 0);
        root.addView(topBar, lp);
    }

    private String buildTitle() {
        String t = seriesTitle.trim();
        if (index <= 0) return t;
        String ep = "第" + index + "集";
        return t.isEmpty() ? ep : (t + "  " + ep);
    }

    /** 从 WebView 读取当前收藏状态，初始化原生播放页顶部星标。 */
    private void refreshFavoriteButton() {
        if (favButton == null) return;
        try {
            VideoOpenerPlugin p = VideoOpenerPlugin.getInstance();
            android.webkit.WebView wv = (p != null && p.getBridge() != null) ? p.getBridge().getWebView() : null;
            if (wv == null) return;
            wv.evaluateJavascript(
                    "(function(){if(!window.__greenleafFavoriteState)return Promise.resolve('{}');" +
                            "return window.__greenleafFavoriteState().then(function(v){return JSON.stringify({favorite:!!v});})" +
                            ".catch(function(){return '{}';});})()",
                    value -> runOnUiThread(() -> {
                        String json = value;
                        if (json != null && json.startsWith("\"")) {
                            try { json = new JSONTokener(json).nextValue().toString(); } catch (Exception ignore) { }
                        }
                        try {
                            JSONObject o = new JSONObject(json == null ? "{}" : json);
                            applyFavoriteVisual(o.optBoolean("favorite", false));
                        } catch (Exception ignore) { }
                    }));
        } catch (Throwable ignore) { }
    }

    /** 收藏按钮外观：收藏后高亮变色，未收藏恢复默认，用户一眼能看出状态。 */
    private void applyFavoriteVisual(boolean on) {
        if (favButton == null) return;
        favButton.setText(on ? "★ 已收藏" : "☆ 收藏");
        favButton.setTextColor(on ? Color.parseColor("#FFD54F") : Color.WHITE);
    }

    private void showToast(String msg) {
        try { Toast.makeText(this, msg, Toast.LENGTH_SHORT).show(); } catch (Throwable ignore) { }
    }

    /** 原生播放页的收藏按钮：交给 WebView 里的官方账号接口执行，结果回写按钮。 */
    private void requestFavoriteToggle() {
        if (favButton == null) return;
        favButton.setEnabled(false);
        try {
            VideoOpenerPlugin p = VideoOpenerPlugin.getInstance();
            android.webkit.WebView wv = (p != null && p.getBridge() != null) ? p.getBridge().getWebView() : null;
            if (wv == null) { favButton.setEnabled(true); return; }
            wv.evaluateJavascript(
                    "(function(){if(!window.__greenleafFavoriteToggle)return Promise.resolve('{\\\"error\\\":\\\"not-ready\\\"}');" +
                            "return window.__greenleafFavoriteToggle().then(function(r){return JSON.stringify(r||{});})" +
                            ".catch(function(e){return JSON.stringify({error:String((e&&e.message)||e)});});})()",
                    value -> runOnUiThread(() -> {
                        favButton.setEnabled(true);
                        String json = value;
                        if (json != null && json.startsWith("\"")) {
                            try { json = new JSONTokener(json).nextValue().toString(); } catch (Exception ignore) { }
                        }
                        try {
                            JSONObject o = new JSONObject(json == null ? "{}" : json);
                            if (o.optBoolean("goMine", false)) {
                                showToast("请先登录红果账号再收藏");
                                applyFavoriteVisual(false);
                            } else if (o.has("error")) {
                                showToast("收藏失败：" + o.optString("error"));
                            } else if (o.has("favorite")) {
                                boolean on = o.optBoolean("favorite", false);
                                applyFavoriteVisual(on);
                                showToast(on ? "已加入红果收藏" : "已取消收藏");
                            } else {
                                showToast("收藏状态未确认，请重试");
                            }
                        } catch (Exception ignore) { showToast("收藏状态未确认，请重试"); }
                    }));
        } catch (Throwable ignore) {
            favButton.setEnabled(true);
            showToast("收藏暂不可用，请重试");
        }
    }

    /** 「选集」按钮优先塞进播放器自带的底部控制栏（自动跟着控制器显隐）；
     *  万一取不到控制栏，就退化成贴在右下角的悬浮按钮，功能不受影响。 */
    private void buildEpisodeButton() {
        TextView btn = makeEpisodeButton();
        LinearLayout basic = playerView.findViewById(androidx.media3.ui.R.id.exo_basic_controls);
        if (basic != null) {
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
            lp.gravity = Gravity.CENTER_VERTICAL;
            lp.rightMargin = dp(10);
            basic.addView(btn, 0, lp);
            return;
        }
        epButtonFallback = btn;
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM | Gravity.END);
        lp.setMargins(0, 0, dp(24), dp(24));
        videoBox.addView(btn, lp);
        btn.setVisibility(View.GONE);
    }

    private TextView makeEpisodeButton() {
        TextView btn = new TextView(this);
        btn.setText("选集");
        btn.setTextColor(Color.WHITE);
        btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        btn.setGravity(Gravity.CENTER);
        btn.setPadding(dp(16), dp(7), dp(16), dp(7));
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0x33FFFFFF);
        bg.setCornerRadius(dp(16));
        bg.setStroke(dp(1), 0x66FFFFFF);
        btn.setBackground(bg);
        btn.setOnClickListener(v -> openDrawer());
        return btn;
    }

    /** 右下角横/竖屏切换按钮（用户提供的白色透明图标），跟「选集」一起放在底部控制栏。 */
    private void buildOrientationButton() {
        ImageView btn = new ImageView(this);
        btn.setImageResource(R.drawable.ic_orientation);
        btn.setScaleType(ImageView.ScaleType.FIT_CENTER);
        btn.setPadding(dp(5), dp(5), dp(5), dp(5));
        btn.setContentDescription("切换横竖屏");
        btn.setOnClickListener(v -> toggleOrientation());

        LinearLayout basic = playerView.findViewById(androidx.media3.ui.R.id.exo_basic_controls);
        if (basic != null) {
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(30), dp(30));
            lp.gravity = Gravity.CENTER_VERTICAL;
            lp.rightMargin = dp(10);
            basic.addView(btn, lp);          // 加在末尾 = 控制栏最右侧（右下角）
            return;
        }
        // 退化：拿不到控制栏时贴在右下角，跟着控制器一起显隐
        orientationFallback = btn;
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                dp(34), dp(34), Gravity.BOTTOM | Gravity.END);
        lp.setMargins(0, 0, dp(24), dp(80));
        videoBox.addView(btn, lp);
        btn.setVisibility(View.GONE);
    }

    private void toggleOrientation() {
        // 关键：用「上次请求的方向」取反，不读屏幕/Configuration。
        // 半透明窗口的 Configuration 会滞后；而屏幕万一还没转成目标方向时读屏幕宽高也会
        // 导致连续点都算成同一个方向。sAppliedOrientation 由自动定向与每次切换共同维护，
        // 是"用户想让屏幕朝哪个方向"的权威值，连点必定来回切换。
        int current = sAppliedOrientation;
        if (current == 0) {
            // 还没定向过（极少见）：用屏幕真实像素推断一次，不用滞后的 Configuration
            current = isScreenLandscape() ? 1 : 2;
        }
        sUserOrientation = (current == 1) ? 2 : 1;   // 横↔竖 互为反向
        autoOrientDone = true;                       // 用户选过，别再被分辨率判断覆盖
        applyUserOrientation(sUserOrientation);
        showTip(sUserOrientation == 1 ? "已切换为横屏" : "已切换为竖屏", true);
    }

    /** 读屏幕真实方向：优先用窗口/屏幕像素宽高，半透明 Activity 的 Configuration 不可靠。 */
    private boolean isScreenLandscape() {
        try {
            int w, h;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                WindowMetrics wm = getWindowManager().getCurrentWindowMetrics();
                w = wm.getBounds().width();
                h = wm.getBounds().height();
            } else {
                Point size = new Point();
                getWindowManager().getDefaultDisplay().getSize(size);
                w = size.x; h = size.y;
            }
            if (w > 0 && h > 0) return w > h;
        } catch (Throwable ignore) { }
        return getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
    }

    /** 屏幕方向交给下层不透明的 MainActivity 请求。
     *  本页是 windowIsTranslucent=true 的半透明窗口，自己 setRequestedOrientation 会被
     *  系统忽略/抛异常（"Only fullscreen opaque activities can request orientation"），
     *  小米上还会把窗口裁成一条居中竖屏窄带、屏幕却没转，于是两侧露出首页 + 黑色圆环。
     *  让宿主旋转后，本页作为半透明窗口跟随宿主方向并保持 match_parent 全屏，问题消失。
     *
     *  宿主被本页盖住时处于 paused，首次 setRequestedOrientation 有可能被系统挂起，
     *  所以延时补一次；反复调用是幂等的，不会导致来回翻转。 */
    private void applyOrientation(int mode) {
        sAppliedOrientation = mode;
        VideoOpenerPlugin.setHostOrientation(mode);
        handler.removeCallbacks(orientationRetry);
        if (mode == 1 || mode == 2) handler.postDelayed(orientationRetry, 300);
    }

    /** 宿主 paused 时首帧方向请求可能被挂起，补一次确保真正转过去。 */
    private final Runnable orientationRetry = () -> {
        if (!released && (sAppliedOrientation == 1 || sAppliedOrientation == 2)
                && sTop == this) {
            VideoOpenerPlugin.setHostOrientation(sAppliedOrientation);
        }
    };

    /** 用户手动点「横竖屏」按钮 —— 必须由前台播放页自己请求方向才立即生效。
     *
     *  899b739 为修首次竖屏露底，把方向请求整个委托给下层 MainActivity。但 MainActivity
     *  被半透明播放页盖住时处于 paused，setRequestedOrientation 会被系统挂起（"下次可见
     *  才生效"），于是按钮点了不转 —— 而首次自动定向时机很早、宿主还没稳定暂停，所以能用。
     *  Android 9(API28)+ 已移除"半透明 Activity 不得请求方向"的 onCreate 限制，前台请求
     *  完全合法且会立即触发整屏旋转。这里恢复由前台自己请求，并让宿主同步同一方向兜底。 */
    private void applyUserOrientation(int mode) {
        sAppliedOrientation = mode;
        requestOrientationEverywhere(mode);
        handler.removeCallbacks(orientationVerify);
        if (mode == 1 || mode == 2) handler.postDelayed(orientationVerify, 700);
    }

    /** 前台播放页 + 下层宿主同时请求同一方向：
     *  ① 前台自己 setRequestedOrientation —— 立即触发整屏旋转（真正让它转起来的路径）；
     *  ② 宿主同步同方向 —— 系统对半透明前台窗口会采用下层不透明 Activity 的方向，
     *     两者一致才不会被拉回、也不会把窗口裁成竖屏窄条（露底/黑圆环）。 */
    private void requestOrientationEverywhere(int mode) {
        try {
            if (mode == 1) setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE);
            else if (mode == 2) setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
            else setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        } catch (Throwable ignore) { }  // 极老设备(8.0/8.1)半透明窗口会拒绝，忽略后靠宿主设置
        VideoOpenerPlugin.setHostOrientation(mode);
    }

    /** 700ms 后实测屏幕真实方向；没转到位就前台 + 宿主再补请求一次，仍失败则给出明确反馈。 */
    private final Runnable orientationVerify = () -> {
        if (released || sTop != this) return;
        int mode = sAppliedOrientation;
        if (mode != 1 && mode != 2) return;
        if (isScreenLandscape() == (mode == 1)) return;      // 已转到位
        requestOrientationEverywhere(mode);                   // 再补一次
        handler.postDelayed(() -> {
            if (released || sTop != this) return;
            int m = sAppliedOrientation;
            if ((m == 1 || m == 2) && isScreenLandscape() != (m == 1)) {
                showTip("方向切换未生效，请再点一次", true);
            }
        }, 700);
    };

    /** 长按结束 / 进后台 / 页面销毁时恢复正常速度 */
    private void stopLongPress() {
        handler.removeCallbacks(startLongPress);
        if (!longPressing) return;
        longPressing = false;
        if (player != null) {
            try { player.setPlaybackParameters(PlaybackParameters.DEFAULT); } catch (Throwable ignore) { }
        }
        hideTip();
    }

    private void buildDrawer() {
        drawer = new LinearLayout(this);
        drawer.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xF51C1C1E);
        bg.setCornerRadius(dp(22));
        drawer.setBackground(bg);
        drawer.setVisibility(View.GONE);
        // 抽屉自身吞掉点击：点抽屉里的空白（格子间隙、头部留白）不应该把抽屉关掉
        drawer.setClickable(true);
        drawer.setOnClickListener(v -> { });

        // 头部：左侧 ✕，中间标题
        FrameLayout header = new FrameLayout(this);
        TextView close = new TextView(this);
        close.setText("✕");
        close.setTextColor(0xFFEDEDED);
        close.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        close.setGravity(Gravity.CENTER);
        close.setOnClickListener(v -> closeDrawer());
        FrameLayout.LayoutParams clp = new FrameLayout.LayoutParams(dp(46), dp(46),
                Gravity.START | Gravity.CENTER_VERTICAL);
        clp.leftMargin = dp(8);
        header.addView(close, clp);

        drawerTitle = new TextView(this);
        drawerTitle.setText("选集");
        drawerTitle.setTextColor(0xFFEDEDED);
        drawerTitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        drawerTitle.setGravity(Gravity.CENTER);
        header.addView(drawerTitle, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        drawer.addView(header, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, dp(58)));

        ScrollView scroll = new ScrollView(this);
        scroll.setVerticalScrollBarEnabled(false);
        grid = new GridLayout(this);
        grid.setColumnCount(COLS);
        grid.setPadding(dp(10), dp(4), dp(10), dp(22));
        scroll.addView(grid, new ScrollView.LayoutParams(
                ScrollView.LayoutParams.MATCH_PARENT, ScrollView.LayoutParams.WRAP_CONTENT));
        drawer.addView(scroll, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));

        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(dp(360),
                FrameLayout.LayoutParams.MATCH_PARENT, Gravity.END | Gravity.CENTER_VERTICAL);
        lp.setMargins(0, dp(14), dp(14), dp(14));
        root.addView(drawer, lp);
    }

    /** 按抽屉宽度算格子尺寸，铺满 COLS 列 */
    private void fillGrid(int drawerWidth) {
        grid.removeAllViews();
        if (episodes.isEmpty()) return;
        int gap = dp(8);
        int contentW = drawerWidth - dp(20);              // 左右 padding
        int itemW = (contentW - (COLS - 1) * gap) / COLS;
        if (itemW <= 0) return;

        for (int i = 0; i < episodes.size(); i++) {
            final int idx = episodes.get(i);
            boolean cur = idx == index;

            LinearLayout cell = new LinearLayout(this);
            cell.setOrientation(LinearLayout.VERTICAL);
            cell.setGravity(Gravity.CENTER);
            GradientDrawable cbg = new GradientDrawable();
            cbg.setColor(cur ? 0xFFB0512B : 0xFF303034);
            cbg.setCornerRadius(dp(10));
            cell.setBackground(cbg);
            cell.setClickable(true);
            cell.setOnClickListener(v -> onPickEpisode(idx));

            if (cur) {
                BarsView bars = new BarsView(this);
                LinearLayout.LayoutParams blp = new LinearLayout.LayoutParams(dp(14), dp(9));
                blp.bottomMargin = dp(2);
                cell.addView(bars, blp);
            }
            TextView num = new TextView(this);
            num.setText(String.valueOf(idx));
            num.setTextColor(cur ? Color.WHITE : 0xFFDDDDDD);
            num.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
            num.setGravity(Gravity.CENTER);
            cell.addView(num);

            GridLayout.LayoutParams glp = new GridLayout.LayoutParams(
                    GridLayout.spec(i / COLS), GridLayout.spec(i % COLS));
            glp.width = itemW;
            glp.height = itemW;
            glp.setMargins(gap / 2, gap / 2, gap / 2, gap / 2);
            grid.addView(cell, glp);
        }
    }

    // ------------------------------------------------------------ 选集抽屉

    private void openDrawer() {
        if (drawerOpened) return;
        drawerOpened = true;
        picking = false;
        if (playerView != null) playerView.hideController();
        topBar.setVisibility(View.GONE);
        if (epButtonFallback != null) epButtonFallback.setVisibility(View.GONE);

        applyDrawerGeometry();
        scrim.setVisibility(View.VISIBLE);
        drawer.setVisibility(View.VISIBLE);
        drawer.setTranslationX(drawerWidth());
        drawer.animate().translationX(0).setDuration(220).start();
    }

    /** 抽屉尺寸 + 格子 + 画面缩到左边（打开和旋转时都走这里） */
    private void applyDrawerGeometry() {
        int w = drawerWidth();
        FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) drawer.getLayoutParams();
        lp.width = w;
        lp.height = Math.max(dp(200), root.getHeight() - dp(28));
        drawer.setLayoutParams(lp);
        fillGrid(w);

        FrameLayout.LayoutParams vlp = (FrameLayout.LayoutParams) videoBox.getLayoutParams();
        vlp.width = Math.max(dp(220), root.getWidth() - w - dp(24));
        vlp.height = Math.round(root.getHeight() * 0.72f);
        vlp.gravity = Gravity.START | Gravity.CENTER_VERTICAL;
        vlp.leftMargin = dp(12);
        videoBox.setLayoutParams(vlp);
    }

    private void closeDrawer() {
        if (!drawerOpened) return;
        drawerOpened = false;
        picking = false;
        drawerTitle.setText("选集");
        handler.removeCallbacks(pickTimeout);
        scrim.setVisibility(View.GONE);
        drawer.animate().translationX(drawerWidth()).setDuration(200)
                .withEndAction(() -> drawer.setVisibility(View.GONE)).start();

        FrameLayout.LayoutParams vlp = (FrameLayout.LayoutParams) videoBox.getLayoutParams();
        vlp.width = FrameLayout.LayoutParams.MATCH_PARENT;
        vlp.height = FrameLayout.LayoutParams.MATCH_PARENT;
        vlp.gravity = Gravity.NO_GRAVITY;
        vlp.leftMargin = 0;
        videoBox.setLayoutParams(vlp);

        if (playerView != null) playerView.showController();
    }

    private int drawerWidth() {
        int max = Math.min(dp(360), Math.round(root.getWidth() * 0.52f));
        return Math.max(dp(240), max);
    }

    private void onPickEpisode(final int idx) {
        if (picking) return;
        if (idx == index) { closeDrawer(); return; }

        picking = true;
        drawerTitle.setText("正在准备第 " + idx + " 集…");
        // 交给 JS 准备这一集（下载/解密/写文件），成功后它会起新的播放页，本页随之结束
        VideoOpenerPlugin.notifyPick(idx);
        handler.postDelayed(pickTimeout, PICK_TIMEOUT_MS);
    }

    private final Runnable pickTimeout = () -> {
        if (!picking) return;
        picking = false;
        if (drawerTitle == null || !drawerOpened) return;
        drawerTitle.setText("加载失败，请重试");
        handler.postDelayed(() -> {
            if (drawerTitle != null && drawerOpened && !picking) drawerTitle.setText("选集");
        }, 2500);
    };

    // -------------------------------------------------------------- 播放

    private void startPlayback() {
        RenderersFactory renderersFactory = new DefaultRenderersFactory(this)
                .setEnableDecoderFallback(true);
        player = new ExoPlayer.Builder(this)
                .setRenderersFactory(renderersFactory)
                .build();
        playerView.setPlayer(player);

        DefaultDataSource.Factory dsFactory = new DefaultDataSource.Factory(this);
        ProgressiveMediaSource.Factory msFactory = new ProgressiveMediaSource.Factory(dsFactory);
        player.setMediaSource(msFactory.createMediaSource(MediaItem.fromUri(Uri.fromFile(file))));

        player.addListener(new Player.Listener() {
            @Override
            public void onPlaybackStateChanged(int state) {
                if (state == Player.STATE_ENDED) onEnded();
            }

            @Override
            public void onVideoSizeChanged(VideoSize videoSize) {
                autoOrientByVideo(videoSize);
            }

            @Override
            public void onPlayerError(PlaybackException error) {
                String msg = error.getErrorCodeName();
                if (error.getCause() != null && error.getCause().getMessage() != null) {
                    msg += " " + error.getCause().getMessage();
                }
                showTip("播放失败：" + msg, false);
                playerView.setOnClickListener(v -> exitToHome());
            }
        });

        player.setPlayWhenReady(true);
        player.prepare();
        // 切集/起播时立刻收起控制栏：否则它会在状态变化时自动弹出，
        // 半透明黑遮罩把刚出画的视频压暗好几秒（"屏幕黑黑的看去"）。
        playerView.hideController();
        if (topBar != null) topBar.setVisibility(View.GONE);
        if (epButtonFallback != null) epButtonFallback.setVisibility(View.GONE);
        showTip(index > 0 ? ("第 " + index + " 集") : "", true);
        startEndWatch();
    }

    /** 首帧拿到视频尺寸后自动定横/竖屏（竖屏短剧 1080x1920 → 竖屏，横屏片源 → 横屏）。
     *  带 90°/270° 旋转元数据的片源要把宽高换回来再判断；用户手动切过就听用户的。 */
    private void autoOrientByVideo(VideoSize size) {
        if (autoOrientDone || size == null || size.width <= 0 || size.height <= 0) return;
        autoOrientDone = true;
        int w = size.width, h = size.height;
        if (size.unappliedRotationDegrees == 90 || size.unappliedRotationDegrees == 270) {
            int t = w; w = h; h = t;
        }
        if (sUserOrientation != 0) applyOrientation(sUserOrientation);
        else applyOrientation(w > h ? 1 : 2);
    }

    /** 双击：暂停 / 继续 */
    private void togglePlayPause() {
        if (player == null || ended) return;
        if (player.getPlayWhenReady()) {
            player.pause();
            showTip("已暂停 · 双击继续", false);
        } else {
            hideTip();
            player.play();
        }
    }

    // ------------------------------------------------------ 滑动快进 / 快退

    /** 手势层识别出水平滑动：只在画面中间区域、且横向位移明显时进入 seek 模式。
     *  顶部返回栏、底部进度条/按钮区域不接管，避免和控件冲突。 */
    private boolean onSeekScroll(MotionEvent e1, MotionEvent e2) {
        if (drawerOpened || longPressing || episodeSwiping || player == null || ended || e1 == null || e2 == null) return false;
        float dx = e2.getX() - e1.getX();
        float dy = e2.getY() - e1.getY();
        long dur = player.getDuration();
        if (dur <= 0) return false;

        if (!seeking) {
            if (Math.abs(dx) < dp(14) || Math.abs(dx) < Math.abs(dy) * 1.15f) return false;
            float h = playerView.getHeight();
            float w = playerView.getWidth();
            if (h > 0 && (e1.getY() < h * 0.12f || e1.getY() > h * 0.80f)) return false;
            // 屏幕左右边缘留给系统的侧滑返回手势，避免快进/快退和"返回"抢手势
            if (w > 0 && (e1.getX() < dp(28) || e1.getX() > w - dp(28))) return false;
            seeking = true;
            seekStartPos = player.getCurrentPosition();
            seekStartX = e1.getX();
            handler.removeCallbacks(hideSeekBox);
            playerView.hideController();
            hideTip();
            seekBox.setVisibility(View.VISIBLE);
        }
        updateSeekPreview(e2.getX());
        return true;
    }

    private void updateSeekPreview(float x) {
        long dur = player.getDuration();
        if (dur <= 0) return;
        float width = Math.max(1f, playerView.getWidth());
        // 手指划过整个屏宽 ≈ 最多拖动 2 分钟（短剧一集通常 1~3 分钟，够用）
        long span = Math.min(dur, 120000L);
        long delta = Math.round((x - seekStartX) / width * span);
        long maxPos = Math.max(0, dur - 500);     // 别一滑到底就触发"播完→下一集"
        long target = Math.max(0, Math.min(maxPos, seekStartPos + delta));
        seekTargetPos = target;

        long diff = target - seekStartPos;
        seekDeltaText.setText(diff >= 0
                ? "▶▶  快进 +" + fmtTime(diff)
                : "◀◀  快退 -" + fmtTime(-diff));
        seekTimeText.setText(fmtTime(target) + "  /  " + fmtTime(dur));

        FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) seekFill.getLayoutParams();
        lp.width = Math.round(dp(SEEK_BAR_W_DP) * (float) target / dur);
        seekFill.setLayoutParams(lp);
    }

    /** 松手才真正 seek（拖动过程中不 seek，避免边滑边解码卡顿，和 B 站一致） */
    private void finishSeek(boolean apply) {
        if (!seeking) return;
        seeking = false;
        if (apply && player != null) player.seekTo(seekTargetPos);
        handler.removeCallbacks(hideSeekBox);
        handler.postDelayed(hideSeekBox, 350);
    }

    private static String fmtTime(long ms) {
        long s = Math.max(0, ms) / 1000;
        long m = s / 60, ss = s % 60;
        if (m >= 60) return String.format("%d:%02d:%02d", m / 60, m % 60, ss);
        return String.format("%02d:%02d", m, ss);
    }

    // ------------------------------------------------------ 上/下滑切集

    /** 数组顺序上的上一集 vid_index；已是第一集返回 0 */
    private int prevIndex() {
        int pos = episodes.indexOf(index);
        if (pos > 0) return episodes.get(pos - 1);
        return (total > 0 && index > 1) ? index - 1 : 0;
    }

    /** 纵向滑动为主时进入切集模式：上滑=下一集，下滑=上一集（按用户要求）。
     *  只在画面中间的"有效区"内响应，避开顶部返回栏、底部进度条/按钮和左右系统手势边缘。 */
    private boolean onEpisodeSwipe(MotionEvent e1, MotionEvent e2) {
        if (drawerOpened || longPressing || seeking || player == null || ended
                || e1 == null || e2 == null) return false;
        float dx = e2.getX() - e1.getX();
        float dy = e2.getY() - e1.getY();

        if (!episodeSwiping) {
            if (Math.abs(dy) < dp(28) || Math.abs(dy) < Math.abs(dx) * 1.15f) return false;
            float w = playerView.getWidth(), h = playerView.getHeight();
            // 有效区（对应画面主体）：左右各留 15%、顶部 10%、底部 18%，避免边界误触
            if (w > 0) {
                float marginX = Math.max(dp(28), w * 0.15f);
                if (e1.getX() < marginX || e1.getX() > w - marginX) return false;
            }
            if (h > 0 && (e1.getY() < h * 0.10f || e1.getY() > h * 0.82f)) return false;
            episodeSwiping = true;
            handler.removeCallbacks(hideSwipeBox);
            playerView.hideController();
            hideTip();
        }
        updateSwipePreview(dy);
        return true;
    }

    private void updateSwipePreview(float dy) {
        boolean up = dy < 0;                       // 手指向上滑 → 下一集
        int target = up ? nextIndex() : prevIndex();
        swipeIsPrev = !up;
        swipeTargetIndex = target;
        if (target <= 0) {
            showSwipeTip(swipeIsPrev ? "已经是第一集" : "已经是最后一集");
        } else {
            showSwipeTip((up ? "↑ 松手看下一集" : "↓ 松手看上一集") + "   第 " + target + " 集");
        }
    }

    private void showSwipeTip(String text) {
        if (swipeBox == null) return;
        swipeBox.setText(text);
        swipeBox.setVisibility(View.VISIBLE);
        swipeBox.animate().cancel();
        swipeBox.setAlpha(1f);
        handler.removeCallbacks(hideSwipeBox);
    }

    /** 松手才真正切集；首集/末集只提示不动作。 */
    private void finishSwipe(boolean apply) {
        if (!episodeSwiping) return;
        episodeSwiping = false;
        handler.removeCallbacks(hideSwipeBox);
        if (!apply) { handler.postDelayed(hideSwipeBox, 300); return; }

        int target = swipeTargetIndex;
        if (target <= 0) {
            showSwipeTip(swipeIsPrev ? "已经是第一集" : "已经是最后一集");
            handler.postDelayed(hideSwipeBox, 1200);
            return;   // 边界：不切集
        }
        showSwipeTip("正在切换第 " + target + " 集…");
        handler.postDelayed(hideSwipeBox, 1200);

        // 优先用已经预下载好的文件直切（秒开），否则交给 JS 下载解密后起新播放页
        String armed = VideoOpenerPlugin.takeArmed(target);
        if (armed != null) launchNext(target, armed);
        else VideoOpenerPlugin.notifyPick(target);
    }

    // ------------------------------------------------- 播完检测（看门狗）

    private long lastPos = -1;
    private int stallCount = 0;

    /** ExoPlayer 偶尔会在文件末尾停在 READY 而进不了 STATE_ENDED（末尾几百毫秒读不到
     *  数据时就会这样），那样就永远不会自动连播——"偶尔播完不接下一集"就是这个。
     *  这里每 400ms 巡检：STATE_ENDED、或已到结尾且 1 秒没有推进，都判定播放结束。
     *  之后拖动进度条到末尾之所以又能接下一集，是因为 seek 会重新触发一次状态变化。 */
    private final Runnable endWatch = new Runnable() {
        @Override
        public void run() {
            if (player == null || ended) return;
            long dur = player.getDuration();
            long pos = player.getCurrentPosition();
            int state = player.getPlaybackState();

            boolean done = state == Player.STATE_ENDED;
            if (!done && dur > 0 && player.getPlayWhenReady() && pos >= dur - 500) {
                if (pos == lastPos && !player.isPlaying()) stallCount++;
                else stallCount = 0;
                if (stallCount >= 2) done = true;
            } else if (!done) {
                stallCount = 0;
            }
            lastPos = pos;

            if (done) { onEnded(); return; }
            handler.postDelayed(this, 400);
        }
    };

    private void startEndWatch() {
        handler.removeCallbacks(endWatch);
        lastPos = -1;
        stallCount = 0;
        handler.postDelayed(endWatch, 600);
    }

    /** 数组顺序上的下一集 vid_index；没有下一集返回 0 */
    private int nextIndex() {
        int pos = episodes.indexOf(index);
        if (pos >= 0) return pos + 1 < episodes.size() ? episodes.get(pos + 1) : 0;
        return (total > 0 && index < total) ? index + 1 : 0;
    }

    /** 播完：优先用「已经预下载好的下一集」直接切（纯原生，完全不依赖 JS 是否响应） */
    private void onEnded() {
        if (ended) return;
        ended = true;
        handler.removeCallbacks(endWatch);
        handler.removeCallbacks(endedRetry);

        int next = nextIndex();
        if (next <= 0) {
            showTip("已经是最后一集", false);
            playerView.setOnClickListener(v -> exitToHome());
            return;
        }

        String armed = VideoOpenerPlugin.takeArmed(next);
        if (armed != null) {
            showTip("正在播放第 " + next + " 集…", false);
            launchNext(next, armed);
            return;
        }

        // 没预下载好就退回 JS：由 JS 下载、解密、写文件后再起新的播放页
        showTip("正在播放下一集…", false);
        VideoOpenerPlugin.notifyEnded(index);
        // 兜底：如果 JS 那边迟迟没有起新页面（事件丢失、下载失败），至少给一个可点的重试
        handler.removeCallbacks(endedRetry);
        handler.postDelayed(endedRetry, 20000);
    }

    private final Runnable endedRetry = () -> {
        if (!ended || isFinishing() || sTop != this || playerView == null) return;
        showTip("下一集准备超时，点一下屏幕重试", false);
        playerView.setOnClickListener(v -> {
            playerView.setOnClickListener(null);
            ended = false;
            onEnded();
        });
    };

    private void launchNext(int next, String path) {
        Intent intent = new Intent(this, PlayerActivity.class);
        intent.putExtra("path", path);
        intent.putExtra("index", next);
        intent.putExtra("total", episodes.isEmpty() ? total : episodes.size());
        JSONArray arr = new JSONArray();
        for (Integer e : episodes) arr.put(e);
        intent.putExtra("episodes", arr.toString());
        intent.putExtra("title", seriesTitle);
        startActivity(intent);
        // 让 JS 同步到正在播的集数，并继续预下载再下一集（这里不是 onCreate，允许预下载）
        VideoOpenerPlugin.notifyPlaying(next, false);
        finish();
    }

    private void showTip(String text, boolean fadeOut) {
        if (tip == null) return;
        if (text == null || text.isEmpty()) { tip.setVisibility(View.GONE); return; }
        tip.setText(text);
        tip.setVisibility(View.VISIBLE);
        tip.animate().cancel();
        tip.setAlpha(1f);
        if (fadeOut) handler.postDelayed(this::hideTip, TIP_MS);
    }

    private void hideTip() {
        if (tip == null || tip.getVisibility() != View.VISIBLE) return;
        tip.animate().cancel();
        tip.animate().alpha(0f).setDuration(500).withEndAction(() -> {
            if (tip != null) tip.setVisibility(View.GONE);
        }).start();
    }

    private void hideSystemBars() {
        // 根因（已用截图像素确认）：白条颜色 (250,250,250) 等于首页网页背景 #f6f7f9，
        // 不是系统栏也不是挖孔。播放页是 windowIsTranslucent=true 的半透明窗口，
        // 横屏时系统按 insets 把窗口左边让出约 5% 宽，那块没被本窗口覆盖，透出了
        // 底下首页 WebView 的浅灰底。SHORT_EDGES 对半透明窗口会被系统降级，所以
        // 之前三次改 cutout 都无效。
        //
        // 正解：FLAG_LAYOUT_NO_LIMITS 让窗口无视所有 insets 铺满整屏（含左侧那条），
        // 本页 root 是黑色 MATCH_PARENT，会把那块彻底盖成黑色。
        // 同时用标准 setAttributes 写法再设一次 SHORT_EDGES 覆盖挖孔区。
        try {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS);
        } catch (Throwable ignore) { }
        if (Build.VERSION.SDK_INT >= 27) {
            try {
                WindowManager.LayoutParams lp = getWindow().getAttributes();
                lp.layoutInDisplayCutoutMode =
                        WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                getWindow().setAttributes(lp);
            } catch (Throwable ignore) { }
        }
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (c != null) {
            c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            c.hide(WindowInsetsCompat.Type.systemBars());
        }
    }

    /** 关键：播放页盖在 WebView 上时，WebView 里的 JS 还负责「下载并准备下一集」。
     *  但 Chromium 会在宿主不可见时把渲染进程降级，JS 的网络请求与回调被挂起 ——
     *  那正是"播完不连播、点选集没反应，退出播放页才突然下载并弹回来"的原因。
     *  这里主动把 WebView 唤醒（resumeTimers + onResume），并配合 theme 的
     *  windowIsTranslucent（宿主只 onPause 不 onStop），让 JS 在播放期间照常工作。 */
    private void keepWebViewAlive() {
        try {
            VideoOpenerPlugin p = VideoOpenerPlugin.getInstance();
            if (p == null || p.getBridge() == null) return;
            android.webkit.WebView wv = p.getBridge().getWebView();
            if (wv == null) return;
            wv.resumeTimers();
            wv.onResume();
        } catch (Throwable ignore) { }
    }

    // --------------------------------------------------------- 生命周期

    /** 用户主动离开播放页（返回键 / 系统侧滑返回手势 / 左上角返回 / 播放失败后点击）。
     *  先通知 WebView 切回首页「浏览」，再关闭本页：否则 WebView 仍停在黑底的播放 tab，
     *  用户再按一次返回就直接退出 APP，看起来像"手势后退把 APP 退掉了"。
     *  注意：自动连播 launchNext 里的 finish 不能走这里，否则切集会跳回浏览页。 */
    private void exitToHome() {
        sUserOrientation = 0;   // 退出播放页后，下次打开新剧重新按分辨率自动判断
        sAppliedOrientation = 0;
        handler.removeCallbacks(orientationRetry);
        handler.removeCallbacks(orientationVerify);
        // 播放页自己也借了方向，离开时一并还回去，否则首页会被锁在横/竖屏
        try { setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED); } catch (Throwable ignore) { }
        VideoOpenerPlugin.setHostOrientation(0);
        VideoOpenerPlugin.notifyLeave();
        // 显式把主界面带回前台：有些启动方式下播放页是单独 task，只 finish 会直接退回桌面，
        // 看起来就像"后退手势把 APP 退掉了"。CLEAR_TOP 会复用已有的主界面实例。
        try {
            Intent home = new Intent(this, MainActivity.class);
            home.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            startActivity(home);
        } catch (Throwable ignore) { }
        finish();
    }

    @Override
    public void onBackPressed() {
        if (drawerOpened) { closeDrawer(); return; }
        if (longPressing) { stopLongPress(); return; }
        if (episodeSwiping) { finishSwipe(false); return; }
        if (seeking) { finishSeek(false); return; }
        exitToHome();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        // 竖→横旋转后挖孔从顶部挪到侧边，cutout 模式与系统栏 insets 都要按新方向
        // 重新应用：立刻再隐藏一次，并延后一帧补一次，覆盖 ROM 旋转动画结束后的重发。
        hideSystemBars();
        handler.postDelayed(this::hideSystemBars, 300);
        // 旋转后抽屉与画面尺寸都要重算（不要 close+open，动画会互相取消）
        if (drawerOpened) {
            drawer.animate().cancel();
            drawer.setVisibility(View.VISIBLE);
            drawer.setTranslationX(0);
            root.post(this::applyDrawerGeometry);
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        // 切后台不再暂停播放：保持和原来一样继续播放。
        // 只清理手势的临时状态，避免长按倍速/上下滑在后台残留。
        stopLongPress();
        if (episodeSwiping) finishSwipe(false);
    }

    @Override
    protected void onResume() {
        super.onResume();
        hideSystemBars();
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        keepWebViewAlive();
    }

    @Override
    protected void onDestroy() {
        releasePlayer();
        // sTop == this 表示没有新播放页接管（用户真的离开 / 本页被系统回收）。
        // 自动连播时新页 onCreate 会先把 sTop 指向自己并 finish() 旧页，
        // 旧页销毁时 sTop 已不是自己 —— 这里归还方向不会让连播闪一下旋转。
        if (sTop == this) {
            sTop = null;
            sAppliedOrientation = 0;
            handler.removeCallbacks(orientationRetry);
            handler.removeCallbacks(orientationVerify);
            VideoOpenerPlugin.setHostOrientation(0);
            // 真正离开播放页：撤掉底层首页的黑遮罩。
            try { MainActivity.setPlayShade(false); } catch (Throwable ignore) { }
        }
        super.onDestroy();
    }

    private void releasePlayer() {
        if (released) return;
        released = true;
        stopLongPress();
        handler.removeCallbacksAndMessages(null);
        if (playerView != null) playerView.setPlayer(null);
        if (player != null) {
            try { player.release(); } catch (Throwable ignore) { }
            player = null;
        }
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    /** 选集里当前集的「正在播放」三根小竖条 */
    private static class BarsView extends View {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);

        BarsView(Context c) {
            super(c);
            paint.setColor(Color.WHITE);
        }

        @Override
        protected void onDraw(Canvas canvas) {
            float w = getWidth();
            float h = getHeight();
            float bw = w / 5f;
            float[] hs = {0.55f, 1f, 0.72f};
            for (int i = 0; i < 3; i++) {
                float bh = h * hs[i];
                float left = i * (bw * 1.5f);
                canvas.drawRoundRect(left, h - bh, left + bw, h, bw / 2f, bw / 2f, paint);
            }
        }
    }
}
