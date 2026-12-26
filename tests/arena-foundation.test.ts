import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { parseColor, compositeColor, flattenLayers, contrastRatio, meetsAA } from '../src/shared/contrast-math.ts';
import { resolveArenaEnabled, planArenaAttributes, setArenaMode, ARENA_MATCH_THEME_COLOR, ARENA_DEFAULT_LIGHT_THEME_COLOR } from '../src/shared/arena-mode.ts';
import { resolveMotionPreference, applyMotionAttribute, setStoredMotionPreference } from '../src/shared/motion-pref.ts';
import { arenaIcon, ARENA_ICONS, ARENA_ICON_NAMES } from '../src/shared/arena-icons.ts';

const read = (rel: string) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const CSS_FILES = ['src/styles/arena-tokens.css', 'src/styles/arena-skin.css', 'src/styles/arena-ios-feel.css'];
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');

function parseTokens(css: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /(--(?:arena|ambient)-[\w-]+)\s*:\s*([^;]+);/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css))) out[m[1]] = m[2].trim();
  return out;
}

test('contrast-math: hex/rgba 解析、alpha 合成与 WCAG 基准比值正确', () => {
  assert.deepEqual(parseColor('#FFF'), { r: 255, g: 255, b: 255, a: 1 });
  assert.deepEqual(parseColor('#0B0D1A'), { r: 11, g: 13, b: 26, a: 1 });
  const rgba = parseColor('rgba(20, 22, 38, 0.88)');
  assert.equal(rgba.a, 0.88);
  assert.throws(() => parseColor('not-a-color'));

  const whiteOnBlack = contrastRatio('#FFFFFF', '#000000');
  assert.ok(Math.abs(whiteOnBlack - 21) < 0.01);
  const halfWhiteOverBlack = contrastRatio('rgba(255,255,255,0.5)', '#000000');
  assert.ok(halfWhiteOverBlack > 5 && halfWhiteOverBlack < 5.5);

  const comp = compositeColor(parseColor('rgba(255,0,0,0.5)'), parseColor('#0000FF'));
  assert.equal(comp.a, 1);
  assert.ok(Math.abs(comp.r - 127.5) < 1e-6 && Math.abs(comp.b - 127.5) < 1e-6);
  const flat = flattenLayers(['#000000', 'rgba(255,255,255,0.5)', 'rgba(255,0,0,0.5)']);
  assert.ok(flat.r > 180 && flat.g > 60 && flat.g < 70);
  assert.ok(meetsAA('#1E1B39', '#FBBF24'));
});

test('arena CSS 红线：不声明 --brand-*、不用 @layer、z-index 与 blur 预算合规、体积 ≤14KB', () => {
  let totalBytes = 0;
  for (const f of CSS_FILES) {
    const raw = read(f);
    totalBytes += Buffer.byteLength(raw, 'utf8');
    const css = stripComments(raw);
    assert.ok(!/--brand-(?:50|100|200|300|400|500|600|700|800|900)\s*:/.test(css), `${f} 声明了 --brand-*`);
    assert.ok(!/@layer\b/.test(css), `${f} 使用了 @layer`);
    assert.ok(!/user-scalable\s*=\s*no/i.test(css));
  }
  assert.ok(totalBytes <= 14 * 1024, `Arena CSS 总体积超 14KB: ${totalBytes}`);

  const skin = stripComments(read('src/styles/arena-skin.css'));
  for (const m of skin.matchAll(/z-index:\s*(\d+)/g)) {
    const z = Number(m[1]);
    assert.ok((z >= 1100 && z <= 1220) || z === 1 || z === 0, `异常 z-index: ${z}`);
  }
  for (const m of skin.matchAll(/backdrop-filter:\s*blur\(([\d.]+)px\)/g)) {
    assert.ok(Number(m[1]) <= 24, `backdrop blur 超 24px: ${m[1]}`);
  }
  assert.ok(skin.includes('[data-arena="match"] .sidebar'));
  assert.ok(skin.includes('outline: 2px solid var(--arena-accent)'));
  const ios = stripComments(read('src/styles/arena-ios-feel.css'));
  assert.ok(ios.includes('touch-action: manipulation'));
  assert.ok(ios.includes('-webkit-user-select: text'));
  assert.ok(!/^\s*\*?\s*\{[^}]*user-select:\s*none/m.test(ios));
});

