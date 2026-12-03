<script setup lang="ts">
import type { LayoutPlacement, Result, ScribeMark } from '../core/types'
import PlotPanel from './PlotPanel.vue'
import MetricsStrip from './MetricsStrip.vue'
import LayoutPanel from './LayoutPanel.vue'

defineProps<{ result: Result; marks?: ScribeMark[]; interactive?: boolean }>()
defineEmits<{
  mark: [placement: LayoutPlacement]
  unlock: [itemId: string]
}>()
</script>

<template>
  <div class="result-stack" data-testid="result">
    <section class="panel"><h2>{{ result.headline }}</h2><p>{{ result.summary }}</p><MetricsStrip :metrics="result.metrics" /></section>
    <LayoutPanel v-if="result.layout" :plan="result.layout" :marks="marks ?? []" :interactive="interactive ?? false"
      @mark="$emit('mark', $event)" @unlock="$emit('unlock', $event)" />
    <section class="panel"><PlotPanel :plot="result.plot" />
      <ul class="findings"><li v-for="finding in result.findings" :key="finding.id">
        <div><h3>{{ finding.title }}</h3><p>{{ finding.detail }}</p></div><StatusPill :tone="finding.tone">{{ finding.value }}</StatusPill>
      </li></ul>
    </section>
  </div>
</template>
