package com.hongguo.tablet;

import android.net.Uri;
import android.os.Bundle;
import android.widget.Toast;
import java.io.File;

import androidx.appcompat.app.AppCompatActivity;
import androidx.media3.common.MediaItem;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.ui.PlayerView;

public class PlayerActivity extends AppCompatActivity {
    private ExoPlayer player;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        PlayerView playerView = new PlayerView(this);
        setContentView(playerView);

        String path = getIntent().getStringExtra("path");
        if (path == null) {
            Toast.makeText(this, "没有视频路径", Toast.LENGTH_SHORT).show();
            finish();
            return;
        }

        player = new ExoPlayer.Builder(this).build();
        playerView.setPlayer(player);
        player.setMediaItem(MediaItem.fromUri(Uri.fromFile(new File(path))));
        player.setPlayWhenReady(true);
        player.prepare();

        player.addListener(new Player.Listener() {
            @Override
            public void onPlaybackStateChanged(int state) {
                if (state == Player.STATE_ENDED) finish();
            }
        });
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (player != null) player.release();
        player = null;
    }

    @Override
    protected void onDestroy() {
        if (player != null) player.release();
        player = null;
        super.onDestroy();
    }
}
