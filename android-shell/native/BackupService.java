package app.teleshelf.android;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

/**
 * Keeps Tele-Shelf running while uploads or phone backup are in progress and the app is in the
 * background. It does no work itself: the web page uploads; this service (with its notification,
 * which Android requires) stops Android from freezing or killing the app meanwhile, and keeps the
 * CPU and Wi-Fi awake with the screen off. Started and stopped by MediaBackupPlugin.
 */
public class BackupService extends Service {

    static final String CHANNEL = "backup";
    static final int NOTIFICATION_ID = 1001;
    static final String EXTRA_TEXT = "text";
    private static final long MAX_HOLD_MS = 6L * 60 * 60 * 1000; // locks are released after 6 h at most

    static volatile boolean running = false;

    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String text = intent != null ? intent.getStringExtra(EXTRA_TEXT) : null;
        createChannel(this);
        int type = Build.VERSION.SDK_INT >= 29 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC : 0;
        ServiceCompat.startForeground(this, NOTIFICATION_ID, build(this, text), type);
        running = true;
        acquireLocks();
        return START_NOT_STICKY; // if Android kills us, the page is gone too: nothing to resume
    }

    /** Changes the notification text without restarting the service. */
    static void update(Context ctx, String text) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.notify(NOTIFICATION_ID, build(ctx, text));
    }

    static void createChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Backup", NotificationManager.IMPORTANCE_LOW);
        ch.setDescription("Shown while Tele-Shelf uploads or backs up photos in the background");
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    static Notification build(Context ctx, String text) {
        Intent open = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        PendingIntent tap = open == null ? null : PendingIntent.getActivity(ctx, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(android.R.drawable.stat_sys_upload)
            .setContentTitle("Tele-Shelf")
            .setContentText(text == null || text.isEmpty() ? "Backing up your photos" : text)
            .setContentIntent(tap)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build();
    }

    @SuppressWarnings("deprecation") // WIFI_MODE_FULL_HIGH_PERF: still the lock that keeps Wi-Fi up with the screen off
    private void acquireLocks() {
        if (wakeLock == null) {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "TeleShelf:backup");
                wakeLock.setReferenceCounted(false);
                wakeLock.acquire(MAX_HOLD_MS);
            }
        }
        if (wifiLock == null) {
            WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm != null) {
                wifiLock = wm.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "TeleShelf:backup");
                wifiLock.setReferenceCounted(false);
                wifiLock.acquire();
            }
        }
    }

    private void releaseLocks() {
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        if (wifiLock != null && wifiLock.isHeld()) wifiLock.release();
        wakeLock = null;
        wifiLock = null;
    }

    @Override
    public void onDestroy() {
        running = false;
        releaseLocks();
        super.onDestroy();
    }

    // Android 14+/15 limit how long a data-sync service may run (about 6 h a day). When the
    // limit is reached, stop cleanly instead of being stopped with an error.
    public void onTimeout(int startId) {
        stopSelf();
    }

    public void onTimeout(int startId, int fgsType) {
        stopSelf();
    }
}
