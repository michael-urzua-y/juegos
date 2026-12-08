package cl.monaysolutions.turnos;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Android borra las alarmas al reiniciar el celular o actualizar la app: aquí se vuelven a agendar. */
public class AlarmBootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        String action = String.valueOf(intent.getAction());
        String why = action.endsWith("BOOT_COMPLETED") ? "tras reiniciar el celular"
            : action.endsWith("MY_PACKAGE_REPLACED") ? "tras actualizar la app" : "tras cambiar la hora";
        AlarmEngine.rearmAll(ctx, why);
    }
}
