import type {
  BlockedScribe,
  Item,
  LayoutCut,
  LayoutPlan,
  LayoutPlacement,
  LayoutRect,
  Mark,
  Parameters,
  Result,
  ScribeMark,
  UnplacedPart,
} from '../core/types'

const EPS = 1e-6

/** 去掉浮点噪声，坐标/尺寸展示用。 */
export function mm(value: number): number {
  return Math.round(value * 100) / 100
}

type Orientation = { width: number; height: number; rotated: boolean }
type Choice = Orientation & { rect: LayoutRect; short: number; long: number }

/**
 * 快速首件排版的候选选择：与既有算法一致——
 * 枚举朝向（横纹锁定件不旋转），比较短边余量、长边余量，再按坐标打破平局。
 */
export function chooseSpace(spaces: LayoutRect[], width: number, height: number, lock: boolean): Choice | undefined {
  const orientations: Orientation[] = [{ width, height, rotated: false }]
  if (!lock && width !== height) orientations.push({ width: height, height: width, rotated: true })
  return spaces
    .flatMap(rect => orientations
      .filter(value => value.width <= rect.width && value.height <= rect.height)
      .map(value => {
        const across = rect.width - value.width
        const down = rect.height - value.height
        return { rect, ...value, short: Math.min(across, down), long: Math.max(across, down) }
      }))
    .sort((a, b) => a.short - b.short || a.long - b.long || a.rect.y - b.rect.y || a.rect.x - b.rect.x)[0]
}

/** 摆放一件后，按锯缝切出右侧与下侧两块互不重叠的直切余空间。 */
export function splitSpace(choice: Choice, kerf: number): LayoutRect[] {
  const { rect, width, height } = choice
  const horizontal = rect.width - width - kerf
  const vertical = rect.height - height - kerf
  const right: LayoutRect = { x: rect.x + width + kerf, y: rect.y, width: horizontal, height }
  const bottom: LayoutRect = { x: rect.x, y: rect.y + height + kerf, width, height: vertical }
  if (horizontal > vertical) right.height = rect.height
  else bottom.width = rect.width
  return [right, bottom].filter(space => space.width > 0 && space.height > 0)
}

function expandRect(rect: LayoutRect, by: number): LayoutRect {
  return { x: rect.x - by, y: rect.y - by, width: rect.width + by * 2, height: rect.height + by * 2 }
}

/**
 * 从矩形分区中挖掉障碍物，返回互不重叠的直切矩形分区
 * （左条、右条贯通原高，上条、下条只跨障碍物宽度）。
 */
export function subtractObstacle(spaces: LayoutRect[], obstacle: LayoutRect): LayoutRect[] {
  const out: LayoutRect[] = []
  for (const rect of spaces) {
    const ox = Math.max(rect.x, obstacle.x)
    const oy = Math.max(rect.y, obstacle.y)
    const ox2 = Math.min(rect.x + rect.width, obstacle.x + obstacle.width)
    const oy2 = Math.min(rect.y + rect.height, obstacle.y + obstacle.height)
    if (ox >= ox2 - EPS || oy >= oy2 - EPS) {
      out.push(rect)
      continue
    }
    const left: LayoutRect = { x: rect.x, y: rect.y, width: ox - rect.x, height: rect.height }
    const right: LayoutRect = { x: ox2, y: rect.y, width: rect.x + rect.width - ox2, height: rect.height }
    const top: LayoutRect = { x: ox, y: rect.y, width: ox2 - ox, height: oy - rect.y }
    const bottom: LayoutRect = { x: ox, y: oy2, width: ox2 - ox, height: rect.y + rect.height - oy2 }
    for (const piece of [left, right, top, bottom]) {
      if (piece.width > EPS && piece.height > EPS) out.push(piece)
    }
  }
  return out
}

function overlapArea(a: LayoutRect, b: LayoutRect): { w: number; h: number } {
  return {
    w: Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x),
    h: Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y),
  }
}

