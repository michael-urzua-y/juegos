<script lang="ts">
  import type { UserView } from '@/features/auth'
  import { buildLedger, totalOf, type Ledger } from '@/features/reports'
  import { ApiError } from '@/shared/lib/api'
  import { formatLongDate, formatMoney, plural } from '@/shared/lib/format'
  import { dayKeyToDate } from '@/shared/lib/time'
  import Calendar from '@/shared/ui/Calendar.svelte'
  import Icon from '@/shared/ui/Icon.svelte'
  import { toast } from '@/shared/ui/toast.svelte'
  import { clearClientData, getClientData } from '../api'

  // Caja de un cliente para el administrador: calendario con lo recaudado cada día y la opción de
  // borrar sus registros (por ejemplo, si el cliente lo pide). El usuario no se borra.
  let { client, today }: { client: UserView; today: string } = $props()

  let ledger: Ledger = $state(new Map())
  let loading = $state(true)
  let error = $state('')
  // Parte en el día de hoy; después lo elige el administrador en el calendario
  const startDay = () => today
  let selected = $state(startDay())
  let confirming = $state(false)
  let typed = $state('')
  let busy = $state(false)

  const empty = { total: 0, sessions: 0, kids: 0, minutes: 0, byGame: [], refunds: 0, refunded: 0 }
  const day = $derived(ledger.get(selected) ?? empty)
  const month = $derived(totalOf(ledger, selected.slice(0, 7)))
  const all = $derived(totalOf(ledger))
  const marked = $derived(new Set([...ledger].filter(([, d]) => d.sessions > 0 || d.total > 0).map(([k]) => k)))
  const monthName = $derived.by(() => {
    const m = dayKeyToDate(`${selected.slice(0, 7)}-01`).toLocaleDateString('es-CL', { month: 'long', year: 'numeric' })
    return m.charAt(0).toUpperCase() + m.slice(1)
  })
  const maxAmount = $derived(Math.max(1, ...day.byGame.map((g) => g.amount)))
  const matches = $derived(typed.trim().toLowerCase() === client.username)

  async function load() {
    loading = true
    error = ''
    try {
      const res = await getClientData(client.id)
      ledger = buildLedger(res.data?.sessions, res.data?.archive)
    } catch (e) {
      error = e instanceof ApiError ? e.message : 'No se pudo cargar la caja.'
    } finally {
      loading = false
    }
  }
  void load()

  async function clear(e: SubmitEvent) {
    e.preventDefault()
    if (!matches || busy) return
    busy = true
    try {
      await clearClientData(client.id)
      ledger = new Map()
      confirming = false
      typed = ''
      toast(`Caja de ${client.displayName} borrada`)
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'No se pudo borrar la caja')
    } finally {
      busy = false
    }
  }
</script>

{#if loading}
  <div class="space-y-3">
    <div class="h-28 animate-pulse rounded-3xl bg-zinc-100 dark:bg-zinc-800"></div>
    <div class="h-64 animate-pulse rounded-3xl bg-zinc-100 dark:bg-zinc-800"></div>
  </div>
{:else if error}
  <div class="space-y-3 text-center">
    <p class="font-semibold text-red-600">{error}</p>
    <button type="button" class="chip mx-auto h-10 px-4" onclick={load}>Reintentar</button>
  </div>
{:else}
  <div class="space-y-4">
    <div class="grid grid-cols-2 gap-2">
      <div class="rounded-2xl bg-linear-to-br from-orange-500 to-amber-500 p-3 text-white">
        <p class="text-xs font-bold opacity-90">{monthName}</p>
        <p class="text-2xl font-black tabular-nums">{formatMoney(month.total)}</p>
        <p class="text-xs opacity-90">{plural(month.sessions, 'turno', 'turnos')}</p>
      </div>
      <div class="rounded-2xl bg-zinc-100 p-3 dark:bg-zinc-800">
        <p class="text-xs font-bold text-zinc-500">Total histórico</p>
        <p class="text-2xl font-black tabular-nums">{formatMoney(all.total)}</p>
        <p class="text-xs text-zinc-500">{plural(all.sessions, 'turno', 'turnos')}</p>
      </div>
    </div>

    <Calendar bind:selected max={today} {marked} />

    <div class="rounded-2xl bg-zinc-100 p-4 dark:bg-zinc-800">
      <p class="text-sm font-bold text-zinc-500">{formatLongDate(dayKeyToDate(selected))}</p>
      <p class="text-3xl font-black tabular-nums">{formatMoney(day.total)}</p>
      <p class="text-sm text-zinc-500">
        {plural(day.kids, 'niño', 'niños')} · {plural(day.sessions, 'turno', 'turnos')} · {day.minutes} min
      </p>
      {#if day.refunds}
        <p class="mt-1 text-sm font-semibold text-red-600">
          Devoluciones: {plural(day.refunds, 'niño', 'niños')} · {formatMoney(day.refunded)} (no suman)
        </p>
      {/if}
      {#if day.byGame.length}
        <div class="mt-3 space-y-2">
          {#each day.byGame as g (g.game)}
            <div>
              <div class="flex justify-between text-sm font-semibold">
                <span>{g.game} <span class="text-zinc-400">· {g.count}</span></span>
                <span class="tabular-nums">{formatMoney(g.amount)}</span>
              </div>
              <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-white dark:bg-zinc-700">
                <div class="h-full rounded-full bg-orange-500" style:width="{(g.amount / maxAmount) * 100}%"></div>
              </div>
            </div>
          {/each}
        </div>
      {/if}
    </div>

    <p class="text-xs text-zinc-400">
      Muestra lo que el celular del cliente ya sincronizó. Los niños que siguen jugando se suman al terminar.
    </p>

    {#if !confirming}
      <button
        type="button"
        class="chip h-12 w-full gap-2 bg-red-500/10! text-red-600! dark:text-red-400!"
        disabled={all.sessions === 0 && all.total === 0}
        onclick={() => (confirming = true)}
      >
        <Icon name="trash" class="size-5" />Borrar caja del cliente
      </button>
    {:else}
      <form class="space-y-3 rounded-2xl bg-red-500/10 p-4" onsubmit={clear}>
        <p class="text-sm text-red-700 dark:text-red-300">
          Se borran <b>todos los turnos y la caja</b> de {client.displayName} ({formatMoney(all.total)}), también los
          niños que estén jugando. Su usuario, sus juegos y sus precios se mantienen. Tendrá que volver a iniciar
          sesión.
          <b>No se puede deshacer.</b>
        </p>
        <label class="block">
          <span class="mb-1 block text-sm font-semibold text-zinc-500">
            Escribe <span class="font-mono text-zinc-900 dark:text-zinc-100">{client.username}</span> para confirmar
          </span>
          <input
            class="field font-mono"
            bind:value={typed}
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            aria-label="Usuario para confirmar"
          />
        </label>
        <div class="grid grid-cols-2 gap-2">
          <button type="button" class="chip h-12" onclick={() => ((confirming = false), (typed = ''))}>Cancelar</button>
          <button
            type="submit"
            class="flex h-12 items-center justify-center rounded-2xl bg-red-600 font-black text-white disabled:opacity-40"
            disabled={!matches || busy}
          >
            {busy ? 'Borrando…' : 'Borrar caja'}
          </button>
        </div>
      </form>
    {/if}
  </div>
{/if}
