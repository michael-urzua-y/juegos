<script lang="ts">
  import { activePlans, type Plan } from '@/features/settings'
  import { formatMoney } from '@/shared/lib/format'
  import Dialog from '@/shared/ui/Dialog.svelte'
  import { toast } from '@/shared/ui/toast.svelte'
  import { displayName, type Session } from '../model'
  import { addTime } from '../store.svelte'

  // Agregar tiempo a un niño que ya está jugando: se elige uno de los tiempos configurados y se
  // suma una vez (minutos y precio; en un grupo, el precio por cada niño). Sin botones de "+1".
  let { s, open, onClose }: { s: Session; open: boolean; onClose: () => void } = $props()

  const plans = $derived(activePlans())
  const count = $derived(s.count || 1)

  function choose(plan: Plan) {
    addTime(s.id, plan)
    toast(`${displayName(s)} +${plan.minutes} min · +${formatMoney(plan.price * count)}`)
    onClose()
  }
</script>

<Dialog {open} title="Agregar tiempo" {onClose}>
  <p class="-mt-2 mb-4 text-sm text-zinc-500">
    {displayName(s)}{count > 1 ? ` · el precio se cobra por cada uno de los ${count} niños` : ''}
  </p>
  <div class="grid grid-cols-2 gap-2">
    {#each plans as plan (plan.minutes)}
      <button type="button" class="chip h-20 flex-col gap-1" onclick={() => choose(plan)}>
        <span class="text-2xl leading-none font-black">+{plan.minutes} min</span>
        {#if plan.price > 0}
          <span class="text-sm font-semibold text-zinc-500">+{formatMoney(plan.price * count)}</span>
        {/if}
      </button>
    {/each}
  </div>
</Dialog>
