package cl.monaysolutions.turnos;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Registro breve de lo que pasa con las alarmas (agendada, recibida, voz dicha, errores).
 * Lo muestra la pantalla de diagnóstico para saber si Android entregó cada alarma a tiempo.
 */
final class AlarmLog {
    private static final String PREFS = "alarm_log";
    private static final String KEY = "events";
    private static final int MAX = 120;

    private AlarmLog() {}

    static synchronized void add(Context ctx, String event, String detail) {
        try {
            SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            JSONArray list = new JSONArray(p.getString(KEY, "[]"));
            JSONObject e = new JSONObject();
            e.put("t", System.currentTimeMillis());
            e.put("e", event);
            if (detail != null) e.put("d", detail);
            list.put(e);
            JSONArray trimmed = new JSONArray();
            for (int i = Math.max(0, list.length() - MAX); i < list.length(); i++) trimmed.put(list.get(i));
            p.edit().putString(KEY, trimmed.toString()).apply();
        } catch (Exception ignored) {
            // El registro es solo de ayuda: nunca debe romper una alarma
        }
    }

    static synchronized JSONArray all(Context ctx) {
        try {
            return new JSONArray(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "[]"));
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    static synchronized void clear(Context ctx) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(KEY).apply();
    }
}
