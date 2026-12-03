<script setup lang="ts">
import { computed, ref } from 'vue'
import { meta } from '../core/workspace'
import { controls, scenarios } from '../domain/controls'
import { inspectStale } from '../core/snapshots'
import { useWorkspace, workspace } from '../store'
import type { InputValue, LayoutPlacement, Parameters } from '../core/types'
import FieldInput from '../components/FieldInput.vue'
import ResultPanel from '../components/ResultPanel.vue'
import ScenarioPicker from '../components/ScenarioPicker.vue'
import SectionHead from '../components/SectionHead.vue'

const app = useWorkspace()

const latestRun = computed(() => app.state.runs[0])

function matchingScenarioIndex(parameters: Record<string, InputValue>): number {
  return scenarios.findIndex(scenario => controls.every(field => Number(scenario.values[field.key]) === Number(parameters[field.key])))
}

/** 回到试排页时尽量沿用最近一次演算的板参数，方便在“这张板”上接着排。 */
const initialRun = app.state.runs[0]
const initialIndex = initialRun ? matchingScenarioIndex(initialRun.parameters) : 0
const scenarioIndex = ref(initialIndex >= 0 ? initialIndex : 0)
const scenarioName = ref(initialRun?.scenario ?? scenarios[0].name)
const values = ref<Record<string, InputValue>>({ ...(initialRun?.parameters ?? scenarios[0].values) })
const excluded = ref<string[]>([])
const error = ref('')

const staleInfo = computed(() => (latestRun.value ? inspectStale(latestRun.value, app.state.items) : null))
const isStale = computed(() => Boolean(staleInfo.value?.stale))
const canOperate = computed(() => app.state.role !== 'reader')
/** 旧试排失效后重算前只供回看；访客同样不能操作划线。 */
const interactive = computed(() => canOperate.value && !isStale.value)
const markedIds = computed(() => new Set(app.state.marks.map(mark => mark.itemId)))

function choose(index: number) {
  scenarioIndex.value = index
  scenarioName.value = scenarios[index].name
  values.value = { ...scenarios[index].values }
  error.value = ''
}
function updateValue(key: string, value: InputValue) {
  values.value[key] = value
}
function toggle(id: string) {
  // 已划线件是板上的固定件，重排时必须保留，不允许从输入中剔除
  if (markedIds.value.has(id)) return
  excluded.value = excluded.value.includes(id) ? excluded.value.filter(value => value !== id) : [...excluded.value, id]
}
function selectedIds(): string[] {
  return app.state.items
    .filter(item => !excluded.value.includes(item.id) || markedIds.value.has(item.id))
    .map(item => item.id)
}
function submit() {
  error.value = workspace.run(values.value as Parameters, scenarioName.value, selectedIds())
}
function markItem(placement: LayoutPlacement) {
  if (!interactive.value || !latestRun.value) return
  error.value = workspace.markScribed(placement.itemId, { x: placement.x, y: placement.y, rotated: placement.rotated }, latestRun.value.id)
}
/** 工人解锁：撤除划线后立即按当前板参数重排，让零件回到剩余净空。 */
function unlockItem(itemId: string) {
  if (!canOperate.value) return
  const unlockError = workspace.unlockMark(itemId)
  if (unlockError) {
    error.value = unlockError
    return
  }
  submit()
}
</script>

<template>
  <main>
    <SectionHead :title="meta.modules[2]" hint="选择方案与输入记录，在板面上标记已划线件；规格变更后重排会保留起点与朝向。" />

    <div v-if="isStale && staleInfo" class="stale-banner" role="alert" data-testid="stale-banner">
      <div class="stale-copy">
        <strong>旧试排已失效 · 重算前仅供回看</strong>
        <ul data-testid="stale-changes">
          <li v-for="change in staleInfo.changes" :key="change">{{ change }}</li>
        </ul>
      </div>
      <AppButton primary data-testid="recompute-button" :disabled="!canOperate" @click="submit">按最新规格重排</AppButton>
    </div>

    <div class="work-grid">
      <form class="panel" novalidate @submit.prevent="submit">
        <h2>演算方案</h2><ScenarioPicker :active="scenarioIndex" @choose="choose" />
        <div class="form-grid compact">
          <FieldInput v-for="field in controls" :key="field.key" :field="field" :value="values[field.key] ?? ''"
            @change="updateValue(field.key, $event)" />
        </div>
        <fieldset class="checklist"><legend>输入记录</legend>
          <label v-for="item in app.state.items" :key="item.id"
            :class="{ 'is-marked': markedIds.has(item.id) }">
            <input type="checkbox"
              :checked="!excluded.includes(item.id) || markedIds.has(item.id)"
              :disabled="markedIds.has(item.id)"
              @change="toggle(item.id)" />
            {{ item.name }}
            <span v-if="markedIds.has(item.id)" class="marked-tag" data-testid="marked-tag">已划线</span>
          </label>
        </fieldset>
        <div class="actions">
          <AppButton primary type="submit" data-testid="run-button" :disabled="app.state.role === 'reader'">{{ meta.action }}</AppButton>
          <RouterLink v-if="latestRun" class="app-link" to="/handoff">转到{{ meta.modules[3] }}</RouterLink>
        </div>
        <p v-if="error" class="feedback" role="alert">{{ error }}</p>
        <p v-if="app.state.role === 'reader'" class="role-hint">访客身份仅可查看试排与结论，切换到录入员或复核员可标记划线与重排。</p>
      </form>
      <ResultPanel v-if="latestRun" :result="latestRun.result" :marks="app.state.marks" :interactive="interactive"
        @mark="markItem" @unlock="unlockItem" />
      <section v-else class="panel"><h2>等待演算</h2><p>{{ meta.method }}</p></section>
    </div>
  </main>
</template>

<style scoped>
.stale-banner { display: flex; align-items: center; justify-content: space-between; gap: 18px; flex-wrap: wrap;
  border: 1px solid color-mix(in oklch, var(--warn) 60%, var(--line));
  background: color-mix(in oklch, var(--warn) 9%, var(--panel));
  padding: 16px 20px; margin-bottom: 20px; }
.stale-copy strong { display: block; color: var(--warn); font-size: 16px; margin-bottom: 6px; }
.stale-copy ul { margin: 0; padding-left: 20px; color: var(--fg); font-size: 13.5px; display: grid; gap: 3px; }
.checklist label.is-marked { color: var(--accent); font-weight: 600; }
.marked-tag { font-size: 11px; font-weight: 700; border: 1px solid var(--accent); color: var(--accent); padding: 0 6px; border-radius: 2px; margin-left: 2px; }
.role-hint { margin: 12px 0 0; font-size: 13px; color: var(--muted); }
</style>
