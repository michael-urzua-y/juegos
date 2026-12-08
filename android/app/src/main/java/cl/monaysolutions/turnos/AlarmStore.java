package cl.monaysolutions.turnos;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;

/** Alarmas agendadas (para mostrarlas, cancelarlas y volver a agendarlas tras reiniciar el celular). */
final class AlarmStore {
    private static final String PREFS = "alarm_engine";

    private AlarmStore() {}

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static synchronized void put(Context ctx, JSONObject alarm) throws Exception {
        prefs(ctx).edit().putString(String.valueOf(alarm.getInt("id")), alarm.toString()).apply();
    }

    static synchronized JSONObject get(Context ctx, int id) {
        try {
            String raw = prefs(ctx).getString(String.valueOf(id), null);
            return raw == null ? null : new JSONObject(raw);
        } catch (Exception e) {
            return null;
        }
    }

    static synchronized void remove(Context ctx, int id) {
        prefs(ctx).edit().remove(String.valueOf(id)).apply();
    }

    static synchronized List<JSONObject> all(Context ctx) {
        List<JSONObject> list = new ArrayList<>();
        for (Object raw : prefs(ctx).getAll().values()) {
            try {
                list.add(new JSONObject(String.valueOf(raw)));
            } catch (Exception ignored) {
                // Entrada dañada: se ignora
            }
        }
        return list;
    }
}
