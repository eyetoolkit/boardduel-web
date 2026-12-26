/**
 * 对局内 Esc 安全分级（BoardDuel 共享）
 *
 * 背景：chess/reversi/tictactoe/connect4/gomoku/xiangqi/checkers 此前对局中按 Esc
 * 直接调用 exitMatchToLobby()（内部 leaveRoom），无任何确认即判负离开。
 * 统一规则：
 * 1. 非 match 屏或回放态：返回 ignore（回放 Esc 退出回放由既有逻辑处理）。
 * 2. 离开确认卡已打开：再按 Esc 关闭确认卡（不离开）。
 * 3. 其他可关闭弹层（难度选择卡）开着：优先关闭该弹层，不叠开离开确认。
 * 4. 本局已结束（state.over）：不开确认卡，也不直接跳转（防误触丢失复盘现场）。
 * 5. 未结束对局且无其他弹层：打开离开确认卡，焦点默认放在「继续对局」。
 */
export type EscapeLeaveAction = 'ignore' | 'close-other-modal' | 'close-leave-card' | 'open-leave-card';

export interface EscapeLeaveState {
  screen: string;
  over?: boolean;
  inReplay: boolean;
  leaveCardOpen: boolean;
  otherModalOpen: boolean;
}

export function decideEscapeAction(s: EscapeLeaveState): EscapeLeaveAction {
  if (s.screen !== 'match' || s.inReplay) return 'ignore';
  if (s.leaveCardOpen) return 'close-leave-card';
  if (s.otherModalOpen) return 'close-other-modal';
  if (s.over) return 'ignore';
  return 'open-leave-card';
}

export interface EscapeLeaveDom {
  leaveCard: { hidden: boolean };
  leaveStay: { focus(options?: { preventScroll?: boolean }): void } | null;
  closeOtherModal: () => void;
}

/** 执行动作；返回 true 表示已处理（调用方应 e.preventDefault()）。 */
export function runEscapeLeave(action: EscapeLeaveAction, dom: EscapeLeaveDom): boolean {
  if (action === 'ignore') return false;
  if (action === 'close-other-modal') { dom.closeOtherModal(); return true; }
  if (action === 'close-leave-card') { dom.leaveCard.hidden = true; return true; }
  dom.leaveCard.hidden = false;
  dom.leaveStay?.focus({ preventScroll: true });
  return true;
}
