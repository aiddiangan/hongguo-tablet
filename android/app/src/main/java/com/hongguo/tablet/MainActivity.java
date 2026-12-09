package com.hongguo.tablet;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /**
     * 播放页请求的方向（1=横屏 2=竖屏 0=跟随系统）。
     * 播放页是半透明 Activity，盖住本页时本页处于 paused；系统对 paused Activity 的
     * setRequestedOrientation 可能挂起而不立即生效。记下来，等本页重新可见时补应用。
     */
    volatile int pendingOrientation = 0;

    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(VideoOpenerPlugin.class);
        super.onCreate(savedInstanceState);
        // 挖孔屏：竖屏默认允许绘制进挖孔区，横屏默认不允许。播放页是半透明窗口，
        // 横屏时它左侧的挖孔区若不绘制，透出的就是本页/装饰的白条。宿主也设成
        // SHORT_EDGES，横竖屏都允许内容铺到挖孔区（API 26+）。
        if (android.os.Build.VERSION.SDK_INT >= 27) {
            try {
                int mode = android.view.WindowManager.LayoutParams.class
                        .getField("LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES").getInt(null);
                getWindow().getClass().getMethod("setLayoutInDisplayCutoutMode", int.class)
                        .invoke(getWindow(), mode);
            } catch (Throwable ignore) { }
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        // 从播放页返回 / 切后台回来时，把播放期间请求的方向补应用一次，
        // 这样即使当时的请求被挂起，屏幕方向最终也是对的。
        final int mode = pendingOrientation;
        if (mode != 0) {
            runOnUiThread(() -> {
                try {
                    if (mode == 1) {
                        setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE);
                    } else if (mode == 2) {
                        setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
                    } else {
                        setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                    }
                } catch (Throwable ignore) { }
            });
        }
    }
}
