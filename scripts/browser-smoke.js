// Optional local check: drives headless Chrome through a whole game and saves screenshots.
// Usage: node scripts/browser-smoke.js [outDir]   (needs Chrome and `node scripts/serve.js 8123` running)
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

const out = process.argv[2] ?? '/tmp/bigdig-shots';
mkdirSync(out, { recursive: true });
const chrome = spawn(process.env.CHROME ?? 'google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=9223', '--window-size=1280,720', '--user-data-dir=/tmp/bigdig-chrome', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0; const pending = new Map(); const errors = [];
async function connect() {
  for (let i = 0; i < 50; i++) {
    try { const list = await (await fetch('http://127.0.0.1:9223/json')).json(); const page = list.find((t) => t.type === 'page'); if (page) { ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; }); return; } } catch {}
    await sleep(200);
  }
  throw new Error('no chrome');
}
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result.value; };
const key = async (k, code) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code: code ?? k, windowsVirtualKeyCode: ({ ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, ' ': 32, Enter: 13, Escape: 27 })[k] ?? k.toUpperCase().charCodeAt(0), text: type === 'keyDown' && k.length === 1 ? k : undefined }); };
const click = async (x, y) => { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 }); };
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${out}/${name}.png`, Buffer.from(r.data, 'base64')); };

try {
  await connect();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(JSON.stringify(d.error))) : p.res(d.result); } else if (d.method === 'Runtime.exceptionThrown') errors.push(JSON.stringify(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text)); else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(JSON.stringify(d.params.args.map((a) => a.value ?? a.description))); else if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') errors.push(d.params.entry.text + ' ' + (d.params.entry.url ?? '')); };
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
  const port = process.env.PORT ?? 8123;
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/?seed=${process.env.SEED ?? 42}` });
  await sleep(1200);
  await shot('1-menu');
  // Menu: pick 3 players, type a name, start.
  await ev(`document.querySelector('input[name=count][value="3"]').click()`);
  await sleep(100);
  await ev(`(() => { const i = document.querySelectorAll('.player input[type=text]')[0]; i.value = 'Mia'; i.dispatchEvent(new Event('input')); })()`);
  await shot('2-menu-3p');
  await ev(`document.querySelector('button.start').click()`);
  await sleep(500);
  await shot('3-game-start');
  const st = () => ev(`JSON.stringify((() => { const s = window.__bigDig.state(); return s && { phase: s.phase, active: s.active, level: s.levelIndex, turn: s.turn, money: s.players.map(p => p.money), mod: s.mod, biome: s.ladder[s.levelIndex] }; })())`).then(JSON.parse);
  console.log('start', await st());
  // Play the whole game with keyboard events: move around and dig.
  let shots = 0, steps = 0, lastLevel = -1;
  while (steps++ < 3000) {
    const s = await st();
    if (!s || (await ev('window.__bigDig.screen()')) === 'award') break;
    if (s.phase === 'levelEnd') { await shot(`lvl-${s.level + 1}-end`); await key(' '); await sleep(30); continue; }
    if (s.level !== lastLevel) { lastLevel = s.level; await sleep(300); await shot(`level-${s.level + 1}-${s.biome}${s.mod ? '-' + s.mod : ''}`); }
    // Play a turn with the real mouse and keyboard: click a lit square to walk there, then dig
    // (Space), steal (T) or skip (P). Uses the game's own logic to know which squares are lit.
    const plan = await ev(`(async () => {
      const L = await import('/src/logic.js'); const R = await import('/src/render.js');
      const g = window.__bigDig.state(); const c = document.getElementById('game').getBoundingClientRect();
      const px = (t) => { const r = R.tileRect(g, t.x, t.y); return { x: c.left + (r.x + r.w / 2) / R.W * c.width, y: c.top + (r.y + r.h / 2) / R.H * c.height }; };
      const steals = L.stealSpots(g), digs = L.digSquares(g);
      const pick = (a) => a[Math.floor(Math.random() * a.length)];
      if (steals.length && Math.random() < 0.7) { const t = pick(steals); return { act: 't', at: t.cost ? px(t) : null }; }
      if (digs.length) { const t = pick(digs); return { act: ' ', at: t.cost ? px(t) : null }; }
      return { act: 'p', at: null };
    })()`);
    if (shots < 2 && s.turn > 3) { await shot(`mid-${shots++}`); }
    if (Math.random() < 0.3) await key(['d', 'b', 's'][Math.floor(Math.random() * 3)]);
    if (Math.random() < 0.2) { await key('g'); await key(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'][Math.floor(Math.random() * 4)]); }
    if (plan.at) await click(plan.at.x, plan.at.y);
    await sleep(30);
    await key(plan.act);
    await sleep(15);
  }
  await sleep(500);
  await shot('9-award');
  console.log('final', await ev(`window.__bigDig.screen()`), 'errors:', errors.length);
  if (errors.length) console.log(errors.slice(0, 5).join('\n'));
  await key('Enter'); await sleep(300); await shot('10-back-to-menu');
  console.log('screen after enter', await ev(`window.__bigDig.screen()`));
} finally { chrome.kill(); }