test('arena tokens AA 矩阵：所有承字表面在最不利环境光叠加下文字对比度 ≥4.5:1', () => {
  const t = parseTokens(stripComments(read('src/styles/arena-tokens.css')));
  for (const k of ['--arena-bg', '--arena-glass', '--arena-scrim-dark', '--arena-text', '--arena-text-muted', '--arena-accent', '--arena-amber', '--arena-danger']) {
    assert.ok(t[k], `缺少 token ${k}`);
  }
  const base = parseColor(t['--arena-bg']);
  const amb1 = flattenLayers([base, t['--ambient-1']]);
  const amb2 = flattenLayers([base, t['--ambient-2']]);
  const bases = [
    { name: '纯暗底', rgb: `rgb(${base.r},${base.g},${base.b})` },
    { name: '光斑1', rgb: `rgb(${Math.round(amb1.r)},${Math.round(amb1.g)},${Math.round(amb1.b)})` },
    { name: '光斑2', rgb: `rgb(${Math.round(amb2.r)},${Math.round(amb2.g)},${Math.round(amb2.b)})` },
  ];
  const textTokens = ['--arena-text', '--arena-text-muted', '--arena-accent', '--arena-amber', '--arena-danger', '--arena-ok'];
  const results: Array<{ label: string; ratio: number }> = [];
  for (const surf of ['--arena-glass', '--arena-scrim-dark']) {
    assert.ok(parseColor(t[surf]).a >= 0.85, `${surf} 不透明度低于 0.85`);
    for (const b of bases) {
      const surfaceRgba = flattenLayers([b.rgb, t[surf]]);
      const surfaceCss = `rgba(${Math.round(surfaceRgba.r)},${Math.round(surfaceRgba.g)},${Math.round(surfaceRgba.b)},${surfaceRgba.a})`;
      for (const tk of textTokens) {
        const r = contrastRatio(t[tk], surfaceCss);
        results.push({ label: `${tk} on ${surf} ${b.name}`, ratio: r });
        assert.ok(r >= 4.5, `对比度不足: ${tk} on ${surf} ${b.name} = ${r.toFixed(2)}`);
      }
    }
  }
  assert.ok(contrastRatio(t['--arena-accent-ink'], t['--arena-accent']) >= 4.5);
  assert.ok(contrastRatio(t['--arena-cta-text'], t['--arena-cta-bg']) >= 4.5);
  assert.ok(contrastRatio(t['--arena-cta-text'], t['--arena-cta-bg-hover']) >= 4.5);
  for (const k of ['--arena-z-dock', '--arena-z-hud', '--arena-z-sheet-backdrop', '--arena-z-sheet']) {
    assert.ok(t[k], `缺少 z-index token ${k}`);
  }
  assert.equal(t['--arena-z-dock'], '1100');
  assert.equal(t['--arena-z-hud'], '1120');
});

