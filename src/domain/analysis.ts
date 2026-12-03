import type { Item, Parameters, Result } from '../core/types'
import { planLayout, planToResult } from './nesting'

/**
 * 无划线约束的快速首件试排（首页概览与历史调用沿用）。
 * 带划线保留件的重排统一走 planLayout + createSnapshot。
 */
export function evaluate(items: Item[], parameters: Parameters): Result {
  const plan = planLayout(items, parameters, [])
  return planToResult(plan, items.length)
}
