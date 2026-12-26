import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  resolveGoTarget, clientToGoView, goIntersectionViewXY, nudgeGoTarget,
  computeLoupePlacement, GO_VIEW_SIZE, GO_PAD, EDGE_GUARD_TOLERANCE, LOUPE_SIZE_PX,
} from '../src/games/go/precision-assist.ts';
import { createBoardArenaSheetItems } from '../src/shared/arena-board-shell.ts';

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
const goSrc = read('src/games/go/index.ts');
const css = read('src/styles/arena-board-stage.css');
const shellSrc = read('src/shared/arena-board-shell.ts');
const goHtml = read('games/go/index.html');

const LOCALES = ['de', 'en', 'es', 'fr', 'ja', 'zh'];

test('T5-B3 纯几何：19 路交点与 SVG 网格常量精确对齐 (760 / PAD 52)', () => {
  assert.equal(GO_VIEW_SIZE, 760);
  assert.equal(GO_PAD, 52);
  const [x0, y0] = goIntersectionViewXY(19, 0, 0);
  assert.equal(x0, 52);
  assert.equal(y0, 52);
  const [x18, y18] = goIntersectionViewXY(19, 18, 18);
  assert.equal(x18, 708);
  assert.equal(y18, 708);
  const [xm, ym] = goIntersectionViewXY(19, 9, 9); // 天元
  assert.equal(xm, 380);
  assert.equal(ym, 380);
});

test('T5-B3 边缘禁热区：木框/坐标带/跨格狭缝拒绝，但所有一线与角点精确可下', () => {
  const cell = (GO_VIEW_SIZE - 2 * GO_PAD) / 18;
  // 天元精确命中
  const [, t] = [0, resolveGoTarget(380, 380, 19)];
  assert.equal(t, 9 * 19 + 9);
  // 四角色点与一线点（绝不牺牲边一路）
  assert.equal(resolveGoTarget(GO_PAD, GO_PAD, 19), 0);
  assert.equal(resolveGoTarget(GO_VIEW_SIZE - GO_PAD, GO_VIEW_SIZE - GO_PAD, 19), 18 * 19 + 18);
  assert.equal(resolveGoTarget(GO_PAD, 380, 19), 9 * 19); // 左一线 A10
  // 木框与坐标带（PAD 内侧外 >0.44 格）拒绝
  assert.equal(resolveGoTarget(8, 8, 19), -1);
  assert.equal(resolveGoTarget(GO_PAD - cell * 0.6, GO_PAD, 19), -1);
  assert.equal(resolveGoTarget(GO_VIEW_SIZE - 10, 380, 19), -1);
  // 相邻两交点正中间的跨格狭缝（0.5 格）拒绝
  assert.equal(resolveGoTarget(GO_PAD + cell * 0.5, 380, 19), -1);
  // tolerance 恰好 0.44 内命中
  assert.equal(resolveGoTarget(GO_PAD + cell * (EDGE_GUARD_TOLERANCE - 0.01), 380, 19), 9 * 19);
  assert.equal(resolveGoTarget(100, 100, 1), -1); // 非法棋盘尺寸
});

test('T5-B3 客户端坐标换算兼容 letterbox，nudge 四向边界不越界', () => {
  // 400×380 非正方形 rect（letterbox：水平两侧各留 10px）
  const rect = { left: 0, top: 0, width: 400, height: 380 };
  const { vx, vy } = clientToGoView(200, 190, rect);
  assert.ok(Math.abs(vx - 380) < 1e-6);
  assert.ok(Math.abs(vy - 380) < 1e-6);
  assert.equal(nudgeGoTarget(0, 'left', 19), 0);
  assert.equal(nudgeGoTarget(0, 'up', 19), 0);
  assert.equal(nudgeGoTarget(18 * 19 + 18, 'right', 19), 18 * 19 + 18);
  assert.equal(nudgeGoTarget(18 * 19 + 18, 'down', 19), 18 * 19 + 18);
  const center = 9 * 19 + 9;
  assert.equal(nudgeGoTarget(center, 'left', 19), center - 1);
  assert.equal(nudgeGoTarget(center, 'right', 19), center + 1);
  assert.equal(nudgeGoTarget(center, 'up', 19), center - 19);
  assert.equal(nudgeGoTarget(center, 'down', 19), center + 19);
});

