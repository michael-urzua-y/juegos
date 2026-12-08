package cl.monaysolutions.turnos;

import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;

/** Puente con la app web: agendar, cancelar y listar alarmas, y callar la voz. */
@CapacitorPlugin(name = "AlarmEngine")
public class AlarmEnginePlugin extends Plugin {

    @Override
    public void load() {
        AlarmEngine.ensureChannels(getContext());
    }

    /** { alarms: [{ id, at, kind: 'end'|'warn', title, body, text, speech, label, sig }] } */
    @PluginMethod
    public void schedule(PluginCall call) {
        Context ctx = getContext();
        AlarmEngine.ensureChannels(ctx);
        JSArray alarms = call.getArray("alarms", new JSArray());
        boolean allExact = true;
        try {
            for (int i = 0; i < alarms.length(); i++) {
                JSONObject a = alarms.getJSONObject(i);
                AlarmStore.put(ctx, a);
                allExact &= AlarmEngine.arm(ctx, a);
            }
            if (!allExact) AlarmLog.add(ctx, "sin-exacta", "Android no permite alarmas exactas: pueden sonar con atraso");
            call.resolve(new JSObject().put("exact", allExact));
        } catch (Exception e) {
            AlarmLog.add(ctx, "error", "No se pudo agendar: " + e.getMessage());
            call.reject("No se pudo agendar la alarma", e);
        }
    }

    /** { ids: [number] } */
    @PluginMethod
    public void cancel(PluginCall call) {
        Context ctx = getContext();
        JSArray ids = call.getArray("ids", new JSArray());
        try {
            for (int i = 0; i < ids.length(); i++) {
                int id = ids.getInt(i);
                AlarmEngine.disarm(ctx, id);
                AlarmStore.remove(ctx, id);
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("No se pudo cancelar", e);
        }
    }

    /** Alarmas aún por sonar: [{ id, at, sig, kind, label }] */
    @PluginMethod
    public void pending(PluginCall call) {
        JSArray list = new JSArray();
        for (JSONObject a : AlarmStore.all(getContext())) {
            JSONObject p = new JSONObject();
            try {
                p.put("id", a.getInt("id")).put("at", a.getLong("at")).put("sig", a.optString("sig")).put("kind", a.optString("kind")).put("label", a.optString("label"));
                list.put(p);
            } catch (Exception ignored) {
                // Entrada dañada
            }
        }
        call.resolve(new JSObject().put("alarms", list));
    }

    /** Quita los avisos ya mostrados y calla la voz (al confirmar en la app). */
    @PluginMethod
    public void dismiss(PluginCall call) {
        Context ctx = getContext();
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        nm.cancelAll();
        ctx.stopService(new Intent(ctx, AlarmVoiceService.class));
        call.resolve();
    }
}
