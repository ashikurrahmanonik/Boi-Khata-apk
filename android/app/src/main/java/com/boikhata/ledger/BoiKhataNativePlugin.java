package com.boikhata.ledger;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.provider.Settings;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Native Android bridge for offline-first BoikHata operations:
 * 1) printHtml: Opens Android PrintManager (supports Print Preview, Printers, and Save as PDF)
 *    using an offline WebView loading bundled Noto Sans Bengali fonts from assets/public/.
 * 2) saveFile: Saves JSON/CSV/HTML files to Downloads/BoikHata/ via MediaStore (API 29+)
 *    or app Documents/BoikHata/ (API 24-28) without overwriting existing files.
 * 3) shareFile: Shares generated files via FileProvider and Android share sheet.
 */
@CapacitorPlugin(name = "BoiKhataNative")
public class BoiKhataNativePlugin extends Plugin {

    private static final String SUBFOLDER = "BoikHata";
    private static final String UPDATES_SUBDIR = "updates";
    private static final int MAX_REDIRECTS = 5;
    private static final int MAX_MANIFEST_BYTES = 256 * 1024;
    private static final int CONNECT_TIMEOUT_MS = 15000;
    private static final int READ_TIMEOUT_MS = 30000;
    private static final Set<String> ALLOWED_UPDATE_HOSTS = new HashSet<>(Arrays.asList(
            "github.com",
            "objects.githubusercontent.com",
            "release-assets.githubusercontent.com",
            "raw.githubusercontent.com"
    ));

