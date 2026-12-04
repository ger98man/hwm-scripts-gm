// ==UserScript==
// @name           hwm_faction_potion_gm
// @author         ger98man
// @license        MIT
// @namespace      hwm_faction_potion
// @description    На главной показывает активные зелья фракций: сколько осталось времени и какую умелку зелье даёт на вашем боевом уровне
// @version        0.1
// @tag            hwm-gm
// @homepageURL    https://github.com/ger98man/hwm-scripts-gm
// @updateURL      https://raw.githubusercontent.com/ger98man/hwm-scripts-gm/main/hwm_faction_potion_gm.user.js
// @downloadURL    https://raw.githubusercontent.com/ger98man/hwm-scripts-gm/main/hwm_faction_potion_gm.user.js
// @include        http*://*heroeswm.ru/home.php*
// @grant          GM_addStyle
// @grant          GM_getValue
// @grant          GM_setValue
// ==/UserScript==

(function () {
  'use strict';

  // Умелка фракции, которую даёт зелье на боевом уровне: БУ -> уровень умелки.
  // ПРЕДПОЛОЖЕНИЕ: это народная таблица, присланная пользователем. В справке игры её нет -
  // проверены /ob-igre-umeniya-frakciy и /ob-igre-tablicy-opyta, таблицы «БУ -> умение от зелья»
  // там не оказалось. Поэтому под блоком стоит сноска, что число не из справки.
  const POTION_SKILL = {
    3: 1, 4: 2, 5: 3, 6: 4, 7: 5, 8: 6, 9: 7, 10: 8, 11: 8, 12: 9, 13: 10,
    14: 10, 15: 11, 16: 12, 17: 12, 18: 12, 19: 13, 20: 13, 21: 13, 22: 13, 23: 14,
  };
  const POTION_SKILL_MIN_LEVEL = 3;
  const POTION_SKILL_MAX_LEVEL = 23;

  // Бонусы уровня умелки - из справки, раздел «Таблицы опыта», «Таблица умений»:
  // https://www.heroeswm.ru/ob-igre-tablicy-opyta
  const SKILL_BONUS = {
    1: '+1 защита отрядам',
    2: '+1 нападение отрядам',
    3: '+1% инициативы отрядам',
    4: '+1 нападение, +1% инициативы отрядам',
    5: '+1 защита, +1% инициативы отрядам',
    6: '+2% инициативы отрядам',
    7: '+1% инициативы, +2 защиты отрядам',
    8: '+1% инициативы, +2 нападения отрядам',
    9: '+1% инициативы, +2 защиты, +2 нападения отрядам',
    10: '+2% инициативы, +2 защиты, +2 нападения отрядам',
    11: '+2% инициативы, +3 защиты, +2 нападения отрядам',
    12: '+2% инициативы, +2 защиты, +3 нападения отрядам',
    13: '+1 защита, +1 нападение отрядам',
    14: '+1% инициативы, +1 нападение отрядам',
  };

  const BOX_ID = 'hwm_fp_box';
  const KEY_CACHE = 'potions';
  const REDRAW_MS = 30000; // срок зелья указан до минуты, чаще перерисовывать незачем
  const MINUTE_MS = 60000;
  const HOUR_MS = 60 * MINUTE_MS;
  const DAY_MS = 24 * HOUR_MS;

  // Potions: null - ещё не знаем, [] - активных зелий нет; Failed - страница персонажа не прочиталась
  const state = { Potions: null, Failed: false, Offset: null };

  function escapeHtml(text) {
    return String(text).replace(/[&<>"]/g, function (char) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char];
    });
  }

  function plural(count, forms) {
    const tail = count % 100;
    if (tail > 10 && tail < 20) return forms[2];
    const last = count % 10;
    if (last === 1) return forms[0];
    if (last > 1 && last < 5) return forms[1];
    return forms[2];
  }

  // Страницы игры в windows-1251. При ошибке сети колбэк получает пустую строку.
  function loadPageText(url, callback) {
    fetch(new URL(url, location.href).href, { credentials: 'include' })
      .then(function (response) { return response.arrayBuffer(); })
      .then(function (bytes) { return new TextDecoder('windows-1251').decode(bytes); },
            function () { return ''; })
      .then(callback);
  }

  // ------------------ время сервера

  // Табло времени стоит в шапке каждой страницы игры: <div id="hwm_topline_time">15:52</div>.
  // Сверено с заголовком ответа сервера (date: 12:52:06 GMT при табло 15:52), то есть смещение
  // выводится из страницы, а не из догадки про часовой пояс. Считаем его один раз при загрузке,
  // пока табло свежее, и дальше пользуемся им: так остаток не поедет, даже если часы браузера
  // врут - ошибка часов входит и в смещение, и в Date.now() и сокращается.
  function serverOffsetMinutes() {
    const el = document.getElementById('hwm_topline_time');
    const found = el && /(\d{1,2}):(\d{2})/.exec(el.textContent);
    if (!found) return null;
    const now = new Date();
    const browserMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
    const serverMinutes = parseInt(found[1], 10) * 60 + parseInt(found[2], 10);
    // Табло показывает часы и минуты, поэтому смещение точно до минуты - этого хватает:
    // остаток и так выводится в минутах
    return ((serverMinutes - browserMinutes + 720 + 1440) % 1440) - 720;
  }

  // Срок зелья записан по времени сервера в формате ДД-ММ-ГГ ЧЧ:ММ
  function deadlineTime(text, offsetMinutes) {
    const found = /^(\d{2})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(text);
    if (!found) return NaN;
    const parts = found.slice(1).map(function (part) { return parseInt(part, 10); });
    const asUtc = Date.UTC(2000 + parts[2], parts[1] - 1, parts[0], parts[3], parts[4]);
    const offset = offsetMinutes === null ? -new Date(asUtc).getTimezoneOffset() : offsetMinutes;
    return asUtc - offset * MINUTE_MS;
  }

  function formatLeft(ms) {
    if (!(ms > 0)) return 'истекло';
    if (ms >= DAY_MS) return Math.floor(ms / DAY_MS) + ' д ' + Math.floor((ms % DAY_MS) / HOUR_MS) + ' ч';
    if (ms >= HOUR_MS) return Math.floor(ms / HOUR_MS) + ' ч ' + Math.floor((ms % HOUR_MS) / MINUTE_MS) + ' мин';
    return Math.max(1, Math.floor(ms / MINUTE_MS)) + ' мин';
  }

  // ------------------ данные главной страницы

  function findLevelLabel() {
    return Array.from(document.getElementsByTagName('b')).find(function (b) {
      return b.textContent.indexOf('Боевой уровень') === 0;
    });
  }

  function findCombatLevel() {
    const label = findLevelLabel();
    const found = label && /Боевой уровень:\s*(\d+)/.exec(label.textContent);
    return found ? parseInt(found[1], 10) : 0;
  }

  // Ссылки верхней панели ведут на чужих персонажей, поэтому свой id берём только из колонки
  // сервисов: там протоколы ссылаются на самого игрока.
  function findOwnId() {
    const link = document.querySelector(
      'a[href^="pl_warlog.php?id="], a[href^="pl_transfers.php?id="], a[href^="pl_cardlog.php?id="]');
    const found = link && /id=(\d+)/.exec(link.getAttribute('href'));
    return found ? found[1] : '';
  }

  function findFactionsCell() {
    return Array.from(document.getElementsByTagName('td')).find(function (td) {
      return /^(?:\s|&nbsp;)*(?:<b>)?Рыцарь:/.test(td.innerHTML);
    });
  }

  // Строки вида «Варвар: 10 (9372.30)», текущая фракция - в <b>. Разбираем по строкам между <br>,
  // а не по textContent всей ячейки: соседние блоки склеиваются и регулярка берёт чужие цифры.
  function readOwnFactionLevels() {
    const cell = findFactionsCell();
    const levels = {};
    if (!cell) return levels;
    cell.innerHTML.split(/<br\s*\/?>/i).forEach(function (part) {
      const text = new DOMParser().parseFromString(part, 'text/html').body.textContent.trim();
      const found = /^(.+?):\s*(\d+)\s*\(/.exec(text);
      if (!found || found[1].indexOf('Гильдия') > -1) return;
      levels[found[1].trim()] = parseInt(found[2], 10);
    });
    return levels;
  }

  // ------------------ страница персонажа: активные зелья

  // Строка «» <i>Зелье фракции Варвар до 05-12-26 14:05</i>» показывается только на pl_info.php.
  // Ищем её по русскому тексту, поэтому на lordswm.com скрипт не ставится: как там названа
  // эта строка, мы не знаем.
  function parsePotions(html) {
    const page = new DOMParser().parseFromString(html, 'text/html');
    const potions = [];
    Array.from(page.getElementsByTagName('i')).forEach(function (node) {
      const found = /^Зелье фракции (.+?) до (\d{2}-\d{2}-\d{2} \d{2}:\d{2})$/.exec(node.textContent.trim());
      if (found) potions.push({ Name: found[1], Until: found[2] });
    });
    return potions;
  }

  function readCache(ownId) {
    try {
      const cache = JSON.parse(GM_getValue(KEY_CACHE, 'null'));
      return cache && cache.Id === ownId ? cache.Potions : null;
    } catch (e) {
      return null;
    }
  }

  function writeCache(ownId, potions) {
    GM_setValue(KEY_CACHE, JSON.stringify({ Id: ownId, Potions: potions }));
  }

  // ------------------ блок на главной

  function potionSkill(combatLevel) {
    if (combatLevel < POTION_SKILL_MIN_LEVEL) return null;
    const level = Math.min(combatLevel, POTION_SKILL_MAX_LEVEL);
    return { Level: POTION_SKILL[level], IsBeyondTable: combatLevel > POTION_SKILL_MAX_LEVEL };
  }

  function caption(text) {
    return '<span class="hwm_fp_k">' + text + '</span>';
  }

  function skillText(skill) {
    if (!skill) return caption('умелки от зелья нет');
    return 'умелка <b>' + (skill.IsBeyondTable ? '≥' : '') + skill.Level + '</b>';
  }

  function ownText(ownLevel, skill) {
    if (ownLevel === undefined) return '';
    if (skill && skill.Level < ownLevel) return ' ' + caption('(своя ' + ownLevel + ', выше)');
    return ' ' + caption('(своя ' + ownLevel + ')');
  }

  function leftHtml(potion, isApprox) {
    if (!(potion.Left > 0)) return '<b>истекло</b>';
    return caption('осталось') + ' <b>' + (isApprox ? '~' : '') + formatLeft(potion.Left) + '</b>';
  }

  function rowHtml(potion, skill, ownLevel, isApprox) {
    return '<div class="hwm_fp_row"><b>' + escapeHtml(potion.Name) + '</b> ' + skillText(skill) +
      ownText(ownLevel, skill) + '<br>' + leftHtml(potion, isApprox) + ' ' +
      caption('· до ' + potion.Until) + '</div>';
  }

  function boxTitle(combatLevel, skill, isApprox) {
    const bonus = skill && SKILL_BONUS[skill.Level];
    return 'Умелка от зелья на БУ ' + combatLevel + ': ' + (skill ? skill.Level : 'нет') + '\n' +
      (bonus ? 'Бонус умелки ' + skill.Level + ' по справке: ' + bonus + '\n' +
        'https://www.heroeswm.ru/ob-igre-tablicy-opyta\n' : '') +
      (skill && skill.IsBeyondTable ? 'Народная таблица заканчивается на БУ ' + POTION_SKILL_MAX_LEVEL +
        ', выше умелка не известна\n' : '') +
      'Таблица «БУ → умелка от зелья» народная, в справке игры её нет\n' +
      (isApprox ? 'Табло времени сервера на странице не нашлось: остаток посчитан по часам браузера'
                : 'Остаток посчитан по времени сервера с табло в шапке страницы');
  }

  function findBox() {
    const existing = document.getElementById(BOX_ID);
    if (existing) return existing;
    const label = findLevelLabel();
    const cell = label && label.parentNode;
    if (!cell) return null;
    const box = document.createElement('div');
    box.id = BOX_ID;
    box.className = 'hwm_fp_box';
    cell.appendChild(box);
    return box;
  }

  function removeBox() {
    const box = document.getElementById(BOX_ID);
    if (box) box.parentNode.removeChild(box);
  }

  function renderFailure() {
    const box = findBox();
    if (!box) return;
    box.title = 'Зелья показываются на странице персонажа, и она не прочиталась';
    box.innerHTML = '<div class="hwm_fp_head"><span class="hwm_fp_title">Зелья фракции</span></div>' +
      '<div class="hwm_fp_note">Не удалось прочитать страницу персонажа</div>';
  }

  function render() {
    if (state.Failed && !state.Potions) return renderFailure();
    if (!state.Potions || !state.Potions.length) return removeBox();

    const offset = state.Offset;
    const isApprox = offset === null;
    const combatLevel = findCombatLevel();
    const skill = potionSkill(combatLevel);
    const ownLevels = readOwnFactionLevels();
    const rows = state.Potions.map(function (potion) {
      return { Name: potion.Name, Until: potion.Until, Left: deadlineTime(potion.Until, offset) - Date.now() };
    }).sort(function (a, b) { return a.Left - b.Left; });

    const box = findBox();
    if (!box) return;
    box.title = boxTitle(combatLevel, skill, isApprox);
    box.innerHTML = '<div class="hwm_fp_head"><span class="hwm_fp_title">Зелья фракции</span>' +
      '<span class="hwm_fp_count">' + rows.length + ' ' + plural(rows.length, ['зелье', 'зелья', 'зелий']) +
      '</span></div>' +
      rows.map(function (potion) { return rowHtml(potion, skill, ownLevels[potion.Name], isApprox); }).join('') +
      '<div class="hwm_fp_note">Умелка от зелья — по народной таблице БУ, в справке игры её нет</div>';
  }

  function addStyle() {
    GM_addStyle(
      '.hwm_fp_box {--fp:#6a5acd; margin:5px 0 0 8px; max-width:300px; padding:5px 8px; font-size:11px; line-height:1.45; color:#3b2a12; background:#fbf8f0; border:1px solid #d8cba9; border-left:3px solid var(--fp); border-radius:4px;}' +
      '.hwm_fp_head {display:flex; justify-content:space-between; align-items:center; gap:8px;}' +
      '.hwm_fp_title {font-weight:bold; font-size:12px;}' +
      '.hwm_fp_count {font-size:10px; font-weight:bold; color:#fff; background:var(--fp); border-radius:8px; padding:0 6px; white-space:nowrap;}' +
      '.hwm_fp_row {margin-top:3px; padding-top:3px; border-top:1px solid #ece3cd;}' +
      '.hwm_fp_k {color:#696156;}' +
      '.hwm_fp_note {font-size:9px; color:#8a806f; margin-top:3px;}'
    );
  }

  function start() {
    const ownId = findOwnId();
    if (!ownId || !findLevelLabel()) return;
    addStyle();
    state.Offset = serverOffsetMinutes();

    // Сначала показываем прошлый список: срок считается у нас, поэтому кеш не врёт про остаток
    state.Potions = readCache(ownId);
    render();
    setInterval(render, REDRAW_MS);

    loadPageText('pl_info.php?id=' + ownId, function (html) {
      if (!html) {
        state.Failed = true;
        return render();
      }
      state.Potions = parsePotions(html);
      state.Failed = false;
      writeCache(ownId, state.Potions);
      render();
    });
  }

  start();
})();
