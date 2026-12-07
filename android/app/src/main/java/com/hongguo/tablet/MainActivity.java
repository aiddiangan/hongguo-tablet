package com.hongguo.tablet;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(VideoOpenerPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
