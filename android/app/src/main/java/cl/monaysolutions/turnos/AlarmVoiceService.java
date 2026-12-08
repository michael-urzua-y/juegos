package cl.monaysolutions.turnos;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import androidx.core.app.NotificationCompat;
import java.util.Locale;

/**
 * Servicio breve que dice el aviso en voz alta con el volumen de alarma y se cierra solo.
 * Android exige mostrar una notificación mientras corre; es silenciosa y desaparece al terminar.
 */
public class AlarmVoiceService extends Service {
    private static final String CHANNEL = "voz-alarma";
    private static final int NOTIFICATION_ID = 4242;
    /** Tope de seguridad: el servicio nunca queda vivo más de esto. */
    private static final long MAX_MS = 30_000;

    private TextToSpeech tts;
    private final Handler handler = new Handler(Looper.getMainLooper());

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        startInForeground();
        String text = intent != null ? intent.getStringExtra(AlarmVoiceReceiver.EXTRA_TEXT) : null;
        if (text == null || text.isEmpty()) {
            stopSelf();
            return START_NOT_STICKY;
        }
        handler.postDelayed(this::stopSelf, MAX_MS);
        // Espera un momento para no pisarse con el sonido de la notificación
        handler.postDelayed(() -> speak(text), 1_800);
        return START_NOT_STICKY;
    }

    private void speak(String text) {
        if (tts != null) tts.shutdown();
        tts = new TextToSpeech(this, status -> {
            if (status != TextToSpeech.SUCCESS) {
                stopSelf();
                return;
            }
            Locale chile = new Locale("es", "CL");
            int lang = tts.setLanguage(chile);
            if (lang == TextToSpeech.LANG_MISSING_DATA || lang == TextToSpeech.LANG_NOT_SUPPORTED) tts.setLanguage(new Locale("es"));
            tts.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build());
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) {}
                @Override public void onDone(String id) { handler.post(AlarmVoiceService.this::stopSelf); }
                @Override public void onError(String id) { handler.post(AlarmVoiceService.this::stopSelf); }
            });
            tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "alarma");
        });
    }

    private void startInForeground() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Voz de la alarma", NotificationManager.IMPORTANCE_MIN);
            ch.setDescription("Aparece unos segundos mientras se dice el nombre en voz alta");
            ch.setSound(null, null);
            nm.createNotificationChannel(ch);
        }
        Notification n = new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_alarm)
            .setContentTitle("Turnos Inflables")
            .setContentText("Avisando en voz alta…")
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setSilent(true)
            .build();
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE);
        } else {
            startForeground(NOTIFICATION_ID, n);
        }
    }

    @Override
    public void onTimeout(int startId) {
        // Límite de Android para servicios breves (3 min): nunca debería llegar
        stopSelf();
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (tts != null) {
            tts.stop();
            tts.shutdown();
        }
        if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
