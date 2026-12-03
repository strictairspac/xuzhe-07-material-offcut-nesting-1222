<script setup lang="ts">
import { computed } from 'vue'
import type { LayoutPlacement, LayoutPlan, ScribeMark } from '../core/types'
import { mm } from '../domain/nesting'
import BoardPlan from './BoardPlan.vue'

const props = defineProps<{ plan: LayoutPlan; marks: ScribeMark[]; interactive: boolean }>()
const emit = defineEmits<{
  mark: [placement: LayoutPlacement]
  unlock: [itemId: string]
}>()

const scribedIds = computed(() => new Set(props.marks.map(mark => mark.itemId)))
const placementById = computed(() => new Map(props.plan.placements.map(p => [p.itemId, p])))
const nameById = computed(() => {
  const map = new Map<string, string>()
  for (const p of props.plan.placements) map.set(p.itemId, p.name)
  for (const b of props.plan.blocked) map.set(b.itemId, b.name)
  for (const u of props.plan.unplaced) map.set(u.itemId, u.name)
  return map
})
function nameOf(itemId: string) { return nameById.value.get(itemId) ?? itemId }
function placementOf(itemId: string) { return placementById.value.get(itemId) }
function isScribed(itemId: string) { return scribedIds.value.has(itemId) }
function onMark(itemId: string) {
  const placement = placementOf(itemId)
  if (placement) emit('mark', placement)
}
</script>

