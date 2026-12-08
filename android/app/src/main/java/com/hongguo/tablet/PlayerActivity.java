package com.hongguo.tablet;

import android.graphics.Color;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Bundle;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.VideoView;

import androidx.appcompat.app.AppCompatActivity;

import java.io.File;
import java.io.FileInputStream;

public class PlayerActivity extends AppCompatActivity {
    private VideoView videoView;
    private TextView diag;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.BLACK);

        diag = new TextView(this);
        diag.setTextColor(Color.parseColor("#FFCC00"));
        diag.setTextSize(12);
        int pad = (int) (8 * getResources().getDisplayMetrics().density);
        diag.setPadding(pad, pad, pad, pad);
        root.addView(diag, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        videoView = new VideoView(this);
        root.addView(videoView, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(root);

        String path = getIntent().getStringExtra("path");
        if (path == null) {
            diag.setText("错误：没有视频路径");
            return;
        }

        File file = new File(path);
        StringBuilder info = new StringBuilder();
        String diagExtra = getIntent().getStringExtra("diag");
        if (diagExtra != null && !diagExtra.isEmpty()) info.append(diagExtra).append("\n");
        int badChunk = getIntent().getIntExtra("badChunk", -1);
        if (badChunk >= 0) info.append("写文件: 第").append(badChunk).append("块损坏\n");
        info.append("文件: ").append(file.getName()).append("\n");
        info.append("存在: ").append(file.exists()).append(" 大小: ").append(file.length()).append("\n");
        try {
            FileInputStream fis = new FileInputStream(file);
            byte[] head = new byte[12];
            int n = fis.read(head);
            fis.close();
            StringBuilder hex = new StringBuilder();
            for (int i = 0; i < n; i++) hex.append(String.format("%02X ", head[i]));
            info.append("头部: ").append(hex).append("\n");
        } catch (Exception e) {
            info.append("读头失败: ").append(e.getMessage()).append("\n");
        }
        diag.setText(info.toString() + "使用系统 MediaPlayer 播放中…");

        // 用系统 MediaPlayer（VideoView），直接读应用私有文件，无 URI 权限问题
        videoView.setVideoURI(Uri.fromFile(file));
        videoView.setOnPreparedListener(mp -> {
            mp.setLooping(false);
            diag.setText(info.toString() + "就绪 时长=" + mp.getDuration() + "ms");
        });
        videoView.setOnErrorListener((mp, what, extra) -> {
            String whatName = what == MediaPlayer.MEDIA_ERROR_UNKNOWN ? "UNKNOWN" :
                    what == MediaPlayer.MEDIA_ERROR_SERVER_DIED ? "SERVER_DIED" : String.valueOf(what);
            diag.setText(info.toString() + "播放失败:\nwhat=" + whatName + "(" + what + ") extra=" + extra);
            return true;
        });
        videoView.setOnCompletionListener(mp -> finish());
        videoView.start();
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (videoView != null && videoView.isPlaying()) videoView.pause();
    }

    @Override
    protected void onDestroy() {
        if (videoView != null) videoView.stopPlayback();
        super.onDestroy();
    }
}
