package com.hongguo.tablet;

import android.content.Context;
import android.content.Intent;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.util.Base64;

import java.util.List;

import androidx.core.content.FileProvider;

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

    @PluginMethod
    public void prepare(PluginCall call) {
        try {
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
            call.resolve();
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
            JSObject ret = new JSObject();
            ret.put("size", actual);
            ret.put("path", currentFile.getAbsolutePath());
            String uri = openFile(getContext(), currentFile);
            ret.put("uri", uri != null ? uri : "null");
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("finish failed: " + e.getMessage());
        }
    }

    private String openFile(Context ctx, File file) {
        Uri uri;
        try {
            uri = FileProvider.getUriForFile(ctx, "com.hongguo.tablet.fileprovider", file);
        } catch (Exception e) {
            return "getUriForFile failed: " + e.getMessage();
        }
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, "video/mp4");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        // 给所有能处理该 Intent 的 Activity 显式授予读取权限（MIUI 等定制系统必需）
        List<ResolveInfo> resInfoList = ctx.getPackageManager().queryIntentActivities(intent, 0);
        for (ResolveInfo resolveInfo : resInfoList) {
            String pkg = resolveInfo.activityInfo.packageName;
            ctx.grantUriPermission(pkg, uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        }
        Intent chooser = Intent.createChooser(intent, "选择播放器");
        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            ctx.startActivity(chooser);
        } catch (Exception e) {
            return "startActivity failed: " + e.getMessage() + " handlers=" + resInfoList.size();
        }
        return uri.toString() + " handlers=" + resInfoList.size();
    }
}
