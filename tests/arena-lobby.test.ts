import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const POSTER_DIR = path.join(ROOT, 'src/assets/arena/posters');
const GAMES = ['chess', 'gomoku', 'tictactoe', 'connect4', 'reversi', 'go', 'xiangqi', 'checkers'];
const LANGS = ['en', 'zh', 'ja', 'es', 'fr', 'de'] as const;
const NAV_KEYS = ['gomoku', 'ttt', 'connect4', 'othello', 'chess', 'go', 'xiangqi', 'checkers'];
const EMOJI_RE = /[\u{1F300}-\u{1FAFF}]/u;

const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('T4: 9 张自托管海报存在且符合字节预算', () => {
  for (const name of ['featured-chess', ...GAMES]) {
    const f = path.join(POSTER_DIR, `${name}.webp`);
    assert.ok(fs.existsSync(f), `缺少海报 ${name}.webp`);
    const size = fs.statSync(f).size;
    const budget = name === 'featured-chess' ? 80 * 1024 : 28 * 1024;
    assert.ok(size > 2000 && size <= budget, `${name}.webp 字节数 ${size} 超出预算 ${budget}`);
    // WebP RIFF 魔数校验
    const fd = fs.openSync(f, 'r');
    const head = Buffer.alloc(12);
    fs.readSync(fd, head, 0, 12, 0);
    fs.closeSync(fd);
    assert.equal(head.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(head.subarray(8, 12).toString('ascii'), 'WEBP');
  }
});

test('T4: 首页海报化保留 sf-cross / UTM / sb-theme / theme-color / link 契约', () => {
  const html = read('index.html');
  assert.ok(html.includes('class="sf-cross"'));
  assert.ok(html.includes('class="sf-cross-cta" href="https://www.memoryduel.com/play/?utm_source=boardduel&amp;utm_medium=cross_site&amp;utm_campaign=g2_cross_site"'));
  assert.ok(html.includes('class="sb-theme"'));
  assert.ok(html.includes('<meta name="theme-color" content="#F4F5F9">'));
  for (const href of ['/src/styles/tokens.css', '/src/styles/chrome.css', '/src/styles/home-papergames.css']) {
    assert.ok(html.includes(`href="${href}"`), `缺少样式链接 ${href}`);
  }
  assert.ok(html.includes('class="arena-feature"'));
  assert.equal((html.match(/class="gcard"/g) || []).length, 8, '.gcard 必须保留 8 张');
  assert.ok(!html.includes('<section class="hero">'), '旧中置 .hero 应已被 Featured 取代');
  const featStart = html.indexOf('<section class="arena-feature"');
  const featEnd = html.indexOf('</section>', featStart);
  assert.ok(!html.slice(featStart, featEnd).includes('data-stage'), 'Featured 区禁止带 data-stage');
  for (const g of [...GAMES, 'featured-chess']) {
    assert.ok(html.includes(`/src/assets/arena/posters/${g}.webp`), `首页未引用 ${g}.webp`);
  }
  assert.ok(html.includes('dictVersion:90'));
  for (const ent of ['&#11088;', '&#127942;', '&#129689;', '🔒 Privacy', '🤝 Play', '⚡ Free']) {
    assert.ok(!html.includes(ent), `首页仍残留铬层 emoji: ${ent}`);
  }
});

test('T4: Chess 大厅海报化与模式卡/跨站契约保留', () => {
  const html = read('games/chess/lobby/index.html');
  assert.ok(html.includes('class="sf-cross"'));
  assert.ok(html.includes('class="sf-cross-cta" href="https://www.memoryduel.com/play/?utm_source=boardduel&amp;utm_medium=cross_site&amp;utm_campaign=g2_cross_site"'));
  assert.ok(html.includes('class="sb-theme"'));
  assert.ok(html.includes('<meta name="theme-color" content="#F4F5F9"'));
  assert.ok(html.includes('class="g-hero arena-ghero"'));
  assert.ok(html.includes(`src="/src/assets/arena/posters/featured-chess.webp"`));
  assert.ok(html.includes('data-i18n="bm.bm_chess_hero_h1"'));
  assert.ok(!html.includes('<h1>Check the king. <em>'));
  assert.ok(!html.includes('Coin Shop 🪙'));
  for (const m of ['ai', 'friend', 'random', 'pass', 'master', 'tournament']) {
    assert.ok(html.includes(`data-mode="${m}"`) || (m === 'random' && html.includes('class="mode soon"')), `缺少模式 ${m}`);
  }
  assert.equal((html.match(/class="mode[ "]/g) || []).length, 6, '模式卡必须为 6 项');
  assert.ok(html.includes('dictVersion:90'));
});

test('T4: arena-lobby.css 安全约束与低动效双通道', () => {
  const css = read('src/styles/arena-lobby.css');
  assert.ok(!css.includes('@layer'), '禁止 @layer');
  assert.ok(!/--brand-[a-z0-9-]*\s*:/.test(css), '禁止声明 --brand-*');
  assert.ok(css.includes('@media (prefers-reduced-motion: reduce)'));
  assert.ok(css.includes('html[data-motion="reduced"]'));
  assert.ok(css.includes('.home-v2 .wall-grid .gcard'));
  assert.ok(read('src/pages/home.ts').includes("import '../styles/arena-lobby.css'"));
  assert.ok(read('src/games/chess/lobby.ts').includes("import '../../styles/arena-lobby.css'"));
});

test('T4: 6 语言 nav.* 剥离 emoji 前缀且 arenaHall 10 键齐全一致', () => {
  const expectedHallKeys = Object.keys(JSON.parse(read('public/i18n/en.json')).arenaHall).sort();
  assert.equal(expectedHallKeys.length, 10);
  for (const lang of LANGS) {
    const d = JSON.parse(read(`public/i18n/${lang}.json`));
    for (const k of NAV_KEYS) {
      const v: string = d.nav[k];
      assert.ok(v && /^[\p{L}\p{N}]/u.test(v) && !EMOJI_RE.test(v), `${lang} nav.${k} 仍带前缀: ${v}`);
    }
    assert.deepEqual(Object.keys(d.arenaHall).sort(), expectedHallKeys, `${lang} arenaHall 键不一致`);
    for (const [k, v] of Object.entries(d.arenaHall)) {
      assert.ok(typeof v === 'string' && v.length > 0 && !EMOJI_RE.test(v), `${lang} arenaHall.${k} 非法`);
    }
  }
});
