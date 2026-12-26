/**
 * Arena 自绘线性 SVG 图标字典（1.75px stroke · round cap/join · currentColor）
 * 不修改共享锁文件 public/shared/icons.svg，全部内联按需输出。
 */

export const ARENA_ICONS = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  rotate: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  chevronRight: '<path d="M9 5l7 7-7 7"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  undo: '<path d="M4 9h10a5 5 0 0 1 0 10H9"/><path d="M8 5L4 9l4 4"/>',
  redo: '<path d="M20 9H10a5 5 0 0 0 0 10h5"/><path d="M16 5l4 4-4 4"/>',
  flip: '<path d="M7 4v16M7 4l-3 3M7 4l3 3"/><path d="M17 20V4M17 20l-3-3M17 20l3-3"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4h12l-2.5 4L17 12H5"/>',
  draw: '<circle cx="12" cy="12" r="8"/><path d="M8.5 10h7M8.5 14h7"/>',
  hint: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  soundOn: '<path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
  soundOff: '<path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M16 9l5 6M21 9l-5 6"/>',
  motion: '<path d="M3 12c2.5-5 5.5-5 8 0s5.5 5 8 0"/><path d="M3 7c2.5-3 5.5-3 8 0s5.5 3 8 0" opacity=".55"/>',
  fullscreen: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  fullscreenExit: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  settings: '<path d="M4 7h3.5M12 7h8M4 12h8M17 12h3M4 17h5.5M15 17h5"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="12" r="2.5"/><circle cx="12" cy="17" r="2.5"/>',
  rules: '<path d="M4 5a2 2 0 0 1 2-2h6v16H6a2 2 0 0 0-2 2z"/><path d="M20 5a2 2 0 0 0-2-2h-6v16h6a2 2 0 0 1 2 2z"/>',
  exit: '<path d="M14 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8"/><path d="M16 8l4 4-4 4M20 12H9"/>',
  share: '<path d="M12 15V3"/><path d="M8 6.5L12 3l4 3.5"/><path d="M6 11H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-1"/>',
  trophy: '<path d="M8 21h8M12 17v4"/><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  bot: '<rect x="5" y="7" width="14" height="12" rx="4"/><path d="M12 3v4M8 20h8"/><circle cx="9.5" cy="12.5" r="1"/><circle cx="14.5" cy="12.5" r="1"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5c1.8.8 3 2.6 3 5.5"/>',
  clock: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2h6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  shield: '<path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/>',
  sparkles: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
} as const;

export type ArenaIconName = keyof typeof ARENA_ICONS;
export const ARENA_ICON_NAMES = Object.keys(ARENA_ICONS) as ArenaIconName[];

function escapeAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export interface ArenaIconOptions {
  size?: number;
  className?: string;
  /** 传入 label 时输出 role="img" + aria-label，否则 aria-hidden="true" */
  label?: string;
}

export function arenaIcon(name: ArenaIconName, opts: ArenaIconOptions = {}): string {
  if (!Object.prototype.hasOwnProperty.call(ARENA_ICONS, name)) {
    throw new Error(`Unknown arena icon: ${String(name)}`);
  }
  const rawSize = opts.size ?? 20;
  const size = Number.isFinite(rawSize) ? Math.min(64, Math.max(12, Math.round(rawSize))) : 20;
  const cls = opts.className ? ` class="${escapeAttr(opts.className)}"` : '';
  const a11y = opts.label
    ? ` role="img" aria-label="${escapeAttr(opts.label)}"`
    : ' aria-hidden="true"';
  return `<svg${cls} width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"${a11y}>${ARENA_ICONS[name]}</svg>`;
}
