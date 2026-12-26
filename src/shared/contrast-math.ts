/**
 * 纯 TS 颜色解析、alpha 合成与 WCAG 2.x 对比度计算。
 * 零 DOM 依赖，可在 Node 单测与浏览器探针中共同使用。
 */
export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

export function parseColor(input: string): Rgba {
  const s = input.trim().toLowerCase();
  if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  if (s.startsWith('#')) {
    let h = s.slice(1);
    if (!/^[0-9a-f]+$/.test(h)) throw new Error(`Invalid hex color: ${input}`);
    if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
    if (h.length !== 6 && h.length !== 8) throw new Error(`Invalid hex length: ${input}`);
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
    };
  }
  const m = s.match(/^rgba?\(\s*([\d.]+%?)\s*[, ]\s*([\d.]+%?)\s*[, ]\s*([\d.]+%?)\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/i);
  if (!m) throw new Error(`Unsupported color format: ${input}`);
  const chan = (raw: string) => (raw.endsWith('%') ? (parseFloat(raw) / 100) * 255 : parseFloat(raw));
  const alpha = (raw: string | undefined) => {
    if (raw === undefined) return 1;
    const v = raw.endsWith('%') ? parseFloat(raw) / 100 : parseFloat(raw);
    return Math.min(1, Math.max(0, v));
  };
  return { r: chan(m[1]), g: chan(m[2]), b: chan(m[3]), a: alpha(m[4]) };
}

/** 源覆盖（source-over）：把 fg 叠加到 bg 上 */
export function compositeColor(fg: Rgba, bg: Rgba): Rgba {
  const outA = fg.a + bg.a * (1 - fg.a);
  if (outA <= 0) return { r: 0, g: 0, b: 0, a: 0 };
  const mix = (fc: number, bc: number) => (fc * fg.a + bc * bg.a * (1 - fg.a)) / outA;
  return { r: mix(fg.r, bg.r), g: mix(fg.g, bg.g), b: mix(fg.b, bg.b), a: outA };
}

/** 从底到顶依次合成颜色层（第一层应为不透明底色） */
export function flattenLayers(bottomToTop: Array<string | Rgba>): Rgba {
  if (bottomToTop.length === 0) throw new Error('flattenLayers requires at least one layer');
  let acc = typeof bottomToTop[0] === 'string' ? parseColor(bottomToTop[0]) : bottomToTop[0];
  for (let i = 1; i < bottomToTop.length; i++) {
    const layer = bottomToTop[i];
    acc = compositeColor(typeof layer === 'string' ? parseColor(layer) : layer, acc);
  }
  return acc;
}

function srgbToLinear(v255: number): number {
  const v = v255 / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(color: Rgba): number {
  return 0.2126 * srgbToLinear(color.r) + 0.7152 * srgbToLinear(color.g) + 0.0722 * srgbToLinear(color.b);
}

/** WCAG 对比度；若前景带 alpha 会先合成到背景上 */
export function contrastRatio(foreground: string | Rgba, background: string | Rgba): number {
  const bg = typeof background === 'string' ? parseColor(background) : background;
  const rawFg = typeof foreground === 'string' ? parseColor(foreground) : foreground;
  const fg = rawFg.a < 1 ? compositeColor(rawFg, bg) : rawFg;
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function meetsAA(foreground: string | Rgba, background: string | Rgba, largeText = false): boolean {
  return contrastRatio(foreground, background) >= (largeText ? 3 : 4.5);
}
