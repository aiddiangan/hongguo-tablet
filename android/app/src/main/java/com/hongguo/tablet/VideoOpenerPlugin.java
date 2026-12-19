package com.hongguo.tablet;

import android.content.Intent;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * 把 JS 侧下载并解密好的 MP4 写到缓存目录，再交给内置播放页。
 *
 * 分三步是因为大文件不能一次性过桥：prepare（开文件）→ append×N（128KB/块）→ commit（收尾）。
 * commit 只关文件、返回路径，不启动播放；play 单独负责启动播放页。
 * 这样 JS 可以在后台"预写下一集"，播完直接 play 那个路径，不用再等下载。
 */
@CapacitorPlugin(name = "VideoOpener")
public class VideoOpenerPlugin extends Plugin {

    /** 播放页播完时通过它回调 JS（自动连播）。 */
    private static VideoOpenerPlugin instance;

    /** 「下一集已就绪」：JS 预下载完成后存这里，播放页播完可以完全不经过 JS 直接切。 */
    private static int armedIndex = 0;
    private static String armedPath = null;

    private File currentFile = null;
    private OutputStream currentOut = null;
    private String diagText = "";

    @Override
    public void load() {
        instance = this;
    }

    /** 供播放页拿 WebView 用（让 WebView 在播放期间保持活跃，见 PlayerActivity） */
    static VideoOpenerPlugin getInstance() {
        return instance;
    }

    /** 由 PlayerActivity 在播放结束时调用：请求 JS 准备下一集 */
    static void notifyEnded(final int finishedIndex) {
        final VideoOpenerPlugin p = instance;
        if (p == null || p.getActivity() == null) return;
        p.getActivity().runOnUiThread(() -> {
            JSObject o = new JSObject();
            o.put("index", finishedIndex);
            p.notifyListeners("ended", o);
        });
    }

    /** 通知 JS「现在实际在播第几集」。
     *  fromCreate=true：播放页刚创建时的权威集数同步，只更新界面与历史，
     *  不要触发预下载（否则会和当前这一集的下载并发，正是"连点卡住"的老问题）。
     *  fromCreate=false：自动连播换集事件，可以继续预下载再下一集。 */
    static void notifyPlaying(final int playingIndex, final boolean fromCreate) {
        final VideoOpenerPlugin p = instance;
        if (p == null || p.getActivity() == null) return;
        p.getActivity().runOnUiThread(() -> {
            JSObject o = new JSObject();
            o.put("index", playingIndex);
            o.put("fromCreate", fromCreate);
            p.notifyListeners("playing", o);
        });
    }

    /** 用户退出播放页时通知 JS：把 WebView 切回首页「浏览」，别停在黑底的播放 tab */
    static void notifyLeave() {
        final VideoOpenerPlugin p = instance;
        if (p == null || p.getActivity() == null) return;
        p.getActivity().runOnUiThread(() -> p.notifyListeners("leave", new JSObject()));
    }

