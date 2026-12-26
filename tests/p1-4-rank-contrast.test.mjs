import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

function channel(c) {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}
function luminance(hex) {
  const h = hex.replace('#', '');
  assert.match(h, /^[0-9a-fA-F]{6}$/, 'expected 6-digit hex, got ' + hex);
  return 0.2126 * channel(parseInt(h.slice(0, 2), 16)) +
    0.7152 * channel(parseInt(h.slice(2, 4), 16)) +
    0.0722 * channel(parseInt(h.slice(4, 6), 16));
}
function contrast(fg, bg) {
  const l1 = luminance(fg);
  const l2 = luminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const TIERS = ['bronze', 'silver', 'gold', 'plat', 'diamond', 'master'];

function extractProp(css, selector, prop) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(escaped.replace(/\\ /g, '\\s+') + '\\s*\\{[^}]*?\\b' + prop + ':\\s*(#[0-9A-Fa-f]{6})');
  const m = css.match(re);
  assert.ok(m, `selector ${prop} not found: ${selector}`);
  return m[1];
}
function extractColor(css, selector) {
  return extractProp(css, selector, 'color');
}
function extractBg(css, selector) {
  return extractProp(css, selector, 'background');
}

test('P1-4 Board /rank/: --mute2 passes WCAG AA on light and dark surfaces', () => {
  const tokens = read('src/styles/tokens.css');
  const lightMute2 = tokens.match(/\n:root\s*\{[\s\S]*?--mute2:\s*(#[0-9A-Fa-f]{6})/)?.[1];
  const darkBlock = tokens.split('html[data-theme="dark"]')[1] || '';
  const darkMute2 = darkBlock.match(/--mute2:\s*(#[0-9A-Fa-f]{6})/)?.[1];
  assert.ok(lightMute2 && darkMute2, 'both --mute2 definitions exist');
  for (const bg of ['#FFFFFF', '#EEF0FB', '#F4F5F9']) {
    assert.ok(contrast(lightMute2, bg) >= 4.5, `--mute2 light ${lightMute2} on ${bg} = ${contrast(lightMute2, bg).toFixed(2)}`);
  }
  for (const bg of ['#1A1B2E', '#222336', '#12131F']) {
    assert.ok(contrast(darkMute2, bg) >= 4.5, `--mute2 dark ${darkMute2} on ${bg} = ${contrast(darkMute2, bg).toFixed(2)}`);
  }
});

test('P1-4 Board /rank/: top-3 rank badge and all 6 Elo tier colors pass AA in light and dark (incl. .mine row)', () => {
  const css = read('src/styles/page-paper.css');
  assert.ok(css.includes('body.home-v2 .pp-row.mine { background: #EEF0FB;'), '.mine light row background contract');
  assert.ok(css.includes('html[data-theme="dark"] body.home-v2 .pp-row.mine { background: #222336; }'), '.mine dark row background contract');

  const topLight = extractColor(css, 'body.home-v2 .pp-row .pos.top');
  for (const bg of ['#FFFFFF', '#EEF0FB']) {
    assert.ok(contrast(topLight, bg) >= 4.5, `top light ${topLight} on ${bg}`);
  }
  const topDark = extractColor(css, 'html[data-theme="dark"] body.home-v2 .pos.top');
  for (const bg of ['#1A1B2E', '#222336']) {
    assert.ok(contrast(topDark, bg) >= 4.5, `top dark ${topDark} on ${bg}`);
  }

  for (const t of TIERS) {
    const l = extractColor(css, `body.home-v2 .t-${t}`);
    const d = extractColor(css, `html[data-theme="dark"] body.home-v2 .t-${t}`);
    for (const bg of ['#FFFFFF', '#EEF0FB']) {
      assert.ok(contrast(l, bg) >= 4.5, `${t} light ${l} on ${bg} = ${contrast(l, bg).toFixed(2)}`);
    }
    for (const bg of ['#1A1B2E', '#222336']) {
      assert.ok(contrast(d, bg) >= 4.5, `${t} dark ${d} on ${bg} = ${contrast(d, bg).toFixed(2)}`);
    }
  }
});

test('P1-4 Board /rank/: dark .btn-login white text uses dark indigo surface (not light --brand override)', () => {
  const chrome = read('src/styles/chrome.css');
  const darkCss = chrome.split('/* ── 暗色 chrome ── */')[1] || '';
  assert.ok(darkCss, 'dark chrome block present');
  const btnBg = extractBg(darkCss, 'html[data-theme="dark"] body.home-v2 .btn-login');
  const hoverBg = extractBg(darkCss, 'html[data-theme="dark"] body.home-v2 .btn-login:hover');
  assert.ok(contrast('#FFFFFF', btnBg) >= 4.5, `btn-login dark white on ${btnBg}`);
  assert.ok(contrast('#FFFFFF', hoverBg) >= 4.5, `btn-login dark hover white on ${hoverBg}`);
});

test('Shop /shop/: item price .cost passes WCAG AA on light card and dark card backgrounds', () => {
  const css = read('src/styles/page-paper.css');
  const lightCost = extractColor(css, 'body.home-v2 .pp-item .cost');
  assert.ok(contrast(lightCost, '#FFFFFF') >= 4.5, `cost light ${lightCost} on #FFFFFF = ${contrast(lightCost, '#FFFFFF').toFixed(2)}`);
  const darkCostRule = css.match(/html\[data-theme="dark"\]\s+body\.home-v2\s+\.pp-item\s+\.cost\s*\{([^}]+)\}/)?.[1] || '';
  const darkCostVar = darkCostRule.match(/var\(--ember\)/);
  const darkCostHex = darkCostRule.match(/#[0-9A-Fa-f]{6}/);
  const darkColor = darkCostHex ? darkCostHex[0] : (darkCostVar ? '#F59E0B' : null);
  assert.ok(darkColor, 'dark .cost explicit rule exists');
  for (const bg of ['#1A1B2E', '#222336']) {
    assert.ok(contrast(darkColor, bg) >= 4.5, `cost dark ${darkColor} on ${bg} = ${contrast(darkColor, bg).toFixed(2)}`);
  }
});

test('P1-4 Board chess AI / Go AI: danger and primary .go-btn pass WCAG AA in light/dark and :hover', () => {
  const chess = read('src/styles/chess-paper.css');
  const go = read('src/styles/go-paper.css');

  // Light: normal button bg is --bg-subtle #F1F2FA, :hover bg #FFFFFF
  const chDangerL = extractColor(chess, 'body.home-v2 .go-btn.is-danger');
  for (const bg of ['#F1F2FA', '#FFFFFF']) {
    assert.ok(contrast(chDangerL, bg) >= 4.5, `chess danger light ${chDangerL} on ${bg} = ${contrast(chDangerL, bg).toFixed(2)}`);
  }

  const goPrimaryLBg = extractBg(go, 'body.home-v2 .go-btn.is-primary');
  const goPrimaryL = extractColor(go, 'body.home-v2 .go-btn.is-primary');
  assert.ok(contrast(goPrimaryL, goPrimaryLBg) >= 4.5, `go primary light ${goPrimaryL} on ${goPrimaryLBg}`);
  const goPrimaryLHoverBg = extractBg(go, 'body.home-v2 .go-btn.is-primary:hover');
  assert.ok(contrast(goPrimaryL, goPrimaryLHoverBg) >= 4.5, `go primary light hover ${goPrimaryL} on ${goPrimaryLHoverBg}`);

  const goDangerL = extractColor(go, 'body.home-v2 .go-btn.is-danger');
  for (const bg of ['#F1F2FA', '#FFFFFF']) {
    assert.ok(contrast(goDangerL, bg) >= 4.5, `go danger light ${goDangerL} on ${bg} = ${contrast(goDangerL, bg).toFixed(2)}`);
  }

  // Dark: button bg --ink3 (#1A1B2E), explicit dark hover bg (#222336) so light text never lands on #FFFFFF
  const chHoverBg = extractBg(chess, 'html[data-theme="dark"] body.home-v2 .go-btn:hover');
  assert.notEqual(chHoverBg.toUpperCase(), '#FFFFFF', 'chess dark .go-btn:hover must not be white');
  assert.ok(contrast('#E8EAF4', chHoverBg) >= 4.5, 'chess normal btn text on dark hover bg');

  for (const [name, css] of [['chess', chess], ['go', go]]) {
    const dangerD = extractColor(css, 'html[data-theme="dark"] body.home-v2 .go-btn.is-danger');
    const dangerDHoverBg = extractBg(css, 'html[data-theme="dark"] body.home-v2 .go-btn.is-danger:hover');
    for (const bg of ['#1A1B2E', dangerDHoverBg]) {
      assert.ok(contrast(dangerD, bg) >= 4.5, `${name} danger dark ${dangerD} on ${bg} = ${contrast(dangerD, bg).toFixed(2)}`);
    }
  }

  const goPrimaryD = extractColor(go, 'html[data-theme="dark"] body.home-v2 .go-btn.is-primary');
  const goPrimaryDBg = extractBg(go, 'html[data-theme="dark"] body.home-v2 .go-btn.is-primary');
  assert.ok(contrast(goPrimaryD, goPrimaryDBg) >= 4.5, `go primary dark ${goPrimaryD} on ${goPrimaryDBg}`);

  // KataGo load note must not rely on opacity:.55 (composites to ~3.45:1 on light board host)
  const noteRule = go.match(/\.go-kg-load-note\s*\{([^}]+)\}/)?.[1] || '';
  assert.ok(noteRule.includes('opacity: 1'), 'kg-load-note uses opacity: 1');
  assert.ok(noteRule.includes('var(--mute2)'), 'kg-load-note uses AA --mute2 color');
});

test('P1-4 Board other 5 game pages (via 4 paper skins): danger/confirm buttons and dark hover pass WCAG AA', () => {
  const skins = [
    ['tictactoe', 'src/styles/tictactoe-paper.css'],
    ['connect4', 'src/styles/connect4-paper.css'],
    ['reversi/checkers', 'src/styles/reversi-paper.css'],
    ['gomoku', 'src/styles/gomoku-paper.css'],
  ];
  for (const [name, rel] of skins) {
    const css = read(rel);
    const dl = extractColor(css, 'body.home-v2 .go-btn.is-danger');
    for (const bg of ['#F1F2FA', '#FFFFFF']) {
      assert.ok(contrast(dl, bg) >= 4.5, `${name} danger light ${dl} on ${bg} = ${contrast(dl, bg).toFixed(2)}`);
    }
    const hBg = extractBg(css, 'html[data-theme="dark"] body.home-v2 .go-btn:hover');
    assert.notEqual(hBg.toUpperCase(), '#FFFFFF', `${name} dark .go-btn:hover must not be white`);
    assert.ok(contrast('#E8EAF4', hBg) >= 4.5, `${name} normal text on dark hover bg`);
    const dd = extractColor(css, 'html[data-theme="dark"] body.home-v2 .go-btn.is-danger');
    const ddHoverBg = extractBg(css, 'html[data-theme="dark"] body.home-v2 .go-btn.is-danger:hover');
    for (const bg of ['#1A1B2E', ddHoverBg]) {
      assert.ok(contrast(dd, bg) >= 4.5, `${name} danger dark ${dd} on ${bg} = ${contrast(dd, bg).toFixed(2)}`);
    }
  }

  const gm = read('src/styles/gomoku-paper.css');
  for (const sel of [
    'body.home-v2 .go-btn.is-confirm',
    'body.home-v2 .go-btn.is-confirm:hover',
    'html[data-theme="dark"] body.home-v2 .go-btn.is-confirm',
    'html[data-theme="dark"] body.home-v2 .go-btn.is-confirm:hover',
  ]) {
    const fg = extractColor(gm, sel);
    const bg = extractBg(gm, sel);
    assert.ok(contrast(fg, bg) >= 4.5, `${sel} ${fg} on ${bg} = ${contrast(fg, bg).toFixed(2)}`);
  }
  const pulse = gm.match(/@keyframes go-confirm-pulse\s*\{([^]*?)\n\}/)?.[1] || '';
  assert.ok(pulse && !pulse.includes('opacity'), 'go-confirm-pulse must not dim text via opacity');
});

test('P1-4 Board river labels and invite room code use opaque AA colors without dimming opacity', () => {
  // 1) Xiangqi river labels: no opacity=".6" dimming; line var passes on board bg in both themes
  const xqSrc = read('src/games/xiangqi/index.ts');
  for (const label of ['楚 河', '漢 界']) {
    const tag = xqSrc.split('\n').find((l) => l.includes('>' + label + '</text>')) || '';
    assert.ok(tag, 'river label svg text found: ' + label);
    assert.ok(!tag.includes('opacity='), 'river label must not carry svg opacity attribute: ' + label);
  }
  const chCss = read('src/styles/chess-paper.css');
  const xqLineL = chCss.match(/--xq-line:\s*(#[0-9A-Fa-f]{6})/)?.[1];
  const xqBoardL = chCss.match(/--xq-board-bg:\s*(#[0-9A-Fa-f]{6})/)?.[1];
  const xqDarkBlock = chCss.match(/html\[data-theme="dark"\]\s*body\.home-v2\s*\{([^}]+)\}/)?.[1] || '';
  const xqLineD = xqDarkBlock.match(/--xq-line:\s*(#[0-9A-Fa-f]{6})/)?.[1];
  const xqBoardD = xqDarkBlock.match(/--xq-board-bg:\s*(#[0-9A-Fa-f]{6})/)?.[1];
  assert.ok(xqLineL && xqBoardL && xqLineD && xqBoardD, 'xiangqi board/line vars exist');
  assert.ok(contrast(xqLineL, xqBoardL) >= 4.5, `river light ${xqLineL} on ${xqBoardL}`);
  assert.ok(contrast(xqLineD, xqBoardD) >= 4.5, `river dark ${xqLineD} on ${xqBoardD}`);

  // 2) Invite code: skin body.home-v2 rules must be opaque hex (not --ember-soft rgba) and AA in light/dark
  const skins = [
    ['chess/xiangqi', 'src/styles/chess-paper.css'],
    ['go', 'src/styles/go-paper.css'],
    ['tictactoe', 'src/styles/tictactoe-paper.css'],
    ['connect4', 'src/styles/connect4-paper.css'],
    ['reversi/checkers', 'src/styles/reversi-paper.css'],
    ['gomoku', 'src/styles/gomoku-paper.css'],
  ];
  for (const [name, rel] of skins) {
    const css = read(rel);
    const lFg = extractColor(css, 'body.home-v2 .go-invite-code');
    const lBg = extractBg(css, 'body.home-v2 .go-invite-code');
    const dFg = extractColor(css, 'html[data-theme="dark"] body.home-v2 .go-invite-code');
    const dBg = extractBg(css, 'html[data-theme="dark"] body.home-v2 .go-invite-code');
    assert.ok(contrast(lFg, lBg) >= 4.5, `${name} invite code light ${lFg} on ${lBg} = ${contrast(lFg, lBg).toFixed(2)}`);
    assert.ok(contrast(dFg, dBg) >= 4.5, `${name} invite code dark ${dFg} on ${dBg} = ${contrast(dFg, dBg).toFixed(2)}`);
  }

  const ic = read('src/styles/invite-card.css');
  const icLFg = extractColor(ic, '.go-invite-code');
  const icLBg = extractBg(ic, '.go-invite-code');
  const icDFg = extractColor(ic, 'html[data-theme="dark"] .go-invite-code');
  const icDBg = extractBg(ic, 'html[data-theme="dark"] .go-invite-code');
  assert.ok(contrast(icLFg, icLBg) >= 4.5, `invite-card base light ${icLFg} on ${icLBg}`);
  assert.ok(contrast(icDFg, icDBg) >= 4.5, `invite-card base dark ${icDFg} on ${icDBg}`);
});
