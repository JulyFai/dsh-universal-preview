/**
 * dsh-universal-preview — Host half.
 *
 * Serves one authenticated, Range-capable byte route the browser previews use for
 * anything the built-in preview cannot read as text or bytes: video, audio and the
 * image formats Chromium only decodes through an <img> URL (AVIF and friends), plus
 * sibling subtitle files next to a media file.
 *
 * Everything else this plugin previews is decoded in the browser from the bytes the
 * sidebar document tab already loads, so the host stays tiny on purpose.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream/promises';

/** Service this plugin needs from the host; without a web server there is nothing to serve. */
export const inject = ['webServer'];

const BASE = '/dsh-universal-preview';
const MEDIA_ROUTE = `${BASE}/media`;
const SUBTITLE_ROUTE = `${BASE}/subtitle`;
const OPEN_ROUTE = `${BASE}/open`;

/** Suffixes `open` is allowed to hand to the desktop: media and images only. */
const OPENABLE_EXTENSIONS = new Set([
  'mp4', 'm4v', 'mov', 'webm', 'ogv', 'mkv', '3gp', 'avi', 'wmv', 'flv', 'ts', 'mpg', 'mpeg',
  'mp3', 'wav', 'ogg', 'oga', 'opus', 'm4a', 'aac', 'flac', 'weba', 'wma', 'aiff', 'aif', 'amr', 'mka',
  'avif', 'heic', 'heif', 'tif', 'tiff', 'jxl',
]);

/** Extension → Content-Type. Only entries that matter for inline preview need to be exact. */
const MIME = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  ogv: 'video/ogg',
  mkv: 'video/x-matroska',
  '3gp': 'video/3gpp',
  avi: 'video/x-msvideo',
  wmv: 'video/x-ms-wmv',
  flv: 'video/x-flv',
  ts: 'video/mp2t',
  mpg: 'video/mpeg',
  mpeg: 'video/mpeg',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  weba: 'audio/webm',
  wma: 'audio/x-ms-wma',
  aiff: 'audio/aiff',
  aif: 'audio/aiff',
  amr: 'audio/amr',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  jxl: 'image/jxl',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  vtt: 'text/vtt',
  srt: 'text/plain; charset=utf-8',
  ass: 'text/plain; charset=utf-8',
  ssa: 'text/plain; charset=utf-8',
  epub: 'application/epub+zip',
  zip: 'application/zip',
  pdf: 'application/pdf',
};

function contentTypeOf(file) {
  const ext = path.extname(file).slice(1).toLowerCase();
  return MIME[ext] ?? 'application/octet-stream';
}

function reply(res, status, text, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(text);
}

/** Parse a single `bytes=` range; `null` means "serve the whole file". */
function parseRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (match === null) return null;
  const [, rawStart, rawEnd] = match;
  let start;
  let end;
  if (rawStart === '') {
    if (rawEnd === '') return null;
    const suffix = Number(rawEnd);
    if (!Number.isFinite(suffix) || suffix <= 0) return undefined;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(rawStart);
    end = rawEnd === '' ? size - 1 : Number(rawEnd);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return undefined;
    end = Math.min(end, size - 1);
  }
  if (start > end || start >= size) return undefined;
  return { start, end };
}

/**
 * Resolve the requested path to a real file path, refusing directories and broken links.
 * @param raw - the `p` query parameter.
 * @returns the realpath, or undefined when it is not a readable regular file.
 */
async function resolveFile(raw) {
  if (typeof raw !== 'string' || raw === '' || raw.includes('\u0000')) return undefined;
  try {
    const real = await fsp.realpath(raw);
    const stat = await fsp.stat(real);
    if (!stat.isFile()) return undefined;
    return { real, stat };
  } catch {
    return undefined;
  }
}