/** 由占位矩形与当下板块生成一刀的走刀线（锯缝中心）与贯穿长度。 */
function buildCut(order: number, p: LayoutPlacement, section: LayoutRect, kerf: number): LayoutCut {
  const rightRoom = section.x + section.width - (p.x + p.width)
  const bottomRoom = section.y + section.height - (p.y + p.height)
  let axis: 'x' | 'y'
  let x1: number, y1: number, x2: number, y2: number, length: number
  if (rightRoom >= bottomRoom) {
    // 沿零件右侧的分离刀：刀线平行板宽（y 轴），贯穿整个当下板块高度
    axis = 'y'
    const cx = Math.min(p.x + p.width + kerf / 2, section.x + section.width)
    x1 = cx; y1 = section.y; x2 = cx; y2 = section.y + section.height
    length = section.height
  } else {
    // 沿零件下侧的分离刀：刀线平行板长（x 轴），贯穿整个当下板块宽度
    axis = 'x'
    const cy = Math.min(p.y + p.height + kerf / 2, section.y + section.height)
    x1 = section.x; y1 = cy; x2 = section.x + section.width; y2 = cy
    length = section.width
  }
  return {
    order,
    itemId: p.itemId,
    axis,
    direction: axis === 'y' ? '沿板宽直切（横截）' : '沿板长直切（纵切）',
    x1: mm(x1), y1: mm(y1), x2: mm(x2), y2: mm(y2),
    length: mm(length),
    kerf,
    section: { ...section },
  }
}

type ResolvedAnchor = {
  mark: ScribeMark
  item: Item
  rect: LayoutRect
  rotated: boolean
  width: number
  height: number
  issues: { reasons: string[]; codes: string[] }
}

/**
 * 带划线保留件的余料套裁。
 *
 * - 划线件按标记的起点与朝向固定，先校验规格/边界/纹向/相互冲突；
 * - 切不开的划线件进入 blocked，给出原因，等工人解锁后回到普通待裁集合；
 * - 有效划线件按锯缝余量从净空分区中挖除，其余零件按面积降序在剩余净空中首件排版；
 * - 输出统一的下刀顺序，每刀标注贯穿的当下板块与锯缝。
 */
