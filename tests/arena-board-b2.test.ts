import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (rel: string) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const stripCssComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

const GAMES = [
  {
    g: 'reversi',
    matchId: 'rv-match',
    endId: 'rv-end',
    backBtn: 'rv-back-lobby',
    modalIds: ['rv-levelcard', 'rv-leavecard', 'rv-replaybar'],
    dockIds: ['rv-undo', 'rv-level', 'rv-replay', 'rv-resign'],
    labels: ['bg.bg_reversi_level', 'bg.bg_reversi_replay'],
    hasReview: true,
  },
  {
    g: 'checkers',
    matchId: 'ck-match',
    endId: 'ck-end',
    backBtn: 'ck-back-lobby',
    modalIds: ['ck-levelcard', 'ck-leavecard'],
    dockIds: ['ck-undo', 'ck-level', 'ck-resign'],
    labels: ['bg.bg_checkers_level'],
    hasReview: false,
  },
  {
    g: 'xiangqi',
    matchId: 'xq-match',
    endId: 'xq-end',
    backBtn: 'xq-back-lobby',
    modalIds: ['xq-levelcard', 'xq-leavecard', 'xq-replaybar'],
    dockIds: ['xq-undo', 'xq-level', 'xq-replay', 'xq-resign'],
    labels: ['bg.bg_xq_level', 'bg.bg_xq_replay'],
    hasReview: true,
  },
];

for (const spec of GAMES) {
  test(`T5-B2 ${spec.g} 入口挂载共享外壳并保留特有控制与弹层 DOM 契约`, () => {
    const src = read(`src/games/${spec.g}/index.ts`);
    const html = read(`games/${spec.g}/index.html`);
    for (const css of ['arena-tokens.css', 'arena-skin.css', 'arena-ios-feel.css', 'arena-shell.css', 'arena-board-stage.css']) {
      assert.ok(src.includes(css), `${spec.g} 缺少样式导入 ${css}`);
    }
    assert.ok(!src.includes('arena-stage.css'), `${spec.g} 不应直接套用 Chess 专属 arena-stage.css`);
    assert.ok(src.includes('applyMotionPref()'), `${spec.g} 未初始化 motion-pref`);
    assert.ok(src.includes('mountBoardArenaShell({'), `${spec.g} 未调用 mountBoardArenaShell`);
    assert.ok(src.includes('setArenaMode(null, document, window)'), `${spec.g} 退出未清理 data-arena`);
    assert.ok(src.includes('arenaShell?.sync()'), `${spec.g} showScreen 未同步外壳`);
    assert.ok(src.includes(`'/how-to-play/${spec.g}/'`), `${spec.g} 规则页链接不正确`);

    if (spec.hasReview) {
      assert.ok(src.includes('isMatchScreen: () => !matchEl.hidden && state.reviewAt === null'), `${spec.g} 回放态未隐藏 HUD/Dock`);
      assert.ok(src.includes("id: 'replay'"), `${spec.g} 缺少 replay Dock 项`);
    } else {
      // Checkers 源码本身没有 reviewAt；一旦误写 state.reviewAt === null，undefined === null 恒 false 会永久隐藏 HUD/Dock
      assert.ok(!src.includes('reviewAt'), `${spec.g} 不支持回放，严禁引用 reviewAt`);
      assert.ok(src.includes('isMatchScreen: () => !matchEl.hidden'), `${spec.g} isMatchScreen 必须仅看 matchEl.hidden`);
      assert.ok(!src.includes("id: 'replay'"), `${spec.g} 不应有 replay Dock 项`);
    }

    assert.ok(html.includes(`id="${spec.matchId}"`), `${spec.g} 缺 match id`);
    assert.ok(html.includes(`id="${spec.endId}"`), `${spec.g} 缺 end id`);
    assert.ok(html.includes(`id="${spec.backBtn}"`), `${spec.g} 缺原返回按钮（契约保留）`);
    for (const id of [...spec.modalIds, ...spec.dockIds]) {
      assert.ok(html.includes(`id="${id}"`), `${spec.g} 原按钮/弹层 id 被破坏: ${id}`);
    }
  });
}

