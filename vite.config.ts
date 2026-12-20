import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));

/**
 * BoardDuel Vite6+TS5.7 MPA
 * 入口：
 *   main         → /                          首页（pg-home 视觉：5 卡片 + family + contract + honesty + notes）
 *   gomoku       → /games/gomoku/             五子棋 15×15 视觉页（pg-gomoku 完整 6 节）
 *   gomokuLobby  → /games/gomoku/lobby/       五子棋模式选择页（6 张卡 + 侧栏，纯 <a> 深链进 ?mode=…）
 *   tictactoe    → /games/tictactoe/          井字 3×3 视觉页（pg-ttt）
 *   connect4     → /games/connect4/           四子棋 6×7 视觉页（pg-c4）
 *   reversi      → /games/reversi/            黑白棋 8×8 视觉页（pg-rev）
 *   chess        → /games/chess/              国际象棋 8×8 视觉页（pg-chess）
 *
 * 设计稿：D:/GAME/boardduel-web/boardduel-build/sections/pg-*.html 与
 *        D:/GAME/boardduel-web/src/styles/boardduel.css
 */
/**
 * 三个开关，共同描述「这个游戏现在处于哪一阶段」：
 *   1) `data-stage="beta"` 属性 → 生产构建从 HTML 里删掉该元素（卡片 / 导航项）
 *   2) `<!--stage:beta--> … <!--/stage:beta-->` 注释块 → 只给 beta 构建的文案
 *      `<!--stage:prod--> … <!--/stage:prod-->` 注释块 → 只给生产构建的文案
 *   3) `rollupOptions.input` 的 BETA_ONLY 列表 → 生产构建根本不产出该页面（无死链、无索引）
 *   另外 `%%TITLE%%` / `%%DESC%%` 占位符按环境替换，保证两套环境的 <title>/description 都准确。
 */
/**
 * 2026-09-28：tictactoe / connect4 / reversi / chess（含各自 lobby 与玩法页）已全量上线，
 * 从 beta-only 移入下方常驻 input。此列表保留为空，供后续未上线的新棋盘使用。
 *
 * 2026-10-04：围棋退回 beta-only。围棋 + KataGo 神经网络第三档已上线并通过线上 E2E
 * （见 scripts/check-katago-live.mjs），但**尚未在真实玩家场景下打磨**——按分支策略
 * 「完善后才正式上线主站」，先把围棋放回 beta 继续打磨。
 *
 * 🔴 移回 beta 时必须同时改两处，只改一处会造成「生产有页面但没入口」的死链：
 *   ① 这里的 BETA_ONLY_INPUTS（决定页面是否产出）
 *   ② index.html 里围棋卡片的 data-stage="live" → "beta"（决定导航/首页是否可见）
 */
// BETA_ONLY_INPUTS 仅保留尚未上线的游戏；已上线的围棋/中国象棋（2026-10-05）已移到主 input
const BETA_ONLY_INPUTS: Record<string, string> = {};

const META_PROD = {
  TITLE: 'BoardDuel — play eight classic boards online, free',
  DESC: 'Play Chess, Checkers, Xiangqi, Go, Gomoku, Tic-Tac-Toe, Connect 4 and Othello online for free. Live engines at several strengths, or pass-and-play with a friend on one screen. No login, no ads.',
  OG_TITLE: 'BoardDuel — eight boards, live engines',
  OG_DESC: 'Chess, Checkers, Xiangqi, Go, Gomoku, Tic-Tac-Toe, Connect 4 and Othello — classic boards with live engines, free in your browser.',
};

const META_BETA = {
  TITLE: 'BoardDuel — eight boards, eight live engines',
  DESC: 'Eight classic board games, each with a live engine. Play Chess, Checkers, Xiangqi, Go, Gomoku, Tic-Tac-Toe, Connect 4 and Othello against AI or a friend on one screen.',
  OG_TITLE: 'BoardDuel — eight boards, eight live engines',
  OG_DESC: 'Eight classic board games, each with a live engine. Play Chess, Checkers, Xiangqi, Go, Gomoku, Tic-Tac-Toe, Connect 4 and Othello against AI or a friend on one screen.',
};

const BLOCK = (stage: string) =>
  new RegExp(`^[^\\S\\n]*<!--\\s*stage:${stage}\\s*-->[\\s\\S]*?^[^\\S\\n]*<!--\\s*/stage:${stage}\\s*-->[^\\n]*\\n?`, 'gm');
const ANY_MARKER = /^[^\S\n]*<!--\s*\/?stage:(?:beta|prod)\s*-->[^\n]*\n?/gm;
// 删掉元素后留下的连续空行（源码页面无 <pre>/<textarea>，可直接压缩）
const BLANK_RUN = /^[^\S\n]*(?:\n[^\S\n]*){2,}/gm;

