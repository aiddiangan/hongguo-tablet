package com.hongguo.tablet;

import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.LayoutInflater;
import android.view.TextureView;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import androidx.appcompat.app.AppCompatActivity;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.RenderersFactory;
import androidx.media3.exoplayer.source.ProgressiveMediaSource;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.ui.PlayerView;

import org.videolan.libvlc.LibVLC;
import org.videolan.libvlc.Media;
import org.videolan.libvlc.MediaPlayer;
import org.videolan.libvlc.util.VLCVideoLayout;

import java.io.File;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * 内置播放页。
 *
 * 背景：红果短剧片源基本是 HEVC。WebView 不支持 HEVC；系统/第三方播放器在部分平板
 * 上也解不出来（有的机型根本没有 HEVC 解码器，有的注册了却只输出黑帧、不报错）。
 * 所以我方自己内置解码器：
 *   vlc-sw  libVLC + ffmpeg 软解（默认，最稳，不依赖设备能力）
 *   vlc-hw  libVLC 走硬件解码（省电）
 *   exo     ExoPlayer（media3，带解码器回退）
 *   sys     交给外部系统播放器
 * 出错或 8 秒无画面会自动往下一个方案降级，用户也能手动切换，方便定位机型差异。
 */
public class PlayerActivity extends AppCompatActivity {

    private static final String[] CHAIN = {"vlc-sw", "vlc-hw", "exo"};

    private File file;
    private String diagBase = "";
    private String state = "";
    private String trackInfo = "";
    private String probe = "";

    private ScrollView diagScroll;
    private TextView diag;
    private boolean diagExpanded = false;
    private boolean firstFrame = false;

    private FrameLayout videoHost;
    private LinearLayout bar;
    private String currentMode = "";

    private final Handler handler = new Handler(Looper.getMainLooper());

    private LibVLC libVlc;
    private MediaPlayer vlcPlayer;
    private ExoPlayer exoPlayer;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        String path = getIntent().getStringExtra("path");
        diagBase = getIntent().getStringExtra("diag");
        if (diagBase == null) diagBase = "";
        int badChunk = getIntent().getIntExtra("badChunk", -1);
        if (badChunk >= 0) diagBase = diagBase + "\n写文件: 第" + badChunk + "块损坏";

        buildUi();

