package cl.monaysolutions.turnos;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.Build;
import org.json.JSONObject;

/**
 * Motor de alarmas: cada aviso es una alarma de tipo "reloj" (setAlarmClock). Es la misma que usa
 * la app Reloj: despierta al celular aunque esté en reposo profundo (Doze), no tiene el límite de
 * ~9 minutos de las alarmas exactas comunes y los fabricantes la tratan como prioritaria.
 * Al llegar, AlarmFireReceiver publica la notificación y dice el aviso en voz alta.
 */
final class AlarmEngine {
    static final String CHANNEL_END = "turno-alarma";
    static final String CHANNEL_WARN = "turno-aviso";
    static final String EXTRA_ID = "id";

    private AlarmEngine() {}

    static void ensureChannels(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm.getNotificationChannel(CHANNEL_END) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL_END, "Alarma de término", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Suena cuando se acaba el tiempo de un niño");
            // Volumen de alarma: se oye aunque el volumen de notificaciones esté bajo
            ch.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION), new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build());
            ch.enableVibration(true);
            ch.setVibrationPattern(new long[] { 0, 500, 150, 500, 150, 500 });
            ch.enableLights(true);
            ch.setLightColor(0xFFF97316);
            ch.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(ch);
        }
        if (nm.getNotificationChannel(CHANNEL_WARN) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL_WARN, "Aviso previo", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Avisa cuando queda poco tiempo");
            ch.enableVibration(true);
            ch.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(ch);
        }
        // Canales de la versión anterior (plugin de notificaciones): ya no se usan
        for (String old : new String[] { "alarma-termino", "aviso-previo" }) {
            if (nm.getNotificationChannel(old) != null) nm.deleteNotificationChannel(old);
        }
    }

    static PendingIntent firePendingIntent(Context ctx, int id, boolean create) {
        Intent i = new Intent(ctx, AlarmFireReceiver.class).setAction("cl.monaysolutions.turnos.ALARM." + id).putExtra(EXTRA_ID, id);
        int flags = PendingIntent.FLAG_IMMUTABLE | (create ? PendingIntent.FLAG_UPDATE_CURRENT : PendingIntent.FLAG_NO_CREATE);
        return PendingIntent.getBroadcast(ctx, id, i, flags);
    }

    static PendingIntent openAppIntent(Context ctx, int requestCode) {
        Intent i = new Intent(ctx, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(ctx, requestCode, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** Agenda (o reagenda) una alarma guardada. Devuelve false si Android no permite alarmas exactas. */
    static boolean arm(Context ctx, JSONObject alarm) throws Exception {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        int id = alarm.getInt("id");
        long at = alarm.getLong("at");
        PendingIntent fire = firePendingIntent(ctx, id, true);
        boolean exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms();
        if (exact) {
            am.setAlarmClock(new AlarmManager.AlarmClockInfo(at, openAppIntent(ctx, id)), fire);
        } else {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, fire);
        }
        return exact;
    }

    static void disarm(Context ctx, int id) {
        PendingIntent pi = firePendingIntent(ctx, id, false);
        if (pi != null) {
            ((AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE)).cancel(pi);
            pi.cancel();
        }
    }

    /**
     * Tras reiniciar el celular, actualizar la app o cambiar la hora: vuelve a agendar lo pendiente.
     * Android avisa del reinicio recién cuando el usuario desbloquea por primera vez; si mientras tanto
     * pasó la hora de un término, suena de inmediato (una vez por niño) y siguen sus repeticiones.
     */
    static void rearmAll(Context ctx, String why) {
        long now = System.currentTimeMillis();
        java.util.Map<Integer, JSONObject> missed = new java.util.HashMap<>();
        int count = 0;
        for (JSONObject a : AlarmStore.all(ctx)) {
            try {
                int id = a.getInt("id");
                long at = a.getLong("at");
                if (at > now) {
                    arm(ctx, a);
                    count++;
                    continue;
                }
                AlarmStore.remove(ctx, id);
                // Solo términos de la última media hora: el más reciente de cada niño suena ahora
                if (!"end".equals(a.optString("kind")) || at < now - 30 * 60_000) continue;
                int group = id / 8;
                JSONObject prev = missed.get(group);
                if (prev == null || prev.getLong("at") < at) missed.put(group, a);
            } catch (Exception ignored) {
                // Alarma inválida: se omite
            }
        }
        int late = 0;
        for (JSONObject a : missed.values()) {
            try {
                a.put("at", now + 1_000 + 500L * late++);
                AlarmStore.put(ctx, a);
                arm(ctx, a);
            } catch (Exception ignored) {
                // Se omite
            }
        }
        if (count > 0 || late > 0) {
            AlarmLog.add(ctx, "reagendada", count + " alarma(s) " + why + (late > 0 ? "; " + late + " atrasada(s) suenan ahora" : ""));
        }
    }
}
