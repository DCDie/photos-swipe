// node scripts/shots.mjs — пересобирает картинки для README и сайта (site/img/) из настоящего res/raw/swipe.js
// на нарисованных «фото» site/img/scenes/. Сеть не нужна: всё отдаётся локально через CDP Fetch.
// shot-*.webp — русские, shot-*-en.webp, demo.gif и banner.png — английские.
// Нужны Google Chrome (или $CHROME), magick, cwebp.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, statSync, copyFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const IMG = join(root, 'site/img');
const SWIPE = readFileSync(join(root, 'res/raw/swipe.js'), 'utf8');
const ORIGIN = 'https://photos.google.com';
const W = 412, H = 892;
const tmp = mkdtempSync(join(tmpdir(), 'gs-shots-'));
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: ['ignore', 'ignore', 'inherit'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lang = 'ru';
const L = (ru, en) => lang === 'ru' ? ru : en;
// на чеке единственный текст в сценах — для английских картинок переводим
const RECEIPT_EN = { 'ПРОДУКТЫ': 'GROCERIES', 'КАССОВЫЙ ЧЕК № 0417': 'RECEIPT № 0417', 'МОЛОКО 3,2%': 'MILK 3.2%', 'ХЛЕБ БОРОДИНСКИЙ': 'RYE BREAD',
  'ЯБЛОКИ 1,2 КГ': 'APPLES 1.2 KG', 'СЫР ГАУДА': 'GOUDA CHEESE', 'КОФЕ В ЗЁРНАХ': 'COFFEE BEANS', 'ПАКЕТ': 'BAG', 'БАНАНЫ 0,8 КГ': 'BANANAS 0.8 KG',
  'ИТОГ': 'TOTAL', 'СПАСИБО ЗА ПОКУПКУ!': 'THANK YOU!' };
function scene(name) {
  const svg = readFileSync(join(IMG, 'scenes', name + '.svg'), 'utf8');
  return lang === 'ru' ? svg : svg.replace(/>([^<]+)<\/text>/g, (all, text) => RECEIPT_EN[text] ? `>${RECEIPT_EN[text]}</text>` : all);
}

// ===== Chrome + CDP =====
const chrome = spawn(process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + join(tmp, 'profile'), '--no-first-run',
  '--hide-scrollbars', '--force-color-profile=srgb', '--host-resolver-rules=MAP * ~NOTFOUND', 'about:blank',
], { stdio: 'ignore' });