    /** 屏幕方向必须由下面那层「不透明、全屏」的宿主 MainActivity 来请求。
     *  PlayerActivity 是 windowIsTranslucent=true 的半透明窗口：Android 8.0+ 明确禁止
     *  translucent/floating Activity 请求方向（抛 "Only fullscreen opaque activities can
     *  request orientation"），部分系统则会把它按目标方向裁成一条居中的竖屏窄窗口，
     *  而屏幕并没真正旋转 —— 于是两侧露出下面的首页，还叠着卡住的旋转动画。
     *  让宿主请求方向后，整个屏幕真正旋转，半透明窗口跟随宿主方向
     *  并保持 match_parent 全屏，就不会再有窄条/透底。
     *  mode: 1=横屏 2=竖屏 0=恢复跟随系统（退出播放页时用）。 */
    static void setHostOrientation(final int mode) {
        final VideoOpenerPlugin p = instance;
        if (p == null) return;
        final android.app.Activity host = p.getActivity();
        if (host == null) return;
        host.runOnUiThread(() -> {
            // 让 MainActivity 记住这个值：宿主 paused 时的请求可能被挂起，
            // 等它下次 onResume（播放页退出/切后台回来）时再补一次。
            // mode=0（退出播放页）时也写 0，清掉备忘，首页方向才会恢复跟随系统。
            if (host instanceof MainActivity) {
                ((MainActivity) host).pendingOrientation = mode;
            }
            try {
                // 用固定方向常量（不是 SENSOR_*）：SENSOR 方向依赖物理传感器 + 系统旋转锁，
                // 平板上开启"自动旋转锁定"时会拒绝切换，表现为点了没反应。
                if (mode == 1) {
                    host.setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE);
                } else if (mode == 2) {
                    host.setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
                } else {
                    host.setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                }
            } catch (Throwable ignore) { }
        });
    }

    /** JS 预下载完下一集后调用：登记「这集已经写好，播完直接切」 */
    @PluginMethod
    public void armNext(PluginCall call) {
        int idx = call.getInt("index", 0);
        String path = call.getString("path", "");
        synchronized (VideoOpenerPlugin.class) {
            armedIndex = idx;
            armedPath = (path == null || path.isEmpty()) ? null : path;
        }
        call.resolve();
    }

    /** 取出与 index 匹配且文件仍然存在的「已就绪」路径，取走即清空 */
    static String takeArmed(int idx) {
        synchronized (VideoOpenerPlugin.class) {
            if (armedPath == null || armedIndex != idx) return null;
            File f = new File(armedPath);
            String p = (f.exists() && f.length() > 0) ? armedPath : null;
            armedPath = null;
            armedIndex = 0;
            return p;
        }
    }

    /** 由 PlayerActivity 的选集抽屉调用：请求 JS 准备指定的一集 */
    static void notifyPick(final int pickIndex) {
        final VideoOpenerPlugin p = instance;
        if (p == null || p.getActivity() == null) return;
        p.getActivity().runOnUiThread(() -> {
            JSObject o = new JSObject();
            o.put("index", pickIndex);
            p.notifyListeners("pick", o);
        });
    }

    @PluginMethod
    public void prepare(PluginCall call) {
        try {
            diagText = call.getString("diag", "");
            String name = call.getString("name", "video.mp4");
            File dir = new File(getContext().getCacheDir(), "videos");
            if (!dir.exists()) dir.mkdirs();
            cleanupOld(dir);   // 只保留最近几个，避免缓存目录无限增长
            String safeName = new File(name).getName();
            if (!safeName.endsWith(".mp4")) safeName += ".mp4";
            if (currentOut != null) { try { currentOut.close(); } catch (Exception ignore) {} }
            currentFile = new File(dir, safeName);
            // 64KB 缓冲：原来每 32KB 块都 flush 一次，8MB 要 249 次磁盘同步，是打开慢的主因之一
            currentOut = new BufferedOutputStream(new FileOutputStream(currentFile), 64 * 1024);
            call.resolve();
        } catch (Exception e) {
            call.reject("prepare failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void append(PluginCall call) {
        String b64 = call.getString("data");
        if (b64 == null) {
            call.reject("empty chunk");
            return;
        }
        if (currentOut == null) {
            // 写入器已被关闭：说明这次请求已经被新的播放任务取代（prepare 重开或 commit 关闭）。
            // 用固定错误码返回，JS 侧会当作「已取消」静默丢弃，而不是弹「加载失败」。
            call.reject("superseded");
            return;
        }
        try {
            byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
            currentOut.write(bytes);   // 不 flush：交给 BufferedOutputStream，close 时统一落盘
            long sum = 0;
            for (byte x : bytes) sum += (x & 0xff);
            com.getcapacitor.JSObject r = new com.getcapacitor.JSObject();
            r.put("len", bytes.length);
            r.put("sum", sum);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("append failed: " + e.getMessage());
        }
    }

    /** 收尾：关闭文件并返回路径，不启动播放（用于"预下载下一集"） */
    @PluginMethod
    public void commit(PluginCall call) {
        try {
            call.resolve(closeStream());
        } catch (Exception e) {
            call.reject("commit failed: " + e.getMessage());
        }
    }

    /** 收尾 + 立即播放 */
    @PluginMethod
    public void finish(PluginCall call) {
        try {
            JSObject ret = closeStream();
            launch(call, ret.getString("path"));
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("finish failed: " + e.getMessage());
        }
    }

    /** 播放缓存里已经写好的文件（重看同一集、自动连播时免掉 8MB 桥接传输） */
    @PluginMethod
    public void play(PluginCall call) {
        try {
            String path = call.getString("path");
            if (path == null || path.isEmpty()) { call.reject("no path"); return; }
            File f = new File(path);
            if (!f.exists() || f.length() <= 0) { call.reject("missing"); return; }
            String d = call.getString("diag", "");
            if (d != null && !d.isEmpty()) diagText = d;
            launch(call, f.getAbsolutePath());
            JSObject ret = new JSObject();
            ret.put("size", f.length());
            ret.put("path", f.getAbsolutePath());
            ret.put("reused", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("play failed: " + e.getMessage());
        }
    }

    /** JS 侧收藏完成后主动把结果推过来（evaluateJavascript 读异步返回值在老 WebView 上不可靠）。
     *  收到后直接更新当前播放页的星标与 Toast。 */
    @PluginMethod
    public void favoriteResult(PluginCall call) {
        String state = call.getString("state", "");
        String message = call.getString("message", "");
        boolean silent = call.getBoolean("silent", false);
        PlayerActivity.applyFavoriteResult(state, message, silent);
        call.resolve();
    }

    /** 打开抖音扫码登录页（内嵌 WebView 承载 OAuth 跳转链）。
     *  url 由 JS 调 open.douyin.com/oauth/get_qrcode/ 得到，指向带抖音 logo 的授权页。 */
    @PluginMethod
    public void openDouyinLogin(PluginCall call) {
        String url = call.getString("url", "");
        if (url == null || url.isEmpty()) { call.reject("empty url"); return; }
        Intent intent = new Intent(getContext(), LoginActivity.class);
        intent.putExtra(LoginActivity.EXTRA_URL, url);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    /** LoginActivity 完成授权后把 Cookie 回传给 JS（经事件），JS 存进 CookieJar。
     *  cookie 为空表示用户取消/未完成。 */
    static void douyinLoginResult(String cookie) {
        final VideoOpenerPlugin p = instance;
        if (p == null || p.getActivity() == null) return;
        p.getActivity().runOnUiThread(() -> {
            JSObject o = new JSObject();
            o.put("cookie", cookie == null ? "" : cookie);
            p.notifyListeners("douyinLoginResult", o);
        });
    }

    private JSObject closeStream() throws Exception {
        if (currentOut != null) {
            try { currentOut.close(); } catch (Exception ignore) { }
            currentOut = null;
        }
        if (currentFile == null) throw new Exception("not prepared");
        JSObject ret = new JSObject();
        ret.put("size", currentFile.length());
        ret.put("path", currentFile.getAbsolutePath());
        return ret;
    }

    private void launch(PluginCall call, String path) {
        Intent intent = new Intent(getContext(), PlayerActivity.class);
        intent.putExtra("path", path);
        intent.putExtra("diag", diagText);
        intent.putExtra("index", call.getInt("index", 0));
        intent.putExtra("total", call.getInt("total", 0));
        // 播放页的选集抽屉需要这份列表（vid_index 不一定连续）
        intent.putExtra("episodes", call.getString("episodes", ""));
        intent.putExtra("title", call.getString("title", ""));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
    }

    /** 缓存目录只保留最近 5 个片段文件（正在播放的一定是其中之一）。
     *  留 5 个是为了"来回点前后几集"和自动连播时能直接复用已写好的文件。 */
    private void cleanupOld(File dir) {
        File[] fs = dir.listFiles();
        if (fs == null || fs.length <= 5) return;
        java.util.Arrays.sort(fs, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
        for (int i = 5; i < fs.length; i++) {
            try { fs[i].delete(); } catch (Exception ignore) {}
        }
    }
}
