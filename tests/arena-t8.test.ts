import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  VT_NAMES,
  isViewTransitionPath,
  isReducedMotion,
  assignViewTransitionNames,
  clearViewTransitionNames,
  handlePageSwap,
  handlePageReveal,
  handlePageHide,
  initViewTransitions,
} from '../src/shared/view-transition.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const LANGS = ['en', 'zh', 'ja', 'es', 'fr', 'de'] as const;
const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}]/u;

function fakeEl(opts: { x?: number; y?: number; w?: number; h?: number; display?: string; hidden?: boolean } = {}) {
  const props: Record<string, string> = {};
  const attrs: Record<string, string> = {};
  if (opts.hidden) attrs['hidden'] = '';
  const el = {
    style: {
      setProperty(k: string, v: string) { props[k] = v; },
      removeProperty(k: string) { delete props[k]; },
      getPropertyValue(k: string) { return props[k] || ''; },
    },
    setAttribute(k: string, v: string) { attrs[k] = String(v); },
    getAttribute(k: string) { return k in attrs ? attrs[k] : null; },
    hasAttribute(k: string) { return k in attrs; },
    removeAttribute(k: string) { delete attrs[k]; },
    getBoundingClientRect() {
      const x = opts.x ?? 10, y = opts.y ?? 10, w = opts.w ?? 200, h = opts.h ?? 60;
      return { x, y, width: w, height: h, left: x, top: y, right: x + w, bottom: y + h };
    },
    _props: props,
    _attrs: attrs,
    _display: opts.display || 'block',
  };
  return el;
}

function fakeDoc(opts: { sidebarVisible?: boolean; mainRect?: { x: number; y: number; w: number; h: number } } = {}) {
  const desktop = opts.sidebarVisible !== false;
  const topLogo = fakeEl(desktop ? { x: 0, y: 0, w: 0, h: 0 } : { x: 20, y: 8, w: 120, h: 32 });
  const sbLogo = fakeEl(opts.sidebarVisible === false ? { x: -260, y: 10, w: 120, h: 32 } : { x: 20, y: 20, w: 120, h: 32 });
  const mr = opts.mainRect || { x: 0, y: 80, w: 1200, h: 700 };
  const main = fakeEl(mr);
  const all: ReturnType<typeof fakeEl>[] = [topLogo, sbLogo, main];
  const doc = {
    documentElement: { getAttribute: (k: string) => (k === 'data-motion' ? null : null) },
    defaultView: { getComputedStyle: (el: any) => ({ display: el._display, visibility: 'visible' }) },
    querySelectorAll(sel: string) {
      if (sel === `[data-vt-name]`) return all.filter((e) => e.hasAttribute('data-vt-name'));
      if (sel.includes('.topbar .logo')) return [topLogo, sbLogo];
      if (sel === 'main') return [main];
      return [];
    },
    _els: { topLogo, sbLogo, main },
  };
  return doc as unknown as Document & { _els: typeof all extends never ? never : Record<string, ReturnType<typeof fakeEl>> };
}

function fakeWin(pathname = '/', search = '') {
  const handlers: Record<string, Array<(ev: any) => void>> = {};
  const w = {
    location: { pathname, search, href: `https://www.boardduel.com${pathname}${search}` },
    innerWidth: 1440,
    innerHeight: 900,
    addEventListener(type: string, fn: (ev: any) => void) {
      (handlers[type] ||= []).push(fn);
    },
    matchMedia(q: string) { return { matches: false, media: q }; },
    _handlers: handlers,
  };
  return w as unknown as Window & { _handlers: Record<string, Array<(ev: any) => void>> };
}

