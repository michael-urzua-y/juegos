<script lang="ts">
  import { activePlans, settings } from '@/features/settings'
  import { LIMITS } from '@/shared/config'
  import { clock } from '@/shared/lib/clock.svelte'
  import { formatMoney } from '@/shared/lib/format'
  import { startOfDay } from '@/shared/lib/time'
  import { isNative } from '@/shared/platform/native'
  import { requestNotificationPermission } from '@/shared/platform/notifications.svelte'
  import Icon from '@/shared/ui/Icon.svelte'
  import { toast } from '@/shared/ui/toast.svelte'
  import { clearRepeated, draft, repeatedKidId } from '../draft.svelte'
  import { displayName } from '../model'
  import { sessions, startSession } from '../store.svelte'

  let input: HTMLInputElement | undefined = $state()

  const plans = $derived(activePlans())
  const plan = $derived(plans.find((p) => p.minutes === draft.planMinutes) ?? plans[0])
  const canStart = $derived(draft.name.trim().length > 0 && !!plan)

  // Siempre hay un juego y un tiempo elegidos: por defecto el primero de cada lista
  // (también si el elegido se borró de los ajustes).
  $effect(() => {
    if (settings.games.length && !settings.games.includes(draft.game)) draft.game = settings.games[0]
    if (plans.length && !plans.some((p) => p.minutes === draft.planMinutes)) draft.planMinutes = plans[0].minutes
  })

  // Nombres de hoy para autocompletar (un niño suele repetir).
  const todayStart = $derived(startOfDay(clock.now))
  const recentNames = $derived([...new Set(sessions.filter((s) => s.startedAt >= todayStart).map((s) => s.name))])

  function submit(e: SubmitEvent) {
    e.preventDefault()
    const kidId = repeatedKidId()
    const count = draft.count
    if (!plan || !startSession({ name: draft.name, note: draft.note, game: draft.game, plan, kidId, count })) {
      input?.focus()
      return
    }
    // En Android lo pide la app al entrar (y lo espera antes de agendar la alarma)
    if (!isNative) void requestNotificationPermission()
    toast(
      `${displayName({ name: draft.name.trim(), note: draft.note.trim(), count })} ${count > 1 ? 'empezaron' : 'empezó'} · ${plan.minutes} min`,
    )
    draft.name = ''
    draft.note = ''
    draft.count = 1
    clearRepeated()
    input?.blur()
  }
</script>

<form class="card space-y-4" onsubmit={submit}>
  <input
    bind:this={input}
    bind:value={draft.name}
    class="field h-14 text-xl"
    placeholder="Nombre del niño"
    maxlength={LIMITS.nameMaxLength}
    autocomplete="off"
    autocapitalize="words"
    enterkeyhint="go"
    list="recent-names"
    aria-label="Nombre del niño"
  />
  <input
    bind:value={draft.note}
    class="field -mt-2"
    placeholder="Nota (opcional): polera roja…"
    maxlength={LIMITS.noteMaxLength}
    autocomplete="off"
    enterkeyhint="go"
    aria-label="Nota para identificar al niño"
  />
  <datalist id="recent-names">
    {#each recentNames as n (n)}<option value={n}></option>{/each}
  </datalist>

  {#if settings.games.length}
    <div class="flex flex-wrap gap-2" role="group" aria-label="Juego">
      {#each settings.games as g (g)}
        <button
          type="button"
          class={['chip h-10 px-4 text-sm', draft.game === g && 'chip-on']}
          aria-pressed={draft.game === g}
          onclick={() => (draft.game = g)}
        >
          {g}
        </button>
      {/each}
    </div>
  {/if}

  <div class="grid grid-cols-4 gap-2" role="group" aria-label="Tiempo">
    {#each plans as p (p.minutes)}
      <button
        type="button"
        class={['chip h-16 flex-col', plan?.minutes === p.minutes && 'chip-on']}
        aria-pressed={plan?.minutes === p.minutes}
        onclick={() => (draft.planMinutes = p.minutes)}
      >
        <span class="text-xl leading-none">{p.minutes}<span class="text-sm">′</span></span>
        {#if p.price > 0}
          <span class="mt-1 text-[11px] font-semibold opacity-75">{formatMoney(p.price)}</span>
        {/if}
      </button>
    {/each}
  </div>

  <!-- Grupo: varios niños que suben juntos con un solo turno (el precio se multiplica) -->
  <div class="flex items-center justify-between gap-3 rounded-2xl bg-zinc-100 px-3 py-2 dark:bg-zinc-800">
    <span class="text-sm font-bold">
      Niños
      <span class="block text-xs font-semibold text-zinc-500">
        {draft.count > 1 ? `Grupo de ${draft.count}, incluido el nombrado` : 'Uno solo'}
      </span>
    </span>
    <div class="flex items-center gap-2">
      <button
        type="button"
        class="chip size-11 text-xl"
        aria-label="Un niño menos"
        disabled={draft.count <= 1}
        onclick={() => (draft.count = Math.max(1, draft.count - 1))}
      >
        −
      </button>
      <span class="w-8 text-center text-2xl font-black tabular-nums" aria-live="polite">{draft.count}</span>
      <button
        type="button"
        class="chip size-11 text-xl"
        aria-label="Un niño más"
        disabled={draft.count >= LIMITS.groupMax}
        onclick={() => (draft.count = Math.min(LIMITS.groupMax, draft.count + 1))}
      >
        +
      </button>
    </div>
  </div>

  <button
    type="submit"
    class="flex h-16 w-full items-center justify-center gap-2 rounded-2xl bg-orange-500 text-xl font-black text-white shadow-lg shadow-orange-500/30 transition active:scale-[0.98] disabled:opacity-40 disabled:shadow-none"
    disabled={!canStart}
  >
    <Icon name="play" class="size-6 fill-current" />
    Iniciar{#if plan}&nbsp;· {plan.minutes} min{#if plan.price > 0}&nbsp;· {formatMoney(
          plan.price * draft.count,
        )}{/if}{/if}
  </button>
</form>