export function planLayout(items: Item[], parameters: Parameters, marks: ScribeMark[] = []): LayoutPlan {
  const trim = Math.max(0, Number(parameters.trim) || 0)
  const kerf = Math.max(0, Number(parameters.kerf) || 0)
  const boardWidth = Math.max(0, Number(parameters.width) || 0)
  const boardHeight = Math.max(0, Number(parameters.height) || 0)
  const usableWidth = Math.max(0, boardWidth - 2 * trim)
  const usableHeight = Math.max(0, boardHeight - 2 * trim)
  const usable: LayoutRect = { x: trim, y: trim, width: usableWidth, height: usableHeight }
  const itemById = new Map(items.map(item => [item.id, item]))

  const anchors: ResolvedAnchor[] = []
  const blocked: BlockedScribe[] = []

  // 1) 逐个校验划线件自身（规格、纹向、净尺边界）
  for (const mark of marks) {
    const item = itemById.get(mark.itemId)
    if (!item) continue
    const rawWidth = Number(item.values.width)
    const rawHeight = Number(item.values.height)
    const validDims = Number.isFinite(rawWidth) && Number.isFinite(rawHeight) && rawWidth > 0 && rawHeight > 0
    const rotated = Boolean(mark.rotated)
    const width = validDims ? (rotated ? rawHeight : rawWidth) : 0
    const height = validDims ? (rotated ? rawWidth : rawHeight) : 0
    const issues: { reasons: string[]; codes: string[] } = { reasons: [], codes: [] }
    const push = (code: string, reason: string) => { issues.codes.push(code); issues.reasons.push(reason) }

    if (!validDims) {
      push('spec', `零件尺寸无效（清单记为 ${String(item.values.width)} × ${String(item.values.height)} mm），原划线无法复核。`)
    }
    if (item.values.grain === '锁定长边' && rotated) {
      push('grain', '纹向已改为「锁定长边」，而板上划线是旋转 90° 朝向，顺纹方向与原划线冲突。')
    }
    if (validDims && usableWidth > 0 && usableHeight > 0) {
      const outOfBounds = mark.x < usable.x - EPS || mark.y < usable.y - EPS
        || mark.x + width > usable.x + usable.width + EPS
        || mark.y + height > usable.y + usable.height + EPS
      if (outOfBounds) {
        push('bounds', `新规格 ${mm(width)} × ${mm(height)} mm 在原起点 (${mm(mark.x)}, ${mm(mark.y)}) 超出修边后净尺 ${mm(usableWidth)} × ${mm(usableHeight)} mm，板边放不下。`)
      }
    } else if (validDims) {
      push('board', '余板净尺无效（扣除每边修边后宽或高为 0），无法按原划线切割。')
    }

    anchors.push({ mark, item, rect: { x: mark.x, y: mark.y, width, height }, rotated, width, height, issues })
  }

  // 2) 划线件之间的重叠与锯缝间距校验（规格改动后尺寸可能互相侵占）
  for (let i = 0; i < anchors.length; i += 1) {
    for (let j = i + 1; j < anchors.length; j += 1) {
      const a = anchors[i]
      const b = anchors[j]
      if (a.issues.codes.includes('spec') || b.issues.codes.includes('spec')) continue
      const area = overlapArea(a.rect, b.rect)
      if (area.w > EPS && area.h > EPS) {
        a.issues.codes.push('overlap')
        a.issues.reasons.push(`与划线件「${b.item.name}」的新尺寸范围重叠 ${mm(area.w)} × ${mm(area.h)} mm，两道线无法同时下刀。`)
        b.issues.codes.push('overlap')
        b.issues.reasons.push(`与划线件「${a.item.name}」的新尺寸范围重叠 ${mm(area.w)} × ${mm(area.h)} mm，两道线无法同时下刀。`)
        continue
      }
      const gapX = Math.max(a.rect.x, b.rect.x) - Math.min(a.rect.x + a.rect.width, b.rect.x + b.rect.width)
      const gapY = Math.max(a.rect.y, b.rect.y) - Math.min(a.rect.y + a.rect.height, b.rect.y + b.rect.height)
      const yProjection = Math.min(a.rect.y + a.rect.height, b.rect.y + b.rect.height) - Math.max(a.rect.y, b.rect.y)
      const xProjection = Math.min(a.rect.x + a.rect.width, b.rect.x + b.rect.width) - Math.max(a.rect.x, b.rect.x)
      if (gapX > EPS && yProjection > EPS && gapX < kerf - EPS) {
        a.issues.codes.push('kerf')
        a.issues.reasons.push(`与「${b.item.name}」相邻净距仅 ${mm(gapX)} mm，小于锯缝 ${kerf} mm，锯缝会吃掉划线边。`)
        b.issues.codes.push('kerf')
        b.issues.reasons.push(`与「${a.item.name}」相邻净距仅 ${mm(gapX)} mm，小于锯缝 ${kerf} mm，锯缝会吃掉划线边。`)
      }
      if (gapY > EPS && xProjection > EPS && gapY < kerf - EPS) {
        a.issues.codes.push('kerf')
        a.issues.reasons.push(`与「${b.item.name}」相邻净距仅 ${mm(gapY)} mm，小于锯缝 ${kerf} mm，锯缝会吃掉划线边。`)
        b.issues.codes.push('kerf')
        b.issues.reasons.push(`与「${a.item.name}」相邻净距仅 ${mm(gapY)} mm，小于锯缝 ${kerf} mm，锯缝会吃掉划线边。`)
      }
    }
  }

  const validAnchors: ResolvedAnchor[] = []
  for (const anchor of anchors) {
    if (anchor.issues.reasons.length) {
      blocked.push({
        itemId: anchor.item.id,
        name: anchor.item.name,
        x: anchor.mark.x,
        y: anchor.mark.y,
        width: anchor.width,
        height: anchor.height,
        rotated: anchor.rotated,
        reasons: [...new Set(anchor.issues.reasons)],
        codes: [...new Set(anchor.issues.codes)],
      })
    } else {
      validAnchors.push(anchor)
    }
  }

  // 3) 排版：优先按面积顺序“回放”原首件算法——划线件在其队列位置以固定
  //    起点/朝向落位并参与同样的直切分裂，使同板续排时其余件沿用剩余净空；
  //    若固定位置无法落入当前板块（规格改动后错位），回退到几何挖除分区。
  const blockedIds = new Set(blocked.map(item => item.itemId))
  const queue = items
    .filter(item => !blockedIds.has(item.id))
    .map(item => ({ item, width: Number(item.values.width), height: Number(item.values.height) }))
    .sort((a, b) => b.width * b.height - a.width * a.height || a.item.id.localeCompare(b.item.id))

  let resolved = replayLayout(queue, validAnchors, usable, kerf)
  if (!resolved.ok) resolved = carveLayout(queue, validAnchors, usable, kerf)

  const placements = resolved.placements
  const unplaced = resolved.unplaced
  const spaces = resolved.spaces

  // 4) 统一按下刀优先级（面积降序、id 平局）编号并生成刀路
  placements.sort((a, b) => b.width * b.height - a.width * a.height || a.itemId.localeCompare(b.itemId))
  placements.forEach((placement, index) => {
    placement.order = index + 1
    placement.cut = buildCut(placement.order, placement, placement.parent, kerf)
  })

  return {
    board: { width: boardWidth, height: boardHeight, trim, kerf },
    usable,
    placements,
    cuts: placements.map(placement => placement.cut),
    blocked,
    unplaced,
    freeSpaces: spaces,
  }
}

