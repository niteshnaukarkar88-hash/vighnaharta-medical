package com.vighnaharta.medical;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.webkit.ValueCallback;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.CookieManager;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.IOException;

public class MainActivity extends Activity {
    private WebView web;
    private ValueCallback<Uri[]> pendingFileChooser;
    private Uri pendingCameraUri;
    private File pendingCameraFile;
    private static final int FILE_CHOOSER_REQUEST = 4107;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        setContentView(web);
        web.setWebViewClient(new WebViewClient() {
            private boolean isTrustedAppOrigin(Uri target) {
                if (target == null) return false;
                Uri base = Uri.parse(BuildConfig.APP_BASE_URL);
                return "https".equalsIgnoreCase(target.getScheme())
                    && base.getHost() != null
                    && base.getHost().equalsIgnoreCase(target.getHost())
                    && effectivePort(base) == effectivePort(target);
            }

            private int effectivePort(Uri uri) {
                return uri.getPort() == -1 ? 443 : uri.getPort();
            }

            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !isTrustedAppOrigin(request.getUrl());
            }

            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return !isTrustedAppOrigin(Uri.parse(url));
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                finishPendingChooser(null);
                pendingFileChooser = callback;
                Intent gallery = new Intent(Intent.ACTION_GET_CONTENT);
                gallery.addCategory(Intent.CATEGORY_OPENABLE);
                gallery.setType("image/*");
                gallery.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                try {
                    Intent chooser = Intent.createChooser(gallery, "बिलाचा फोटो निवडा");
                    if (params != null && params.isCaptureEnabled()) {
                        Intent camera = createCameraIntent();
                        if (camera != null) chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[]{camera});
                    }
                    startActivityForResult(chooser, FILE_CHOOSER_REQUEST);
                    return true;
                } catch (Exception error) {
                    finishPendingChooser(null);
                    return false;
                }
            }
        });
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        // Harden the WebView while retaining content:// access for BillScan gallery/camera uploads.
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
            settings.setSafeBrowsingEnabled(true);
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
        web.loadUrl(BuildConfig.APP_BASE_URL);
    }

    private Intent createCameraIntent() throws IOException {
        Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
        if (camera.resolveActivity(getPackageManager()) == null) return null;
        File directory = new File(getCacheDir(), "camera");
        if (!directory.exists() && !directory.mkdirs()) return null;
        pendingCameraFile = File.createTempFile("bill_scan_", ".jpg", directory);
        pendingCameraUri = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", pendingCameraFile);
        camera.putExtra(MediaStore.EXTRA_OUTPUT, pendingCameraUri);
        camera.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        return camera;
    }

    private void finishPendingChooser(Uri[] results) {
        if (pendingFileChooser != null) {
            pendingFileChooser.onReceiveValue(results);
            pendingFileChooser = null;
        }
        if (pendingCameraFile != null) {
            boolean cameraResultSelected = false;
            if (results != null && pendingCameraUri != null) {
                for (Uri result : results) {
                    if (pendingCameraUri.equals(result)) {
                        cameraResultSelected = true;
                        break;
                    }
                }
            }
            if (!cameraResultSelected && pendingCameraFile.exists()) {
                // A gallery selection or cancellation must not leave an unused camera image in cache.
                pendingCameraFile.delete();
            }
            pendingCameraFile = null;
            pendingCameraUri = null;
        }
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != FILE_CHOOSER_REQUEST || pendingFileChooser == null) return;
        Uri[] results = null;
        if (resultCode == RESULT_OK) {
            if (data != null && data.getClipData() != null) {
                int count = data.getClipData().getItemCount();
                results = new Uri[count];
                for (int i = 0; i < count; i++) results[i] = data.getClipData().getItemAt(i).getUri();
            } else if (data != null && data.getData() != null) {
                results = new Uri[]{data.getData()};
            } else if (pendingCameraFile != null && pendingCameraFile.isFile() && pendingCameraFile.length() > 0) {
                results = new Uri[]{pendingCameraUri};
            }
        }
        finishPendingChooser(results);
    }

    @Override public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack(); else super.onBackPressed();
    }

    @Override protected void onDestroy() {
        finishPendingChooser(null);
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }
}