let ws, seq = 0;
const waiting = new Map();
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    waiting.set(++seq, { resolve, reject, method });
    ws.send(JSON.stringify({ id: seq, method, params }));
  });
}
async function js(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
async function until(expression, ms = 15000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (await js(expression)) return;
  throw new Error('не дождались: ' + expression);
}

// ===== локальный «photos.google.com» =====
let trashHtml = '', bannerHtml = '';
function route(url) {
  const u = new URL(url);
  if (u.origin !== ORIGIN) return [404, 'text/plain', ''];
  if (u.pathname === '/') return [200, 'text/html', '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;background:#0d0f12">'];
  if (u.pathname === '/trash') return [200, 'text/html', trashHtml];
  if (u.pathname === '/banner') return [200, 'text/html', bannerHtml];
  // /img/<сцена>[~x,y,сторона]=<размер> — кадрированный квадрат той же сцены для плиток корзины
  const m = u.pathname.match(/^\/img\/([a-z]+)(?:~(\d+),(\d+),(\d+))?=/);
  if (!m) return [404, 'text/plain', ''];
  let svg = scene(m[1]);
  if (m[2]) svg = svg.replace('viewBox="0 0 900 1200" width="900" height="1200"', `viewBox="${m[2]} ${m[3]} ${m[4]} ${m[4]}" width="900" height="900"`);
  return [200, 'image/svg+xml', svg];
}
function onPaused({ requestId, request }) {
  // просмотрщик фото для фонового удаления не отвечает вовсе: воркер ждёт, тостов об ошибке нет
  if (request.url.startsWith(ORIGIN + '/photo/')) return;
  const [code, type, body] = route(request.url);
  send('Fetch.fulfillRequest', {
    requestId, responseCode: code, body: Buffer.from(body).toString('base64'),
    responseHeaders: [{ name: 'Content-Type', value: type + '; charset=utf-8' }, { name: 'Access-Control-Allow-Origin', value: ORIGIN }],
  }).catch(() => {});
}

// ===== данные =====
const nb = '\u00a0';
const DATES = ['28 сент.', '27 сент.', '14 сент.', '2 сент.', '30 авг.', '21 авг.', '9 авг.', '26 июля', '18 июля', '5 июля', '23 июня', '8 июня'];
const DATES_EN = ['Sep 28', 'Sep 27', 'Sep 14', 'Sep 2', 'Aug 30', 'Aug 21', 'Aug 9', 'Jul 26', 'Jul 18', 'Jul 5', 'Jun 23', 'Jun 8'];
// подписи главной сетки — на языке аккаунта; корзина читается скрытым фреймом с hl=ru, там всегда русские
function item(id, name, i = 0, video = false, ru = lang === 'ru') {
  const date = (ru ? `${DATES[i % DATES.length]} 2026 г.` : `${DATES_EN[i % DATES.length]}, 2026`).replace(/ /g, nb);
  return { id, thumb: `${ORIGIN}/img/${name}=w400-h400-no?authuser=0`, video, label: ru ? `${video ? 'Видео' : 'Фотография'}${nb}– Вертикальная ориентация${nb}– ${date}, 19:44:33` : `${video ? 'Video' : 'Photo'} - Portrait - ${date}, 7:44:33${nb}PM` };
}
const ALL = ['sunset', 'sea', 'cat', 'city', 'forest', 'balloons', 'coffee', 'receipt'];
function queueOf(first, videos = []) {
  const q = first.map((n, i) => item('AF1demo' + i, n, i, videos.includes(n)));
  for (let i = q.length; i < 312; i++) q.push(item('AF1demo' + i, ALL[i % ALL.length], i));
  return q;
}

// ===== страница приложения =====
async function viewport(width, height, scale, mobile) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile });
}
async function goto(path) {
  await send('Page.navigate', { url: ORIGIN + path });
  await until(`location.pathname === '${path}' && document.readyState === 'complete'`);
}
const painted = () => js('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(1))))');
async function settle() {
  await until(`[...document.querySelectorAll('#gs-app img')].every(i => i.complete && i.naturalWidth) &&
    [...document.querySelectorAll('.gs-photo')].every(i => i.src.includes('=s1600'))`);
  await js(`Promise.all([...document.querySelectorAll('#gs-app img')].map(i => i.decode()))`);
  await painted();
}
async function openApp(queue) {
  await viewport(W, H, 2, true);
  await goto('/');
  await js(`window.__gsLang = '${lang}'; localStorage.clear(); sessionStorage.clear();
    localStorage.setItem('gphoto_q_v1', ${JSON.stringify(JSON.stringify(queue))});
    localStorage.setItem('gphoto_swipe_v1', '{"kept":{},"done":{}}');
    localStorage.setItem('gs_onb2', '1'); localStorage.setItem('gs_scan_y', 'end');
    Math.random = () => 0;
    // таймер смены карточки (220 мс) придерживаем: анимацию перелистываем по кадрам сами
    const real = setTimeout; window.setTimeout = (fn, ms, ...a) => ms === 220 ? (window.__swap = fn, 0) : real(fn, ms, ...a);
    1`);
  await js(SWIPE + '\n;1');
  await until(`!!document.querySelector('.gs-top .gs-photo')`);
  await settle();
}
async function shot(file) {
  await painted();
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(file, Buffer.from(data, 'base64'));
  return file;
}
function webp(png, name, q = 82) { run('cwebp', '-quiet', '-q', String(q), '-m', '6', png, '-o', join(IMG, name)); }
const mouse = (type, x, y) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
const X0 = 206, Y0 = 520;
const ease = (t) => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

async function midSwipe(queue, dx, name) {
  await openApp(queue);
  await mouse('mousePressed', X0, Y0);
  for (let i = 1; i <= 8; i++) await mouse('mouseMoved', X0 + dx * i / 8, Y0 - 24 * i / 8);
  await until(`[...document.querySelectorAll('.gs-top .gs-stamp')].some(e => e.style.opacity === '1')`);
  webp(await shot(join(tmp, name + lang + '.png')), name + L('', '-en') + '.webp');
}

// ===== корзина =====
const TILES = ['receipt', 'cat', 'sea~330,300,330', 'city', 'coffee', 'balloons~150,80,460', 'forest', 'sunset~330,300,520',
  'receipt~230,180,450', 'sea', 'cat~200,300,470', 'balloons', 'city~0,0,520', 'sunset', 'coffee~590,60,290', 'forest~330,720,330', 'sea~0,640,560', 'city~140,640,520'];
async function trash() {
  trashHtml = '<!doctype html><meta charset="utf-8"><title>Корзина</title><body>Корзина' + TILES.map((n, i) =>
    `<a href="/trash/AF1gone${i}" aria-label="${item('', 'sea', i >> 1, i === 9 || i === 3, true).label}"><div data-latest-bg="${ORIGIN}/img/${n}=w400">.</div></a>`).join('');
  await openApp(queueOf(['sunset', 'sea']));
  await js(`document.querySelector('[data-act=menu]').click(); document.querySelector('[data-act=trash]').click(); 1`);
  await until(`document.querySelectorAll('.gs-tile').length === ${TILES.length} && document.querySelector('.gs-tstate .gs-spin').hidden`);
  await js(`document.activeElement.blur(); 1`);
  await settle();
  webp(await shot(join(tmp, 'trash' + lang + '.png')), 'shot-trash' + L('', '-en') + '.webp', 74);
}

