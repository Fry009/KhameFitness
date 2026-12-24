package com.khamebox.fitness;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** Base común de las dos apps: un WebView a pantalla completa que carga el juego desde el propio aparato. */
public abstract class GameActivity extends Activity {
    private static final String SITE = "khamefitness.khamesoul.workers.dev";
    protected WebView web;

    protected void openGame(int port, String path) {
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        // Solo en las copias de pruebas (DEBUG=1 en build-apk.sh): deja medir el juego por USB.
        if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        web = new WebView(this);
        web.setBackgroundColor(0xFF14182B);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        final String origin = "http://127.0.0.1:" + port;
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (r.getUrl().toString().startsWith(origin + "/")) return false;
                // Nada de salir a internet, salvo nuestra web, que se abre en el navegador.
                if ("https".equals(r.getUrl().getScheme()) && SITE.equals(r.getUrl().getHost())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (ActivityNotFoundException ignored) { }
                }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> onCameraRequest(request));
            }
        });
        onWebReady(web);
        setContentView(web);
        web.requestFocus();
        web.loadUrl(origin + path);
    }

    protected void onWebReady(WebView web) { }

    protected void onCameraRequest(PermissionRequest request) { request.deny(); }

    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    /** El botón Atrás del mando o del móvil lo decide el juego (volver, pausa); en el inicio, sale. */
    @Override public void onBackPressed() {
        if (web == null) {
            super.onBackPressed();
            return;
        }
        web.evaluateJavascript("window.khameBack ? window.khameBack() : false", handled -> {
            if (!"true".equals(handled)) finish();
        });
    }

    @Override protected void onPause() {
        super.onPause();
        if (web != null) web.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }

    @Override protected void onCreate(Bundle b) { super.onCreate(b); }
}
