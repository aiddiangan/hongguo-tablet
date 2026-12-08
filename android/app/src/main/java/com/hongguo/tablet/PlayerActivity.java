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
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.RenderersFactory;
import androidx.media3.exoplayer.source.ProgressiveMediaSource;
import androidx.media3.datasource.DefaultDataSource;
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
        diag.setText(info.toString() + "ExoPlayer 加载中…");

        // 关键：开启解码器回退。HEVC 硬解不支持时尝试其它解码器，
        // 系统 MediaPlayer(VideoView) 没有回退能力——硬解不了就直接黑屏。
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
            public void onPlaybackStateChanged(int state) {
                if (state == Player.STATE_READY) {
                    diag.setText(info.toString() + "就绪 时长=" + player.getDuration() + "ms");
                }
            }

            @Override
            public void onPlayerError(PlaybackException error) {
                String cause = error.getCause() != null ? error.getCause().getMessage() : error.getMessage();
                diag.setText(info.toString() + "播放失败:\n" + error.getErrorCodeName() + "\n" + cause);
            }
        });
        player.prepare();
        player.setPlayWhenReady(true);
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (player != null) player.setPlayWhenReady(false);
    }

    @Override
    protected void onDestroy() {
        if (player != null) player.release();
        super.onDestroy();
    }
}
