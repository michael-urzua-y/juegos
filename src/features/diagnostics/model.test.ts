import { describe, expect, it } from 'vitest'
import type { DeviceStatus } from '@/shared/platform/nativeAlarms'
import { diagnose, reconcile } from './model'

const base: DeviceStatus = {
  manufacturer: 'Google',
  brand: 'google',
  model: 'Pixel',
  android: '15',
  sdk: 35,
  xiaomi: false,
  family: 'google',
  notificationsEnabled: true,
  channels: [{ id: 'turno-alarma', exists: true, importance: 4, sound: true, vibration: true }],
  interruptionFilter: 1,
  exactAlarms: true,
  ignoringBatteryOptimizations: true,
  powerSaveMode: false,
  backgroundRestricted: false,
  standbyBucket: 10,
  ringerMode: 2,
  volAlarm: 80,
  volNotification: 80,
  volRing: 80,
  volMusic: 80,
}
const levels = (s: Partial<DeviceStatus>, voice = false) =>
  Object.fromEntries(diagnose({ ...base, ...s }, { ready: true, spanish: true }, voice).map((c) => [c.id, c.level]))

describe('diagnose', () => {
  it('celular bien configurado: todo en orden', () => {
    expect(Object.values(levels({}, true)).every((l) => l === 'ok')).toBe(true)
  })

  it('detecta lo que impide que suene', () => {
    const l = levels({
      notificationsEnabled: false,
      exactAlarms: false,
      backgroundRestricted: true,
      standbyBucket: 45,
      volAlarm: 0,
      interruptionFilter: 3,
      channels: [{ id: 'turno-alarma', exists: true, importance: 0 }],
    })
    expect(l).toMatchObject({
      notif: 'bad',
      exact: 'bad',
      bg: 'bad',
      bucket: 'bad',
      vol: 'bad',
      dnd: 'warn',
      channel: 'bad',
    })
  })

  it('Xiaomi: inicio automático detectado y ajuste de batería de la marca', () => {
    expect(levels({ family: 'xiaomi', xiaomi: true, xiaomiAutostart: 0 })).toMatchObject({
      autostart: 'bad',
      'brand-battery': 'manual',
    })
    expect(levels({ family: 'xiaomi', xiaomi: true, xiaomiAutostart: 1 }).autostart).toBe('ok')
    expect(levels({ family: 'xiaomi', xiaomi: true, xiaomiAutostart: -1 }).autostart).toBe('manual')
  })

  it('otras marcas: guía de inicio automático y de batería según el fabricante', () => {
    expect(levels({ family: 'vivo' })).toMatchObject({ autostart: 'manual', 'brand-battery': 'manual' })
    expect(levels({ family: 'samsung' })).toMatchObject({ 'brand-battery': 'manual' })
    expect(levels({ family: 'samsung' }).autostart).toBeUndefined()
    expect(levels({ family: 'google' })['brand-battery']).toBeUndefined()
  })
})

describe('reconcile', () => {
  const at = (hms: string) => new Date(`2026-12-08T${hms}`).getTime()
  it('marca qué alarmas llegaron, cuáles no y cuáles se cancelaron', () => {
    const events = [
      { t: at('10:00:00'), e: 'agendada', d: 'Mateo · Castillo · 10:01:00' },
      { t: at('10:01:01'), e: 'recibida', d: 'Mateo · Castillo · app en segundo plano o cerrada' },
      { t: at('10:02:00'), e: 'agendada', d: 'Sofía · 10:03:00' },
      { t: at('10:04:00'), e: 'agendada', d: 'Pedro · 10:05:00' },
      { t: at('10:04:30'), e: 'cancelada', d: 'Pedro' },
      { t: at('10:20:00'), e: 'agendada', d: 'Ana · 10:21:00' },
    ]
    const r = reconcile(events, at('10:20:30'))
    const by = Object.fromEntries(r.map((x) => [x.label, x.state]))
    expect(by).toEqual({ 'Mateo · Castillo': 'llego', Sofía: 'no-llego', Pedro: 'cancelada', Ana: 'pendiente' })
    expect(r.find((x) => x.label === 'Mateo · Castillo')?.lateSec).toBe(1)
  })

  it('una alarma cancelada por la pausa no se confunde con la nueva que sonó al seguir', () => {
    const events = [
      { t: at('18:09:54'), e: 'agendada', d: 'Seis · Castillo · 18:10:54' },
      { t: at('18:10:04'), e: 'cancelada', d: 'Seis · Castillo' },
      { t: at('18:10:20'), e: 'agendada', d: 'Seis · Castillo · 18:11:10' },
      { t: at('18:11:10'), e: 'recibida', d: 'Seis · Castillo · app en segundo plano o cerrada' },
    ]
    expect(reconcile(events, at('18:13:00')).map((x) => x.state)).toEqual(['llego', 'cancelada'])
  })

  it('si solo sonó una repetición, la alarma principal no llegó', () => {
    const events = [
      { t: at('18:23:43'), e: 'agendada', d: 'Bloqueada · Castillo · 18:24:43' },
      { t: at('18:26:23'), e: 'recibida', d: 'Bloqueada · Castillo · sin confirmar · app en pantalla' },
    ]
    expect(reconcile(events, at('18:27:00'))[0].state).toBe('no-llego')
  })

  it('entiende también la hora en formato de 12 horas', () => {
    const events = [
      { t: at('18:18:39'), e: 'agendada', d: 'VozTras · Castillo · 06:19:39 p. m.' },
      { t: at('18:19:39'), e: 'recibida', d: 'VozTras · Castillo · app en segundo plano o cerrada' },
    ]
    expect(reconcile(events, at('18:21:00'))[0]).toMatchObject({ state: 'llego', lateSec: 0 })
  })
})
