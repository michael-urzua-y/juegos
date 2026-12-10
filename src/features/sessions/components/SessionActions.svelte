<script lang="ts">
  import { formatMoney } from '@/shared/lib/format'
  import Icon from '@/shared/ui/Icon.svelte'
  import type { Session } from '../model'
  import { finish, pause, refund, resume } from '../store.svelte'
  import AddTimeDialog from './AddTimeDialog.svelte'

  let { s }: { s: Session } = $props()

  // "Terminar" pregunta si se cobra o se devuelve el dinero (p. ej. al niño no le gustó).
  // La devolución no suma en la caja, pero queda registrada como devolución.
  let choosing = $state(false)
  let addingTime = $state(false)

  const button = 'chip h-12 gap-1 text-base'
</script>

{#if choosing}
  <div class="grid grid-cols-3 gap-2">
    <button type="button" class={button} onclick={() => (choosing = false)}>Volver</button>
    <button
      type="button"
      class={[button, 'bg-zinc-900! text-white! dark:bg-white! dark:text-zinc-900!']}
      onclick={() => finish(s.id)}
    >
      <Icon name="check" />Cobrar
    </button>
    <button
      type="button"
      class={[button, 'flex-col gap-0! bg-red-600! leading-tight text-white!']}
      aria-label="Terminar y devolver {formatMoney(s.price)} a {s.name}"
      onclick={() => refund(s.id)}
    >
      Devolver{#if s.price > 0}<span class="text-xs font-bold opacity-90">{formatMoney(s.price)}</span>{/if}
    </button>
  </div>
{:else}
  <div class="grid grid-cols-3 gap-2">
    <button type="button" class={button} onclick={() => (addingTime = true)} aria-label="Agregar tiempo a {s.name}">
      <Icon name="plus" />Tiempo
    </button>

    {#if s.status === 'paused'}
      <button type="button" class={button} onclick={() => resume(s.id)}>
        <Icon name="play" class="size-5 fill-current" />Seguir
      </button>
    {:else if s.status === 'running'}
      <button type="button" class={button} onclick={() => pause(s.id)}><Icon name="pause" />Pausa</button>
    {:else}
      <div></div>
    {/if}

    {#if s.status === 'alarm'}
      <button type="button" class={[button, 'bg-red-600! text-white!']} onclick={() => finish(s.id)}>
        <Icon name="check" />Listo
      </button>
    {:else}
      <button type="button" class={button} onclick={() => (choosing = true)}>
        <Icon name="stop" />Terminar
      </button>
    {/if}
  </div>
{/if}

<AddTimeDialog {s} open={addingTime} onClose={() => (addingTime = false)} />
