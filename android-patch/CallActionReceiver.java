package app.sohbeto.mobile;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import androidx.core.app.NotificationManagerCompat;

import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * Bildirimdeki "Reddet" düğmesi.
 *
 * Uygulamayı AÇMADAN çalışır:
 *  1) Zil bildirimi anında kapanır.
 *  2) Ret, kendi Supabase'imize yazılır (send-push op=decline, cihaz sırrı ile).
 *     Arayan kişi bunu birkaç saniye içinde görür ve araması kapanır —
 *     aranan kişinin uygulaması kapalı olsa bile.
 *  3) Uygulama arka planda açıksa web tarafına da hemen iletilir (P2P kanalı
 *     varsa oradan da CALL_REJECT gider, zil ekranı kapanır).
 *  4) Yedek: ret kısa ömürlü bir not olarak saklanır; uygulama birkaç saniye
 *     içinde açılırsa P2P üzerinden de gönderilir. Bayat not YOK SAYILIR
 *     (saatler sonra açılışta yeni bir aramayı yanlışlıkla reddetmesin).
 */
public class CallActionReceiver extends BroadcastReceiver {

    public static final String ACTION_DECLINE = "app.sohbeto.mobile.DECLINE";
    public static final String PREFS = "sohbeto_call_actions";
    public static final String KEY_PENDING_DECLINE = "pending_decline";
    public static final String KEY_PENDING_DECLINE_AT = "pending_decline_at";
    /** Saklanan ret notunun geçerlilik süresi. */
    public static final long PENDING_DECLINE_TTL_MS = 45000L;

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !ACTION_DECLINE.equals(intent.getAction())) return;
        final String from = intent.getStringExtra("sohbeto_from") == null ? "" : intent.getStringExtra("sohbeto_from");
        final Context app = context.getApplicationContext();

        // 1) Zil bildirimi hemen kapansın (ekranda hiçbir şey açılmaz).
        try { NotificationManagerCompat.from(context).cancel(SohbetoNotifier.CALL_ID); } catch (Exception ignored) {}

        // 3) Uygulama (arka planda) açıksa web tarafına anında ilet.
        boolean delivered = false;
        try { delivered = MainActivity.notifyJsDecline(from); } catch (Throwable ignored) {}

        // 4) Açık değilse: kısa ömürlü not düş.
        if (!delivered) {
            try {
                SharedPreferences sp = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
                sp.edit()
                    .putString(KEY_PENDING_DECLINE, from)
                    .putLong(KEY_PENDING_DECLINE_AT, System.currentTimeMillis())
                    .apply();
            } catch (Exception ignored) {}
        }

        // 2) Reddi sunucuya yaz (ağ işi ana iş parçacığında yapılamaz).
        final PendingResult pending = goAsync();
        new Thread(() -> {
            try {
                postDecline(app, from);
            } catch (Throwable ignored) {
            } finally {
                try { pending.finish(); } catch (Throwable ignored) {}
            }
        }).start();
    }

    /** send-push fonksiyonuna op=decline çağrısı (cihaz token + cihaz sırrı). */
    private static void postDecline(Context ctx, String from) {
        SharedPreferences p = SohbetoNotifier.prefs(ctx);
        String url = p.getString("peekUrl", "");
        String anonKey = p.getString("anonKey", "");
        String token = p.getString("token", "");
        String secret = p.getString("secret", "");
        if (url.isEmpty() || token.isEmpty() || secret.isEmpty()) return;

        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(6000);
            c.setReadTimeout(6000);
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            if (!anonKey.isEmpty()) {
                c.setRequestProperty("apikey", anonKey);
                c.setRequestProperty("Authorization", "Bearer " + anonKey);
            }
            JSONObject body = new JSONObject();
            body.put("op", "decline");
            body.put("token", token);
            body.put("secret", secret);
            if (from != null && !from.isEmpty() && !"Bilinmeyen".equals(from)) body.put("from", from);
            try (OutputStream os = c.getOutputStream()) {
                os.write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
            c.getResponseCode();
        } catch (Throwable ignored) {
        } finally {
            if (c != null) c.disconnect();
        }
    }
}
