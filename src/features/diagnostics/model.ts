// Diagnóstico de la alarma: a partir del estado del celular arma la lista de revisiones (qué está
// bien, qué corregir y dónde) y detecta en el registro las alarmas que no llegaron. Funciones puras.

import type { AlarmEvent, DeviceStatus, SettingsTarget } from '@/shared/platform/nativeAlarms'

export type CheckLevel = 'ok' | 'warn' | 'bad' | 'manual'

export interface Check {
  id: string
  level: CheckLevel
  title: string
  detail: string
  action?: { label: string; target: SettingsTarget }
}

export interface TtsStatus {
  ready: boolean
  spanish?: boolean
}

const BRAND_NAMES: Record<string, string> = {
  xiaomi: 'Xiaomi / Redmi / POCO',
  samsung: 'Samsung',
  huawei: 'Huawei / Honor',
  oneplus: 'OnePlus',
  oppo: 'Oppo / Realme',
  vivo: 'Vivo / iQOO',
  motorola: 'Motorola',
  asus: 'Asus',
  google: 'Google Pixel',
}

export const brandName = (family: string) => BRAND_NAMES[family] ?? 'Android'

/** Ajustes de batería propios de cada marca, que Android no deja leer: el usuario los revisa a mano. */
const BRAND_BATTERY: Record<string, string> = {
  xiaomi: 'Ahorro de batería → "Sin restricciones". También puedes bloquear la app en Recientes (candado).',
  samsung:
    'Batería → "Sin restricciones", y que la app NO esté en "Apps en suspensión" ni "Apps en suspensión profunda".',
  huawei: 'Inicio de apps → "Gestionar manualmente" y activa inicio automático, secundario y en segundo plano.',
  oneplus: 'Batería → "Sin restricciones" / "No optimizar", y bloquea la app en Recientes.',
  oppo: 'Batería → "Permitir actividad en segundo plano" y desactiva "Optimizar uso de batería".',
  vivo: 'Batería → "Permitir alto consumo en segundo plano".',
  motorola: 'Batería → "Sin restricciones".',
  asus: 'Mobile Manager → Administrador de inicio automático: permite la app.',
}

/** Marcas con pantalla propia de "inicio automático" (sin él, la alarma no llega con la app cerrada). */
const AUTOSTART_BRANDS = new Set(['xiaomi', 'huawei', 'oneplus', 'oppo', 'vivo', 'asus'])

export function diagnose(s: DeviceStatus, tts: TtsStatus | null, voiceOn: boolean): Check[] {
  const checks: Check[] = []
  const add = (c: Check) => checks.push(c)

  add(
    s.notificationsEnabled
      ? { id: 'notif', level: 'ok', title: 'Notificaciones permitidas', detail: 'La app puede mostrar la alarma.' }
      : {
          id: 'notif',
          level: 'bad',
          title: 'Notificaciones bloqueadas',
          detail: 'Sin ellas no hay alarma con el celular bloqueado.',
          action: { label: 'Activar', target: 'notifications' },
        },
  )

  const ch = s.channels.find((c) => c.id === 'turno-alarma')
  if (ch && ch.exists) {
    const blocked = ch.importance === 0
    const quiet = !blocked && ((ch.importance ?? 0) < 3 || !ch.sound)
    add(
      blocked || quiet
        ? {
            id: 'channel',
            level: blocked ? 'bad' : 'warn',
            title: blocked ? 'Canal "Alarma de término" desactivado' : 'La alarma está en silencio',
            detail: blocked
              ? 'Este tipo de aviso está apagado en los ajustes.'
              : 'El aviso no tiene sonido o no aparece en pantalla.',
            action: { label: 'Revisar', target: 'channel' },
          }
        : {
            id: 'channel',
            level: 'ok',
            title: 'Canal de alarma con sonido',
            detail: 'Suena con el volumen de alarma.',
          },
    )
  }

  add(
    s.exactAlarms
      ? { id: 'exact', level: 'ok', title: 'Alarmas exactas permitidas', detail: 'Suena a la hora justa.' }
      : {
          id: 'exact',
          level: 'bad',
          title: 'Alarmas exactas no permitidas',
          detail: 'Android puede atrasar la alarma varios minutos.',
          action: { label: 'Permitir', target: 'exact' },
        },
  )

  add(
    s.ignoringBatteryOptimizations
      ? {
          id: 'doze',
          level: 'ok',
          title: 'Sin optimización de batería',
          detail: 'Android no frena la app en segundo plano.',
        }
      : {
          id: 'doze',
          level: 'warn',
          title: 'La app tiene optimización de batería',
          detail: 'Quitarla ayuda a que la alarma llegue siempre con el celular bloqueado.',
          action: { label: 'Quitar', target: 'battery-request' },
        },
  )

  if (s.backgroundRestricted) {
    add({
      id: 'bg',
      level: 'bad',
      title: 'App restringida en segundo plano',
      detail: 'Android no la deja funcionar con la pantalla apagada.',
      action: { label: 'Corregir', target: 'battery' },
    })
  }
  if (s.standbyBucket === 45) {
    add({
      id: 'bucket',
      level: 'bad',
      title: 'Android marcó la app como "restringida"',
      detail: 'Pasa con apps que se abren poco. Ábrela seguido o quita la restricción de batería.',
      action: { label: 'Corregir', target: 'battery' },
    })
  }
  if (s.powerSaveMode) {
    add({
      id: 'saver',
      level: 'warn',
      title: 'Ahorro de energía del celular activado',
      detail: 'Puede retrasar avisos. Desactívalo mientras atiendes.',
    })
  }

  if (AUTOSTART_BRANDS.has(s.family)) {
    const known = s.family === 'xiaomi' ? (s.xiaomiAutostart ?? -1) : -1
    add(
      known === 1
        ? { id: 'autostart', level: 'ok', title: 'Inicio automático activado', detail: 'La app puede despertar sola.' }
        : {
            id: 'autostart',
            level: known === 0 ? 'bad' : 'manual',
            title: known === 0 ? 'Inicio automático desactivado' : 'Revisa el inicio automático',
            detail: `En ${brandName(s.family)} es obligatorio: sin él, la alarma no llega con la app cerrada. Se desactiva al reinstalar.`,
            action: { label: 'Abrir', target: 'autostart' },
          },
    )
  }
  if (BRAND_BATTERY[s.family]) {
    add({
      id: 'brand-battery',
      level: 'manual',
      title: `Batería de ${brandName(s.family)}`,
      detail: BRAND_BATTERY[s.family],
      action: { label: 'Abrir', target: 'battery' },
    })
  }

  if (s.interruptionFilter > 1) {
    add({
      id: 'dnd',
      level: 'warn',
      title: '"No molestar" activado',
      detail: 'Puede silenciar la alarma. Desactívalo o permite las alarmas.',
    })
  }
  add(
    s.volAlarm === 0
      ? {
          id: 'vol',
          level: 'bad',
          title: 'Volumen de alarma en cero',
          detail: 'Sube el volumen de "Alarmas" del celular.',
        }
      : s.volAlarm < 40
        ? {
            id: 'vol',
            level: 'warn',
            title: `Volumen de alarma bajo (${s.volAlarm}%)`,
            detail: 'Súbelo para escucharla con ruido.',
          }
        : { id: 'vol', level: 'ok', title: `Volumen de alarma ${s.volAlarm}%`, detail: 'Se escuchará bien.' },
  )

  if (voiceOn && tts) {
    add(
      tts.ready && tts.spanish
        ? { id: 'tts', level: 'ok', title: 'Voz en español instalada', detail: 'Dirá el nombre de cada niño.' }
        : {
            id: 'tts',
            level: 'warn',
            title: tts.ready ? 'Falta la voz en español' : 'El lector de voz no responde',
            detail: 'Instala o activa la voz en español en "Salida de texto a voz".',
            action: { label: 'Abrir', target: 'tts' },
          },
    )
  }
  return checks
}

