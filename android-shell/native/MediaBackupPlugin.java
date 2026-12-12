package app.teleshelf.android;

import android.Manifest;
import android.content.ContentUris;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.provider.Settings;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Lets the Tele-Shelf web page see the phone's photo and video folders, so it can back
 * them up while the app is open. Read-only: it never changes or deletes anything.
 * The page reads each file through Capacitor's content URL, then uploads it itself.
 */
@CapacitorPlugin(
    name = "MediaBackup",
    permissions = {
        @Permission(alias = "images", strings = { Manifest.permission.READ_MEDIA_IMAGES }),
        @Permission(alias = "videos", strings = { Manifest.permission.READ_MEDIA_VIDEO }),
        @Permission(alias = "storage", strings = { Manifest.permission.READ_EXTERNAL_STORAGE }),
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }),
    }
)
public class MediaBackupPlugin extends Plugin {

    private static final int MEDIA_TYPE_IMAGE = 1;
    private static final int MEDIA_TYPE_VIDEO = 3;
    private static final String MEDIA_ONLY = "media_type IN (" + MEDIA_TYPE_IMAGE + "," + MEDIA_TYPE_VIDEO + ")";

    private String[] aliases() {
        return Build.VERSION.SDK_INT >= 33 ? new String[] { "images", "videos" } : new String[] { "storage" };
    }

    /** "granted", "denied" (asked before and refused) or "prompt". */
    private String access() {
        boolean granted = true;
        boolean denied = false;
        for (String alias : aliases()) {
            PermissionState s = getPermissionState(alias);
            if (s != PermissionState.GRANTED) granted = false;
            if (s == PermissionState.DENIED) denied = true;
        }
        return granted ? "granted" : denied ? "denied" : "prompt";
    }

    private void resolveAccess(PluginCall call) {
        JSObject r = new JSObject();
        r.put("access", access());
        call.resolve(r);
    }

    @PluginMethod
    public void checkAccess(PluginCall call) {
        resolveAccess(call);
    }

    @PluginMethod
    public void requestAccess(PluginCall call) {
        if ("granted".equals(access())) {
            resolveAccess(call);
            return;
        }
        requestPermissionForAliases(aliases(), call, "accessCallback");
    }

    @PermissionCallback
    private void accessCallback(PluginCall call) {
        resolveAccess(call);
    }

    /** Opens this app's page in Android settings (for when access was refused for good). */
    @PluginMethod
    public void openSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    /** Every folder that holds photos or videos, with how many and the newest date. */
    @PluginMethod
    public void listFolders(PluginCall call) {
        if (!"granted".equals(access())) {
            call.reject("Tele-Shelf can't see your photos yet.", "NO_ACCESS");
            return;
        }
        List<String> cols = new ArrayList<>();
        cols.add("bucket_id");
        cols.add("bucket_display_name");
        cols.add("date_modified");
        if (Build.VERSION.SDK_INT >= 29) cols.add("relative_path");

        Map<String, JSObject> folders = new LinkedHashMap<>();
        try (
            Cursor c = getContext()
                .getContentResolver()
                .query(MediaStore.Files.getContentUri("external"), cols.toArray(new String[0]), MEDIA_ONLY, null, null)
        ) {
            if (c != null) {
                int iId = c.getColumnIndex("bucket_id");
                int iName = c.getColumnIndex("bucket_display_name");
                int iMod = c.getColumnIndex("date_modified");
                int iPath = c.getColumnIndex("relative_path");
                while (c.moveToNext()) {
                    String id = c.getString(iId);
                    if (id == null) continue;
                    JSObject f = folders.get(id);
                    if (f == null) {
                        f = new JSObject();
                        f.put("id", id);
                        String name = c.getString(iName);
                        f.put("name", name == null || name.isEmpty() ? "Phone" : name);
                        f.put("path", iPath >= 0 ? c.getString(iPath) : null);
                        f.put("count", 0);
                        f.put("latest", 0L);
                        folders.put(id, f);
                    }
                    f.put("count", f.getInteger("count", 0) + 1);
                    long mod = c.getLong(iMod) * 1000L;
                    if (mod > f.getLong("latest")) f.put("latest", mod);
                }
            }
        } catch (Exception e) {
            call.reject("Couldn't read your phone's folders: " + e.getMessage(), "READ_FAILED", e);
            return;
        }
        JSArray list = new JSArray();
        for (JSObject f : folders.values()) list.put(f);
        JSObject r = new JSObject();
        r.put("folders", list);
        call.resolve(r);
    }

