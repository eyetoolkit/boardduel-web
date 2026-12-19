// UI v3 令牌守卫（boardduel）—— 2026-12-20 三站统一主题
// 真相源：fe-shared /shared/tokens.css (v3) + /shared/ui-kit.css (v1)
// 应用页：src/styles/tokens.css 只做 @import 派生产物 + 站点别名；
// 内容页：/shared/tokens.css?v=v3（tokens 后接 ui-kit，再站点页皮肤）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const stripCss = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');

const LEGACY_PAGES = [
  'about', 'blog/board-games-vs-puzzle-games', 'contact', 'membership', 'privacy', 'terms',
  'de', 'en', 'es', 'fr', 'ja', 'zh',
].map((p) => `public/${p}/index.html`);

test('共享 tokens v3 对齐 fe-shared（靛蓝冷纸 / Sora / 18·11 半径 / 冷靛阴影 / 暗色）', () => {
  const css = read('public/shared/tokens.css');
  for (const token of [
    '--bg:             #F4F5F9;',
    '--bg-subtle:      #F1F2FA;',
    '--border:         #E3E6F0;',
    '--border-strong:  #C7CBEE;',
    '--text-strong:    #15132E;',
    '--text:           #1E1B39;',
    '--text-muted:     #5B6079;',
    '--brand-600: #4F46E5;',
    '--brand-700: #4338CA;',
    '--r-btn: 11px; --r-card: 18px;',
    '--e-1: 0 1px 2px rgba(30, 27, 57, 0.05);',
    '--dur-fast: 140ms; --dur-base: 240ms; --dur-slow: 360ms; --dur-slower: 520ms;',
    '--focus-ring: 0 0 0 2px var(--surface), 0 0 0 4px var(--brand-ring);',
    // 暗色 v3
    '--bg: #12131F;',
    '--surface: #1A1B2E;',
    '--surface-raised: #222336;',
    '--border: #2D2E48;',
    '--brand-text: #A5B4FC;',
  ]) {
    assert.ok(css.includes(token), `tokens.css 缺少 v3 令牌: ${token}`);
  }
  assert.ok(/font-family: 'Sora'/.test(css), 'body 字体应为 Sora');
  assert.ok(css.includes("src: url('/fonts/sora-latin.woff2') format('woff2');"), '需自托管 Sora @font-face');
  // 旧世代值必须清除（仅正文；注释可记历史）
  const nc = stripCss(css);
  for (const stale of ['#F7F8FA', '#0F172A', '#E4E8EE', '#EA580C', '#C2410C', 'rgba(15, 23, 42']) {
    assert.ok(!nc.includes(stale), `tokens.css 仍残留旧世代色值: ${stale}`);
  }
});

test('共享 ui-kit v1 皮肤层：立体主按钮 / 次按钮 / 卡片 / 焦点环 / 暗色 / 无障碍', () => {
  assert.ok(existsSync(join(ROOT, 'public/shared/ui-kit.css')), '缺少 ui-kit.css');
  const css = read('public/shared/ui-kit.css');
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
    assert.ok(css.includes(sel), `ui-kit.css 缺少: ${sel}`);
  }
  assert.ok(css.includes('0 3px 0 var(--brand-800'), '主按钮需 3D 底边（与 fe-shared 同参）');
  assert.ok(css.includes('border-radius: var(--r-btn, 11px)'), '按钮半径应为 --r-btn 11px');
  assert.ok(css.includes('border-radius: var(--r-card, 18px)'), '卡片半径应为 --r-card 18px');
});

test('12 个内容/多语言落地页加载 tokens?v=v3 + ui-kit?v=v1，旧 bd-skin 退场', () => {
  assert.equal(LEGACY_PAGES.length, 12);
  for (const page of LEGACY_PAGES) {
    const html = read(page);
    assert.equal((html.match(/href="\/shared\/tokens\.css\?v=v3"/g) || []).length, 1, `${page} tokens v3 应为 1 处`);
    assert.equal((html.match(/href="\/shared\/ui-kit\.css\?v=v1"/g) || []).length, 1, `${page} ui-kit v1 应为 1 处`);
    assert.ok(!html.includes('tokens.css?v=v2'), `${page} 仍引用旧 v2 tokens`);
    assert.ok(!html.includes('bd-skin.css'), `${page} 仍引用已退场 bd-skin.css`);
    assert.ok(!html.includes('tri-ui.css'), `${page} 仍引用已退场 tri-ui.css`);
    const iTok = html.indexOf('/shared/tokens.css?v=v3');
    const iKit = html.indexOf('/shared/ui-kit.css?v=v1');
    assert.ok(iTok >= 0 && iTok < iKit, `${page} 顺序应为 tokens → ui-kit`);
  }
  assert.ok(!existsSync(join(ROOT, 'public/css/shared/bd-skin.css')), 'bd-skin.css 应已删除');
  assert.ok(!existsSync(join(ROOT, 'public/css/shared/tokens.css')), 'old public/css/shared/tokens.css 应已删除');
  assert.ok(!existsSync(join(ROOT, 'public/shared/tri-ui.css')), 'tri-ui.css 应已删除');
});

test('应用页令牌 src/styles/tokens.css：@import 派生共享 tokens + 站点别名（var 引用，不写死值）', () => {
  const css = read('src/styles/tokens.css');
  assert.match(css, /@import\s+['"]\.\/_shared-tokens\.css['"]/);
  assert.ok(!/#4F46E5/i.test(stripCss(css)), '应用页 tokens 不应再写死品牌色（由 _shared-tokens.css 提供）');
  for (const alias of [
    '--ink: var(--bg);',
    '--ink2: var(--surface);',
    '--ink3: var(--bg-subtle);',
    '--paper: var(--text);',
    '--mute: var(--text-muted);',
    '--line2: var(--border-strong);',
    '--brand-bright: var(--brand-700);',
    '--brand-soft: var(--brand-50);',
    '--brand-ink: var(--brand-900);',
  ]) {
    assert.ok(css.includes(alias), `src/styles/tokens.css 缺少别名: ${alias}`);
  }
  // 派生文件与共享真相源逐字节一致
  assert.equal(read('src/styles/_shared-tokens.css'), read('public/shared/tokens.css'), '_shared-tokens.css 必须是 public/shared/tokens.css 的派生副本');
});

test('暗色块统一走 html[data-theme="dark"]（全站生效，不再限定 body.home-v2）', () => {
  const css = read('src/styles/tokens.css');
  assert.match(css, /html\[data-theme="dark"\]\s*\{/);
  assert.ok(!/html\[data-theme="dark"\]\s+body\.home-v2/.test(css));
});
