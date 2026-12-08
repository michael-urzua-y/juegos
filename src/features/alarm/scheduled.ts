// Alarmas programadas en el sistema (solo app Android).
// Cada turno en juego deja su aviso agendado en Android a la hora de término: suena y vibra aunque
// el celular esté bloqueado o la app cerrada. Si nadie confirma, se repite cada minuto unos minutos.
// Con la app abierta, la alarma en pantalla (loop.ts) sigue funcionando igual que en la web.
//
// Solo se cambia lo que cambió: cancelar en Android también quita la notificación que ya se está
// mostrando, así que nunca se tocan las alarmas cuya hora ya pasó.
//
// Con "Decir el nombre en voz alta" activado, cada alarma de término agenda también su voz
// (plugin nativo AlarmVoice): suena aunque la app esté cerrada y el celular bloqueado.

import { LocalNotifications, type LocalNotificationSchema } from '@capacitor/local-notifications'
import type { Session } from '@/features/sessions'
import { AlarmVoice } from '@/shared/platform/alarmVoice'
import { requestNotificationPermission } from '@/shared/platform/notifications.svelte'
import { planAlarms, type PlannedAlarm } from './plan'

const CHANNEL = { end: 'alarma-termino', warn: 'aviso-previo' } as const

let ready: Promise<void> | undefined

function setup(): Promise<void> {
  ready ??= Promise.all([
    LocalNotifications.createChannel({
      id: CHANNEL.end,
      name: 'Alarma de término',
      description: 'Avisa cuando se acaba el tiempo de un niño',
      importance: 5,
      visibility: 1,
      vibration: true,
      lights: true,
      lightColor: '#f97316',
    }),
    LocalNotifications.createChannel({
      id: CHANNEL.warn,
      name: 'Aviso previo',
      description: 'Avisa cuando queda poco tiempo',
      importance: 4,
      visibility: 1,
      vibration: true,
    }),
  ])
    .then(() => {})
    .catch(() => {})
  return ready
}

const toSchema = (a: PlannedAlarm, signature: string): LocalNotificationSchema => ({
  id: a.id,
  title: a.title,
  body: a.body,
  largeBody: a.largeBody,
  channelId: CHANNEL[a.kind],
  schedule: { at: new Date(a.at), allowWhileIdle: true },
  autoCancel: true,
  extra: { signature, at: a.at },
})

/** Las sincronizaciones van en fila: dos al mismo tiempo podrían cancelar lo que la otra agendó. */
let queue: Promise<void> = Promise.resolve()

export interface ScheduleOptions {
  warnMinutes: number
  /** Decir los nombres en voz alta también con el celular bloqueado. */
  voice: boolean
}

/**
 * Deja agendados los avisos de los turnos en juego o sonando sin confirmar.
 * Se llama cada vez que cambia un turno (inicio, pausa, +5 min, terminar) o el aviso previo.
 */
export function syncScheduledAlarms(pending: readonly Session[], opts: ScheduleOptions): Promise<void> {
  queue = queue.then(() => sync(pending, opts)).catch(() => {})
  return queue
}

/**
 * Sin permiso el plugin pide el suyo por su cuenta y, si choca con otra solicitud, la alarma se
 * pierde (pasaba con el primer niño de una cuenta nueva). Aquí se pide una sola vez y se espera.
 */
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

async function sync(pending: readonly Session[], opts: ScheduleOptions): Promise<void> {
  await setup()
  if (pending.length && !(await hasPermission())) return
  const now = Date.now()
  const wanted = new Map(planAlarms(pending, now, opts.warnMinutes).map((a) => [a.id, a]))
  // La voz es parte de la firma: activarla o desactivarla reagenda las alarmas
  const signatureOf = (a: PlannedAlarm) => `${a.signature}|voz:${opts.voice && a.kind === 'end'}`

  try {
    const { notifications: scheduled } = await LocalNotifications.getPending()
    const keep = new Set<number>()
    const cancel: { id: number }[] = []
    for (const n of scheduled) {
      const at = Number(n.extra?.at ?? 0)
      // Ya sonó o está por sonar: no se toca (cancelarla la quitaría de la pantalla)
      if (at && at <= now) continue
      const want = wanted.get(n.id)
      if (want && signatureOf(want) === n.extra?.signature) keep.add(n.id)
      else cancel.push({ id: n.id })
    }
    if (cancel.length) {
      await LocalNotifications.cancel({ notifications: cancel })
      await AlarmVoice.cancel({ ids: cancel.map((c) => c.id) }).catch(() => {})
    }
    const toAdd = [...wanted.values()].filter((a) => !keep.has(a.id))
    if (toAdd.length)
      await LocalNotifications.schedule({ notifications: toAdd.map((a) => toSchema(a, signatureOf(a))) })
    const voices = opts.voice ? toAdd.filter((a) => a.kind === 'end') : []
    if (voices.length) {
      await AlarmVoice.schedule({ alarms: voices.map((a) => ({ id: a.id, at: a.at, text: a.largeBody })) }).catch(
        () => {},
      )
    }
  } catch {
    // Sin permiso de notificaciones: la alarma en pantalla sigue funcionando con la app abierta
  }
}