test('T5-B3 Loupe 布局：夹在视口内且绝不压到底部确认条', () => {
  const boardRect = { left: 16, top: 150, width: 358, height: 358 };
  const barTop = 600; // 微调条顶部 y
  for (const [gx, gy] of [[0, 0], [9, 0], [18, 18], [0, 18], [18, 0], [9, 9]]) {
    const p = computeLoupePlacement(gx, gy, 19, boardRect, LOUPE_SIZE_PX, 390, 844, barTop - 8);
    assert.ok(p.left >= 8 && p.left + LOUPE_SIZE_PX <= 390 - 8 + 1, `left in bounds ${JSON.stringify(p)}`);
    assert.ok(p.top >= 8, 'top >= 8');
    assert.ok(p.top + LOUPE_SIZE_PX <= barTop - 8, `loupe bottom ${p.top + LOUPE_SIZE_PX} above bar ${barTop}`);
  }
});

test('T5-B3 Go 外壳接线：共享挂载、无 TDZ 顶部初始化、回放/数子自动隐藏 HUD/Dock', () => {
  assert.ok(goSrc.includes("from '../../shared/arena-board-shell'"));
  assert.ok(goSrc.includes("import '../../styles/arena-board-stage.css'"));
  assert.ok(goSrc.includes('mountBoardArenaShell({'));
  // arenaShell 顶部初始化（在 boot() 之前）
  const declIdx = goSrc.indexOf('let arenaShell: ReturnType<typeof mountBoardArenaShell> | null = null;');
  const bootIdx = goSrc.lastIndexOf('else boot();');
  assert.ok(declIdx > 0 && declIdx < bootIdx, 'arenaShell declared at top before boot()');
  assert.ok(goSrc.includes("isMatchScreen: () => !matchEl.hidden && state.reviewAt === null && !state.counting"));
  assert.ok(goSrc.includes("isActive: () => !arenaExiting && (!matchEl.hidden || !endEl.hidden)"));
  assert.ok(goSrc.includes("rulesUrl: '/how-to-play/go/'"));
  assert.ok(goSrc.includes("setArenaMode(null, document, window);"));
  // 原契约保留：原生监听器、数子 onCountCell、popstate 守卫、SGF 导出原样保留
  assert.ok(goSrc.includes("if (state.counting) { onCountCell(i); return; }"));
  assert.ok(goSrc.includes("window.addEventListener('popstate'"));
  assert.ok(goSrc.includes('mountExportButton({'));
  assert.ok(goSrc.includes('exitMatchToLobby'));
  assert.ok(goHtml.includes('id="go-countbar"') && goHtml.includes('id="go-scorepanel"') && goHtml.includes('id="go-takebackcard"'));
});

test('T5-B3 共享外壳 extraSheetItems 纯增量且支持函数动态求值', () => {
  assert.ok(shellSrc.includes('extraSheetItems?: ArenaSheetItem[] | (() => ArenaSheetItem[])'));
  assert.ok(shellSrc.includes("typeof opts.extraSheetItems === 'function'"));
  // createBoardArenaSheetItems 不传 doc.fullscreenEnabled 时不炸且默认 5 项（非全屏环境 4 项 + fullscreen 视环境）
  const fakeBtn = {} as HTMLElement;
  const items = createBoardArenaSheetItems({
    soundBtn: fakeBtn,
    rulesUrl: '/how-to-play/go/',
    openLeaveCard: () => {},
    doc: { fullscreenEnabled: false } as unknown as Document,
    win: { t: (k: string) => k, open: () => null } as unknown as Window,
  });
  assert.deepEqual(items.map((i) => i.id), ['sound', 'motion', 'rules', 'exit']);
});