test('T8 VT 白名单：仅首页/大厅且无 mode/room/join 参数', () => {
  assert.equal(isViewTransitionPath('/'), true);
  assert.equal(isViewTransitionPath('/games/chess/lobby/'), true);
  assert.equal(isViewTransitionPath('/games/xiangqi/lobby', '?lang=zh'), true);
  assert.equal(isViewTransitionPath('/zh/', '?lang=zh'), true);
  for (const bad of ['/games/chess/', '/train', '/train.html', '/battle', '/rank/']) {
    assert.equal(isViewTransitionPath(bad), false, `${bad} 不得进白名单`);
  }
  for (const q of ['?mode=ai', '?mode=solo', '?room=ABC123', '?join=1', '?lang=zh&mode=friend']) {
    assert.equal(isViewTransitionPath('/games/chess/lobby/', q), false, `${q} 必须排除`);
  }
});

test('T8 VT 命名唯一性：隐藏侧栏 logo 不命名、桌面选侧栏 logo、重复分配幂等', () => {
  const mobileDoc = fakeDoc({ sidebarVisible: false });
  const mNames = assignViewTransitionNames(mobileDoc, fakeWin());
  assert.deepEqual(mNames, [VT_NAMES.brand, VT_NAMES.main]);
  assert.equal(mobileDoc._els.topLogo._props['view-transition-name'], 'vt-brand');
  assert.equal(mobileDoc._els.sbLogo._props['view-transition-name'] || '', '');
  assert.equal(mobileDoc._els.main._props['view-transition-name'], 'vt-main');

  // 重复调用不叠加、无重名
  assignViewTransitionNames(mobileDoc, fakeWin());
  const names = [mobileDoc._els.topLogo, mobileDoc._els.sbLogo, mobileDoc._els.main]
    .map((e) => e._props['view-transition-name'])
    .filter(Boolean);
  assert.equal(new Set(names).size, names.length, '同名 view-transition-name 绝不重复');

  const deskDoc = fakeDoc({ sidebarVisible: true });
  assignViewTransitionNames(deskDoc, fakeWin());
  assert.equal(deskDoc._els.sbLogo._props['view-transition-name'], 'vt-brand');
  assert.equal(deskDoc._els.topLogo._props['view-transition-name'] || '', '');

  clearViewTransitionNames(deskDoc);
  assert.equal(deskDoc._els.sbLogo._props['view-transition-name'] || '', '');
  assert.equal(deskDoc._els.main.hasAttribute('data-vt-name'), false);
});

