/**
 * BoardDuel · 明/暗主题切换守卫（2026-12-20）
 * ------------------------------------------------------------
 * 覆盖本轮补齐的暗色切换闭环：
 *  1) SPA / 游戏 / how-to-play / teacher 等根 HTML 均有防 FOUC 早脚本 + theme-color
 *  2) 静态内容页（不走 Vite）引用 /shared/theme.js + /css/shared/theme-toggle.css 并带暗色 CSS
 *  3) theme.js 支持 跟随系统 / light / dark（bd-theme2）与 .sb-theme 委托切换
 *  4) teacher 页有按钮 + initTheme() 接入
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));

const SKIP = new Set(['node_modules', '.git', 'legacy', 'dist', 'public']);
function rootHtml(dir = ROOT, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name) || e.name.startsWith('dist')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) rootHtml(p, out);
    else if (e.name.endsWith('.html')) out.push(path.relative(ROOT, p));
  }
  return out;
}

const CONTENT_PAGES = [
  'public/about/index.html',
  'public/contact/index.html',
  'public/privacy/index.html',
  'public/terms/index.html',
  'public/membership/index.html',
  'public/blog/index.html',
  'public/blog/board-games-vs-puzzle-games/index.html',
];

test('boardduel 主题：所有根 HTML 带防 FOUC 早脚本与 theme-color', () => {
  const pages = rootHtml();
  assert.ok(pages.length > 10, `根 HTML 数量异常：${pages.length}`);
  const bad = [];
  for (const p of pages) {
    const s = read(p);
    if (!/localStorage\.getItem\(['"]bd-theme2['"]\)/.test(s)) bad.push(`${p} 缺 bd-theme2 早脚本`);
    if (!/prefers-color-scheme: dark/.test(s)) bad.push(`${p} 早脚本未跟随系统`);
    if (!/#0E0F1E/.test(s)) bad.push(`${p} 早脚本未同步暗色 theme-color`);
    if (!/<meta name="theme-color" content="#F4F5F9"/.test(s)) bad.push(`${p} 缺浅色 theme-color meta`);
  }
  assert.deepEqual(bad, [], bad.slice(0, 10).join('\n'));
});

test('boardduel 主题：静态内容页引用共享主题脚本与暗色样式', () => {
  const bad = [];
  for (const p of CONTENT_PAGES) {
    assert.ok(exists(p), `缺少 ${p}`);
    const s = read(p);
    if (!/\/css\/shared\/theme-toggle\.css\?v=1/.test(s)) bad.push(`${p} 缺 theme-toggle.css`);
    if (!/\/shared\/theme\.js\?v=1[^>]*data-key="bd-theme2"/.test(s)) bad.push(`${p} 缺 theme.js`);
    if (!s.includes('html[data-theme="dark"]')) bad.push(`${p} 缺暗色 CSS`);
    if (!/localStorage\.getItem\(['"]bd-theme2['"]\)/.test(s)) bad.push(`${p} 缺早脚本`);
  }
  assert.deepEqual(bad, [], bad.join('\n'));
});

test('boardduel 主题：theme.js 三态切换与按钮注入', () => {
  const js = read('public/shared/theme.js');
  for (const k of ["'bd-theme2'", 'prefers-color-scheme: dark', '.sb-theme', 'matchMedia', '#site-header', 'getComputedStyle']) {
    assert.ok(js.includes(k), `theme.js 缺少 ${k}`);
  }
  const css = read('public/css/shared/theme-toggle.css');
  for (const k of ['width: 44px', 'height: 44px', 'html[data-theme="dark"] .sb-theme']) {
    assert.ok(css.includes(k), `theme-toggle.css 缺少 ${k}`);
  }
});

test('boardduel 主题：teacher 页按钮与 initTheme 接入（源页面已归档至 _archive/teacher/）', () => {
  const html = read('_archive/teacher/index.html');
  assert.ok(/<meta name="theme-color" content="#F4F5F9" \/>/.test(html));
  assert.ok(html.includes('class="sb-theme"'));
  assert.ok(/localStorage\.getItem\(['"]bd-theme2['"]\)/.test(html));
  const ts = read('src/teacher/teacher.ts');
  assert.ok(/import\s*\{\s*initTheme\s*\}\s*from\s*'\.\.\/theme'/.test(ts));
  assert.ok(ts.includes('initTheme();'));
  const css = read('src/teacher/teacher.css');
  assert.ok(css.includes('.sb-theme'));
  assert.ok(/\[data-theme=["']dark["']\]\s*\.sb-theme/.test(css));
});
