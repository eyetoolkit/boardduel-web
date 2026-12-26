#!/usr/bin/env node
/**
 * Arena 沉浸层跨平台 CDP AA / 几何 / 低动效探针（Windows / macOS / Linux 通用）
 *
 * 用法：
 *   1) 先启动本地预览：`pnpm preview --port 4173 --host 127.0.0.1`
 *   2) 运行：`node scripts/check-arena-contrast.mjs --url=http://127.0.0.1:4173/games/chess/?mode=ai`
 *      可选 `--chrome=<浏览器可执行文件路径>`，或环境变量 `CHROME_BIN`。
 *
 * 探针在真实页面内临时挂载带 `.arena-*` 类的实测样本（HUD/Dock/Sheet/按钮），
 * 强制开启 `data-arena="match"` 后读取浏览器计算后的颜色并沿祖先层做 alpha 合成，
 * 测量对比度 ≥4.5:1、玻璃不透明度 ≥0.85、热区 ≥44px、横向无溢出、低动效生效；
 * 结束后清理临时 DOM 并关闭浏览器。退出码 0 通过 / 1 失败。
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function parseArgs(argv) {
  const out = {};
  for (const a of argv) {
    const m = a.match(/^--([^=]+)=(.*)$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

function findChrome(explicit) {
  const candidates = [
    explicit,
    process.env.CHROME_BIN,
    process.platform === 'win32' ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' : null,
    process.platform === 'win32' ? 'C:/Program Files/Microsoft/Edge/Application/msedge.exe' : null,
    process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : null,
    process.platform === 'win32' ? `${process.env.LOCALAPPDATA || ''}/Google/Chrome/Application/chrome.exe` : null,
    process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : null,
    process.platform === 'darwin' ? '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge' : null,
    process.platform === 'linux' ? '/usr/bin/google-chrome' : null,
    process.platform === 'linux' ? '/usr/bin/chromium' : null,
    process.platform === 'linux' ? '/usr/bin/chromium-browser' : null,
  ].filter(Boolean);
  for (const c of candidates) if (fs.existsSync(c)) return c;
  for (const cmd of ['google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge']) {
    const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { encoding: 'utf8' });
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim().split(/\r?\n/)[0];
  }
  throw new Error('找不到 Chrome/Edge 可执行文件，请传 --chrome=<path> 或 CHROME_BIN');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launchBrowser(chromePath) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-aa-'));
  const proc = spawn(chromePath, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0',
    `--user-data-dir=${dir}`, 'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });

  const wsUrl = await new Promise((resolve, reject) => {
    let stderr = '';
    const timer = setTimeout(() => reject(new Error(`浏览器启动超时:\n${stderr.slice(-600)}`)), 25000);
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      const m = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    proc.on('exit', (code) => { clearTimeout(timer); reject(new Error(`浏览器提前退出 code=${code}`)); });
  });
  const port = Number(new URL(wsUrl).port);
  return { proc, port, dir };
}

class Cdp {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.onopen = resolve;
      this.ws.onerror = (e) => reject(e);
    });
    this.ws.onmessage = (ev) => {
      const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    };
  }
  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() { try { this.ws.close(); } catch {} }
}

/** 在浏览器页面内执行的实测函数（自包含，不引用 Node 作用域） */
function measureInPage() {
  const probeRoot = document.createElement('div');
  probeRoot.id = '__arena-aa-probe';
  probeRoot.innerHTML = `
    <div class="arena-ambient" style="position:absolute;inset:0;z-index:0">
      <div class="arena-ambient-blob is-a"></div>
      <div class="arena-ambient-blob is-b"></div>
    </div>
    <div style="position:relative;z-index:1;padding:90px 16px 40px;max-width:720px;margin:0 auto">
      <div class="arena-hud" id="probe-hud" style="position:relative;top:auto;left:auto;transform:none;margin:0 auto 20px">
        <button class="arena-icon-btn" id="probe-btn-hud" aria-label="Back">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>
        </button>
        <span class="arena-pill" id="probe-t1">12:34</span>
        <span class="arena-pill is-muted" id="probe-t2">Turn</span>
        <span class="arena-pill is-accent" id="probe-t3">3</span>
      </div>
      <div class="arena-dock" id="probe-dock" style="position:relative;bottom:auto;left:auto;transform:none;margin:0 auto 20px">
        <button class="arena-btn is-primary" id="probe-btn-primary">Play now</button>
        <button class="arena-btn" id="probe-btn-undo">Undo</button>
        <button class="arena-btn is-danger" id="probe-btn-danger">Resign</button>
        <span class="arena-pill is-amber" id="probe-t4">Round 3</span>
      </div>
      <div class="arena-sheet" id="probe-sheet" style="position:relative;bottom:auto;left:auto;transform:none;margin:0 auto">
        <div class="arena-sheet-grabber"></div>
        <div class="arena-sheet-head">
          <h2 class="arena-sheet-title" id="probe-t5">Settings &amp; rules</h2>
          <button class="arena-icon-btn" id="probe-btn-close" aria-label="Close">✕</button>
        </div>
        <div class="arena-sheet-body" id="probe-t6">Reduced motion keeps only short fades.</div>
        <div class="arena-sheet-row"><span id="probe-t7">Sound effects</span><button class="arena-btn is-accent" id="probe-btn-accent">On</button></div>
        <div style="margin-top:12px"><span style="color:var(--arena-ok)" id="probe-t8">Ready</span></div>
      </div>
    </div>`;

  function parseCssColor(str) {
    if (!str || str === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
    const m = str.match(/rgba?\(([^)]+)\)/);
    if (!m) return { r: 0, g: 0, b: 0, a: 1 };
    const parts = m[1].split(/[, ]+/).filter(Boolean).map(Number);
    return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
  }
  function composite(fg, bg) {
    const a = fg.a + bg.a * (1 - fg.a);
    if (a <= 0) return { r: 0, g: 0, b: 0, a: 0 };
    const f = (fc, bc) => (fc * fg.a + bc * bg.a * (1 - fg.a)) / a;
    return { r: f(fg.r, bg.r), g: f(fg.g, bg.g), b: f(fg.b, bg.b), a };
  }
  function lum(c) {
    const lin = (v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
    return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  }
  function ratio(fg, bg) {
    const l1 = lum(fg), l2 = lum(bg);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  function bgUnder(el) {
    const layers = [];
    let node = el;
    while (node && node.nodeType === 1) {
      const bg = parseCssColor(getComputedStyle(node).backgroundColor);
      if (bg.a > 0) layers.push(bg);
      node = node.parentElement;
    }
    layers.push({ r: 11, g: 13, b: 26, a: 1 }); // arena-bg 兜底
    layers.reverse();
    let start = 0;
    for (let i = layers.length - 1; i >= 0; i--) {
      if (layers[i].a >= 0.999) { start = i; break; }
    }
    let acc = layers[start];
    for (let i = start + 1; i < layers.length; i++) acc = composite(layers[i], acc);
    return acc;
  }

  const html = document.documentElement;
  const prevArena = html.getAttribute('data-arena');
  const prevMotion = html.getAttribute('data-motion');
  html.setAttribute('data-arena', 'match');
  html.style.backgroundColor = '#0B0D1A';
  document.body.appendChild(probeRoot);

  const textIds = ['probe-t1', 'probe-t2', 'probe-t3', 'probe-t4', 'probe-t5', 'probe-t6', 'probe-t7', 'probe-t8', 'probe-btn-primary', 'probe-btn-undo', 'probe-btn-danger', 'probe-btn-accent'];
  const contrastRows = [];
  for (const id of textIds) {
    const el = document.getElementById(id);
    const cs = getComputedStyle(el);
    const fgRaw = parseCssColor(cs.color);
    const bg = bgUnder(el);
    const fg = fgRaw.a < 1 ? composite(fgRaw, bg) : fgRaw;
    const r = ratio(fg, bg);
    contrastRows.push({ id, ratio: Number(r.toFixed(2)), pass: r >= 4.5 });
  }

  const glassAlpha = {};
  for (const sel of ['.arena-hud', '.arena-dock', '.arena-sheet']) {
    const el = probeRoot.querySelector(sel);
    const cs = getComputedStyle(el);
    glassAlpha[sel] = Number(parseCssColor(cs.backgroundColor).a.toFixed(3));
  }

  const buttons = [...probeRoot.querySelectorAll('button')].map((b) => {
    const r = b.getBoundingClientRect();
    return { id: b.id, w: Math.round(r.width), h: Math.round(r.height), pass: r.width >= 44 && r.height >= 44 };
  });

  let backdropCount = 0;
  let maxBackdropBlur = 0;
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    const bf = cs.backdropFilter || cs.webkitBackdropFilter || 'none';
    if (bf && bf !== 'none' && cs.display !== 'none') {
      backdropCount++;
      for (const m of bf.matchAll(/blur\(([\d.]+)px\)/g)) maxBackdropBlur = Math.max(maxBackdropBlur, Number(m[1]));
    }
  }

  html.setAttribute('data-motion', 'reduced');
  const btnTransitionProp = getComputedStyle(document.getElementById('probe-btn-undo')).transitionProperty;
  const btnTransitionDur = getComputedStyle(document.getElementById('probe-btn-undo')).transitionDuration;
  const blobAnim = getComputedStyle(probeRoot.querySelector('.arena-ambient-blob')).animationName;
  html.removeAttribute('data-motion');
  if (prevMotion !== null) html.setAttribute('data-motion', prevMotion);

  const overflowX = html.scrollWidth > window.innerWidth;
  const hudRect = document.getElementById('probe-hud').getBoundingClientRect();
  const hudWithinViewport = hudRect.left >= 0 && hudRect.right <= window.innerWidth + 0.5;

  probeRoot.remove();
  if (prevArena === null) html.removeAttribute('data-arena');
  else html.setAttribute('data-arena', prevArena);

  return {
    viewport: { w: window.innerWidth, h: window.innerHeight },
    contrastRows,
    glassAlpha,
    buttons,
    backdropCount,
    maxBackdropBlur,
    reducedMotion: { transitionProperty: btnTransitionProp, transitionDuration: btnTransitionDur, blobAnimation: blobAnim },
    overflowX,
    hudWithinViewport,
  };
}

const args = parseArgs(process.argv.slice(2));
const targetUrl = args.url || process.env.ARENA_PROBE_URL || 'http://127.0.0.1:4173/games/chess/?mode=ai';
const chromePath = findChrome(args.chrome);
const { proc, port, dir } = await launchBrowser(chromePath);
let cdp = null;
let exitCode = 0;

try {
  let pageTarget = null;
  for (let i = 0; i < 40 && !pageTarget; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      pageTarget = list.find((t) => t.type === 'page');
    } catch { /* 等待 devtools 端口就绪 */ }
    if (!pageTarget) await sleep(200);
  }
  if (!pageTarget) throw new Error('未找到浏览器 page target');
  cdp = new Cdp(pageTarget.webSocketDebuggerUrl);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Page.navigate', { url: targetUrl });
  for (let i = 0; i < 50; i++) {
    await sleep(200);
    const r = await cdp.send('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true });
    if (r.result && r.result.value === 'complete') break;
  }

  const viewports = [
    { width: 390, height: 844, deviceScaleFactor: 2, mobile: true },
    { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false },
  ];
  const failures = [];
  const report = [];
  for (const vp of viewports) {
    await cdp.send('Emulation.setDeviceMetricsOverride', vp);
    await sleep(300);
    const res = await cdp.send('Runtime.evaluate', { expression: `(${measureInPage.toString()})()`, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) throw new Error(`页面内探针执行异常: ${JSON.stringify(res.exceptionDetails)}`);
    const v = res.result.value;
    report.push(v);
    for (const row of v.contrastRows) if (!row.pass) failures.push(`${vp.width}px 对比度不足 ${row.id}=${row.ratio}`);
    for (const [sel, a] of Object.entries(v.glassAlpha)) if (a < 0.85) failures.push(`${vp.width}px ${sel} 玻璃不透明度 ${a} < 0.85`);
    for (const b of v.buttons) if (!b.pass) failures.push(`${vp.width}px 按钮热区过小 ${b.id} ${b.w}x${b.h}`);
    if (v.backdropCount > 4) failures.push(`${vp.width}px backdrop-filter 元素 ${v.backdropCount} > 4`);
    if (v.maxBackdropBlur > 24) failures.push(`${vp.width}px backdrop blur ${v.maxBackdropBlur} > 24px`);
    if (v.overflowX) failures.push(`${vp.width}px 出现横向溢出`);
    if (!v.hudWithinViewport) failures.push(`${vp.width}px HUD 超出视口`);
    if (v.reducedMotion.transitionProperty !== 'opacity' || v.reducedMotion.blobAnimation !== 'none') {
      failures.push(`${vp.width}px 低动效未生效: ${JSON.stringify(v.reducedMotion)}`);
    }
  }

  console.log(JSON.stringify({ ok: failures.length === 0, url: targetUrl, failures, report }, null, 2));
  if (failures.length > 0) exitCode = 1;
} catch (err) {
  console.error(`[arena-aa] 探针运行失败: ${err && err.stack ? err.stack : err}`);
  exitCode = 1;
} finally {
  if (cdp) {
    try { await cdp.send('Browser.close'); } catch {}
    cdp.close();
  }
  try { proc.kill(); } catch {}
  await sleep(500);
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
}
process.exit(exitCode);
