// Plugins nativos propios de la app Android (android/app/src/main/java/cl/monaysolutions/turnos):
// - AlarmEngine: alarmas tipo reloj (setAlarmClock) que publican el aviso y lo dicen en voz alta.
// - AlarmCheck: diagnóstico de lo que puede impedir que la alarma suene y atajos a cada ajuste.

import { registerPlugin } from '@capacitor/core'

export interface EngineAlarm {
  id: number
  at: number
  kind: 'end' | 'warn'
  title: string
  body: string
  /** Texto largo de la notificación. */
  text: string
  /** Lo que se dice en voz alta (vacío = sin voz). */
  speech: string
  /** Para el registro: a quién corresponde la alarma. */
  label: string
  /** Firma: si no cambió, no se reagenda. */
  sig: string
}

export interface PendingAlarm {
  id: number
  at: number
  sig: string
  kind: string
  label: string
}

interface AlarmEnginePlugin {
  schedule(options: { alarms: EngineAlarm[] }): Promise<{ exact: boolean }>
  cancel(options: { ids: number[] }): Promise<void>
  pending(): Promise<{ alarms: PendingAlarm[] }>
  /** Quita los avisos mostrados y calla la voz. */
  dismiss(): Promise<void>
}

/** Motor de alarmas nativo (setAlarmClock): aviso, constancia y voz con el celular bloqueado. */
export const AlarmEngine = registerPlugin<AlarmEnginePlugin>('AlarmEngine')

export interface ChannelStatus {
  id: string
  exists: boolean
  importance?: number
  sound?: boolean
  vibration?: boolean
}

export interface DeviceStatus {
  manufacturer: string
  brand: string
  model: string
  android: string
  sdk: number
  xiaomi: boolean
  /** xiaomi, samsung, huawei, oneplus, oppo, vivo, motorola, asus, google u otro. */
  family: string
  notificationsEnabled: boolean
  channels: ChannelStatus[]
  /** 1 = sin "No molestar". */
  interruptionFilter: number
  exactAlarms: boolean
  ignoringBatteryOptimizations: boolean
  powerSaveMode: boolean
  backgroundRestricted?: boolean
  /** 10 activa … 45 restringida. */
  standbyBucket?: number
  /** 0 silencio, 1 vibrar, 2 normal. */
  ringerMode: number
  volAlarm: number
  volNotification: number
  volRing: number
  volMusic: number
  /** 1 sí, 0 no, -1 no se puede saber. Solo Xiaomi. */
  xiaomiAutostart?: number
}

export interface AlarmEvent {
  /** Hora (ms). */
  t: number
  /** agendada, recibida, voz, voz-error, sin-permiso, error, prueba… */
  e: string
  d?: string
}

export type SettingsTarget =
  'notifications' | 'channel' | 'battery' | 'battery-request' | 'autostart' | 'exact' | 'tts' | 'app'

interface AlarmCheckPlugin {
  status(): Promise<DeviceStatus>
  ttsCheck(): Promise<{ ready: boolean; spanish?: boolean; engine?: string }>
  open(options: { target: SettingsTarget; channel?: string }): Promise<void>
  log(options: { event: string; detail?: string }): Promise<void>
  getLog(): Promise<{ events: AlarmEvent[] }>
  clearLog(): Promise<void>
}

export const AlarmCheck = registerPlugin<AlarmCheckPlugin>('AlarmCheck')

/** Anota en el registro de alarmas (nunca falla). */
export const logAlarm = (event: string, detail?: string) => void AlarmCheck.log({ event, detail }).catch(() => {})