    // Keep a strong reference so GC never destroys the WebView while PrintManager renders it.
    private WebView activePrintWebView;
    private final ExecutorService networkExecutor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void printHtml(final PluginCall call) {
        final String html = call.getString("html", "");
        final String rawJobName = call.getString("jobName", "BoikHata-Report");
        final String paperSize = call.getString("paperSize", "A5");
        final String orientation = call.getString("orientation", "portrait");
        final Double widthMm = call.getDouble("widthMm", 148.0);
        final Double heightMm = call.getDouble("heightMm", 210.0);

        if (html == null || html.trim().isEmpty()) {
            call.reject("প্রিন্ট করার জন্য কোনো তথ্য পাওয়া যায়নি।");
            return;
        }

        final Activity activity = getActivity();
        if (activity == null || activity.isFinishing()) {
            call.reject("প্রিন্ট সার্ভিস চালু করা যায়নি।");
            return;
        }

        final String safeJobName = sanitizeFilename(rawJobName, "BoikHata-Report");

        activity.runOnUiThread(() -> {
            try {
                final PrintManager printManager =
                        (PrintManager) activity.getSystemService(Context.PRINT_SERVICE);
                if (printManager == null) {
                    call.reject("এই ডিভাইসে Android Print Service পাওয়া যায়নি।");
                    return;
                }

                // Dispose previous print WebView cleanly if any
                if (activePrintWebView != null) {
                    try {
                        activePrintWebView.destroy();
                    } catch (Exception ignored) {
                        // Ignore cleanup issues on old WebView instance
                    }
                    activePrintWebView = null;
                }

                final WebView printWebView = new WebView(activity);
                final WebSettings settings = printWebView.getSettings();
                settings.setJavaScriptEnabled(true);
                settings.setAllowFileAccess(true);
                settings.setAllowContentAccess(false);
                settings.setBlockNetworkLoads(true);
                settings.setDefaultTextEncodingName("UTF-8");
                settings.setLoadWithOverviewMode(true);
                settings.setUseWideViewPort(true);
                settings.setBuiltInZoomControls(false);
                settings.setDisplayZoomControls(false);

                final AtomicBoolean printTriggered = new AtomicBoolean(false);
                final Handler handler = new Handler(Looper.getMainLooper());

                final Runnable launchPrintDialog = () -> {
                    if (!printTriggered.compareAndSet(false, true)) {
                        return;
                    }
                    if (activity.isFinishing()) {
                        call.reject("প্রিন্ট স্ক্রিন বন্ধ হয়ে গেছে।");
                        return;
                    }
                    try {
                        PrintDocumentAdapter adapter =
                                printWebView.createPrintDocumentAdapter(safeJobName);
                        PrintAttributes attributes = buildPrintAttributes(
                                paperSize, orientation, widthMm, heightMm
                        );
                        printManager.print(safeJobName, adapter, attributes);

                        JSObject result = new JSObject();
                        result.put("ok", true);
                        result.put("jobName", safeJobName);
                        call.resolve(result);
                    } catch (Exception ex) {
                        call.reject("প্রিন্ট ডায়ালগ খোলা যায়নি: " + ex.getMessage());
                    }
                };

                printWebView.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                        return true;
                    }

                    @Override
                    public void onPageFinished(WebView view, String url) {
                        // Wait for bundled Noto Sans Bengali font faces to be ready before creating PDF
                        try {
                            view.evaluateJavascript(
                                    "(function(){if(document.fonts&&document.fonts.ready){document.fonts.ready.then(function(){window.__boikhataFontsReady=true;});return 'pending';}return 'ready';})();",
                                    value -> handler.postDelayed(launchPrintDialog, 320)
                            );
                        } catch (Exception ignored) {
                            handler.postDelayed(launchPrintDialog, 350);
                        }
                        // Safety fallback in case evaluateJavascript callback is delayed
                        handler.postDelayed(launchPrintDialog, 900);
                    }
                });

                activePrintWebView = printWebView;
                printWebView.loadDataWithBaseURL(
                        "file:///android_asset/public/",
                        html,
                        "text/html",
                        "UTF-8",
                        null
                );
            } catch (Exception ex) {
                call.reject("প্রিন্ট প্রস্তুতিতে সমস্যা হয়েছে: " + ex.getMessage());
            }
        });
    }

    @PluginMethod
    public void saveFile(PluginCall call) {
        String rawFilename = call.getString("filename", "boikhata-export.txt");
        String content = call.getString("content", "");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        boolean isBase64 = Boolean.TRUE.equals(call.getBoolean("isBase64", false));

        if (content == null) {
            call.reject("সংরক্ষণ করার মতো কোনো ডেটা নেই।");
            return;
        }

        String safeName = sanitizeFilename(rawFilename, "boikhata-export.txt");
        byte[] bytes;
        try {
            bytes = isBase64
                    ? Base64.decode(content, Base64.DEFAULT)
                    : content.getBytes(StandardCharsets.UTF_8);
        } catch (Exception ex) {
            call.reject("ফাইলের ডেটা প্রক্রিয়াকরণে সমস্যা হয়েছে: " + ex.getMessage());
            return;
        }

        Context context = getContext();
        if (context == null) {
            call.reject("অ্যাপ স্টোরেজ পাওয়া যায়নি।");
            return;
        }

        try {
            JSObject result = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                    ? saveToMediaStoreDownloads(context, safeName, mimeType, bytes)
                    : saveToExternalDocuments(context, safeName, bytes);
            call.resolve(result);
        } catch (Exception ex) {
            call.reject("ফাইল সংরক্ষণ করা যায়নি: " + ex.getMessage());
        }
    }

    @PluginMethod
    public void shareFile(PluginCall call) {
        String rawFilename = call.getString("filename", "boikhata-export.txt");
        String content = call.getString("content", "");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        boolean isBase64 = Boolean.TRUE.equals(call.getBoolean("isBase64", false));
        String title = call.getString("title", "বইখাতা ফাইল শেয়ার করুন");

        String safeName = sanitizeFilename(rawFilename, "boikhata-export.txt");
        byte[] bytes;
        try {
            bytes = isBase64
                    ? Base64.decode(content, Base64.DEFAULT)
                    : content.getBytes(StandardCharsets.UTF_8);
        } catch (Exception ex) {
            call.reject("শেয়ার করার ডেটা তৈরি করা যায়নি: " + ex.getMessage());
            return;
        }

        Activity activity = getActivity();
        Context context = getContext();
        if (activity == null || context == null) {
            call.reject("শেয়ার অপশন চালু করা যায়নি।");
            return;
        }

        try {
            File exportDir = new File(context.getCacheDir(), "exports");
            if (!exportDir.exists() && !exportDir.mkdirs()) {
                call.reject("অস্থায়ী ফোল্ডার তৈরি করা যায়নি।");
                return;
            }
            File outFile = new File(exportDir, safeName);
            try (FileOutputStream fos = new FileOutputStream(outFile, false)) {
                fos.write(bytes);
                fos.flush();
            }

            Uri contentUri = FileProvider.getUriForFile(
                    context,
                    context.getPackageName() + ".fileprovider",
                    outFile
            );

            String cleanMime = stripCharset(mimeType);
            Intent sendIntent = new Intent(Intent.ACTION_SEND);
            sendIntent.setType(cleanMime);
            sendIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
            sendIntent.putExtra(Intent.EXTRA_SUBJECT, safeName);
            sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(sendIntent, title);
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            activity.runOnUiThread(() -> activity.startActivity(chooser));

            JSObject result = new JSObject();
            result.put("ok", true);
            result.put("filename", safeName);
            call.resolve(result);
        } catch (Exception ex) {
            call.reject("ফাইল শেয়ার করা যায়নি: " + ex.getMessage());
        }
    }

    @PluginMethod
    public void getAppInfo(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.reject("অ্যাপের তথ্য পাওয়া যায়নি।");
            return;
        }
        try {
            PackageManager pm = context.getPackageManager();
            PackageInfo info = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                    ? pm.getPackageInfo(context.getPackageName(), PackageManager.PackageInfoFlags.of(0))
                    : pm.getPackageInfo(context.getPackageName(), 0);
            long versionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? info.getLongVersionCode()
                    : info.versionCode;
            String versionName = info.versionName != null ? info.versionName : "0.0.0";

            JSObject result = new JSObject();
            result.put("packageName", context.getPackageName());
            result.put("versionName", versionName);
            result.put("versionCode", versionCode);
            call.resolve(result);
        } catch (Exception ex) {
            call.reject("অ্যাপ ভার্সন পড়া যায়নি: " + ex.getMessage());
        }
    }

    @PluginMethod
    public void fetchTextUrl(final PluginCall call) {
        final String rawUrl = call.getString("url", "");
        if (rawUrl == null || rawUrl.trim().isEmpty()) {
            call.reject("ম্যানিফেস্ট URL পাওয়া যায়নি।");
            return;
        }
        final String trimmedUrl = rawUrl.trim();
        if (!isAllowedGitHubHttpsUrl(trimmedUrl)) {
            call.reject("নিরাপত্তার কারণে শুধুমাত্র GitHub HTTPS লিংক অনুমোদিত।");
            return;
        }

        networkExecutor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                conn = openAllowedHttpsConnection(trimmedUrl, "application/json, text/plain, */*");
                int status = conn.getResponseCode();
                if (status < 200 || status >= 300) {
                    call.reject("সার্ভার থেকে উত্তর পাওয়া যায়নি (কোড " + status + ")।");
                    return;
                }
                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                    byte[] buffer = new byte[8192];
                    int read;
                    int total = 0;
                    while ((read = in.read(buffer)) != -1) {
                        total += read;
                        if (total > MAX_MANIFEST_BYTES) {
                            call.reject("ম্যানিফেস্ট ফাইলটি অস্বাভাবিক বড়।");
                            return;
                        }
                        out.write(buffer, 0, read);
                    }
                    JSObject result = new JSObject();
                    result.put("ok", true);
                    result.put("status", status);
                    result.put("body", out.toString(StandardCharsets.UTF_8.name()));
                    call.resolve(result);
                }
            } catch (Exception ex) {
                call.reject("তথ্য আনা যায়নি: " + (ex.getMessage() != null ? ex.getMessage() : "নেটওয়ার্ক ত্রুটি"));
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }

    @PluginMethod
    public void downloadAndInstallApk(final PluginCall call) {
        final String rawUrl = call.getString("apkUrl", "");
        final String rawVersion = call.getString("version", "latest");
        final String expectedSha256 = call.getString("expectedSha256", "");

        if (rawUrl == null || rawUrl.trim().isEmpty()) {
            call.reject("APK ডাউনলোড লিংক পাওয়া যায়নি।");
            return;
        }
        final String trimmedUrl = rawUrl.trim();
        if (!isAllowedGitHubHttpsUrl(trimmedUrl)) {
            call.reject("নিরাপত্তার কারণে শুধুমাত্র GitHub HTTPS APK লিংক অনুমোদিত।");
            return;
        }

        final Context context = getContext();
        final Activity activity = getActivity();
        if (context == null || activity == null) {
            call.reject("ডাউনলোড সার্ভিস চালু করা যায়নি।");
            return;
        }

        final String safeVer = sanitizeFilename(
                (rawVersion != null ? rawVersion : "latest").replaceAll("[^0-9A-Za-z._-]", ""),
                "latest"
        );
        final String apkFilename = "boikhata-update-" + safeVer + ".apk";

        networkExecutor.execute(() -> {
            HttpURLConnection conn = null;
            File outFile = null;
            try {
                File updatesDir = new File(context.getCacheDir(), UPDATES_SUBDIR);
                if (!updatesDir.exists() && !updatesDir.mkdirs()) {
                    call.reject("আপডেট ফোল্ডার তৈরি করা যায়নি।");
                    return;
                }

                // Clean older cached update APKs before downloading the new one
                File[] oldFiles = updatesDir.listFiles();
                if (oldFiles != null) {
                    for (File old : oldFiles) {
                        if (old.isFile() && old.getName().endsWith(".apk")) {
                            //noinspection ResultOfMethodCallIgnored
                            old.delete();
                        }
                    }
                }

                outFile = new File(updatesDir, apkFilename);
                String canonicalDir = updatesDir.getCanonicalPath() + File.separator;
                if (!outFile.getCanonicalPath().startsWith(canonicalDir)) {
                    call.reject("অবৈধ ফাইল পথ শনাক্ত হয়েছে।");
                    return;
                }

                conn = openAllowedHttpsConnection(trimmedUrl, "application/vnd.android.package-archive, */*");
                int status = conn.getResponseCode();
                if (status < 200 || status >= 300) {
                    call.reject("APK ডাউনলোড করা যায়নি (কোড " + status + ")।");
                    return;
                }

                long totalBytes = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N
                        ? conn.getContentLengthLong()
                        : conn.getContentLength();

                MessageDigest digest = (expectedSha256 != null && expectedSha256.trim().length() == 64)
                        ? MessageDigest.getInstance("SHA-256")
                        : null;

                long receivedBytes = 0;
                int lastPercent = -1;
                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream fos = new FileOutputStream(outFile, false)) {
                    byte[] buffer = new byte[16384];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        fos.write(buffer, 0, read);
                        if (digest != null) {
                            digest.update(buffer, 0, read);
                        }
                        receivedBytes += read;
                        int percent = totalBytes > 0
                                ? (int) Math.min(100, Math.round((receivedBytes * 100.0) / totalBytes))
                                : -1;
                        if (percent != lastPercent && (percent < 0 || percent == 100 || percent - lastPercent >= 2)) {
                            lastPercent = percent;
                            JSObject prog = new JSObject();
                            prog.put("percent", percent);
                            prog.put("receivedBytes", receivedBytes);
                            prog.put("totalBytes", totalBytes);
                            notifyListeners("apkDownloadProgress", prog);
                        }
                    }
                    fos.flush();
                }

                if (outFile.length() < 1024 || !hasZipMagicBytes(outFile)) {
                    //noinspection ResultOfMethodCallIgnored
                    outFile.delete();
                    call.reject("ডাউনলোড করা ফাইলটি বৈধ APK নয়। অনুগ্রহ করে পরে আবার চেষ্টা করুন।");
                    return;
                }

                if (digest != null) {
                    String actualSha = bytesToHex(digest.digest());
                    if (!actualSha.equalsIgnoreCase(expectedSha256.trim())) {
                        //noinspection ResultOfMethodCallIgnored
                        outFile.delete();
                        call.reject("APK ফাইল যাচাই ব্যর্থ হয়েছে (SHA-256 মিলেনি)। নিরাপদ থাকার জন্য ইনস্টল বাতিল করা হয়েছে।");
                        return;
                    }
                }

                final File verifiedApk = outFile;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                        && !context.getPackageManager().canRequestPackageInstalls()) {
                    activity.runOnUiThread(() -> {
                        try {
                            Intent permIntent = new Intent(
                                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                    Uri.parse("package:" + context.getPackageName())
                            );
                            permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            activity.startActivity(permIntent);
                        } catch (Exception ignored) {
                            // User can still enable permission manually from app settings
                        }
                    });
                    JSObject result = new JSObject();
                    result.put("ok", true);
                    result.put("needsInstallPermission", true);
                    result.put("filename", verifiedApk.getName());
                    call.resolve(result);
                    return;
                }

                launchPackageInstaller(activity, context, verifiedApk);
                JSObject result = new JSObject();
                result.put("ok", true);
                result.put("needsInstallPermission", false);
                result.put("filename", verifiedApk.getName());
                call.resolve(result);
            } catch (Exception ex) {
                if (outFile != null && outFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    outFile.delete();
                }
                call.reject("APK ডাউনলোড বা ইনস্টল করা যায়নি: " + (ex.getMessage() != null ? ex.getMessage() : "ত্রুটি"));
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }

    @PluginMethod
    public void installDownloadedApk(PluginCall call) {
        String rawFilename = call.getString("filename", "");
        Context context = getContext();
        Activity activity = getActivity();
        if (context == null || activity == null) {
            call.reject("ইনস্টলার চালু করা যায়নি।");
            return;
        }
        String safeName = sanitizeFilename(rawFilename, "");
        if (safeName.isEmpty() || !safeName.endsWith(".apk")) {
            call.reject("ডাউনলোড করা APK ফাইল পাওয়া যায়নি।");
            return;
        }
        try {
            File updatesDir = new File(context.getCacheDir(), UPDATES_SUBDIR);
            File apkFile = new File(updatesDir, safeName);
            String canonicalDir = updatesDir.getCanonicalPath() + File.separator;
            if (!apkFile.getCanonicalPath().startsWith(canonicalDir) || !apkFile.exists()) {
                call.reject("ডাউনলোড করা APK ফাইল পাওয়া যায়নি। আবার ডাউনলোড করুন।");
                return;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    && !context.getPackageManager().canRequestPackageInstalls()) {
                Intent permIntent = new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + context.getPackageName())
                );
                permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                activity.startActivity(permIntent);
                JSObject result = new JSObject();
                result.put("ok", true);
                result.put("needsInstallPermission", true);
                result.put("filename", safeName);
                call.resolve(result);
                return;
            }
            launchPackageInstaller(activity, context, apkFile);
            JSObject result = new JSObject();
            result.put("ok", true);
            result.put("needsInstallPermission", false);
            result.put("filename", safeName);
            call.resolve(result);
        } catch (Exception ex) {
            call.reject("Android Package Installer খোলা যায়নি: " + ex.getMessage());
        }
    }

    private void launchPackageInstaller(Activity activity, Context context, File apkFile) {
        final Uri apkUri = FileProvider.getUriForFile(
                context,
                context.getPackageName() + ".fileprovider",
                apkFile
        );
        activity.runOnUiThread(() -> {
            try {
                Intent installIntent = new Intent(Intent.ACTION_VIEW);
                installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                activity.startActivity(installIntent);
            } catch (Exception ignored) {
                // Handled gracefully if launcher cannot resolve installer activity
            }
        });
    }

    private boolean isAllowedGitHubHttpsUrl(String urlString) {
        try {
            URL url = new URL(urlString);
            String protocol = url.getProtocol();
            String host = url.getHost();
            return "https".equalsIgnoreCase(protocol)
                    && host != null
                    && ALLOWED_UPDATE_HOSTS.contains(host.toLowerCase(Locale.US));
        } catch (Exception ignored) {
            return false;
        }
    }

    private HttpURLConnection openAllowedHttpsConnection(String startUrl, String acceptHeader)
            throws IOException {
        String currentUrl = startUrl;
        for (int hops = 0; hops <= MAX_REDIRECTS; hops++) {
            if (!isAllowedGitHubHttpsUrl(currentUrl)) {
                throw new IOException("অননুমোদিত রিডাইরেক্ট লিংক ব্লক করা হয়েছে।");
            }
            HttpURLConnection conn = (HttpURLConnection) new URL(currentUrl).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setRequestProperty("Accept", acceptHeader);
            conn.setRequestProperty("Cache-Control", "no-cache");
            conn.setRequestProperty("User-Agent", "BoikHata-Android-Updater");
            conn.connect();

            int status = conn.getResponseCode();
            if (status == HttpURLConnection.HTTP_MOVED_TEMP
                    || status == HttpURLConnection.HTTP_MOVED_PERM
                    || status == HttpURLConnection.HTTP_SEE_OTHER
                    || status == 307
                    || status == 308) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.trim().isEmpty()) {
                    throw new IOException("রিডাইরেক্ট লিংক পাওয়া যায়নি।");
                }
                URL resolved = new URL(new URL(currentUrl), location.trim());
                currentUrl = resolved.toString();
                continue;
            }
            return conn;
        }
        throw new IOException("অতিরিক্ত রিডাইরেক্ট হয়েছে।");
    }

    private boolean hasZipMagicBytes(File file) {
        byte[] magic = new byte[4];
        try (FileInputStream fis = new FileInputStream(file)) {
            int n = fis.read(magic);
            return n == 4 && magic[0] == 0x50 && magic[1] == 0x4B && magic[2] == 0x03 && magic[3] == 0x04;
        } catch (IOException ignored) {
            return false;
        }
    }

    private String bytesToHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(String.format(Locale.US, "%02x", b & 0xFF));
        }
        return sb.toString();
    }

    private JSObject saveToMediaStoreDownloads(
            Context context, String desiredName, String mimeType, byte[] bytes
    ) throws IOException {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            return saveToExternalDocuments(context, desiredName, bytes);
        }
        ContentResolver resolver = context.getContentResolver();
        String relativePath = Environment.DIRECTORY_DOWNLOADS + "/" + SUBFOLDER + "/";
        String finalName = pickUniqueMediaStoreName(resolver, relativePath, desiredName);
        String cleanMime = stripCharset(mimeType);

        ContentValues values = new ContentValues();
        values.put(MediaStore.Downloads.DISPLAY_NAME, finalName);
        values.put(MediaStore.Downloads.MIME_TYPE, cleanMime);
        values.put(MediaStore.Downloads.RELATIVE_PATH, relativePath);
        values.put(MediaStore.Downloads.IS_PENDING, 1);

        Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        if (uri == null) {
            throw new IOException("Downloads ফোল্ডারে ফাইল তৈরি করা যায়নি।");
        }

        try (OutputStream out = resolver.openOutputStream(uri)) {
            if (out == null) {
                throw new IOException("ফাইল লেখার জন্য খোলা যায়নি।");
            }
            out.write(bytes);
            out.flush();
        } catch (IOException ex) {
            resolver.delete(uri, null, null);
            throw ex;
        }

        ContentValues finish = new ContentValues();
        finish.put(MediaStore.Downloads.IS_PENDING, 0);
        resolver.update(uri, finish, null, null);

        JSObject result = new JSObject();
        result.put("ok", true);
        result.put("filename", finalName);
        result.put("location", "Downloads/" + SUBFOLDER + "/" + finalName);
        result.put("uri", uri.toString());
        return result;
    }

    private String pickUniqueMediaStoreName(
            ContentResolver resolver, String relativePath, String desiredName
    ) {
        if (!mediaStoreFileExists(resolver, relativePath, desiredName)) {
            return desiredName;
        }
        String[] parts = splitNameAndExt(desiredName);
        for (int i = 1; i <= 200; i++) {
            String candidate = parts[0] + " (" + i + ")" + parts[1];
            if (!mediaStoreFileExists(resolver, relativePath, candidate)) {
                return candidate;
            }
        }
        return parts[0] + "-" + System.currentTimeMillis() + parts[1];
    }

    private boolean mediaStoreFileExists(
            ContentResolver resolver, String relativePath, String displayName
    ) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            return false;
        }
        String[] projection = new String[]{MediaStore.Downloads._ID};
        String selection = MediaStore.Downloads.RELATIVE_PATH + "=? AND " +
                MediaStore.Downloads.DISPLAY_NAME + "=?";
        String[] selectionArgs = new String[]{relativePath, displayName};

        try (Cursor cursor = resolver.query(
                MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                projection,
                selection,
                selectionArgs,
                null
        )) {
            return cursor != null && cursor.moveToFirst();
        } catch (Exception ignored) {
            return false;
        }
    }

    private JSObject saveToExternalDocuments(
            Context context, String desiredName, byte[] bytes
    ) throws IOException {
        File baseDir = context.getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS);
        if (baseDir == null) {
            baseDir = context.getFilesDir();
        }
        File targetDir = new File(baseDir, SUBFOLDER);
        if (!targetDir.exists() && !targetDir.mkdirs()) {
            throw new IOException("Documents/BoikHata ফোল্ডার তৈরি করা যায়নি।");
        }

        File outFile = pickUniqueDiskFile(targetDir, desiredName);
        try (FileOutputStream fos = new FileOutputStream(outFile, false)) {
            fos.write(bytes);
            fos.flush();
        }

        JSObject result = new JSObject();
        result.put("ok", true);
        result.put("filename", outFile.getName());
        result.put("location", "Documents/" + SUBFOLDER + "/" + outFile.getName());
        result.put("uri", outFile.getAbsolutePath());
        return result;
    }

    private File pickUniqueDiskFile(File dir, String desiredName) {
        File candidate = new File(dir, desiredName);
        if (!candidate.exists()) {
            return candidate;
        }
        String[] parts = splitNameAndExt(desiredName);
        for (int i = 1; i <= 200; i++) {
            File next = new File(dir, parts[0] + " (" + i + ")" + parts[1]);
            if (!next.exists()) {
                return next;
            }
        }
        return new File(dir, parts[0] + "-" + System.currentTimeMillis() + parts[1]);
    }

    private PrintAttributes buildPrintAttributes(
            String paperSize, String orientation, Double widthMm, Double heightMm
    ) {
        PrintAttributes.MediaSize mediaSize;
        if ("A4".equalsIgnoreCase(paperSize)) {
            mediaSize = PrintAttributes.MediaSize.ISO_A4;
        } else if ("custom".equalsIgnoreCase(paperSize)) {
            double w = widthMm != null ? Math.max(80.0, Math.min(450.0, widthMm)) : 148.0;
            double h = heightMm != null ? Math.max(80.0, Math.min(600.0, heightMm)) : 210.0;
            int minMils = (int) Math.round(Math.min(w, h) * 39.3701);
            int maxMils = (int) Math.round(Math.max(w, h) * 39.3701);
            mediaSize = new PrintAttributes.MediaSize(
                    "BOIKHATA_CUSTOM", "Custom", minMils, maxMils
            );
        } else {
            mediaSize = PrintAttributes.MediaSize.ISO_A5;
        }

        if ("landscape".equalsIgnoreCase(orientation)) {
            mediaSize = mediaSize.asLandscape();
        } else {
            mediaSize = mediaSize.asPortrait();
        }

        return new PrintAttributes.Builder()
                .setMediaSize(mediaSize)
                .setResolution(new PrintAttributes.Resolution("pdf", "PDF", 300, 300))
                .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                .build();
    }

    private String sanitizeFilename(String input, String fallback) {
        if (input == null) return fallback;
        String cleaned = input
                .replace("\\", "_")
                .replace("/", "_")
                .replace("..", "_")
                .replaceAll("[\\p{Cntrl}:*?\"<>|]", "")
                .trim();
        if (cleaned.isEmpty()) return fallback;
        return cleaned.length() > 100 ? cleaned.substring(0, 100) : cleaned;
    }

    private String[] splitNameAndExt(String filename) {
        int dot = filename.lastIndexOf('.');
        if (dot <= 0 || dot == filename.length() - 1) {
            return new String[]{filename, ""};
        }
        return new String[]{filename.substring(0, dot), filename.substring(dot)};
    }

    private String stripCharset(String mimeType) {
        if (mimeType == null || mimeType.trim().isEmpty()) {
            return "application/octet-stream";
        }
        int semi = mimeType.indexOf(';');
        String base = semi >= 0 ? mimeType.substring(0, semi) : mimeType;
        return base.trim().isEmpty() ? "application/octet-stream" : base.trim();
    }

    @Override
    protected void handleOnDestroy() {
        if (activePrintWebView != null) {
            try {
                activePrintWebView.destroy();
            } catch (Exception ignored) {
                // Ignore destroy issues
            }
            activePrintWebView = null;
        }
        networkExecutor.shutdownNow();
        super.handleOnDestroy();
    }
}