export default defineConfig({
  plugins: [
    {
      name: 'filter-stage',
      // 生产构建（VITE_SHOW_BETA 未注入）时，从 index.html 剔除 beta/coming 阶段的游戏入口，
      // 保证线上源码不残留未上线游戏的链接（SEO 准确，且不依赖运行时 JS）。
      // beta 构建（VITE_SHOW_BETA=1）保留全部入口。
      transformIndexHtml(html) {
        const isBeta = process.env.VITE_SHOW_BETA === '1';
        const meta: Record<string, string> = isBeta ? META_BETA : META_PROD;
        let out = html.replace(/%%([A-Z_]+)%%/g, (m, k: string) => meta[k] ?? m);
        out = out.replace(BLOCK(isBeta ? 'prod' : 'beta'), '');
        if (!isBeta) {
          out = out
            .replace(/<li[^>]*\sdata-stage="(?:beta|coming)"[^>]*>[\s\S]*?<\/li>/g, '')
            .replace(/<a[^>]*\sdata-stage="(?:beta|coming)"[^>]*>[\s\S]*?<\/a>/g, '');
        }
        return out.replace(ANY_MARKER, '').replace(BLANK_RUN, '\n');
      },
    },
  ],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(here, 'index.html'),
        gomoku: resolve(here, 'games/gomoku/index.html'),
        gomokuLobby: resolve(here, 'games/gomoku/lobby/index.html'),
        // 站内内容页（纸肤 + 侧栏 chrome，走 page-chrome.ts）
        rank: resolve(here, 'rank/index.html'),
        stats: resolve(here, 'stats/index.html'),
        shop: resolve(here, 'shop/index.html'),
        // 每日锦标赛（2026-10-12）：后端 Tournament DO + /api/tournament/{list,join}
        tournament: resolve(here, 'tournament/index.html'),
        howto: resolve(here, 'how-to-play/index.html'),
        howtoGomoku: resolve(here, 'how-to-play/gomoku/index.html'),
        // 4 个棋类游戏（2026-09-28 全量上线）
        tictactoe: resolve(here, 'games/tictactoe/index.html'),
        connect4: resolve(here, 'games/connect4/index.html'),
        reversi: resolve(here, 'games/reversi/index.html'),
        chess: resolve(here, 'games/chess/index.html'),
        // 4 个棋类游戏的 lobby（以 gomoku lobby 为模板，1:1 镜像 NumeriDuel 24-game lobby）
        tictactoeLobby: resolve(here, 'games/tictactoe/lobby/index.html'),
        connect4Lobby: resolve(here, 'games/connect4/lobby/index.html'),
        reversiLobby: resolve(here, 'games/reversi/lobby/index.html'),
        chessLobby: resolve(here, 'games/chess/lobby/index.html'),
        // 围棋（2026-10-05 上线主站：KataGo b6c96 神经网络 + 三档 temp）
        go: resolve(here, 'games/go/index.html'),
        goLobby: resolve(here, 'games/go/lobby/index.html'),
        // 中国象棋（2026-10-05 上线主站：自研 αβ + 3 档 easy/medium/hard）
        xiangqi: resolve(here, 'games/xiangqi/index.html'),
        xiangqiLobby: resolve(here, 'games/xiangqi/lobby/index.html'),
        // 西洋跳棋 / Checkers（2026-10-05 上线主站：自研 αβ + 3 档 easy/medium/hard，强制吃子 / 连跳 / 升王）
        checkers: resolve(here, 'games/checkers/index.html'),
        checkersLobby: resolve(here, 'games/checkers/lobby/index.html'),
        // 围棋教程 6 页（hub + 规则/提子/劫与自杀/让子/数目终局）
        howtoGo: resolve(here, 'how-to-play/go/index.html'),
        howtoGoRules: resolve(here, 'how-to-play/go/rules/index.html'),
        howtoGoCapture: resolve(here, 'how-to-play/go/capture/index.html'),
        howtoGoKo: resolve(here, 'how-to-play/go/ko/index.html'),
        howtoGoHandicap: resolve(here, 'how-to-play/go/handicap/index.html'),
        howtoGoScoring: resolve(here, 'how-to-play/go/scoring/index.html'),
        // 4 篇玩法页
        howtoTictactoe: resolve(here, 'how-to-play/tictactoe/index.html'),
        howtoConnect4: resolve(here, 'how-to-play/connect4/index.html'),
        howtoReversi: resolve(here, 'how-to-play/reversi/index.html'),
        howtoChess: resolve(here, 'how-to-play/chess/index.html'),
        // 2026-10-07 补漏：checkers / xiangqi 的玩法页此前缺失，
        // 但两者的游戏页导航栏都有「How to play」链接 → 线上 404。
        // 🔴 必须注册进 rollupOptions.input，否则构建不产出页面（静默丢弃，无报错）。
        howtoCheckers: resolve(here, 'how-to-play/checkers/index.html'),
        howtoXiangqi: resolve(here, 'how-to-play/xiangqi/index.html'),
        // 教师端已于 2026-12-19 三站同步下线：源页面已归档到 _archive/teacher/index.html，
        // 不参与构建；/teacher* 由 public/_redirects 301 回首页。
        // 未上线的新棋盘：只在 beta 构建里产出页面（生产构建 = 无页面 + 无导航 + 不进 sitemap）
        ...(process.env.VITE_SHOW_BETA === '1' ? BETA_ONLY_INPUTS : {}),
      },
    },
  },
});