type LayoutResult = { placements: LayoutPlacement[]; unplaced: UnplacedPart[]; spaces: LayoutRect[]; ok: boolean }

function makePlacement(item: Item, rect: LayoutRect, rotated: boolean, anchored: boolean, parent: LayoutRect): LayoutPlacement {
  return {
    itemId: item.id,
    name: item.name,
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    rotated,
    order: 0,
    anchored,
    parent: { ...parent },
    cut: undefined as unknown as LayoutCut,
  }
}

function containsRect(host: LayoutRect, rect: LayoutRect): boolean {
  return rect.x >= host.x - EPS && rect.y >= host.y - EPS
    && rect.x + rect.width <= host.x + host.width + EPS
    && rect.y + rect.height <= host.y + host.height + EPS
}

function placementsOverlap(placements: LayoutPlacement[]): boolean {
  for (let i = 0; i < placements.length; i += 1) {
    for (let j = i + 1; j < placements.length; j += 1) {
      const area = overlapArea(placements[i], placements[j])
      if (area.w > EPS && area.h > EPS) return true
    }
  }
  return false
}

/**
 * 顺序回放：队列按面积降序；划线件在轮到它时固定落位。
 * 若划线点恰为当前板块左上角（同一套算法产出的划线），走与普通件
 * 完全相同的锯缝分裂；否则用带锯缝余量的几何挖除处理偏移。
 */
