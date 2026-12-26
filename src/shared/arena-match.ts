/**
 * Arena 对局沉浸外壳（外挂 fixed HUD / Dock / Bottom Sheet，绝不挪动原 DOM）
 * - 原按钮仅通过 el.click() 代理触发，业务逻辑、id、快捷键与 T1 Esc 守卫保持不变
 * - `?arena=0` 逃生开关优先级最高：一旦命中不挂 `data-arena`，HUD/Dock/环境光全隐藏
 * - Bottom Sheet 懒创建、关闭即移除，打开期间对背景设置 inert 并做 Tab 焦点圈定
 */
import { arenaIcon } from './arena-icons.ts';
import type { ArenaIconName } from './arena-icons.ts';
import { resolveArenaEnabled, setArenaMode } from './arena-mode.ts';
import type { MotionSetting } from './motion-pref.ts';

export type TextValue = string | (() => string);

export interface ArenaDockItem {
  id: string;
  icon: ArenaIconName;
  label: TextValue;
  danger?: boolean;
  hidden?: () => boolean;
  disabled?: () => boolean;
  onSelect: () => void;
}

export interface ArenaSheetItem {
  id: string;
  icon: ArenaIconName;
  label: TextValue;
  /** 布尔值存在时渲染为 role="switch" 开关行 */
  checked?: boolean;
  danger?: boolean;
  /** 默认 true：点选后关闭 Sheet；开关项传 false 保持打开并原位刷新 */
  closeOnSelect?: boolean;
  /** 关闭后是否还原焦点到打开者（「退出对局」类后续自己接管焦点时传 false） */
  restoreFocus?: boolean;
  onSelect: () => void;
}

export interface ArenaShellLabels {
  back?: TextValue;
  more?: TextValue;
  close?: TextValue;
  hudRegion?: TextValue;
  dockRegion?: TextValue;
}

export interface ArenaShellOptions {
  isActive: () => boolean;
  isMatchScreen: () => boolean;
  statusText: () => string;
  onBack: () => void;
  dockItems: ArenaDockItem[];
  sheetItems: () => ArenaSheetItem[];
  sheetTitle?: TextValue;
  labels?: ArenaShellLabels;
  doc?: Document;
  win?: Window;
}

export interface ArenaShellHandle {
  sync: () => void;
  openSheet: () => void;
  closeSheet: (opts?: { restoreFocus?: boolean }) => void;
  isSheetOpen: () => boolean;
  destroy: () => void;
}

export interface ShellVisibilityPlan {
  arenaMatch: boolean;
  ambientHidden: boolean;
  hudHidden: boolean;
  dockHidden: boolean;
}

/* ---------- 纯函数（可在 Node 单测直接验证） ---------- */

export function resolveText(v: TextValue): string {
  return typeof v === 'function' ? v() : v;
}

export function computeDockButtonState(
  item: Pick<ArenaDockItem, 'label' | 'hidden' | 'disabled'>,
): { hidden: boolean; disabled: boolean; label: string } {
  return {
    hidden: item.hidden ? Boolean(item.hidden()) : false,
    disabled: item.disabled ? Boolean(item.disabled()) : false,
    label: resolveText(item.label),
  };
}

export function computeShellVisibility(
  arenaEnabled: boolean,
  activeRequested: boolean,
  matchVisible: boolean,
): ShellVisibilityPlan {
  const arenaMatch = Boolean(arenaEnabled && activeRequested);
  const inMatch = Boolean(arenaMatch && matchVisible);
  return {
    arenaMatch,
    ambientHidden: !arenaMatch,
    hudHidden: !inMatch,
    dockHidden: !inMatch,
  };
}

export function computeTrappedFocusIndex(currentIndex: number, delta: 1 | -1, count: number): number {
  if (count <= 0) return -1;
  if (currentIndex < 0) return delta > 0 ? 0 : count - 1;
  return (currentIndex + delta + count) % count;
}

