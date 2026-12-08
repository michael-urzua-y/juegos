<script lang="ts">
  import { onMount } from 'svelte'
  import { scheduleTestAlarm } from '@/features/alarm'
  import { settings } from '@/features/settings'
  import { formatClock } from '@/shared/lib/format'
  import {
    AlarmCheck,
    AlarmEngine,
    type AlarmEvent,
    type DeviceStatus,
    type PendingAlarm,
    type SettingsTarget,
  } from '@/shared/platform/nativeAlarms'
  import Icon, { type IconName } from '@/shared/ui/Icon.svelte'
  import SectionTitle from '@/shared/ui/SectionTitle.svelte'
  import { toast } from '@/shared/ui/toast.svelte'
  import { brandName, diagnose, reconcile, type Check, type CheckLevel, type TtsStatus } from './model'

  let status = $state<DeviceStatus | null>(null)
  let tts = $state<TtsStatus | null>(null)
  let events = $state<AlarmEvent[]>([])
  let pending = $state<PendingAlarm[]>([])
  let loading = $state(true)
  let error = $state('')
  let testAt = $state(0)
  let now = $state(Date.now())

  const checks = $derived(status ? diagnose(status, tts, settings.voice) : [])
  const problems = $derived(checks.filter((c) => c.level === 'bad' || c.level === 'warn').length)
  const manual = $derived(checks.filter((c) => c.level === 'manual').length)
  const entries = $derived(reconcile(events, now).slice(0, 25))
  const missed = $derived(entries.filter((e) => e.state === 'no-llego').length)
  const nextAlarm = $derived(pending.filter((p) => p.at > now).sort((a, b) => a.at - b.at)[0])
  const testLeft = $derived(Math.max(0, Math.ceil((testAt - now) / 1000)))

  async function refresh() {
    try {
      const [s, log, p] = await Promise.all([AlarmCheck.status(), AlarmCheck.getLog(), AlarmEngine.pending()])
      status = s
      events = log.events
      pending = p.alarms
      error = ''
    } catch {
      error = 'No se pudo revisar el celular.'
    } finally {
      loading = false
    }
  }

  onMount(() => {
    void refresh()
    void AlarmCheck.ttsCheck()
      .then((r) => (tts = r))
      .catch(() => (tts = { ready: false }))
    const tick = setInterval(() => (now = Date.now()), 1000)
    // Al volver de los ajustes del celular, se revisa de nuevo
    const onVisible = () => document.visibilityState === 'visible' && void refresh()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(tick)
      document.removeEventListener('visibilitychange', onVisible)
    }
  })

  async function open(target: SettingsTarget) {
    try {
      await AlarmCheck.open({ target, channel: 'turno-alarma' })
    } catch {
      toast('No se pudo abrir ese ajuste en este celular')
    }
  }

  async function test() {
    try {
      testAt = await scheduleTestAlarm(20, settings.voice)
      void refresh()
      toast('Bloquea el celular ahora y espera 20 segundos')
    } catch (e) {
      toast((e as Error).message || 'No se pudo agendar la prueba')
    }
  }

  async function clearLog() {
    await AlarmCheck.clearLog().catch(() => {})
    void refresh()
  }

  const LEVEL: Record<CheckLevel, { icon: IconName; color: string; text: string }> = {
    ok: { icon: 'check', color: 'bg-emerald-500', text: 'Bien' },
    warn: { icon: 'alert', color: 'bg-amber-500', text: 'Revisar' },
    bad: { icon: 'ban', color: 'bg-red-500', text: 'Corregir' },
    manual: { icon: 'smartphone', color: 'bg-sky-500', text: 'Revisar a mano' },
  }

  const EVENT_TEXT: Record<string, string> = {
    agendada: 'Agendada',
    recibida: 'Llegó',
    voz: 'Voz',
    'voz-error': 'Voz falló',
    'sin-permiso': 'Sin permiso',
    'sin-exacta': 'Sin hora exacta',
    error: 'Error',
    cancelada: 'Cancelada',
    reagendada: 'Reagendada',
  }
  const BAD_EVENTS = new Set(['voz-error', 'sin-permiso', 'sin-exacta', 'error'])

  async function copyReport() {
    if (!status) return
    const lines = [
      `Diagnóstico de alarma · ${new Date().toLocaleString('es-CL')}`,
      `${status.manufacturer} ${status.model} · Android ${status.android} (SDK ${status.sdk})`,
      '',
      ...checks.map((c: Check) => `[${LEVEL[c.level].text}] ${c.title}`),
      '',
      'Últimas alarmas:',
      ...entries.map((e) => `${formatClock(e.due)} ${e.label}: ${e.state}${e.lateSec ? ` (+${e.lateSec}s)` : ''}`),
      '',
      'Registro:',
      ...events.slice(-40).map((e) => `${formatClock(e.t)} ${e.e} ${e.d ?? ''}`),
    ]
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      toast('Diagnóstico copiado: pégalo en WhatsApp')
    } catch {
      toast('No se pudo copiar')
    }
  }
</script>

