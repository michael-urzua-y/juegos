<script lang="ts">
  import { settings } from '@/features/settings'
  import { formatMoney } from '@/shared/lib/format'
  import Icon from '@/shared/ui/Icon.svelte'
  import type { Session } from '../model'
  import { extend, finish, pause, refund, resume } from '../store.svelte'

  let { s }: { s: Session } = $props()

  // "Terminar" pregunta si se cobra o se devuelve el dinero (p. ej. al niño no le gustó).
  // La devolución no suma en la caja, pero queda registrada como devolución.
  let choosing = $state(false)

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
    <button
      type="button"
      class={button}
      onclick={() => extend(s.id)}
      aria-label="Agregar {settings.extendMinutes} minutos a {s.name}"
    >
      <Icon name="plus" />{settings.extendMinutes} min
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
