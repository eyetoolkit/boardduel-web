import '../../styles/arena-tokens.css';
import '../../styles/arena-skin.css';
import '../../styles/arena-ios-feel.css';
import { applyMotionPref } from '../../shared/motion-pref';
import { setArenaMode } from '../../shared/arena-mode';
import { mountBoardArenaShell } from '../../shared/arena-board-shell';
import '../../styles/arena-shell.css';
import '../../styles/arena-board-stage.css';

applyMotionPref();

let arenaShell: ReturnType<typeof mountBoardArenaShell> | null = null;
let arenaExiting = false;

import { decideEscapeAction, runEscapeLeave } from '../../shared/esc-leave';
/**
 * BoardDuel · Connect 4 · arena 范式拷贝（2026-10-03）
 * ------------------------------------------------------------
 * 直接镜像 tictactoe 的 11 项范式：
 *   · 三屏布局 + 两段式大厅
 *   · 双棋钟 + 头像 + AI 难度键 + 退出守卫 + 终局延迟
 *   · 音效（<audio> 主通道 + WebAudio 兜底） + 棋谱回放（moves[] 纯函数）
 *   · 结算页 i18n（再来一局 / 回看棋谱 / 回大厅） + 浏览器语言自动探测
 *
 * 与 tictactoe 的差异：
 *   · 棋盘 6 行 × 7 列（重力下落，点列顶投子）
 *   · m 序列按"列号 0..6"记录，回放时按 col 还原（c4drop 自动算行号）
 *
 * 完整范式清单见 E:/Users/workbuddy/游戏检测/_playbook/08-arena-pattern-template.md
 */
import {
  setupNav, startTimer, stopTimer, createTimer, fmtClock,
  toast, type Mode,
} from '../game-core';
import { wireLobbyChrome } from '../../lobby-chrome';
import {
  emptyBoard, cloneBoard, drop as c4drop, bestMove, checkWinner,
  deriveMovesFromBoard, lastPlacedCell,
  ROWS, COLS,
  type Board as CBoard, type Player as CPlayer, type Difficulty as CDifficulty,
} from './engine';
import {
  enterRoom, sendWs, inviteCode, clearInviteParam,
  roomLiveFromState, opponentNameFromState,
  type OnlineState, type OnlineMsg,
  isMoveRejected, stateBody,
} from '../online-core';
import { modeFromUrl, levelFromUrl } from '../shared';
import { diffCellAnims, animClassSuffix, animDelayStyle } from '../../shared/board-anim';
import { buildMoveList } from '../../shared/export-record';
import { mountExportButton } from '../../shared/export-ui';
import { runAiSearch } from '../../shared/ai-worker';
import Connect4AiWorker from './ai-worker.ts?worker';
import { openFriendRoom } from '../friend-room';
import { reportRound, isClassroom, urlRoomCode, ensureStudentCode } from '../../shared/teacher-track';
import { parseGameOver } from '../../shared/game-over';
import { playSfx, sfxOn, setSfx, unlockSfx } from '../../shared/sfx';

/* ======================
 * 棋盘常量
 * ====================== */
const SLOT_W = 420;
const SLOT_H = SLOT_W * ROWS / COLS;
const PAD = 16;
const R = (SLOT_W - 2 * PAD) / (COLS * 2.4);
const CELL = (SLOT_W - 2 * PAD) / COLS;

/* ======================
 * DOM 引用
 * ====================== */
const boardEl = document.getElementById('bd-board') as HTMLDivElement;
const turnEl = document.getElementById('c4-turn') as HTMLElement;
const statusEl = document.getElementById('c4-status') as HTMLElement;
const modeEl = document.getElementById('c4-mode-v') as HTMLElement;
const undoBtn = document.getElementById('c4-undo') as HTMLButtonElement;
const resignBtn = document.getElementById('c4-resign') as HTMLButtonElement;
const levelBtn = document.getElementById('c4-level') as HTMLButtonElement;
const levelCard = document.getElementById('c4-levelcard') as HTMLElement;
const levelClose = document.getElementById('c4-level-close') as HTMLButtonElement;
const replayBtn = document.getElementById('c4-replay') as HTMLButtonElement;
const soundBtn = document.getElementById('c4-sound') as HTMLButtonElement;
const replayBar = document.getElementById('c4-replaybar') as HTMLElement;
const rpFirst = document.getElementById('c4-rp-first') as HTMLButtonElement;
const rpPrev = document.getElementById('c4-rp-prev') as HTMLButtonElement;
const rpPlay = document.getElementById('c4-rp-play') as HTMLButtonElement;
const rpNext = document.getElementById('c4-rp-next') as HTMLButtonElement;
const rpLast = document.getElementById('c4-rp-last') as HTMLButtonElement;
const rpExit = document.getElementById('c4-rp-exit') as HTMLButtonElement;
const rpRange = document.getElementById('c4-rp-range') as HTMLInputElement;
const rpPos = document.getElementById('c4-rp-pos') as HTMLElement;
const matchEl = document.getElementById('c4-match') as HTMLElement;
const endEl = document.getElementById('c4-end') as HTMLElement;
const endVerdict = document.getElementById('c4-end-verdict') as HTMLElement;
const endLine = document.getElementById('c4-end-line') as HTMLElement;
const rematchBtn = document.getElementById('c4-rematch') as HTMLButtonElement;
const reviewBtn = document.getElementById('c4-review') as HTMLButtonElement;
const endLobbyBtn = document.getElementById('c4-end-lobby') as HTMLButtonElement;
const leaveCard = document.getElementById('c4-leavecard') as HTMLElement;
const leaveClose = document.getElementById('c4-leave-close') as HTMLButtonElement;
const leaveStay = document.getElementById('c4-leave-stay') as HTMLButtonElement;
const leaveYes = document.getElementById('c4-leave-yes') as HTMLButtonElement;
const backLobbyBtn = document.getElementById('c4-back-lobby') as HTMLButtonElement;
const clockMeTime = document.getElementById('go-clock-me-time') as HTMLElement;
const clockMeCard = document.getElementById('go-clock-me') as HTMLElement;
const clockOppCard = document.getElementById('go-clock-opp') as HTMLElement;
const clockOppWho = document.getElementById('go-clock-opp-who') as HTMLElement;

setupNav('connect4');

/* ======================
 * 状态
 * ====================== */
