package com.hongguo.tablet;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

/**
 * 抖音扫码登录页：内嵌 WebView 承载抖音 OAuth 授权跳转链。
 *
 * 抖音扫码和红果扫码是两套完全不同的协议：
 *  - 红果扫码：passport 二维码，JS 直接轮询 check_qrconnect 即可。
 *  - 抖音扫码：open.douyin.com 的 OAuth 授权，扫码确认后会 302 跳一串
 *    open.douyin.com/platform/oauth/connect → 最终跳回 hongguoduanju.com 并写入登录态。
 *    这条跳转链必须在真正的浏览器环境里跑（要执行抖音/红果的 JS），
 *    CapacitorHttp 那种纯 HTTP 客户端做不到，所以用这个 WebView Activity。
 *
 * 登录成功后把 WebView 里的 Cookie 通过 VideoOpenerPlugin 回传给 JS，
 * JS 存进自己的 CookieJar，后续所有签名请求就能带上登录态。
 */
public class LoginActivity extends Activity {

    public static final String EXTRA_URL = "url";
    private WebView web;
    private boolean finished = false;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.parseColor("#202124"));

        String url = getIntent().getStringExtra(EXTRA_URL);
        if (url == null || url.isEmpty()) {
            finish();
            return;
        }

        // 顶部条：标题（点击返回）
        TextView bar = new TextView(this);
        bar.setText("  抖音扫码登录  ·  点此返回");
        bar.setTextColor(Color.WHITE);
        bar.setTextSize(17);
        bar.setBackgroundColor(Color.parseColor("#2b2d31"));
        bar.setPadding(16, 28, 16, 28);
        bar.setOnClickListener(v -> {
            VideoOpenerPlugin.douyinLoginResult("");
            finish();
        });

        ProgressBar progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        progress.setLayoutParams(new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 4));

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setUserAgentString("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                + "(KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36");
        s.setAllowFileAccess(false);
        CookieManager.getInstance().setAcceptCookie(true);
        web.setBackgroundColor(Color.WHITE);
        web.setLayoutParams(new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));

        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onProgressChanged(WebView v, int p) {
                progress.setProgress(p);
                progress.setVisibility(p >= 100 ? View.GONE : View.VISIBLE);
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
                v.loadUrl(url);
                return true;
            }
            @Override public void onPageFinished(WebView v, String url) {
                // 授权成功后抖音会跳回 hongguoduanju.com（红果官网），此时页面里
                // 已经写入登录态 Cookie。等待官网 JS 完成 code 交换后再回传 Cookie。
                if (url != null && url.startsWith("https://hongguoduanju.com")) {
                    v.postDelayed(() -> collectAndFinish(), 3000);
                }
            }
        });

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#202124"));
        root.addView(bar);
        root.addView(progress);
        root.addView(web);
        setContentView(root);
        web.loadUrl(url);
    }

    /** 读取本 WebView 里红果相关域的 Cookie，经插件回传 JS。 */
    private void collectAndFinish() {
        if (finished || web == null) return;
        finished = true;
        StringBuilder cookie = new StringBuilder();
        try {
            CookieManager cm = CookieManager.getInstance();
            String[] urls = {
                    "https://hongguoduanju.com",
                    "https://www.hongguoduanju.com",
                    "https://passport.hongguoduanju.com",
                    "https://open.douyin.com",
            };
            java.util.LinkedHashSet<String> seen = new java.util.LinkedHashSet<>();
            for (String u : urls) {
                String c = cm.getCookie(u);
                if (c == null || c.isEmpty()) continue;
                for (String pair : c.split(";")) {
                    String p = pair.trim();
                    if (p.isEmpty()) continue;
                    String key = p.split("=", 2)[0];
                    if (seen.add(key)) {
                        if (cookie.length() > 0) cookie.append("; ");
                        cookie.append(p);
                    }
                }
            }
        } catch (Throwable ignore) { }
        VideoOpenerPlugin.douyinLoginResult(cookie.toString());
        runOnUiThread(this::finish);
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else {
            VideoOpenerPlugin.douyinLoginResult("");
            finish();
        }
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            try { web.destroy(); } catch (Throwable ignore) { }
            web = null;
        }
        super.onDestroy();
    }
}
