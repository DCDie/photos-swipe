// node scripts/check_swipe.mjs — самопроверка чистых функций res/raw/swipe.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mod = { exports: {} };
new Function('module', readFileSync(new URL('../res/raw/swipe.js', import.meta.url), 'utf8'))(mod);
const { parseLabel, bigUrl, pickChoice, pickNotice, pickRestore, decide, zoomView, belongs, partition, isMissing } = mod.exports;

const n = '\u00a0';
assert.deepEqual(parseLabel(`Фотография${n}– Вертикальная ориентация${n}– 28${n}сент. 2026${n}г., 19:44:33`),
  { video: false, date: `28${n}сент. 2026${n}г.`, stack: 0 });
assert.deepEqual(parseLabel(`Видео${n}– Альбомная ориентация – 3 мая 2025 г., 10:00:00`),
  { video: true, date: '3 мая 2025 г.', stack: 0 });
assert.deepEqual(parseLabel(`Стопка фотографий${n}– Вертикальная ориентация – 28 сент. 2026 г., 16:23:15 – 2${n}фото в серии`),
  { video: false, date: '28 сент. 2026 г.', stack: 2 });

const nn = '\u202f';
assert.deepEqual(parseLabel(`Photo - Portrait - Sep${n}28, 2026, 7:44:33${nn}PM`), { video: false, date: `Sep${n}28, 2026`, stack: 0 });
assert.deepEqual(parseLabel(`Video – Landscape – May${nn}3, 2025, 10:00:00${nn}AM`), { video: true, date: `May${nn}3, 2025`, stack: 0 });

// английская половина каждой пары L('ru', 'en') — без кириллицы
const pairs = [...readFileSync(new URL('../res/raw/swipe.js', import.meta.url), 'utf8').matchAll(/\bL\((?:'[^']*'|item\.label), '([^']*)'\)/g)];
assert.ok(pairs.length > 50);
assert.deepEqual(pairs.map((m) => m[1]).filter((en) => /[а-яё]/i.test(en)), []);

assert.equal(bigUrl('https://x/pw/abc=w200-h200-no?authuser=0'), 'https://x/pw/abc=s1600-k-rw-no?authuser=0');

assert.equal(pickChoice(true, ['Все фото (2)', 'Только текущее фото']), 1);
assert.equal(pickChoice(true, ['Все фото (2)']), -1);
assert.equal(pickChoice(false, ['Отмена', ' Удалить ']), 1);
assert.equal(pickChoice(false, ['Отмена']), -1);

const notice = 'Восстановить объекты из корзины можно в течение 30\u00a0дней\nТеперь объекты будут храниться в корзине 30 дней';
assert.equal(pickNotice(notice, ['Отмена', ' ОК, продолжить ']), 1);
assert.equal(pickNotice(notice, ['Отмена', 'OK, продолжить']), 1);
assert.equal(pickNotice('Удалить альбом?', ['Отмена', 'ОК, продолжить']), -1);
assert.equal(pickNotice(notice, ['Отмена']), -1);

assert.equal(pickRestore(['Удалить навсегда', 'Восстановить']), 1);
assert.equal(pickRestore(['Очистить корзину', 'Удалить навсегда', 'Восстановить все']), -1);

assert.equal(decide(-120, 0, 0, 411), 'left');
assert.equal(decide(100, 0, 0, 411), '');
assert.equal(decide(95, 0, 0, 320), 'right'); // 28% от 320 < 110
assert.equal(decide(50, 0, 0.8, 411), 'right');
assert.equal(decide(50, 0, -0.8, 411), '');
assert.equal(decide(-30, 0, -2, 411), '');
assert.equal(decide(-150, 200, -1, 411), '');
const box = { w: 400, h: 800, cw: 400, ch: 300 }, one = { s: 1, x: 0, y: 0 };
assert.deepEqual(zoomView(one, 2, 100, 0, 0, 0, box), { s: 2, x: -100, y: 0 }); // точка под пальцем на месте, по высоте 600 < 800 — не двигаем
assert.equal(zoomView(one, 9, 0, 0, 0, 0, box).s, 5);
assert.equal(zoomView({ s: 2, x: 0, y: 0 }, 2, 0, 0, 999, 0, box).x, 200); // не дальше края картинки
assert.deepEqual(zoomView({ s: 3, x: 300, y: 40 }, 0.5, 0, 0, 0, 0, box), one);
// разделение по аккаунтам
const ids = (r) => ['pending', 'queue', 'other'].map((k) => r[k].map((x) => x.id).join(''));
const lists = () => ({ pending: [{ id: 'p', acc: 'A', tries: 2 }], queue: [{ id: 'q', acc: 'A' }, { id: 'b', acc: 'B' }, { id: 'u' }], other: [] });
let s = lists();
const inB = partition(s.pending, s.queue, s.other, 'B');
assert.deepEqual(ids(inB), ['', 'bu', 'pq']);
assert.deepEqual(inB.other.map((x) => !!x.del), [true, false]);
assert.deepEqual(ids(partition(inB.pending, inB.queue, inB.other, 'A')), ['p', 'uq', 'b']);
assert.equal(belongs({ no: 'B' }, 'B'), false); // старую запись без acc в B не нашли
assert.equal(belongs({ no: 'B' }, 'A'), true);
assert.deepEqual(ids(partition([], [], [{ id: 'u', no: 'B', del: true }], 'A')), ['u', '', '']);
// прерванный перенос оставляет повторы
assert.deepEqual(ids(partition([{ id: 'x', acc: 'A' }], [{ id: 'x', acc: 'A' }, { id: 'y', acc: 'A' }], [{ id: 'x', acc: 'A', del: true }, { id: 'y', acc: 'A', del: true }], 'A')), ['xy', '', '']);
assert.deepEqual(ids(partition([{ id: 'x', acc: 'A' }], [], [{ id: 'x', acc: 'A', del: true }], 'B')), ['', '', 'x']);
s = lists();
assert.deepEqual(ids(partition(s.pending, s.queue, [{ id: 'z', acc: 'A' }], '')), ['p', 'qbu', 'z']);

assert.ok(['Фото не найдено', ' Видео не найдено. ', 'Объект не найден', `Фото${n}не найдено`].every(isMissing));
assert.ok(!['Фото не найдено на даче', 'Ничего не найдено', 'Фото'].some(isMissing));
console.log('check_swipe: OK');
