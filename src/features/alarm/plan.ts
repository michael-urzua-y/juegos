// Qué alarmas dejar agendadas en Android para los turnos en juego. Función pura (sin plugins):
// scheduled.ts solo aplica la diferencia con lo que ya está agendado.

import { displayName, spokenName, type Session } from '@/features/sessions'
import { joinNames } from '@/shared/lib/format'
import { endedMessage, warningMessage } from './messages'

/**
 * Niños que terminan dentro de este margen comparten una sola alarma: Android silencia avisos
 * muy seguidos de la misma app. Es corto para que nadie suene mucho después de su hora.
 */
export const GROUP_WINDOW_MS = 15_000
/** Repeticiones de la alarma de término si nadie confirma (una por minuto). */
export const REPEATS = 5
export const REPEAT_EVERY_MS = 60_000
/** Cada grupo usa un bloque de ids: 0..REPEATS para el término y el último para el aviso previo. */
const IDS_PER_GROUP = 8

export type AlarmKind = 'end' | 'warn'

export interface PlannedAlarm {
  id: number
  kind: AlarmKind
  at: number
  title: string
  body: string
  largeBody: string
  /** Cambia si cambia algo visible o la hora: sirve para no reprogramar lo que ya está igual. */
  signature: string
}

/** Id numérico estable a partir del id del turno (Android exige enteros de 32 bits). */
export function baseId(sessionId: string): number {
  let h = 0
  for (let i = 0; i < sessionId.length; i++) h = (Math.imul(h, 31) + sessionId.charCodeAt(i)) | 0
  return (Math.abs(h) % 200_000_000) * IDS_PER_GROUP
}

const label = (s: Session) => (s.game ? `${displayName(s)} · ${s.game}` : displayName(s))

/** Agrupa los turnos que terminan dentro de GROUP_WINDOW_MS desde el primero del grupo. */
export function groupByEnd(sessions: readonly Session[]): Session[][] {
  const sorted = [...sessions].sort((a, b) => a.endsAt - b.endsAt || a.id.localeCompare(b.id))
  const groups: Session[][] = []
  for (const s of sorted) {
    const last = groups.at(-1)
    if (last && s.endsAt - last[0].endsAt <= GROUP_WINDOW_MS) last.push(s)
    else groups.push([s])
  }
  return groups
}

/**
 * Alarmas que deben quedar agendadas, solo las que aún no llegan (at > now).
 * `pending`: turnos en juego o con la alarma sonando sin confirmar.
 */
export function planAlarms(pending: readonly Session[], now: number, warnMinutes: number): PlannedAlarm[] {
  const plan: PlannedAlarm[] = []
  const add = (a: Omit<PlannedAlarm, 'signature'>) => {
    if (a.at > now) plan.push({ ...a, signature: `${a.kind}|${a.at}|${a.body}` })
  }

  for (const group of groupByEnd(pending)) {
    const id = baseId(group[0].id)
    const names = group.map(displayName)
    const body = group.length === 1 ? label(group[0]) : joinNames(names)
    // La hora del grupo es la del último en terminar: nadie suena antes de tiempo (y a lo más 15 s tarde)
    const endsAt = Math.max(...group.map((s) => s.endsAt))
    for (let k = 0; k <= REPEATS; k++) {
      add({
        id: id + k,
        kind: 'end',
        at: endsAt + k * REPEAT_EVERY_MS,
        title: '⏰ Se acabó el tiempo',
        body: k === 0 ? body : `${body} · sin confirmar`,
        largeBody: endedMessage(group.map(spokenName)),
      })
    }
    if (warnMinutes > 0) {
      add({
        id: id + IDS_PER_GROUP - 1,
        kind: 'warn',
        at: Math.min(...group.map((s) => s.endsAt)) - warnMinutes * 60_000,
        title: '⏳ Queda poco',
        body: warningMessage(names, warnMinutes),
        largeBody: warningMessage(names, warnMinutes),
      })
    }
  }
  return plan
}
