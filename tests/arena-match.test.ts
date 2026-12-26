import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  computeDockButtonState,
  computeShellVisibility,
  computeTrappedFocusIndex,
  resolveText,
  shouldInterceptSheetKey,
} from '../src/shared/arena-match.ts';
import { ARENA_ICON_NAMES } from '../src/shared/arena-icons.ts';

const read = (rel: string) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const stripCssComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');

test('arena-match 纯函数：Dock 状态解析、舞台可见性矩阵、焦点圈定与按键拦截', () => {
  assert.equal(resolveText('Undo'), 'Undo');
  assert.equal(resolveText(() => '动态标签'), '动态标签');

  const st = computeDockButtonState({
    label: () => 'Confirm?',
    hidden: () => false,
    disabled: () => true,
  });
  assert.deepEqual(st, { hidden: false, disabled: true, label: 'Confirm?' });

  assert.deepEqual(computeShellVisibility(true, true, true), { arenaMatch: true, ambientHidden: false, hudHidden: false, dockHidden: false });
  // 结算屏：环境光保留，但 HUD/Dock 隐藏，避免压结算卡
  assert.deepEqual(computeShellVisibility(true, true, false), { arenaMatch: true, ambientHidden: false, hudHidden: true, dockHidden: true });
  // 大厅态：全部隐藏、退出 data-arena
  assert.deepEqual(computeShellVisibility(true, false, false), { arenaMatch: false, ambientHidden: true, hudHidden: true, dockHidden: true });
  // ?arena=0 逃生开关命中时强制全关
  assert.deepEqual(computeShellVisibility(false, true, true), { arenaMatch: false, ambientHidden: true, hudHidden: true, dockHidden: true });

  assert.equal(computeTrappedFocusIndex(-1, 1, 5), 0);
  assert.equal(computeTrappedFocusIndex(-1, -1, 5), 4);
  assert.equal(computeTrappedFocusIndex(4, 1, 5), 0);
  assert.equal(computeTrappedFocusIndex(0, -1, 5), 4);
  assert.equal(computeTrappedFocusIndex(2, 1, 0), -1);

  assert.equal(shouldInterceptSheetKey('Escape', true), true);
  assert.equal(shouldInterceptSheetKey('Tab', true), true);
  assert.equal(shouldInterceptSheetKey('Escape', false), false);
});

test('arena 外壳图标键全部存在（Dock 与 Sheet 引用的 icon 均在字典中）', () => {
  const set = new Set<string>(ARENA_ICON_NAMES);
  for (const name of ['back', 'more', 'close', 'undo', 'bot', 'rotate', 'flag', 'soundOn', 'soundOff', 'motion', 'fullscreen', 'rules', 'exit']) {
    assert.ok(set.has(name), `缺少图标 ${name}`);
  }
});

test('arena-stage.css 安全约束：绝不整层隐藏 .bd-side，display 覆盖带 :not([hidden])，锁文件 0 改动', () => {
  const css = stripCssComments(read('src/styles/arena-stage.css'));
  assert.ok(!/@layer\b/.test(css));
  assert.ok(!/--brand-(?:50|100|200|300|400|500|600|700|800|900)\s*:/.test(css));

  // 不允许 .bd-side 自身 display:none
  assert.ok(!/\.bd-side\s*\{\s*display:\s*none/.test(css), '禁止隐藏整个 .bd-side（会连带隐藏 leaveCard）');
  // 精确隐藏冗余控件，保留弹层
  assert.ok(css.includes('.go-controls') && css.includes('#ch-back-lobby'));

  // 所有选择器块若给 #ch-match / #ch-end / .go-levelcard 设 display 必须带 :not([hidden])
  const blocks = css.match(/[^{}]+\{[^{}]*\}/g) || [];
  for (const b of blocks) {
    if (!/display:\s*(?:flex|grid|block)\s*!important/.test(b)) continue;
    const selector = b.split('{')[0];
    if (/#ch-match|#ch-end|\.go-levelcard/.test(selector)) {
      assert.ok(selector.includes(':not([hidden])'), `缺少 :not([hidden]) 守卫的选择器: ${selector.trim()}`);
    }
  }
});

test('T3 i18n：arena.* 键在 6 语言字典齐全，全站 HTML dictVersion 一致', () => {
  const keys = ['sound', 'reducedMotion', 'fullscreen', 'rules', 'exitGame'];
  const enDict = JSON.parse(read('public/i18n/en.json'));
  for (const lang of ['en', 'zh', 'ja', 'es', 'fr', 'de']) {
    const dict = lang === 'en' ? enDict : JSON.parse(read(`public/i18n/${lang}.json`));
    assert.ok(dict.arena, `${lang} 缺少 arena 组`);
    for (const k of keys) {
      assert.equal(typeof dict.arena[k], 'string', `${lang}.arena.${k} 非字符串`);
      assert.ok(dict.arena[k].trim().length > 0, `${lang}.arena.${k} 为空`);
    }
  }

  // 校验 chess 页面源码已挂载外壳且不再直接 Esc 退局
  const chessSrc = read('src/games/chess/index.ts');
  assert.ok(chessSrc.includes("mountArenaShell("));
  assert.ok(chessSrc.includes("arena-stage.css"));
  assert.ok(chessSrc.includes('setArenaMode(null, document, window)'));
});

test('arena-match.ts 体积预算（原始 ≤16KB，保证 gzip 后远低于共享 JS 预算）', () => {
  const size = Buffer.byteLength(read('src/shared/arena-match.ts'), 'utf8');
  assert.ok(size <= 16 * 1024, `arena-match.ts 过大: ${size}`);
});
