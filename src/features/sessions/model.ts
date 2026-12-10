// Reglas de negocio de un turno, sin dependencias de Svelte ni del navegador.
// Cada turno guarda su hora de término (endsAt); el tiempo restante siempre se
// calcula como endsAt - ahora, así que recargar o bloquear la pantalla no lo desfasa.

import type { Plan } from '@/features/settings'
import { LIMITS } from '@/shared/config'
import { clampInt, cleanText, isFiniteNumber, isRecord, positiveInt } from '@/shared/lib/sanitize'
import { DAY, minutesToMs } from '@/shared/lib/time'

export type SessionStatus = 'running' | 'paused' | 'alarm' | 'done'

export interface Session {
  id: string
  name: string
  /** Seña para distinguir niños con el mismo nombre ("polera roja"). Opcional. */
  note: string
  /**
   * Identifica al niño en la caja: cada turno nuevo es un niño distinto (aunque se llame igual)
   * y "Repetir" conserva el del turno original. Vacío en turnos antiguos (se usa nombre y nota).
   */
  kidId: string
  /** Niños del grupo que suben juntos con este turno (1 = un solo niño). El precio ya los incluye. */
  count: number
  /** Se devolvió el dinero al terminar: no suma en la caja (queda como devolución). */
  refunded: boolean
  /** Veces que se agregó tiempo (queda a la vista en la caja). */
  extensions: number
  game: string
  /** Minutos contratados en total (incluye extensiones). */
  minutes: number
  /** Monto total cobrado (incluye extensiones). */
  price: number
  startedAt: number
  /** Hora de término. Vale para 'running' y 'alarm'. */
  endsAt: number
  /** Tiempo restante congelado. Vale para 'paused'. */
  pausedRemainingMs: number
  /** Ya se dio el aviso previo al término. */
  warned: boolean
  status: SessionStatus
  finishedAt: number | null
}

export type Tone = 'ok' | 'warn' | 'alarm' | 'paused' | 'done'

export const STATUS_LABEL: Record<SessionStatus, string> = {
  running: 'Jugando',
  paused: 'En pausa',
  alarm: 'Tiempo',
  done: 'Terminado',
}

export interface NewSessionInput {
  name: string
  note?: string
  /** Niño de un turno anterior ("Repetir"); sin él, el turno es de un niño nuevo. */
  kidId?: string
  /** Niños del grupo (por defecto 1). */
  count?: number
  game: string
  plan: Plan
}

export function createSession(input: NewSessionInput, now: number, warnMs: number, id: string): Session | null {
  const name = cleanText(input.name, LIMITS.nameMaxLength)
  const minutes = positiveInt(input.plan.minutes, LIMITS.minutesMax)
  if (!name || !minutes) return null
  const durationMs = minutesToMs(minutes)
  return {
    id,
    name,
    note: cleanText(input.note, LIMITS.noteMaxLength),
    kidId: cleanId(input.kidId) || id,
    count: clampInt(input.count, 1, LIMITS.groupMax, 1),
    refunded: false,
    extensions: 0,
    game: cleanText(input.game, LIMITS.gameMaxLength),
    minutes,
    price: clampInt(input.plan.price, 0, LIMITS.priceMax, 0) * clampInt(input.count, 1, LIMITS.groupMax, 1),
    startedAt: now,
    endsAt: now + durationMs,
    pausedRemainingMs: 0,
    warned: durationMs <= warnMs,
    status: 'running',
    finishedAt: null,
  }
}

export const isActive = (s: Session) => s.status !== 'done'

const cleanId = (v: unknown) => (typeof v === 'string' && v.length <= 64 ? v : '')

type Kid = Pick<Session, 'name' | 'note'> & { count?: number }

const group = (count?: number) => ((count ?? 1) > 1 ? ` ×${count}` : '')

/** "Mateo ×4 (polera roja)": nombre, grupo y nota, para textos en pantalla. */
export const displayName = ({ name, note, count }: Kid) => `${name}${group(count)}${note ? ` (${note})` : ''}`

/** "Mateo, polera roja, grupo de 4": para decirlo en voz alta. */
export const spokenName = ({ name, note, count }: Kid) =>
  `${name}${note ? `, ${note}` : ''}${(count ?? 1) > 1 ? `, grupo de ${count}` : ''}`

export function remainingMs(s: Session, now: number): number {
  switch (s.status) {
    case 'running':
    case 'alarm':
      return s.endsAt - now
    case 'paused':
      return s.pausedRemainingMs
    case 'done':
      return 0
  }
}

/** Fracción de tiempo restante, de 0 a 1. */
export function progress(s: Session, now: number): number {
  return Math.min(1, Math.max(0, remainingMs(s, now) / minutesToMs(s.minutes)))
}

/** Está por terminar (dentro de `windowMs`) o ya terminó. Los pausados no cuentan. */
export function isEndingSoon(s: Session, now: number, windowMs: number): boolean {
  return s.status === 'alarm' || (s.status === 'running' && remainingMs(s, now) <= windowMs)
}

