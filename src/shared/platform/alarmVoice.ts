// Voz de la alarma con el celular bloqueado (plugin nativo propio, solo app Android:
// android/app/src/main/java/cl/monaysolutions/turnos/AlarmVoicePlugin.java).

import { registerPlugin } from '@capacitor/core'

export interface VoiceAlarm {
  id: number
  at: number
  text: string
}

interface AlarmVoicePlugin {
  schedule(options: { alarms: VoiceAlarm[] }): Promise<void>
  cancel(options: { ids: number[] }): Promise<void>
  stop(): Promise<void>
}

export const AlarmVoice = registerPlugin<AlarmVoicePlugin>('AlarmVoice')
