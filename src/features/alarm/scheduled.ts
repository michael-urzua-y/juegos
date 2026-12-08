// Alarmas programadas en el sistema (solo app Android), con el motor nativo AlarmEngine:
// cada aviso es una alarma de tipo "reloj" (setAlarmClock), igual que las de la app Reloj. Suena,
// vibra y dice el nombre aunque el celular esté bloqueado, en reposo profundo o con la app cerrada,
// y se repite cada minuto si nadie confirma. Con la app abierta, la alarma en pantalla (loop.ts)
// sigue funcionando igual que en la web.
//
// Solo se cambia lo que cambió, y nunca se tocan las alarmas cuya hora ya llegó.

import { LocalNotifications } from '@capacitor/local-notifications'
import type { Session } from '@/features/sessions'
import { AlarmEngine, logAlarm, type EngineAlarm } from '@/shared/platform/nativeAlarms'
import { requestNotificationPermission } from '@/shared/platform/notifications.svelte'
import { planAlarms, type PlannedAlarm } from './plan'

/** Fuera del rango de ids de los turnos (planAlarms usa ids menores a 1.600.000.000). */
const TEST_ID = 1_999_999_000

/** Hora en 24 h (HH:MM:SS): el diagnóstico la lee del registro para saber si cada alarma llegó. */
const clock = (ms: number) => {
  const d = new Date(ms)
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':')
}

/** Las sincronizaciones van en fila: dos al mismo tiempo podrían cancelar lo que la otra agendó. */
let queue: Promise<void> = Promise.resolve()

export interface ScheduleOptions {
  warnMinutes: number
  /** Decir los nombres en voz alta también con el celular bloqueado. */
  voice: boolean
}

/**
 * Deja agendados los avisos de los turnos en juego o sonando sin confirmar.
 * Se llama cada vez que cambia un turno (inicio, pausa, +min, terminar), el aviso previo o la voz.
 */
export function syncScheduledAlarms(pending: readonly Session[], opts: ScheduleOptions): Promise<void> {
  queue = queue.then(() => sync(pending, opts)).catch(() => {})
  return queue
}

/** El permiso se pide una sola vez y se espera: dos solicitudes a la vez se pisan y se pierde. */
async function hasPermission(): Promise<boolean> {
  const granted = async () => (await LocalNotifications.checkPermissions()).display === 'granted'
  try {
    if (await granted()) return true
    await requestNotificationPermission()
    return await granted()
  } catch {
    return false
  }
}

/** Las versiones anteriores agendaban con el plugin de notificaciones: se cancelan una vez. */
let legacyCleared = false
async function clearLegacy(): Promise<void> {
  if (legacyCleared) return
  legacyCleared = true
  const { notifications } = await LocalNotifications.getPending()
  if (notifications.length) await LocalNotifications.cancel({ notifications: notifications.map((n) => ({ id: n.id })) })
}

function toEngine(a: PlannedAlarm, voice: boolean): EngineAlarm {
  const speech = voice && a.kind === 'end' ? a.largeBody : ''
  return {
    id: a.id,
    at: a.at,
    kind: a.kind,
    title: a.title,
    body: a.body,
    text: a.largeBody,
    speech,
    label: a.body,
    sig: `${a.signature}|voz:${speech !== ''}`,
  }
}

async function sync(pending: readonly Session[], opts: ScheduleOptions): Promise<void> {
  await clearLegacy().catch(() => {})
  if (pending.length && !(await hasPermission())) {
    logAlarm('sin-permiso', 'No se pudo agendar: falta el permiso de notificaciones')
    return
  }
  const now = Date.now()
  const wanted = new Map(planAlarms(pending, now, opts.warnMinutes).map((a) => [a.id, toEngine(a, opts.voice)]))

  try {
    const { alarms: scheduled } = await AlarmEngine.pending()
    const keep = new Set<number>()
    const cancel: number[] = []
    for (const s of scheduled) {
      if (s.id >= TEST_ID) continue // la alarma de prueba del diagnóstico no se toca
      if (s.at <= now + 5_000) continue // está sonando o por sonar (p. ej. atrasada tras reiniciar): no se toca
      const want = wanted.get(s.id)
      if (want && want.sig === s.sig) keep.add(s.id)
      else cancel.push(s.id)
    }
    if (cancel.length) await AlarmEngine.cancel({ ids: cancel })
    const toAdd = [...wanted.values()].filter((a) => !keep.has(a.id))
    if (toAdd.length) {
      const { exact } = await AlarmEngine.schedule({ alarms: toAdd })
      if (!exact) logAlarm('sin-exacta', 'Android no permite alarmas exactas: pueden sonar con atraso')
    }
    for (const a of toAdd) {
      if (a.kind === 'end' && !a.body.endsWith('sin confirmar')) logAlarm('agendada', `${a.body} · ${clock(a.at)}`)
    }
    // Una por niño (no por repetición): el diagnóstico la usa para no marcarla como "no llegó"
    for (const s of scheduled) {
      if (cancel.includes(s.id) && s.kind === 'end' && !s.label.endsWith('sin confirmar'))
        logAlarm('cancelada', s.label)
    }
  } catch (e) {
    logAlarm('error', `No se pudo agendar: ${(e as Error)?.message ?? e}`)
  }
}

// ---------- Alarma de prueba (pantalla de diagnóstico) ----------

/**
 * Agenda una alarma real dentro de `seconds` segundos por el mismo camino que la de un niño
 * (alarma tipo reloj + aviso + voz), para probarla con el celular bloqueado.
 */
export async function scheduleTestAlarm(seconds: number, voice: boolean): Promise<number> {
  if (!(await hasPermission())) throw new Error('Falta el permiso de notificaciones')
  const at = Date.now() + seconds * 1000
  await AlarmEngine.cancel({ ids: [TEST_ID] }).catch(() => {})
  const text = 'Si ves y escuchas esto con el celular bloqueado, la alarma funciona.'
  await AlarmEngine.schedule({
    alarms: [
      {
        id: TEST_ID,
        at,
        kind: 'end',
        title: '🔔 Prueba de alarma',
        body: 'Prueba de alarma',
        text,
        speech: voice ? `Prueba de alarma. ${text}` : '',
        label: 'Prueba de alarma',
        sig: 'prueba',
      },
    ],
  })
  logAlarm('agendada', `Prueba de alarma · ${clock(at)}`)
  return at
}
