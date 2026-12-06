package com.ahmeddevx.mongez;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

public class MainActivity extends Activity {
    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private static final int FILE_CHOOSER_REQUEST = 1001;

    /** Bridge used by the web app: window.Android.saveFile / saveFileChunk. */
    public class FileBridge {
        private File stagingFile() {
            return new File(getCacheDir(), "mongez-staging.bin");
        }

        private void toast(final String msg) {
            MainActivity.this.runOnUiThread(new Runnable() {
                @Override public void run() {
                    Toast.makeText(MainActivity.this, msg, Toast.LENGTH_LONG).show();
                }
            });
        }

        private boolean publishToDownloads(File src, String filename) {
            try {
                String name = (filename == null || filename.isEmpty()) ? "mongez-file" : filename;
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, name);
                    values.put(MediaStore.Downloads.MIME_TYPE, "application/octet-stream");
                    values.put(MediaStore.Downloads.IS_PENDING, 1);
                    ContentResolver resolver = getContentResolver();
                    Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) return false;
                    OutputStream out = resolver.openOutputStream(uri);
                    if (out == null) return false;
                    java.io.InputStream in = new java.io.FileInputStream(src);
                    byte[] buf = new byte[65536];
                    int r;
                    while ((r = in.read(buf)) != -1) out.write(buf, 0, r);
                    in.close();
                    out.close();
                    values.clear();
                    values.put(MediaStore.Downloads.IS_PENDING, 0);
                    resolver.update(uri, values, null, null);
                } else {
                    File dir = Environment.getExternalStoragePublicDirectory(
                            Environment.DIRECTORY_DOWNLOADS);
                    if (dir != null && !dir.exists()) dir.mkdirs();
                    File file = new File(dir, name);
                    java.io.InputStream in = new java.io.FileInputStream(src);
                    FileOutputStream out = new FileOutputStream(file);
                    byte[] buf = new byte[65536];
                    int r;
                    while ((r = in.read(buf)) != -1) out.write(buf, 0, r);
                    in.close();
                    out.close();
                }
                toast("Saved to Downloads: " + name);
                return true;
            } catch (Exception e) {
                toast("Save failed");
                return false;
            }
        }

        @JavascriptInterface
        public boolean saveFile(String base64, String filename) {
            try {
                File staging = stagingFile();
                FileOutputStream out = new FileOutputStream(staging, false);
                out.write(Base64.decode(base64, Base64.DEFAULT));
                out.close();
                boolean ok = publishToDownloads(staging, filename);
                staging.delete();
                return ok;
            } catch (Exception e) {
                toast("Save failed");
                return false;
            }
        }

        @JavascriptInterface
        public boolean saveFileChunk(String base64, String filename, boolean first, boolean last) {
            try {
                File staging = stagingFile();
                FileOutputStream out = new FileOutputStream(staging, !first);
                out.write(Base64.decode(base64, Base64.DEFAULT));
                out.close();
                if (last) {
                    boolean ok = publishToDownloads(staging, filename);
                    staging.delete();
                    return ok;
                }
                return true;
            } catch (Exception e) {
                toast("Save failed");
                return false;
            }
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        webView = new WebView(this);
        setContentView(webView);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        // Allow the bundled ES-module app to load its own asset files.
        s.setAllowFileAccessFromFileURLs(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);

        webView.addJavascriptInterface(new FileBridge(), "Android");
        webView.setWebViewClient(new WebViewClient());
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view,
                    ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                Intent intent = params.createIntent();
                try {
                    startActivityForResult(intent, FILE_CHOOSER_REQUEST);
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
                return true;
            }
        });

        webView.loadUrl("file:///android_asset/www/index.html");
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQUEST) {
            Uri[] results = null;
            if (resultCode == RESULT_OK && data != null) {
                results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            }
            if (filePathCallback != null) {
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            }
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }
}
