package cl.monaysolutions.turnos;

import android.app.ActivityManager;
import android.app.AlarmManager;
import android.app.AppOpsManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.usage.UsageStatsManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.lang.reflect.Method;
import java.util.Locale;

/**
 * Diagnóstico de la alarma: revisa en el propio celular todo lo que puede impedir que suene con la
 * pantalla bloqueada y abre el ajuste exacto para corregirlo (incluidas las pantallas de Xiaomi).
 */
@CapacitorPlugin(name = "AlarmCheck")
public class AlarmCheckPlugin extends Plugin {

    private static final String[] CHANNELS = { AlarmEngine.CHANNEL_END, AlarmEngine.CHANNEL_WARN, "voz-alarma" };

    /** Familia del fabricante: cada una tiene sus propios ajustes de batería e inicio automático. */
    static String brand() {
        String m = (Build.MANUFACTURER + " " + Build.BRAND).toLowerCase(Locale.ROOT);
        if (m.contains("xiaomi") || m.contains("redmi") || m.contains("poco")) return "xiaomi";
        if (m.contains("samsung")) return "samsung";
        if (m.contains("huawei") || m.contains("honor")) return "huawei";
        if (m.contains("oneplus")) return "oneplus";
        if (m.contains("oppo") || m.contains("realme")) return "oppo";
        if (m.contains("vivo") || m.contains("iqoo")) return "vivo";
        if (m.contains("motorola") || m.contains("lenovo")) return "motorola";
        if (m.contains("asus")) return "asus";
        if (m.contains("google")) return "google";
        return "otro";
    }

    static boolean isXiaomi() {
        return "xiaomi".equals(brand());
    }

    private static Intent component(String pkg, String cls) {
        return new Intent().setComponent(new ComponentName(pkg, cls));
    }

    @PluginMethod
    public void status(PluginCall call) {
        Context ctx = getContext();
        String pkg = ctx.getPackageName();
        JSObject r = new JSObject();
        r.put("manufacturer", Build.MANUFACTURER);
        r.put("brand", Build.BRAND);
        r.put("model", Build.MODEL);
        r.put("android", Build.VERSION.RELEASE);
        r.put("sdk", Build.VERSION.SDK_INT);
        r.put("xiaomi", isXiaomi());
        r.put("family", brand());

        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        r.put("notificationsEnabled", NotificationManagerCompat.from(ctx).areNotificationsEnabled());
        JSArray channels = new JSArray();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            for (String id : CHANNELS) {
                NotificationChannel ch = nm.getNotificationChannel(id);
                JSObject c = new JSObject();
                c.put("id", id);
                c.put("exists", ch != null);
                if (ch != null) {
                    c.put("importance", ch.getImportance());
                    c.put("sound", ch.getSound() != null);
                    c.put("vibration", ch.shouldVibrate());
                    c.put("lockscreen", ch.getLockscreenVisibility());
                }
                channels.put(c);
            }
        }
        r.put("channels", channels);
        r.put("interruptionFilter", nm.getCurrentInterruptionFilter()); // 1 = todo permitido

        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        r.put("exactAlarms", Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms());

        PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
        r.put("ignoringBatteryOptimizations", Build.VERSION.SDK_INT < Build.VERSION_CODES.M || pm.isIgnoringBatteryOptimizations(pkg));
        r.put("powerSaveMode", pm.isPowerSaveMode());
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            ActivityManager act = (ActivityManager) ctx.getSystemService(Context.ACTIVITY_SERVICE);
            r.put("backgroundRestricted", act.isBackgroundRestricted());
            UsageStatsManager usm = (UsageStatsManager) ctx.getSystemService(Context.USAGE_STATS_SERVICE);
            r.put("standbyBucket", usm.getAppStandbyBucket());
        }

        AudioManager audio = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
        r.put("ringerMode", audio.getRingerMode()); // 0 silencio, 1 vibrar, 2 normal
        r.put("volAlarm", volume(audio, AudioManager.STREAM_ALARM));
        r.put("volNotification", volume(audio, AudioManager.STREAM_NOTIFICATION));
        r.put("volRing", volume(audio, AudioManager.STREAM_RING));
        r.put("volMusic", volume(audio, AudioManager.STREAM_MUSIC));

        if (isXiaomi()) r.put("xiaomiAutostart", xiaomiAutostart(ctx)); // 1 sí, 0 no, -1 desconocido
        call.resolve(r);
    }

    private static int volume(AudioManager a, int stream) {
        int max = a.getStreamMaxVolume(stream);
        return max > 0 ? Math.round(100f * a.getStreamVolume(stream) / max) : 0;
    }

    /** Operación oculta de MIUI/HyperOS para "Inicio automático" (10008). No es oficial: puede fallar. */
    private static int xiaomiAutostart(Context ctx) {
        try {
            AppOpsManager ops = (AppOpsManager) ctx.getSystemService(Context.APP_OPS_SERVICE);
            Method m = AppOpsManager.class.getMethod("checkOpNoThrow", int.class, int.class, String.class);
            int mode = (int) m.invoke(ops, 10008, android.os.Process.myUid(), ctx.getPackageName());
            return mode == AppOpsManager.MODE_ALLOWED ? 1 : 0;
        } catch (Exception e) {
            return -1;
        }
    }

    /** ¿Hay voz en español instalada? */
    @PluginMethod
    public void ttsCheck(PluginCall call) {
        final TextToSpeech[] holder = new TextToSpeech[1];
        holder[0] = new TextToSpeech(getContext(), status -> {
            JSObject r = new JSObject();
            r.put("ready", status == TextToSpeech.SUCCESS);
            if (status == TextToSpeech.SUCCESS) {
                int cl = holder[0].isLanguageAvailable(new Locale("es", "CL"));
                int es = holder[0].isLanguageAvailable(new Locale("es"));
                r.put("spanish", cl >= TextToSpeech.LANG_AVAILABLE || es >= TextToSpeech.LANG_AVAILABLE);
                r.put("engine", holder[0].getDefaultEngine());
            }
            holder[0].shutdown();
            call.resolve(r);
        });
    }

    /** Abre el ajuste indicado: notifications, channel, battery, autostart, exact, tts, app. */
    @PluginMethod
    public void open(PluginCall call) {
        Context ctx = getContext();
        String pkg = ctx.getPackageName();
        String target = call.getString("target", "app");
        Intent[] tries;
        switch (target) {
            case "notifications":
                tries = new Intent[] { new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, pkg) };
                break;
            case "channel":
                tries = new Intent[] {
                    new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, pkg)
                        .putExtra(Settings.EXTRA_CHANNEL_ID, call.getString("channel", "alarma-termino")),
                    new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, pkg),
                };
                break;
            case "battery-request":
                // Diálogo estándar de Android: "¿Permitir que la app se ejecute siempre en segundo plano?"
                tries = new Intent[] {
                    new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + pkg)),
                    new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS),
                };
                break;
            case "battery":
                tries = batteryIntents(pkg);
                break;
            case "autostart":
                tries = autostartIntents(pkg);
                break;
            case "exact":
                tries = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                    ? new Intent[] { new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + pkg)) }
                    : new Intent[0];
                break;
            case "tts":
                tries = new Intent[] { new Intent("com.android.settings.TTS_SETTINGS") };
                break;
            default:
                tries = new Intent[0];
        }
        for (Intent i : tries) {
            try {
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(i);
                call.resolve(new JSObject().put("opened", target));
                return;
            } catch (Exception ignored) {
                // Esa pantalla no existe en este celular: se prueba la siguiente
            }
        }
        // Último recurso: la ficha de la app en Ajustes (desde ahí se llega a todo)
        try {
            ctx.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            call.resolve(new JSObject().put("opened", "app"));
        } catch (Exception e) {
            call.reject("No se pudo abrir los ajustes", e);
        }
    }

    /** Pantalla de batería de cada marca (fuente: dontkillmyapp.com); al final, la estándar de Android. */
    private static Intent[] batteryIntents(String pkg) {
        switch (brand()) {
            case "xiaomi":
                return new Intent[] {
                    component("com.miui.powerkeeper", "com.miui.powerkeeper.ui.HiddenAppsConfigActivity")
                        .putExtra("package_name", pkg).putExtra("package_label", "Turnos Inflables"),
                    new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg)),
                };
            case "samsung":
                return new Intent[] {
                    component("com.samsung.android.lool", "com.samsung.android.sm.battery.ui.BatteryActivity"),
                    component("com.samsung.android.lool", "com.samsung.android.sm.ui.battery.BatteryActivity"),
                    new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg)),
                };
            case "huawei":
                return new Intent[] {
                    component("com.huawei.systemmanager", "com.huawei.systemmanager.power.ui.HwPowerManagerActivity"),
                    component("com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity"),
                    new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS),
                };
            case "oppo":
            case "oneplus":
                return new Intent[] {
                    component("com.coloros.oppoguardelf", "com.coloros.powermanager.fuelgaue.PowerUsageModelActivity"),
                    component("com.coloros.oppoguardelf", "com.coloros.powermanager.fuelgaue.PowerSaverModeActivity"),
                    new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg)),
                };
            case "vivo":
                return new Intent[] {
                    component("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager"),
                    component("com.vivo.abe", "com.vivo.applicationbehaviorengine.ui.ExcessivePowerManagerActivity"),
                    new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg)),
                };
            default:
                return new Intent[] {
                    new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + pkg)),
                    new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS),
                };
        }
    }

    /** Pantalla de "inicio automático" de cada marca; las que no la tienen van a la ficha de la app. */
    private static Intent[] autostartIntents(String pkg) {
        switch (brand()) {
            case "xiaomi":
                return new Intent[] {
                    component("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"),
                    new Intent("miui.intent.action.APP_PERM_EDITOR")
                        .setComponent(new ComponentName("com.miui.securitycenter", "com.miui.permcenter.permissions.PermissionsEditorActivity"))
                        .putExtra("extra_pkgname", pkg),
                };
            case "huawei":
                return new Intent[] {
                    component("com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"),
                    component("com.huawei.systemmanager", "com.huawei.systemmanager.appcontrol.activity.StartupAppControlActivity"),
                    component("com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity"),
                };
            case "oppo":
                return new Intent[] {
                    component("com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"),
                    component("com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity"),
                    component("com.oppo.safe", "com.oppo.safe.permission.startup.StartupAppListActivity"),
                };
            case "oneplus":
                return new Intent[] {
                    component("com.oneplus.security", "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity"),
                    component("com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"),
                };
            case "vivo":
                return new Intent[] {
                    component("com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"),
                    component("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"),
                    component("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager"),
                };
            case "asus":
                return new Intent[] { component("com.asus.mobilemanager", "com.asus.mobilemanager.entry.FunctionActivity") };
            default:
                return new Intent[0];
        }
    }

    @PluginMethod
    public void log(PluginCall call) {
        AlarmLog.add(getContext(), call.getString("event", ""), call.getString("detail"));
        call.resolve();
    }

    @PluginMethod
    public void getLog(PluginCall call) {
        try {
            call.resolve(new JSObject().put("events", new JSArray(AlarmLog.all(getContext()).toString())));
        } catch (Exception e) {
            call.resolve(new JSObject().put("events", new JSArray()));
        }
    }

    @PluginMethod
    public void clearLog(PluginCall call) {
        AlarmLog.clear(getContext());
        call.resolve();
    }
}
