package com.hongguo.tablet;

import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.appcompat.app.AppCompatActivity;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.ui.PlayerView;

import java.io.File;
import java.io.FileInputStream;

public class PlayerActivity extends AppCompatActivity {
    private ExoPlayer player;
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

        PlayerView playerView = new PlayerView(this);
        root.addView(playerView, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(root);

        String path = getIntent().getStringExtra("path");
        if (path == null) {
            diag.setText("错误：没有视频路径");
            return;
        }

        File file = new File(path);
        StringBuilder info = new StringBuilder();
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
        diag.setText(info.toString());

        player = new ExoPlayer.Builder(this).build();
        playerView.setPlayer(player);
        player.setMediaItem(MediaItem.fromUri(Uri.fromFile(file)));
        player.prepare();
        player.setPlayWhenReady(true);

        player.addListener(new Player.Listener() {
            @Override
            public void onPlaybackStateChanged(int state) {
                if (state == Player.STATE_ENDED) finish();
                if (state == Player.STATE_READY) {
                    long d = player.getDuration();
                    diag.setText(info.toString() + "READY 时长=" + d + "ms\n");
                }
            }

            @Override
            public void onPlayerError(PlaybackException error) {
                String msg = "错误码=" + error.errorCode + "\n" +
                        "类型=" + error.getErrorCodeName() + "\n" +
                        "原因=" + (error.getCause() != null ? error.getCause().getMessage() : error.getMessage());
                diag.setText(info.toString() + "播放失败:\n" + msg);
            }
        });
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (player != null) { player.release(); player = null; }
    }

    @Override
    protected void onDestroy() {
        if (player != null) { player.release(); player = null; }
        super.onDestroy();
    }
}
