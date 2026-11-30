package com.absoftware.zfruit;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import com.google.android.gms.auth.api.signin.GoogleSignIn;
import com.google.android.gms.auth.api.signin.GoogleSignInOptions;
import com.google.android.gms.auth.api.signin.GoogleSignInAccount;
import com.google.android.gms.common.api.ApiException;
import android.os.Handler;
import android.os.Looper;
import androidx.annotation.NonNull;
import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;
import com.google.android.gms.ads.rewarded.ServerSideVerificationOptions;
import org.json.JSONObject;

/** Hosts the HTML5 game (assets/index.html) in a full-screen WebView. */
public class MainActivity extends Activity {

    private WebView web;
    private RewardedAd rewarded;
    private boolean loadingAd, adShowing, earned;
    private final Handler ui = new Handler(Looper.getMainLooper());

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#7fd0ff"));
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setLongClickable(false);
        web.setOnLongClickListener(v -> true);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return request.isForMainFrame() && !request.getUrl().toString().startsWith("file:///android_asset/");
            }
        });
        web.addJavascriptInterface(new Bridge(), "AndroidBridge");
        web.loadUrl("file:///android_asset/index.html");
        hideSystemUi();
        new Thread(() -> MobileAds.initialize(this, st -> ui.post(this::loadAd))).start();
    }

    /** Sends an ad event to the game: window.ZF_ADS.native({e: 'ready'|'notready'|'earned'|'closed'|'failed'}) */
    private void adEvent(String e, String msg) {
        try {
            JSONObject o = new JSONObject(); o.put("e", e); o.put("m", msg == null ? "" : msg);
            final String js = "window.ZF_ADS&&ZF_ADS.native(" + o.toString() + ")";
            ui.post(() -> { if (web != null) web.evaluateJavascript(js, null); });
        } catch (Exception ignore) { }
    }

    private void loadAd() {
        if (loadingAd || rewarded != null) return;
        loadingAd = true;
        RewardedAd.load(this, getString(R.string.admob_rewarded_unit), new AdRequest.Builder().build(), new RewardedAdLoadCallback() {
            @Override public void onAdLoaded(@NonNull RewardedAd ad) { rewarded = ad; loadingAd = false; adEvent("ready", ""); }
            @Override public void onAdFailedToLoad(@NonNull LoadAdError err) { rewarded = null; loadingAd = false; adEvent("notready", err.getMessage()); ui.postDelayed(MainActivity.this::loadAd, 30000); }
        });
    }

    private void showAd(String userId, String nonce) {
        if (adShowing) return;
        final RewardedAd ad = rewarded;
        if (ad == null) { adEvent("notready", "not loaded"); loadAd(); return; }
        adShowing = true; earned = false; rewarded = null;
        ad.setServerSideVerificationOptions(new ServerSideVerificationOptions.Builder().setUserId(userId).setCustomData(nonce).build());
        ad.setFullScreenContentCallback(new FullScreenContentCallback() {
            @Override public void onAdDismissedFullScreenContent() { adShowing = false; adEvent(earned ? "earned" : "closed", ""); loadAd(); }
            @Override public void onAdFailedToShowFullScreenContent(@NonNull AdError err) { adShowing = false; adEvent("failed", err.getMessage()); loadAd(); }
        });
        ad.show(this, item -> earned = true);
    }

    private static final int ZF_GOOGLE_REQUEST = 195;
    private void googleEvent(String token, String error) {
        try {
            JSONObject o = new JSONObject(); o.put("token",token == null ? "" : token); o.put("error",error == null ? "" : error);
            if(web != null) web.evaluateJavascript("window.ZF_LOGIN195&&ZF_LOGIN195.nativeResult("+o+")",null);
        } catch(Exception ignored) { }
    }
    private void googleLogin() {
        String id=getString(R.string.zf_google_client_id);
        if(!id.endsWith(".apps.googleusercontent.com")){googleEvent(null,"google_not_configured");return;}
        try {
            GoogleSignInOptions options = new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN).requestIdToken(id).build();
            startActivityForResult(GoogleSignIn.getClient(this,options).getSignInIntent(), ZF_GOOGLE_REQUEST);
        } catch(Exception e){googleEvent(null,"google_unavailable");}
    }
    @Override protected void onActivityResult(int requestCode,int resultCode,Intent data){
        super.onActivityResult(requestCode,resultCode,data);
        if(requestCode==ZF_GOOGLE_REQUEST){try{
            GoogleSignInAccount account=GoogleSignIn.getSignedInAccountFromIntent(data).getResult(ApiException.class);
            googleEvent(account == null ? null : account.getIdToken(), account == null ? "cancelled" : "");
        }catch(ApiException e){googleEvent(null,"google_"+e.getStatusCode());}}
    }
    /** Methods the game can call. ads: adsSupported/adReady/adLoad/adShow (VC193). */
    private class Bridge {
        @JavascriptInterface public void googleLogin195(){ui.post(MainActivity.this::googleLogin);}
        @JavascriptInterface public boolean adsSupported() { return true; }
        @JavascriptInterface public boolean adReady() { return rewarded != null; }
        @JavascriptInterface public void adLoad() { ui.post(MainActivity.this::loadAd); }
        @JavascriptInterface public void adShow(String userId, String nonce) { ui.post(() -> showAd(userId, nonce)); }
        @JavascriptInterface
        public void share(String text) {
            Intent i = new Intent(Intent.ACTION_SEND);
            i.setType("text/plain");
            i.putExtra(Intent.EXTRA_TEXT, text);
            startActivity(Intent.createChooser(i, "AB Z Fruit"));
        }
    }

    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(window.ZF&&ZF.back)?ZF.back():'exit'", value -> {
            if (value == null || value.contains("exit")) {
                finish();
            }
        });
    }

    @Override
    protected void onPause() {
        super.onPause();
        web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.destroy();
        }
        super.onDestroy();
    }
}