type UIState = {
  screen: 'match' | 'end';
  mode: Mode;
  level: CDifficulty;
  board: CBoard;
  player: CPlayer;
  lastMove: number;
  over: boolean;
  /** 每步快照：用于 Undo */
  history: { board: CBoard; player: CPlayer; lastMove: number }[];
  /** 完整落子序列（按 col 0..6 记录，重力计算由 c4drop 负责） */
  moves: number[];
  timer: ReturnType<typeof createTimer>;
  aiThinking: boolean;
  reviewAt: number | null;
  replayPlaying: boolean;
  ws: WebSocket | null;
  roomCode: string | null;
  /** 对手已进房（2026-10-06）：false 时棋盘锁定、计时不走、对手侧显示「等待中」 */
  roomLive: boolean;
  /** 对手昵称，服务端 start/state 广播带来 */
  oppName: string | null;
  myIdx: number | null;
  sawGameOver: boolean;
};

const state: UIState = {
  screen: 'match',
  mode: 'ai',
  // 大厅「vs AI Master」卡深链 ?level=hard（2026-10-23 接线，曾不读）
  level: levelFromUrl('medium', ['easy', 'medium', 'hard'] as const),
  board: emptyBoard() as CBoard,
  player: 1,
  lastMove: -1,
  over: false,
  history: [],
  moves: [],
  timer: createTimer(),
  aiThinking: false,
  reviewAt: null,
  replayPlaying: false,
  ws: null,
  roomCode: null,
  roomLive: false,
  oppName: null,
  myIdx: null,
  sawGameOver: false,
};

const MODE_PAGE = '/games/connect4/lobby/';

/* ======================
 * 工具函数
 * ====================== */
function pieceColor(p: CPlayer): string {
  return p === 1 ? 'var(--c4-p1, #FF6A3C)' : 'var(--c4-p2, #2FC4C9)';
}

/** 渲染棋盘（按 reviewAt 决定看最新还是看历史；moves 序列按 col 重放） */
function viewBoard(moves: number[], reviewAt: number | null): { b: CBoard; lastMove: number } {
  const b = emptyBoard() as CBoard;
  const n = reviewAt === null ? moves.length : reviewAt + 1;
  let last = -1;
  for (let k = 0; k < Math.min(n, moves.length); k++) {
    const col = moves[k];
    if (col < 0 || col >= COLS) continue;
    const p = (k % 2 === 0 ? 1 : 2) as CPlayer;
    const idx = c4drop(b, col, p);
    if (idx >= 0) last = idx;
  }
  return { b, lastMove: last };
}

/* ======================
 * 渲染
 * ====================== */
/** 上一帧盘面快照：落子动画按 diff 注入（见 shared/board-anim.ts）。
 *  退出回放时置 null——否则从历史位置跳回实时盘会误放一串动画。 */
let animPrevBoard: CBoard | null = null;