// ===== demo.gif =====
async function demo() {
  await openApp(queueOf(['sunset', 'receipt', 'balloons', 'city', 'cat', 'sea', 'forest']));
  await js(`const d = document.createElement('div'); d.id = 'dot';
    d.style.cssText = 'position:fixed;z-index:100000;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:rgba(255,255,255,.38);border:2px solid rgba(255,255,255,.9);box-shadow:0 2px 14px rgba(0,0,0,.45);pointer-events:none;opacity:0';
    document.documentElement.appendChild(d); 1`);
  const dot = (x, y, o) => js(`Object.assign(document.getElementById('dot').style, {left:'${x}px', top:'${y}px', opacity:'${o}'}); 1`);
  const frames = [];
  const frame = async () => frames.push(await shot(join(tmp, `f${String(frames.length).padStart(4, '0')}.png`)));
  const hold = (n) => { for (let i = 0; i < n; i++) { const f = join(tmp, `f${String(frames.length).padStart(4, '0')}.png`); copyFileSync(frames.at(-1), f); frames.push(f); } };
  await frame();
  hold(8);
  for (const dir of [1, -1, 1, -1, 1]) {
    const x0 = X0 - dir * 50, dx = dir * 160;
    await dot(x0, Y0, .7); await frame();
    await mouse('mousePressed', x0, Y0);
    await dot(x0, Y0, 1); await frame();
    for (let i = 1; i <= 9; i++) {
      const k = ease(i / 9), x = x0 + dx * k, y = Y0 - 34 * k;
      await mouse('mouseMoved', x, y); await dot(x, y, 1); await frame();
    }
    hold(3);
    await mouse('mouseReleased', x0 + dx, Y0 - 34);
    await js(`window.__anim = document.getAnimations().filter(a => a.transitionProperty); __anim.forEach(a => a.pause()); 1`);
    for (const t of [50, 100, 150, 200]) {
      await js(`__anim.forEach(a => a.currentTime = ${t}); 1`);
      await dot(x0 + dx + dir * t / 8, Y0 - 34, Math.max(0, 1 - t / 130)); await frame();
    }
    await js(`__swap(); 1`);
    await dot(0, 0, 0);
    await settle(); await frame();
    hold(4);
  }
  hold(8);
  // стык петли: растворяем конец в первый кадр
  const last = frames.at(-1);
  for (let i = 1; i < 8; i++) {
    const f = join(tmp, `f${String(frames.length).padStart(4, '0')}.png`);
    run('magick', last, frames[0], '-define', `compose:args=${Math.round(i * 12.5)}`, '-compose', 'blend', '-composite', f);
    frames.push(f);
  }
  const sw = 336, sh = 728, fw = 360, fh = 752, mask = join(tmp, 'phone.png');
  run('magick', '-size', `${fw}x${fh}`, 'xc:#0d0f12', '-fill', '#1d2129', '-stroke', '#474d59', '-strokewidth', '1.5',
    '-draw', `roundrectangle 1,1 ${fw - 2},${fh - 2} 46,46`,
    '(', '-size', `${fw}x${fh}`, 'xc:none', '-fill', 'white', '-draw', `roundrectangle 12,12 ${11 + sw},${11 + sh} 34,34`, ')',
    '-compose', 'DstOut', '-composite', mask);
  // собираем одним magick: общая палитра, упорядоченный дизеринг (не «кипит» между кадрами) и только изменившиеся области кадров — так GIF лёгкий
  run('magick', '-delay', '5', ...frames.map((f) => `${f}[${sw}x${sh}!]`), '-bordercolor', '#0d0f12', '-border', '12',
    'null:', mask, '-gravity', 'center', '-layers', 'composite',
    '-ordered-dither', 'o8x8,24,24,24', '+dither', '+remap', '-layers', 'OptimizeTransparency', '-loop', '0', join(IMG, 'demo.gif'));
  console.log(`demo.gif: ${frames.length} кадров, ${(frames.length / 20).toFixed(1)} с`);
}

