package com.hongguo.tablet;

import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Rect;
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
import android.view.Gravity;
import android.view.LayoutInflater;
import android.view.PixelCopy;
import android.view.SurfaceView;
import android.view.TextureView;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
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
 * 内置播放页 + 全链路诊断。
 *
 * 片源已用 ffprobe 验证：hvc1 / HEVC Main / 1080x1920 / yuv420p(8bit) / 30fps，
 * 在 PC 上可完整解码，第 5 秒画面 YAVG=85（不是黑帧）。所以问题不在文件、
 * 也不在解码能力（小米平板 7 完全支持），而在本 Activity 里画面图层如何显示。
 *
 * 本页提供多路 A/B：
 *   vlc-sw   libVLC + ffmpeg 软解，SurfaceView
 *   vlc-hw   libVLC 硬解，SurfaceView
 *   exo      ExoPlayer，TextureView
 *   exo-sv   ExoPlayer，SurfaceView
 *   sys      外部播放器
 * 每路都会在 2.5s / 6s 抓一帧，右上角小窗显示「实际解出来的画面」，
 * 并打印亮度。小窗有画面而大画面黑 = 图层合成问题；小窗也黑 = 解码输出问题。
 *
 * 2026-12-08 定位：真机上四路都是「小窗有画面、大画面纯黑」，根因是
 * AppTheme.VideoPlayer 里的 theme 级 android:background 把 SurfaceView / shutter
 * 全刷成不透明黑底，盖住了视频图层。已删除该项，并显式把视频 View 设透明。
 * 另外提供「画面兜底」：把抓到的帧画到铺满全屏的普通 ImageView（一定会被合成），
 * 即使某机型原生 Surface 仍不显示，也能直接看到画面。
 */
public class PlayerActivity extends AppCompatActivity {

    // 默认 exo-sv：ExoPlayer + SurfaceView + MediaCodec 硬解。
    // 零拷贝、硬件解码、自带进度条/拖动/倍速，是四路里最快、占用最低、画质最好的。
    private static final String[] CHAIN = {"exo-sv", "exo", "vlc-sw", "vlc-hw"};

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
    private ImageView thumb;
    private LinearLayout bar;
    private String currentMode = "";

    // 全屏「画面兜底」层：普通 ImageView，Bitmap 由抓帧循环持续写入。
    // 默认关闭——Exo表层(SurfaceView)已确认可正常显示，兜底只是应急开关，
    // 关掉可以零额外 CPU/GPU 开销、画质与流畅度最好。
    private ImageView fullFrame;
    private Bitmap frameBitmap;
    private boolean frameOverlay = false;
    private boolean grabbing = false;
    private Runnable grabber;
    private static final int FW = 540, FH = 960;   // 竖屏 9:16，1/2 分辨率够用且省带宽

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
        playMode("exo-sv");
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
        // 默认只显示 3 行关键信息（模式/画面/文件），把屏幕尽量留给视频；点一下展开全部诊断
        diag.setMaxLines(3);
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

