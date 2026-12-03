<script setup lang="ts">
import { computed, useId } from 'vue'
import type { LayoutPlan, LayoutPlacement, ScribeMark } from '../core/types'
import { mm } from '../domain/nesting'

const props = defineProps<{ plan: LayoutPlan; marks: ScribeMark[] }>()

const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
const hatchId = 'scribe-hatch-' + uid
const blockedHatchId = 'blocked-hatch-' + uid
const boardClipId = 'board-clip-' + uid

const PAD = { left: 52, right: 20, top: 30, bottom: 38 }

const viewBox = computed(() => ({
  width: props.plan.board.width + PAD.left + PAD.right,
  height: props.plan.board.height + PAD.top + PAD.bottom,
}))

/** 让字号在不同板幅下渲染到接近恒定的像素大小。 */
const font = computed(() => Math.max(10, Math.min(42, (viewBox.value.width / 900) * 12)))
const badgeR = computed(() => font.value * 0.78)

function X(x: number) { return PAD.left + x }
function Y(y: number) { return PAD.top + y }

const scribedIds = computed(() => new Set(props.marks.map(mark => mark.itemId)))

const woodPalette = ['oklch(0.78 0.09 62)', 'oklch(0.72 0.10 55)', 'oklch(0.83 0.07 70)', 'oklch(0.68 0.09 48)', 'oklch(0.75 0.11 58)', 'oklch(0.84 0.06 75)', 'oklch(0.70 0.08 50)']
function woodColor(order: number) { return woodPalette[(order - 1) % woodPalette.length] }

function showName(p: LayoutPlacement) {
  return p.width >= p.name.length * font.value * 1.02 && p.height >= font.value * 1.9
}
function showDetail(p: LayoutPlacement) {
  return p.height >= font.value * 2.9 && p.width >= 70
}

const blocked = computed(() => props.plan.blocked)
</script>

<template>
  <svg class="board-svg" data-testid="board" role="img"
    :aria-label="`余板 ${plan.board.width} × ${plan.board.height} 毫米试排板面，${plan.placements.length} 件已入版，${plan.blocked.length} 件划线受阻`"
    :viewBox="`0 0 ${viewBox.width} ${viewBox.height}`" preserveAspectRatio="xMidYMid meet">
    <defs>
      <pattern :id="hatchId" patternUnits="userSpaceOnUse" width="9" height="9" patternTransform="rotate(45)">
        <line class="hatch-line hatch-scribe" x1="0" y1="0" x2="0" y2="9" stroke-width="1.4" opacity="0.55" />
      </pattern>
      <pattern :id="blockedHatchId" patternUnits="userSpaceOnUse" width="9" height="9" patternTransform="rotate(45)">
        <line class="hatch-line hatch-blocked" x1="0" y1="0" x2="0" y2="9" stroke-width="1.4" opacity="0.6" />
      </pattern>
      <clipPath :id="boardClipId">
        <rect :x="X(0)" :y="Y(0)" :width="plan.board.width" :height="plan.board.height" />
      </clipPath>
    </defs>

    <!-- 余板外框 -->
    <rect class="board-base" :x="X(0)" :y="Y(0)" :width="plan.board.width" :height="plan.board.height" rx="2" />

    <!-- 尺寸标注 -->
    <text class="dim-label" :x="X(plan.board.width / 2)" :y="17" text-anchor="middle">余板长 {{ mm(plan.board.width) }} mm</text>
    <text class="dim-label" :x="13" :y="Y(plan.board.height / 2)" text-anchor="middle"
      :transform="`rotate(-90 13 ${Y(plan.board.height / 2)})`">余板宽 {{ mm(plan.board.height) }} mm</text>

    <!-- 修边净尺 -->
    <rect class="trim-line" :x="X(plan.usable.x)" :y="Y(plan.usable.y)" :width="plan.usable.width" :height="plan.usable.height" />
    <text class="trim-label" :x="X(plan.usable.x) + 5" :y="Y(plan.usable.y) - 5">每边修边 {{ plan.board.trim }} mm · 锯缝 {{ plan.board.kerf }} mm</text>

    <!-- 剩余净空 -->
    <g class="free-spaces" aria-hidden="true">
      <rect v-for="(space, index) in plan.freeSpaces" :key="'free-' + index" class="free-space"
        :x="X(space.x)" :y="Y(space.y)" :width="space.width" :height="space.height" />
    </g>

    <!-- 刀路（锯缝中心走刀线，画在零件下层） -->
    <g class="cut-lines" aria-hidden="true">
      <line v-for="cut in plan.cuts" :key="'cut-' + cut.itemId" class="cut-line"
        :data-cut-order="cut.order"
        :x1="X(cut.x1)" :y1="Y(cut.y1)" :x2="X(cut.x2)" :y2="Y(cut.y2)" />
    </g>

    <!-- 已入版零件 -->
    <g v-for="p in plan.placements" :key="p.itemId" class="board-part"
      data-testid="board-part" :data-item-id="p.itemId" :data-order="p.order"
      :data-anchored="p.anchored ? 'true' : 'false'" :data-scribed="scribedIds.has(p.itemId) ? 'true' : 'false'">
      <rect class="part-rect"
        :class="{ 'is-scribed': scribedIds.has(p.itemId), 'is-anchor-plan': p.anchored }"
        :x="X(p.x)" :y="Y(p.y)" :width="p.width" :height="p.height"
        :fill="scribedIds.has(p.itemId) ? `url(#${hatchId})` : woodColor(p.order)" />
      <rect v-if="scribedIds.has(p.itemId)" class="scribe-outline"
        :x="X(p.x)" :y="Y(p.y)" :width="p.width" :height="p.height" />
      <circle :cx="X(p.x) + badgeR + 3" :cy="Y(p.y) + badgeR + 3" :r="badgeR" class="order-badge" />
      <text :x="X(p.x) + badgeR + 3" :y="Y(p.y) + badgeR + 3 + font * 0.34" text-anchor="middle"
        class="order-badge-text" :font-size="font * 0.92">{{ p.order }}</text>
      <text v-if="showName(p)" :x="X(p.x + p.width / 2)" :y="Y(p.y + p.height / 2 - (showDetail(p) ? font * 0.35 : 0))"
        text-anchor="middle" class="part-name" :font-size="font * 0.92">{{ p.name }}</text>
      <text v-if="showName(p) && showDetail(p)" :x="X(p.x + p.width / 2)" :y="Y(p.y + p.height / 2 + font * 0.85)"
        text-anchor="middle" class="part-size" :font-size="font * 0.72">{{ mm(p.width) }}×{{ mm(p.height) }}{{ p.rotated ? ' 转' : '' }}</text>
      <g v-if="scribedIds.has(p.itemId) && p.width >= font * 4" class="scribe-tag">
        <rect :x="X(p.x + p.width - font * 3.5)" :y="Y(p.y) + 3" :width="font * 3.1" :height="font * 1.5" rx="2" class="scribe-tag-bg" />
        <text :x="X(p.x + p.width - font * 1.95)" :y="Y(p.y) + 3 + font * 1.05" text-anchor="middle" class="scribe-tag-text" :font-size="font * 0.78">划线</text>
      </g>
      <title>{{ p.name }} · 第 {{ p.order }} 刀 · 起点 ({{ mm(p.x) }}, {{ mm(p.y) }}) mm · {{ p.rotated ? '旋转 90°' : '保持朝向' }}{{ scribedIds.has(p.itemId) ? ' · 已划线' : '' }}</title>
    </g>

    <!-- 划线受阻件叠在最上层警示（超出板框的部分裁剪在板内，原因见侧栏） -->
    <g v-for="item in blocked" :key="'blocked-' + item.itemId" class="board-blocked"
      :clip-path="`url(#${boardClipId})`" data-testid="blocked-rect" :data-item-id="item.itemId">
      <rect v-if="item.width > 0 && item.height > 0" class="blocked-fill"
        :x="X(item.x)" :y="Y(item.y)" :width="item.width" :height="item.height" />
      <rect v-if="item.width > 0 && item.height > 0" class="blocked-rect"
        :x="X(item.x)" :y="Y(item.y)" :width="item.width" :height="item.height"
        :fill="`url(#${blockedHatchId})`" />
      <rect v-if="item.width > 0 && item.height > 0" class="blocked-outline"
        :x="X(item.x)" :y="Y(item.y)" :width="item.width" :height="item.height" />
      <circle :cx="X(item.x + (item.width || 0) / 2)" :cy="Y(item.y + (item.height || 0) / 2)" :r="badgeR" class="blocked-badge" />
      <text :x="X(item.x + (item.width || 0) / 2)" :y="Y(item.y + (item.height || 0) / 2) + font * 0.34"
        text-anchor="middle" class="blocked-badge-text" :font-size="font">!</text>
      <title>{{ item.name }}：{{ item.reasons.join('；') }}</title>
    </g>
  </svg>
