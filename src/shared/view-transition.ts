/**
 * T8 跨页连续转场（Cross-document View Transitions）核心与生命周期接线
 * ----------------------------------------------------------------
 * 设计约束：
 *  1. 仅对白名单稳定 DOM 页（首页 + 8 款模式选择大厅）生效；对局页、带 ?mode/?room/?join 页一律不启用。
 *  2. 不监听点击、不 preventDefault、不 pushState：Firefox / 旧版 Safari 不支持跨页 VT 时自然普通整页跳转。
 *  3. pageswap / pagereveal 中分配唯一 view-transition-name（同名绝不落在两个元素上，不在视口内的元素不命名）。
 *  4. pagehide（含 bfcache persisted=true）、pagereveal 无 VT、reveal、transition.finished（含 reject）全部清理 name，
 *     防止 bfcache 恢复残留 name 导致后续 InvalidStateError 或假死。
 *  5. 系统 prefers-reduced-motion 或站内 data-motion="reduced" 时主动 skipTransition()，退回无动画跳转。
 */

export const VT_NAMES = {
  brand: 'vt-brand',
  main: 'vt-main',
} as const;

const VT_MARK = 'data-vt-name';
const LOCALE_PREFIX_RE = /^\/(?:en|zh|ja|es|fr|de)(?=\/)/;
const LOCALE_HOME_RE = /^\/(?:en|zh|ja|es|fr|de)$/;
const LOBBY_RE = /^\/games\/(chess|gomoku|tictactoe|connect4|reversi|go|xiangqi|checkers)\/lobby$/;
const BLOCKED_PARAMS = ['mode', 'room', 'join'];

interface VTEventLike {
  viewTransition?: {
    ready?: Promise<unknown>;
    finished?: Promise<unknown>;
    skipTransition?: () => void;
  } | null;
  destination?: { url?: string } | null;
  url?: string;
}

interface WindowWithFlag extends Window {
  __bdT8ViewTransitionWired?: boolean;
}

/** 白名单路径判定（search 带 mode/room/join 参数一律视为非稳定对局态，排除） */
export function isViewTransitionPath(pathname: string, search = ''): boolean {
  try {
    const q = new URLSearchParams(search || '');
    for (const key of BLOCKED_PARAMS) {
      if (q.get(key) !== null) return false;
    }
  } catch {
    return false;
  }
  let p = (pathname || '/').toLowerCase();
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
  if (p === '') p = '/';
  if (p === '/' || LOCALE_HOME_RE.test(p)) return true;
  const stripped = p.replace(LOCALE_PREFIX_RE, '') || '/';
  return LOBBY_RE.test(stripped);
}

