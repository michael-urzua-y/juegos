import { describe, expect, it } from 'vitest'
import type { Session } from '@/features/sessions'
import { GROUP_WINDOW_MS, planAlarms, REPEAT_EVERY_MS, REPEATS } from './plan'

const NOW = new Date('2026-12-06T18:00:00').getTime()
const MIN = 60_000

const kid = (id: string, name: string, endsIn: number, game = ''): Session => ({
  id,
  name,
  note: '',
  kidId: id,
  count: 1,
  refunded: false,
  extensions: 0,
  game,
  minutes: 1,
  price: 0,
  startedAt: NOW,
  endsAt: NOW + endsIn,
  pausedRemainingMs: 0,
  warned: false,
  status: 'running',
  finishedAt: null,
})

const ends = (plan: ReturnType<typeof planAlarms>) => plan.filter((a) => a.kind === 'end')

describe('planAlarms', () => {
  it('un niño: alarma a su hora y repeticiones cada minuto', () => {
    const plan = ends(planAlarms([kid('a', 'Mateo', 5 * MIN, 'Castillo')], NOW, 0))
    expect(plan).toHaveLength(REPEATS + 1)
    expect(plan[0]).toMatchObject({ at: NOW + 5 * MIN, body: 'Mateo · Castillo' })
    expect(plan[1].at - plan[0].at).toBe(REPEAT_EVERY_MS)
  })

  it('dos niños que terminan casi juntos comparten una sola alarma con los dos nombres', () => {
    const plan = ends(planAlarms([kid('a', 'Mateo', MIN), kid('b', 'Sofía', MIN + 8_000)], NOW, 0))
    expect(plan).toHaveLength(REPEATS + 1)
    expect(plan[0].body).toBe('Mateo y Sofía')
    // Suena a la hora del último: nadie antes de tiempo
    expect(plan[0].at).toBe(NOW + MIN + 8_000)
  })

  it('niños que terminan con más diferencia tienen alarmas separadas con ids distintos', () => {
    const plan = ends(planAlarms([kid('a', 'Mateo', MIN), kid('b', 'Sofía', MIN + GROUP_WINDOW_MS + 1)], NOW, 0))
    expect(plan).toHaveLength(2 * (REPEATS + 1))
    expect(new Set(plan.map((a) => a.id)).size).toBe(plan.length)
  })

  it('no agenda lo que ya pasó: la alarma que está sonando no se vuelve a crear', () => {
    const sonando = { ...kid('a', 'Mateo', -30_000), status: 'alarm' as const }
    const plan = ends(planAlarms([sonando], NOW, 0))
    expect(plan.every((a) => a.at > NOW)).toBe(true)
    expect(plan).toHaveLength(REPEATS) // quedan las repeticiones, no la primera
  })

  it('aviso previo a la hora del primero del grupo', () => {
    const plan = planAlarms([kid('a', 'Mateo', 5 * MIN), kid('b', 'Sofía', 5 * MIN + 5_000)], NOW, 1)
    const warn = plan.filter((a) => a.kind === 'warn')
    expect(warn).toHaveLength(1)
    expect(warn[0].at).toBe(NOW + 4 * MIN)
  })

  it('la firma no cambia si nada cambió (no se reprograma)', () => {
    const list = [kid('a', 'Mateo', 5 * MIN)]
    expect(planAlarms(list, NOW, 1).map((a) => a.signature)).toEqual(
      planAlarms(list, NOW + 1_000, 1).map((a) => a.signature),
    )
  })
})
