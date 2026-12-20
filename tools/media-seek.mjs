/**
 * Dev check: serve a media file through this plugin's host half on a plain HTTP
 * server, then drive headless Edge through CDP to see whether the <video> can
 * seek (the sidebar bug report). Prints request log and the seek result.
 *
 *   node tools/media-seek.mjs <path-to-media>
 */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const { apply } = await import(pathToFileURL(path.join(root, 'lib', 'index.js')).href);

const media = path.resolve(process.argv[2] ?? '');
if (!fs.existsSync(media)) {
  console.error('media file not found:', media);
  process.exit(2);
}

const routes = new Map();
apply({
  effect(fn) { const dispose = fn(); return dispose; },
  webServer: {
    getOrigin: () => 'http://127.0.0.1:18099',
    register(route) { routes.set(route.path, route); return () => routes.delete(route.path); },
  },
});

const log = [];
const all = [];
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1:18099');
  all.push({ method: req.method, path: url.pathname, range: req.headers.range, at: Date.now() });
  if (url.pathname === '/page') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    const src = `/dsh-universal-preview/media?p=${encodeURIComponent(media)}`;
    res.end(`<!doctype html><meta charset="utf-8"><body><video id="v" src="${src}" preload="metadata" muted></video><script>
      window.__result = null;
      (async () => {
        const v = document.querySelector('#v');
        const info = { attempts: [] };
        try {
          await new Promise((resolve, reject) => {
            if (v.readyState >= 1) return resolve();
            v.addEventListener('loadedmetadata', resolve, { once: true });
            v.addEventListener('error', () => reject(new Error('metadata error ' + (v.error && v.error.code))), { once: true });
            setTimeout(() => reject(new Error('metadata timeout')), 8000);
          });
          info.duration = v.duration;
          info.seekable = [];
          for (let i = 0; i < v.seekable.length; i += 1) info.seekable.push([v.seekable.start(i), v.seekable.end(i)]);
          const target = Math.max(0.5, v.duration * 0.6);
          info.target = target;
          info.before = v.currentTime;
          v.currentTime = target;
          info.afterAssign = v.currentTime;
          await new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('seek timeout')), 8000);
            v.addEventListener('seeked', () => { clearTimeout(timer); resolve(); }, { once: true });
            v.addEventListener('error', () => { clearTimeout(timer); reject(new Error('media error ' + (v.error && v.error.code))); }, { once: true });
          });
          info.currentTime = v.currentTime;
          info.readyState = v.readyState;
          info.networkState = v.networkState;
          info.ok = true;
        } catch (error) {
          info.error = String(error && error.message || error);
          info.ok = false;
        }
        window.__result = info;
      })();
    </script></body>`);
    return;
  }
  if (url.pathname === '/__log') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ routes: [...routes.keys()], log, all }));
    return;
  }
  const route = routes.get(url.pathname);
  const started = Date.now();
  if (!route) {
    log.push({ method: req.method, path: url.pathname, status: 404 });
    res.writeHead(404).end('not found');
    return;
  }
  res.on('finish', () => {
    log.push({
      method: req.method,
      range: req.headers.range,
      status: res.statusCode,
      'content-range': res.getHeader('content-range'),
      length: res.getHeader('content-length'),
      ms: Date.now() - started,
    });
  });
  Promise.resolve(route.handler(req, res)).catch((error) => {
    log.push({ method: req.method, error: String(error && error.message || error) });
    if (!res.headersSent) res.writeHead(500).end('error');
  });
});

await new Promise((resolve) => server.listen(18099, '127.0.0.1', resolve));

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-preview-edge-'));
const child = spawn(edge, [
  '--headless=new',
  '--disable-gpu',
  '--mute-audio',
  '--no-first-run',
  '--no-default-browser-check',
  '--autoplay-policy=no-user-gesture-required',
  `--user-data-dir=${profile}`,
  '--remote-debugging-port=9333',
  'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitForCdp() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const response = await fetch('http://127.0.0.1:9333/json/version');
      if (response.ok) return await response.json();
    } catch {
      // not up yet
    }
    await sleep(250);
  }
  throw new Error('CDP did not start');
}

class Cdp {
  constructor(url) {
    this.socket = new WebSocket(url);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.socket.addEventListener('open', () => resolve());
      this.socket.addEventListener('error', (event) => reject(new Error(`websocket error: ${event.message ?? ''}`)));
    });
    this.socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      const pending = this.pending.get(message.id);
      if (pending === undefined) return;
      this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(message.error.message));
      else pending.resolve(message.result);
    });
  }

  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    const result = new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
    this.socket.send(JSON.stringify({ id, method, params }));
    return result;
  }
}

let code = 0;
try {
  const version = await waitForCdp();
  const browser = new Cdp(version.webSocketDebuggerUrl);
  const pageUrl = 'http://127.0.0.1:18099/page';
  const target = await browser.send('Target.createTarget', { url: pageUrl });
  await sleep(500);
  const list = await (await fetch('http://127.0.0.1:9333/json/list')).json();
  const page = list.find((entry) => entry.id === target.targetId) ?? list.find((entry) => entry.type === 'page' && entry.url.includes('/page'));
  if (!page) throw new Error('page target not found');
  const session = new Cdp(page.webSocketDebuggerUrl);
  await session.send('Runtime.enable');
  let result;
  for (let i = 0; i < 40; i += 1) {
    const evaluation = await session.send('Runtime.evaluate', {
      expression: 'window.__result',
      returnByValue: true,
      awaitPromise: false,
    });
    result = evaluation.result?.value;
    if (result !== null && result !== undefined) break;
    await sleep(250);
  }
  const requests = await (await fetch('http://127.0.0.1:18099/__log')).json();
  console.log('requests:', JSON.stringify(requests, null, 1));
  console.log('result:', JSON.stringify(result, null, 1));
  if (!result || !result.ok) code = 1;
} catch (error) {
  console.error('failed:', error.message);
  code = 1;
} finally {
  child.kill();
  server.close();
  await sleep(800);
  try {
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
  } catch {
    // Edge may still hold a lock on its temporary profile; it is disposable.
  }
}
process.exitCode = code;
