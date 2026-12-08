// Caja de un cliente vista desde el panel del administrador: totales por día a partir de sus
// datos sincronizados (turnos con detalle + días ya archivados). Funciones puras.

import { parseSessions } from '@/features/sessions/model'
import { emptyDay, groupByDay, mergeStats, parseArchive, summarize, type DayStats } from './stats'

export type Ledger = Map<string, DayStats>

/** Totales por día ("AAAA-MM-DD"). Solo cuentan los turnos terminados, igual que en la caja del cliente. */
export function buildLedger(rawSessions: unknown, rawArchive: unknown): Ledger {
  const done = parseSessions(rawSessions).filter((s) => s.status === 'done')
  const archive = parseArchive(rawArchive)
  const byDay = groupByDay(done)
  const ledger: Ledger = new Map()
  for (const key of new Set([...Object.keys(archive), ...byDay.keys()])) {
    ledger.set(key, mergeStats(archive[key] ?? emptyDay(), summarize(byDay.get(key) ?? [])))
  }
  return ledger
}

/** Suma de los días cuyo key empieza con `prefix` ("2026-12" = el mes; "" = todo). */
export function totalOf(ledger: Ledger, prefix = ''): DayStats {
  let total = emptyDay()
  for (const [key, day] of ledger) if (key.startsWith(prefix)) total = mergeStats(total, day)
  return total
}
