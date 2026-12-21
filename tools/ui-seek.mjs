/**
 * UI check: boot the real client bundle in a plain page with React UMD, render
 * the media preview body against this plugin's host route, then move the custom
 * seek slider the way a drag would and report whether the video seeked.
 *
 *   node tools/ui-seek.mjs <path-to-media>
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

const REACT_URL = 'https://cdn.jsdelivr.net/npm/react@18.3.1/umd/react.development.js';
const REACT_DOM_URL = 'https://cdn.jsdelivr.net/npm/react-dom@18.3.1/umd/react-dom.development.js';
const vendor = path.join(root, 'tools', '.vendor');
fs.mkdirSync(vendor, { recursive: true });
async function vendorFile(name, url) {
  const file = path.join(vendor, name);
  if (!fs.existsSync(file)) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`download failed ${url}: ${response.status}`);
    fs.writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  }
  return fs.readFileSync(file);
}

let reactSource;
let reactDomSource;
try {
  reactSource = await vendorFile('react.development.js', REACT_URL);
  reactDomSource = await vendorFile('react-dom.development.js', REACT_DOM_URL);
} catch (error) {
  console.error('cannot fetch React UMD:', error.message);
  process.exit(2);
}

const routes = new Map();
apply({
  effect(fn) { return fn(); },
  webServer: {
    getOrigin: () => 'http://127.0.0.1:18100',
    register(route) { routes.set(route.path, route); return () => routes.delete(route.path); },
  },
});

const videoSrc = `/dsh-universal-preview/media?p=${encodeURIComponent(media)}`;
const html = `<!doctype html><html><head><meta charset="utf-8"><title>harness</title></head><body>
<div id="root"></div>
<script src="/vendor/react.js"></script>
<script src="/vendor/react-dom.js"></script>
<script>
  window.__bodies = {};
  window.__ModuleLoader__ = {
    load(entry) {
      const react = window.React;
      const jsxRuntime = { jsx: react.createElement, jsxs: react.createElement, Fragment: react.Fragment };
      window.__plugin = entry.factory((name) => {
        if (name === 'react') return react;
        if (name === 'react/jsx-runtime') return jsxRuntime;
        if (name === 'react-dom') return window.ReactDOM;
        throw new Error('harness: unknown module ' + name);
      });
    },
  };
</script>
<script src="/plugin.js"></script>
<script>
  (async () => {
    const result = { steps: [] };
    try {
      const ctx = {
        effect(fn) { try { fn(); } catch (error) { result.steps.push('effect error: ' + error.message); } },
        inject(deps, cb) {
          cb({
            effect: (fn) => { try { fn(); } catch (error) { result.steps.push('scope effect error: ' + error.message); } },
            documentPreviews: { register() {} },
            locale: { register() {}, bind: () => (key) => key },
            slots: {
              inject(name, fn) { fn(); },
              register(options, body) { window.__bodies[options.key] = body; return () => {}; },
            },
          });
        },
        slots: {
          inject(name, fn) { fn(); },
          register(options, body) { window.__bodies[options.key] = body; return () => {}; },
        },
      };
      window.__plugin.apply(ctx);
      const body = window.__bodies['dsh-universal-preview/media'];
      if (!body) throw new Error('media body not registered; keys=' + Object.keys(window.__bodies).join(','));
      const hostPath = ${JSON.stringify(media)};
      const props = {
        resourceAddress: hostPath,
        useResource: () => ({ status: 'ready', value: { absolutePath: hostPath } }),
        content: { kind: 'renderer' },
        t: (key) => key,
      };
      const container = document.getElementById('root');
      container.style.cssText = 'width:720px;height:420px;display:flex';
      const root = window.ReactDOM.createRoot(container);
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      root.render(window.React.createElement(body, props));

      const video = await new Promise((resolve, reject) => {
        const started = Date.now();
        const timer = setInterval(() => {
          const found = document.querySelector('video, audio');
          if (found) { clearInterval(timer); resolve(found); }
          else if (Date.now() - started > 8000) { clearInterval(timer); reject(new Error('media element never rendered')); }
        }, 50);
      });
      video.muted = true;
      await new Promise((resolve, reject) => {
        if (video.readyState >= 1) return resolve();
        video.addEventListener('loadedmetadata', resolve, { once: true });
        video.addEventListener('error', () => reject(new Error('media error ' + (video.error && video.error.code))), { once: true });
        setTimeout(() => reject(new Error('metadata timeout')), 8000);
      });
      result.duration = video.duration;
      result.seekable = [];
      for (let i = 0; i < video.seekable.length; i += 1) result.seekable.push([video.seekable.start(i), video.seekable.end(i)]);

      const slider = await new Promise((resolve, reject) => {
        const started = Date.now();
        const timer = setInterval(() => {
          const found = document.querySelector('.dup-seek-input');
          if (found && !found.disabled && Number(found.max) > 0) {
            clearInterval(timer);
            resolve(found);
          } else if (Date.now() - started > 8000) {
            clearInterval(timer);
            const current = document.querySelector('.dup-seek-input');
            reject(new Error('seek slider never became usable: ' + (current ? 'max=' + current.max + ' disabled=' + current.disabled : 'missing')));
          }
        }, 100);
      });
      result.slider = { max: slider.max, disabled: slider.disabled, value: slider.value };

      const target = Math.max(1, video.duration * 0.6);
      const seeked = new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('seeked did not fire')), 8000);
        video.addEventListener('seeked', () => { clearTimeout(timer); resolve(); }, { once: true });
        video.addEventListener('error', () => { clearTimeout(timer); reject(new Error('media error during seek')); }, { once: true });
      });
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(slider, String(target));
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      slider.dispatchEvent(new Event('change', { bubbles: true }));
      result.assigned = Number(slider.value);
      await seeked;
      result.currentTime = video.currentTime;
      result.passed = Math.abs(video.currentTime - target) < 2;
      result.steps.push('seek completed');

      // A remount (what the sidebar does on a resource reload) must keep the position.
      await sleep(900);
      root.render(null);
      await sleep(400);
      root.render(window.React.createElement(body, props));
      const again = await new Promise((resolve, reject) => {
        const started = Date.now();
        const timer = setInterval(() => {
          const found = document.querySelector('video, audio');
          if (found && found.readyState >= 1) { clearInterval(timer); resolve(found); }
          else if (Date.now() - started > 8000) { clearInterval(timer); reject(new Error('remounted media never became ready')); }
        }, 50);
      });
      await sleep(600);
      result.remount = { currentTime: again.currentTime, expected: target };
      result.remountOk = Math.abs(again.currentTime - target) < 3;
      result.steps.push(result.remountOk ? 'position restored after remount' : 'position LOST after remount');
    } catch (error) {
      result.error = String(error && error.message || error);
      result.passed = false;
    }
    window.__result = result;
  })();
</script></body></html>`;

const log = [];
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1:18100');
  if (url.pathname === '/harness') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
    return;
  }
  if (url.pathname === '/vendor/react.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    res.end(reactSource);
    return;
  }
  if (url.pathname === '/vendor/react-dom.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    res.end(reactDomSource);
    return;
  }
  if (url.pathname === '/plugin.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    res.end(fs.readFileSync(path.join(root, 'lib', 'client.js')));
    return;
  }
  if (url.pathname === '/__log') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(log));
    return;
  }
  const route = routes.get(url.pathname);
  if (!route) {
    res.writeHead(404).end('not found');
    return;
  }
  log.push({ method: req.method, range: req.headers.range });
  Promise.resolve(route.handler(req, res)).catch(() => {
    if (!res.headersSent) res.writeHead(500).end('error');
  });
});
await new Promise((resolve) => server.listen(18100, '127.0.0.1', resolve));

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-preview-ui-'));
const child = spawn(edge, [
  '--headless=new', '--disable-gpu', '--mute-audio', '--no-first-run', '--no-default-browser-check',
  '--autoplay-policy=no-user-gesture-required',
  `--user-data-dir=${profile}`, '--remote-debugging-port=9334', 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class Cdp {
  constructor(url) {
    this.socket = new WebSocket(url);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.socket.addEventListener('open', () => resolve());
      this.socket.addEventListener('error', () => reject(new Error('websocket error')));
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
  let version;
  for (let i = 0; i < 60 && version === undefined; i += 1) {
    try {
      const response = await fetch('http://127.0.0.1:9334/json/version');
      if (response.ok) version = await response.json();
    } catch {
      await sleep(250);
    }
  }
  if (!version) throw new Error('CDP did not start');
  const browser = new Cdp(version.webSocketDebuggerUrl);
  const target = await browser.send('Target.createTarget', { url: 'http://127.0.0.1:18100/harness' });
  await sleep(1200);
  const list = await (await fetch('http://127.0.0.1:9334/json/list')).json();
  const page = list.find((entry) => entry.id === target.targetId) ?? list.find((entry) => entry.url.includes('/harness'));
  if (!page) throw new Error('page target missing');
  const session = new Cdp(page.webSocketDebuggerUrl);
  await session.send('Runtime.enable');
  let result;
  for (let i = 0; i < 60; i += 1) {
    const evaluation = await session.send('Runtime.evaluate', { expression: 'window.__result', returnByValue: true });
    result = evaluation.result?.value;
    if (result !== undefined && result !== null) break;
    await sleep(300);
  }
  const requests = await (await fetch('http://127.0.0.1:18100/__log')).json();
  console.log('media requests:', JSON.stringify(requests));
  console.log('result:', JSON.stringify(result, null, 1));
  if (!result || result.passed !== true || result.remountOk !== true) code = 1;
} catch (error) {
  console.error('failed:', error.message);
  code = 1;
} finally {
  child.kill();
  server.close();
  await sleep(600);
  try {
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
  } catch {
    // Edge may still hold a lock; the temp directory is disposable.
  }
}
process.exitCode = code;