export function sessionTone(s: Session, now: number, warnMs: number): Tone {
  if (s.status === 'running') return remainingMs(s, now) <= warnMs ? 'warn' : 'ok'
  return s.status === 'alarm' ? 'alarm' : s.status
}

/** Orden en pantalla: alarmas primero, luego el que sale antes, y los pausados al final. */
export function compareActive(a: Session, b: Session): number {
  const rank = (s: Session) => ({ alarm: 0, running: 1, paused: 2, done: 3 })[s.status]
  const key = (s: Session) => (s.status === 'paused' ? s.pausedRemainingMs : s.endsAt)
  return rank(a) - rank(b) || key(a) - key(b)
}

// ---------- Transiciones (modifican el turno recibido) ----------

export function extendSession(s: Session, now: number, extra: Plan, warnMs: number): void {
  if (s.status === 'done') return
  const addMs = minutesToMs(extra.minutes)
  if (s.status === 'alarm') {
    s.endsAt = now + addMs
    s.status = 'running'
    s.finishedAt = null
  } else if (s.status === 'running') {
    s.endsAt += addMs
  } else {
    s.pausedRemainingMs += addMs
  }
  s.minutes += extra.minutes
  s.price += extra.price * (s.count || 1) // el tiempo agregado se cobra por cada niño del grupo
  s.extensions = (s.extensions || 0) + 1
  s.warned = remainingMs(s, now) <= warnMs
}

export function pauseSession(s: Session, now: number): void {
  if (s.status !== 'running') return
  s.pausedRemainingMs = Math.max(0, s.endsAt - now)
  s.status = 'paused'
}

export function resumeSession(s: Session, now: number): void {
  if (s.status !== 'paused') return
  s.endsAt = now + s.pausedRemainingMs
  s.status = 'running'
}

/** Termina el turno: confirma una alarma o corta antes de tiempo. */
export function finishSession(s: Session, now: number): void {
  if (s.status === 'done') return
  s.finishedAt ??= now
  s.status = 'done'
}

/** Termina devolviendo el dinero: el turno queda registrado como devolución y no suma en la caja. */
export function refundSession(s: Session, now: number): void {
  if (s.status === 'done') return
  finishSession(s, now)
  s.refunded = true
}

/** Avanza el reloj de un turno. Devuelve qué evento ocurrió, si hubo alguno. */
export function advanceSession(s: Session, now: number, warnMs: number): 'ended' | 'warned' | null {
  if (s.status !== 'running') return null
  const left = s.endsAt - now
  if (left <= 0) {
    s.status = 'alarm'
    s.finishedAt = s.endsAt
    return 'ended'
  }
  if (warnMs > 0 && !s.warned && left <= warnMs) {
    s.warned = true
    return 'warned'
  }
  return null
}

// ---------- Lectura desde almacenamiento ----------

const STATUSES: readonly SessionStatus[] = ['running', 'paused', 'alarm', 'done']

export function parseSession(raw: unknown): Session | null {
  if (!isRecord(raw)) return null
  const { id, status, startedAt, endsAt } = raw
  if (typeof id !== 'string' || !id || id.length > 64) return null
  if (!STATUSES.includes(status as SessionStatus)) return null
  if (!isFiniteNumber(startedAt) || !isFiniteNumber(endsAt)) return null
  const name = cleanText(raw.name, LIMITS.nameMaxLength)
  if (!name) return null
  // Los montos acumulan extensiones, por eso el tope es mayor que el de un plan.
  const minutes = positiveInt(raw.minutes, LIMITS.minutesMax * 10)
  if (!minutes) return null
  return {
    id,
    name,
    note: cleanText(raw.note, LIMITS.noteMaxLength),
    kidId: cleanId(raw.kidId),
    count: clampInt(raw.count, 1, LIMITS.groupMax, 1),
    refunded: raw.refunded === true,
    extensions: clampInt(raw.extensions, 0, 1000, 0),
    game: cleanText(raw.game, LIMITS.gameMaxLength),
    minutes,
    // Los montos acumulan extensiones y grupos, por eso el tope es mayor que el de un plan.
    price: clampInt(raw.price, 0, LIMITS.priceMax * 10 * LIMITS.groupMax, 0),
    startedAt,
    endsAt,
    pausedRemainingMs: clampInt(raw.pausedRemainingMs, 0, minutesToMs(minutes), 0),
    warned: raw.warned === true,
    status: status as SessionStatus,
    finishedAt: isFiniteNumber(raw.finishedAt) ? raw.finishedAt : null,
  }
}

/** Valida lo leído: descarta entradas inválidas o repetidas. */
export function parseSessions(raw: unknown): Session[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const result: Session[] = []
  for (const item of raw) {
    const s = parseSession(item)
    if (!s || seen.has(s.id)) continue
    seen.add(s.id)
    result.push(s)
  }
  return result.slice(-LIMITS.maxStoredSessions)
}

/** Turnos terminados más antiguos que el período de detalle; se archivan como totales diarios. */
export function isExpired(s: Session, now: number): boolean {
  return s.status === 'done' && s.startedAt < now - LIMITS.historyDays * DAY
}