        if (path == null) {
            state = "错误：没有视频路径";
            render();
            return;
        }
        file = new File(path);
        trackInfo = inspectTracks(file);
        playMode("vlc-sw");
    }

    // ---------------------------------------------------------------- UI

    private void buildUi() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.BLACK);

        diagScroll = new ScrollView(this);
        diagScroll.setBackgroundColor(Color.parseColor("#22000000"));
        diag = new TextView(this);
        diag.setTextColor(Color.parseColor("#FFCC00"));
        diag.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10);
        diag.setTypeface(android.graphics.Typeface.MONOSPACE);
        diag.setMaxLines(4);
        int pad = dp(6);
        diag.setPadding(pad, pad, pad, pad);
        diag.setOnClickListener(v -> {
            diagExpanded = !diagExpanded;
            render();
        });
        diagScroll.addView(diag, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT));
        root.addView(diagScroll, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        videoHost = new FrameLayout(this);
        // 用可辨识的深蓝灰，而不是纯黑：如果这块颜色都看不见，说明整个容器被挡住了
        videoHost.setBackgroundColor(Color.parseColor("#1B2430"));
        root.addView(videoHost, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));

        HorizontalScrollView barScroll = new HorizontalScrollView(this);
        bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setPadding(dp(4), dp(4), dp(4), dp(4));
        barScroll.addView(bar, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        root.addView(barScroll, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        setContentView(root);
        buildButtons();
    }

    private void buildButtons() {
        bar.removeAllViews();
        addButton("软解", "vlc-sw");
        addButton("硬解", "vlc-hw");
        addButton("Exo", "exo");
        addButton("系统", "sys");
        addButton("重播", "__replay");
    }

    private void addButton(String label, final String mode) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        boolean active = mode.equals(currentMode);
        b.setTextColor(active ? Color.BLACK : Color.WHITE);
        b.setBackgroundColor(active ? Color.parseColor("#3FAE42") : Color.parseColor("#333333"));
        b.setPadding(dp(14), dp(2), dp(14), dp(2));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.rightMargin = dp(6);
        b.setLayoutParams(lp);
        b.setOnClickListener(v -> {
            if ("__replay".equals(mode)) playMode(currentMode.isEmpty() ? "vlc-sw" : currentMode);
            else playMode(mode);
        });
        bar.addView(b);
    }

    private int dp(int v) {
        return (int) (v * getResources().getDisplayMetrics().density);
    }

    // ------------------------------------------------------------- diag 文本

    private void render() {
        String text = state
                + (currentMode.isEmpty() ? "" : ("\n模式: " + modeLabel(currentMode) + (firstFrame ? " · 已出画" : "")))
                + (file == null ? "" : ("\n文件: " + file.length() + " B"))
                + (trackInfo.isEmpty() ? "" : ("\n" + trackInfo))
                + (probe.isEmpty() ? "" : ("\n" + probe))
                + (diagBase.isEmpty() ? "" : ("\n" + diagBase));
        diag.setText(text);
        diag.setMaxLines(diagExpanded ? Integer.MAX_VALUE : 4);
        int h = diagExpanded
                ? (int) (getResources().getDisplayMetrics().heightPixels * 0.45f)
                : LinearLayout.LayoutParams.WRAP_CONTENT;
        LinearLayout.LayoutParams lp = (LinearLayout.LayoutParams) diagScroll.getLayoutParams();
        lp.height = h;
        diagScroll.setLayoutParams(lp);
        diagScroll.post(() -> diagScroll.scrollTo(0, 0));
        buildButtons();
    }

    private String modeLabel(String mode) {
        if ("vlc-sw".equals(mode)) return "libVLC 软解";
        if ("vlc-hw".equals(mode)) return "libVLC 硬解";
        if ("exo".equals(mode)) return "ExoPlayer";
        if ("sys".equals(mode)) return "系统播放器";
        return mode;
    }

    private String inspectTracks(File f) {
        StringBuilder sb = new StringBuilder();
        MediaExtractor ex = new MediaExtractor();
        try {
            ex.setDataSource(f.getAbsolutePath());
            int n = ex.getTrackCount();
            sb.append("轨道 ").append(n);
            for (int i = 0; i < n; i++) {
                MediaFormat fmt = ex.getTrackFormat(i);
                String mime = fmt.containsKey(MediaFormat.KEY_MIME) ? fmt.getString(MediaFormat.KEY_MIME) : "?";
                sb.append("\n· ").append(mime);
                if (mime != null && mime.startsWith("video/")) {
                    int w = fmt.containsKey(MediaFormat.KEY_WIDTH) ? fmt.getInteger(MediaFormat.KEY_WIDTH) : 0;
                    int h = fmt.containsKey(MediaFormat.KEY_HEIGHT) ? fmt.getInteger(MediaFormat.KEY_HEIGHT) : 0;
                    sb.append(' ').append(w).append('x').append(h);
                    try {
                        if (fmt.containsKey("profile")) sb.append(" p=").append(fmt.getInteger("profile"));
                        if (fmt.containsKey("level")) sb.append(" l=").append(fmt.getInteger("level"));
                    } catch (Throwable ignore) {
                    }
                    ByteBuffer csd = fmt.containsKey("csd-0") ? fmt.getByteBuffer("csd-0") : null;
                    sb.append(" csd=").append(csd == null ? 0 : csd.remaining());
                    sb.append(" 解码器:").append(codecSupport(mime));
                }
            }
        } catch (Throwable t) {
            sb.append("轨道解析失败: ").append(t.getClass().getSimpleName());
        } finally {
            try {
                ex.release();
            } catch (Throwable ignore) {
            }
        }
        return sb.toString();
    }

    private String codecSupport(String mime) {
        StringBuilder sb = new StringBuilder();
        try {
            MediaCodecList list = new MediaCodecList(MediaCodecList.REGULAR_CODECS);
            for (MediaCodecInfo ci : list.getCodecInfos()) {
                if (ci.isEncoder()) continue;
                for (String t : ci.getSupportedTypes()) {
                    if (t.equalsIgnoreCase(mime)) {
                        sb.append(ci.getName());
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && ci.isHardwareAccelerated()) {
                            sb.append("(hw)");
                        }
                        sb.append(' ');
                        break;
                    }
                }
            }
        } catch (Throwable t) {
            sb.append("查询失败");
        }
        if (sb.length() == 0) sb.append("无");
        return sb.toString();
    }

    // ------------------------------------------------------------- 播放调度

    private void playMode(final String mode) {
        handler.removeCallbacksAndMessages(null);
        currentMode = mode;
        firstFrame = false;
        probe = "";
        releasePlayers();
        videoHost.removeAllViews();
        state = "开始播放…";
        render();

        if ("sys".equals(mode)) {
            openSystem();
            return;
        }
        if ("exo".equals(mode)) {
            startExo();
            return;
        }
        startVlc("vlc-sw".equals(mode));
    }

    private void failWith(String why) {
        String next = nextMode(currentMode);
        state = "播放失败：" + why + (next == null ? "（所有方案都失败）" : ("，自动切到 " + modeLabel(next)));
        render();
        if (next != null) {
            final String nm = next;
            handler.postDelayed(() -> playMode(nm), 600);
        }
    }

    private String nextMode(String mode) {
        List<String> chain = Arrays.asList(CHAIN);
        int i = chain.indexOf(mode);
        if (i < 0 || i + 1 >= chain.size()) return null;
        return chain.get(i + 1);
    }

    private void watchFirstFrame(final String tag) {
        handler.postDelayed(() -> {
            if (!tag.equals(currentMode) || firstFrame) return;
            String next = nextMode(currentMode);
            state = "8 秒没有画面，" + (next == null ? "试试点『系统』" : ("自动切到 " + modeLabel(next)));
            render();
            if (next != null) playMode(next);
        }, 8000);
    }

    // ------------------------------------------------------------- 画面采样

    /** 直接从 TextureView 抓一帧，算亮度。用来区分：
     *  A. 解出来就是黑的（内容/HDR 问题）—— avg≈0
     *  B. 解出来了但没显示（合成/图层问题）—— avg 明显 > 0 却看不到 */
    private void probeFrame(final String tag) {
        handler.postDelayed(() -> {
            if (!tag.equals(currentMode)) return;
            TextureView tv = findTextureView(videoHost);
            if (tv == null) {
                probe = "采样: 没有 TextureView（还在用 SurfaceView?）";
                render();
                return;
            }
            if (!tv.isAvailable()) {
                probe = "采样: TextureView 未就绪";
                render();
                return;
            }
            try {
                Bitmap bmp = tv.getBitmap(80, 45);
                if (bmp == null) {
                    probe = "采样: getBitmap 返回 null";
                    render();
                    return;
                }
                long sum = 0;
                int max = 0;
                int n = 0;
                for (int y = 0; y < bmp.getHeight(); y += 2) {
                    for (int x = 0; x < bmp.getWidth(); x += 2) {
                        int c = bmp.getPixel(x, y);
                        int v = (((c >> 16) & 0xff) + ((c >> 8) & 0xff) + (c & 0xff)) / 3;
                        sum += v;
                        if (v > max) max = v;
                        n++;
                    }
                }
                bmp.recycle();
                int avg = n > 0 ? (int) (sum / n) : 0;
                probe = "采样 " + n + "px 亮度avg=" + avg + " max=" + max
                        + (max < 8 ? " → 解出来就是黑的" : " → 有画面内容");
                render();
            } catch (Throwable t) {
                probe = "采样失败: " + t.getClass().getSimpleName();
                render();
            }
        }, 2500);
    }

    private TextureView findTextureView(View v) {
        if (v instanceof TextureView) return (TextureView) v;
        if (v instanceof ViewGroup) {
            ViewGroup g = (ViewGroup) v;
            for (int i = 0; i < g.getChildCount(); i++) {
                TextureView t = findTextureView(g.getChildAt(i));
                if (t != null) return t;
            }
        }
        return null;
    }

    // ------------------------------------------------------------- libVLC

    private void startVlc(final boolean software) {
        try {
            ArrayList<String> opts = new ArrayList<>();
            opts.add("--no-drop-late-frames");
            opts.add("--no-skip-frames");
            opts.add("--no-video-title-show");
            opts.add("--audio-time-stretch");
            opts.add("--network-caching=1500");
            libVlc = new LibVLC(this, opts);
            vlcPlayer = new MediaPlayer(libVlc);

            VLCVideoLayout layout = new VLCVideoLayout(this);
            videoHost.addView(layout, new FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
            // 末尾 true：使用 TextureView 而不是 SurfaceView（SurfaceView 在部分机型上
            // 会出现“已解码但不显示、全黑”的合成问题）
            vlcPlayer.attachViews(layout, null, false, true);

            Media media = new Media(libVlc, Uri.fromFile(file));
            // 关键：软解时不启用任何硬件解码，HEVC 全部交给 ffmpeg
            media.setHWDecoderEnabled(!software, !software);
            vlcPlayer.setMedia(media);
            media.release();

            final String tag = currentMode;
            // 注意：libVLC 的事件来自 native 线程，Event 对象会被复用，
            // 必须立刻取出 type，再 post 到主线程改 UI。
            vlcPlayer.setEventListener(event -> {
                final int type = event.type;
                handler.post(() -> handleVlcEvent(type, software, tag));
            });
            vlcPlayer.play();
            state = software ? "libVLC 软解启动中…" : "libVLC 硬解启动中…";
            render();
            watchFirstFrame(currentMode);
            probeFrame(currentMode);
        } catch (Throwable t) {
            failWith("libVLC 初始化异常 " + t.getClass().getSimpleName());
        }
    }

    private void handleVlcEvent(int type, boolean software, String tag) {
        if (!tag.equals(currentMode)) return;
        if (type == MediaPlayer.Event.Playing) {
            state = software ? "软解播放中（ffmpeg/HEVC）" : "硬解播放中";
            render();
        } else if (type == MediaPlayer.Event.Vout) {
            if (!firstFrame) {
                firstFrame = true;
                state = "首帧已渲染 ✔ " + (software ? "软解" : "硬解");
                render();
            }
        } else if (type == MediaPlayer.Event.EncounteredError) {
            failWith("libVLC " + (software ? "软解" : "硬解") + " 解码失败");
        } else if (type == MediaPlayer.Event.EndReached) {
            state = "播放结束";
            render();
        }
    }

    // ------------------------------------------------------------- ExoPlayer

    private void startExo() {
        try {
            RenderersFactory renderersFactory = new DefaultRenderersFactory(this)
                    .setEnableDecoderFallback(true);
            exoPlayer = new ExoPlayer.Builder(this)
                    .setRenderersFactory(renderersFactory)
                    .build();
            PlayerView playerView = (PlayerView) LayoutInflater.from(this)
                    .inflate(R.layout.player_exo, videoHost, false);
            videoHost.addView(playerView, new FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
            playerView.setPlayer(exoPlayer);

            DefaultDataSource.Factory dsFactory = new DefaultDataSource.Factory(this);
            ProgressiveMediaSource.Factory msFactory = new ProgressiveMediaSource.Factory(dsFactory);
            exoPlayer.setMediaSource(msFactory.createMediaSource(MediaItem.fromUri(Uri.fromFile(file))));

            final String tag = currentMode;
            exoPlayer.addListener(new Player.Listener() {
                @Override
                public void onPlaybackStateChanged(int playbackState) {
                    if (!tag.equals(currentMode)) return;
                    if (playbackState == Player.STATE_READY) {
                        state = "ExoPlayer 就绪 时长=" + exoPlayer.getDuration() + "ms";
                        render();
                    }
                }

                @Override
                public void onRenderedFirstFrame() {
                    if (!tag.equals(currentMode)) return;
                    firstFrame = true;
                    state = "ExoPlayer 首帧已渲染 ✔";
                    render();
                }

                @Override
                public void onPlayerError(PlaybackException error) {
                    if (!tag.equals(currentMode)) return;
                    String cause = error.getCause() != null ? error.getCause().getMessage() : error.getMessage();
                    failWith("Exo " + error.getErrorCodeName() + " " + cause);
                }
            });
            exoPlayer.prepare();
            exoPlayer.setPlayWhenReady(true);
            watchFirstFrame(currentMode);
            probeFrame(currentMode);
        } catch (Throwable t) {
            failWith("Exo 初始化异常 " + t.getClass().getSimpleName());
        }
    }

    // ------------------------------------------------------------- 外部播放器

    private void openSystem() {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(Uri.fromFile(file), "video/*");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            state = "已请求系统播放器";
            render();
            startActivity(Intent.createChooser(intent, "选择播放器"));
        } catch (Throwable t) {
            // File URI 在 Android 7+ 会被 StrictMode 拦，改用 FileProvider
            try {
                Uri uri = androidx.core.content.FileProvider.getUriForFile(this,
                        "com.hongguo.tablet.fileprovider", file);
                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(uri, "video/*");
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(Intent.createChooser(intent, "选择播放器"));
                state = "已请求系统播放器（FileProvider）";
                render();
            } catch (Throwable t2) {
                state = "无法打开系统播放器：" + t2.getMessage();
                render();
            }
        }
    }

    // ------------------------------------------------------------- 生命周期

    private void releasePlayers() {
        try {
            if (vlcPlayer != null) {
                vlcPlayer.stop();
                vlcPlayer.detachViews();
                vlcPlayer.release();
            }
        } catch (Throwable ignore) {
        }
        vlcPlayer = null;
        try {
            if (libVlc != null) libVlc.release();
        } catch (Throwable ignore) {
        }
        libVlc = null;
        try {
            if (exoPlayer != null) exoPlayer.release();
        } catch (Throwable ignore) {
        }
        exoPlayer = null;
    }

    @Override
    protected void onPause() {
        super.onPause();
        try {
            if (vlcPlayer != null) vlcPlayer.pause();
        } catch (Throwable ignore) {
        }
        if (exoPlayer != null) exoPlayer.setPlayWhenReady(false);
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        releasePlayers();
        super.onDestroy();
    }
}
