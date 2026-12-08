package com.hongguo.tablet;

import android.content.Context;
import android.content.res.Configuration;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.GridLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.RenderersFactory;
import androidx.media3.exoplayer.source.ProgressiveMediaSource;
import androidx.media3.ui.PlayerView;

import org.json.JSONArray;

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

    private static final int TIP_MS = 2600;
    private static final int PICK_TIMEOUT_MS = 25000;

    private ExoPlayer player;
    private PlayerView playerView;
    private FrameLayout root;
    private FrameLayout videoBox;
    private LinearLayout topBar;
    private LinearLayout drawer;
    private GridLayout grid;
    private TextView drawerTitle;
    private TextView epButtonFallback;
    private TextView tip;
    private final Handler handler = new Handler(Looper.getMainLooper());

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
        hideSystemBars();

        if (file == null || !file.exists() || file.length() <= 0) {
            showTip("视频文件不存在，请返回重试", false);
            return;
        }
        startPlayback();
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

        playerView = new PlayerView(this);
        playerView.setUseController(true);
        playerView.setControllerShowTimeoutMs(4000);
        playerView.setShutterBackgroundColor(Color.TRANSPARENT);
        playerView.setBackgroundColor(Color.TRANSPARENT);
        playerView.setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING);
        // 中央的上一集/下一集/快进/快退用不上，去掉免得误触
        playerView.setShowNextButton(false);
        playerView.setShowPreviousButton(false);
        playerView.setShowRewindButton(false);
        playerView.setShowFastForwardButton(false);
        videoBox.addView(playerView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        buildTopBar();
        buildEpisodeButton();
        buildDrawer();

        // 顶部返回栏跟着控制器一起显示/隐藏（用匿名类避免两个重载的歧义）
        playerView.setControllerVisibilityListener(new PlayerView.ControllerVisibilityListener() {
            @Override
            public void onVisibilityChanged(int visibility) {
                boolean show = visibility == View.VISIBLE && !drawerOpened;
                if (topBar != null) topBar.setVisibility(show ? View.VISIBLE : View.GONE);
                if (epButtonFallback != null) epButtonFallback.setVisibility(show ? View.VISIBLE : View.GONE);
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
        back.setOnClickListener(v -> finish());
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

    private void buildDrawer() {
        drawer = new LinearLayout(this);
        drawer.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xF51C1C1E);
        bg.setCornerRadius(dp(22));
        drawer.setBackground(bg);
        drawer.setVisibility(View.GONE);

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
        grid.setColumnCount(4);
        grid.setPadding(dp(12), dp(4), dp(12), dp(24));
        scroll.addView(grid, new ScrollView.LayoutParams(
                ScrollView.LayoutParams.MATCH_PARENT, ScrollView.LayoutParams.WRAP_CONTENT));
        drawer.addView(scroll, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));

        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(dp(360),
                FrameLayout.LayoutParams.MATCH_PARENT, Gravity.END | Gravity.CENTER_VERTICAL);
        lp.setMargins(0, dp(14), dp(14), dp(14));
        root.addView(drawer, lp);
    }

    /** 按抽屉宽度算格子尺寸，铺 4 列 */
    private void fillGrid(int drawerWidth) {
        grid.removeAllViews();
        if (episodes.isEmpty()) return;
        int gap = dp(10);
        int contentW = drawerWidth - dp(24);              // 左右 padding
        int itemW = (contentW - 3 * gap) / 4;
        if (itemW <= 0) return;

        for (int i = 0; i < episodes.size(); i++) {
            final int idx = episodes.get(i);
            boolean cur = idx == index;

            LinearLayout cell = new LinearLayout(this);
            cell.setOrientation(LinearLayout.VERTICAL);
            cell.setGravity(Gravity.CENTER);
            GradientDrawable cbg = new GradientDrawable();
            cbg.setColor(cur ? 0xFFB0512B : 0xFF303034);
            cbg.setCornerRadius(dp(12));
            cell.setBackground(cbg);
            cell.setClickable(true);
            cell.setOnClickListener(v -> onPickEpisode(idx));

            if (cur) {
                BarsView bars = new BarsView(this);
                LinearLayout.LayoutParams blp = new LinearLayout.LayoutParams(dp(16), dp(10));
                blp.bottomMargin = dp(3);
                cell.addView(bars, blp);
            }
            TextView num = new TextView(this);
            num.setText(String.valueOf(idx));
            num.setTextColor(cur ? Color.WHITE : 0xFFDDDDDD);
            num.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
            num.setGravity(Gravity.CENTER);
            cell.addView(num);

            GridLayout.LayoutParams glp = new GridLayout.LayoutParams(
                    GridLayout.spec(i / 4), GridLayout.spec(i % 4));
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

        applyDrawerGeometry();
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
            public void onPlayerError(PlaybackException error) {
                String msg = error.getErrorCodeName();
                if (error.getCause() != null && error.getCause().getMessage() != null) {
                    msg += " " + error.getCause().getMessage();
                }
                showTip("播放失败：" + msg, false);
                playerView.setOnClickListener(v -> finish());
            }
        });

        player.setPlayWhenReady(true);
        player.prepare();
        showTip(index > 0 ? ("第 " + index + " 集") : "", true);
    }

    /** 播完：通知 JS 准备下一集（JS 会起新的播放页，本页随之结束） */
    private void onEnded() {
        if (ended) return;
        ended = true;
        int pos = episodes.indexOf(index);
        boolean last = pos >= 0 ? pos + 1 >= episodes.size() : (total > 0 && index >= total);
        if (last) {
            showTip("已经是最后一集", false);
            playerView.setOnClickListener(v -> finish());
            return;
        }
        showTip("正在播放下一集…", false);
        VideoOpenerPlugin.notifyEnded(index);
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
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (c != null) {
            c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            c.hide(WindowInsetsCompat.Type.systemBars());
        }
    }

    // --------------------------------------------------------- 生命周期

    @Override
    public void onBackPressed() {
        if (drawerOpened) { closeDrawer(); return; }
        super.onBackPressed();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        // 旋转后抽屉与画面尺寸都要重算（不要 close+open，动画会互相取消）
        if (drawerOpened) {
            drawer.animate().cancel();
            drawer.setVisibility(View.VISIBLE);
            drawer.setTranslationX(0);
            root.post(this::applyDrawerGeometry);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        hideSystemBars();
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    @Override
    protected void onDestroy() {
        releasePlayer();
        if (sTop == this) sTop = null;
        super.onDestroy();
    }

    private void releasePlayer() {
        if (released) return;
        released = true;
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