    /** The photos and videos in the given folders, newest first. */
    @PluginMethod
    public void listMedia(PluginCall call) {
        if (!"granted".equals(access())) {
            call.reject("Tele-Shelf can't see your photos yet.", "NO_ACCESS");
            return;
        }
        JSArray ids = call.getArray("folderIds", new JSArray());
        List<String> args = new ArrayList<>();
        StringBuilder in = new StringBuilder();
        for (int i = 0; i < ids.length(); i++) {
            String id = ids.optString(i, null);
            if (id == null) continue;
            if (in.length() > 0) in.append(",");
            in.append("?");
            args.add(id);
        }
        JSArray items = new JSArray();
        if (args.isEmpty()) {
            JSObject r = new JSObject();
            r.put("items", items);
            call.resolve(r);
            return;
        }

        String[] cols = { "_id", "_display_name", "_size", "mime_type", "date_modified", "datetaken", "bucket_id", "media_type" };
        String where = MEDIA_ONLY + " AND bucket_id IN (" + in + ")";
        try (
            Cursor c = getContext()
                .getContentResolver()
                .query(MediaStore.Files.getContentUri("external"), cols, where, args.toArray(new String[0]), "date_modified DESC")
        ) {
            if (c != null) {
                int iId = c.getColumnIndex("_id");
                int iName = c.getColumnIndex("_display_name");
                int iSize = c.getColumnIndex("_size");
                int iMime = c.getColumnIndex("mime_type");
                int iMod = c.getColumnIndex("date_modified");
                int iTaken = c.getColumnIndex("datetaken");
                int iBucket = c.getColumnIndex("bucket_id");
                int iType = c.getColumnIndex("media_type");
                while (c.moveToNext()) {
                    long id = c.getLong(iId);
                    long size = c.getLong(iSize);
                    String name = c.getString(iName);
                    if (size <= 0 || name == null) continue; // still being written, or broken
                    Uri base = c.getInt(iType) == MEDIA_TYPE_VIDEO
                        ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI
                        : MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
                    long modified = c.getLong(iMod) * 1000L;
                    long taken = iTaken >= 0 ? c.getLong(iTaken) : 0L;
                    JSObject m = new JSObject();
                    m.put("id", String.valueOf(id));
                    m.put("name", name);
                    m.put("size", size);
                    m.put("mime", c.getString(iMime));
                    m.put("modified", modified);
                    m.put("taken", taken > 0 ? taken : modified);
                    m.put("folderId", c.getString(iBucket));
                    m.put("uri", ContentUris.withAppendedId(base, id).toString());
                    items.put(m);
                }
            }
        } catch (Exception e) {
            call.reject("Couldn't read your photos: " + e.getMessage(), "READ_FAILED", e);
            return;
        }
        JSObject r = new JSObject();
        r.put("items", items);
        call.resolve(r);
    }

    // ---- keeping the app alive in the background (BackupService) ----

    /** "granted", "denied" or "prompt" for showing notifications (needed to see the backup notice). */
    private String notificationAccess() {
        if (Build.VERSION.SDK_INT < 33) {
            return NotificationManagerCompat.from(getContext()).areNotificationsEnabled() ? "granted" : "denied";
        }
        PermissionState s = getPermissionState("notifications");
        return s == PermissionState.GRANTED ? "granted" : s == PermissionState.DENIED ? "denied" : "prompt";
    }

    private boolean batteryExempt() {
        PowerManager pm = (PowerManager) getContext().getSystemService(android.content.Context.POWER_SERVICE);
        return pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
    }

    @PluginMethod
    public void checkBackground(PluginCall call) {
        JSObject r = new JSObject();
        r.put("notifications", notificationAccess());
        r.put("batteryExempt", batteryExempt());
        r.put("running", BackupService.running);
        call.resolve(r);
    }

    @PluginMethod
    public void requestNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 || "granted".equals(notificationAccess())) {
            checkBackground(call);
            return;
        }
        requestPermissionForAlias("notifications", call, "notificationsCallback");
    }

    @PermissionCallback
    private void notificationsCallback(PluginCall call) {
        checkBackground(call);
    }

    /** Android's "let this app run in the background?" dialog. */
    @PluginMethod
    public void requestBatteryExemption(PluginCall call) {
        if (batteryExempt()) {
            checkBackground(call);
            return;
        }
        try {
            Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        } catch (Exception e) {
            // Some phones hide that dialog: fall back to the list of battery settings.
            Intent list = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
            list.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(list);
        }
        checkBackground(call);
    }

    /** Starts the keep-alive (or updates its notification text if it's already running). */
    @PluginMethod
    public void startKeepAlive(PluginCall call) {
        String text = call.getString("text", "Backing up your photos");
        try {
            if (BackupService.running) {
                BackupService.update(getContext(), text);
            } else {
                Intent intent = new Intent(getContext(), BackupService.class);
                intent.putExtra(BackupService.EXTRA_TEXT, text);
                ContextCompat.startForegroundService(getContext(), intent);
            }
            call.resolve();
        } catch (Exception e) {
            // e.g. Android refuses to start it while the app is already in the background.
            call.reject("Couldn't keep running in the background: " + e.getMessage(), "KEEPALIVE_FAILED", e);
        }
    }

    @PluginMethod
    public void stopKeepAlive(PluginCall call) {
        getContext().stopService(new Intent(getContext(), BackupService.class));
        call.resolve();
    }
}
