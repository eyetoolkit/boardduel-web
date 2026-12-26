/**
 * Arena 沉浸模式开关与 `?arena=0` 秒级逃生开关。
 * 静态 HTML 中的 `<meta name="theme-color">` 绝不改文件，只在进入对局时动态改 content 并在退出时还原。
 */
export type ArenaSurface = 'match' | 'lobby';
export const ARENA_STORAGE_KEY = 'bd-arena';
export const ARENA_MATCH_THEME_COLOR = '#0B0D1A';
export const ARENA_DEFAULT_LIGHT_THEME_COLOR = '#F4F5F9';

export interface ArenaResolveOptions {
  search?: string;
  stored?: string | null;
  defaultEnabled?: boolean;
}

export function resolveArenaEnabled(opts: ArenaResolveOptions = {}): boolean {
  const { search = '', stored = null, defaultEnabled = true } = opts;
  const param = new URLSearchParams(search).get('arena');
  if (param !== null) {
    const v = param.trim().toLowerCase();
    if (v === '0' || v === 'off' || v === 'false') return false;
    if (v === '1' || v === 'on' || v === 'true') return true;
  }
  if (stored !== null) {
    const s = stored.trim().toLowerCase();
    if (s === '0' || s === 'off' || s === 'false') return false;
    if (s === '1' || s === 'on' || s === 'true') return true;
  }
  return defaultEnabled;
}

export interface ArenaAttributePlan {
  dataArena: string | null;
  themeColor: string;
}

/** 纯计算：给定当前 data-arena / meta 原色与目标状态，返回应设置的值 */
export function planArenaAttributes(
  originalThemeColor: string | null,
  mode: ArenaSurface | null,
  enabled: boolean,
): ArenaAttributePlan {
  if (!enabled || mode === null) {
    return { dataArena: null, themeColor: originalThemeColor ?? ARENA_DEFAULT_LIGHT_THEME_COLOR };
  }
  return {
    dataArena: mode,
    themeColor: mode === 'match' ? ARENA_MATCH_THEME_COLOR : (originalThemeColor ?? ARENA_DEFAULT_LIGHT_THEME_COLOR),
  };
}

interface ThemeCache {
  html: Element | null;
  value: string | null;
}
const themeCache: ThemeCache = { html: null, value: null };

function safeGetStored(win: Window): string | null {
  try { return win.localStorage ? win.localStorage.getItem(ARENA_STORAGE_KEY) : null; } catch { return null; }
}

export function isArenaEnabledInBrowser(win: Window = window): boolean {
  return resolveArenaEnabled({ search: win.location.search, stored: safeGetStored(win), defaultEnabled: true });
}

/** 持久化用户对 arena 的偏好（null = 恢复默认） */
export function setArenaStoredPreference(pref: boolean | null, win: Window = window): void {
  try {
    if (!win.localStorage) return;
    if (pref === null) win.localStorage.removeItem(ARENA_STORAGE_KEY);
    else win.localStorage.setItem(ARENA_STORAGE_KEY, pref ? '1' : '0');
  } catch { /* 隐私模式 / 存储被禁用时静默降级 */ }
}

/** 切换 html[data-arena] 并同步动态 theme-color；返回当前是否处于沉浸态 */
export function setArenaMode(mode: ArenaSurface | null, doc: Document = document, win: Window = window): boolean {
  const html = doc.documentElement;
  const meta = doc.querySelector('meta[name="theme-color"]');
  if (themeCache.html !== html) {
    themeCache.html = html;
    themeCache.value = meta ? meta.getAttribute('content') : null;
  }
  const plan = planArenaAttributes(themeCache.value, mode, isArenaEnabledInBrowser(win));
  if (plan.dataArena) html.setAttribute('data-arena', plan.dataArena);
  else html.removeAttribute('data-arena');
  if (meta) meta.setAttribute('content', plan.themeColor);
  return plan.dataArena !== null;
}
