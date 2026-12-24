/**
 * G2-1 · BoardDuel → MemoryDuel 跨站互导卡片 · 单测
 * 挂 2 周；撤下时同步删除卡片与本测试。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GAMES = ['chess','reversi','tictactoe','connect4','gomoku','go','xiangqi','checkers'];
const FILES = GAMES.map(g => `games/${g}/lobby/index.html`).concat(['index.html']);
const UTM = 'utm_source=boardduel&amp;utm_medium=cross_site&amp;utm_campaign=g2_cross_site';

test('G2-1: 首页与 8 个游戏大厅页脚均有带 UTM 的互导卡片', () => {
  for (const f of FILES) {
    const html = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.ok(html.includes('class="sf-cross"'), `${f} 缺 sf-cross 卡片`);
    assert.ok(html.includes('90-second brain break'), `${f} 缺卡片文案`);
    assert.ok(html.includes('class="sf-cross-cta" href="https://www.memoryduel.com/play/?' + UTM + '"'), `${f} 卡片 CTA 缺 UTM`);
    assert.ok(html.includes('class="sf-item" href="https://www.memoryduel.com/play/?' + UTM + '"'), `${f} 页脚站点链接缺 UTM`);
  }
});

test('G2-1: UTM 三元组合法且符合站外归因规范', () => {
  const src = 'boardduel', medium = 'cross_site', campaign = 'g2_cross_site';
  for (const v of [src, medium, campaign]) assert.match(v, /^[a-z0-9_-]{1,40}$/);
  assert.ok(!['google', 'bing', 'duckduckgo', 'memoryduel'].includes(src));
});
