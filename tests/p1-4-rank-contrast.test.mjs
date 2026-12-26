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