<section class="space-y-5">
  {#if loading}
    <div class="card h-32 animate-pulse"></div>
  {:else if error || !status}
    <div class="card space-y-3 text-center">
      <p class="font-semibold text-red-600">{error || 'Sin datos'}</p>
      <button type="button" class="chip mx-auto h-10 px-4" onclick={refresh}>Reintentar</button>
    </div>
  {:else}
    <div
      class={[
        'card text-white ring-0!',
        problems || missed
          ? 'bg-linear-to-br from-red-500 to-orange-500'
          : 'bg-linear-to-br from-emerald-500 to-teal-500',
      ]}
    >
      <p class="text-sm font-bold opacity-90">{status.manufacturer} {status.model} · Android {status.android}</p>
      <p class="mt-1 text-2xl font-black">
        {#if problems}{problems} {problems === 1 ? 'cosa' : 'cosas'} por corregir{:else if missed}Hubo alarmas que no
          llegaron{:else}La alarma está lista{/if}
      </p>
      <p class="mt-1 text-sm opacity-90">
        {#if manual}Además revisa {manual} ajuste{manual === 1 ? '' : 's'} de {brandName(status.family)} a mano.{/if}
        {#if nextAlarm}Próxima alarma: {formatClock(nextAlarm.at)} ({nextAlarm.label}).{/if}
      </p>
    </div>

    <div>
      <SectionTitle class="mb-2 px-1">Revisión del celular</SectionTitle>
      <ul class="card divide-y divide-zinc-100 p-0! dark:divide-zinc-800">
        {#each checks as c (c.id)}
          <li class="flex items-start gap-3 p-4">
            <span class={['grid size-8 shrink-0 place-items-center rounded-full text-white', LEVEL[c.level].color]}>
              <Icon name={LEVEL[c.level].icon} class="size-4" />
            </span>
            <div class="min-w-0 flex-1">
              <p class="font-bold">{c.title}</p>
              <p class="text-sm text-zinc-500">{c.detail}</p>
            </div>
            {#if c.action && c.level !== 'ok'}
              <button
                type="button"
                class="chip h-9 shrink-0 px-3 text-sm"
                onclick={() => c.action && open(c.action.target)}
              >
                {c.action.label}
              </button>
            {/if}
          </li>
        {/each}
      </ul>
    </div>

    <div class="card space-y-3">
      <SectionTitle class="mb-0">Probar con el celular bloqueado</SectionTitle>
      <p class="text-sm text-zinc-500">
        Agenda una alarma real en 20 segundos. Bloquea el celular apenas la agendes y espera: debe sonar{settings.voice
          ? ' y decir "Prueba de alarma"'
          : ''}. Prueba también cerrando la app desde Recientes.
      </p>
      {#if testLeft > 0}
        <p
          class="rounded-2xl bg-orange-100 p-3 text-center font-bold text-orange-800 dark:bg-orange-950 dark:text-orange-300"
        >
          Bloquea el celular · suena en {testLeft} s
        </p>
      {:else}
        <button type="button" class="chip chip-on h-12 w-full gap-2" onclick={test}>
          <Icon name="bell" />Probar alarma en 20 segundos
        </button>
      {/if}
    </div>

    <div>
      <div class="mb-2 flex items-center justify-between px-1">
        <SectionTitle class="mb-0">Últimas alarmas</SectionTitle>
        <button type="button" class="text-sm font-semibold text-zinc-400" onclick={clearLog}>Borrar registro</button>
      </div>
      {#if entries.length}
        <ul class="card divide-y divide-zinc-100 p-0! dark:divide-zinc-800">
          {#each entries as e (e.event.t + e.label)}
            <li class="flex items-center gap-3 px-4 py-3 text-sm">
              <span class="w-16 shrink-0 font-semibold text-zinc-400 tabular-nums">{formatClock(e.due)}</span>
              <span class="min-w-0 flex-1 truncate font-semibold">{e.label}</span>
              {#if e.state === 'llego'}
                <span class="shrink-0 font-bold text-emerald-600"
                  >Sonó{e.lateSec && e.lateSec > 5 ? ` +${e.lateSec}s` : ''}</span
                >
              {:else if e.state === 'no-llego'}
                <span class="shrink-0 font-bold text-red-600">No llegó a tiempo</span>
              {:else if e.state === 'cancelada'}
                <span class="shrink-0 text-zinc-400">Cancelada</span>
              {:else}
                <span class="shrink-0 text-sky-600">Pendiente</span>
              {/if}
            </li>
          {/each}
        </ul>
        {#if missed}
          <p class="mt-2 px-1 text-sm text-red-600">
            "No llegó a tiempo" = Android no entregó la alarma a su hora. Casi siempre es el ahorro de batería o el
            inicio automático de la marca: revisa los puntos de arriba.
          </p>
        {/if}
      {:else}
        <p class="card text-center text-sm text-zinc-400">Aún no hay alarmas registradas.</p>
      {/if}
    </div>

    <details class="card">
      <summary class="cursor-pointer font-bold">Registro detallado</summary>
      <ul class="mt-3 space-y-1 text-xs">
        {#each [...events].reverse().slice(0, 60) as e (e.t + e.e + (e.d ?? ''))}
          <li class={['flex gap-2', BAD_EVENTS.has(e.e) && 'text-red-600']}>
            <span class="shrink-0 text-zinc-400 tabular-nums">{formatClock(e.t)}</span>
            <span class="shrink-0 font-bold">{EVENT_TEXT[e.e] ?? e.e}</span>
            <span class="min-w-0 break-words text-zinc-500">{e.d ?? ''}</span>
          </li>
        {/each}
      </ul>
    </details>

    <button type="button" class="chip h-12 w-full gap-2" onclick={copyReport}>
      <Icon name="copy" />Copiar diagnóstico para enviarlo
    </button>
  {/if}
</section>
