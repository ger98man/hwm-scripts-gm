// ==UserScript==
// @name           hwm_heal_timer_gm
// @author         ger98man
// @license        MIT
// @namespace      hwm_heal_timer
// @description    Сколько осталось до полного восстановления здоровья героя и когда будет 100%: на главной рядом с «Готовность армии», на остальных страницах - под сердечком в верхней панели
// @version        0.3
// @tag            hwm-gm
// @homepageURL    https://github.com/ger98man/hwm-scripts-gm
// @updateURL      https://raw.githubusercontent.com/ger98man/hwm-scripts-gm/main/hwm_heal_timer_gm.user.js
// @downloadURL    https://raw.githubusercontent.com/ger98man/hwm-scripts-gm/main/hwm_heal_timer_gm.user.js
// @match          https://www.heroeswm.ru/*
// @match          https://heroeswm.ru/*
// @match          https://mirror.heroeswm.ru/*
// @match          https://my.lordswm.com/*
// @match          https://www.lordswm.com/*
// @exclude        */war.php*
// @grant          unsafeWindow
// @run-at         document-idle
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  const w = unsafeWindow;

  // Верхняя панель рисует сердечко вызовом top_line_draw_canvas_heart(здоровье, максимум,
  // секунд на восстановление от 0 до максимума), например (12, 100, 900).
  // Первый вызов уже прошёл - берём его из текста скрипта страницы
  function readInitialCall() {
    const re = /top_line_draw_canvas_heart\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*\)/;
    for (const script of document.scripts) {
      const found = re.exec(script.textContent);
      if (found) return found.slice(1, 4).map(Number);
    }
    return null;
  }

  let state = null;

  function setState(heart, max, full) {
    heart = Number(heart);
    max = Number(max);
    full = Number(full);
    if (!(full > 0)) full = Number(w.hwm_top_line_heart_time);
    if (!(max > 0) || !(full > 0) || !isFinite(heart)) return;
    const percent = Math.min(100, Math.max(0, heart / max * 100));
    state = { percent: percent, full: full, start: Date.now() };
  }

  const initial = readInitialCall();
  if (initial) setState(initial[0], initial[1], initial[2]);

  // Игра может перерисовать сердечко без перезагрузки страницы - подхватываем новые значения
  const original = w.top_line_draw_canvas_heart;
  if (typeof original === 'function') {
    w.top_line_draw_canvas_heart = function (heart, max, full) {
      try {
        setState(heart, max, full);
        update();
      } catch (e) {}
      return original.apply(this, arguments);
    };
  }

  const canvas = document.getElementById('heart');

  const style = document.createElement('style');
  style.textContent =
    '.hwm-heal-timer{position:fixed;z-index:100000;transform:translateX(-50%);pointer-events:auto;' +
    'padding:0 3px;border-radius:3px;background:rgba(110,0,0,.85);color:#fff;' +
    'font:bold 10px Verdana,Arial,sans-serif;line-height:13px;white-space:nowrap;cursor:default;}' +
    '.hwm-heal-timer.full{background:rgba(0,90,0,.85);}' +
    '.hwm-heal-home{color:#8b0000;font-weight:bold;}' +
    '.hwm-heal-home.full{color:#006400;}';
  document.head.appendChild(style);

  // На главной: строка "Готовность армии: 74%" - процент обновляем на лету
  // и дописываем рядом, сколько осталось и когда будет 100%
  let homePercent = null;
  let homeTimer = null;
  const readinessLabel = Array.prototype.find.call(document.querySelectorAll('b'), function (b) {
    return b.textContent.trim() === 'Готовность армии:';
  });
  if (readinessLabel && readinessLabel.nextSibling && readinessLabel.nextSibling.nodeType === 3 &&
      /\d+\s*%/.test(readinessLabel.nextSibling.nodeValue)) {
    homePercent = readinessLabel.nextSibling;
    homeTimer = document.createElement('span');
    homeTimer.className = 'hwm-heal-home';
    homePercent.parentNode.insertBefore(homeTimer, homePercent.nextSibling);
  }

  // Плашка под сердечком в верхней панели - на остальных страницах; на главной таймер уже есть
  let badge = null;
  if (canvas && !homeTimer) {
    badge = document.createElement('div');
    badge.className = 'hwm-heal-timer';
    document.body.appendChild(badge);
  }

  if (!badge && !homeTimer) return;

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function formatLeft(sec) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor(sec % 3600 / 60);
    const s = sec % 60;
    return (h ? h + ':' + pad(m) : m) + ':' + pad(s);
  }

  function clock(ts) {
    const d = new Date(ts);
    return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }

  // Подпись под сердечком; шапка может двигаться при прокрутке, поэтому место считаем каждый раз
  function place() {
    if (!badge) return;
    const r = canvas.getBoundingClientRect();
    badge.style.display = r.width > 0 ? 'block' : 'none';
    badge.style.left = (r.left + r.width / 2) + 'px';
    badge.style.top = (r.bottom + 1) + 'px';
  }

  function update() {
    if (!state) return;
    const now = Date.now();
    const doneAt = state.start + (100 - state.percent) / 100 * state.full * 1000;
    const left = Math.max(0, Math.ceil((doneAt - now) / 1000));
    const percent = left === 0 ? 100 :
      Math.min(99, Math.floor(state.percent + (now - state.start) / 1000 / state.full * 100));

    if (badge) {
      badge.classList.toggle('full', left === 0);
      badge.textContent = left === 0 ? '100%' : formatLeft(left);
      badge.title = left === 0 ? 'Здоровье героя восстановлено' :
        'Здоровье ' + percent + '%, полностью восстановится в ' + clock(doneAt);
      place();
    }

    if (homeTimer) {
      homePercent.nodeValue = ' ' + percent + '% ';
      homeTimer.classList.toggle('full', left === 0);
      homeTimer.textContent = left === 0 ? '' :
        '(осталось ' + formatLeft(left) + ', 100% в ' + clock(doneAt) + ') ';
    }
  }

  update();
  setInterval(update, 1000);
  window.addEventListener('resize', place);
  window.addEventListener('scroll', place, { passive: true });
})();
