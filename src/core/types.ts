export type InputValue = string | number
export type Field = { key: string; label: string; type: 'number' | 'text' | 'select'; unit?: string; min?: number; max?: number; step?: number; options?: string[] }
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string; updatedAt?: number }
export type Scenario = { name: string; description: string; values: Record<string, InputValue> }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack' }
export type Parameters = Record<string, InputValue>

/** 板上已划线件的固定标记：重排时保留起点与朝向。 */
export type ScribeMark = {
  itemId: string
  /** 划线起点（板坐标，mm，原点为余板左上角） */
  x: number
  y: number
  /** 划线时的朝向：false 为清单给定长宽方向，true 为旋转 90° */
  rotated: boolean
  /** 划线所依据的试排演算 id */
  runId: string
  at: string
  /** 并发合并用的最后写入时间戳 */
  updatedAt: number
}

/** 划线解除墓碑，防止并发保存时旧标记被合并回来。 */
export type MarkTombstone = { itemId: string; at: number }

export type LayoutRect = { x: number; y: number; width: number; height: number }

/** 一刀：锯缝中心走刀线，贯穿当下板块 section。 */
export type LayoutCut = {
  order: number
  itemId: string
  /** 走刀线延伸方向：x 轴沿板长，y 轴沿板宽 */
  axis: 'x' | 'y'
  direction: string
  x1: number
  y1: number
  x2: number
  y2: number
  /** 走刀长度 mm */
  length: number
  /** 预留锯缝 mm */
  kerf: number
  /** 这一刀贯穿的当下板块 */
  section: LayoutRect
}

export type LayoutPlacement = {
  itemId: string
  name: string
  /** 零件占位矩形（板坐标） */
  x: number
  y: number
  width: number
  height: number
  rotated: boolean
  /** 下刀顺序，从 1 开始 */
  order: number
  /** 是否为划线保留件 */
  anchored: boolean
  /** 分配该零件的当下板块 */
  parent: LayoutRect
  cut: LayoutCut
}

/** 划线件在新规格下切不开的原因。 */
export type BlockedScribe = {
  itemId: string
  name: string
  x: number
  y: number
  width: number
  height: number
  rotated: boolean
  reasons: string[]
  codes: string[]
}

export type UnplacedPart = { itemId: string; name: string; width: number; height: number; reason: string }

export type LayoutPlan = {
  board: { width: number; height: number; trim: number; kerf: number }
  /** 去四边修边后的净尺矩形 */
  usable: LayoutRect
  placements: LayoutPlacement[]
  cuts: LayoutCut[]
  blocked: BlockedScribe[]
  unplaced: UnplacedPart[]
  /** 排版结束后剩下的净空矩形 */
  freeSpaces: LayoutRect[]
}

export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot; layout?: LayoutPlan }
export type Role = 'operator' | 'reviewer' | 'reader'

/** 演算时引用的零件规格快照，用于判断旧试排是否因规格变更而失效。 */
export type ItemSpecRef = { id: string; name: string; width: number; height: number; grain: string }

export type Snapshot = {
  id: string
  at: string
  scenario: string
  parameters: Parameters
  inputs: string[]
  result: Result
  /** 本次演算勾选的零件 id */
  itemIds?: string[]
  /** 本次演算使用的规格 */
  itemRefs?: ItemSpecRef[]
  /** 规格签名，并发/失效判断用 */
  specSignature?: string
}
export type Handoff = { runId: string; at: string; note: string }
export type State = {
  items: Item[]
  runs: Snapshot[]
  handoffs: Handoff[]
  role: Role
  /** 板上已划线标记 */
  marks: ScribeMark[]
  /** 划线解除墓碑 */
  markTombstones: MarkTombstone[]
}
