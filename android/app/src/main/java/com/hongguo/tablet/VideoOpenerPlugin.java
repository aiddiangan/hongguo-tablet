package com.hongguo.tablet;

import android.content.Intent;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;

@CapacitorPlugin(name = "VideoOpener")
public class VideoOpenerPlugin extends Plugin {
    private File currentFile = null;
    private FileOutputStream currentOut = null;
    private String diagText = "";

    @PluginMethod
    public void prepare(PluginCall call) {
        try {
            diagText = call.getString("diag", "");
            String name = call.getString("name", "video.mp4");
            File dir = new File(getContext().getCacheDir(), "videos");
            if (!dir.exists()) dir.mkdirs();
            String safeName = new File(name).getName();
            if (!safeName.endsWith(".mp4")) safeName += ".mp4";
            if (currentOut != null) { try { currentOut.close(); } catch (Exception ignore) {} }
            currentFile = new File(dir, safeName);
            currentOut = new FileOutputStream(currentFile);
            call.resolve();
        } catch (Exception e) {
            call.reject("prepare failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void append(PluginCall call) {
        String b64 = call.getString("data");
        if (b64 == null || currentOut == null) {
            call.reject("no data or not prepared");
            return;
        }
        try {
            byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
            currentOut.write(bytes);
            currentOut.flush();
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
