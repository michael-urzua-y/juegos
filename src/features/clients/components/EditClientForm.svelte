<script lang="ts">
  import type { UserView } from '@/features/auth'
  import { ApiError } from '@/shared/lib/api'

  let { client, onSubmit }: { client: UserView; onSubmit: (username: string, displayName: string) => Promise<void> } =
    $props()

  // Parte con los datos actuales del cliente
  const initial = () => ({ name: client.displayName, user: client.username })
  let displayName = $state(initial().name)
  let username = $state(initial().user)
  let busy = $state(false)
  let error = $state('')

  const changedUser = $derived(username.trim().toLowerCase() !== client.username)
  const changed = $derived(changedUser || displayName.trim() !== client.displayName)

  async function submit(e: SubmitEvent) {
    e.preventDefault()
    if (busy || !changed) return
    busy = true
    error = ''
    try {
      await onSubmit(username.trim().toLowerCase(), displayName.trim())
    } catch (err) {
      error = err instanceof ApiError ? err.message : 'No se pudo guardar.'
    } finally {
      busy = false
    }
  }
</script>

<form class="space-y-3" onsubmit={submit}>
  <label class="block">
    <span class="mb-1 block text-sm font-semibold text-zinc-500">Nombre o negocio</span>
    <input class="field" bind:value={displayName} maxlength="60" required autocomplete="off" />
  </label>
  <label class="block">
    <span class="mb-1 block text-sm font-semibold text-zinc-500">Usuario para ingresar</span>
    <input
      class="field font-mono"
      bind:value={username}
      maxlength="40"
      required
      autocomplete="off"
      autocapitalize="off"
      spellcheck="false"
    />
    <span class="mt-1 block text-xs text-zinc-400">Minúsculas, números, punto, guion o @.</span>
  </label>
  {#if changedUser}
    <p class="rounded-2xl bg-amber-100 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
      Desde ahora el cliente entra con <b class="font-mono">{username.trim().toLowerCase()}</b>. Su clave, sus datos y
      sus pagos se mantienen; avísale del cambio.
    </p>
  {/if}
  {#if error}<p class="rounded-2xl bg-red-500/10 p-3 text-sm font-semibold text-red-600" role="alert">{error}</p>{/if}
  <button
    type="submit"
    class="flex h-14 w-full items-center justify-center rounded-2xl bg-orange-500 text-lg font-black text-white active:scale-[0.98] disabled:opacity-50"
    disabled={busy || !changed || !displayName.trim() || username.trim().length < 3}
  >
    {busy ? 'Guardando…' : 'Guardar cambios'}
  </button>
</form>