// ===== баннер =====
async function banner() {
  await openApp(queueOf(['sunset', 'sea']));
  const screen = 'data:image/png;base64,' + readFileSync(await shot(join(tmp, 'screen.png'))).toString('base64');
  const svg = (n) => 'data:image/svg+xml;base64,' + Buffer.from(scene(n)).toString('base64');
  const icon = 'data:image/png;base64,' + readFileSync(join(root, 'site/icon.png')).toString('base64');
  bannerHtml = `<!doctype html><meta charset="utf-8"><style>
    *{margin:0;padding:0;box-sizing:border-box}
    body{width:1280px;height:640px;overflow:hidden;position:relative;color:#fff;background:linear-gradient(135deg,#2f6feb,#34d399);font-family:Inter,-apple-system,BlinkMacSystemFont,"SF Pro Display",system-ui,sans-serif}
    .text{position:absolute;left:72px;top:118px;text-shadow:0 2px 18px rgba(9,30,80,.28)}
    .icon{width:112px;height:112px;display:block;border-radius:24px;box-shadow:0 0 0 2px rgba(255,255,255,.35),0 18px 40px rgba(8,24,70,.35)}
    h1{font-size:88px;line-height:1;letter-spacing:-2.5px;font-weight:800;margin-top:40px;white-space:nowrap}
    .lead{font-size:36px;font-weight:600;margin-top:24px;white-space:nowrap}
    .meta{font-size:24px;font-weight:500;margin-top:22px;opacity:.92;white-space:nowrap}
    .phone{position:absolute;left:808px;top:62px;width:322px;padding:11px;border-radius:50px;background:#0d0f12;border:2px solid #3b414d;transform:rotate(5deg);box-shadow:0 40px 80px rgba(5,20,50,.5),0 10px 24px rgba(5,20,50,.3)}
    .phone img{display:block;width:100%;border-radius:39px}
    .card{position:absolute;width:172px;height:236px;border-radius:22px;border:5px solid #fff;overflow:hidden;box-shadow:0 30px 54px rgba(5,20,50,.45)}
    .card img{width:100%;height:100%;object-fit:cover}
    .stamp{position:absolute;top:18px;padding:4px 10px;border:3px solid;border-radius:10px;background:rgba(13,15,18,.86);font-size:21px;font-weight:700}
    </style>
    <div class="text"><img class="icon" src="${icon}" alt=""><h1>Swipoteka</h1><p class="lead">Sort Google Photos by swiping</p><p class="meta">Android · 78 KB · free · no ads</p></div>
    <div class="phone"><img src="${screen}" alt=""></div>
    <div class="card" style="left:694px;top:262px;transform:rotate(-15deg)"><img src="${svg('receipt')}" alt=""><b class="stamp" style="right:8px;color:#ff5c5c;transform:rotate(10deg)">DELETE</b></div>
    <div class="card" style="left:1056px;top:132px;transform:rotate(14deg)"><img src="${svg('balloons')}" alt=""><b class="stamp" style="left:6px;color:#34d399;transform:rotate(-10deg)">KEEP</b></div>`;
  await viewport(1280, 640, 1, false);
  await goto('/banner');
  await js(`Promise.all([...document.images].map(i => i.decode()))`);
  await shot(join(IMG, 'banner.png'));
}

try {
  const portFile = join(tmp, 'profile/DevToolsActivePort');
  for (let i = 0; i < 200 && !(existsSync(portFile) && readFileSync(portFile, 'utf8').includes('\n')); i++) await sleep(50);
  const port = readFileSync(portFile, 'utf8').split('\n')[0];
  const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.method === 'Fetch.requestPaused') return onPaused(msg.params);
    const w = waiting.get(msg.id);
    if (!w) return;
    waiting.delete(msg.id);
    if (msg.error) w.reject(new Error(w.method + ': ' + msg.error.message)); else w.resolve(msg.result);
  };
  await send('Page.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });

  for (lang of ['ru', 'en']) { // после цикла остаётся 'en' — для гифки и баннера
    await midSwipe(queueOf(['receipt', 'cat']), -114, 'shot-delete');
    await midSwipe(queueOf(['sunset', 'forest']), 114, 'shot-keep');
    await openApp(queueOf(['sea', 'city'], ['sea']));
    webp(await shot(join(tmp, 'video' + lang + '.png')), 'shot-video' + L('', '-en') + '.webp');
    await trash();
  }
  await demo();
  await banner();

  const shots = ['delete', 'keep', 'video', 'trash'].flatMap((n) => [[`shot-${n}.webp`, 120], [`shot-${n}-en.webp`, 120]]);
  for (const [name, max] of [...shots, ['demo.gif', 3072], ['banner.png', 1000]]) {
    const kb = statSync(join(IMG, name)).size / 1024;
    console.log(name.padEnd(18), kb.toFixed(0), 'КБ');
    assert(kb < max, `${name} тяжелее ${max} КБ`);
  }
} finally {
  const gone = new Promise((r) => chrome.once('exit', r));
  chrome.kill();
  await gone;
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(0);