export interface ScheduledEntry {
  event: AlarmEvent
  label: string
  /** Hora en que debía sonar (ms). */
  due: number
  state: 'pendiente' | 'llego' | 'cancelada' | 'no-llego'
  /** Segundos de atraso, si llegó. */
  lateSec?: number
}

/** Margen para declarar que una alarma no llegó. */
const GRACE_MS = 90_000

function dueOf(e: AlarmEvent): { label: string; due: number } | null {
  const i = e.d?.lastIndexOf(' · ') ?? -1
  if (!e.d || i < 0) return null
  const match = e.d.slice(i + 3).match(/^(\d{1,2}):(\d{2}):(\d{2})\s*([ap])?/i)
  if (!match) return null
  let h = Number(match[1])
  // Registros antiguos en formato de 12 horas ("06:19:39 p. m.")
  if (match[4]) h = (h % 12) + (match[4].toLowerCase() === 'p' ? 12 : 0)
  const d = new Date(e.t)
  d.setHours(h, Number(match[2]), Number(match[3]), 0)
  let due = d.getTime()
  if (due < e.t - 60_000) due += 86_400_000 // agendada para el día siguiente
  return { label: e.d.slice(0, i), due }
}

/** Cruza cada alarma agendada con su llegada: así se ve en rojo la que Android no entregó. */
export function reconcile(events: readonly AlarmEvent[], now: number): ScheduledEntry[] {
  const out: ScheduledEntry[] = []
  for (const e of events) {
    if (e.e !== 'agendada') continue
    const parsed = dueOf(e)
    if (!parsed) continue
    const { label, due } = parsed
    // Solo cuenta la alarma principal: si sonó recién una repetición ("sin confirmar"), no llegó a tiempo
    const arrived = events.find(
      (x) => x.e === 'recibida' && x.t >= due - 5_000 && x.t <= due + 10 * 60_000 && x.d?.startsWith(`${label} · app`),
    )
    const cancelled = events.find((x) => x.e === 'cancelada' && x.t > e.t && x.t < due && x.d?.includes(label))
    // Cancelada antes de su hora (pausa, +min, terminar): lo que sonó después es otra alarma agendada aparte
    const state = cancelled ? 'cancelada' : arrived ? 'llego' : now > due + GRACE_MS ? 'no-llego' : 'pendiente'
    out.push({
      event: e,
      label,
      due,
      state,
      lateSec: state === 'llego' && arrived ? Math.round((arrived.t - due) / 1000) : undefined,
    })
  }
  return out.reverse()
}
