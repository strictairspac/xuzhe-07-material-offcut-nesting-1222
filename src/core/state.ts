import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { readState, writeState, STORAGE_KEY } from './storage'
import { mergeStates } from './merge'
import { createSnapshot } from './snapshots'
import { validateFields } from './validation'
import type { Item, Parameters, Role, ScribeMark, State } from './types'

function freshState(): State {
  return {
    items: structuredClone(seedRecords),
    runs: [],
    handoffs: [],
    role: 'operator',
    marks: [],
    markTombstones: [],
  }
}

export function createWorkspace() {
  let current: State = readState() ?? freshState()
  const observers = new Set<() => void>()

  function notify() {
    for (const refresh of observers) refresh()
  }

  /**
   * 提交前与磁盘上的最新状态合并：清单保存与试排划线保存可能来自
   * 不同标签页/并发写入，按实体最后写入胜出，保住最新规格和划线标记。
   */
  function commit(next: State) {
    const disk = readState()
    const merged = disk ? mergeStates(disk, next) : next
    const error = writeState(merged)
    if (!error) {
      current = merged
      notify()
    }
    return error
  }

  // 同一浏览器站点的其他标签页保存后，实时合并进当前内存状态。
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', event => {
      if (event.key !== STORAGE_KEY || !event.newValue) return
      const incoming = readState()
      if (!incoming) return
      current = mergeStates(current, incoming)
      notify()
    })
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values }, updatedAt: Date.now() }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({
        ...current,
        items: current.items.filter(item => item.id !== id),
        marks: current.marks.filter(mark => mark.itemId !== id),
        markTombstones: current.markTombstones.filter(tombstone => tombstone.itemId !== id),
      })
    },
    /** 在试排板面上把某件已排零件标记为“已划线”，记录起点与朝向。 */
    markScribed(itemId: string, placement: Pick<ScribeMark, 'x' | 'y' | 'rotated'>, runId: string) {
      if (current.role === 'reader') return '访客仅可查看试排，不能标记划线。'
      const item = current.items.find(candidate => candidate.id === itemId)
      if (!item) return '零件记录已不存在，请重新试排后再标记。'
      const now = Date.now()
      const mark: ScribeMark = {
        itemId,
        x: placement.x,
        y: placement.y,
        rotated: placement.rotated,
        runId,
        at: new Date(now).toISOString(),
        updatedAt: now,
      }
      return commit({
        ...current,
        marks: [...current.marks.filter(existing => existing.itemId !== itemId), mark],
        markTombstones: current.markTombstones.filter(tombstone => tombstone.itemId !== itemId),
      })
    },
    /** 工人解锁：撤除划线固定，零件回到普通待裁集合（重排后重新参与排版）。 */
    unlockMark(itemId: string) {
      if (current.role === 'reader') return '访客仅可查看，不能解锁划线件。'
      const now = Date.now()
      return commit({
        ...current,
        marks: current.marks.filter(mark => mark.itemId !== itemId),
        markTombstones: [...current.markTombstones.filter(tombstone => tombstone.itemId !== itemId), { itemId, at: now }],
      })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run = createSnapshot(items, parameters, scenario, current.marks)
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      if (!current.runs.some(run => run.id === runId)) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },
  }
}

export const workspace = createWorkspace()
