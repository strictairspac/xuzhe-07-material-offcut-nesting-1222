import { meta } from './workspace'
import type { State } from './types'

export const STORAGE_KEY = meta.slug + ':workspace:v1'

const ROLES = ['operator', 'reviewer', 'reader']

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

/** 兼容旧版本存储：缺少 marks / markTombstones 时补空数组。 */
export function normalizeState(data: unknown): State | undefined {
  if (!data || typeof data !== 'object') return undefined
  const raw = data as Record<string, unknown>
  if (!Array.isArray(raw.items) || !Array.isArray(raw.runs) || !Array.isArray(raw.handoffs)) return undefined
  if (typeof raw.role !== 'string' || !ROLES.includes(raw.role)) return undefined
  return {
    items: raw.items as State['items'],
    runs: raw.runs as State['runs'],
    handoffs: raw.handoffs as State['handoffs'],
    role: raw.role as State['role'],
    marks: asArray(raw.marks) as State['marks'],
    markTombstones: asArray(raw.markTombstones) as State['markTombstones'],
  }
}

export function readState(): State | undefined {
  try {
    return normalizeState(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'))
  } catch {
    return undefined
  }
}

export function writeState(state: State) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    return ''
  } catch {
    return '浏览器无法保存本次更改，请释放存储空间后重试，或先导出交接凭证。'
  }
}
