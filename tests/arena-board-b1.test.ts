import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createBoardArenaSheetItems } from '../src/shared/arena-board-shell.ts';

const read = (rel: string) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const stripCssComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

test('T5-B1 共享 Sheet 项：开关项 closeOnSelect=false、rules 打开对应规则页、exit 走离开卡回调', () => {
  let soundClicks = 0;
  let leaveCalls = 0;
  let openedUrl = '';
  const fakeWin = {
    t: (k: string) => `t:${k}`,
    open: (url: string) => { openedUrl = url; return null; },
  } as unknown as Window;
  const fakeDoc = {
    fullscreenEnabled: true,
    fullscreenElement: null,
    defaultView: fakeWin,
    documentElement: { requestFullscreen: () => Promise.resolve() },
  } as unknown as Document;
  const soundBtn = { click: () => { soundClicks++; } } as unknown as HTMLElement;

  const items = createBoardArenaSheetItems({
    soundBtn,
    rulesUrl: '/how-to-play/gomoku/',
    openLeaveCard: () => { leaveCalls++; },
    doc: fakeDoc,
    win: fakeWin,
  });

  const ids = items.map((i) => i.id);
  assert.ok(ids.includes('sound'));
  assert.ok(ids.includes('motion'));
  assert.ok(ids.includes('fullscreen'));
  assert.ok(ids.includes('rules'));
  assert.equal(ids[ids.length - 1], 'exit');
  const sound = items.find((i) => i.id === 'sound')!;
  assert.equal(sound.checked, true);
  assert.equal(sound.closeOnSelect, false);
  sound.onSelect();
  assert.equal(soundClicks, 1);
  assert.equal(typeof sound.label === 'function' ? sound.label() : sound.label, 't:arena.sound');

  items.find((i) => i.id === 'rules')!.onSelect();
  assert.equal(openedUrl, '/how-to-play/gomoku/');
  const exit = items.find((i) => i.id === 'exit')!;
  assert.equal(exit.danger, true);
  assert.equal(exit.restoreFocus, false);
  exit.onSelect();
  assert.equal(leaveCalls, 1);

  const noFs = createBoardArenaSheetItems({
    soundBtn,
    rulesUrl: '/how-to-play/tictactoe/',
    openLeaveCard: () => {},
    doc: { ...fakeDoc, fullscreenEnabled: false } as unknown as Document,
    win: fakeWin,
  });
  assert.ok(!noFs.some((i) => i.id === 'fullscreen'));
});

const GAMES = [
  {
    g: 'gomoku',
    matchId: 'go-match',
    endId: 'go-end',
    backBtn: 'go-back-lobby',
    modalIds: ['go-levelcard', 'go-leavecard', 'go-takebackcard', 'go-drawbox', 'go-hintcard'],
    dockIds: ['go-undo', 'go-hint', 'go-level', 'go-draw', 'go-replay', 'go-resign'],
    labels: ['bg.bg_gomoku_hint', 'bg.bg_gomoku_draw', 'bg.bg_gomoku_level', 'bg.bg_gomoku_replay'],
  },
  {
    g: 'tictactoe',
    matchId: 'tt-match',
    endId: 'tt-end',
    backBtn: 'tt-back-lobby',
    modalIds: ['tt-levelcard', 'tt-leavecard'],
    dockIds: ['tt-undo', 'tt-level', 'tt-replay', 'tt-resign'],
    labels: ['bg.bg_tictactoe_level', 'bg.bg_tictactoe_replay'],
  },
  {
    g: 'connect4',
    matchId: 'c4-match',
    endId: 'c4-end',
    backBtn: 'c4-back-lobby',
    modalIds: ['c4-levelcard', 'c4-leavecard'],
    dockIds: ['c4-undo', 'c4-level', 'c4-replay', 'c4-resign'],
    labels: ['bg.bg_connect4_level', 'bg.bg_connect4_replay'],
  },
];

for (const spec of GAMES) {
  test(`T5-B1 ${spec.g} 入口挂载共享外壳并保留特有控制与弹层 DOM 契约`, () => {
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
    assert.ok(src.includes('state.reviewAt === null'), `${spec.g} 回放态未隐藏 HUD/Dock`);
    assert.ok(src.includes(`'/how-to-play/${spec.g}/'`), `${spec.g} 规则页链接不正确`);

    assert.ok(html.includes(`id="${spec.matchId}"`), `${spec.g} 缺 match id`);
    assert.ok(html.includes(`id="${spec.endId}"`), `${spec.g} 缺 end id`);
    assert.ok(html.includes(`id="${spec.backBtn}"`), `${spec.g} 缺原返回按钮（契约保留）`);
    for (const id of [...spec.modalIds, ...spec.dockIds]) {
      assert.ok(html.includes(`id="${id}"`), `${spec.g} 原按钮/弹层 id 被破坏: ${id}`);
    }
  });
}

test('T5-B1 arena-board-stage.css 安全约束：无 @layer/--brand-*、不整层隐藏 .bd-side、display 覆盖带 :not([hidden])', () => {
  const css = stripCssComments(read('src/styles/arena-board-stage.css'));
  assert.ok(!/@layer\b/.test(css));
  assert.ok(!/--brand-(?:50|100|200|300|400|500|600|700|800|900)\s*:/.test(css));
  assert.ok(!/\.bd-side\s*\{\s*display:\s*none/.test(css), '禁止整层隐藏 .bd-side');

  const blocks = css.match(/[^{}]+\{[^{}]*\}/g) || [];
  for (const b of blocks) {
    if (!/display:\s*(?:flex|grid|block)\s*!important/.test(b)) continue;
    const selector = b.split('{')[0];
    if (/#go-match|#tt-match|#c4-match|#go-end|#tt-end|#c4-end|\.go-levelcard/.test(selector)) {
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

  // C4 比例覆盖规则不得被正方形覆盖
  const c4Wrap = css.split('html[data-arena="match"] body.home-v2 #c4-match .bd-board-wrap {')[1]?.split('}')[0] || '';
  assert.ok(c4Wrap.includes('aspect-ratio: 7 / 6 !important'), 'C4 舞台框必须保持 7:6');

  // 不直接修改 Chess 专属 arena-stage.css，锁文件不被本批次引用
  assert.ok(!css.includes('public/shared'));
});

test('T5-B1 全部按钮/标签 i18n 键在 6 语言齐全且非空', () => {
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