export function shouldInterceptSheetKey(key: string, sheetOpen: boolean): boolean {
  return sheetOpen && (key === 'Escape' || key === 'Tab');
}

export type ArenaMotionToggleSetting = MotionSetting;

/* ---------- 浏览器挂载 ---------- */

export function mountArenaShell(opts: ArenaShellOptions): ArenaShellHandle {
  const doc = opts.doc ?? document;
  const win = opts.win ?? window;
  const labels = opts.labels ?? {};

  const ambient = doc.createElement('div');
  ambient.className = 'arena-ambient';
  ambient.setAttribute('aria-hidden', 'true');
  ambient.hidden = true;
  ambient.innerHTML = '<div class="arena-ambient-blob is-a"></div><div class="arena-ambient-blob is-b"></div>';

  const hud = doc.createElement('header');
  hud.className = 'arena-hud';
  hud.hidden = true;

  const backBtn = doc.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'arena-icon-btn arena-hud-back';
  backBtn.innerHTML = arenaIcon('back', { size: 20 });

  const statusPill = doc.createElement('span');
  statusPill.className = 'arena-pill arena-hud-status';
  const statusDot = doc.createElement('span');
  statusDot.className = 'arena-status-dot';
  statusDot.setAttribute('aria-hidden', 'true');
  const statusText = doc.createElement('span');
  statusText.className = 'arena-hud-status-text';
  statusPill.append(statusDot, statusText);

  const moreBtn = doc.createElement('button');
  moreBtn.type = 'button';
  moreBtn.className = 'arena-icon-btn arena-hud-more';
  moreBtn.setAttribute('aria-haspopup', 'dialog');
  moreBtn.innerHTML = arenaIcon('more', { size: 22 });
  hud.append(backBtn, statusPill, moreBtn);

  const dock = doc.createElement('nav');
  dock.className = 'arena-dock';
  dock.hidden = true;
  const dockRefs: Array<{ item: ArenaDockItem; btn: HTMLButtonElement; labelEl: HTMLSpanElement }> = [];
  for (const item of opts.dockItems) {
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'arena-btn arena-dock-btn' + (item.danger ? ' is-danger' : '');
    btn.dataset.dockId = item.id;
    const ico = doc.createElement('span');
    ico.className = 'arena-dock-ico';
    ico.setAttribute('aria-hidden', 'true');
    ico.innerHTML = arenaIcon(item.icon, { size: 20 });
    const labelEl = doc.createElement('span');
    labelEl.className = 'arena-dock-label';
    btn.append(ico, labelEl);
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      item.onSelect();
      sync();
    });
    dock.appendChild(btn);
    dockRefs.push({ item, btn, labelEl });
  }

  doc.body.append(ambient, hud, dock);

  interface SheetRefs {
    backdrop: HTMLDivElement;
    sheet: HTMLElement;
    list: HTMLDivElement;
    closeBtn: HTMLButtonElement;
    previousFocus: HTMLElement | null;
  }
  let sheet: SheetRefs | null = null;
  let currentSheetItems: ArenaSheetItem[] = [];
  let inertedNodes: HTMLElement[] = [];
  let lastActive: boolean | undefined;
  let destroyed = false;

  const setInert = (el: HTMLElement, on: boolean) => {
    if (on) el.setAttribute('inert', '');
    else el.removeAttribute('inert');
  };

  function onSheetKeydown(e: KeyboardEvent): void {
    if (!sheet || !shouldInterceptSheetKey(e.key, true)) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeSheet();
      return;
    }
    const buttons = Array.from(sheet.sheet.querySelectorAll<HTMLButtonElement>('button:not([disabled])')).filter((b) => !b.hidden);
    const idx = buttons.indexOf(doc.activeElement as HTMLButtonElement);
    const next = computeTrappedFocusIndex(idx, e.shiftKey ? -1 : 1, buttons.length);
    e.preventDefault();
    e.stopImmediatePropagation();
    if (next >= 0 && buttons[next]) buttons[next].focus({ preventScroll: true });
  }

  function renderSheetRows(focusId?: string): void {
    if (!sheet) return;
    currentSheetItems = opts.sheetItems();
    sheet.list.textContent = '';
    for (const item of currentSheetItems) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'arena-sheet-item'
        + (item.danger ? ' is-danger' : '')
        + (item.checked ? ' is-on' : '');
      btn.dataset.itemId = item.id;
      if (typeof item.checked === 'boolean') {
        btn.setAttribute('role', 'switch');
        btn.setAttribute('aria-checked', item.checked ? 'true' : 'false');
      }

      const main = doc.createElement('span');
      main.className = 'arena-sheet-item-main';
      const ico = doc.createElement('span');
      ico.setAttribute('aria-hidden', 'true');
      ico.style.display = 'inline-flex';
      ico.innerHTML = arenaIcon(item.icon, { size: 20 });
      const label = doc.createElement('span');
      label.textContent = resolveText(item.label);
      main.append(ico, label);
      btn.appendChild(main);

      if (typeof item.checked === 'boolean') {
        const sw = doc.createElement('span');
        sw.className = 'arena-switch';
        sw.setAttribute('aria-hidden', 'true');
        sw.innerHTML = '<span class="arena-switch-knob"></span>';
        btn.appendChild(sw);
      }

      btn.addEventListener('click', () => {
        if (item.closeOnSelect === false) {
          item.onSelect();
          renderSheetRows(item.id);
          sync();
        } else {
          closeSheet({ restoreFocus: item.restoreFocus !== false });
          item.onSelect();
          sync();
        }
      });
      sheet.list.appendChild(btn);
    }
    if (focusId && sheet) {
      const target = sheet.list.querySelector<HTMLButtonElement>(`button[data-item-id="${CSS.escape(focusId)}"]`);
      target?.focus({ preventScroll: true });
    }
  }

  function openSheet(): void {
    if (sheet || destroyed || !opts.isMatchScreen()) return;
    const prevFocus = doc.activeElement instanceof HTMLElement ? doc.activeElement : null;

    const backdrop = doc.createElement('div');
    backdrop.className = 'arena-sheet-backdrop is-open';
    backdrop.setAttribute('aria-hidden', 'true');
    backdrop.addEventListener('click', () => closeSheet());

    const panel = doc.createElement('section');
    panel.className = 'arena-sheet';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', resolveText(opts.sheetTitle ?? 'Settings'));

    const grabber = doc.createElement('div');
    grabber.className = 'arena-sheet-grabber';
    grabber.setAttribute('aria-hidden', 'true');

    const head = doc.createElement('div');
    head.className = 'arena-sheet-head';
    const title = doc.createElement('h2');
    title.className = 'arena-sheet-title';
    title.textContent = resolveText(opts.sheetTitle ?? 'Settings');
    const closeBtn = doc.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'arena-icon-btn';
    closeBtn.setAttribute('aria-label', resolveText(labels.close ?? 'Close'));
    closeBtn.innerHTML = arenaIcon('close', { size: 20 });
    closeBtn.addEventListener('click', () => closeSheet());
    head.append(title, closeBtn);

    const list = doc.createElement('div');
    list.className = 'arena-sheet-list';
    panel.append(grabber, head, list);
    doc.body.append(backdrop, panel);

    sheet = { backdrop, sheet: panel, list, closeBtn, previousFocus: prevFocus };

    inertedNodes = [];
    const main = doc.querySelector<HTMLElement>('.bd-main');
    if (main) { setInert(main, true); inertedNodes.push(main); }
    for (const el of [hud, dock]) { setInert(el, true); inertedNodes.push(el); }

    renderSheetRows();
    closeBtn.focus({ preventScroll: true });
    win.addEventListener('keydown', onSheetKeydown, true);
  }

  function closeSheet(closeOpts?: { restoreFocus?: boolean }): void {
    if (!sheet) return;
    win.removeEventListener('keydown', onSheetKeydown, true);
    const prev = sheet.previousFocus;
    sheet.backdrop.remove();
    sheet.sheet.remove();
    sheet = null;
    for (const el of inertedNodes) setInert(el, false);
    inertedNodes = [];
    if (closeOpts?.restoreFocus !== false && prev && prev.isConnected) {
      prev.focus({ preventScroll: true });
    }
  }

  backBtn.addEventListener('click', () => {
    if (sheet) closeSheet();
    opts.onBack();
  });
  moreBtn.addEventListener('click', () => {
    if (sheet) closeSheet();
    else openSheet();
  });

  function sync(): void {
    if (destroyed) return;
    const enabled = resolveArenaEnabled({
      search: win.location.search,
      stored: (() => { try { return win.localStorage ? win.localStorage.getItem('bd-arena') : null; } catch { return null; } })(),
      defaultEnabled: true,
    });
    const matchVisible = opts.isMatchScreen();
    const plan = computeShellVisibility(enabled, opts.isActive(), matchVisible);

    if (lastActive !== plan.arenaMatch) {
      lastActive = plan.arenaMatch;
      setArenaMode(plan.arenaMatch ? 'match' : null, doc, win);
    }
    ambient.hidden = plan.ambientHidden;
    hud.hidden = plan.hudHidden;
    dock.hidden = plan.dockHidden;

    const st = opts.statusText();
    if (statusText.textContent !== st) {
      statusText.textContent = st;
      statusPill.title = st;
    }
    backBtn.setAttribute('aria-label', resolveText(labels.back ?? 'Back'));
    moreBtn.setAttribute('aria-label', resolveText(labels.more ?? 'Settings'));
    if (labels.hudRegion) hud.setAttribute('aria-label', resolveText(labels.hudRegion));
    if (labels.dockRegion) dock.setAttribute('aria-label', resolveText(labels.dockRegion));

    for (const ref of dockRefs) {
      const s = computeDockButtonState(ref.item);
      if (ref.btn.hidden !== s.hidden) ref.btn.hidden = s.hidden;
      if (ref.btn.disabled !== s.disabled) ref.btn.disabled = s.disabled;
      if (ref.labelEl.textContent !== s.label) ref.labelEl.textContent = s.label;
    }

    if (sheet) {
      const fresh = opts.sheetItems();
      for (const f of fresh) {
        if (typeof f.checked !== 'boolean') continue;
        const row = sheet.list.querySelector<HTMLButtonElement>(`button[data-item-id="${CSS.escape(f.id)}"]`);
        if (!row) continue;
        const val = f.checked ? 'true' : 'false';
        if (row.getAttribute('aria-checked') !== val) {
          row.setAttribute('aria-checked', val);
          row.classList.toggle('is-on', Boolean(f.checked));
        }
      }
      if (sheet.closeBtn) sheet.closeBtn.setAttribute('aria-label', resolveText(labels.close ?? 'Close'));
    }
  }

  const onPageHide = () => { setArenaMode(null, doc, win); };
  const onPageShow = () => { lastActive = undefined; sync(); };
  win.addEventListener('pagehide', onPageHide);
  win.addEventListener('pageshow', onPageShow);

  const timer = win.setInterval(() => sync(), 250);
  sync();

  return {
    sync,
    openSheet,
    closeSheet,
    isSheetOpen: () => sheet !== null,
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      win.clearInterval(timer);
      closeSheet({ restoreFocus: false });
      win.removeEventListener('pagehide', onPageHide);
      win.removeEventListener('pageshow', onPageShow);
      ambient.remove();
      hud.remove();
      dock.remove();
      setArenaMode(null, doc, win);
    },
  };
}
