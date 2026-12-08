package cl.monaysolutions.turnos;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;

/**
 * Voz de la alarma con el celular bloqueado o la app cerrada.
 * Agenda en AlarmManager una alarma exacta por aviso; al llegar, AlarmVoiceReceiver levanta un
 * servicio breve que dice el texto con el lector de voz del sistema.
 */
@CapacitorPlugin(name = "AlarmVoice")
public class AlarmVoicePlugin extends Plugin {

    static PendingIntent pendingIntent(Context ctx, int id, String text) {
        Intent intent = new Intent(ctx, AlarmVoiceReceiver.class).setAction("cl.monaysolutions.turnos.VOICE." + id);
        if (text != null) intent.putExtra(AlarmVoiceReceiver.EXTRA_TEXT, text);
        int flags = PendingIntent.FLAG_IMMUTABLE | (text != null ? PendingIntent.FLAG_UPDATE_CURRENT : PendingIntent.FLAG_NO_CREATE);
        return PendingIntent.getBroadcast(ctx, id, intent, flags);
    }

    /** { alarms: [{ id, at, text }] } */
    @PluginMethod
    public void schedule(PluginCall call) {
        Context ctx = getContext();
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        JSArray alarms = call.getArray("alarms", new JSArray());
        try {
            for (int i = 0; i < alarms.length(); i++) {
                JSONObject a = alarms.getJSONObject(i);
                PendingIntent pi = pendingIntent(ctx, a.getInt("id"), a.getString("text"));
                long at = a.getLong("at");
                boolean exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms();
                if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("No se pudo agendar la voz", e);
        }
    }

    /** { ids: [number] } */
    @PluginMethod
    public void cancel(PluginCall call) {
        Context ctx = getContext();
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        JSArray ids = call.getArray("ids", new JSArray());
        try {
            for (int i = 0; i < ids.length(); i++) {
                PendingIntent pi = pendingIntent(ctx, ids.getInt(i), null);
                if (pi != null) {
                    am.cancel(pi);
                    pi.cancel();
                }
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("No se pudo cancelar la voz", e);
        }
    }

    /** Calla una voz que esté sonando (al confirmar en la app). */
    @PluginMethod
    public void stop(PluginCall call) {
        getContext().stopService(new Intent(getContext(), AlarmVoiceService.class));
        call.resolve(new JSObject());
    }
}