</template>

<style scoped>
.board-svg { display: block; width: 100%; height: auto; }
.hatch-scribe { stroke: var(--accent); }
.hatch-blocked { stroke: var(--warn); }
.board-base { fill: var(--panel-strong); stroke: var(--line); stroke-width: 1.5; }
.dim-label { fill: var(--muted); font: 600 12px var(--code); }
.trim-line { fill: none; stroke: var(--muted); stroke-width: 1.2; stroke-dasharray: 6 4; opacity: .8; }
.trim-label { fill: var(--muted); font: 600 11px var(--code); }
.free-space { fill: color-mix(in oklch, var(--accent-soft), var(--panel) 55%); opacity: .5; stroke: none; }
.cut-line { stroke: var(--accent); stroke-width: 1.4; stroke-dasharray: 7 5; opacity: .6; vector-effect: non-scaling-stroke; }
.part-rect { stroke: oklch(.42 .07 55 / .85); stroke-width: 1.2; }
.part-rect.is-scribed { stroke: var(--accent); stroke-width: 2.4; }
.scribe-outline { fill: none; stroke: var(--accent); stroke-width: 2.4; }
.order-badge { fill: var(--fg); }
.order-badge-text { fill: var(--panel); font-family: var(--code); font-weight: 700; }
.part-name { fill: oklch(.28 .05 55); font-weight: 700; }
.part-size { fill: oklch(.32 .05 55 / .85); font-family: var(--code); }
.scribe-tag-bg { fill: var(--accent); }
.scribe-tag-text { fill: var(--inverse); font-weight: 700; }
.blocked-fill { fill: var(--warn); opacity: .1; }
.blocked-rect { stroke: none; }
.blocked-outline { fill: none; stroke: var(--warn); stroke-width: 2.2; stroke-dasharray: 6 3; }
.blocked-badge { fill: var(--warn); }
.blocked-badge-text { fill: var(--inverse); font-weight: 800; font-family: var(--code); }
.board-part { cursor: default; }
@media (prefers-reduced-motion: no-preference) {
  .board-part .part-rect { transition: filter .15s ease; }
  .board-part:hover .part-rect { filter: brightness(1.06); }
}
</style>
