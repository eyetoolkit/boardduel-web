/**
 * 减少动态效果（Reduce Motion）双通道开关：
 *   - 站内显式偏好 localStorage['arena-motion'] = 'reduced' | 'full'
 *   - 未显式设置时回退系统 matchMedia('(prefers-reduced-motion: reduce)')
 *   - 统一在 <html data-motion="reduced|full"> 落地，供 CSS 与 JS 动画共同读取
 */
export type MotionPreference = 'full' | 'reduced';
export type MotionSetting = MotionPreference | 'system';
export const MOTION_STORAGE_KEY = 'arena-motion';

export function resolveMotionPreference(opts: { stored?: string | null; systemReduced?: boolean } = {}): MotionPreference {
  const s = (opts.stored ?? '').trim().toLowerCase();
  if (s === 'reduced' || s === 'on' || s === '1') return 'reduced';
  if (s === 'full' || s === 'off' || s === '0') return 'full';
  return opts.systemReduced ? 'reduced' : 'full';
}

export interface MotionEnv {
  root: {
    getAttribute(name: string): string | null;
    setAttribute(name: string, value: string): void;
  };
  storage?: {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
  } | null;
  matchMedia?: ((query: string) => { matches: boolean }) | null;
}

function readStored(env: MotionEnv): string | null {
  try { return env.storage ? env.storage.getItem(MOTION_STORAGE_KEY) : null; } catch { return null; }
}

function systemReduced(env: MotionEnv): boolean {
  try { return env.matchMedia ? Boolean(env.matchMedia('(prefers-reduced-motion: reduce)').matches) : false; } catch { return false; }
}

export function applyMotionAttribute(env: MotionEnv): MotionPreference {
  const pref = resolveMotionPreference({ stored: readStored(env), systemReduced: systemReduced(env) });
  env.root.setAttribute('data-motion', pref);
  return pref;
}

export function setStoredMotionPreference(setting: MotionSetting, env: MotionEnv): MotionPreference {
  try {
    if (env.storage) {
      if (setting === 'system') env.storage.removeItem(MOTION_STORAGE_KEY);
      else env.storage.setItem(MOTION_STORAGE_KEY, setting);
    }
  } catch { /* 忽略禁用存储异常，仅内存态生效 */ }
  return applyMotionAttribute(env);
}

function browserEnv(doc?: Document, win?: Window): MotionEnv | null {
  const d = doc ?? (typeof document !== 'undefined' ? document : undefined);
  const w = win ?? (typeof window !== 'undefined' ? window : undefined);
  if (!d || !w || !d.documentElement) return null;
  return {
    root: d.documentElement,
    storage: (() => { try { return w.localStorage; } catch { return null; } })(),
    matchMedia: typeof w.matchMedia === 'function' ? (q: string) => w.matchMedia(q) : null,
  };
}

export function getMotionPref(doc?: Document, win?: Window): MotionPreference {
  const env = browserEnv(doc, win);
  if (!env) return 'full';
  return resolveMotionPreference({ stored: readStored(env), systemReduced: systemReduced(env) });
}

export function applyMotionPref(doc?: Document, win?: Window): MotionPreference {
  const env = browserEnv(doc, win);
  return env ? applyMotionAttribute(env) : 'full';
}

export function setMotionPref(setting: MotionSetting, doc?: Document, win?: Window): MotionPreference {
  const env = browserEnv(doc, win);
  return env ? setStoredMotionPreference(setting, env) : 'full';
}