test('T5-B3 CSS 契约：不用 @layer / 不声明 --brand-50..900 / z-index 走标尺且值合规 / blur ≤24px', () => {
  const bareCss = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!bareCss.includes('@layer'));
  assert.ok(!/--brand-(50|100|200|300|400|500|600|700|800|900)\s*:/.test(css));
  const zRe = /z-index:\s*([^;!]+)/g;
  let m: RegExpExecArray | null;
  while ((m = zRe.exec(css))) {
    const v = m[1].trim();
    if (v.startsWith('var(')) {
      assert.ok(v.includes('--arena-z-'), `z-index uses --arena-z-*: ${v}`);
    } else {
      assert.ok(['0', '1', '5'].includes(v), `literal z-index allowed small: ${v}`);
    }
  }
  const blurRe = /blur\((\d+(?:\.\d+)?)px\)/g;
  while ((m = blurRe.exec(css))) {
    assert.ok(Number(m[1]) <= 24, `blur <= 24px, got ${m[1]}`);
  }
  // 关键显隐规则必须带 :not([hidden])（对 match/end/levelcard/countbar 的 display:flex/grid !important）
  assert.ok(css.includes('.go-countbar:not([hidden])'));
  assert.ok(css.includes('.go-scorepanel:not([hidden])'));
  assert.ok(css.includes('.go-precision-bar[hidden]'));
});

test('T5-B3 复用 i18n 键在全部 6 语言存在（dictVersion 不变）', () => {
  const keys = [
    'common.confirm', 'bg.bg_go_step1_t', 'bg.bg_go_cancel', 'bg.bg_go_undo', 'bg.bg_go_pass',
    'bg.bg_go_level', 'bg.bg_go_replay', 'bj.resign', 'bj.confirm_resign',
    'bg.bg_go_situation_aria', 'bg.bg_go_score_panel_aria', 'bg.bg_go_count_ok', 'bg.bg_go_step3_t',
  ];
  for (const lang of LOCALES) {
    const dict = JSON.parse(read(`public/i18n/${lang}.json`));
    const get = (k: string) => k.split('.').reduce((o: any, p) => o?.[p], dict);
    for (const k of keys) {
      const v = get(k);
      assert.ok(typeof v === 'string' && v.length > 0, `${lang} missing ${k}`);
    }
  }
});

test('T5-B3 precisionActiveContext 对局屏可见且结算屏隐藏', () => {
  const src = read('src/games/go/index.ts');
  const rnMatch = src.match(/function precisionActiveContext\(\): boolean \{[\s\S]*?\n\}/);
  assert.ok(rnMatch, 'precisionActiveContext present');
  assert.ok(rnMatch[0].includes('!matchEl.hidden && endEl.hidden && !arenaExiting'), 'match visible + end hidden');
  assert.ok(!rnMatch[0].includes('!endEl.hidden'), 'endEl.hidden must not be negated');
});

test('T5-B3 Loupe 在所有目标位置（含中线/一线）均不遮目标屏幕点且留 ≥14px 净距', () => {
  const board = { left: 25, top: 276, width: 340, height: 340 };
  for (let gx = 0; gx < 19; gx += 3) {
    for (let gy = 0; gy < 19; gy += 3) {
      const p = computeLoupePlacement(gx, gy, 19, board, LOUPE_SIZE_PX, 390, 844, 720);
      const [vx, vy] = goIntersectionViewXY(19, gx, gy);
      const s = Math.min(board.width, board.height) / GO_VIEW_SIZE;
      const tx = board.left + (board.width - GO_VIEW_SIZE * s) / 2 + vx * s;
      const ty = board.top + (board.height - GO_VIEW_SIZE * s) / 2 + vy * s;
      const outside = tx < p.left - 14 || tx > p.left + LOUPE_SIZE_PX + 14 || ty < p.top - 14 || ty > p.top + LOUPE_SIZE_PX + 14;
      assert.ok(outside, `target (${gx},${gy}) clear of loupe ${JSON.stringify(p)} at ${tx.toFixed(1)},${ty.toFixed(1)}`);
    }
  }
});
