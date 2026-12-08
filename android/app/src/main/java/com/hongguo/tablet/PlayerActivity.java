package com.hongguo.tablet;

import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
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

import java.io.File;

/**
 * 内置播放页：只有一条播放路径 —— ExoPlayer + SurfaceView + MediaCodec 硬件解码。
 *
 * 为什么是这条路（真机四路对比结论）：片源是 HEVC Main 1080x1920 30fps，
 * 小米平板 7 上 c2.qti.hevc.decoder 硬件解码直出 Surface，零拷贝、占用最低、
 * 画质最好，还自带进度条/拖动/倍速。软解（libVLC/ffmpeg）最费电，已移除。
 *
 * 本页刻意保持极简：没有诊断文字、没有切换按钮，只有画面 + 系统风格的控制器。
 * 播放期间保持屏幕常亮，播完自动通知 JS 准备下一集（见 VideoOpenerPlugin）。
 */
public class PlayerActivity extends AppCompatActivity {

    /** 当前最上层的播放页。自动连播时新页面会把旧页面结束掉，避免堆栈里堆一串播放页。 */
    private static PlayerActivity sTop;

    private static final int TIP_MS = 2600;

    private ExoPlayer player;
    private PlayerView playerView;
    private TextView tip;
    private final Handler handler = new Handler(Looper.getMainLooper());

    private File file;
    private int index = 0;
    private int total = 0;
    private boolean ended = false;
    private boolean released = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // 播放期间不要锁屏/息屏
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        String path = getIntent().getStringExtra("path");
        index = getIntent().getIntExtra("index", 0);
        total = getIntent().getIntExtra("total", 0);
        file = path == null ? null : new File(path);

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

    private void buildUi() {
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        setContentView(root);

        playerView = new PlayerView(this);
        // 触摸显示/隐藏控制器（拖动、倍速、暂停都在这里）
        playerView.setUseController(true);
        playerView.setControllerShowTimeoutMs(3200);
        // 首帧之前的 shutter 设透明，避免它盖住视频图层（老机型上出现过全黑）
        playerView.setShutterBackgroundColor(Color.TRANSPARENT);
        playerView.setBackgroundColor(Color.TRANSPARENT);
        playerView.setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING);
        root.addView(playerView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        tip = new TextView(this);
        tip.setTextColor(Color.WHITE);
        tip.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        tip.setShadowLayer(6f, 0f, 1f, Color.BLACK);
        tip.setPadding(dp(20), dp(14), dp(20), dp(14));
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.TOP | Gravity.START);
        lp.setMargins(dp(28), dp(18), 0, 0);
        root.addView(tip, lp);
    }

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
            public void onRenderedFirstFrame() {
                hideTip();
            }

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
                setTapToExit();
            }
        });

        player.setPlayWhenReady(true);
        player.prepare();
        showTip(index > 0 ? ("第 " + index + " 集") : "", true);
    }

    /** 播完：通知 JS 准备下一集（JS 侧会起新的播放页，本页随之结束） */
    private void onEnded() {
        if (ended) return;
        ended = true;
        if (index > 0 && total > 0 && index >= total) {
            showTip("已经是最后一集", false);
            setTapToExit();
            return;
        }
        String next = (index > 0) ? ("正在播放第 " + (index + 1) + " 集…") : "正在播放下一集…";
        showTip(next, false);
        VideoOpenerPlugin.notifyEnded(index);
    }

    private void setTapToExit() {
        if (playerView == null) return;
        playerView.setOnClickListener(v -> finish());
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

    @Override
    protected void onResume() {
        super.onResume();
        hideSystemBars();
        // 回到前台继续常亮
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
}
