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

@CapacitorPlugin(name = "VideoOpener")
public class VideoOpenerPlugin extends Plugin {
    private File currentFile = null;
    private OutputStream currentOut = null;
    private String diagText = "";

    @PluginMethod
    public void prepare(PluginCall call) {
        try {
            diagText = call.getString("diag", "");
            String name = call.getString("name", "video.mp4");
            File dir = new File(getContext().getCacheDir(), "videos");
            if (!dir.exists()) dir.mkdirs();
            cleanupOld(dir);   // 只保留最近 3 个，避免缓存目录无限增长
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
            // 写入器已被关闭：说明这次请求已经被新的播放任务取代（prepare 重开或 finish 关闭）。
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

    /** 缓存目录只保留最近 3 个片段文件（正在播放的一定是其中之一） */
    private void cleanupOld(File dir) {
        File[] fs = dir.listFiles();
        if (fs == null || fs.length <= 3) return;
        java.util.Arrays.sort(fs, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
        for (int i = 3; i < fs.length; i++) {
            try { fs[i].delete(); } catch (Exception ignore) {}
        }
    }

    @PluginMethod
    public void finish(PluginCall call) {
        try {
            if (currentOut != null) { currentOut.close(); currentOut = null; }
            if (currentFile == null) { call.reject("not prepared"); return; }
            long actual = currentFile.length();

            // 启动内置 ExoPlayer 播放 Activity（不依赖系统播放器）
            Intent intent = new Intent(getContext(), PlayerActivity.class);
            intent.putExtra("path", currentFile.getAbsolutePath());
            intent.putExtra("diag", diagText);
            intent.putExtra("badChunk", call.getInt("badChunk", -1));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);

            JSObject ret = new JSObject();
            ret.put("size", actual);
            ret.put("path", currentFile.getAbsolutePath());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("finish failed: " + e.getMessage());
        }
    }
}
