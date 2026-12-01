package app.questline.planner;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

public final class MainActivity extends Activity {
    private static final String ASSET_HOST = "appassets.androidplatform.net";
    private static final int OPEN_BACKUP = 1;
    private static final int SAVE_BACKUP = 2;

    private WebView webView;
    private ValueCallback<Uri[]> filePicker;
    private String pendingBackup;

    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(13, 18, 26));
        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                var padding = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(padding.left, padding.top, padding.right, padding.bottom);
                return WindowInsets.CONSUMED;
            });
        }

        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(13, 18, 26));
        var settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !isAppOrigin(request.getUrl());
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loadAsset(request.getUrl());
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePicker != null) filePicker.onReceiveValue(null);
                filePicker = callback;
                Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try {
                    startActivityForResult(picker, OPEN_BACKUP);
                } catch (ActivityNotFoundException error) {
                    finishFilePicker(null);
                }
                return true;
            }
        });
        webView.addJavascriptInterface(new BackupBridge(), "QuestlineAndroid");
        root.addView(webView);
        setContentView(root);
        webView.loadUrl("https://" + ASSET_HOST + "/");
    }

    private static boolean isAppOrigin(Uri uri) {
        return "https".equals(uri.getScheme()) && ASSET_HOST.equals(uri.getHost()) && uri.getPort() == -1;
    }

    private WebResourceResponse loadAsset(Uri uri) {
        String path = uri.getPath();
        if (isAppOrigin(uri) && path != null && path.matches("/[a-zA-Z0-9_./-]*") && !path.contains("..")) {
            String asset = path.equals("/") ? "index.html" : path.substring(1);
            String type = "application/octet-stream";
            if (asset.endsWith(".html")) type = "text/html";
            else if (asset.endsWith(".js")) type = "text/javascript";
            else if (asset.endsWith(".css")) type = "text/css";
            else if (asset.endsWith(".svg")) type = "image/svg+xml";

            try {
                var headers = asset.endsWith(".html") ? Collections.singletonMap("Content-Security-Policy",
                        "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:;")
                        : Collections.<String, String>emptyMap();
                return new WebResourceResponse(type, "UTF-8", 200, "OK", headers, getAssets().open(asset));
            } catch (IOException missingAsset) {
                // Return a local error for missing package assets.
            }
        }
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private final class BackupBridge {
        @JavascriptInterface
        public void exportBackup(String filename, String contents) {
            runOnUiThread(() -> {
                if (pendingBackup != null) return;
                pendingBackup = contents;
                Intent picker = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("application/json")
                        .putExtra(Intent.EXTRA_TITLE, filename);
                try {
                    startActivityForResult(picker, SAVE_BACKUP);
                } catch (ActivityNotFoundException error) {
                    finishBackup("error");
                }
            });
        }
    }

    private void finishBackup(String result) {
        pendingBackup = null;
        webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('questline:backup-export', "
                + "{ detail: '" + result + "' }))", null);
    }

    private void finishFilePicker(Uri uri) {
        ValueCallback<Uri[]> callback = filePicker;
        filePicker = null;
        if (callback != null) callback.onReceiveValue(uri == null ? null : new Uri[] { uri });
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (request == OPEN_BACKUP) finishFilePicker(uri);
        if (request != SAVE_BACKUP || pendingBackup == null) return;
        if (uri == null) {
            finishBackup("cancelled");
            return;
        }

        try (OutputStream stream = getContentResolver().openOutputStream(uri, "wt")) {
            if (stream == null) throw new IOException("Could not open the backup file");
            stream.write(pendingBackup.getBytes(StandardCharsets.UTF_8));
        } catch (IOException | SecurityException error) {
            finishBackup("error");
            return;
        }
        finishBackup("saved");
    }
}
