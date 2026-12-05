package com.cemsteax.cementerp;

import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // White status/navigation icons over dark #161b24 bars
        WindowInsetsControllerCompat insetsController =
            new WindowInsetsControllerCompat(getWindow(), getWindow().getDecorView());
        insetsController.setAppearanceLightStatusBars(false);
        insetsController.setAppearanceLightNavigationBars(false);

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            getWindow().setStatusBarColor(Color.parseColor("#161b24"));
            getWindow().setNavigationBarColor(Color.parseColor("#161b24"));
        }

        // Handle Android 15/16+ edge-to-edge insets so status bar, cutouts, nav bar, and IME never overlap WebView UI
        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            contentView.setBackgroundColor(Color.parseColor("#161b24"));
            ViewCompat.setOnApplyWindowInsetsListener(contentView, (v, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars()
                        | WindowInsetsCompat.Type.displayCutout()
                        | WindowInsetsCompat.Type.ime()
                );
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(contentView);
        }

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.addJavascriptInterface(new AndroidNativeBridge(), "AndroidNativeBridge");
        }
    }

    public class AndroidNativeBridge {

        @JavascriptInterface
        public String savePdf(String base64Data, String filename) {
            JSONObject result = new JSONObject();
            try {
                if (base64Data == null || base64Data.isEmpty()) {
                    throw new IllegalArgumentException("Empty PDF payload");
                }

                String cleanBase64 = base64Data;
                int commaIdx = cleanBase64.indexOf(',');
                if (commaIdx >= 0) {
                    cleanBase64 = cleanBase64.substring(commaIdx + 1);
                }
                byte[] pdfBytes = Base64.decode(cleanBase64, Base64.DEFAULT);

                String safeName = (filename == null || filename.trim().isEmpty())
                    ? "CemSteax_Document.pdf"
                    : filename.replaceAll("[^a-zA-Z0-9._-]", "_");
                if (!safeName.toLowerCase().endsWith(".pdf")) {
                    safeName = safeName + ".pdf";
                }

                String savedLocation = "Downloads/CemSteax/" + safeName;

                // 1. Save permanently to Android Downloads/CemSteax folder
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentResolver resolver = getContentResolver();
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, "application/pdf");
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/CemSteax");
                    Uri downloadUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (downloadUri == null) {
                        throw new IllegalStateException("Could not create file in Downloads");
                    }
                    try (OutputStream out = resolver.openOutputStream(downloadUri)) {
                        if (out == null) {
                            throw new IllegalStateException("Could not open Downloads output stream");
                        }
                        out.write(pdfBytes);
                        out.flush();
                    }
                } else {
                    File appDownloads = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    if (appDownloads != null) {
                        if (!appDownloads.exists()) appDownloads.mkdirs();
                        File outFile = new File(appDownloads, safeName);
                        try (FileOutputStream fos = new FileOutputStream(outFile)) {
                            fos.write(pdfBytes);
                            fos.flush();
                        }
                        savedLocation = outFile.getAbsolutePath();
                    }
                }

                // 2. Write a FileProvider-accessible cache copy to open/share immediately
                File cacheDir = new File(getCacheDir(), "pdfs");
                if (!cacheDir.exists()) {
                    cacheDir.mkdirs();
                }
                File cacheFile = new File(cacheDir, safeName);
                try (FileOutputStream fos = new FileOutputStream(cacheFile)) {
                    fos.write(pdfBytes);
                    fos.flush();
                }

                Uri contentUri = FileProvider.getUriForFile(
                    MainActivity.this,
                    getPackageName() + ".fileprovider",
                    cacheFile
                );

                final String finalSafeName = safeName;
                runOnUiThread(() -> openOrSharePdf(contentUri, finalSafeName));

                result.put("success", true);
                result.put("location", savedLocation);
                return result.toString();
            } catch (Exception e) {
                try {
                    result.put("success", false);
                    result.put("error", e.getMessage() != null ? e.getMessage() : "PDF save failed");
                } catch (Exception ignored) {}
                return result.toString();
            }
        }

        private void openOrSharePdf(Uri contentUri, String filename) {
            Intent viewIntent = new Intent(Intent.ACTION_VIEW);
            viewIntent.setDataAndType(contentUri, "application/pdf");
            viewIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            try {
                startActivity(viewIntent);
            } catch (ActivityNotFoundException noViewer) {
                Intent shareIntent = new Intent(Intent.ACTION_SEND);
                shareIntent.setType("application/pdf");
                shareIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
                shareIntent.putExtra(Intent.EXTRA_SUBJECT, filename);
                shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                Intent chooser = Intent.createChooser(shareIntent, "Open or Share " + filename);
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                try {
                    startActivity(chooser);
                } catch (Exception ignored) {}
            }
        }

        @JavascriptInterface
        public boolean openExternalUrl(String url) {
            if (url == null || url.trim().isEmpty()) return false;
            String trimmed = url.trim();
            if (!trimmed.startsWith("https://") && !trimmed.startsWith("http://") && !trimmed.startsWith("whatsapp://")) {
                return false;
            }
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(trimmed));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
                return true;
            } catch (Exception e) {
                return false;
            }
        }
    }
}
