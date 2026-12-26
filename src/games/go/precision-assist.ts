/**
 * BoardDuel · 19 路围棋触控落子辅助（纯函数模块，无 DOM 依赖，可直接在 Node strip-types 单测）
 *
 * 解决 19×19 在 390px 手机上点距仅 ~16.4 CSS px（远小于 44px 指腹）的问题：
 *  1. 边缘禁热区（edge guard）：木框、坐标带及超出目标交点 ±0.44 格的狭缝一律拒绝落子，
 *     而一线交点本身（gx/gy = 0 或 size-1）精确点击仍然可下，绝不牺牲一路棋。
 *  2. 精准瞄准 + 落子偏移微调（nudge）+ 放大镜定位几何（loupe placement）。
 */

export const GO_VIEW_SIZE = 760;
export const GO_PAD = 52; // render.ts: MARGIN 16 + FRAME 12 + LABEL 24
export const EDGE_GUARD_TOLERANCE = 0.44; // 交点周围允许落子的最大切比雪夫半径（格）
export const LOUPE_SIZE_PX = 156;
export const LOUPE_ZOOM = 3.0;

export interface RectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type NudgeDir = 'left' | 'right' | 'up' | 'down';

/** 客户端像素坐标 → SVG viewBox (0..760) 坐标（支持 preserveAspectRatio="xMidYMid meet" letterbox） */
export function clientToGoView(clientX: number, clientY: number, rect: RectLike): { vx: number; vy: number } {
  const scale = Math.min(rect.width, rect.height) / GO_VIEW_SIZE;
  if (scale <= 0) return { vx: -9999, vy: -9999 };
  const drawn = GO_VIEW_SIZE * scale;
  const offsetX = rect.left + (rect.width - drawn) / 2;
  const offsetY = rect.top + (rect.height - drawn) / 2;
  return { vx: (clientX - offsetX) / scale, vy: (clientY - offsetY) / scale };
}

/** 网格交点在 SVG viewBox 中的坐标 */
export function goIntersectionViewXY(size: number, gx: number, gy: number): [number, number] {
  const cell = (GO_VIEW_SIZE - 2 * GO_PAD) / (size - 1);
  return [GO_PAD + gx * cell, GO_PAD + gy * cell];
}

/**
 * 由 viewBox 坐标解析目标落点下标；命中边缘禁热区或越界返回 -1。
 * tolerance 为允许偏离最近交点的最大轴向比例（单位：格），默认 0.44（>0.5 会跨入相邻格，绝不允许）。
 */
export function resolveGoTarget(
  vx: number,
  vy: number,
  size: number,
  tolerance: number = EDGE_GUARD_TOLERANCE,
): number {
  if (!Number.isFinite(vx) || !Number.isFinite(vy) || size < 2) return -1;
  if (tolerance < 0 || tolerance >= 0.5) return -1;
  const cell = (GO_VIEW_SIZE - 2 * GO_PAD) / (size - 1);
  const fx = (vx - GO_PAD) / cell;
  const fy = (vy - GO_PAD) / cell;
  const gx = Math.round(fx);
  const gy = Math.round(fy);
  if (gx < 0 || gx >= size || gy < 0 || gy >= size) return -1;
  if (Math.abs(fx - gx) > tolerance || Math.abs(fy - gy) > tolerance) return -1;
  return gy * size + gx;
}

/** 落子偏移微调：左减 gx、右加 gx、上减 gy（向棋盘上沿）、下加 gy，边界截断不越界 */
export function nudgeGoTarget(index: number, dir: NudgeDir, size: number): number {
  if (index < 0 || size < 2 || index >= size * size) return -1;
  let gx = index % size;
  let gy = Math.floor(index / size);
  if (dir === 'left') gx = Math.max(0, gx - 1);
  else if (dir === 'right') gx = Math.min(size - 1, gx + 1);
  else if (dir === 'up') gy = Math.max(0, gy - 1);
  else if (dir === 'down') gy = Math.min(size - 1, gy + 1);
  return gy * size + gx;
}

/**
 * 计算放大镜（Loupe）屏幕位置：
 *  - 放在目标交点的相反半区（目标在上半区 → 镜放棋盘下部；目标在下半区 → 镜放棋盘上沿），不遮目标与准星；
 *  - 水平方向严格夹在视口内（留 8px 安全边），不与底部确认条区域重叠。
 */
export function computeLoupePlacement(
  gx: number,
  gy: number,
  size: number,
  boardRect: RectLike,
  loupeSize: number = LOUPE_SIZE_PX,
  viewW: number = 390,
  viewH: number = 844,
  maxBottomY: number = viewH - 8,
): { left: number; top: number } {
  const minLeft = 8;
  const maxLeft = Math.max(minLeft, viewW - loupeSize - 8);
  const scale = Math.min(boardRect.width, boardRect.height) / GO_VIEW_SIZE;
  const drawn = GO_VIEW_SIZE * scale;
  const offX = boardRect.left + (boardRect.width - drawn) / 2;
  const offY = boardRect.top + (boardRect.height - drawn) / 2;
  const [vx, vy] = goIntersectionViewXY(size, gx, gy);
  const tx = offX + vx * scale;
  const ty = offY + vy * scale;

  let left = tx - loupeSize / 2;
  left = Math.min(maxLeft, Math.max(minLeft, left));

  const preferredTop = gy < size / 2
    ? boardRect.top + boardRect.height - loupeSize - 12
    : boardRect.top + 12;
  const minTop = 8;
  const minInsideTop = Math.max(minTop, Math.round(boardRect.top + 4));
  const maxTop = Math.max(minInsideTop, Math.min(viewH, maxBottomY) - loupeSize - 8);
  let top = Math.min(maxTop, Math.max(minInsideTop, preferredTop));

  // 硬性保证：圆心到目标屏幕点距离 ≥ 半径 + 20px（玻璃外留净距，绝不压目标交点；也不越出棋盘上沿遮棋钟）
  const minDist = loupeSize / 2 + 20;
  for (let pass = 0; pass < 3; pass++) {
    const cx = left + loupeSize / 2;
    const cy = top + loupeSize / 2;
    if (Math.hypot(tx - cx, ty - cy) >= minDist - 0.5) break;
    if (ty <= cy) {
      top = Math.min(maxTop, Math.max(minInsideTop, ty + minDist - loupeSize / 2));
    } else {
      top = Math.max(minInsideTop, Math.min(maxTop, ty - minDist - loupeSize / 2));
    }
    const ncx = left + loupeSize / 2;
    const ncy = top + loupeSize / 2;
    if (Math.hypot(tx - ncx, ty - ncy) < minDist - 0.5) {
      left = ncx >= tx ? Math.min(maxLeft, left + 16) : Math.max(minLeft, left - 16);
    }
  }
  return { left: Math.round(left), top: Math.round(top) };
}
