import { describe, expect, it } from 'vitest'
import { buildLedger, totalOf } from './ledger'

const turno = (id: string, startedAt: string, price: number, status = 'done', game = 'Castillo') => ({
  id,
  name: id,
  kidId: id,
  game,
  minutes: 10,
  price,
  startedAt: new Date(startedAt).getTime(),
  endsAt: new Date(startedAt).getTime() + 600_000,
  status,
})

describe('buildLedger', () => {
  it('suma por día los turnos terminados y los días archivados', () => {
    const ledger = buildLedger(
      [
        turno('a', '2026-12-07T15:00:00', 2000),
        turno('b', '2026-12-07T16:00:00', 1000, 'done', 'Tobogán'),
        turno('c', '2026-12-08T10:00:00', 3000),
        turno('d', '2026-12-08T11:00:00', 9000, 'running'), // aún jugando: no cuenta
      ],
      { '2026-11-30': { total: 5000, sessions: 3, kids: 3, minutes: 30, byGame: [] } },
    )
    expect(ledger.get('2026-12-07')?.total).toBe(3000)
    expect(ledger.get('2026-12-07')?.sessions).toBe(2)
    expect(ledger.get('2026-12-08')?.total).toBe(3000)
    expect(ledger.get('2026-11-30')?.total).toBe(5000)
  })

  it('totales por mes y en total', () => {
    const ledger = buildLedger([turno('a', '2026-12-07T15:00:00', 2000), turno('b', '2026-12-08T10:00:00', 3000)], {
      '2026-11-30': { total: 5000, sessions: 3, kids: 3, minutes: 30, byGame: [] },
    })
    expect(totalOf(ledger, '2026-12').total).toBe(5000)
    expect(totalOf(ledger, '2026-11').total).toBe(5000)
    expect(totalOf(ledger).total).toBe(10000)
  })

  it('datos vacíos o inválidos dan una caja vacía', () => {
    expect(buildLedger(null, undefined).size).toBe(0)
    expect(totalOf(buildLedger('x', 7)).total).toBe(0)
  })
})
