import { planLayout, planToResult } from '../domain/nesting'
import type { Item, Parameters, ScribeMark, Snapshot, ItemSpecRef } from './types'

/** 零件尺寸/纹向签名：规格一变，旧试排即失效。 */
export function specSignature(items: Item[]): string {
  return JSON.stringify(items
    .map(item => [item.id, Number(item.values.width), Number(item.values.height), String(item.values.grain)])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0]))))
}

export function itemSpecRefs(items: Item[]): ItemSpecRef[] {
  return items.map(item => ({
    id: item.id,
    name: item.name,
    width: Number(item.values.width),
    height: Number(item.values.height),
    grain: String(item.values.grain),
  }))
}

export type StaleInfo = { stale: boolean; changes: string[] }

/**
 * 对照当前清单检查一份历史试排是否失效：
 * 演算引用的零件被删除，或长边/短边/纹向发生变化，即视为旧试排。
 */
export function inspectStale(run: Snapshot, items: Item[]): StaleInfo {
  const refs = run.itemRefs ?? []
  if (!refs.length) return { stale: false, changes: [] }
  const changes: string[] = []
  for (const ref of refs) {
    const current = items.find(item => item.id === ref.id)
    if (!current) {
      changes.push(`「${ref.name}」已从零件清单删除`)
      continue
    }
    const width = Number(current.values.width)
    const height = Number(current.values.height)
    const grain = String(current.values.grain)
    const diffs: string[] = []
    if (width !== ref.width) diffs.push(`长边 ${ref.width} → ${width} mm`)
    if (height !== ref.height) diffs.push(`短边 ${ref.height} → ${height} mm`)
    if (grain !== ref.grain) diffs.push(`纹向「${ref.grain}」→「${grain}」`)
    if (diffs.length) changes.push(`「${current.name}」${diffs.join('，')}`)
  }
  return { stale: changes.length > 0, changes }
}

export function createSnapshot(items: Item[], values: Parameters, scenario: string, marks: ScribeMark[] = []): Snapshot {
  const inputs = items.map(item => item.name + ' · ' + item.id)
  const parameters = { ...values }
  const plan = planLayout(items, parameters, marks)
  return {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    scenario,
    parameters,
    inputs,
    itemIds: items.map(item => item.id),
    itemRefs: itemSpecRefs(items),
    specSignature: specSignature(items),
    result: planToResult(plan, items.length),
  }
}
