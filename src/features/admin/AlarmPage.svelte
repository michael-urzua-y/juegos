<script lang="ts">
  import { testAlarm } from '@/features/alarm'
  import { AlarmSettings, ReliabilityTips } from '@/features/settings'
  import { isNative } from '@/shared/platform/native'
  import Icon from '@/shared/ui/Icon.svelte'

  let { onDiagnose }: { onDiagnose: () => void } = $props()
</script>

<section class="space-y-4">
  <AlarmSettings onTest={testAlarm} />
  <ReliabilityTips />
  {#if isNative}
    <button type="button" class="chip chip-on h-12 w-full gap-2" onclick={onDiagnose}>
      <Icon name="shield" />Revisar mi celular (diagnóstico)
    </button>
  {/if}
</section>
