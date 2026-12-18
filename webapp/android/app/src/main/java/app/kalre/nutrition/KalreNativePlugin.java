package app.kalre.nutrition;

import android.content.ContentResolver;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;

@CapacitorPlugin(name = "KalreNative")
public class KalreNativePlugin extends Plugin {
    private static final int MAX_SHARE_BYTES = 4 * 1024 * 1024;
    private JSObject pendingShare;

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        JSObject payload = extractShare(intent);
        if (payload != null) {
            pendingShare = payload;
            notifyListeners("kalreShareReceived", payload, true);
        }
    }

    @Override
    public void load() {
        super.load();
        if (getActivity() != null && getActivity().getIntent() != null) {
            pendingShare = extractShare(getActivity().getIntent());
        }
    }

    @PluginMethod
    public void getPendingShare(PluginCall call) {
        JSObject payload = pendingShare;
        pendingShare = null;
        if (payload == null) {
            call.resolve(new JSObject());
            return;
        }
        call.resolve(payload);
    }

    @PluginMethod
    public void syncHealthData(PluginCall call) {
        JSObject result = new JSObject();
        result.put("available", false);
        result.put("reason", "not_implemented");
        result.put("activities", new JSArray());
        result.put("weights", new JSArray());
        call.resolve(result);
    }

    @PluginMethod
    public void purchaseSubscription(PluginCall call) {
        call.reject("Purchases are unavailable in this build.", "BILLING_NOT_CONFIGURED");
    }

    @PluginMethod
    public void restorePurchases(PluginCall call) {
        call.reject("Restore is unavailable in this build.", "BILLING_NOT_CONFIGURED");
    }

    private JSObject extractShare(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return null;
        JSObject payload = new JSObject();
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (text != null && !text.trim().isEmpty()) {
            payload.put("text", text.trim());
        }
        String type = intent.getType();
        if (type != null && type.startsWith("image/")) {
            Uri uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (uri != null && getContext() != null) {
                try {
                    ContentResolver cr = getContext().getContentResolver();
                    try (InputStream is = cr.openInputStream(uri)) {
                        if (is != null) {
                            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                            byte[] chunk = new byte[8192];
                            int total = 0;
                            int read;
                            while ((read = is.read(chunk)) != -1) {
                                total += read;
                                if (total > MAX_SHARE_BYTES) break;
                                buffer.write(chunk, 0, read);
                            }
                            if (total > 0 && total <= MAX_SHARE_BYTES) {
                                String encoded = Base64.encodeToString(buffer.toByteArray(), Base64.NO_WRAP);
                                payload.put("imageBase64", encoded);
                                payload.put("mimeType", cr.getType(uri) != null ? cr.getType(uri) : type);
                            }
                        }
                    }
                } catch (Exception ignored) {
                    // Fall back to text share if content URI cannot be read
                }
            }
        }
        return payload.length() > 0 ? payload : null;
    }
}