test('T8 pageswap/pagereveal/bfcache persisted 清理与低动效 skipTransition', async () => {
  let skipped = 0;
  const doc = fakeDoc();
  const win = fakeWin('/games/chess/lobby/');
  handlePageSwap({ viewTransition: { finished: Promise.resolve(), skipTransition() { skipped++; } }, destination: { url: 'https://www.boardduel.com/' } } as any, win, doc);
  assert.equal(doc._els.main._props['view-transition-name'], 'vt-main');
  handlePageHide(doc); // pagehide persisted=true 同样调用此清理
  assert.equal(doc._els.main._props['view-transition-name'] || '', '', 'pagehide 后必须清空 name');

  // 跳转到非白名单对局页：不分配 name
  handlePageSwap({ viewTransition: { finished: Promise.resolve() }, destination: { url: 'https://www.boardduel.com/games/chess/?mode=ai' } } as any, win, doc);
  assert.equal(doc._els.main._props['view-transition-name'] || '', '');

  // pagereveal 带 VT 正常分配；bfcache 恢复无 VT 时清理
  handlePageReveal({ viewTransition: { finished: Promise.resolve() } } as any, win, doc);
  assert.equal(doc._els.main._props['view-transition-name'], 'vt-main');
  handlePageReveal({} as any, win, doc);
  assert.equal(doc._els.main._props['view-transition-name'] || '', '');

  // 低动效：主动 skipTransition 且不留 name
  (win as any).matchMedia = (q: string) => ({ matches: q.includes('prefers-reduced-motion'), media: q });
  assert.equal(isReducedMotion(doc, win), true);
  handlePageSwap({ viewTransition: { ready: Promise.reject(new Error('aborted')), finished: Promise.reject(new Error('aborted')), skipTransition() { skipped++; } } } as any, win, doc);
  assert.equal(skipped, 1);
  assert.equal(doc._els.main._props['view-transition-name'] || '', '');
  await new Promise((r) => setTimeout(r, 20)); // 若 ready/finished 未挂拒绝兜底，此处触发 unhandledRejection 使测试失败

  // 非白名单页 init 不挂监听；白名单页幂等挂监听且无点击拦截器
  const nonWl = fakeWin('/games/chess/', '?mode=ai');
  assert.equal(initViewTransitions(nonWl, doc), false);
  assert.equal(Object.keys(nonWl._handlers).length, 0);

  const wlWin = fakeWin('/', '');
  assert.equal(initViewTransitions(wlWin, doc), true);
  assert.equal(initViewTransitions(wlWin, doc), true);
  assert.deepEqual(Object.keys(wlWin._handlers).sort(), ['pagehide', 'pageswap', 'pagereveal', 'reveal', 'unhandledrejection'].sort());
  const src = read('src/shared/view-transition.ts');
  assert.ok(!src.includes("addEventListener('click'") && !src.includes('addEventListener("click"'), 'VT 模块绝不监听点击');
  assert.ok(src.includes('Transition was aborted') && src.includes('unhandledrejection'));
  assert.ok(!/\.pushState\s*\(/.test(src), 'VT 模块不做 pushState 伪路由');
});

test('T8 VT CSS 与 HTML 白名单挂载契约：内联 @view-transition 仅在白名单 HTML', () => {
  assert.ok(!fs.existsSync(path.join(ROOT, 'public/css/view-transition.css')), '不再依赖外链 VT CSS');

  const whitelist = ['index.html', ...['chess', 'gomoku', 'tictactoe', 'connect4', 'reversi', 'go', 'xiangqi', 'checkers'].map((g) => `games/${g}/lobby/index.html`)];
  for (const rel of whitelist) {
    const html = read(rel);
    assert.ok(!html.includes('/css/view-transition.css'), `${rel} 不得再挂外链 view-transition.css`);
    const m = html.match(/<style data-vt-opt-in>([\s\S]*?)<\/style>/);
    assert.ok(m, `${rel} 缺内联 data-vt-opt-in 样式`);
    assert.ok(m[1].includes('@view-transition') && m[1].includes('navigation: auto'), `${rel} 内联样式缺 opt-in`);
    assert.ok(m[1].includes('@media (prefers-reduced-motion: reduce)'), `${rel} 内联样式缺低动效规则`);
    assert.ok(!m[1].includes('@layer'), `${rel} 内联样式不应使用 @layer`);
    assert.ok(html.includes('dictVersion:91'), `${rel} dictVersion 未同步 91`);
  }
  for (const non of ['games/chess/index.html', 'games/sudoku/index.html', 'public/train.html']) {
    if (fs.existsSync(path.join(ROOT, non))) {
      assert.ok(!read(non).includes('data-vt-opt-in') && !read(non).includes('/css/view-transition.css'), `${non} 非白名单不得挂 VT opt-in`);
    }
  }
});

test('T8 Cookie 胶囊覆盖层：挂在共享 consent.css 之后，reject 不弱化、≥44px', () => {
  const css = read('public/css/consent-pill.css');
  assert.ok(css.includes('border-radius: 999px !important'));
  assert.ok(css.includes('opacity: 1 !important'));
  assert.ok(css.includes('min-height: 44px !important'));
  assert.ok(css.includes('.dc-reject'));
  assert.ok(css.includes('.dc-accept'));

  function walk(d: string): string[] {
    const out: string[] = [];
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (['node_modules', 'dist', '.git', 'legacy', '_archive'].includes(e.name) || e.name.startsWith('_build-verify')) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) out.push(...walk(p));
      else if (e.name.endsWith('.html')) out.push(p);
    }
    return out;
  }
  let n = 0;
  for (const f of walk(ROOT)) {
    const html = fs.readFileSync(f, 'utf8');
    if (!html.includes('/shared/consent.css')) continue;
    n++;
    assert.ok(html.includes('/css/consent-pill.css'), `${path.relative(ROOT, f)} 漏挂 consent-pill.css`);
    assert.ok(html.indexOf('/shared/consent.css') < html.indexOf('/css/consent-pill.css'), `${path.relative(ROOT, f)} 覆盖层顺序错误`);
  }
  assert.ok(n >= 30, `覆盖页数异常：${n}`);
});