<template>
  <section class="panel layout-panel" data-testid="layout-panel" aria-labelledby="layout-heading">
    <header class="layout-head">
      <div>
        <h2 id="layout-heading">板面试排 · 下刀顺序</h2>
        <p>按面积从大到小首件排版，刀路贯穿当下板块并预留 {{ plan.board.kerf }} mm 锯缝；已划线件锁定起点与朝向，其余件使用剩余净空。</p>
      </div>
      <ul class="layout-legend" aria-label="图例">
        <li><span class="swatch swatch-part" />待裁零件</li>
        <li><span class="swatch swatch-scribe" />已划线保留</li>
        <li><span class="swatch swatch-blocked" />划线切不开</li>
        <li><span class="swatch swatch-cut" />下刀线</li>
        <li><span class="swatch swatch-free" />剩余净空</li>
      </ul>
    </header>

    <BoardPlan :plan="plan" :marks="marks" />

    <div class="layout-grid">
      <div class="cut-col">
        <h3 class="cut-heading">下刀顺序 <span class="count-badge" data-testid="cut-count">{{ plan.cuts.length }} 刀</span></h3>
        <ol class="cut-order" data-testid="cut-order">
          <li v-for="cut in plan.cuts" :key="cut.itemId" class="cut-row"
            :data-testid="'cut-row'" :data-order="cut.order" :data-item-id="cut.itemId">
            <span class="cut-no" aria-hidden="true">{{ cut.order }}</span>
            <div class="cut-body">
              <div class="cut-title-line">
                <strong>{{ nameOf(cut.itemId) }}</strong>
                <StatusPill :tone="isScribed(cut.itemId) ? 'good' : 'neutral'">
                  {{ isScribed(cut.itemId) ? '已划线 · 保留起点朝向' : (placementOf(cut.itemId)?.rotated ? '旋转 90°' : '保持朝向') }}
                </StatusPill>
              </div>
              <p class="cut-meta">
                <span class="meta-line">起点 ({{ mm(placementOf(cut.itemId)?.x ?? 0) }}, {{ mm(placementOf(cut.itemId)?.y ?? 0) }}) mm ·
                  {{ mm(placementOf(cut.itemId)?.width ?? 0) }}×{{ mm(placementOf(cut.itemId)?.height ?? 0) }} mm ·
                  {{ placementOf(cut.itemId)?.rotated ? '旋转 90°' : '保持朝向' }}</span>
                <span class="meta-line">{{ cut.direction }} · 刀长 {{ mm(cut.length) }} mm ·
                  贯穿当下板块 {{ mm(cut.section.width) }}×{{ mm(cut.section.height) }} mm · 锯缝 {{ cut.kerf }} mm</span>
              </p>
            </div>
            <div class="cut-actions">
              <button v-if="isScribed(cut.itemId)" type="button" class="scribe-btn unlock"
                data-testid="unlock-scribe" :data-item-id="cut.itemId" :disabled="!interactive"
                :title="interactive ? '撤除该件的划线锁定，回到普通待裁集合' : '旧试排仅供回看'">
                解除划线
              </button>
              <button v-else type="button" class="scribe-btn mark"
                data-testid="mark-scribe" :data-item-id="cut.itemId" :disabled="!interactive"
                @click="onMark(cut.itemId)">
                标记已划线
              </button>
            </div>
          </li>
        </ol>
        <p v-if="!plan.cuts.length" class="empty">本次演算没有可下刀的零件。</p>
      </div>

      <aside class="layout-side">
        <div v-if="plan.blocked.length" class="side-box blocked-box" data-testid="blocked-panel" role="alert">
          <h3>划线件切不开 <span class="count-badge warn">{{ plan.blocked.length }}</span></h3>
          <article v-for="item in plan.blocked" :key="item.itemId" class="blocked-card"
            data-testid="blocked-card" :data-item-id="item.itemId">
            <div class="blocked-title-line">
              <strong>{{ item.name }}</strong>
              <StatusPill tone="warn">待工人解锁</StatusPill>
            </div>
            <p class="blocked-coords">原划线起点 ({{ mm(item.x) }}, {{ mm(item.y) }}) · 新规格 {{ mm(item.width) }}×{{ mm(item.height) }} mm{{ item.rotated ? ' · 旋转 90°' : ' · 保持朝向' }}</p>
            <ul class="reason-list" data-testid="blocked-reasons">
              <li v-for="reason in item.reasons" :key="reason">{{ reason }}</li>
            </ul>
            <button type="button" class="scribe-btn unlock-blocked" data-testid="unlock-blocked"
              :data-item-id="item.itemId" :disabled="!interactive" @click="emit('unlock', item.itemId)">
              工人解锁
            </button>
          </article>
        </div>

        <div v-if="plan.unplaced.length" class="side-box unplaced-box" data-testid="unplaced-panel">
          <h3>未入版零件 <span class="count-badge">{{ plan.unplaced.length }}</span></h3>
          <ul class="unplaced-list">
            <li v-for="item in plan.unplaced" :key="item.itemId" :data-item-id="item.itemId">
              <strong>{{ item.name }}</strong>
              <span>{{ mm(item.width) }}×{{ mm(item.height) }} mm · {{ item.reason }}</span>
            </li>
          </ul>
        </div>

        <div class="side-box marks-box" data-testid="marks-summary">
          <h3>板上划线标记 <span class="count-badge">{{ marks.length }}</span></h3>
          <ul v-if="marks.length" class="marks-list">
            <li v-for="mark in marks" :key="mark.itemId" :data-item-id="mark.itemId">
              <strong>{{ nameOf(mark.itemId) }}</strong>
              <span>起点 ({{ mm(mark.x) }}, {{ mm(mark.y) }}) · {{ mark.rotated ? '旋转 90°' : '保持朝向' }}</span>
            </li>
          </ul>
          <p v-else class="marks-hint">
            板上还没有划线标记。试排后在刀序中把已经照线划好的零件点为「标记已划线」；
            清单改尺寸或纹向后重新试排，这些件会原样保留起点与朝向，其余件用剩下的净空。
          </p>
        </div>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.layout-panel { display: grid; gap: 16px; }
