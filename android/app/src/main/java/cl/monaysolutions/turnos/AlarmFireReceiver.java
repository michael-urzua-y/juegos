package cl.monaysolutions.turnos;

import android.app.Notification;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import org.json.JSONObject;

/**
 * Llega la alarma: publica la notificación, deja constancia en el registro y, si la app no está
 * en pantalla, levanta el servicio breve que dice el aviso en voz alta.
 */
public class AlarmFireReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context ctx, Intent intent) {
        int id = intent.getIntExtra(AlarmEngine.EXTRA_ID, -1);
        JSONObject a = AlarmStore.get(ctx, id);
        if (a == null) return; // cancelada justo antes de sonar
        AlarmStore.remove(ctx, id);
        boolean end = "end".equals(a.optString("kind"));
        boolean foreground = MainActivity.inForeground;
        String label = a.optString("label", a.optString("body"));
        long late = System.currentTimeMillis() - a.optLong("at");
        AlarmLog.add(ctx, "recibida", label + (foreground ? " · app en pantalla" : " · app en segundo plano o cerrada")
            + (late > 5_000 ? " · " + (late / 1000) + " s tarde" : ""));

        AlarmEngine.ensureChannels(ctx);
        NotificationManagerCompat nm = NotificationManagerCompat.from(ctx);
        if (!nm.areNotificationsEnabled()) {
            AlarmLog.add(ctx, "sin-permiso", "Notificaciones desactivadas: no se pudo mostrar el aviso");
        } else {
            Notification n = new NotificationCompat.Builder(ctx, end ? AlarmEngine.CHANNEL_END : AlarmEngine.CHANNEL_WARN)
                .setSmallIcon(R.drawable.ic_stat_alarm)
                .setColor(0xFFF97316)
                .setContentTitle(a.optString("title"))
                .setContentText(a.optString("body"))
                .setStyle(new NotificationCompat.BigTextStyle().bigText(a.optString("text").isEmpty() ? a.optString("body") : a.optString("text")))
                .setCategory(end ? NotificationCompat.CATEGORY_ALARM : NotificationCompat.CATEGORY_REMINDER)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setContentIntent(AlarmEngine.openAppIntent(ctx, id))
                .setWhen(System.currentTimeMillis())
                .setShowWhen(true)
                .build();
            try {
                nm.notify(id, n);
            } catch (SecurityException e) {
                AlarmLog.add(ctx, "sin-permiso", "Android no dejó mostrar el aviso");
            }
        }

        String speech = a.optString("speech");
        if (!end || speech.isEmpty() || foreground) return;
        try {
            ContextCompat.startForegroundService(ctx, new Intent(ctx, AlarmVoiceService.class).putExtra(AlarmVoiceService.EXTRA_TEXT, speech));
        } catch (Exception e) {
            AlarmLog.add(ctx, "voz-error", "Android no permitió hablar: " + e.getClass().getSimpleName());
        }
    }
}