function render(): void {
  const { b, lastMove } = viewBoard(state.moves, state.reviewAt);
  const renderBoard = state.reviewAt !== null ? b : state.board;
  const lastIdx = state.reviewAt !== null ? lastMove : state.lastMove;

  // 动画三件套：只给相对上一帧真正变化的格子挂一次性类。
  // 回放态不播（历史盘面跳变会全盘乱pop），但快照照常更新。
  const anim = diffCellAnims(animPrevBoard, renderBoard, state.reviewAt === null, { lastIdx, cols: COLS });
  animPrevBoard = renderBoard.slice();

  // 列落子提示（顶部）+ 棋盘格子 + 棋子
  let header = '';
  // 能不能落子只看「轮到谁」，不能按 mode 一刀切：
  // 之前写成 state.mode !== 'online'，导致联机房间一个命中区都没有 —— 联机完全下不了子。
  const canDrop = state.mode === 'ai' ? (state.player === 1 && !state.aiThinking)
    : state.mode === 'online' ? onlineMyTurn()
    : true; // pass & play
  for (let c = 0; c < COLS; c++) {
    const cx = PAD + c * CELL + CELL / 2;
    const hoverable = !state.over && state.board[c] === 0 && canDrop;
    if (hoverable) {
      header += `<g class="c4-cell" data-c="${c}" style="cursor:pointer">
        <rect class="hit" x="${PAD + c * CELL}" y="0" width="${CELL}" height="${SLOT_H}" fill="transparent"/>
        <polygon points="${cx - 9},${PAD - 3} ${cx + 9},${PAD - 3} ${cx},${PAD + 12}" fill="${pieceColor(state.player)}" opacity="0.55"/>
      </g>`;
    }
  }

  let board = '';
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cx = PAD + c * CELL + CELL / 2;
      const cy = PAD + r * CELL + CELL / 2;
      board += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="transparent" stroke="var(--c4-hole, rgba(124,58,237,.20))" stroke-width="0.6"/>`;
    }
  }
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const idx = r * COLS + c;
      const v = renderBoard[idx];
      if (v === 0) continue;
      const cx = PAD + c * CELL + CELL / 2;
      const cy = PAD + r * CELL + CELL / 2;
      board += `<circle class="c4-piece${lastIdx === idx ? ' is-last' : ''}${animClassSuffix(anim, idx)}"${animDelayStyle(anim, idx)} cx="${cx}" cy="${cy}" r="${R}" fill="${pieceColor(v as CPlayer)}"/>`;
    }
  }

  boardEl.innerHTML = `<svg viewBox="0 0 ${SLOT_W} ${SLOT_H}" aria-label="Connect 4 board">
    <rect x="0" y="0" width="${SLOT_W}" height="${SLOT_H}" fill="var(--c4-plate, #FFFFFF)" rx="10"/>
    <rect x="${PAD - 6}" y="${PAD - 6}" width="${SLOT_W - 2 * (PAD - 6)}" height="${SLOT_H - 2 * (PAD - 6)}" rx="8" fill="var(--c4-bg, #FFFFFF)" stroke="var(--c4-edge, rgba(124,58,237,.22))"/>
    ${header}${board}
  </svg>`;
  boardEl.querySelectorAll<SVGGElement>('.c4-cell').forEach((g) => {
    g.addEventListener('click', () => onCell(Number(g.dataset.c)));
  });

  renderHud();
  renderClockHud();
}

function renderHud(): void {
  const thinking = !state.over && state.aiThinking && state.mode === 'ai' && state.player === 2;
  let label: string;
  if (state.reviewAt !== null) {
    label = window.t('bg.bg_connect4_replay');
  } else if (state.over) {
    label = window.t('bi.game_over');
  } else if (state.mode === 'pass') {
    label = state.player === 1 ? window.t('bg.bg_connect4_you_red_lc') : window.t('bg.bg_connect4_pass_teal_lc');
  } else if (state.mode === 'online') {
    // 🔴 2026-10-23：联机 HUD 不能显示「引擎」—— 对方是真人。
    //   原实现按 player===1 显示「你（红）」否则「引擎（青）」，坐 seat1 的玩家
    //   整局顶着「引擎」标签。改为按是否轮到我显示（与 onlineMyTurn 同口径）。
    const myTurnNow = state.roomLive && state.myIdx !== null && state.player === state.myIdx + 1;
    label = !state.roomLive
      ? window.t('bg.bg_common_waiting_opponent')
      : (myTurnNow ? window.t('connect4.your_turn') : window.t('connect4.opponent_turn'));
  } else {
    label = state.player === 1
      ? window.t('bg.bg_connect4_you_red_lc')
      : (thinking ? 'Engine · ' + window.t('status.thinking') : window.t('bg.bg_connect4_engine_teal_lc'));
  }
  turnEl.textContent = label;
  turnEl.className = 'go-turn-you' + (thinking ? ' is-thinking' : '');

  statusEl.textContent = statusLabel();
  const lvName = state.level === 'easy' ? window.t('bg.bg_connect4_lv1') :
                  state.level === 'medium' ? window.t('bg.bg_connect4_lv2') :
                  window.t('bg.bg_connect4_lv3');
  modeEl.textContent = state.mode === 'ai'
    ? window.t('bi.vs_ai_prefix') + ' ' + lvName
    : state.mode === 'pass' ? window.t('bi.pass_play')
    : window.t('bi.online') + (state.roomCode ? ' · ' + state.roomCode : '');
}

function statusLabel(): string {
  if (state.over) {
    const w = checkWinner(state.board).winner;
    if (w === 3) return window.t('bi.draw');
    return w === 1
      ? window.t('bi.red_wins')
      : (state.mode === 'ai' ? window.t('bi.ai_wins') : window.t('bi.teal_wins'));
  }
  if (state.aiThinking) return window.t('status.thinking');
  // 色名走既有键（bg_connect4_pass_teal_lc = "Teal"），不靠正则从 "... wins" 里剥词
  return state.player === 1
    ? window.t('bg.bg_connect4_you_red_lc') + ' ' + window.t('bg.bg_connect4_turn')
    : window.t('bg.bg_connect4_pass_teal_lc') + ' ' + window.t('bg.bg_connect4_turn');
}

function renderClockHud(): void {
  if (state.mode === 'ai') {
    clockMeCard.classList.toggle('is-active', !state.over && state.player === 1 && !state.aiThinking);
    clockOppCard.classList.toggle('is-active', !state.over && (state.player === 2 || state.aiThinking));
  } else if (state.mode === 'pass') {
    clockMeCard.classList.toggle('is-active', false);
    clockOppCard.classList.toggle('is-active', false);
  } else {
    const myTurn = state.roomLive && state.myIdx !== null && state.player === (state.myIdx === 0 ? 1 : 2);
    clockMeCard.classList.toggle('is-active', !state.over && myTurn);
    clockOppCard.classList.toggle('is-active', !state.over && !myTurn && state.roomLive);
  }
  // 对手侧标签统一在此设置（原先靠 data-i18n，但 i18n 的 MutationObserver
  // 会把 JS 设的文案覆盖回去，2026-10-06 已摘掉该节点的 data-i18n）：
  //   联机 → 未开局「等待中…」，开局后显示服务端带来的真实昵称
  //   其余 → 引擎 / 玩家 2 的固定名
  clockOppWho.textContent = state.mode === 'online'
    ? (state.roomLive && state.oppName ? state.oppName : window.t('bg.bg_common_waiting_opponent'))
    : window.t('bg.bg_connect4_engine_teal');
}

/* ======================
 * 落子
 * ====================== */
function placeLocal(col: number, p: CPlayer): number {
  state.moves.push(col);
  const idx = c4drop(state.board, col, p);
  state.lastMove = idx;
  playSfx('place');           // 唯一出口（gomoku/tictactoe 同款范式）
  return idx;
}

function onCell(col: number): void {
  if (state.over || state.board[col] !== 0) return;
  if (state.mode === 'ai' && state.aiThinking) return;
  if (state.mode === 'ai' && state.player !== 1) return;
  if (state.mode === 'online' && !onlineMyTurn()) return;
  if (state.reviewAt !== null) return;

  pushHistory();
  if (state.mode === 'online') {
    state.player = ((state.myIdx ?? 0) + 1) as CPlayer;
  }
  placeLocal(col, state.player);
  afterMove();
  if (state.mode === 'online' && state.ws) {
    sendWs(state as OnlineState, { type: 'place', p: state.player, c: col, by: state.myIdx ?? 0 });
  }
}

function pushHistory(): void {
  state.history.push({ board: cloneBoard(state.board), player: state.player, lastMove: state.lastMove });
}

function afterMove(): void {
  const r = checkWinner(state.board);
  if (r.winner !== 0) {
    state.over = true;
    stopTimer(state.timer);
    render();
    finish(r.winner as CPlayer, r.line);
    return;
  }
  if (state.board.every((v) => v !== 0)) {
    state.over = true;
    stopTimer(state.timer);
    render();
    finishDraw();
    return;
  }
  state.player = state.player === 1 ? 2 : 1;
  render();
  if (state.mode === 'ai' && state.player === 2) {
    aiMove();
  }
}

/* ======================
 * AI 思考节奏（gomoku/tictactoe 同款范式）
 * ====================== */
const AI_THINK_MS: Record<CDifficulty, number> = { easy: 520, medium: 660, hard: 820 };
let aiTimer = 0;

function cancelAiMove(): void {
  if (aiTimer) { clearTimeout(aiTimer); aiTimer = 0; }
  state.aiThinking = false;
}

function aiMove(extraMs = 0): void {
  if (aiTimer) clearTimeout(aiTimer);
  state.aiThinking = true;
  render();
  const base = AI_THINK_MS[state.level] ?? AI_THINK_MS.medium;
  const jitter = Math.round(base * (Math.random() * 0.24 - 0.12));
  aiTimer = window.setTimeout(() => {
    aiTimer = 0;
    state.aiThinking = false;
    if (state.over || state.screen !== 'match' || state.reviewAt !== null || state.player !== 2) {
      render();
      return;
    }
      void runAiSearch(
        Connect4AiWorker,
        { board: state.board, player: 2, level: state.level },
        4000,
        () => bestMove(state.board, 2, state.level),
      ).then((m) => {
        if (state.over || state.screen !== 'match' || state.reviewAt !== null || state.player !== 2) {
          render();
          return;
        }
        const col = m as number;
        if (col < 0) { render(); return; }
        pushHistory();
        placeLocal(col, 2);
        afterMove();
      });
  }, Math.max(160, base + jitter + extraMs));
}

/* ======================
 * 终局
 * ====================== */
let endScreenTimer = 0;
function scheduleEndScreen(): void {
  if (endScreenTimer) window.clearTimeout(endScreenTimer);
  endScreenTimer = window.setTimeout(() => {
    endScreenTimer = 0;
    if (state.over && state.screen === 'match' && state.reviewAt === null) showScreen('end');
  }, 1500);
}

function notation(i: number): string {
  const col = String.fromCharCode(65 + (i % COLS));
  const row = (Math.floor(i / COLS) + 1).toString();
  return col + row;
}

function finish(winner: CPlayer, line: number[] | null): void {
  if (state.mode === 'online' && isClassroom() && state.roomCode) {
    const dur = state.timer ? Date.now() - state.timer.startedAt : 0;
    const me = ((state.myIdx ?? 0) + 1) as CPlayer;
    const youWin = winner === me;
    reportRound(state.roomCode, {
      round: 1, solved: youWin, duration_ms: dur,
      outcome: youWin ? 'win' : 'loss',
    });
  }

  const verdict = state.mode === 'ai'
    ? (winner === 1 ? window.t('bi.you_win') : window.t('bi.ai_wins'))
    : state.mode === 'pass'
      ? (winner === 1 ? window.t('bi.red_wins') : window.t('bi.teal_wins'))
      : (winner === ((state.myIdx ?? 0) + 1) ? window.t('bi.you_win') : window.t('bi.you_lose'));
  endVerdict.textContent = verdict;
  endLine.textContent = line && line.length ? line.map(notation).join(' – ') : '—';
  // 🔴 2026-10-23：样式/音效按「本方是否获胜」判，不能按 winner===1。
  //   联机坐 seat1（player 2）获胜时 winner===1 为假 —— 赢局配输字红 Style + lose 音。
  const meWon = state.mode === 'online' ? winner === ((state.myIdx ?? 0) + 1) : winner === 1;
  endVerdict.className = 'go-end-verdict ' + (meWon ? 'is-win' : 'is-loss');
  playSfx(meWon ? 'win' : 'lose');
  // 终局快照给「分享结果」卡片：AI 模式下 1 号是玩家，联机看自己那一手
  snapshotResult(meWon);

  toast(verdict + (line && line.length ? ' · ' + line.map(notation).join(' – ') : ''));
  scheduleEndScreen();
}

function finishDraw(): void {
  endVerdict.textContent = window.t('bi.draw');
  endVerdict.className = 'go-end-verdict';
  endLine.textContent = window.t('bi.board_full');
  toast(window.t('bi.draw'));
  snapshotResult(false);   // 和棋不算赢
  scheduleEndScreen();
}

/* ======================
 * 棋谱回放
 * ====================== */
let replayTimer = 0;
const REPLAY_MS = 700;

function resetReplayUI(): void {
  state.replayPlaying = false;
  if (replayTimer) { clearTimeout(replayTimer); replayTimer = 0; }
  state.reviewAt = null;
  // 退出回放：清空动画快照，避免从历史位置跳回实时盘时误放一串 pop
  animPrevBoard = null;
  replayBar.hidden = true;
  document.body.classList.remove('bd-replay');
}

function enterReplay(): void {
  if (!state.moves.length) { toast(window.t('bg.bg_common_no_moves_yet')); return; }
  cancelAiMove();
  if (state.screen !== 'match') showScreen('match');
  state.reviewAt = 0;
  replayBar.hidden = false;
  document.body.classList.add('bd-replay');
  syncReplayBar();
  render();
  startReplay();
}

function exitReplay(): void {
  resetReplayUI();
  if (state.over) showScreen('end'); else showScreen('match');
  render();
}

function syncReplayBar(): void {
  const total = state.moves.length;
  const at = state.reviewAt === null ? total - 1 : state.reviewAt;
  rpRange.max = String(Math.max(0, total - 1));
  rpRange.value = String(Math.max(0, at));
  rpPos.textContent = (at + 1) + ' / ' + total;
  rpPlay.classList.toggle('is-playing', state.replayPlaying);
}

function seek(n: number): void {
  if (state.reviewAt === null) return;
  const max = state.moves.length - 1;
  state.reviewAt = Math.max(0, Math.min(max, n));
  syncReplayBar();
  render();
}

function startReplay(): void {
  if (state.reviewAt === null) return;
  const max = state.moves.length - 1;
  if (state.reviewAt >= max) { state.reviewAt = 0; syncReplayBar(); render(); }
  state.replayPlaying = true;
  syncReplayBar();
  const step = (): void => {
    if (!state.replayPlaying) return;
    const nxt = (state.reviewAt ?? 0) + 1;
    if (nxt > max) { stopReplay(); return; }
    seek(nxt);
    playSfx('place');
    replayTimer = window.setTimeout(step, REPLAY_MS);
  };
  replayTimer = window.setTimeout(step, REPLAY_MS);
}

function stopReplay(): void {
  state.replayPlaying = false;
  if (replayTimer) { clearTimeout(replayTimer); replayTimer = 0; }
  syncReplayBar();
}

rpFirst.addEventListener('click', () => { stopReplay(); seek(0); });
rpPrev.addEventListener('click', () => { stopReplay(); seek((state.reviewAt ?? 0) - 1); });
rpNext.addEventListener('click', () => { stopReplay(); seek((state.reviewAt ?? 0) + 1); });
rpLast.addEventListener('click', () => { stopReplay(); seek(state.moves.length - 1); });
rpPlay.addEventListener('click', () => state.replayPlaying ? stopReplay() : startReplay());
rpExit.addEventListener('click', exitReplay);
rpRange.addEventListener('input', () => { stopReplay(); seek(Number(rpRange.value)); });

/* ======================
 * Undo / Resign
 * ====================== */
function undo(): void {
  if (state.over) return;
  // 🔴 2026-10-15 新增：联机禁用（与 tictactoe 一致）。undo 不看是谁走的，
  //   能把对手的棋子从自己屏幕上撤掉，而 onlineMyTurn 按 moves.length 推回合，
  //   撤完自己这边又变成「轮到我」→ 双方同时可走 → 永久分叉。
  if (state.mode === 'online') { toast(window.t('bj.undo_offline_only')); return; }
  cancelAiMove();
  if (state.history.length === 0) return;
  // 🔴 2026-10-15 修复：AI 模式下 history 回退 2 步（玩家 + AI），
  //   但修复前 moves 只在函数末尾 pop 一次 → 棋盘退 2 子而 moves 只退 1，
  //   两者错位。后果：回放出现幽灵子；联机 onlineMyTurn() 用 moves.length 判回合 → 永久错位 → 房间卡死。
  // 修法：moves 的回退次数必须与 history 完全一致，收进同一个循环。
  const steps = state.mode === 'ai' && state.history.length >= 2 ? 2 : 1;
  for (let k = 0; k < steps; k++) {
    const last = state.history.pop()!;
    state.board = last.board;
    state.player = last.player;
    state.lastMove = last.lastMove;
    state.moves.pop();
  }
  render();
}

let resignArmed = false;
let resignTimer = 0;
function resign(): void {
  if (state.over) return;
  if (!resignArmed) {
    resignArmed = true;
    resignBtn.textContent = window.t('bj.confirm_resign');
    resignBtn.classList.add('is-confirm');
    resignTimer = window.setTimeout(() => {
      resignArmed = false;
      resignBtn.textContent = window.t('bj.resign');
      resignBtn.classList.remove('is-confirm');
    }, 2200);
    return;
  }
  clearTimeout(resignTimer);
  resignArmed = false;
  resignBtn.textContent = window.t('bj.resign');
  resignBtn.classList.remove('is-confirm');
  doResign();
}

function doResign(): void {
  if (state.over) return;
  cancelAiMove();
  // 联机必须通知服务端。connect4/reversi 此前与 chess/xiangqi/tictactoe 一样是纯本地
  // 判负（那一批只补了后者三款），后果：对手永远不知情、服务端 status 停在 'playing'、
  // 无 Elo 无金币结算、房间不收尾 —— 而且认输后再战会被服务端的局中守卫拒绝。
  if (state.mode === 'online' && state.ws) sendWs(state as OnlineState, { type: 'resign' });
  state.over = true;
  stopTimer(state.timer);
  endVerdict.textContent = window.t('bj.you_resigned');
  endVerdict.className = 'go-end-verdict is-loss';
  endLine.textContent = '—';
  toast(window.t('bj.resigned'));
  scheduleEndScreen();
}

/* ======================
 * 难度键
 * ====================== */
levelBtn.addEventListener('click', () => {
  if (state.mode !== 'ai') return;
  levelCard.hidden = false;
  levelCard.querySelectorAll<HTMLButtonElement>('.go-level-opt').forEach((b) => {
    b.classList.toggle('is-cur', b.dataset.level === state.level);
  });
});
levelClose.addEventListener('click', () => { levelCard.hidden = true; });
levelCard.addEventListener('click', (e) => { if (e.target === levelCard) levelCard.hidden = true; });
levelCard.querySelectorAll<HTMLButtonElement>('.go-level-opt').forEach((b) => {
  b.addEventListener('click', () => {
    const lv = b.dataset.level as CDifficulty;
    levelCard.hidden = true;
    if (state.mode !== 'ai' || lv === state.level) return;
    state.level = lv;
    toast(window.t('bj.engine_set_to', { level: lv.toUpperCase() }));
    newGame();
  });
});

/* ======================
 * 声音键
 * ====================== */
function refreshSoundBtn(): void {
  soundBtn.classList.toggle('is-off', !sfxOn());
  soundBtn.setAttribute('aria-pressed', sfxOn() ? 'true' : 'false');
  soundBtn.setAttribute('aria-label', window.t(sfxOn() ? 'bg.bg_connect4_sound_on' : 'bg.bg_connect4_sound_off'));
  soundBtn.setAttribute('title', window.t(sfxOn() ? 'bg.bg_connect4_sound_on' : 'bg.bg_connect4_sound_off'));
}
soundBtn.addEventListener('click', () => {
  setSfx(!sfxOn());
  refreshSoundBtn();
  if (sfxOn()) playSfx('place');
});

/* ======================
 * 退出守卫
 * ====================== */
let backGuard = false;
let backLeaving = false;
let pendingLobbyNav = false;
function armBackGuard(): void {
  if (backGuard) return;
  history.pushState({ c4Guard: 1 }, '', location.href);
  backGuard = true;
}
function disarmBackGuard(): void {
  if (!backGuard) return;
  backGuard = false;
  pendingLobbyNav = false;
}
window.addEventListener('popstate', () => {
  if (backLeaving) { backLeaving = false; return; }
  if (!backGuard) return;
  history.pushState({ c4Guard: 1 }, '', location.href);
  if (state.screen === 'match' && !state.over) {
    leaveCard.hidden = false;
  } else {
    disarmBackGuard();
    if (state.screen === 'match') location.replace(MODE_PAGE);
  }
});

function exitMatchToLobby(): void {
  leaveCard.hidden = true;
  arenaExiting = true;
  arenaShell?.closeSheet({ restoreFocus: false });
  setArenaMode(null, document, window);
  cancelAiMove();
  resetReplayUI();
  leaveRoom();
  if (backGuard) {
    backLeaving = true;
    backGuard = false;
    pendingLobbyNav = true;
    try { history.back(); } catch (e) { location.replace(MODE_PAGE); }
    setTimeout(() => {
      if (pendingLobbyNav) { pendingLobbyNav = false; backLeaving = false; location.replace(MODE_PAGE); }
    }, 600);
  } else {
    location.replace(MODE_PAGE);
  }
}
leaveClose.addEventListener('click', () => { leaveCard.hidden = true; });
leaveStay.addEventListener('click', () => { leaveCard.hidden = true; });
leaveYes.addEventListener('click', exitMatchToLobby);
backLobbyBtn.addEventListener('click', exitMatchToLobby);

/* ======================
 * 结算页三键
 * ====================== */
rematchBtn.addEventListener('click', () => {
  if (state.mode === 'online') {
    if (state.ws) sendWs(state as OnlineState, { type: 'restart' });
    state.over = false; newGame(); return;
  }
  newGame();
});
reviewBtn.addEventListener('click', enterReplay);
endLobbyBtn.addEventListener('click', exitMatchToLobby);

/* 2026-10-06：分享结果 → Canvas 大图卡片（NumeriDuel 范式，可保存 PNG / 系统分享） */
let lastResult: { youWin: boolean; moves: number; durationSec: number } | null = null;
/** 终局时快照，避免之后回放/悔棋改写数据 */
function snapshotResult(youWin: boolean): void {
  lastResult = {
    youWin,
    moves: state.moves.length,
    durationSec: state.timer ? Math.max(1, Math.round((Date.now() - state.timer.startedAt) / 1000)) : 0,
  };
}
document.getElementById('c4-share')?.addEventListener('click', async () => {
  if (!lastResult) { toast(window.t('bg.bg_common_finish_first')); return; }
  const m = await import('../share-card');
  m.shareResult('Connect 4 · 7×6', {
    youWin: lastResult.youWin,
    moves: lastResult.moves,
    durationSec: lastResult.durationSec,
    link: state.roomCode ? location.origin + '/b/connect4/' + state.roomCode : location.origin + '/games/connect4/',
    qrGame: state.roomCode ? 'connect4' : undefined,
    tone: lastResult.youWin ? 'wood' : 'indigo',
  });
});

/* ======================
 * 模式与深链
 * ====================== */
const _initialMode: Mode = inviteCode() ? 'online' : modeFromUrl('ai');
state.mode = _initialMode;

/* ======================
 * 屏幕切换
 * ====================== */
function showScreen(s: 'match' | 'end'): void {
  state.screen = s;
  matchEl.hidden = s !== 'match';
  endEl.hidden = s !== 'end';
  if (s === 'match') document.body.classList.add('bd-in-match');
  else document.body.classList.remove('bd-in-match');
  arenaShell?.sync();
  render();
}

/* ======================
 * 新局
 * ====================== */
function newGame(): void {
  arenaExiting = false;
  cancelAiMove();
  resetReplayUI();
  state.board = emptyBoard() as CBoard;
  state.player = 1;
  state.lastMove = -1;
  state.over = false;
  state.history = [];
  state.moves = [];
  state.aiThinking = false;
  state.sawGameOver = false;
  // 联机：对手没进房时不启钟（2026-10-06）。由 applyRoomState 在 start 到达时再启动。
  if (state.mode !== 'online' || state.roomLive) {
    startTimer(state.timer, (ms) => { clockMeTime.textContent = fmtClock(ms); });
  }
  levelBtn.hidden = state.mode !== 'ai';
  undoBtn.hidden = state.mode === 'online';   // 联机下 undo 会污染对手棋盘（见 undo() 内注释）
  showScreen('match');
  render();
  armBackGuard();
}

/* ======================
 * 联机
 * ====================== */
/**
 * 🔴 回合口径（2026-10-23 重写）：按服务端权威 turn 判，不按 moves 奇偶判。
 *
 *    原实现 `moves.length % 2 === myIdx` 的倒塌链：
 *      applyServerBoard 每帧清空 moves → 本地记谱与服务端着法数脱钩 →
 *      opponent_place 再补一子让奇偶"看起来对" → 而服务端 doMove 是
 *      **先 broadcastState（已含该子）再广播 opponent_place**（games-room.js:881-884），
 *      且 broadcast 无差别发给所有人 —— 接收方在权威盘上又落一子（幻影盘），
 *      moves 被清后重记为 1 条，座位 0 第一回合后奇偶错位**永久锁死**。
 *
 *    现在 state.player 恒等于服务端 turn+1（applyServerBoard 权威采纳），
 *    与 renderClockHud:273 的既有口径统一；moves 只服务回放，不参与回合判定。
 */
function onlineMyTurn(): boolean {
  if (!state.roomLive) return false;   // 对手没进房：棋盘锁定
  if (state.myIdx === null) return false;
  return state.player === state.myIdx + 1;
}

function leaveRoom(): void {
  if (state.ws) {
    try { state.ws.close(); } catch (e) { /* ignore */ }
    state.ws = null;
  }
  state.roomCode = null;
  state.myIdx = null;
}

function handleWs(msg: OnlineMsg): void {
  const t = String(msg.type || '');
  if (t === 'opponent_place') {
    // 🔴 2026-10-23：此分支不再落子。服务端 doMove 的顺序是
    //    「先 broadcastState()（权威盘，已含这一子）再广播 opponent_place」
    //    （games-room.js:881-884），且 broadcast() 无差别发给房间里所有人 ——
    //    每个客户端收到这两帧的先后是固定的 state → opponent_place。
    //    原实现在权威盘上又 placeLocal 一次：接收方棋盘多一枚幻影 disc，
    //    moves 被 applyServerBoard 清空后重记为一条，座位 0 第一回合后
    //    回合奇偶错位永久锁死（房间假死只能刷新）。
    //    opponent_place 现在只承担「对手落子」的提示音；盘面唯一来源是 state 帧。
    const by = typeof msg.by === 'number' ? msg.by : -1;
    if (by >= 0 && by !== state.myIdx) playSfx('place');
  } else if (t === 'start' || t === 'restart_notify') {
    newGame();
  } else if (t === 'opponent_leave') {
    toast(window.t('bg.bg_common_opponent_left'));
  } else if (t === 'game_over') {
    // 原先只 render()：对端收到服务端结算后，屏幕停在一块不会动的棋盘上 ——
    // 没有胜负、没有「再战」按钮（结算屏是另一个默认 hidden 的 section）。
    // 与 chess/xiangqi/tictactoe 同批补上（那一批漏了 connect4/reversi）。
    // 字段口径对齐 games-room.js:1030 settleAndBroadcast：{ winner: 座位号|'draw', reason }
    state.over = true;
    state.sawGameOver = true;
    stopTimer(state.timer);
    // 🔴 2026-10-15：口径收敛到共享解析器。修复前这里是裸读 msg.winner 且只认
    //   [w === 'draw']，而服务端 relay 模式的 drawAccept 广播的是
    //   { kind:'draw', reason:'双方同意' } —— 没有 winner 字段（见 shared/game-over.ts
    //   顶部的契约事故说明）。于是双方同意和棋被渲染成一方胜出的胜负屏。
    //   parseGameOver 同时认 winner:'draw' 与 kind:'draw' 两种形状，
    //   所以前端可以先于服务端上线，部署窗口内也不会错判。
    const go = parseGameOver(msg);
    if (go.draw) {
      endVerdict.textContent = window.t('bi.draw');
      endVerdict.className = 'go-end-verdict is-draw';
      endLine.textContent = window.t('bj.draw_agreed');
    } else {
      // 🔴 判胜负必须先确认 winner 非 null：[null !== myIdx] 会把双方同时显示成失败。
      const iLost = (typeof go.winner === 'number' && state.myIdx !== null) ? go.winner !== state.myIdx : false;
      // 🔴 2026-10-23：终局原因必须参与判词。此前一律渲染「认输」——
      //    判棋模式自然四连服务端发 reason:'natural_over'、超时发 'timeout'
      //    （games-room.js:888/1125），全部被显示成「你认输/对手认输」，
      //    玩家看着下完的棋盘读到一段认输叙事。按 reason 分流：
      //      resign         → 认输判词（保持原样）
      //      timeout        → 胜/负 + 时间到
      //      opponent_left  → 胜 + 对手离开
      //      natural_over 等 → 胜/负 + 棋盘上终局
      const resigned = go.reason === 'resign';
      endVerdict.textContent = resigned
        ? (iLost ? window.t('bj.you_resigned') : window.t('bj.opp_resigned'))
        : (iLost ? window.t('bi.you_lose') : window.t('bi.you_win'));
      endVerdict.className = 'go-end-verdict ' + (iLost ? 'is-loss' : 'is-win');
      endLine.textContent =
        go.reason === 'timeout' ? window.t('match.timeout')
        : go.reason === 'opponent_left' ? window.t('bj.opp_left')
        : resigned ? window.t('bj.by_resignation')
        : window.t('bj.natural_over');
    }
    render();
    scheduleEndScreen();
  }
}

/* ======================
 * 启动
 * ====================== */

undoBtn.addEventListener('click', undo);
resignBtn.addEventListener('click', resign);
replayBtn.addEventListener('click', enterReplay);

const keepAlive = () => { unlockSfx(); };
window.addEventListener('pointerdown', keepAlive, { capture: true, passive: true });
window.addEventListener('touchstart', keepAlive, { capture: true, passive: true });
window.addEventListener('mousedown', keepAlive, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden) unlockSfx(); });
refreshSoundBtn();
wireLobbyChrome();

document.addEventListener('keydown', (e) => {
  if (state.reviewAt !== null) {
    if (e.key === 'ArrowLeft') { stopReplay(); seek((state.reviewAt ?? 0) - 1); e.preventDefault(); return; }
    if (e.key === 'ArrowRight') { stopReplay(); seek((state.reviewAt ?? 0) + 1); e.preventDefault(); return; }
    if (e.key === ' ') { e.preventDefault(); state.replayPlaying ? stopReplay() : startReplay(); return; }
    if (e.key === 'Escape') { exitReplay(); return; }
  }
  if (e.key === 'Escape' && state.screen === 'match') {
    const handled = runEscapeLeave(
      decideEscapeAction({
        screen: state.screen,
        over: state.over,
        inReplay: state.reviewAt !== null,
        leaveCardOpen: !leaveCard.hidden,
        otherModalOpen: !levelCard.hidden,
      }),
      { leaveCard, leaveStay: leaveStay, closeOtherModal: () => { levelCard.hidden = true; } },
    );
    if (handled) e.preventDefault();
  }
});

const ic = inviteCode();
const wantsFriend = (() => {
  try { return (new URLSearchParams(location.search).get('mode') || '').toLowerCase() === 'friend'; }
  catch (e) { return false; }
})();

/* ── 好友房：建房 → 房码 + QR + 邀请链接（2026-10-05 补齐，参考 gomoku）──
   此前大厅「Friend Room」卡是假入口（指向 ?mode=ai），游戏页无建房逻辑。 */
/** 吸收服务端房间状态（state / start），驱动等待态与启钟。 */
function applyRoomState(msg: OnlineMsg, viaStart: boolean): void {
  const live = viaStart || roomLiveFromState(msg);
  const wasLive = state.roomLive;
  state.roomLive = live;
  const name = opponentNameFromState(msg, state.myIdx);
  if (name) state.oppName = name;
  if (live && !wasLive) {
    startTimer(state.timer, (ms) => { clockMeTime.textContent = fmtClock(ms); });
  }
  render();
}

/**
 * 服务端拒了刚落的那一子 → 回到落子之前。
 * connect4 是 judgment 模式，服务端权威校验（满列/错回合直接 err）。
 * 没有这一步：本地已经乐观落子并把 moves 记上，而 onlineMyTurn 按 moves.length 取奇偶，
 * 于是棋盘多一子 + 回合永久错位，此后每一步都被拒 —— 房间卡死。
 */
function rollbackRejected(): void {
  const prev = state.history.pop();
  if (prev) {
    state.board = prev.board;
    state.player = prev.player;
    state.lastMove = prev.lastMove;
  }
  state.moves.pop();
  state.over = false;
  state.sawGameOver = false;
  render();
  toast(window.t('bg.bg_common_move_rejected'));
}

/**
 * 判断棋模式：从服务端权威棋盘快照恢复（每步广播 + 断线重连都用这一帧）。
 * connect4 是 judgment 模式，服务端持有权威盘并随 broadcastState 下发。
 * ⚠️ 编码映射：服务端扁平 42，null=空 / 0|1=座位号；客户端扁平 42，0=空 / 1|2=CPlayer。
 * 座位同理：服务端 turn 是座位号(0/1)，客户端 player = 座位号 + 1。
 *
 * 🔴 2026-10-23 重写（原实现是联机 P0 的一环）：
 *   原代码无条件 `state.moves = []` 清空本地记谱 —— 而回合判定当时按
 *   moves 奇偶，清空后只能靠紧随其后的 opponent_place 补一子把奇偶凑对，
 *   于是踩进「state 帧已含该子 → 又落一子」的幻影盘陷阱（见 onlineMyTurn 注释）。
 *   现在：
 *     · 盘面/回合一律以本帧为权威（player = turn + 1）；
 *     · 本地重放盘与权威盘一致（正常对局）→ 保留本地 moves（真实落子顺序，回放保真）；
 *     · 不一致（重连后本地空盘/断线期间对手走过）→ 按权威盘反推合法着法序列
 *       （deriveMovesFromBoard，重力规则下逐格等价），回放与奇偶同时恢复；
 *     · history 不再清空 —— rollbackRejected 的拒步回滚靠它活命；
 *     · lastMove 用 diff 推出（自己刚落的 / 重连时对手新落的），不再恒 -1。
 */
function applyServerBoard(m: OnlineMsg): void {
  // 🔴 2026-10-25（P1 修复，同 reversi）：state 帧双形状，必须过共享 stateBody——
  //    broadcastState() 嵌套在 m.state；而每次连接首帧 joinState 的 board/turn
  //    在顶层。只认嵌套 → 重连/刷新进来的玩家丢权威盘：会话内重连棋盘停在断线前
  //    （直到任意一方下一手），刷新重进则对着 newGame() 的初始空盘。
  const inner = stateBody(m);
  if (!Array.isArray(inner.board) || inner.board.length !== 42) return;
  if (typeof inner.turn !== 'number') return;
  const b: CBoard = [];
  for (let i = 0; i < 42; i++) {
    const v = inner.board[i] as number | null;
    b.push(v === null || v === undefined ? 0 : (v === 0 ? 1 : 2));
  }
  // 本地按 moves 重放出的盘 vs 服务端权威盘：一致 → 保留真实记谱
  const replayed = viewBoard(state.moves, null).b;
  const inSync = replayed.length === b.length && replayed.every((v, i) => v === b[i]);
  const prev = state.board;
  state.board = b;
  state.player = (inner.turn + 1) as CPlayer;
  state.lastMove = lastPlacedCell(prev, b);
  if (!inSync) state.moves = deriveMovesFromBoard(b);
  state.over = String(inner.status || '') === 'over';
  state.sawGameOver = false;
  render();
}

function roomHandlers(code: string) {
  return {
    // 重连也会再走 onConnect。清盘会让重连瞬间本地局面被抹掉、顺带重置时钟与历史。

    onConnect: () => { if (!state.moves.length) newGame(); toast(window.t('bg.bg_common_connected_room', { code })); },

    onReconnect: () => { toast(window.t('bg.bg_common_reconnected')); render(); },
    // 重连次数用尽：棋盘保持锁定（服务端状态未知，不能瞎走），但必须给一句出路
    onReconnectFailed: (c: string) => { toast(window.t('bg.bg_common_reconnect_failed', { code: c }), 9000); render(); },
    onOpponentPlace: handleWs,
    onStart: (m: OnlineMsg) => { newGame(); applyRoomState(m, true); },
    onState: (m: OnlineMsg) => { applyServerBoard(m); applyRoomState(m, false); },
    onRestart: () => newGame(),
    onOpponentLeave: () => { state.roomLive = false; toast(window.t('bg.bg_common_opponent_left')); render(); },
    // 断线：online-core 已把 roomLive 置 false，这里锁盘并给一句可见提示
    onDisconnect: () => { toast(window.t('match.disconnected')); render(); },
    onGameOver: handleWs,
    onError: (m: OnlineMsg) => {
      const c = String((m.code as string) || (m.message as string) || '');
      if (isMoveRejected(m)) rollbackRejected();
      if (c) toast(c);
    },
  };
}

function startFriendRoom(): void {
  state.mode = 'online';   // 先置 online：空盘等友期间不排 AI 落子（enterRoom 会再置一次）
  newGame();
  void openFriendRoom('connect4', 'c4', {
    enter: (code) => { enterRoom(state as OnlineState, code, roomHandlers(code)); },
    onFail: () => { window.setTimeout(() => { location.replace(MODE_PAGE); }, 1400); },
  });
}

if (ic) {
  clearInviteParam();
  const classroomHook = isClassroom() && urlRoomCode() === ic ? ensureStudentCode(ic) : Promise.resolve(null);
  (classroomHook || Promise.resolve()).then(() => {
    enterRoom(state as OnlineState, ic, roomHandlers(ic));
  });
} else if (wantsFriend) {
  startFriendRoom();
} else {
  newGame();
}

// i18n 字典异步 fetch 兜底：250ms 后强制 rerender 一次（gomoku/tictactoe 同款范式）
setTimeout(() => render(), 250);

/* ======================
 * 棋谱导出（2026-10-24 第四批）
 * 四子棋记录就是一串列号，导出编号着法文本（C1..C7，自左）。
 * ====================== */
/* ── T5 Arena 沉浸对局外壳：原按钮仅 el.click() 代理，原 DOM / i18n / Esc 契约不动 ── */
const openArenaLeaveCard = () => {
  if (arenaShell?.isSheetOpen()) arenaShell.closeSheet({ restoreFocus: false });
  leaveCard.hidden = false;
  leaveStay.focus({ preventScroll: true });
};

arenaShell = mountBoardArenaShell({
  isActive: () => !arenaExiting && (!matchEl.hidden || !endEl.hidden),
  isMatchScreen: () => !matchEl.hidden && state.reviewAt === null,
  statusText: () => (turnEl.textContent || '').trim(),
  onBack: () => {
    if (state.over) { exitMatchToLobby(); return; }
    openArenaLeaveCard();
  },
  soundBtn,
  rulesUrl: '/how-to-play/connect4/',
  openLeaveCard: openArenaLeaveCard,
  dockItems: [
    {
      id: 'undo',
      icon: 'undo',
      label: () => window.t('common.undo'),
      hidden: () => undoBtn.hidden || state.reviewAt !== null,
      disabled: () => state.over || state.history.length === 0,
      onSelect: () => undoBtn.click(),
    },
    {
      id: 'level',
      icon: 'bot',
      label: () => window.t('bg.bg_connect4_level'),
      hidden: () => levelBtn.hidden || state.reviewAt !== null,
      disabled: () => state.over,
      onSelect: () => levelBtn.click(),
    },
    {
      id: 'replay',
      icon: 'rotate',
      label: () => window.t('bg.bg_connect4_replay'),
      hidden: () => state.reviewAt !== null,
      disabled: () => state.moves.length === 0,
      onSelect: () => replayBtn.click(),
    },
    {
      id: 'resign',
      icon: 'flag',
      danger: true,
      label: () => (resignBtn.classList.contains('is-confirm') ? window.t('bj.confirm_resign') : window.t('bj.resign')),
      hidden: () => state.over || state.reviewAt !== null,
      onSelect: () => { resignBtn.click(); arenaShell?.sync(); },
    },
  ],
});

mountExportButton({
  game: 'connect4',
  ext: 'txt',
  build: (verdict) => (state.moves.length
    ? buildMoveList({
        title: 'BoardDuel · Connect Four',
        moves: state.moves.map((c) => `C${c + 1}`),
        result: verdict,
        meta: ['columns C1..C7 (left to right)'],
      })
    : null),
});
