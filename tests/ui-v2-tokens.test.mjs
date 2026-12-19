// UI v2 令牌守卫（boardduel）—— 2026-12-19 三站 UI 统一（对齐 memoryduel UI v2）
// 覆盖：应用页令牌 src/styles/tokens.css、12 个内容/多语言落地页的共享令牌与皮肤层。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

const LEGACY_PAGES = [
  'about', 'blog/board-games-vs-puzzle-games', 'contact', 'membership', 'privacy', 'terms',
  'de', 'en', 'es', 'fr', 'ja', 'zh',
].map((p) => `public/${p}/index.html`);

test('内容页共享令牌对齐 memoryduel UI v2（靛蓝冷纸 / Sora / 18·11 半径 / 冷靛阴影 / 暗色）', () => {
  const css = read('public/css/shared/tokens.css');
  for (const token of [
    '--bg:              #F4F5F9;',
    '--bg-subtle:       #F1F2FA;',
    '--border:          #E3E6F0;',
    '--border-strong:   #C7CBEE;',
    '--text-strong:     #15132E;',
    '--text:            #1E1B39;',
    '--text-muted:      #5B6079;',
    '--brand-600: #4F46E5;',
    '--brand-700: #4338CA;',
    '--r-btn: 11px; --r-card: 18px;',
    '--e-1: 0 1px 2px rgba(30, 27, 57, 0.05);',
    '--dur-fast: 140ms; --dur-base: 240ms; --dur-slow: 360ms; --dur-slower: 520ms;',
    '--focus-ring: 0 0 0 2px var(--surface), 0 0 0 4px var(--brand-ring);',
    // 暗色 v2
    '--bg: #12131F;',
    '--surface: #1A1B2E;',
    '--surface-raised: #222336;',
    '--border: #2D2E48;',
    '--brand-text: #A5B4FC;',
  ]) {
    assert.ok(css.includes(token), `tokens.css 缺少 v2 令牌: ${token}`);
  }
  assert.ok(/font-family: 'Sora'/.test(css), 'body 字体应为 Sora');
  assert.ok(css.includes("src: url('/fonts/sora-latin.woff2') format('woff2');"), '需自托管 Sora @font-face');
  // 旧世代值必须清除
  for (const stale of ['#F7F8FA', '#0F172A', '#E4E8EE', '#EA580C', '#C2410C', 'rgba(15, 23, 42']) {
    assert.ok(!css.includes(stale), `tokens.css 仍残留旧世代色值: ${stale}`);
  }
});

test('内容页皮肤层 bd-skin.css：立体主按钮 / 次按钮 / 卡片 / 焦点环 / 暗色 / 无障碍', () => {
  assert.ok(existsSync(join(ROOT, 'public/css/shared/bd-skin.css')), '缺少 bd-skin.css');
  const css = read('public/css/shared/bd-skin.css');
  for (const sel of [
    '.btn-primary',
    '.btn-ghost',
    '.btn-secondary',
    '.card,',
    '.duel-card',
    ':focus-visible',
    '::-webkit-scrollbar-thumb',
    'html[data-theme="dark"] .btn-primary',
    'html[data-theme="dark"] .btn-ghost',
    '@media (prefers-reduced-motion: no-preference)',
    '@media (pointer: coarse)',
    '::selection',
  ]) {
    assert.ok(css.includes(sel), `bd-skin.css 缺少: ${sel}`);
  }
  assert.ok(css.includes('box-shadow: 0 3px 0 var(--brand-800, #3730A3)'), '主按钮需 3D 底边（与 memoryduel v2 同参）');
  assert.ok(css.includes('border-radius: var(--r-btn, 11px)'), '按钮半径应为 --r-btn 11px');
  assert.ok(css.includes('border-radius: var(--r-card, 18px)'), '卡片半径应为 --r-card 18px');
});

