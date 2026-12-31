// Swipoteka: оверлей поверх сетки photos.google.com. Влево — в корзину, вправо — оставить.
(function () {
  // ===== чистые функции (проверяются scripts/check_swipe.mjs) =====
  function parseLabel(label) {
    var s = String(label || '');
    // главная сетка на языке аккаунта: «28 сент. 2026 г.» или «Sep 28, 2026»
    var date = s.match(/\d{1,2}\s+[а-яё]+\.?\s+\d{4}\s*г\./i) || s.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2},\s+\d{4}/i);
    var stack = /^\s*стопка/i.test(s) && s.match(/(\d+)\s+фото в серии/i);
    return { video: /^\s*(видео|video)/i.test(s), date: date ? date[0] : '', stack: stack ? +stack[1] : 0 };
  }
  function bigUrl(thumb) { return String(thumb).split('=')[0] + '=s1600-k-rw-no?authuser=0'; }
  // в меню стопки есть «Все фото (N)» — берём только «Только текущее»; -1 = ничего не нажимать
  function pickChoice(isMenu, texts) {
    var re = isMenu ? /^только текущ/i : /^(удалить|переместить|в корзину)/i;
    return texts.findIndex(function (t) { return re.test(String(t).trim()); });
  }
  // разовое уведомление Google о сроке корзины перед обычным подтверждением; \s — в тексте бывают nbsp
  function pickNotice(text, texts) {
    if (!/восстановить\s+объекты\s+из\s+корзины/i.test(text)) return -1;
    return texts.findIndex(function (t) { return /^[оo][кk],\s+продолжить$/i.test(String(t).trim()); });
  }
  // только «Восстановить»: рядом на странице «Удалить навсегда»; -1 = ничего не нажимать
  function pickRestore(labels) { return labels.indexOf('Восстановить'); }
  function decide(dx, dy, vx, width) {
    var ax = Math.abs(dx);
    var far = ax > Math.min(110, width * 0.28);
    var flick = ax > 40 && vx * Math.sign(dx) > 0.5;
    return (far || flick) && ax > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : '';
  }
  // картинка в режиме contain с transform translate+scale от центра; px,py — точка жеста от центра экрана
  // box: w,h — экран, cw,ch — сама картинка при 1x
  function zoomView(v, scale, px, py, dx, dy, box) {
    var s = Math.min(5, Math.max(1, scale)), k = s / v.s;
    function clamp(x, content, screen) { var max = Math.max(0, (content * s - screen) / 2); return Math.min(max, Math.max(-max, x)) || 0; }
    return { s: s, x: clamp(px - (px - v.x) * k + dx, box.cw, box.w), y: clamp(py - (py - v.y) * k + dy, box.ch, box.h) };
  }
  // no — аккаунт, в котором старую запись без acc не нашли
  function belongs(item, me) { return item.acc ? item.acc === me : item.no !== me; }
  // списки под текущий аккаунт: чужое — в other (del — ждало удаления), своё возвращается; из повторов по id главный pending
  function partition(pending, queue, other, me) {
    if (!me) return { pending: pending, queue: queue, other: other };
    var seen = {}, out = { pending: [], queue: [], other: [] };
    function place(item, del) {
      if (seen[item.id]) return;
      seen[item.id] = 1;
      delete item.del; delete item.tries;
      if (belongs(item, me)) return (del ? out.pending : out.queue).push(item);
      if (del) item.del = true;
      out.other.push(item);
    }
    pending.forEach(function (x) { place(x, true); });
    other.forEach(function (x) { if (x.del) place(x, true); });
    queue.forEach(function (x) { place(x, false); });
    other.forEach(function (x) { place(x, false); });
    return out;
  }
  // только точный текст уведомления: в подписи пользователя такие слова тоже бывают
  function isMissing(text) { return /^(фото|видео|объект)\s+не\s+найден[оа]?\.?$/i.test(String(text).trim()); }
  if (typeof window === 'undefined') {
    module.exports = { belongs: belongs, partition: partition, isMissing: isMissing, parseLabel: parseLabel, bigUrl: bigUrl, pickChoice: pickChoice, pickNotice: pickNotice, pickRestore: pickRestore, decide: decide, zoomView: zoomView };
    return;
  }

  // onPageStarted может выполнить скрипт ещё в прошлом документе (форма входа Google)
  if (location.hostname !== 'photos.google.com') return;
  if (window.__gsLoaded) return; window.__gsLoaded = true;
  // главный фрейм живёт только на сетке
  if (location.pathname.indexOf('/photo/') !== -1 || location.pathname.indexOf('/trash') !== -1) { location.replace('/'); return; }

  var pol;
  try { pol = trustedTypes.createPolicy('gs-swipe', { createHTML: function (h) { return h; } }); }
  catch (e) { pol = { createHTML: function (h) { return h; } }; }
  // язык интерфейса задаёт MainActivity; с Google всё равно говорим по-русски (hl=ru)
  var LANG = window.__gsLang || (/^ru/i.test(navigator.language) ? 'ru' : 'en');
  function L(ru, en) { return LANG === 'ru' ? ru : en; }
  var REDUCE = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // ===== хранилище и лог =====
  function load(key, def) { try { return JSON.parse(localStorage.getItem(key)) || def; } catch (e) { return def; } }
  function put(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { pushLog('ERR', 'save ' + key + ': ' + e.name); } }
  function get(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function set(key, val) { try { localStorage.setItem(key, val); } catch (e) {} }

  var logs = load('gs_log_v1', []), logTimer = 0;
  // сетевые строки старых версий содержат адреса с токенами — в журнале им не место
  logs = Array.isArray(logs) ? logs.filter(function (l) { return !/\[NET\]/.test(l); }) : [];
  function pushLog(tag, msg) {
    logs.push(new Date().toISOString().slice(11, 23) + ' [' + tag + '] ' + String(msg).replace(/https?:\S+/g, 'url'));
    if (logs.length > 300) logs.splice(0, logs.length - 300);
    if (!logTimer) logTimer = setTimeout(flushLog, 1000);
  }
  function flushLog() {
    clearTimeout(logTimer); logTimer = 0;
    try { localStorage.setItem('gs_log_v1', JSON.stringify(logs)); } catch (e) {}
  }
  window.addEventListener('error', function (e) {
    if (/gstatic|\/_\/|\.js(\?|$)/.test(e.filename || '')) return; // скрипты самого Google
    pushLog('ERR', (e.message || '?') + ' :' + (e.lineno || '?'));
  });

  ['gs_rpc_capture', 'gs_resp_capture', 'gs_full_capture', 'gs_media_map', 'gs_log_target', 'gs_purge_fake', 'gs_hint_done']
    .forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });

  var store = load('gphoto_swipe_v1', {});
  store.kept = store.kept || {}; store.done = store.done || {};
  var pending = load('gs_pending', []).filter(function (x) { return x && x.id && !store.done[x.id]; });
  var queue = load('gphoto_q_v1', []);
  // отложенное из другого аккаунта: ждёт, пока в него войдут
  var other = load('gs_other', []).filter(function (x) { return x && x.id && !store.done[x.id] && !store.kept[x.id]; });
  // миграция старого списка id «на удаление»
  load('gs_pending_chain', []).forEach(function (id) {
    if (store.done[id] || store.kept[id] || pending.some(function (p) { return p.id === id; })) return;
    var item = queue.find(function (q) { return q && q.id === id; }) || { id: id, thumb: '', video: false };
    pending.push(Object.assign({}, item, { tries: 0 }));
  });
  var seen = {};
  pending.forEach(function (p) { seen[p.id] = 1; });
  queue = queue.filter(function (q) {
    if (!q || !q.id || seen[q.id] || store.done[q.id] || store.kept[q.id]) return false;
    return (seen[q.id] = 1);
  });
  function saveStore() { put('gphoto_swipe_v1', store); }
  function savePending() { put('gs_pending', pending); }
  function saveQueue() { put('gphoto_q_v1', queue); }
  function saveOther() { put('gs_other', other); }
  savePending();
  // «В корзину» из оставленных прервали между двумя записями: очередь на удаление главнее
  if (pending.filter(function (p) { return store.kept[p.id]; }).map(function (p) { delete store.kept[p.id]; }).length) saveStore();
  // старый список удаляем только после того, как новый точно записан
  if (get('gs_pending') === JSON.stringify(pending)) { try { localStorage.removeItem('gs_pending_chain'); localStorage.removeItem('gs_cur'); } catch (e) {} }
  saveQueue();

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  // ===== аккаунт =====
  // null — ещё не знаем (удаление и скан ждут), '' — так и не узнали, списки не делим
  var ME = null;
  // скрипт запускается на onPageStarted — данных страницы может ещё не быть
  async function whoAmI() {
    for (var i = 0; i < 100; i++) {
      var data = window.WIZ_global_data, id = data && data.S06Grb;
      if (/^\d+$/.test(id)) return String(id);
      await sleep(100);
    }
    return '';
  }
  function asideNotice() {
    if (sessionStorage.getItem('gs_aside')) return;
    sessionStorage.setItem('gs_aside', '1');
    toast(L('Фото из другого аккаунта отложены: они вернутся, когда вы войдёте в него', 'Photos from another account are set aside: they’ll return when you sign in to it'));
  }
  function account() {
    var last = get('gs_me');
    if (last && last !== ME) set('gs_scan_y', 0);
    set('gs_me', ME);
    var r = partition(pending, queue, other, ME);
    var moved = r.other.some(function (x) { return other.indexOf(x) === -1; });
    // сначала пишем туда, куда переносим: обрыв между записями ничего не теряет, повторы уберёт следующий разбор
    put('gs_other', other.concat(r.other));
    pending = r.pending; queue = r.queue; savePending(); saveQueue();
    other = r.other; saveOther();
    if (moved) asideNotice();
  }

  // ===== картинки и даты оставленных =====
  // IndexedDB, а не localStorage: квота не должна угрожать прогрессу. Сбой не смертелен, свайпы его не ждут
  var idb = null;
  function keptTx(mode, fn) {
    idb = idb || new Promise(function (ok, no) {
      var r = indexedDB.open('gs-swipe', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('kept', { keyPath: 'id' }); };
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { no(r.error); };
    });
    return idb.then(function (db) {
      return new Promise(function (ok, no) {
        var tx = db.transaction('kept', mode), out = fn(tx.objectStore('kept'));
        tx.oncomplete = function () { ok(out); };
        tx.onabort = function () { no(tx.error); };
      });
    }).catch(function (e) { pushLog('ERR', 'idb: ' + (e && e.name || e)); });
  }
  function saveKept(item, t) {
    keptTx('readwrite', function (s) { s.put({ id: item.id, thumb: item.thumb || '', label: item.label || '', video: !!item.video, t: t }); });
  }

  // ===== воркер удаления =====
  var working = false, stopped = false, signedOut = false;
  var AUTH = 'auth';

  function makeFrame(path) {
    var f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;left:-9999px;top:0;width:390px;height:640px;';
    f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
    f.src = path;
    document.documentElement.appendChild(f); // не в body: Google может перерисовать его детей
    return f;
  }
  async function withFrame(id, fn, kind) {
    var f = makeFrame('/' + (kind || 'photo') + '/' + id + '?hl=ru'); // hl=ru — детерминированные подписи кнопок
    try { return await fn(f); } finally { f.remove(); }
  }
  function look(f) {
    try { var d = f.contentDocument; return d ? { w: f.contentWindow, d: d, path: f.contentWindow.location.pathname } : null; }
    catch (e) { return null; }
  }
  // опрос фрейма раз в 100 мс; недоступный 2 с подряд фрейм = ушли на accounts.google.com
  async function watch(f, ms, fn) {
    var end = Date.now() + ms, bad = 0;
    while (Date.now() < end) {
      var s = look(f);
      if (!s) { if (++bad >= 20 && navigator.onLine) throw AUTH; }
      else {
        bad = 0;
        var v = s.d.body && fn(s);
        if (v) return v;
      }
      await sleep(100);
    }
    return null;
  }
  function at(path, kind, id) { return (path + '/').indexOf('/' + kind + '/' + id + '/') !== -1; }
  function visible(el) { return el.offsetWidth > 0 && el.ownerDocument.defaultView.getComputedStyle(el).visibility !== 'hidden'; }
  function all(root, sel) { return Array.prototype.filter.call(root.querySelectorAll(sel), visible); }
  function missing(d) {
    return /не\s+найден/i.test(d.body.textContent) && Array.prototype.some.call(d.body.querySelectorAll('*'), function (el) {
      return !el.firstElementChild && el.tagName !== 'TEXTAREA' && isMissing(el.textContent) && visible(el);
    });
  }
  function popup(d) {
    var boxes = all(d, '[role=dialog],[role=alertdialog],[role=menu]');
    for (var i = 0; i < boxes.length; i++) {
      var isMenu = boxes[i].getAttribute('role') === 'menu';
      var els = all(boxes[i], isMenu ? '[role^=menuitem]' : 'button,[role=button]').filter(function (b) { return b.textContent.trim(); });
      if (els.length) return { isMenu: isMenu, els: els, text: boxes[i].textContent };
    }
    return null;
  }
  // .click() Google игнорирует — нужна полная цепочка событий из окна фрейма.
  // Перед КАЖДЫМ тапом проверяем id: после удаления просмотрщик сам листает на следующее фото.
  function tap(f, el, id, kind) {
    var s = look(f);
    if (!s || !at(s.path, kind || 'photo', id) || !el.isConnected) return false;
    var r = el.getBoundingClientRect(), w = s.w;
    var o = { bubbles: true, cancelable: true, composed: true, view: w, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0, detail: 1 };
    [['PointerEvent', 'pointerdown'], ['MouseEvent', 'mousedown'], ['PointerEvent', 'pointerup'], ['MouseEvent', 'mouseup'], ['MouseEvent', 'click']]
      .forEach(function (ev) { el.dispatchEvent(new w[ev[0]](ev[1], o)); });
    return true;
  }
  function trashRpc(w, id) {
    return w.performance.getEntriesByType('resource').some(function (e) {
      if (e.name.indexOf('rpcids=XwAOJf') === -1 || e.responseStatus !== 200) return false;
      var sp = e.name.match(/source-path=([^&]*)/);
      return !!sp && decodeURIComponent(sp[1]).indexOf(id) !== -1;
    });
  }
  async function deleteOne(id) {
    var t0 = Date.now(), tapped = false;
    function step(m) { pushLog('DEL', id.slice(0, 10) + ' ' + m + ' +' + (Date.now() - t0) + 'ms'); }
    var ok = await withFrame(id, async function (f) {
      function button(s) { return all(s.d, 'button[aria-label="В корзину"]')[0]; }
      var state = await watch(f, 15000, function (s) {
        if (at(s.path, 'trash', id)) return 'trashed';
        if (missing(s.d)) return 'missing';
        if (at(s.path, 'photo', id) && button(s)) return 'ready';
      });
      step(state || 'no button');
      if (state !== 'ready') return state === 'missing' ? state : state === 'trashed';
      look(f).w.performance.setResourceTimingBufferSize(3000);
      var p = null;
      // повторный тап закрыл бы открытый попап, поэтому только когда его не видно
      for (var i = 0; i < 5 && !p; i++) {
        var s = look(f), b = s && button(s);
        if (!b || !tap(f, b, id)) break;
        tapped = true;
        // уведомление «не найдено» приходит позже самой кнопки
        p = await watch(f, 1500, function (s) { return popup(s.d) || (missing(s.d) && 'missing'); });
      }
      if (p === 'missing') return p;
      if (!p) { step('no popup'); return false; }
      function texts(p) { return p.els.map(function (e) { return e.textContent.trim(); }); }
      function trashed(s) {
        return trashRpc(s.w, id) && (s.path.indexOf(id) === -1 || /перемещен[оаы]? в корзину/i.test(s.d.body.innerText));
      }
      var k = p.isMenu ? -1 : pickNotice(p.text, texts(p));
      if (k >= 0 && tap(f, p.els[k], id)) {
        step('notice');
        // после «ОК» Google либо удаляет сразу, либо показывает обычное подтверждение; само уведомление закрывается не мгновенно
        p = await watch(f, 6000, function (s) {
          if (trashed(s)) return 'trashed';
          var q = popup(s.d);
          if (q && pickNotice(q.text, texts(q)) < 0) return q;
        });
        if (p === 'trashed') return true;
        if (!p) return false;
      }
      var n = pickChoice(p.isMenu, texts(p));
      if (n < 0 || !tap(f, p.els[n], id)) { step(('no choice: ' + texts(p).join(' | ')).slice(0, 120)); return false; }
      step(p.isMenu ? 'menu' : 'dialog');
      return !!(await watch(f, 6000, trashed));
    });
    if (!ok && tapped) {
      // сигналов нет: удалённое фото Google сам перекидывает с /photo/ на /trash/
      ok = !!(await withFrame(id, function (f) { return watch(f, 8000, function (s) { return at(s.path, 'trash', id); }); }));
      step('verify ' + ok);
    }
    step(ok === 'missing' ? ok : ok ? 'OK' : 'FAIL');
    return ok;
  }
  async function worker() {
    if (working || stopped || ME === null) return;
    working = true;
    try {
      while (pending.length && !stopped) {
        while (!navigator.onLine || document.hidden) await sleep(1000);
        var item = pending[0], ok = false;
        try { ok = await deleteOne(item.id); }
        catch (e) {
          if (e === AUTH) {
            stopped = true; pushLog('DEL', 'сессия истекла');
            if (!sessionStorage.getItem('gs_reloaded')) { sessionStorage.setItem('gs_reloaded', '1'); flushLog(); location.reload(); }
            else {
              signedOut = true; update();
              toast(L('Google просит войти заново. Удаление остановлено', 'Google asks you to sign in again. Deleting has stopped'));
            }
            break;
          }
          pushLog('ERR', 'worker: ' + (e && e.message || e));
        }
        if (ok === 'missing') {
          if (ME && !item.acc) { // чьё фото, неизвестно: откладываем, а не удаляем по кругу
            item.no = ME; item.del = true; delete item.tries;
            other.push(item); saveOther();
            pending.shift(); savePending();
            asideNotice(); update();
            continue;
          }
          // своё фото, которого уже нет: верим только со второго раза
          ok = !!ME && item.acc === ME && !!item.missed;
          if (ME) item.missed = 1;
        }
        if (ok) {
          sessionStorage.removeItem('gs_reloaded'); // следующему истечению сессии — своя перезагрузка
          store.done[item.id] = 1; saveStore();
          pending.shift(); savePending();
        } else if (!navigator.onLine) {
          continue; // обрыв сети попыткой не считаем
        } else if ((item.tries = (item.tries || 0) + 1) >= 3) {
          delete item.tries;
          queue.push(item); saveQueue();
          pending.shift(); savePending();
          toast(L('Не удалось удалить фото — вернул в очередь', 'Couldn’t delete the photo. It’s back in the queue'));
          sync();
        } else {
          savePending();
          await sleep(3000);
        }
        update();
      }
    } finally { working = false; }
  }

  // ===== восстановление из корзины =====
  async function restoreOne(id) {
    var t0 = Date.now(), tapped = false;
    function step(m) { pushLog('RESTORE', id.slice(0, 10) + ' ' + m + ' +' + (Date.now() - t0) + 'ms'); }
    var ok = await withFrame(id, async function (f) {
      function button(s) {
        var els = all(s.d, 'button[aria-label="Восстановить"]');
        return els[pickRestore(els.map(function (e) { return e.getAttribute('aria-label'); }))];
      }
      var state = await watch(f, 15000, function (s) {
        if (at(s.path, 'photo', id)) return 'restored';
        if (at(s.path, 'trash', id) && button(s)) return 'ready';
      });
      step(state || 'no button');
      if (state !== 'ready') return state === 'restored';
      var s = look(f), b = s && button(s);
      if (s) s.w.performance.setResourceTimingBufferSize(3000);
      if (!b || !tap(f, b, id, 'trash')) { step('no tap'); return false; }
      tapped = true;
      return !!(await watch(f, 6000, function (s) {
        return trashRpc(s.w, id) && (s.path.indexOf(id) === -1 || /восстановлен/i.test(s.d.body.innerText));
      }));
    }, 'trash');
    if (!ok && tapped) {
      ok = !!(await withFrame(id, function (f) {
        // фото из корзины ~1,5 с выглядит обычным, потом Google уводит на /trash/ — ждём, что не уведёт
        var since = 0;
        return watch(f, 14000, function (s) {
          if (!at(s.path, 'photo', id) || !all(s.d, 'button[aria-label="В корзину"]')[0]) since = 0;
          else if (!since) since = Date.now();
          return since && Date.now() - since > 4000;
        });
      }));
      step('verify ' + ok);
    }
    step(ok ? 'OK' : 'FAIL');
    return ok;
  }
  var restoring = [], restored = {}, restoreBusy = false;
  function enqueueRestore(id) {
    if (restored[id] || restoring.indexOf(id) !== -1) return;
    restoring.push(id); markTile(id); restoreWorker();
  }
  async function restoreWorker() {
    if (restoreBusy) return;
    restoreBusy = true;
    try {
      while (restoring.length) {
        while (!navigator.onLine || document.hidden) await sleep(1000);
        var id = restoring[0], ok = false;
        try { ok = await restoreOne(id); }
        catch (e) {
          if (e === AUTH) {
            pushLog('RESTORE', 'сессия истекла');
            restoring.splice(0).forEach(markTile);
            toast(L('Войдите в аккаунт заново', 'Please sign in again'));
            break;
          }
          pushLog('ERR', 'restore: ' + (e && e.message || e));
        }
        restoring.shift();
        if (ok) {
          restored[id] = 1;
          // delete перед записью: порядок ключей — это порядок одобрения
          delete store.done[id]; delete store.kept[id]; store.kept[id] = 1; saveStore();
          var tile = listBox && !listBox.gsKept && listBox.querySelector('[data-id="' + id + '"]');
          if (tile && tile.gsItem.thumb) saveKept(tile.gsItem, Date.now());
          // после трёх неудач удаления фото могло вернуться в очередь, хотя уже лежало в корзине
          var i = queue.findIndex(function (q) { return q.id === id; });
          if (i !== -1) { queue.splice(i, 1); saveQueue(); sync(); }
        }
        markTile(id);
        toast(ok ? L('Фото возвращено', 'Photo restored') : L('Не удалось вернуть фото', 'Couldn’t restore the photo'));
      }
    } finally { restoreBusy = false; }
  }

  // ===== скан сетки =====
  var scanning = false, found = 0, rewind = false;
  function findScroller(doc) {
    var best = null, d = doc || document;
    d.querySelectorAll('*').forEach(function (el) {
      if (el.scrollHeight - el.clientHeight > 150 && (!best || el.scrollHeight > best.scrollHeight) &&
        !app.contains(el) && /auto|scroll/.test(d.defaultView.getComputedStyle(el).overflowY)) best = el;
    });
    return best;
  }
  function thumbOf(a) {
    var c = a.querySelector('[data-latest-bg]');
    if (c && c.getAttribute('data-latest-bg')) return c.getAttribute('data-latest-bg');
    var els = [c || a].concat(Array.from(a.querySelectorAll('*')));
    for (var i = 0; i < els.length; i++) {
      var m = getComputedStyle(els[i]).backgroundImage.match(/url\(["']?(.*?)["']?\)/);
      if (m) return m[1];
    }
    return '';
  }
  function collect() {
    var byId = new Map(queue.map(function (q) { return [q.id, q]; }));
    pending.forEach(function (p) { byId.set(p.id, null); });
    var aside = new Map(other.map(function (x) { return [x.id, x]; }));
    var changed = false, back = false;
    document.querySelectorAll('a[href*="/photo/"]').forEach(function (a) {
      var m = a.getAttribute('href').match(/\/photo\/([A-Za-z0-9_-]+)/);
      if (!m || store.done[m[1]] || store.kept[m[1]]) return;
      var id = m[1], item = byId.get(id), held = aside.get(id);
      // отложенное нашлось в этой сетке — значит, оно из этого аккаунта
      if (held) { if (ME) { held.acc = ME; back = true; } return; }
      if (item === null) return;
      var label = a.getAttribute('aria-label') || '', thumb = thumbOf(a);
      if (!item) {
        item = { id: id, thumb: thumb, video: false, acc: ME };
        queue.push(item); byId.set(id, item); found++; changed = true;
      }
      if (ME && !item.acc) { item.acc = ME; changed = true; }
      if (thumb && item.thumb !== thumb) { item.thumb = thumb; changed = true; }
      if (label && item.label !== label) { item.label = label; item.video = parseLabel(label).video; changed = true; }
    });
    if (back) { account(); worker(); }
    return changed;
  }
  async function scan() {
    if (scanning || ME === null) return;
    scanning = true; found = 0; update();
    var dirty = false, saved = Date.now();
    pushLog('SCAN', 'start y=' + get('gs_scan_y'));
    try {
      var el = null;
      for (var i = 0; i < 30 && !(el = findScroller()); i++) await sleep(500);
      if (!el) { collect(); pushLog('SCAN', 'нет прокрутки'); return; }
      var y = Math.max(0, (+get('gs_scan_y') || 0) - 2 * el.clientHeight);
      if (el.scrollHeight - el.clientHeight < y) await sleep(1500);
      el.scrollTop = y;
      var still = 0, wait = 0;
      while (!stopped) {
        await sleep(350);
        if (document.hidden || viewer) continue;
        if (!el.isConnected && !(el = findScroller())) break;
        if (rewind) { rewind = false; el.scrollTop = 0; found = 0; still = 0; continue; }
        dirty = collect() || dirty;
        if (dirty && Date.now() - saved > 1000) { saveQueue(); dirty = false; saved = Date.now(); }
        sync(); update();
        set('gs_scan_y', Math.round(el.scrollTop));
        if (found >= 300) break;
        // Google дорисовывает миниатюры с опозданием: уйдём рано — карточка останется без картинки
        if (wait < 5 && queue.some(function (q) { return !q.thumb && document.querySelector('a[href*="/photo/' + q.id + '"]'); })) { wait++; continue; }
        wait = 0;
        var before = el.scrollTop;
        el.scrollTop += el.clientHeight * 0.9;
        if (el.scrollTop > before) still = 0;
        else if (++still >= 6) { set('gs_scan_y', 'end'); break; }
      }
    } catch (e) {
      pushLog('ERR', 'scan: ' + e.message);
    } finally {
      scanning = false; rewind = false;
      saveQueue(); sync(); update();
      pushLog('SCAN', 'end new=' + found + ' queue=' + queue.length + ' y=' + get('gs_scan_y'));
      heal();
    }
  }
  function maybeScan() { if (queue.length < 30 && get('gs_scan_y') !== 'end') scan(); }
  function rescan() { set('gs_scan_y', 0); if (scanning) rewind = true; else scan(); }

  // ===== добор миниатюр =====
  // свежие миниатюра и подпись по id; null — не нашлись
  function fetchInfo(id) {
    return withFrame(id, function (f) {
      return watch(f, 12000, function (s) {
        if (!at(s.path, 'photo', id)) return;
        // только внутри блока с этим id: соседние фото подгружены тут же, чужая картинка = удалят не то
        var img = Array.from(s.d.querySelectorAll('[data-media-key="' + id + '"] img[aria-label],[data-item-id="' + id + '"] img[aria-label]'))
          .find(function (i) { return i.src.indexOf('/pw/') !== -1; });
        return img && { thumb: img.src, label: img.getAttribute('aria-label') };
      });
    });
  }
  var healing = false, healed = {};
  async function heal() {
    if (healing) return;
    healing = true;
    try {
      var item;
      while (!stopped && (item = queue.find(function (q) { return !q.thumb && !healed[q.id]; }))) {
        while (!navigator.onLine || document.hidden) await sleep(1000);
        var id = item.id, got = null;
        healed[id] = 1;
        try {
          got = await fetchInfo(id);
        } catch (e) {
          if (e === AUTH) break;
          pushLog('ERR', 'heal: ' + (e && e.message || e));
        }
        if (got && queue.indexOf(item) !== -1 && !item.thumb) {
          item.thumb = got.thumb;
          if (!item.label) item.label = got.label;
          item.video = parseLabel(item.label).video;
          saveQueue(); sync();
        }
        pushLog('THUMB', id.slice(0, 10) + (got ? ' ok' : ' нет'));
      }
    } finally { healing = false; }
  }

  // ===== интерфейс =====
  function icon(d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>'; }
  var I_TRASH = icon('M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3');
  var I_CHECK = icon('M5 12.5l4.5 4.5L19 7.5');
  var I_DOTS = icon('M12 5h.01M12 12h.01M12 19h.01');
  var I_X = icon('M6 6l12 12M18 6L6 18');
  var I_PLAY = icon('M8 5l11 7-11 7z');
  var I_UNDO = icon('M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11');

  var CSS = [
    ':where(#gs-app,#gs-app *){box-sizing:border-box;margin:0;padding:0}',
    '#gs-app{position:fixed;inset:0;z-index:99990;background:#0d0f12;color:#e6e8eb;font:15px/1.4 system-ui,Roboto,sans-serif;text-align:left;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}',
    '#gs-app [hidden]{display:none!important}',
    '#gs-app img{-webkit-user-drag:none;pointer-events:none}',
    '#gs-app button{font:inherit;color:inherit;border:0;background:none;cursor:pointer}',
    '#gs-app button:active{transform:scale(.96)}',
    '#gs-app button:disabled{opacity:.35}',
    '#gs-app :focus-visible{outline:2px solid #2f6feb;outline-offset:2px}',
    '#gs-app .gs-layer:focus{outline:none}',
    '#gs-app svg{width:24px;height:24px;flex:none}',
    '.gs-main{display:flex;flex-direction:column;height:100%}',
    '.gs-head{height:56px;flex:none;display:flex;align-items:center;justify-content:space-between;padding:0 8px 0 16px;font-variant-numeric:tabular-nums}',
    '.gs-count{font-size:17px;font-weight:600}',
    '.gs-sub,.gs-muted{color:#9aa3af;font-size:12px}',
    '#gs-app .gs-ibtn{width:44px;height:44px;border-radius:22px;display:flex;align-items:center;justify-content:center;flex:none}',
    '.gs-upd{flex:none;display:flex;align-items:center;gap:8px;margin:0 16px 8px;padding:4px 4px 4px 16px;border-radius:28px;background:#16181c;border:1px solid #23272e}',
    '.gs-upd span{flex:1;min-width:0}',
    '#gs-app .gs-upd .gs-btn{min-height:44px;padding:0 16px}',
    '.gs-stage{flex:1;position:relative;margin:0 16px;min-height:0;touch-action:none}',
    '.gs-card{position:absolute;inset:0;border-radius:24px;overflow:hidden;background:#16181c;border:1px solid #23272e;touch-action:none}',
    '.gs-top{z-index:2}',
    '.gs-under{z-index:1;transform:scale(.95);filter:brightness(.65)}',
    '.gs-back .gs-card{transition:transform .22s ease,opacity .22s ease,filter .22s ease}',
    '.gs-pic,.gs-pic img,.gs-tint{position:absolute;inset:0;width:100%;height:100%}',
    '.gs-blur{object-fit:cover;filter:blur(24px) brightness(.45);transform:scale(1.15)}',
    '.gs-photo{object-fit:contain}',
    '.gs-nopic{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px;color:#9aa3af}',
    '.gs-cap{position:absolute;left:0;right:0;bottom:0;display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:40px 16px 14px;background:linear-gradient(transparent,rgba(13,15,18,.9))}',
    '.gs-chip{display:flex;align-items:center;gap:4px;padding:3px 10px;border-radius:12px;background:rgba(13,15,18,.8);font-size:12px}',
    '#gs-app .gs-chip svg{width:12px;height:12px}',
    '.gs-play{position:absolute;left:50%;top:50%;width:64px;height:64px;margin:-32px 0 0 -32px;border-radius:50%;background:rgba(13,15,18,.6);color:#fff;display:flex;align-items:center;justify-content:center;pointer-events:none}',
    '#gs-app .gs-play svg{width:28px;height:28px;fill:currentColor}',
    '.gs-tint{opacity:0;pointer-events:none}',
    '.gs-stamp{position:absolute;top:24px;padding:6px 14px;border:3px solid;border-radius:10px;background:rgba(13,15,18,.8);font-size:22px;font-weight:700;opacity:0;pointer-events:none}',
    '.gs-del{right:18px;color:#ff5c5c;transform:rotate(10deg)}',
    '.gs-keep{left:18px;color:#34d399;transform:rotate(-10deg)}',
    '.gs-state{position:absolute;inset:0;display:flex;flex-direction:column;gap:16px;align-items:center;justify-content:center;text-align:center}',
    '.gs-spin{width:32px;height:32px;border-radius:50%;border:3px solid #23272e;border-top-color:#2f6feb;animation:gs-spin .8s linear infinite}',
    '@keyframes gs-spin{to{transform:rotate(360deg)}}',
    '#gs-app .gs-btn{min-height:48px;padding:0 24px;border-radius:24px;background:#16181c;border:1px solid #23272e;display:flex;align-items:center;justify-content:center;gap:8px}',
    '#gs-app .gs-primary{background:#2f6feb;border-color:#2f6feb;color:#fff}',
    '.gs-actions{flex:none;display:flex;justify-content:center;gap:56px;padding:14px 0 16px}',
    '.gs-act{display:flex;flex-direction:column;align-items:center;gap:6px}',
    '#gs-app .gs-round{width:68px;height:68px;border-radius:50%;background:#16181c;border:1px solid #23272e;display:flex;align-items:center;justify-content:center}',
    '#gs-app .gs-round svg{width:28px;height:28px}',
    '.gs-toast{position:absolute;z-index:20;left:16px;right:16px;bottom:128px;padding:12px 16px;border-radius:12px;background:#16181c;border:1px solid #23272e;text-align:center}',
    '.gs-layer{position:absolute;inset:0}',
    '.gs-trash{z-index:5;background:#0d0f12;display:flex;flex-direction:column}',
    '.gs-tscroll{flex:1;min-height:0;overflow:auto;padding:6px}',
    '.gs-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}',
    '.gs-tile{position:relative;aspect-ratio:1;border-radius:12px;overflow:hidden;background:#16181c}',
    '#gs-app .gs-open{position:absolute;inset:0;width:100%;height:100%}',
    '.gs-open img:not([src]){visibility:hidden}',
    '.gs-open img{width:100%;height:100%;object-fit:cover}',
    '.gs-open span{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}',
    '.gs-open img[src]~span{display:none}',
    '#gs-app .gs-mark{position:absolute;left:6px;top:6px;width:16px;height:16px;fill:#fff;color:#fff;filter:drop-shadow(0 0 3px #000)}',
    '#gs-app .gs-undo{position:absolute;right:4px;bottom:4px;width:44px;height:44px;border-radius:50%;background:rgba(13,15,18,.7);color:#fff;display:flex;align-items:center;justify-content:center}',
    '.gs-tile .gs-spin{display:none;position:absolute;left:calc(50% - 16px);top:calc(50% - 16px)}',
    '.gs-busy .gs-spin{display:block}',
    '.gs-tstate{display:flex;flex-direction:column;align-items:center;gap:16px;padding:24px;text-align:center}',
    '.gs-view{z-index:5;background:#000;overflow:hidden}',
    '.gs-zoom{position:absolute;inset:0;touch-action:none}',
    '.gs-zoom img,.gs-view video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}',
    '.gs-view .gs-spin{position:absolute;left:calc(50% - 16px);top:calc(50% - 16px);pointer-events:none;border-top-color:#fff;background:rgba(13,15,18,.6);box-shadow:0 0 0 14px rgba(13,15,18,.6)}',
    '.gs-view .gs-nopic{pointer-events:none}',
    '#gs-app .gs-x{position:absolute;top:8px;right:8px;background:rgba(0,0,0,.55);color:#fff}',
    '#gs-app .gs-unrestore{position:absolute;top:8px;left:8px;min-height:44px;background:rgba(0,0,0,.55);color:#fff}',
    '.gs-sheetwrap{z-index:6;background:rgba(0,0,0,.6);display:flex;flex-direction:column;justify-content:flex-end}',
    '.gs-sheet{background:#16181c;border-top:1px solid #23272e;border-radius:24px 24px 0 0;padding:8px 8px 16px;max-height:100%;overflow:auto}',
    '#gs-app .gs-item{display:block;width:100%;min-height:52px;padding:0 16px;text-align:left;border-bottom:1px solid #23272e}',
    '.gs-sheet .gs-muted{padding:12px 16px 0}',
    '.gs-sheet p.gs-ask{padding:16px}',
    '.gs-row{display:flex;gap:12px;justify-content:flex-end;padding:0 8px}',
    '#gs-app .gs-red{color:#ff5c5c}',
    '#gs-app .gs-green{color:#34d399}',
    '.gs-log{z-index:7;background:#0d0f12;display:flex;flex-direction:column}',
    '.gs-loghead{display:flex;align-items:center;gap:8px;padding:6px 8px 6px 16px;border-bottom:1px solid #23272e}',
    '.gs-loghead h2{flex:1;font-size:17px}',
    '.gs-loghead h2 .gs-muted{font-weight:400}',
    '.gs-log pre{flex:1;overflow:auto;padding:12px 16px;font:11px/1.5 ui-monospace,monospace;white-space:pre-wrap;word-break:break-all;user-select:text;-webkit-user-select:text}',
    '.gs-onb{z-index:8;background:#0d0f12;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;padding:32px;text-align:center}',
    '.gs-onb h1{font-size:26px}',
    '@media (prefers-reduced-motion:reduce){.gs-back .gs-card{transition:opacity .22s}.gs-under{transform:none}}'
  ].join('\n');

  var CARD = '<div class="gs-card" tabindex="0" role="button" aria-label="' + L('Открыть на весь экран', 'Open full screen') + '"><div class="gs-pic"></div>' +
    '<div class="gs-nopic" hidden>' + L('Превью недоступно', 'Preview unavailable') + '</div>' +
    '<div class="gs-play" hidden>' + I_PLAY + '</div>' +
    '<div class="gs-cap"><span class="gs-date"></span><span class="gs-chip gs-video">' + I_PLAY + L('Видео', 'Video') + '</span><span class="gs-chip gs-series"></span></div>' +
    '<div class="gs-tint"></div><div class="gs-stamp gs-del">' + L('УДАЛИТЬ', 'DELETE') + '</div><div class="gs-stamp gs-keep">' + L('ОСТАВИТЬ', 'KEEP') + '</div></div>';
  function roundBtn(act, cls, ic, text) {
    return '<div class="gs-act"><button class="gs-round ' + cls + '" data-act="' + act + '" aria-label="' + text + '">' + ic + '</button><span class="gs-muted">' + text + '</span></div>';
  }
  var APP = '<div class="gs-main"><header class="gs-head"><div aria-live="polite"><div class="gs-count" id="gs-count"></div><div class="gs-sub" id="gs-sub"></div></div>' +
    '<button class="gs-ibtn" data-act="menu" aria-label="' + L('Меню', 'Menu') + '">' + I_DOTS + '</button></header>' +
    '<div class="gs-upd" id="gs-upd" role="status" hidden><span></span><button class="gs-btn gs-primary" data-act="update">' + L('Обновить', 'Update') + '</button>' +
    '<button class="gs-ibtn" data-act="updclose" aria-label="' + L('Закрыть', 'Close') + '">' + I_X + '</button></div>' +
    '<div class="gs-stage" id="gs-stage">' + CARD + CARD +
    '<div class="gs-state" id="gs-state" aria-live="polite" hidden><div class="gs-spin"></div><div id="gs-statetext"></div><button class="gs-btn gs-primary" data-act="rescan">' + L('Найти новые фото', 'Find new photos') + '</button></div></div>' +
    '<div class="gs-actions">' + roundBtn('left', 'gs-red', I_TRASH, L('Удалить', 'Delete')) + roundBtn('right', 'gs-green', I_CHECK, L('Оставить', 'Keep')) + '</div></div>' +
    '<div class="gs-toast" id="gs-toast" role="status" hidden></div>';

  // о скачанном и проверенном обновлении сообщает MainActivity — иногда раньше, чем построен интерфейс
  var newVer = '';
  function updateBar() {
    var bar = app && q('#gs-upd');
    if (!bar || !newVer || sessionStorage.getItem('gs_upd_closed')) return;
    var text = L('Доступна версия ', 'Update available: ') + newVer;
    if (bar.firstChild.textContent !== text) bar.firstChild.textContent = text; // иначе читалка повторяла бы при каждом вызове
    bar.hidden = false;
  }
  window.__gsUpdate = function (v) { if (/^[0-9.]+$/.test(v)) { newVer = v; updateBar(); } };

  var app, main, stage, topCard, underCard, viewer = null, sheet = null, logBox = null, listBox = null, onb = null, toastTimer = 0, busy = false, drag = null;
  function q(sel) { return app.querySelector(sel); }
  function node(cls, html) {
    var d = document.createElement('div');
    d.className = cls;
    d.innerHTML = pol.createHTML(html);
    return d;
  }
  function toast(text) {
    var t = q('#gs-toast');
    t.textContent = text; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, 3000);
  }
  function update() {
    q('#gs-count').textContent = queue.length + L(' в очереди', ' left');
    var collecting = scanning || ME === null;
    q('#gs-sub').textContent = [signedOut ? L('Удаление остановлено: войдите заново', 'Deleting stopped: sign in again') : '', scanning ? L('Собираю… ', 'Collecting… ') + found : '', pending.length ? L('Удаляется ', 'Deleting ') + pending.length : ''].filter(Boolean).join(' · ');
    var st = q('#gs-state');
    st.hidden = queue.length > 0 || !!topCard.gsItem;
    st.querySelector('.gs-spin').hidden = !collecting;
    st.querySelector('button').hidden = collecting;
    q('#gs-statetext').textContent = collecting ? L('Собираю фото…', 'Collecting photos…') : get('gs_scan_y') === 'end' ? L('Всё разобрано', 'All sorted') : L('Фото не найдены', 'No photos found');
    app.querySelectorAll('.gs-round').forEach(function (b) { b.disabled = !topCard.gsItem; });
    trashHint();
  }

  // ===== карточки =====
  function fill(card, item) {
    card.hidden = !item;
    if (item) {
      var info = parseLabel(item.label);
      card.querySelector('.gs-date').textContent = info.date;
      var video = item.video || info.video;
      card.querySelector('.gs-video').hidden = !video;
      card.querySelector('.gs-play').hidden = !(video && item.thumb);
      var series = card.querySelector('.gs-series');
      series.hidden = !info.stack; series.textContent = L('Серия · ', 'Stack · ') + info.stack;
    }
    if (card.gsItem === item && (!item || card.gsThumb || !item.thumb)) return;
    card.gsItem = item; card.gsThumb = item && item.thumb;
    // новые <img>, а не смена src: иначе до декодирования видна картинка предыдущего фото
    var pic = card.querySelector('.gs-pic'), none = card.querySelector('.gs-nopic');
    pic.textContent = '';
    none.hidden = !item || !!item.thumb;
    if (!item || !item.thumb) return;
    var back = new Image(), img = new Image(), big = new Image();
    back.className = 'gs-blur'; img.className = 'gs-photo'; back.alt = img.alt = '';
    back.onerror = function () { back.hidden = true; };
    img.onerror = function () { img.hidden = true; none.hidden = false; };
    back.src = img.src = item.thumb;
    pic.append(back, img);
    big.onload = function () {
      if (card.gsItem !== item || img.parentNode !== pic) return;
      img.src = big.src; img.hidden = false; none.hidden = true;
    };
    big.src = bigUrl(item.thumb);
  }
  function pick(except) {
    var list = queue.filter(function (q) { return q !== except; });
    var ready = list.filter(function (q) { return q.thumb; });
    if (ready.length) list = ready;
    return list[Math.random() * list.length | 0] || null;
  }
  function sync() {
    if (busy) return;
    if (!topCard.gsItem || queue.indexOf(topCard.gsItem) === -1) {
      if (underCard.gsItem && queue.indexOf(underCard.gsItem) !== -1) swap();
      else fill(topCard, pick(null));
    } else fill(topCard, topCard.gsItem); // подпись могла прийти со сканом
    var u = underCard.gsItem;
    fill(underCard, u && u !== topCard.gsItem && queue.indexOf(u) !== -1 ? u : pick(topCard.gsItem));
    update();
  }
  function swap() {
    var gone = topCard;
    topCard = underCard; underCard = gone;
    topCard.className = 'gs-card gs-top'; underCard.className = 'gs-card gs-under';
    reset();
    underCard.gsItem = undefined;
    fill(underCard, pick(topCard.gsItem));
  }
  function reset() {
    [topCard, underCard].forEach(function (c) {
      c.style.cssText = '';
      c.querySelectorAll('.gs-stamp,.gs-tint').forEach(function (e) { e.style.cssText = ''; });
    });
  }
  function paint(dx, dy) {
    var p = Math.min(1, Math.abs(dx) / Math.min(110, stage.clientWidth * 0.28));
    if (REDUCE) topCard.style.opacity = 1 - p * 0.4;
    else {
      topCard.style.transform = 'translate(' + dx + 'px,' + dy / 3 + 'px) rotate(' + dx / 22 + 'deg)';
      underCard.style.transform = 'scale(' + (0.95 + 0.05 * p) + ')';
    }
    underCard.style.filter = 'brightness(' + (0.65 + 0.35 * p) + ')';
    topCard.querySelector('.gs-del').style.opacity = dx < 0 ? p : 0;
    topCard.querySelector('.gs-keep').style.opacity = dx > 0 ? p : 0;
    var tint = topCard.querySelector('.gs-tint');
    tint.style.background = dx < 0 ? '#ff5c5c' : '#34d399';
    tint.style.opacity = p * 0.25;
  }
  function act(dir) {
    var item = topCard.gsItem;
    if (busy || !item) return;
    busy = true; drag = null;
    stage.classList.add('gs-back');
    paint(dir === 'left' ? -stage.clientWidth * 1.3 : stage.clientWidth * 1.3, 0);
    if (REDUCE) topCard.style.opacity = 0;
    // данные сохраняем до анимации: закрытие приложения не потеряет свайп
    var i = queue.indexOf(item);
    if (i !== -1) queue.splice(i, 1);
    if (dir === 'left') { pending.push(Object.assign({}, item, { tries: 0 })); savePending(); }
    else { store.kept[item.id] = 1; saveStore(); saveKept(item, Date.now()); }
    saveQueue();
    pushLog('SWIPE', dir + ' ' + item.id.slice(0, 10) + ' queue=' + queue.length);
    setTimeout(function () {
      stage.classList.remove('gs-back');
      swap(); busy = false; sync();
      worker(); maybeScan();
    }, 220);
  }
  function springBack() {
    drag = null;
    stage.classList.add('gs-back');
    reset();
    setTimeout(function () { if (!busy) stage.classList.remove('gs-back'); }, 220);
  }
  function openPhoto() {
    var item = topCard.gsItem;
    if (item) openItem(item);
  }
  function gestures() {
    stage.addEventListener('pointerdown', function (e) {
      if (busy || drag || e.button > 0 || !topCard.gsItem || !topCard.contains(e.target)) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, lx: e.clientX, lt: e.timeStamp, vx: 0 };
      stage.classList.remove('gs-back');
      topCard.setPointerCapture(e.pointerId);
    });
    stage.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      if (e.timeStamp > drag.lt) {
        drag.vx = (e.clientX - drag.lx) / (e.timeStamp - drag.lt);
        drag.lx = e.clientX; drag.lt = e.timeStamp;
      }
      paint(e.clientX - drag.x, e.clientY - drag.y);
    });
    stage.addEventListener('pointerup', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      var tap = Math.hypot(dx, dy) < 10 && e.timeStamp - drag.t < 500;
      var dir = decide(dx, dy, e.timeStamp - drag.lt < 100 ? drag.vx : 0, stage.clientWidth);
      if (dir) return act(dir);
      springBack();
      if (tap) openPhoto();
    });
    function cancel(e) { if (drag && e.pointerId === drag.id) springBack(); }
    stage.addEventListener('pointercancel', cancel);
    stage.addEventListener('lostpointercapture', cancel);
    stage.addEventListener('keydown', function (e) { if (e.key === 'Enter') openPhoto(); });
  }

  // ===== слои: просмотрщик, меню, журнал, онбординг =====
  // у просмотрщика фокус на самом слое: программный фокус кнопки рисовал кольцо поверх фото; Tab доходит до кнопки с кольцом
  function show(el) { app.appendChild(el); main.inert = true; if (listBox && el !== listBox) listBox.inert = true; var f = el.hasAttribute('tabindex') ? el : el.querySelector('button'); if (f) f.focus(); }
  function unshow(el) { el.remove(); main.inert = !!(viewer || sheet || logBox || listBox || onb); if (listBox) listBox.inert = !!viewer; }

  function closeViewer() {
    var el = viewer;
    viewer = null;
    if (el.gsClose) el.gsClose();
    unshow(el);
  }
  // from: 'trash' | 'kept' | нет (карточка); fresh — данные уже переполучены, второй раз не пробуем
  function openItem(item, from, fresh) {
    if (viewer) return;
    var video = item.video || parseLabel(item.label).video;
    var el = node('gs-layer gs-view', (video ? '<video playsinline controlslist="nofullscreen nodownload noremoteplayback" disablepictureinpicture></video>' : '<div class="gs-zoom"><img alt=""></div>') +
      '<div class="gs-spin"></div><div class="gs-nopic" hidden></div><button class="gs-ibtn gs-x" data-act="close" aria-label="' + L('Закрыть', 'Close') + '">' + I_X + '</button>' +
      (from === 'trash' ? '<button class="gs-btn gs-unrestore" data-act="restore">' + L('Вернуть из корзины', 'Restore from trash') + '</button>' : '') +
      (from === 'kept' ? '<button class="gs-btn gs-unrestore gs-red" data-act="totrash">' + L('В корзину', 'Move to trash') + '</button>' : ''));
    el.gsItem = item;
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', video ? L('Видео', 'Video') : L('Фото', 'Photo'));
    el.tabIndex = -1;
    viewer = el;
    show(el);
    function done(error) {
      if (error && from === 'kept' && !fresh && navigator.onLine) { fresh = true; return refreshKept(el, item, done); }
      el.querySelector('.gs-spin').hidden = true;
      var msg = el.querySelector('.gs-nopic');
      msg.textContent = error || ''; msg.hidden = !error;
    }
    if (!item.thumb) done(video ? L('Видео не удалось загрузить', 'Couldn’t load the video') : L('Превью недоступно', 'Preview unavailable'));
    else if (video) playVideo(el, item.thumb, done);
    else showPhoto(el, item.thumb, done);
  }
  function playVideo(el, thumb, done) {
    var v = el.querySelector('video'), base = thumb.split('=')[0], list = ['=m22', '=dv'], i = 0, timer = 0;
    function release() { clearTimeout(timer); v.pause(); v.removeAttribute('src'); v.load(); }
    // до первого кадра только постер и спиннер: родная кнопка ▶ под спиннером выглядит так, будто её надо нажать
    function reveal() { v.controls = true; done(); }
    function attempt() {
      v.controls = false;
      el.querySelector('.gs-spin').hidden = false;
      if (i >= list.length) { release(); v.removeAttribute('poster'); return done(L('Видео не удалось загрузить', 'Couldn’t load the video')); }
      timer = setTimeout(function () { fail('timeout'); }, 20000);
      v.src = base + list[i] + '?authuser=0';
      var p = v.play();
      // автозапуск запрещён — отдаём управление; остальные отказы разбирает onerror
      if (p) p.catch(function (e) { if (e.name === 'NotAllowedError') reveal(); });
    }
    function fail(code) {
      clearTimeout(timer);
      pushLog('VIDEO', list[i] + ' err ' + code);
      i++; attempt();
    }
    v.onerror = function () { if (i < list.length) fail(v.error && v.error.code); };
    v.onloadedmetadata = function () { clearTimeout(timer); pushLog('VIDEO', list[i] + ' ok'); };
    v.onplaying = reveal;
    v.oncanplay = function () { if (v.paused) reveal(); };
    function hide() { if (document.hidden) v.pause(); }
    document.addEventListener('visibilitychange', hide);
    el.gsClose = function () {
      v.onerror = v.onloadedmetadata = v.onplaying = v.oncanplay = null;
      document.removeEventListener('visibilitychange', hide);
      release();
    };
    v.poster = bigUrl(thumb);
    attempt();
  }
  function showPhoto(el, thumb, done) {
    var box = el.querySelector('.gs-zoom'), img = box.firstChild, hd = new Image();
    var view = { s: 1, x: 0, y: 0 }, fingers = new Map(), start = null, lastTap = null;
    img.onload = function () { done(); };
    img.onerror = function () {
      if (img.getAttribute('src') !== thumb) img.src = thumb;
      else { img.hidden = true; done(L('Превью недоступно', 'Preview unavailable')); }
    };
    img.src = bigUrl(thumb);
    hd.onload = function () { img.hidden = false; img.src = hd.src; };
    hd.src = thumb.split('=')[0] + '=s4096-k-rw-no?authuser=0';
    function size() {
      var w = box.clientWidth, h = box.clientHeight;
      var k = img.naturalWidth ? Math.min(w / img.naturalWidth, h / img.naturalHeight) : 0;
      return { w: w, h: h, cw: k ? img.naturalWidth * k : w, ch: k ? img.naturalHeight * k : h };
    }
    function fromCenter(x, y) { var r = box.getBoundingClientRect(); return { x: x - r.left - r.width / 2, y: y - r.top - r.height / 2 }; }
    function draw(pull) { img.style.transform = 'translate(' + view.x + 'px,' + (view.y + (pull || 0)) + 'px) scale(' + view.s + ')'; }
    function pair() {
      var p = Array.from(fingers.values());
      return { m: fromCenter((p[0].x + p[1].x) / 2, (p[0].y + p[1].y) / 2), d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1 };
    }
    box.addEventListener('pointerdown', function (e) {
      if (e.button > 0 || fingers.size >= 2) return;
      if (!fingers.size) start = { x: e.clientX, y: e.clientY, t: e.timeStamp, multi: false };
      else { start.multi = true; draw(); }
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      box.setPointerCapture(e.pointerId);
    });
    box.addEventListener('pointermove', function (e) {
      var p = fingers.get(e.pointerId);
      if (!p) return;
      var two = fingers.size === 2, before = two && pair(), dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (two) {
        var now = pair();
        view = zoomView(view, view.s * now.d / before.d, before.m.x, before.m.y, now.m.x - before.m.x, now.m.y - before.m.y, size());
      } else if (view.s > 1) view = zoomView(view, view.s, 0, 0, dx, dy, size());
      draw(!start.multi && view.s === 1 ? Math.max(0, e.clientY - start.y) : 0);
    });
    box.addEventListener('pointerup', function (e) {
      if (!fingers.delete(e.pointerId) || fingers.size) return;
      draw();
      if (start.multi) return;
      var dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (view.s === 1 && dy > 90 && dy > Math.abs(dx)) return closeViewer();
      if (Math.hypot(dx, dy) >= 10 || e.timeStamp - start.t >= 300) { lastTap = null; return; }
      if (lastTap && e.timeStamp - lastTap.t < 300 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40) {
        var c = fromCenter(e.clientX, e.clientY);
        view = zoomView(view, view.s > 1 ? 1 : 2.5, c.x, c.y, 0, 0, size());
        draw(); lastTap = null;
      } else lastTap = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    });
    box.addEventListener('pointercancel', function (e) { if (fingers.delete(e.pointerId)) draw(); });
    el.gsClose = function () { img.onload = img.onerror = hd.onload = null; };
  }

  // ===== списки: корзина и оставленные =====
  function openList(title, kept) {
    var box = node('gs-layer gs-trash', '<div class="gs-loghead"><h2>' + title + '<div class="gs-muted"></div></h2>' +
      '<button class="gs-ibtn" data-act="close" aria-label="' + L('Закрыть', 'Close') + '">' + I_X + '</button></div>' +
      '<div class="gs-tscroll"><div class="gs-grid"></div><div class="gs-tstate" aria-live="polite"><div class="gs-spin"></div><p></p>' +
      '<button class="gs-btn gs-primary" data-act="retry">' + L('Повторить', 'Try again') + '</button></div></div>');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', title);
    box.gsKept = kept;
    listBox = box;
    show(box);
    return box;
  }
  function closeList() { var el = listBox; listBox = null; unshow(el); }
  // корзина — свой экран поверх скрытого iframe со списком Google
  function openTrash() {
    if (listBox) return;
    var box = openList(L('Корзина', 'Trash'));
    trashHint();
    loadTrash(box);
  }
  // оставленные — локальный список, рисуется порциями по мере прокрутки
  function openKept() {
    if (listBox) return;
    var box = openList(L('Оставленные', 'Kept'), true), ids = Object.keys(store.kept).reverse(), shown = 0;
    var view = box.querySelector('.gs-tscroll'), grid = box.querySelector('.gs-grid');
    box.gsMore = function () {
      if (shown >= ids.length || view.scrollHeight - view.scrollTop - view.clientHeight > 2 * view.clientHeight) return;
      var part = ids.slice(shown, shown += 90), tiles = part.map(function (id) {
        var t = makeTile(grid, id, '<span class="gs-muted">' + L('Нет превью', 'No preview') + '</span>', '');
        fillTile(t, {});
        return t;
      });
      keptTx('readonly', function (s) { return part.map(function (id) { return s.get(id); }); }).then(function (got) {
        (got || []).forEach(function (r, i) { if (r.result) fillTile(tiles[i], r.result); });
      });
    };
    view.addEventListener('scroll', box.gsMore);
    box.querySelector('.gs-tstate .gs-spin').hidden = true;
    box.querySelector('.gs-tstate button').hidden = true;
    keptHead();
    box.gsMore();
  }
  function keptHead() {
    var n = Object.keys(store.kept).length;
    listBox.querySelector('h2 .gs-muted').textContent = n + L(' · новые сверху', ' · newest first');
    listBox.querySelector('.gs-tstate p').textContent = n ? '' : L('Пока ничего не оставлено', 'Nothing kept yet');
  }
  async function refreshKept(el, item, done) {
    var got = null;
    try { got = await fetchInfo(item.id); }
    catch (e) { pushLog('ERR', 'kept: ' + (e && e.message || e)); }
    if (got && store.kept[item.id]) {
      var t = listBox && listBox.gsKept && listBox.querySelector('[data-id="' + item.id + '"]');
      var info = { thumb: got.thumb, label: got.label || item.label, video: parseLabel(got.label || item.label).video };
      if (t) fillTile(t, info);
      Object.assign(item, info);
      saveKept(item, item.t || 0);
    }
    if (viewer !== el) return; // закрыли, пока ждали
    if (!got) return done(L('Превью недоступно', 'Preview unavailable'));
    closeViewer(); // заново: фото могло оказаться видео
    openItem(item, 'kept', true);
  }
  function trashKept(item) {
    var id = item.id;
    closeViewer();
    if (!store.kept[id]) return;
    // сначала в очередь на удаление, потом из оставленных: обрыв между записями ничего не теряет
    if (!store.done[id] && !pending.some(function (p) { return p.id === id; })) {
      pending.push({ id: id, thumb: item.thumb, label: item.label, video: item.video, tries: 0 }); savePending();
    }
    delete store.kept[id]; delete restored[id]; saveStore();
    listBox.querySelector('[data-id="' + id + '"]').remove();
    keptHead(); listBox.gsMore();
    toast(L('Отправлено в корзину', 'Moved to trash'));
    update(); worker();
  }
  function trashHint() {
    if (listBox && !listBox.gsKept) listBox.querySelector('h2 .gs-muted').textContent = L('Нажмите на фото, чтобы посмотреть, или на стрелку, чтобы вернуть', 'Tap a photo to view it, or the arrow to restore it') +
      (pending.length ? L(' · ещё удаляется: ', ' · still deleting: ') + pending.length : '');
  }
  function trashState(box, state) {
    var st = box.querySelector('.gs-tstate');
    box.gsState = state = state || box.gsState;
    st.querySelector('.gs-spin').hidden = state !== 'loading';
    st.querySelector('p').textContent = state === 'fail' ? L('Не удалось открыть корзину', 'Couldn’t open the trash') : state === 'done' && !box.querySelector('.gs-tile') ? L('Корзина пуста', 'Trash is empty') : '';
    st.querySelector('button').hidden = state !== 'fail';
  }
  function markTile(id) {
    var t = listBox && !listBox.gsKept && listBox.querySelector('[data-id="' + id + '"]');
    if (!t) return;
    if (restored[id]) { t.remove(); trashState(listBox); return; }
    var on = restoring.indexOf(id) !== -1;
    t.classList.toggle('gs-busy', on);
    t.querySelectorAll('button').forEach(function (b) { b.disabled = on; });
  }
  function makeTile(grid, id, inOpen, extra) {
    var t = node('gs-tile', '<button class="gs-open" data-act="view"><img alt="" loading="lazy">' + inOpen + '</button>' + extra);
    t.dataset.id = id;
    t.gsItem = { id: id, thumb: '', video: false, label: '' };
    grid.appendChild(t);
    return t;
  }
  function fillTile(t, info) {
    var item = Object.assign(t.gsItem, info), open = t.querySelector('.gs-open'), img = open.querySelector('img'), thumb = item.thumb;
    // подписи из скрытых фреймов русские — в английском интерфейсе только тип
    open.setAttribute('aria-label', L(item.label, '') || (item.video ? L('Видео', 'Video') : L('Фото', 'Photo')));
    if (item.video && !open.querySelector('.gs-mark')) open.insertAdjacentHTML('beforeend', pol.createHTML(I_PLAY.replace('<svg ', '<svg class="gs-mark" ')));
    if (!thumb) return;
    img.onerror = function () {
      img.onerror = function () { img.removeAttribute('src'); };
      img.src = thumb;
    };
    img.src = thumb.split('=')[0] + '=s400-k-rw-no?authuser=0';
  }
  function addTiles(box, d) {
    var grid = box.querySelector('.gs-grid'), blank = false;
    d.querySelectorAll('a[href*="/trash/"]').forEach(function (a) {
      var m = a.getAttribute('href').match(/\/trash\/([A-Za-z0-9_-]+)/);
      if (!m || restored[m[1]] || pending.some(function (p) { return p.id === m[1]; })) return;
      var id = m[1], t = grid.querySelector('[data-id="' + id + '"]');
      if (t && t.gsItem.thumb) return;
      var label = a.getAttribute('aria-label') || '', video = parseLabel(label).video, thumb = thumbOf(a);
      var fresh = !t;
      if (fresh) t = makeTile(grid, id, '', '<button class="gs-undo" data-act="undo" aria-label="' + L('Вернуть', 'Restore') + '">' + I_UNDO + '</button><div class="gs-spin"></div>');
      fillTile(t, { thumb: thumb, label: label, video: video });
      if (fresh) markTile(id);
      if (!thumb) blank = true;
    });
    return blank;
  }
  async function loadTrash(box) {
    trashState(box, 'loading');
    if (!navigator.onLine) return trashState(box, 'fail');
    var f = makeFrame('/trash?hl=ru'), state = 'fail';
    f.style.height = '1600px'; // выше фрейм — больше плиток за шаг
    try {
      var found = await watch(f, 15000, function (s) {
        return listBox !== box || !!s.d.querySelector('a[href*="/trash/"]');
      });
      var s = look(f);
      // shortcut: пустую корзину узнаём по странице без плиток за 15 с; появится надёжный признак — проверять его
      if (!found && s && s.path.indexOf('/trash') !== -1 && /корзин/i.test(s.d.body.innerText)) state = 'done';
      var scroller = null, still = 0, wait = 0;
      while (found && listBox === box) {
        if (!(s = look(f))) break;
        if (!document.hidden) {
          // Google подгружает миниатюры с задержкой: уйдём раньше — плитка останется пустой
          if (addTiles(box, s.d) && ++wait < 10) { await sleep(350); continue; }
          wait = 0;
          var view = box.querySelector('.gs-tscroll');
          // дальше листаем, только когда до конца нашей сетки меньше двух экранов
          if (view.scrollHeight - view.scrollTop - view.clientHeight <= 2 * view.clientHeight) {
            if (!scroller || !scroller.isConnected) scroller = findScroller(s.d);
            var before = scroller ? scroller.scrollTop : 0;
            if (scroller) scroller.scrollTop += scroller.clientHeight * 0.9;
            if (scroller && scroller.scrollTop > before) still = 0;
            else if (++still >= 6) { state = 'done'; break; }
          }
        }
        await sleep(350);
      }
    } catch (e) {
      pushLog('ERR', 'trash: ' + (e && e.message || e));
    } finally { f.remove(); }
    if (listBox === box) trashState(box, state);
  }

  function openSheet() {
    var item = function (a, text, cls) { return '<button class="gs-item ' + (cls || '') + '" data-act="' + a + '">' + text + '</button>'; };
    sheet = node('gs-layer gs-sheetwrap', '<div class="gs-sheet" role="dialog" aria-modal="true" aria-label="' + L('Меню', 'Menu') + '">' +
      item('rescan', L('Найти новые фото', 'Find new photos')) + item('kept', L('Оставленные', 'Kept')) + item('trash', L('Корзина', 'Trash')) + item('log', L('Журнал', 'Log')) + item('askout', L('Выйти из аккаунта', 'Sign out'), 'gs-red') +
      '<div class="gs-muted">' + L('Удалено: ', 'Deleted: ') + Object.keys(store.done).length + L(' · Оставлено: ', ' · Kept: ') + Object.keys(store.kept).length +
      (other.length ? '<br>' + L('Из другого аккаунта: ', 'From another account: ') + other.length : '') +
      (window.__gsVer ? '<br>' + L('Версия ', 'Version ') + window.__gsVer : '') + '</div></div>');
    sheet.addEventListener('click', function (e) { if (e.target === sheet) closeSheet(); });
    show(sheet);
  }
  function closeSheet() { var el = sheet; sheet = null; if (el) unshow(el); }
  function askLogout() {
    var box = sheet.querySelector('.gs-sheet');
    box.innerHTML = pol.createHTML('<p class="gs-ask">' + L('Выйти из аккаунта Google? Очередь и история останутся на телефоне.', 'Sign out of your Google account? Your queue and history stay on this phone.') + '</p>' +
      '<div class="gs-row"><button class="gs-btn" data-act="closesheet">' + L('Отмена', 'Cancel') + '</button><button class="gs-btn gs-red" data-act="logout">' + L('Выйти', 'Sign out') + '</button></div>');
    box.querySelector('button').focus();
  }

  function openLog() {
    logBox = node('gs-layer gs-log', '<div class="gs-loghead"><h2>' + L('Журнал', 'Log') + '</h2><button class="gs-btn" data-act="copy">' + L('Скопировать', 'Copy') + '</button>' +
      '<button class="gs-ibtn" data-act="close" aria-label="' + L('Закрыть', 'Close') + '">' + I_X + '</button></div><pre></pre>');
    logBox.setAttribute('role', 'dialog'); logBox.setAttribute('aria-modal', 'true'); logBox.setAttribute('aria-label', L('Журнал', 'Log'));
    var pre = logBox.querySelector('pre');
    pre.textContent = logs.join('\n');
    show(logBox);
    pre.scrollTop = pre.scrollHeight;
  }
  function closeLog() { var el = logBox; logBox = null; unshow(el); }
  function copyLog() {
    var text = logs.join('\n');
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text; logBox.appendChild(ta); ta.select();
      var ok = document.execCommand('copy');
      ta.remove();
      toast(ok ? L('Скопировано', 'Copied') : L('Не удалось скопировать', 'Couldn’t copy'));
    }
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { toast(L('Скопировано', 'Copied')); }, fallback);
    else fallback();
  }

  function openOnboarding() {
    onb = node('gs-layer gs-onb', '<h1>Swipoteka</h1><p>' + L('Влево — в корзину Google (30 дней на восстановление). Вправо — оставить. Нажмите на фото, чтобы открыть его на весь экран.', 'Swipe left to move a photo to the Google Photos trash (restorable for 30 days), right to keep it. Tap a photo to open it full screen.') + '</p>' +
      '<button class="gs-btn gs-primary" data-act="close">' + L('Начать', 'Start') + '</button>');
    onb.setAttribute('role', 'dialog'); onb.setAttribute('aria-modal', 'true'); onb.setAttribute('aria-label', 'Swipoteka');
    show(onb);
  }
  function closeOnboarding() { var el = onb; onb = null; set('gs_onb2', '1'); unshow(el); }

  window.__gsBack = function () {
    if (onb) closeOnboarding();
    else if (logBox) closeLog();
    else if (sheet) closeSheet();
    else if (viewer) closeViewer();
    else if (listBox) closeList();
    else return false;
    return true;
  };

  var ACTIONS = {
    left: function () { act('left'); },
    right: function () { act('right'); },
    menu: openSheet,
    update: function () { window.AndroidSwipe.update(); },
    updclose: function () { sessionStorage.setItem('gs_upd_closed', '1'); q('#gs-upd').hidden = true; },
    close: function () { window.__gsBack(); },
    closesheet: closeSheet,
    rescan: function () { closeSheet(); rescan(); },
    trash: function () { closeSheet(); openTrash(); },
    kept: function () { closeSheet(); openKept(); },
    retry: function () { loadTrash(listBox); },
    view: function (b) { openItem(b.parentNode.gsItem, listBox.gsKept ? 'kept' : 'trash'); },
    totrash: function () { trashKept(viewer.gsItem); },
    undo: function (b) { enqueueRestore(b.parentNode.gsItem.id); },
    restore: function () { var id = viewer.gsItem.id; closeViewer(); enqueueRestore(id); },
    log: function () { closeSheet(); openLog(); },
    askout: askLogout,
    logout: function () { stopped = true; closeSheet(); flushLog(); window.AndroidSwipe.logout(); },
    copy: copyLog
  };

  function start() {
    if (!document.body) return setTimeout(start, 50);
    var style = document.createElement('style');
    style.textContent = CSS;
    app = node('', APP); app.id = 'gs-app'; app.lang = LANG;
    app.appendChild(style);
    main = q('.gs-main'); stage = q('#gs-stage');
    topCard = stage.children[0]; underCard = stage.children[1];
    topCard.className = 'gs-card gs-top'; underCard.className = 'gs-card gs-under';
    app.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (b) ACTIONS[b.dataset.act](b);
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') window.__gsBack(); });
    document.addEventListener('visibilitychange', flushLog);
    gestures();
    document.body.appendChild(app);
    // Google может заменить детей body — возвращаем тот же элемент
    setInterval(function () {
      if (!app.isConnected && document.body) document.body.appendChild(app);
    }, 1000);
    pushLog('BOOT', 'queue=' + queue.length + ' pending=' + pending.length + ' done=' + Object.keys(store.done).length + ' kept=' + Object.keys(store.kept).length);
    sync();
    if (!get('gs_onb2') && !get('gs_first21')) openOnboarding();
    // заставка уходит, когда видно первое фото: пустая карточка выглядела бы морганием
    var img = topCard.querySelector('.gs-photo'), left = setTimeout(ready, 3000);
    function ready() { if (left && window.AndroidSwipe && window.AndroidSwipe.ready) window.AndroidSwipe.ready(); clearTimeout(left); left = 0; }
    if (img) { img.addEventListener('load', ready); img.addEventListener('error', ready); } else ready();
    updateBar();
    whoAmI().then(function (id) {
      ME = id;
      pushLog('BOOT', 'аккаунт ' + (id ? 'определён' : 'не определён')); // сам id в журнал не пишем
      if (ME) account();
      sync();
      worker();
      heal();
      maybeScan();
    });
  }
  start();
})();