function replayLayout(
  queue: { item: Item; width: number; height: number }[],
  anchors: ResolvedAnchor[],
  usable: LayoutRect,
  kerf: number,
): LayoutResult {
  const anchorById = new Map(anchors.map(anchor => [anchor.item.id, anchor]))
  let spaces: LayoutRect[] = usable.width > 0 && usable.height > 0 ? [{ ...usable }] : []
  const placements: LayoutPlacement[] = []
  const unplaced: UnplacedPart[] = []

  for (const entry of queue) {
    const anchor = anchorById.get(entry.item.id)
    if (anchor) {
      const hostIndex = spaces.findIndex(host => containsRect(host, anchor.rect))
      if (hostIndex < 0) return { placements, unplaced, spaces, ok: false }
      const host = spaces[hostIndex]
      spaces.splice(hostIndex, 1)
      const atCorner = Math.abs(anchor.rect.x - host.x) <= EPS && Math.abs(anchor.rect.y - host.y) <= EPS
      if (atCorner) {
        const choice: Choice = {
          rect: host,
          width: anchor.width,
          height: anchor.height,
          rotated: anchor.rotated,
          short: 0,
          long: 0,
        }
        spaces.push(...splitSpace(choice, kerf))
      } else {
        const obstacle = kerf > 0 ? expandRect(anchor.rect, kerf) : anchor.rect
        spaces.push(...subtractObstacle([host], obstacle))
      }
      placements.push(makePlacement(anchor.item, anchor.rect, anchor.rotated, true, host))
      continue
    }

    const { item } = entry
    const lock = item.values.grain === '锁定长边'
    const fit = entry.width > 0 && entry.height > 0
      ? chooseSpace(spaces, entry.width, entry.height, lock)
      : undefined
    if (!fit) {
      unplaced.push({
        itemId: item.id,
        name: item.name,
        width: entry.width,
        height: entry.height,
        reason: '现有净空或纹向不满足，请另找余板。',
      })
      continue
    }
    spaces = [...spaces.filter(rect => rect !== fit.rect), ...splitSpace(fit, kerf)]
    placements.push(makePlacement(item, { x: fit.rect.x, y: fit.rect.y, width: fit.width, height: fit.height }, fit.rotated, false, fit.rect))
  }

  if (placementsOverlap(placements)) return { placements, unplaced, spaces, ok: false }
  return { placements, unplaced, spaces, ok: true }
}

/** 兜底分区：先把全部有效划线件按锯缝余量挖除，再对其余件首件排版。 */
function carveLayout(
  queue: { item: Item; width: number; height: number }[],
  anchors: ResolvedAnchor[],
  usable: LayoutRect,
  kerf: number,
): LayoutResult {
  let spaces: LayoutRect[] = usable.width > 0 && usable.height > 0 ? [{ ...usable }] : []
  for (const anchor of anchors) {
    const obstacle = kerf > 0 ? expandRect(anchor.rect, kerf) : anchor.rect
    spaces = subtractObstacle(spaces, obstacle)
  }
  const anchorIds = new Set(anchors.map(anchor => anchor.item.id))
  const placements: LayoutPlacement[] = []
  const unplaced: UnplacedPart[] = []

  for (const entry of queue) {
    if (anchorIds.has(entry.item.id)) continue
    const { item } = entry
    const lock = item.values.grain === '锁定长边'
    const fit = entry.width > 0 && entry.height > 0
      ? chooseSpace(spaces, entry.width, entry.height, lock)
      : undefined
    if (!fit) {
      unplaced.push({
        itemId: item.id,
        name: item.name,
        width: entry.width,
        height: entry.height,
        reason: '现有净空或纹向不满足，请另找余板。',
      })
      continue
    }
    spaces = [...spaces.filter(rect => rect !== fit.rect), ...splitSpace(fit, kerf)]
    placements.push(makePlacement(item, { x: fit.rect.x, y: fit.rect.y, width: fit.width, height: fit.height }, fit.rotated, false, fit.rect))
  }

  for (const anchor of anchors) {
    placements.push(makePlacement(anchor.item, anchor.rect, anchor.rotated, true, usable))
  }
  return { placements, unplaced, spaces, ok: true }
}