test('T5-B2 arena-board-stage.css 安全约束与 B1 兼容、象棋 448:498 比例正确', () => {
  const css = stripCssComments(read('src/styles/arena-board-stage.css'));
  assert.ok(!/@layer\b/.test(css));
  assert.ok(!/--brand-(?:50|100|200|300|400|500|600|700|800|900)\s*:/.test(css));
  assert.ok(!/\.bd-side\s*\{\s*display:\s*none/.test(css), '禁止整层隐藏 .bd-side');

  const blocks = css.match(/[^{}]+\{[^{}]*\}/g) || [];
  for (const b of blocks) {
    if (!/display:\s*(?:flex|grid|block)\s*!important/.test(b)) continue;
    const selector = b.split('{')[0];
    if (/#go-match|#tt-match|#c4-match|#rv-match|#ck-match|#xq-match|#go-end|#tt-end|#c4-end|#rv-end|#ck-end|#xq-end|\.go-levelcard/.test(selector)) {
      assert.ok(selector.includes(':not([hidden])'), `缺少 :not([hidden]) 守卫: ${selector.trim()}`);
    }
  }
  for (const m of css.matchAll(/z-index:\s*(\d+)/g)) {
    const z = Number(m[1]);
    assert.ok((z >= 1100 && z <= 1220) || z === 1 || z === 0, `异常 z-index 字面量: ${z}`);
  }
  for (const m of css.matchAll(/backdrop-filter:\s*blur\((\d+(?:\.\d+)?)px\)/g)) {
    assert.ok(Number(m[1]) <= 24, `blur 超 24px: ${m[1]}`);
  }

  // B1 C4 7:6 与五子棋盘面规则原样保留
  const c4Wrap = css.split('html[data-arena="match"] body.home-v2 #c4-match .bd-board-wrap {')[1]?.split('}')[0] || '';
  assert.ok(c4Wrap.includes('aspect-ratio: 7 / 6 !important'), 'C4 舞台框必须保持 7:6');
  assert.ok(css.includes('html[data-arena="match"] body.home-v2 #go-match .go-board {'), 'B1 五子棋盘面规则丢失');

  // B2 象棋 448:498 比例，RV/CK/XQ 配色变量作用域隔离
  const xqWrap = css.split('html[data-arena="match"] body.home-v2 #xq-match .bd-board-wrap {')[1]?.split('}')[0] || '';
  assert.ok(xqWrap.includes('aspect-ratio: 448 / 498 !important'), '象棋舞台框必须保持 448:498');
  assert.ok(css.includes('#rv-match .rv-board'), '缺 Reversi 棋盘配色作用域');
  assert.ok(css.includes('#ck-match .ck-board'), '缺 Checkers 棋盘配色作用域');
  assert.ok(css.includes('#xq-match .xq-board'), '缺 Xiangqi 棋盘配色作用域');
  assert.ok(!css.includes('public/shared'));
});

test('T5-B2 全部 Dock/Sheet 标签 i18n 键在 6 语言齐全且非空', () => {
  const baseKeys = [
    'common.undo', 'common.back', 'common.settings', 'common.close',
    'bj.resign', 'bj.confirm_resign',
    'arena.sound', 'arena.reducedMotion', 'arena.fullscreen', 'arena.rules', 'arena.exitGame',
  ];
  for (const lang of ['en', 'zh', 'ja', 'es', 'fr', 'de']) {
    const dict = JSON.parse(read(`public/i18n/${lang}.json`));
    const keys = [...baseKeys, ...GAMES.flatMap((g) => g.labels)];
    for (const key of keys) {
      const [grp, k] = key.split('.');
      assert.equal(typeof dict[grp]?.[k], 'string', `${lang}.${key} 缺失`);
      assert.ok(dict[grp][k].trim().length > 0, `${lang}.${key} 为空`);
    }
  }
});