test('arena-mode: ?arena=0 逃生开关优先级最高，planArenaAttributes 与 setArenaMode 正确切换/还原 theme-color', () => {
  assert.equal(resolveArenaEnabled({ search: '?arena=0', stored: '1', defaultEnabled: true }), false);
  assert.equal(resolveArenaEnabled({ search: '?arena=off', stored: '1', defaultEnabled: true }), false);
  assert.equal(resolveArenaEnabled({ search: '?arena=1', stored: '0', defaultEnabled: false }), true);
  assert.equal(resolveArenaEnabled({ search: '', stored: '0', defaultEnabled: true }), false);
  assert.equal(resolveArenaEnabled({ search: '', stored: null, defaultEnabled: true }), true);

  const m = planArenaAttributes('#F4F5F9', 'match', true);
  assert.deepEqual(m, { dataArena: 'match', themeColor: ARENA_MATCH_THEME_COLOR });
  const off = planArenaAttributes('#0E0F1E', null, true);
  assert.deepEqual(off, { dataArena: null, themeColor: '#0E0F1E' });
  const fallback = planArenaAttributes(null, 'match', false);
  assert.deepEqual(fallback, { dataArena: null, themeColor: ARENA_DEFAULT_LIGHT_THEME_COLOR });

  // 模拟最小 DOM：第一次 match 动态改 theme-color，退出还原；带 ?arena=0 时拒绝进入
  const attrs = new Map<string, string>();
  const metaAttrs = new Map<string, string>([['content', '#F4F5F9']]);
  const html = {
    setAttribute: (k: string, v: string) => { attrs.set(k, v); },
    getAttribute: (k: string) => attrs.get(k) ?? null,
    removeAttribute: (k: string) => { attrs.delete(k); },
  };
  const meta = {
    getAttribute: (k: string) => metaAttrs.get(k) ?? null,
    setAttribute: (k: string, v: string) => { metaAttrs.set(k, v); },
  };
  const doc = { documentElement: html, querySelector: () => meta } as unknown as Document;
  const win = { location: { search: '' }, localStorage: null } as unknown as Window;

  assert.equal(setArenaMode('match', doc, win), true);
  assert.equal(attrs.get('data-arena'), 'match');
  assert.equal(metaAttrs.get('content'), ARENA_MATCH_THEME_COLOR);
  assert.equal(setArenaMode(null, doc, win), false);
  assert.equal(attrs.has('data-arena'), false);
  assert.equal(metaAttrs.get('content'), '#F4F5F9');

  const winOff = { location: { search: '?arena=0' }, localStorage: null } as unknown as Window;
  assert.equal(setArenaMode('match', doc, winOff), false);
  assert.equal(attrs.has('data-arena'), false);
});

test('motion-pref: 站内覆盖优先于系统 reduced，存储与 DOM 属性同步', () => {
  assert.equal(resolveMotionPreference({ stored: null, systemReduced: true }), 'reduced');
  assert.equal(resolveMotionPreference({ stored: null, systemReduced: false }), 'full');
  assert.equal(resolveMotionPreference({ stored: 'reduced', systemReduced: false }), 'reduced');
  assert.equal(resolveMotionPreference({ stored: 'full', systemReduced: true }), 'full');

  const store = new Map<string, string>();
  const attrs = new Map<string, string>();
  const env = {
    root: { getAttribute: (k: string) => attrs.get(k) ?? null, setAttribute: (k: string, v: string) => { attrs.set(k, v); } },
    storage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    },
    matchMedia: () => ({ matches: true }),
  };
  assert.equal(applyMotionAttribute(env), 'reduced');
  assert.equal(attrs.get('data-motion'), 'reduced');
  assert.equal(setStoredMotionPreference('full', env), 'full');
  assert.equal(store.get('arena-motion'), 'full');
  assert.equal(attrs.get('data-motion'), 'full');
  assert.equal(setStoredMotionPreference('system', env), 'reduced');
  assert.equal(store.has('arena-motion'), false);
});

test('arena-icons: 字典齐全、stroke 参数规范、属性转义与未知图标抛错', () => {
  assert.ok(ARENA_ICON_NAMES.length >= 24);
  for (const name of ARENA_ICON_NAMES) {
    assert.ok(!/<script|onload|javascript:|https?:\/\//i.test(ARENA_ICONS[name]), `图标含危险内容: ${name}`);
    const svg = arenaIcon(name);
    assert.ok(svg.includes('stroke-width="1.75"'));
    assert.ok(svg.includes('stroke-linecap="round"'));
    assert.ok(svg.includes('stroke-linejoin="round"'));
    assert.ok(svg.includes('stroke="currentColor"'));
    assert.ok(svg.includes('fill="none"'));
    assert.ok(svg.includes('aria-hidden="true"'));
  }
  const custom = arenaIcon('back', { size: 200, className: 'a"b', label: 'Back <home>' });
  assert.ok(custom.includes('width="64"'));
  assert.ok(custom.includes('class="a&quot;b"'));
  assert.ok(custom.includes('aria-label="Back &lt;home&gt;"'));
  assert.ok(!custom.includes('aria-hidden'));
  assert.throws(() => arenaIcon('nope' as never));
});