async function serveMedia(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return reply(res, 405, 'method not allowed', { Allow: 'GET, HEAD' });
  }
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  const resolved = await resolveFile(url.searchParams.get('p') ?? '');
  if (resolved === undefined) return reply(res, 404, 'not found');
  const { real, stat } = resolved;
  const size = stat.size;
  const type = contentTypeOf(real);
  const headers = {
    'Content-Type': type,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
  const range = parseRange(req.headers.range, size);
  if (range === undefined) {
    return reply(res, 416, 'range not satisfiable', { 'Content-Range': `bytes */${size}` });
  }
  const download = url.searchParams.get('dl') === '1';
  if (download) {
    headers['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(real))}`;
  }
  if (range === null) {
    headers['Content-Length'] = String(size);
    res.writeHead(200, headers);
    if (req.method === 'HEAD') return res.end();
    let handle;
    try {
      handle = await fsp.open(real, 'r');
      await pipeline(handle.createReadStream(), res);
    } catch {
      if (!res.headersSent) reply(res, 500, 'read failed');
      else res.destroy();
    } finally {
      await handle?.close().catch(() => {});
    }
    return;
  }
  headers['Content-Length'] = String(range.end - range.start + 1);
  headers['Content-Range'] = `bytes ${range.start}-${range.end}/${size}`;
  res.writeHead(206, headers);
  if (req.method === 'HEAD') return res.end();
  let handle;
  try {
    handle = await fsp.open(real, 'r');
    await pipeline(handle.createReadStream({ start: range.start, end: range.end }), res);
  } catch {
    if (!res.headersSent) reply(res, 500, 'read failed');
    else res.destroy();
  } finally {
    await handle?.close().catch(() => {});
  }
}

/** Pick the subtitle file that belongs to a media file: same stem, `.vtt` before `.srt`. */
async function subtitleFor(mediaFile) {
  const dir = path.dirname(mediaFile);
  const stem = path.basename(mediaFile, path.extname(mediaFile));
  const candidates = [];
  for (const ext of ['vtt', 'srt']) {
    candidates.push(path.join(dir, `${stem}.${ext}`));
  }
  try {
    const entries = await fsp.readdir(dir);
    for (const entry of entries.sort()) {
      const lower = entry.toLowerCase();
      if (!lower.startsWith(`${stem.toLowerCase()}.`)) continue;
      if (lower.endsWith('.vtt') || lower.endsWith('.srt')) {
        candidates.push(path.join(dir, entry));
      }
    }
  } catch {
    // An unreadable directory simply means "no sibling subtitle".
  }
  for (const candidate of candidates) {
    try {
      const stat = await fsp.stat(candidate);
      if (stat.isFile() && stat.size <= 5 * 1024 * 1024) return candidate;
    } catch {
      // keep looking
    }
  }
  return undefined;
}

function srtToVtt(text) {
  const body = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
  return `WEBVTT\n\n${body}`;
}

async function serveSubtitle(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return reply(res, 405, 'method not allowed', { Allow: 'GET, HEAD' });
  }
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  const resolved = await resolveFile(url.searchParams.get('p') ?? '');
  if (resolved === undefined) return reply(res, 404, 'not found');
  const subtitle = await subtitleFor(resolved.real);
  if (subtitle === undefined) return reply(res, 404, 'no subtitle');
  let text;
  try {
    text = await fsp.readFile(subtitle, 'utf8');
  } catch {
    return reply(res, 500, 'read failed');
  }
  const body = /\.vtt$/i.test(subtitle) ? text : srtToVtt(text);
  res.writeHead(200, {
    'Content-Type': 'text/vtt; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(req.method === 'HEAD' ? undefined : body);
}

function json(res, value, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

/** Refuse a POST that a page on another origin forged: check Fetch metadata, then Origin. */
function sameOriginPost(req) {
  const site = req.headers['sec-fetch-site'];
  if (site === 'cross-site' || site === 'same-site') return false;
  const origin = req.headers.origin;
  if (origin === undefined) return true; // native clients may omit Origin
  const host = req.headers.host;
  return origin === `http${req.socket.encrypted ? 's' : ''}://${host}`;
}

/** Hand a media or image file to the operating system's default application. */
function openWithSystem(file) {
  const options = { detached: true, stdio: 'ignore', windowsHide: true };
  if (process.platform === 'win32') {
    // `cmd /c start "" "<file>"`: the empty argument is the window title, which
    // keeps a path containing spaces from being read as one.
    spawn('cmd.exe', ['/c', 'start', '', file], options).unref();
  } else if (process.platform === 'darwin') {
    spawn('open', [file], options).unref();
  } else {
    spawn('xdg-open', [file], options).unref();
  }
}

async function readJsonBody(req, limit = 65536) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) {
      req.resume();
      throw new RangeError('body too large');
    }
    chunks.push(chunk);
  }
  const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  return body;
}

async function serveOpen(req, res) {
  if (req.method !== 'POST') return reply(res, 405, 'method not allowed', { Allow: 'POST' });
  if (!sameOriginPost(req)) return json(res, { error: 'forbidden' }, 403);
  if ((req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase() !== 'application/json') {
    return json(res, { error: 'expected JSON' }, 415);
  }
  let requested;
  try {
    const body = await readJsonBody(req);
    requested = typeof body?.path === 'string' ? body.path : '';
  } catch (error) {
    return json(res, { error: error instanceof RangeError ? 'body too large' : 'invalid body' }, error instanceof RangeError ? 413 : 400);
  }
  const resolved = await resolveFile(requested);
  if (resolved === undefined) return json(res, { error: 'not found' }, 404);
  if (!OPENABLE_EXTENSIONS.has(path.extname(resolved.real).slice(1).toLowerCase())) {
    return json(res, { error: 'extension not openable' }, 403);
  }
  try {
    openWithSystem(resolved.real);
  } catch (error) {
    return json(res, { error: String(error?.message ?? error) }, 500);
  }
  return json(res, { ok: true, path: resolved.real });
}

/**
 * Register the byte routes.
 * @param ctx - host Cordis context with `webServer` present.
 */
export function apply(ctx) {
  const routes = [
    [MEDIA_ROUTE, (req, res) => serveMedia(req, res)],
    [SUBTITLE_ROUTE, (req, res) => serveSubtitle(req, res)],
    [OPEN_ROUTE, (req, res) => serveOpen(req, res)],
  ];
  for (const [route, handler] of routes) {
    ctx.effect(
      () =>
        ctx.webServer.register({
          kind: 'exact',
          path: route,
          auth: 'required',
          handler,
        }),
      `dsh-universal-preview: ${route}`,
    );
  }
}

export { BASE, MEDIA_ROUTE, SUBTITLE_ROUTE };
export { OPEN_ROUTE };
