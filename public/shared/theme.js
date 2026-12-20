/* ============================================================
 * BoardDuel · 静态内容页主题切换（.sb-theme）
 * ------------------------------------------------------------
 * 供不走 Vite 打包的静态内容页（/about/ /contact/ /privacy/ /terms/
 * /membership/ /blog/ …）使用；SPA / lobby 页走 src/theme.ts。
 *
 * 语义与 src/theme.ts 完全一致（localStorage 'bd-theme2'）：
 *   未设置 → 跟随系统 prefers-color-scheme（不落盘）
 *   'light' → 用户显式要浅色（落盘）
 *   'dark'  → 用户显式要深色（落盘）
 *
 * 防 FOUC：各页 <head> 内联早脚本已先行设好 data-theme；本脚本负责
 *   注入切换按钮（#site-header .sh-actions 优先）、绑定点击、同步
 *   aria/图标/地址栏 theme-color、跟随系统实时变更。
 * ============================================================ */
(function () {
  'use strict';

  var scriptEl = document.currentScript;
  var KEY = (scriptEl && scriptEl.getAttribute('data-key')) || 'bd-theme2';
  var LEGACY_KEY = 'bd-theme';
  var MIGRATED_KEY = 'bd-theme-followed';
  var DARK_TC = (scriptEl && scriptEl.getAttribute('data-dark')) || '#0E0F1E';

  var ICON_MOON =
    '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 13A8 8 0 1 1 11 4a6.5 6.5 0 0 0 9 9z"/></svg>';
  var ICON_SUN =
    '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2v2.4M12 19.6V22M4.2 4.2l1.7 1.7M18.1 18.1l1.7 1.7M2 12h2.4M19.6 12H22M4.2 19.8l1.7-1.7M18.1 5.9l1.7 1.7"/></svg>';

  // 记录页面原始浅色 theme-color，切回浅色时精确还原
  var LIGHT_TC = '#F4F5F9';
  try {
    var m0 = document.querySelector('meta[name="theme-color"]');
    if (m0 && m0.getAttribute('content')) LIGHT_TC = m0.getAttribute('content');
  } catch (e) {}

  function getStored() {
    try {
      var t = localStorage.getItem(KEY);
      if (t === 'dark' || t === 'light') return t;
    } catch (e) {}
    return null;
  }

  function current() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  function prefersDark() {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    } catch (e) {
      return false;
    }
  }

  function paint(t) {
    var root = document.documentElement;
    if (t === 'dark') root.setAttribute('data-theme', 'dark');
    else root.removeAttribute('data-theme');

    try {
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', t === 'dark' ? DARK_TC : LIGHT_TC);
    } catch (e) {}

    var btns = document.querySelectorAll('.sb-theme');
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      b.setAttribute('aria-pressed', String(t === 'dark'));
      b.setAttribute('title', t === 'dark' ? 'Switch to light' : 'Switch to dark');
      b.setAttribute('aria-label', t === 'dark' ? 'Switch to light' : 'Switch to dark');
      b.innerHTML = t === 'dark' ? ICON_SUN : ICON_MOON;
    }
  }

  function applyTheme(t) {
    paint(t);
    try {
      localStorage.setItem(KEY, t);
    } catch (e) {}
  }

  /* 自动注入切换按钮：
   *   1) 共享头部 #site-header .sh-actions（site-header.js 在 DCL 期间构建）
   *   2) 否则老页自带 nav 的 .links / .nav-links
   *   3) 都没有 → 挂到 body 顶部
   * 页面已自带 .sb-theme 则不重复注入。 */
  var ensureTries = 0;
  function ensureButton() {
    if (document.querySelector('.sb-theme')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sb-theme';
    btn.setAttribute('aria-pressed', 'false');
    btn.setAttribute('aria-label', 'Switch to dark');
    btn.setAttribute('title', 'Switch to dark');
    btn.innerHTML = ICON_MOON;

    var mount = document.querySelector('#site-header');
    if (mount) {
      var actions = mount.querySelector('.sh-actions');
      if (actions) {
        actions.appendChild(btn);
        return;
      }
      // 共享头部 site-header.js 异步构建中：等它就绪，避免按钮落进老页 nav 后又被替换掉
      if (ensureTries++ < 20) {
        setTimeout(ensureButton, 60);
        return;
      }
    }
    var links =
      document.querySelector('nav .links') ||
      document.querySelector('nav .nav-links') ||
      document.querySelector('nav');
    if (links) {
      // 老页在窄屏常把 .links / .nav-links 整块 display:none（父级隐藏无法靠子级样式救回）
      // → 容器当前不可见时改挂到它的父级（通常是 flex 的 .nav-inner / nav），按钮保留可点
      var host = links;
      try {
        if (window.getComputedStyle && window.getComputedStyle(links).display === 'none') {
          host = links.parentElement || links;
        }
      } catch (e) {}
      host.appendChild(btn);
      return;
    }
    if (ensureTries++ < 20) {
      setTimeout(ensureButton, 60);
      return;
    }
    document.body.insertBefore(btn, document.body.firstChild);
  }

  function initTheme() {
    try {
      localStorage.removeItem(LEGACY_KEY);
    } catch (e) {}

    var stored = getStored();

    // 一次性迁移：清掉 v2 时代被固化的 'light' 脏值，让老用户回到「跟随系统」档
    try {
      var migrated = localStorage.getItem(MIGRATED_KEY) === '1';
      if (!migrated) {
        if (stored === 'light') localStorage.removeItem(KEY);
        localStorage.setItem(MIGRATED_KEY, '1');
        stored = getStored();
      }
    } catch (e) {}

    ensureButton();

    if (stored) {
      paint(stored);
    } else {
      paint(prefersDark() ? 'dark' : 'light');
      try {
        var mq = window.matchMedia('(prefers-color-scheme: dark)');
        var onChange = function (e) {
          if (getStored()) return;
          paint(e.matches ? 'dark' : 'light');
        };
        if (mq.addEventListener) mq.addEventListener('change', onChange);
        else if (mq.addListener) mq.addListener(onChange);
      } catch (e) {}
    }

    // 委托点击：按钮在内部导航重渲染后依然有效
    document.addEventListener('click', function (e) {
      var target = e.target;
      var btn = target && target.closest ? target.closest('.sb-theme') : null;
      if (!btn) return;
      e.preventDefault();
      applyTheme(current() === 'dark' ? 'light' : 'dark');
    });
  }

  if (document.readyState === 'complete') {
    initTheme();
  } else {
    document.addEventListener('DOMContentLoaded', initTheme);
  }
})();
