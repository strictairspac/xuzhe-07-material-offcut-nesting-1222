import type { Handoff, Item, MarkTombstone, ScribeMark, Snapshot, State } from './types'

function timestamp(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

/** 按 id 合并零件清单，同一零件以 updatedAt 更新的规格为准（最新规格保留）。 */
export function mergeItems(local: Item[], remote: Item[]): Item[] {
  const merged = new Map<string, Item>()
  for (const item of local) merged.set(item.id, item)
  for (const incoming of remote) {
    const existing = merged.get(incoming.id)
    if (!existing || timestamp(incoming.updatedAt) >= timestamp(existing.updatedAt)) {
      merged.set(incoming.id, incoming)
    }
  }
  const order = [...local.map(item => item.id)]
  for (const item of remote) if (!order.includes(item.id)) order.push(item.id)
  return order.map(id => merged.get(id)!).filter(Boolean)
}

/** 按零件 id 合并划线标记，以 updatedAt 较新者为准；解除墓碑新于标记时移除标记。 */
export function mergeMarks(local: ScribeMark[], remote: ScribeMark[], tombstones: MarkTombstone[]): ScribeMark[] {
  const merged = new Map<string, ScribeMark>()
  for (const mark of local) merged.set(mark.itemId, mark)
  for (const incoming of remote) {
    const existing = merged.get(incoming.itemId)
    if (!existing || timestamp(incoming.updatedAt) >= timestamp(existing.updatedAt)) {
      merged.set(incoming.itemId, incoming)
    }
  }
  const tombstoneAt = new Map<string, number>()
  for (const tombstone of tombstones) {
    tombstoneAt.set(tombstone.itemId, Math.max(tombstoneAt.get(tombstone.itemId) ?? 0, tombstone.at))
  }
  return [...merged.values()].filter(mark => (tombstoneAt.get(mark.itemId) ?? 0) <= mark.updatedAt)
}

export function mergeTombstones(local: MarkTombstone[], remote: MarkTombstone[]): MarkTombstone[] {
  const merged = new Map<string, number>()
  for (const tombstone of [...local, ...remote]) {
    merged.set(tombstone.itemId, Math.max(merged.get(tombstone.itemId) ?? 0, tombstone.at))
  }
  return [...merged.entries()].map(([itemId, at]) => ({ itemId, at }))
}

/** 演算快照只增不改，按 id 去重并按时间倒序。 */
export function mergeRuns(local: Snapshot[], remote: Snapshot[]): Snapshot[] {
  const merged = new Map<string, Snapshot>()
  for (const run of [...local, ...remote]) merged.set(run.id, run)
  return [...merged.values()].sort((a, b) => b.at.localeCompare(a.at))
}

/** 交接凭证按 runId 去重，保留较新的签发记录。 */
export function mergeHandoffs(local: Handoff[], remote: Handoff[]): Handoff[] {
  const merged = new Map<string, Handoff>()
  for (const handoff of [...local, ...remote]) {
    const existing = merged.get(handoff.runId)
    if (!existing || handoff.at.localeCompare(existing.at) > 0) merged.set(handoff.runId, handoff)
  }
  return [...merged.values()].sort((a, b) => b.at.localeCompare(a.at))
}

/**
 * 并发保存合并：清单规格与划线标记分别按实体最后写入胜出，
 * 演算/交接按 id 并集，任一侧的新数据都不会被另一侧的整表写覆盖。
 * 同时间戳时以 remote（调用方传入的“另一侧”）为准。
 */
export function mergeStates(local: State, remote: State): State {
  const markTombstones = mergeTombstones(local.markTombstones ?? [], remote.markTombstones ?? [])
  return {
    items: mergeItems(local.items, remote.items),
    runs: mergeRuns(local.runs, remote.runs),
    handoffs: mergeHandoffs(local.handoffs, remote.handoffs),
    role: remote.role ?? local.role,
    marks: mergeMarks(local.marks ?? [], remote.marks ?? [], markTombstones),
    markTombstones,
  }
}
