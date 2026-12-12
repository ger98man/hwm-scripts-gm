# hwm-scripts-gm

Юзерскрипты для HeroesWM / LordsWM. Нужен [Tampermonkey](https://www.tampermonkey.net/): нажмите «Установить», он сам предложит поставить скрипт и будет обновлять его из этого репозитория.

| Скрипт | Версия | Описание | |
|---|---|---|---|
| `battle_damage_tooltip_gm` | 3.2.4 | Просмотр урона любого отряда, улучшенный лог боя, фиксы и фичи. Форк с совместимостью с battleHelper (fixed) | [Установить](https://raw.githubusercontent.com/ger98man/hwm-scripts-gm/main/battle_damage_tooltip_gm.user.js) |
| `hwm_debug_dump_gm` | 1.0 | Копирует в буфер данные страницы (бой, протокол боёв, любая другая) в виде JSON: для отладки и доработки скриптов | [Установить](https://raw.githubusercontent.com/ger98man/hwm-scripts-gm/main/hwm_debug_dump_gm.user.js) |
<<<<<<< HEAD
| `hwm_exp_protocol_gm` | 2.6 | На главной показывает, успеете ли взять умелку фракции до апа уровня, с прогнозом по боям ГТ. В протоколе загружает итоги боёв - всех или только ГТ - и считает по ним среднюю умку. Фильтр протокола - hwm_warlog_filter_gm | [Установить](https://raw.githubusercontent.com/ger98man/hwm-scripts-gm/main/hwm_exp_protocol_gm.user.js) |
| `hwm_faction_potion_gm` | 0.3 | На главной показывает активные зелья фракций: сколько осталось времени и какую умелку зелье даёт на вашем БУ | [Установить](https://raw.githubusercontent.com/ger98man/hwm-scripts-gm/main/hwm_faction_potion_gm.user.js) |
=======
| `hwm_exp_protocol_gm` | 2.5 | На главной показывает, успеете ли взять умелку фракции до апа уровня, с прогнозом по боям ГТ. В протоколе загружает итоги боёв - всех или только ГТ - и считает по ним среднюю умку. Фильтр протокола - hwm_warlog_filter_gm | [Установить](https://raw.githubusercontent.com/ger98man/hwm-scripts-gm/main/hwm_exp_protocol_gm.user.js) |
| `hwm_heal_timer_gm` | 0.1 | Под сердечком в верхней панели показывает, сколько осталось до полного восстановления здоровья героя, в подсказке - текущий процент и время, когда будет 100% | [Установить](https://raw.githubusercontent.com/ger98man/hwm-scripts-gm/main/hwm_heal_timer_gm.user.js) |
>>>>>>> 48a27c2 (Add hero heal timer under the top-line heart)
| `hwm_hero_mana_gm` | 0.4 | Показывает ману героев во время боя (сейчас/макс) под фигуркой героя | [Установить](https://raw.githubusercontent.com/ger98man/hwm-scripts-gm/main/hwm_hero_mana_gm.user.js) |
| `hwm_market_price_gm` | 0.5 | Рынок: за какую цену выставить арт с вашей прочностью, чтобы он был выгоднее текущих лотов, с учётом стоимости ремонта и падения максимальной прочности после ремонта и комиссии 1% | [Установить](https://raw.githubusercontent.com/ger98man/hwm-scripts-gm/main/hwm_market_price_gm.user.js) |
| `hwm_res_value_gm` | 0.1 | Примерная стоимость ресурсов, элементов и частей на странице персонажа (цены редактируются) | [Установить](https://raw.githubusercontent.com/ger98man/hwm-scripts-gm/main/hwm_res_value_gm.user.js) |
| `hwm_sklad_rent_gm` | 0.2 | Клановый склад: одной кнопкой арендовать тот же набор артефактов (самые дешёвые без крафта) | [Установить](https://raw.githubusercontent.com/ger98man/hwm-scripts-gm/main/hwm_sklad_rent_gm.user.js) |
| `hwm_warlog_filter_gm` | 1.3 | Фильтр протокола боёв по типу боя (с добором строк со следующих страниц) и винрейт ГТ на странице. | [Установить](https://raw.githubusercontent.com/ger98man/hwm-scripts-gm/main/hwm_warlog_filter_gm.user.js) |

## Лицензия

Все скрипты распространяются по лицензии [MIT](LICENSE). `battle_damage_tooltip_gm` — форк [battle_damage_tooltip](https://greasyfork.org/scripts/463617-battle-damage-tooltip) (автор Something begins) под той же лицензией. Весь функционал там его; в форке изменены только две вещи ради совместимости с battleHelper (fixed), обе помечены в коде комментарием «ФОРК».

## Разработка

После клонирования включите хук, который перед коммитом поднимает `@version` изменённых скриптов и обновляет версии в таблице выше:

```bash
git config core.hooksPath .githooks
```