        FrameLayout stage = new FrameLayout(this);
        videoHost = new FrameLayout(this);
        // 深蓝灰：如果这块颜色都看不到，说明整个画面区被什么盖住了
        videoHost.setBackgroundColor(Color.parseColor("#1B2430"));
        stage.addView(videoHost, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        // 全屏兜底层：普通 View，一定参与窗口合成。frameBitmap 被抓帧循环反复覆盖写入，
        // 用同一块 Bitmap 避免每帧分配（540x960x4 约 2MB），只 invalidate 触发重绘。
        frameBitmap = Bitmap.createBitmap(FW, FH, Bitmap.Config.ARGB_8888);
        fullFrame = new ImageView(this);
        fullFrame.setScaleType(ImageView.ScaleType.FIT_CENTER);
        fullFrame.setBackgroundColor(Color.TRANSPARENT);
        fullFrame.setImageBitmap(frameBitmap);
        fullFrame.setVisibility(frameOverlay ? View.VISIBLE : View.GONE);
        stage.addView(fullFrame, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        // 解码结果小窗：调试用，默认隐藏（问题已定位，不再干扰观看）
        thumb = new ImageView(this);
        thumb.setBackgroundColor(Color.TRANSPARENT);
        thumb.setVisibility(View.GONE);
        thumb.setScaleType(ImageView.ScaleType.FIT_CENTER);
        FrameLayout.LayoutParams tlp = new FrameLayout.LayoutParams(dp(90), dp(160),
                Gravity.TOP | Gravity.RIGHT);
        tlp.topMargin = dp(8);
        tlp.rightMargin = dp(8);
        stage.addView(thumb, tlp);

        root.addView(stage, new LinearLayout.LayoutParams(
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
        addButton("Exo表层", "exo-sv");   // 默认：硬解 + SurfaceView + 自带进度条
        addButton("Exo纹理", "exo");
        addButton("软解", "vlc-sw");
        addButton("硬解", "vlc-hw");
        addButton("系统", "sys");
        addButton("画面兜底:" + (frameOverlay ? "开" : "关"), "__overlay");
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
            else if ("__overlay".equals(mode)) toggleOverlay();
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
                + (probe.isEmpty() ? "" : ("\n" + probe))
                + (currentMode.isEmpty() ? "" : ("\n模式: " + modeLabel(currentMode) + (firstFrame ? " · 已出画" : "")))
                + "\n画面: " + (frameOverlay ? "兜底绘制(普通 View，必定可见)" : "原生 Surface/TextureView")
                + (file == null ? "" : ("\n文件: " + file.length() + " B"))
                + (trackInfo.isEmpty() ? "" : ("\n" + trackInfo))
                + (diagBase.isEmpty() ? "" : ("\n" + diagBase));
        diag.setText(text);
        diag.setMaxLines(diagExpanded ? Integer.MAX_VALUE : 3);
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
        if ("exo".equals(mode)) return "ExoPlayer/TextureView";
        if ("exo-sv".equals(mode)) return "ExoPlayer/SurfaceView";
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
                        if (fmt.containsKey(MediaFormat.KEY_FRAME_RATE)) {
                            sb.append(" fps=").append(fmt.getInteger(MediaFormat.KEY_FRAME_RATE));
                        }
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
        stopGrabbing();
        currentMode = mode;
        firstFrame = false;
        probe = "";
        releasePlayers();
        videoHost.removeAllViews();
        thumb.setImageBitmap(null);
        thumb.setVisibility(View.GONE);
        state = "开始播放…";
        render();

        if ("sys".equals(mode)) {
            openSystem();
        } else if ("exo".equals(mode)) {
            startExo(true);
        } else if ("exo-sv".equals(mode)) {
            startExo(false);
        } else {
            startVlc("vlc-sw".equals(mode));
        }
        if (!"sys".equals(mode)) {
            // 有些播放器会延迟创建 SurfaceView，等 800ms 再清一次背景
            handler.postDelayed(() -> clearVideoBackgrounds(videoHost), 800);
            if (frameOverlay) handler.postDelayed(this::startGrabbing, 400);
        }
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
            state = "8 秒没有首帧，" + (next == null ? "试试点『系统』" : ("自动切到 " + modeLabel(next)));
            render();
            if (next != null) playMode(next);
        }, 8000);
    }

    // ------------------------------------------------------------- 画面采样

    /** 从 TextureView / SurfaceView 抓一帧显示在右上角小窗，并计算亮度。
     *  小窗是普通 View，截图一定能拍到，是"解码到底有没有出图"的物证。 */
    private void probeFrame(final String tag, int delayMs) {
        handler.postDelayed(() -> {
            if (!tag.equals(currentMode)) return;
            View v = findVideoView(videoHost);
            if (v == null) {
                probe = "采样: 未找到视频 View";
                render();
                return;
            }
            if (v instanceof TextureView) {
                TextureView tv = (TextureView) v;
                if (!tv.isAvailable()) {
                    probe = "采样: TextureView 未就绪";
                    render();
                    return;
                }
                try {
                    showSample(tv.getBitmap(90, 160), "TextureView");
                } catch (Throwable t) {
                    probe = "采样失败(Texture): " + t.getClass().getSimpleName();
                    render();
                }
            } else if (v instanceof SurfaceView && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                SurfaceView sv = (SurfaceView) v;
                final Bitmap bmp = Bitmap.createBitmap(90, 160, Bitmap.Config.ARGB_8888);
                try {
                    PixelCopy.request(sv, bmp, result -> {
                        if (!tag.equals(currentMode)) return;
                        if (result == PixelCopy.SUCCESS) showSample(bmp, "SurfaceView");
                        else {
                            probe = "采样: PixelCopy 失败 code=" + result;
                            render();
                        }
                    }, handler);
                } catch (Throwable t) {
                    probe = "采样失败(Surface): " + t.getClass().getSimpleName();
                    render();
                }
            } else {
                probe = "采样: 此 View 无法取帧 " + v.getClass().getSimpleName();
                render();
            }
        }, delayMs);
    }

    private void showSample(Bitmap bmp, String source) {
        if (bmp == null) {
            probe = "采样: " + source + " 返回 null";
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
        int avg = n > 0 ? (int) (sum / n) : 0;
        thumb.setBackgroundColor(Color.TRANSPARENT);
        thumb.setImageBitmap(bmp);
        thumb.setVisibility(View.VISIBLE);
        probe = "采样[" + source + "] " + n + "px 亮度avg=" + avg + " max=" + max
                + (max < 8 ? " → 解出来就是黑的" : " → 已解出画面(见右上小窗)");
        render();
    }

    private View findVideoView(View v) {
        if (v instanceof TextureView || v instanceof SurfaceView) return v;
        if (v instanceof ViewGroup) {
            ViewGroup g = (ViewGroup) v;
            for (int i = 0; i < g.getChildCount(); i++) {
                View found = findVideoView(g.getChildAt(i));
                if (found != null) return found;
            }
        }
        return null;
    }

    // ------------------------------------------------------- 全屏兜底绘制

    /** 普通 ImageView 一定参与窗口合成，完全不依赖 Surface 图层/z-order。
     *  右上角小窗已经证明 getBitmap / PixelCopy 能拿到真实帧，把同一帧铺满即可。 */
    private void toggleOverlay() {
        frameOverlay = !frameOverlay;
        fullFrame.setVisibility(frameOverlay ? View.VISIBLE : View.GONE);
        if (frameOverlay) startGrabbing();
        else stopGrabbing();
        render();
    }

    private void startGrabbing() {
        stopGrabbing();
        grabber = new Runnable() {
            @Override
            public void run() {
                if (!frameOverlay) return;
                captureFullFrame();
                handler.postDelayed(this, 50);   // ~20fps，短剧够用
            }
        };
        handler.postDelayed(grabber, 60);
    }

    private void stopGrabbing() {
        if (grabber != null) {
            handler.removeCallbacks(grabber);
            grabber = null;
        }
        grabbing = false;
    }

    /** 把当前解码帧写入复用的 frameBitmap，invalidate 触发全屏重绘（零持续分配）。 */
    private void captureFullFrame() {
        if (grabbing || frameBitmap == null || frameBitmap.isRecycled()) return;
        View v = findVideoView(videoHost);
        if (v == null) return;
        if (v instanceof TextureView) {
            TextureView tv = (TextureView) v;
            if (!tv.isAvailable()) return;
            try {
                Bitmap tmp = tv.getBitmap(FW, FH);
                if (tmp == null) return;
                new Canvas(frameBitmap).drawBitmap(tmp, null, new Rect(0, 0, FW, FH), null);
                tmp.recycle();
                fullFrame.invalidate();
            } catch (Throwable ignore) {
            }
        } else if (v instanceof SurfaceView && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            grabbing = true;   // PixelCopy 是异步的，防止回调没回来时重复请求
            try {
                PixelCopy.request((SurfaceView) v, frameBitmap, result -> {
                    grabbing = false;
                    if (result == PixelCopy.SUCCESS && frameOverlay) fullFrame.invalidate();
                }, handler);
            } catch (Throwable t) {
                grabbing = false;
            }
        }
    }

    /** theme 级 android:background 已删除，这里再兜一层：
     *  把视频容器及其内部所有 SurfaceView / TextureView 的背景显式设透明，
     *  防止任何不透明黑底盖住 SurfaceView 的"打洞"区域。 */
    private void clearVideoBackgrounds(View v) {
        if (v == null) return;
        if (v instanceof SurfaceView || v instanceof TextureView) {
            v.setBackgroundColor(Color.TRANSPARENT);
        }
        if (v instanceof ViewGroup) {
            ViewGroup g = (ViewGroup) v;
            for (int i = 0; i < g.getChildCount(); i++) clearVideoBackgrounds(g.getChildAt(i));
        }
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
            layout.setBackgroundColor(Color.TRANSPARENT);
            videoHost.addView(layout, new FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
            // 用 SurfaceView：本机型上 VLC 的 TextureView 路径会抛 InflateException
            vlcPlayer.attachViews(layout, null, false, false);
            clearVideoBackgrounds(layout);   // attachViews 之后内部 SurfaceView 才存在

            Media media = new Media(libVlc, Uri.fromFile(file));
            media.setHWDecoderEnabled(!software, !software);
            vlcPlayer.setMedia(media);
            media.release();

            final String tag = currentMode;
            vlcPlayer.setEventListener(event -> {
                final int type = event.type;
                handler.post(() -> handleVlcEvent(type, software, tag));
            });
            vlcPlayer.play();
            state = software ? "libVLC 软解启动中…（ffmpeg）" : "libVLC 硬解启动中…";
            render();
            watchFirstFrame(currentMode);
        } catch (Throwable t) {
            String msg = t.getMessage() == null ? "" : t.getMessage();
            failWith("libVLC 初始化异常 " + t.getClass().getSimpleName() + " " + msg);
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
                state = "VLC 视频输出已创建 ✔ " + (software ? "软解" : "硬解");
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

    private void startExo(final boolean texture) {
        try {
            RenderersFactory renderersFactory = new DefaultRenderersFactory(this)
                    .setEnableDecoderFallback(true);
            exoPlayer = new ExoPlayer.Builder(this)
                    .setRenderersFactory(renderersFactory)
                    .build();
            PlayerView playerView;
            if (texture) {
                playerView = (PlayerView) LayoutInflater.from(this)
                        .inflate(R.layout.player_exo, videoHost, false);
            } else {
                playerView = new PlayerView(this);
                playerView.setUseController(true);
            }
            // PlayerView 默认有一层不透明黑色 shutter，首帧回调没隐藏它时会整个盖住画面
            playerView.setBackgroundColor(Color.TRANSPARENT);
            playerView.setShutterBackgroundColor(Color.TRANSPARENT);
            videoHost.addView(playerView, new FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
            clearVideoBackgrounds(playerView);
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
            state = texture ? "ExoPlayer(TextureView) 启动中…" : "ExoPlayer(SurfaceView) 启动中…";
            render();
            watchFirstFrame(currentMode);
        } catch (Throwable t) {
            String msg = t.getMessage() == null ? "" : t.getMessage();
            failWith("Exo 初始化异常 " + t.getClass().getSimpleName() + " " + msg);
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
        stopGrabbing();
        releasePlayers();
        super.onDestroy();
    }
}
