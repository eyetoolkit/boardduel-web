import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { decideEscapeAction, runEscapeLeave } from '../src/shared/esc-leave.ts';

const root = process.cwd();
const liveMatch = { screen: 'match', over: false, inReplay: false, leaveCardOpen: false, otherModalOpen: false };

test('decideEscapeAction: 对局安全分级优先级正确', () => {
  assert.equal(decideEscapeAction(liveMatch), 'open-leave-card');
  // 非 match 屏不介入
  assert.equal(decideEscapeAction({ ...liveMatch, screen: 'lobby' }), 'ignore');
  assert.equal(decideEscapeAction({ ...liveMatch, screen: 'end' }), 'ignore');
  // 回放中 Esc 交还给退出回放逻辑
  assert.equal(decideEscapeAction({ ...liveMatch, inReplay: true }), 'ignore');
  // 离开确认已打开时优先关闭，绝不退出
  assert.equal(decideEscapeAction({ ...liveMatch, leaveCardOpen: true, otherModalOpen: true }), 'close-leave-card');
  // 其他可关闭弹层优先于打开离开确认
  assert.equal(decideEscapeAction({ ...liveMatch, otherModalOpen: true }), 'close-other-modal');
  // 终局不弹确认也不直跳
  assert.equal(decideEscapeAction({ ...liveMatch, over: true }), 'ignore');
});

test('runEscapeLeave: DOM 行为与焦点安全（打开聚焦继续对局，关闭仅隐藏）', () => {
  let focusedOpts = null;
  const leaveCard = { hidden: true };
  const leaveStay = { focus(opts) { focusedOpts = opts; } };
  let closedOther = 0;
  const dom = { leaveCard, leaveStay, closeOtherModal() { closedOther++; } };

  // open
  assert.equal(runEscapeLeave('open-leave-card', dom), true);
  assert.equal(leaveCard.hidden, false);
  assert.deepEqual(focusedOpts, { preventScroll: true });

  // close（不移动焦点到已隐藏按钮、不改位置）
  assert.equal(runEscapeLeave('close-leave-card', dom), true);
  assert.equal(leaveCard.hidden, true);

  // close-other
  assert.equal(runEscapeLeave('close-other-modal', dom), true);
  assert.equal(closedOther, 1);
  assert.equal(leaveCard.hidden, true);

  // ignore
  assert.equal(runEscapeLeave('ignore', dom), false);
});

test('7 款棋源码不再有无确认 Esc 直退，且全部接入统一守卫', () => {
  const games = ['chess', 'reversi', 'tictactoe', 'connect4', 'gomoku', 'xiangqi', 'checkers'];
  for (const g of games) {
    const src = fs.readFileSync(path.join(root, 'src/games', g, 'index.ts'), 'utf8');
    assert.ok(!/if \(e\.key === 'Escape' && state\.screen === 'match'\) (?:\{\s*)?exitMatchToLobby\(\);/.test(src), g + ' 仍存在 Esc 直接退局');
    assert.ok(src.includes("from '../../shared/esc-leave'"), g + ' 缺少 esc-leave 导入');
    assert.ok(src.includes('decideEscapeAction({'), g + ' 未调用 decideEscapeAction');
  }
  // 围棋原本就是安全行为：Esc 只关弹窗，不含 Esc 直退
  const goSrc = fs.readFileSync(path.join(root, 'src/games/go/index.ts'), 'utf8');
  assert.ok(!/if \([^)]*Escape[^)]*\) \{?\s*exitMatchToLobby\(\)/.test(goSrc), 'go Esc 不应直接退局');
});
