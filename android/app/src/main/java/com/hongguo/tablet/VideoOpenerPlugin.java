package com.hongguo.tablet;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;

import androidx.core.content.FileProvider;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;

@CapacitorPlugin(name = "VideoOpener")
public class VideoOpenerPlugin extends Plugin {
    @PluginMethod
    public void open(PluginCall call) {
        String b64 = call.getString("data");
        String name = call.getString("name", "video.mp4");
        if (b64 == null || b64.isEmpty()) {
            call.reject("no data");
            return;
        }
        try {
            byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
            File dir = new File(getContext().getCacheDir(), "videos");
            if (!dir.exists()) dir.mkdirs();
            String safeName = new File(name).getName();
            if (!safeName.endsWith(".mp4")) safeName += ".mp4";
            File file = new File(dir, safeName);
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(bytes);
            }
            openFile(getContext(), file);
            call.resolve();
        } catch (Exception e) {
            call.reject("open failed: " + e.getMessage());
        }
    }

    private void openFile(Context ctx, File file) {
        Uri uri;
        try {
            uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", file);
        } catch (Exception e) {
            uri = Uri.fromFile(file);
        }
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, "video/mp4");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            ctx.startActivity(intent);
        } catch (Exception ignore) {
            Intent chooser = Intent.createChooser(intent, "选择播放器");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(chooser);
        }
    }
}