test('T8 大厅侧栏中英混杂与 Coin Shop 🪙 治理：既有 i18n 键齐全且词典干净', () => {
  const lobbies = ['chess', 'gomoku', 'tictactoe', 'connect4', 'reversi', 'go', 'xiangqi', 'checkers'];
  for (const g of lobbies) {
    const html = read(`games/${g}/lobby/index.html`);
    const aside = html.slice(html.indexOf('<aside class="sidebar"'), html.indexOf('</aside>'));
    assert.ok(!aside.includes('🪙'), `${g} 侧栏仍含 🪙`);
    assert.ok(!aside.includes('>Coin Shop<'), `${g} 侧栏仍写死 Coin Shop`);
    for (const key of ['nav.home', 'sidebar.group_games', 'sidebar.group_site', 'nav.tournament', 'nav.leaderboard', 'mp.my_stats', 'nav.shop', 'home_v2.how_to_play', 'home_v2.play_now']) {
      assert.ok(aside.includes(`data-i18n="${key}"`), `${g} 侧栏缺 ${key}`);
    }
  }
  for (const lang of LANGS) {
    const d = JSON.parse(read(`public/i18n/${lang}.json`));
    assert.equal(d.membership.nav_brand, 'BoardDuel', `${lang} nav_brand 串站品牌`);
    for (const k of ['nav_brand', 'h1', 'tab_quests', 'tab_history', 'tab_leaderboard', 'coins_balance']) {
      assert.ok(!EMOJI_RE.test(d.membership[k]), `${lang} membership.${k} 仍带 emoji`);
    }
    for (const key of ['nav.home', 'nav.tournament', 'nav.leaderboard', 'nav.shop', 'home_v2.coin_shop', 'home_v2.play_now', 'sidebar.group_games', 'sidebar.group_site']) {
      const [ns, kk] = key.split('.');
      assert.ok(d[ns] && typeof d[ns][kk] === 'string' && d[ns][kk].length > 0, `${lang} 缺键 ${key}`);
    }
  }
  // ja 半英文残留治理
  const ja = JSON.parse(read('public/i18n/ja.json'));
  assert.ok(!/[A-Za-z]{3,}/.test(ja.membership.tab_history.replace('BoardDuel', '')), 'ja tab_history 半英文残留');
  assert.equal(read('shop/index.html').includes('dictVersion:91'), true);
});


test('T8 unhandledrejection 精准兜底仅拦截跨页 VT 中止异常，其他错误照常上报', () => {
  const doc = fakeDoc();
  const wl = fakeWin('/', '');
  assert.equal(initViewTransitions(wl, doc), true);
  const fns = (wl as any)._handlers.unhandledrejection || [];
  assert.equal(fns.length, 1);
  let prevented = 0;
  fns[0]({ reason: { name: 'InvalidStateError', message: 'Transition was aborted because of invalid state. Page already revealed' }, preventDefault() { prevented++; } });
  assert.equal(prevented, 1);
  fns[0]({ reason: { name: 'InvalidStateError', message: 'Transition was aborted because of invalid state. ViewTransition opt-in disabled' }, preventDefault() { prevented++; } });
  assert.equal(prevented, 2);
  fns[0]({ reason: new Error('real app bug'), preventDefault() { prevented++; } });
  fns[0]({ reason: { name: 'InvalidStateError', message: 'Some other state error' }, preventDefault() { prevented++; } });
  assert.equal(prevented, 2);
});
