// ==UserScript==
// @name           hwm_faction_potion_gm
// @author         ger98man
// @license        MIT
// @namespace      hwm_faction_potion
// @description    На главной показывает активные зелья фракций: сколько осталось времени и какую умелку зелье даёт на вашем боевом уровне
// @version        0.3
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
  // Описание предмета (https://www.heroeswm.ru/art_info.php?id=skill_drink): герой «обретает
  // умение своей фракции, равное среднему умению (см. таблицу средних умений) на текущем боевом
  // уровне или максимальному умению другого не превышающего по боевому уровню участника боя
  // минус 1. Приоритет отдаётся наибольшему показателю». Отсюда два следствия:
  //  - числа ниже - это «среднее умение» по БУ. Самой таблицы средних умений на открытых
  //    страницах игры нет, числа взяты из таблицы, присланной пользователем;
  //  - уровень от зелья - нижняя граница: в бою с сильным участником не выше вашего БУ зелье
  //    даст больше. Поэтому в блоке стоит «≥», а не точное число.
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

  const POTION_ICON = 'https://dcdn.heroeswm.ru/i/artifacts/skill_drink.png';
  const POTION_INFO_URL = 'https://www.heroeswm.ru/art_info.php?id=skill_drink';
  const BOX_ID = 'hwm_fp_box';
  const KEY_CACHE = 'potions';
  const REDRAW_MS = 30000; // срок зелья указан до минуты, чаще перерисовывать незачем
  const MINUTE_MS = 60000;
  const HOUR_MS = 60 * MINUTE_MS;
  const DAY_MS = 24 * HOUR_MS;
  const SOON_MS = 2 * DAY_MS;

  // Potions: null - ещё не знаем, [] - активных зелий нет; Failed - страница персонажа не прочиталась
  const state = { Potions: null, Failed: false, Offset: null };

  function escapeHtml(text) {
    return String(text).replace(/[&<>"]/g, function (char) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char];
    });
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

  // Строки ячейки вида «Варвар: 10 (9372.30)», текущая фракция - в <b>. Разбиваем по <br>:
  // одна строка - одна фракция, и к ней можно дописать иконку.
  function factionRows(cell) {
    return Array.from(cell.childNodes).reduce(function (rows, node) {
      if (node.nodeName === 'BR') return rows.concat([[]]);
      rows[rows.length - 1].push(node);
      return rows;
    }, [[]]);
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

  function leftText(potion, isApprox) {
    if (!(potion.Left > 0)) return 'истекло';
    return (isApprox ? '~' : '') + formatLeft(potion.Left);
  }

  const SEP = '<span class="hwm_fp_sep">\u00b7</span>';

  // Меньше двух суток - остаток красим красным: зелье пора обновлять
  function leftHtml(potion, isApprox) {
    const text = leftText(potion, isApprox);
    if (potion.Left >= SOON_MS) return text;
    return '<span class="hwm_fp_soon">' + text + '</span>';
  }

  function rowHtml(potion, isApprox) {
    return '<div class="hwm_fp_row">' +
      '<b>' + escapeHtml(potion.Name) + '</b>' + SEP +
      leftHtml(potion, isApprox) + SEP +
      '<span class="hwm_fp_k">до ' + potion.Until + '</span></div>';
  }

  function rowTitle(potion, isApprox) {
    return 'Зелье фракции ' + potion.Name + ': ' + leftText(potion, isApprox) +
      ', до ' + potion.Until;
  }

  function skillBadge(skill) {
    if (!skill) return '';
    return '<span class="hwm_fp_skill">умелка ≥' + skill.Level + '</span>';
  }

  function boxTitle(combatLevel, skill, isApprox) {
    const bonus = skill && SKILL_BONUS[skill.Level];
    return (skill ? 'Зелье даёт умелку не ниже ' + skill.Level + ' на БУ ' + combatLevel
                  : 'На БУ ' + combatLevel + ' зелье умелку не даёт') + '\n' +
      (bonus ? 'Бонус умелки ' + skill.Level + ' по справке: ' + bonus + '\n' : '') +
      'В бою может дать больше: умелку сильнейшего участника не выше вашего БУ минус 1,\n' +
      'если она выше. Действует только на фракцию, активную в момент употребления.\n' +
      POTION_INFO_URL + '\n' +
      (skill && skill.IsBeyondTable ? 'Таблица средних умений кончается на БУ ' +
        POTION_SKILL_MAX_LEVEL + ', выше уровень не известен\n' : '') +
      (isApprox ? 'Табло времени сервера не нашлось: остаток посчитан по часам браузера'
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

  // Иконку зелья ставим в список умений справа - у той фракции, на которую зелье действует
  function markFactionRows(potions, isApprox) {
    Array.from(document.getElementsByClassName('hwm_fp_mark')).forEach(function (mark) {
      mark.parentNode.removeChild(mark);
    });
    const cell = findFactionsCell();
    if (!cell) return;
    const active = {};
    potions.forEach(function (potion) { if (potion.Left > 0) active[potion.Name] = potion; });

    factionRows(cell).forEach(function (nodes) {
      if (!nodes.length) return;
      // Между узлами ставим пробел: без него соседние блоки склеиваются в одно число
      const text = nodes.map(function (node) { return node.textContent; }).join(' ');
      const found = /^\s*(.+?):\s*\d+/.exec(text);
      const potion = found && active[found[1].trim()];
      if (!potion) return;
      const mark = document.createElement('img');
      mark.className = 'hwm_fp_mark';
      mark.src = POTION_ICON;
      mark.width = 15;
      mark.height = 15;
      mark.alt = '';
      mark.title = rowTitle(potion, isApprox);
      const last = nodes[nodes.length - 1];
      last.parentNode.insertBefore(mark, last.nextSibling);
    });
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
    if (!state.Potions || !state.Potions.length) {
      markFactionRows([], false);
      return removeBox();
    }

    const isApprox = state.Offset === null;
    const skill = potionSkill(findCombatLevel());
    const potions = state.Potions.map(function (potion) {
      return {
        Name: potion.Name,
        Until: potion.Until,
        Left: deadlineTime(potion.Until, state.Offset) - Date.now(),
      };
    }).sort(function (a, b) { return a.Left - b.Left; });

    markFactionRows(potions, isApprox);
    const box = findBox();
    if (!box) return;
    box.title = boxTitle(findCombatLevel(), skill, isApprox);
    box.innerHTML = '<div class="hwm_fp_head"><span class="hwm_fp_title">' +
      '<img class="hwm_fp_icon" src="' + POTION_ICON + '" width="15" height="15" alt="">' +
      'Зелья фракции</span>' + skillBadge(skill) + '</div>' +
      potions.map(function (potion) { return rowHtml(potion, isApprox); }).join('');
  }

  function addStyle() {
    GM_addStyle(
      '.hwm_fp_box {--fp:#6a5acd; margin:5px 0 0 8px; max-width:300px; padding:5px 8px; font-size:11px; line-height:1.45; color:#3b2a12; background:#fbf8f0; border:1px solid #d8cba9; border-left:3px solid var(--fp); border-radius:4px;}' +
      '.hwm_fp_head {display:flex; justify-content:space-between; align-items:center; gap:8px;}' +
      '.hwm_fp_title {font-weight:bold; font-size:12px;}' +
      '.hwm_fp_skill {font-size:10px; font-weight:bold; color:#fff; background:var(--fp); border-radius:8px; padding:0 6px; white-space:nowrap;}' +
      '.hwm_fp_icon {vertical-align:-3px; margin-right:4px;}' +
      '.hwm_fp_mark {vertical-align:middle; margin-left:4px;}' +
      '.hwm_fp_row {margin-top:3px; padding-top:3px; border-top:1px solid #ece3cd;}' +
      '.hwm_fp_sep {color:#b3a68a; margin:0 5px;}' +
      '.hwm_fp_soon {color:#a3271f;}' +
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