.layout-head { display: flex; justify-content: space-between; gap: 18px; align-items: flex-start; flex-wrap: wrap; }
.layout-head h2 { margin-bottom: 6px; }
.layout-head p { margin-bottom: 0; max-width: 62ch; font-size: 13.5px; }
.layout-legend { display: flex; flex-wrap: wrap; gap: 8px 14px; list-style: none; margin: 4px 0 0; padding: 0; font-size: 12px; color: var(--muted); }
.layout-legend li { display: inline-flex; align-items: center; gap: 6px; }
.swatch { width: 14px; height: 14px; border: 1px solid var(--line); display: inline-block; border-radius: 2px; }
.swatch-part { background: oklch(0.75 0.09 58); }
.swatch-scribe { background: repeating-linear-gradient(45deg, var(--accent) 0 2px, var(--accent-soft) 2px 5px); border-color: var(--accent); }
.swatch-blocked { background: repeating-linear-gradient(45deg, var(--warn) 0 2px, color-mix(in oklch, var(--warn) 14%, var(--panel)) 2px 5px); border-color: var(--warn); }
.swatch-cut { height: 0; border: 0; border-top: 2px dashed var(--accent); width: 18px; }
.swatch-free { background: color-mix(in oklch, var(--accent-soft), var(--panel) 55%); }
.layout-grid { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(260px, .85fr); gap: 18px; align-items: start; }
.cut-heading { display: flex; align-items: center; gap: 9px; font-size: 16px; margin: 0 0 10px; }
.count-badge { font: 600 12px var(--code); background: var(--panel-strong); border: 1px solid var(--line); color: var(--fg); padding: 2px 8px; border-radius: 999px; }
.count-badge.warn { background: color-mix(in oklch, var(--warn) 16%, var(--panel)); border-color: var(--warn); color: var(--warn); }
.cut-order { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.cut-row { display: grid; grid-template-columns: 34px minmax(0, 1fr) auto; gap: 10px; align-items: center; border: 1px solid var(--line); background: var(--bg); padding: 10px 12px; }
.cut-row[data-order] { scroll-margin-top: 20px; }
.cut-no { width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; background: var(--fg); color: var(--panel); font: 700 14px var(--code); }
.cut-title-line { display: flex; align-items: center; gap: 9px; flex-wrap: wrap; }
.cut-title-line strong { font-size: 14.5px; }
.cut-meta { margin: 4px 0 0; font-size: 12.5px; color: var(--muted); font-variant-numeric: tabular-nums; line-height: 1.55; display: grid; gap: 1px; }
.meta-line { display: block; }
.cut-actions { display: flex; justify-content: flex-end; }
.scribe-btn { min-height: 34px; padding: 6px 12px; font-size: 12.5px; font-weight: 600; border-radius: 3px; border: 1px solid var(--accent); white-space: nowrap; background: var(--panel); color: var(--accent); }
.scribe-btn.mark:hover:enabled { background: var(--accent-soft); }
.scribe-btn.unlock { border-color: var(--warn); color: var(--warn); background: var(--panel); }
.scribe-btn.unlock:hover:enabled, .scribe-btn.unlock-blocked:hover:enabled { background: color-mix(in oklch, var(--warn) 12%, var(--panel)); }
.scribe-btn.unlock-blocked { background: var(--warn); color: var(--inverse); border-color: var(--warn); width: 100%; min-height: 38px; font-size: 14px; }
.scribe-btn:disabled { opacity: .5; cursor: not-allowed; }
.layout-side { display: grid; gap: 14px; }
.side-box { border: 1px solid var(--line); background: var(--bg); padding: 14px; }
.side-box h3 { display: flex; align-items: center; gap: 8px; font-size: 15px; margin-bottom: 10px; }
.blocked-box { border-color: color-mix(in oklch, var(--warn) 55%, var(--line)); background: color-mix(in oklch, var(--warn) 7%, var(--bg)); }
.blocked-card { border-top: 1px dashed color-mix(in oklch, var(--warn) 45%, var(--line)); padding: 12px 0; display: grid; gap: 8px; }
.blocked-card:first-of-type { border-top: 0; padding-top: 0; }
.blocked-title-line { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.blocked-coords { margin: 0; font-size: 12.5px; color: var(--muted); font-variant-numeric: tabular-nums; }
.reason-list { margin: 0; padding-left: 18px; display: grid; gap: 4px; color: var(--warn); font-size: 13px; line-height: 1.55; }
.unplaced-list, .marks-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.unplaced-list li, .marks-list li { display: grid; gap: 2px; font-size: 13px; border-bottom: 1px solid var(--line); padding-bottom: 8px; }
.unplaced-list li:last-child, .marks-list li:last-child { border-bottom: 0; padding-bottom: 0; }
.unplaced-list span, .marks-list span { color: var(--muted); font-size: 12.5px; font-variant-numeric: tabular-nums; }
.marks-hint { margin: 0; font-size: 13px; color: var(--muted); line-height: 1.65; }
@media (max-width: 1080px) { .layout-grid { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 640px) {
  .cut-row { grid-template-columns: 30px minmax(0, 1fr); }
  .cut-actions { grid-column: 1 / -1; justify-content: stretch; }
  .cut-actions .scribe-btn { width: 100%; }
}
</style>