/** 把排版计划映射为既有 Result 报告结构（指标、发现、条形图），并附带板面几何。 */
export function planToResult(plan: LayoutPlan, totalItems: number): Result {
  const { usable, placements, blocked, unplaced, freeSpaces } = plan
  const placed = placements.length
  const usedArea = placements.reduce((sum, p) => sum + p.width * p.height, 0)
  const usableArea = usable.width * usable.height
  const largest = Math.max(0, ...freeSpaces.map(rect => rect.width * rect.height))

  // 发现列表与条形图沿用算法的面积降序队列顺序（失败件在其队列位置出现），
  // 刀序编号本身仍只在已入版件之间连续。
  const placementById = new Map(placements.map(placement => [placement.itemId, placement]))
  const blockedById = new Map(blocked.map(item => [item.itemId, item]))
  const unplacedById = new Map(unplaced.map(item => [item.itemId, item]))
  type ReportRow = { itemId: string; area: number; kind: 'placed' | 'blocked' | 'unplaced' }
  const rows: ReportRow[] = [
    ...placements.map(placement => ({ itemId: placement.itemId, area: placement.width * placement.height, kind: 'placed' as const })),
    ...blocked.map(item => ({ itemId: item.itemId, area: Math.max(0, item.width) * Math.max(0, item.height), kind: 'blocked' as const })),
    ...unplaced.map(item => ({ itemId: item.itemId, area: Math.max(0, item.width) * Math.max(0, item.height), kind: 'unplaced' as const })),
  ].sort((a, b) => b.area - a.area || a.itemId.localeCompare(b.itemId))

  const findings: Result['findings'] = []
  const marks: Mark[] = []
  for (const row of rows) {
    if (row.kind === 'placed') {
      const placement = placementById.get(row.itemId)!
      findings.push({
        id: placement.itemId,
        title: placement.name,
        detail: `第 ${placement.order} 刀序 · ${placement.anchored ? '划线保留 · ' : ''}起点 (${mm(placement.x)}, ${mm(placement.y)}) mm${placement.rotated ? ' · 旋转 90°' : ' · 保持朝向'}`,
        value: `${mm(placement.width)} × ${mm(placement.height)} mm`,
        tone: 'good',
      })
      marks.push({
        label: placement.name,
        value: (placement.width * placement.height) / 100,
        group: placement.anchored ? '划线保留' : '已入版',
      })
    } else if (row.kind === 'blocked') {
      const item = blockedById.get(row.itemId)!
      findings.push({
        id: item.itemId,
        title: item.name,
        detail: '划线件切不开：' + item.reasons.join('；'),
        value: '待解锁',
        tone: 'warn',
      })
      marks.push({ label: item.name, value: 0, limit: Math.max(0, item.width * item.height || 0) / 100, group: '划线受阻' })
    } else {
      const item = unplacedById.get(row.itemId)!
      findings.push({
        id: item.itemId,
        title: item.name,
        detail: item.reason,
        value: '待改板',
        tone: 'warn',
      })
      marks.push({ label: item.name, value: 0, limit: Math.max(0, item.width * item.height || 0) / 100, group: '待改板' })
    }
  }

  let headline: string
  if (totalItems === 0) headline = '待录入零件'
  else if (blocked.length > 0) headline = `${blocked.length} 件划线件切不开 · 待工人解锁`
  else if (unplaced.length > 0) headline = `${unplaced.length} 件待改板`
  else headline = '本单零件均已入版'

  return {
    headline,
    summary: `可用净尺 ${mm(usable.width)} × ${mm(usable.height)} mm，车间按板左上角复核试排坐标。`,
    metrics: [
      {
        label: '入版数量',
        value: `${placed} / ${totalItems}`,
        detail: blocked.length
          ? `划线保留 ${placements.filter(p => p.anchored).length} 件，${blocked.length} 件待解锁`
          : '已分配可切矩形',
      },
      {
        label: '净面利用率',
        value: `${usableArea ? ((usedArea / usableArea) * 100).toFixed(1) : '0.0'}%`,
        detail: '零件面积 ÷ 去修边后的净面',
      },
      {
        label: '最大连续余料',
        value: `${Math.round(largest / 100)} cm²`,
        detail: '可回库的最大剩余矩形',
      },
    ],
    findings,
    plot: { title: '各零件实际占用面积', unit: 'cm²', variant: 'bars', marks },
    layout: plan,
  }
}
