package cl.monaysolutions.turnos;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import androidx.core.content.ContextCompat;

/** Llega con la alarma exacta: si la app no está en pantalla, levanta el servicio que habla. */
public class AlarmVoiceReceiver extends BroadcastReceiver {
    static final String EXTRA_TEXT = "text";

    @Override
    public void onReceive(Context ctx, Intent intent) {
        String text = intent.getStringExtra(EXTRA_TEXT);
        if (text == null || text.isEmpty() || MainActivity.inForeground) return;
        Intent service = new Intent(ctx, AlarmVoiceService.class).putExtra(EXTRA_TEXT, text);
        try {
            ContextCompat.startForegroundService(ctx, service);
        } catch (Exception ignored) {
            // Android no permitió el servicio: queda la notificación con su sonido
        }
    }
}