/** 是否启用低动效（系统媒体查询 + 站内 data-motion 属性 + 本地存储兜底） */
export function isReducedMotion(doc: Document, win: Window): boolean {
  try {
    if (typeof win.matchMedia === 'function' && win.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
  } catch { /* 忽略 */ }
  try {
    if (doc.documentElement && doc.documentElement.getAttribute('data-motion') === 'reduced') return true;
  } catch { /* 忽略 */ }
  try {
    if (typeof win.localStorage !== 'undefined' && win.localStorage.getItem('arena-motion') === 'reduced') return true;
  } catch { /* 忽略 */ }
  return false;
}

function isNameable(el: Element | null | undefined, vw: number, vh: number, doc: Document): el is HTMLElement {
  if (!el || !(el as HTMLElement).style) return false;
  if (el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true') return false;
  const win = doc.defaultView;
  if (win && typeof win.getComputedStyle === 'function') {
    const cs = win.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
  }
  if (typeof el.getBoundingClientRect !== 'function') return false;
  const r = el.getBoundingClientRect();
  if (r.width < 1 || r.height < 1) return false;
  return r.right > 0 && r.bottom > 0 && r.left < vw && r.top < vh;
}

/** 清理当前文档上所有由本模块分配的 view-transition-name 与标记 */
export function clearViewTransitionNames(doc: Document): void {
  const marked = Array.from(doc.querySelectorAll('[' + VT_MARK + ']'));
  for (const node of marked) {
    const el = node as HTMLElement;
    if (el.style && typeof el.style.removeProperty === 'function') {
      el.style.removeProperty('view-transition-name');
    }
    el.removeAttribute(VT_MARK);
  }
}

/**
 * 为当前页分配「品牌铬层 vt-brand + 主内容 vt-main」两组稳定语义名。
 * 先清旧名再逐个挑选：每个名字全局唯一、仅选可见且在视口内的一个节点。
 */
export function assignViewTransitionNames(doc: Document, win?: Window | null): string[] {
  clearViewTransitionNames(doc);
  const w = win || doc.defaultView;
  const vw = (w && w.innerWidth) || 1024;
  const vh = (w && w.innerHeight) || 768;
  const used = new Set<Element>();
  const names: string[] = [];

  const apply = (el: Element, name: string): void => {
    const h = el as HTMLElement;
    used.add(el);
    h.style.setProperty('view-transition-name', name);
    h.setAttribute(VT_MARK, name);
    names.push(name);
  };

  const brandCandidates = Array.from(
    doc.querySelectorAll('.topbar .logo, .sb-top .logo, header .logo, aside.sidebar .logo'),
  );
  for (const c of brandCandidates) {
    if (isNameable(c, vw, vh, doc) && !used.has(c)) {
      apply(c, VT_NAMES.brand);
      break;
    }
  }

  const mains = Array.from(doc.querySelectorAll('main'));
  for (const m of mains) {
    if (!used.has(m) && isNameable(m, vw, vh, doc)) {
      apply(m, VT_NAMES.main);
      break;
    }
  }

  return names;
}

function safeSkip(vt: NonNullable<VTEventLike['viewTransition']>): void {
  try {
    if (typeof vt.skipTransition === 'function') vt.skipTransition();
  } catch { /* 已开始/已跳过时忽略 */ }
}

function settleCleanup(vt: NonNullable<VTEventLike['viewTransition']>, doc: Document): void {
  const done = (): void => clearViewTransitionNames(doc);
  const noop = (): void => {};
  // ready / finished 拒绝兜底必须在所有分支（含 skipTransition / 提前 return）之前挂上，
  // 防止跨页中止或主动跳过时产生未处理的 Promise rejection。
  try {
    if (vt.ready && typeof vt.ready.then === 'function') vt.ready.then(noop, noop);
    if (vt.finished && typeof vt.finished.then === 'function') vt.finished.then(done, done);
  } catch { /* 忽略 */ }
}

function resolveDestUrl(ev: VTEventLike): string {
  if (ev.destination && typeof ev.destination.url === 'string') return ev.destination.url;
  if (typeof ev.url === 'string') return ev.url;
  return '';
}

export function handlePageSwap(ev: VTEventLike, win: Window, doc: Document): void {
  const vt = ev ? ev.viewTransition : null;
  if (!vt) {
    clearViewTransitionNames(doc);
    return;
  }
  settleCleanup(vt, doc);
  if (!isViewTransitionPath(win.location.pathname, win.location.search)) {
    clearViewTransitionNames(doc);
    return;
  }
  const rawDest = resolveDestUrl(ev);
  if (rawDest) {
    try {
      const u = new URL(rawDest, win.location.href);
      if (!isViewTransitionPath(u.pathname, u.search)) {
        clearViewTransitionNames(doc);
        return;
      }
    } catch { /* URL 解析失败按保守策略：仍只给当前白名单页命名，浏览器对端 opt-in 自动兜底 */ }
  }
  if (isReducedMotion(doc, win)) {
    clearViewTransitionNames(doc);
    safeSkip(vt);
    return;
  }
  assignViewTransitionNames(doc, win);
}

export function handlePageReveal(ev: VTEventLike, win: Window, doc: Document): void {
  // 无条件先清一遍：覆盖 bfcache persisted 恢复 DOM 中残留的 inline name
  clearViewTransitionNames(doc);
  const vt = ev ? ev.viewTransition : null;
  if (!vt) return;
  settleCleanup(vt, doc);
  if (!isViewTransitionPath(win.location.pathname, win.location.search)) return;
  if (isReducedMotion(doc, win)) {
    safeSkip(vt);
    return;
  }
  assignViewTransitionNames(doc, win);
}

/** pagehide 统一清理（bfcache persisted=true 与正常卸载均调用；persisted 语义由调用方事件承载） */
export function handlePageHide(doc: Document): void {
  clearViewTransitionNames(doc);
}

/** 幂等挂载；非白名单路径直接返回 false（零监听器开销） */
function onUnhandledRejection(ev: PromiseRejectionEvent): void {
  try {
    const reason = ev.reason as { name?: string; message?: string } | null | undefined;
    const name = reason && reason.name ? String(reason.name) : '';
    const msg = reason && typeof reason.message === 'string' ? reason.message : String(reason || '');
    // Cross-document VT aborts (destination opted out after pageswap, or page already revealed)
    // reject a browser-internal promise not exposed as ready/finished. Suppress only that abort.
    if (name === 'InvalidStateError' && msg.indexOf('Transition was aborted') !== -1) {
      ev.preventDefault();
    }
  } catch { /* ignore */ }
}

export function initViewTransitions(win?: Window, doc?: Document): boolean {
  const w = (win || (typeof window !== 'undefined' ? window : null)) as WindowWithFlag | null;
  const d = doc || (typeof document !== 'undefined' ? document : null);
  if (!w || !d) return false;
  if (w.__bdT8ViewTransitionWired) return true;
  if (!isViewTransitionPath(w.location.pathname, w.location.search)) return false;

  w.addEventListener('pageswap', (ev) => handlePageSwap(ev as unknown as VTEventLike, w, d));
  w.addEventListener('pagereveal', (ev) => handlePageReveal(ev as unknown as VTEventLike, w, d));
  w.addEventListener('pagehide', (ev) => {
    // persisted 显式分支同样走幂等清理，确保 bfcache 快照无 name 残留
    const persisted = Boolean((ev as PageTransitionEvent).persisted);
    void persisted;
    handlePageHide(d);
  });
  w.addEventListener('reveal', () => clearViewTransitionNames(d));
  w.addEventListener('unhandledrejection', onUnhandledRejection);
  w.__bdT8ViewTransitionWired = true;
  return true;
}