test('12 个内容/多语言落地页统一加载 tokens?v=v2 + brand-ds2?v=v2 + bd-skin?v=v2', () => {
  assert.equal(LEGACY_PAGES.length, 12);
  for (const page of LEGACY_PAGES) {
    const html = read(page);
    assert.equal((html.match(/href="\/css\/shared\/tokens\.css\?v=v2"/g) || []).length, 1, `${page} tokens.css?v=v2 应为 1 处`);
    assert.equal((html.match(/href="\/css\/shared\/brand-ds2\.css\?v=v2"/g) || []).length, 1, `${page} brand-ds2.css?v=v2 应为 1 处`);
    assert.equal((html.match(/href="\/css\/shared\/bd-skin\.css\?v=v2"/g) || []).length, 1, `${page} bd-skin.css?v=v2 应为 1 处`);
    const iTok = html.indexOf('/css/shared/tokens.css?v=v2');
    const iBrand = html.indexOf('/css/shared/brand-ds2.css?v=v2');
    const iSkin = html.indexOf('/css/shared/bd-skin.css?v=v2');
    assert.ok(iTok < iBrand && iBrand < iSkin, `${page} 样式加载顺序应为 tokens → brand-ds2 → bd-skin`);
    assert.ok(!html.includes('tokens.css?v=p4fix2'), `${page} 仍引用旧缓存版本 p4fix2`);
    assert.ok(!html.includes('brand-ds2.css?v=ds2-23'), `${page} 仍引用旧缓存版本 ds2-23`);
  }
});

test('应用页令牌 src/styles/tokens.css：暗色全站生效且色值与 memoryduel v2 一致', () => {
  const css = read('src/styles/tokens.css');
  // 暗色块不再只作用于 body.home-v2
  assert.ok(/^html\[data-theme="dark"\] \{$/m.test(css), '暗色令牌应使用全局 html[data-theme="dark"] 选择器');
  assert.ok(!/html\[data-theme="dark"\] body\.home-v2 \{/.test(css), '暗色令牌不应再限定 body.home-v2');
  for (const token of [
    '--ink: #F4F5F9;',
    '--ink2: #FFFFFF;',
    '--ink3: #F1F2FA;',
    '--line: #E3E6F0;',
    '--paper: #1E1B39;',
    '--mute: #5B6079;',
    '--brand: #4F46E5;',
    '--brand-bright: #4338CA;',
    '--brand-soft: #EEF1FB;',
    '--brand-ink: #2E2588;',
    '--r-card: 18px;',
    '--r-btn: 11px;',
    '--e-1: 0 1px 2px rgba(30, 27, 57, .05);',
    '--dur-base: 240ms;',
    // 暗色 v2
    '--ink: #12131F;',
    '--ink2: #1A1B2E;',
    '--ink3: #222336;',
    '--line: #2D2E48;',
    '--paper: #E8EAF4;',
    '--mute: #9AA0BC;',
    '--brand: #818CF8;',
    '--brand-bright: #A5B4FC;',
  ]) {
    assert.ok(css.includes(token), `src/styles/tokens.css 缺少: ${token}`);
  }
});

test('token 值三站同源：boardduel 与 memoryduel v2 关键值一致（冷纸/靛墨/冷靛阴影/动效时长）', () => {
  const tokens = read('src/styles/tokens.css');
  assert.ok(tokens.includes('--ink: #F4F5F9;'));
  assert.ok(tokens.includes('--paper: #1E1B39;'));
  assert.ok(tokens.includes('--line: #E3E6F0;'));
  assert.ok(tokens.includes('--brand: #4F46E5;'));
  assert.ok(tokens.includes('--brand-soft: #EEF1FB;'));
  assert.ok(tokens.includes('--r-card: 18px;') && tokens.includes('--r-btn: 11px;'));
  assert.ok(tokens.includes('--dur-fast: 140ms; --dur-base: 240ms; --dur-slow: 360ms; --dur-slower: 520ms;'));
  assert.ok(tokens.includes('--ease-out: cubic-bezier(.16, 1, .3, 1);'));
});
