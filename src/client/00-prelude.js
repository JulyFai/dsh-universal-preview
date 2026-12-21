/**
 * dsh-universal-preview — browser bundle source (concatenated by scripts/build.mjs).
 *
 * Everything below runs inside the module-loader factory; `h`, `React`, `require`
 * come from the wrapper in scripts/build.mjs.
 */

/** Locale namespace of this plugin. */
const NS = 'dshUniversalPreview';
/** Route base of the host byte server (must match lib/index.js). */
const ROUTE_BASE = '/dsh-universal-preview';
/** Built-in sidebar preview reads at most 32 MiB per file; keep the same ceiling in mind. */
const BYTES_LIMIT = 32 * 1024 * 1024;

/** Chinese strings; the English table fills the gaps for non-Chinese locales. */
const ZH = {
  'media.video': '视频',
  'media.audio': '音频',
  'media.errorTitle': '播放器没能播放这个文件',
  'media.errorHint': '先点一次「重试」——文件还没写完、下载被打断、或者只是浏览器缓存了失败状态时，重试就能起来。仍然不行再用系统播放器打开，或先转成 mp4 / m4a。',
  'media.retry': '重试',
  'media.openSystem': '用系统播放器打开',
  'media.opening': '正在打开…',
  'media.opened': '已交给系统程序',
  'media.openFailed': '打不开',
  'media.errCode': '媒体错误',
  'media.errHttp': '接口返回',
  'media.errProbeFailed': '探测失败',
  'media.errAudioFormat': '音频格式',
  'media.errNetworkState': '网络状态',
  'media.errorAborted': '加载被中断',
  'media.errorNetwork': '网络错误',
  'media.errorDecode': '解码失败',
  'media.errorUnsupported': '编码不受支持',
  'media.errorUnknown': '未知错误',
  'media.download': '下载文件',
  'media.preparing': '正在准备预览…',
  'media.noPath': '找不到这个文件的路径。',
  'media.subtitle': '字幕',
  'media.play': '播放',
  'media.pause': '暂停',
  'media.mute': '静音',
  'media.unmute': '取消静音',
  'media.fullscreen': '全屏',
  'media.seek': '播放进度',
  'media.volume': '音量',
  'media.seekable': '可拖',
  'media.seekableHint': '播放器报告的可跳转区间；为空说明宿主没有给出可拖动范围。',
  'media.noDuration': '还没拿到时长，进度条暂时不能拖。',
  'media.seekFailed': '这次跳转没有生效：浏览器没有收到 seek 结果，换条时间轴再试或看控制台。',
  'media.seekRefused': '这次跳转被浏览器拒绝了（元素不接受新的播放位置）。再点一次，或先让它播几秒再拖。',
  'media.seekUnavailable': '浏览器还没拿到可跳转范围，已改用媒体片段方式重新加载这个位置。',
  'archive.title': '压缩包',
  'archive.entry': '条目',
  'archive.back': '返回列表',
  'archive.empty': '这个压缩包里没有可读的条目。',
  'archive.binary': '二进制条目，无法预览。',
  'archive.tooBig': '条目太大，只显示前 200 KB。',
  'archive.unsupported': '浏览器端暂不支持解压这种格式，请先解压为 zip / tar。',
  'archive.entries': '个条目',
  'font.title': '字体',
  'font.specimen': '样张',
  'font.family': '字体名',
  'font.size': '字号',
  'font.failed': '这个字体文件加载失败。',
  'subtitle.title': '字幕',
  'subtitle.cues': '条',
  'subtitle.raw': '原始文本',
  'subtitle.parsed': '时间轴',
  'subtitle.empty': '没有解析出字幕条目。',
  'model.title': '3D 模型',
  'model.reset': '复位',
  'model.wire': '线框',
  'model.info': '拖拽旋转 · 滚轮缩放 · 双击复位',
  'model.triangles': '三角面',
  'model.vertices': '顶点',
  'model.failed': '这个模型解析失败。',
  'toml.title': 'TOML',
  'hex.title': 'Intel HEX',
  'hex.records': '条记录',
  'hex.checksumBad': '校验和错误',
  'image.title': '图片',
  'image.failed': '浏览器解不了这个图片格式（HEIC / TIFF）。',
  'epub.title': 'EPUB',
  'epub.chapter': '章节',
  'epub.failed': '这个 EPUB 解析失败。',
  'common.binary': '无法预览的二进制文件',
  'common.tooBig': '文件超过 32 MB，预览器不会整份读入内存。',
  'common.download': '下载',
  'common.loading': '读取中…',
  'common.failed': '读取失败',
};

const EN = {
  'media.video': 'Video',
  'media.audio': 'Audio',
  'media.errorTitle': 'The player could not play this file',
  'media.errorHint': 'Try Retry first: a half-written file, an interrupted download, or a cached failure is usually fixed by it. If it still fails, open it in the system player or transcode to mp4 / m4a.',
  'media.retry': 'Retry',
  'media.openSystem': 'Open in system app',
  'media.opening': 'Opening…',
  'media.opened': 'Handed to the system app',
  'media.openFailed': 'Could not open',
  'media.errCode': 'Media error',
  'media.errHttp': 'Route response',
  'media.errProbeFailed': 'probe failed',
  'media.errAudioFormat': 'Audio format',
  'media.errNetworkState': 'Network state',
  'media.errorAborted': 'load aborted',
  'media.errorNetwork': 'network error',
  'media.errorDecode': 'decode error',
  'media.errorUnsupported': 'codec not supported',
  'media.errorUnknown': 'unknown error',
  'media.download': 'Download file',
  'media.preparing': 'Preparing preview…',
  'media.noPath': 'No path for this file.',
  'media.subtitle': 'Subtitles',
  'media.play': 'Play',
  'media.pause': 'Pause',
  'media.mute': 'Mute',
  'media.unmute': 'Unmute',
  'media.fullscreen': 'Fullscreen',
  'media.seek': 'Playback position',
  'media.volume': 'Volume',
  'media.seekable': 'Seekable',
  'media.seekableHint': 'Range the player reports as seekable; empty means the host returned none.',
  'media.noDuration': 'Duration is not known yet, so the seek bar stays disabled.',
  'media.seekFailed': 'That seek did not take effect: the browser never saw the result. Try the bar again or check the console.',
  'media.seekRefused': 'The browser refused that seek (the element does not accept a new position). Try again, or let it play a few seconds first.',
  'media.seekUnavailable': 'The browser has no seekable range yet; reloaded the file at that position through a media fragment instead.',
  'archive.title': 'Archive',
  'archive.entry': 'Entry',
  'archive.back': 'Back to list',
  'archive.empty': 'No readable entries in this archive.',
  'archive.binary': 'Binary entry; no preview.',
  'archive.tooBig': 'Entry too large; showing the first 200 KB.',
  'archive.unsupported': 'This archive format cannot be unpacked in the browser. Extract it to zip / tar first.',
  'archive.entries': 'entries',
  'font.title': 'Font',
  'font.specimen': 'Specimen',
  'font.family': 'Family',
  'font.size': 'Size',
  'font.failed': 'This font file failed to load.',
  'subtitle.title': 'Subtitles',
  'subtitle.cues': 'cues',
  'subtitle.raw': 'Raw text',
  'subtitle.parsed': 'Timeline',
  'subtitle.empty': 'No cues parsed.',
  'model.title': '3D model',
  'model.reset': 'Reset',
  'model.wire': 'Wireframe',
  'model.info': 'Drag to rotate · wheel to zoom · double-click to reset',
  'model.triangles': 'Triangles',
  'model.vertices': 'Vertices',
  'model.failed': 'This model could not be parsed.',
  'toml.title': 'TOML',
  'hex.title': 'Intel HEX',
  'hex.records': 'records',
  'hex.checksumBad': 'checksum error',
  'image.title': 'Image',
  'image.failed': 'Chromium cannot decode this image format (HEIC / TIFF).',
  'epub.title': 'EPUB',
  'epub.chapter': 'Chapter',
  'epub.failed': 'This EPUB could not be parsed.',
  'common.binary': 'Binary file without a preview',
  'common.tooBig': 'Larger than 32 MB; the previewer will not load it into memory.',
  'common.download': 'Download',
  'common.loading': 'Loading…',
  'common.failed': 'Read failed',
};

/** Bound translator; falls back to the Chinese table before the locale service is ready. */
function makeT(props) {
  const bound = typeof props?.t === 'function' ? props.t : undefined;
  return (key) => {
    if (bound !== undefined) {
      try {
        const value = bound(key);
        if (typeof value === 'string' && value !== key) return value;
      } catch {
        // fall through to the local table
      }
    }
    return ZH[key] ?? key;
  };
}

/** class names without a dependency */
function cx(...parts) {
  return parts.filter(Boolean).join(' ');
}

/** bytes from whatever the host handed us */
function toBytes(data) {
  if (data === undefined || data === null) return new Uint8Array(0);
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  return new Uint8Array(0);
}

function decodeText(data) {
  try {
    return new TextDecoder('utf-8', { fatal: false }).decode(toBytes(data));
  } catch {
    return '';
  }
}

function extOf(name) {
  const clean = String(name ?? '').split(/[?#]/)[0];
  const dot = clean.lastIndexOf('.');
  return dot === -1 ? '' : clean.slice(dot + 1).toLowerCase();
}

function baseName(p) {
  return String(p ?? '').split(/[\\/]/).pop() || String(p ?? '');
}

function fmtSize(n) {
  const value = Number(n);
  if (!Number.isFinite(value) || value < 0) return '';
  if (value >= 1024 * 1024 * 1024) return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  if (value >= 1024) return `${Math.round(value / 1024)} KB`;
  return `${value} B`;
}

function fmtTime(seconds) {
  const s = Math.max(0, Number(seconds) || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return h > 0 ? `${h}:${mm}:${String(sec).padStart(2, '0')}` : `${mm}:${String(sec).padStart(2, '0')}`;
}

/** Absolute URL for a host route (the Web shell is served from the origin root). */
function routeUrl(route, params) {
  const query = new URLSearchParams(params).toString();
  return `${ROUTE_BASE}${route}${query ? `?${query}` : ''}`;
}

/** A file address (`dsh-resource://…`) or plain path → the path it names, when it can be read locally. */
function pathOfAddress(resourceAddress) {
  if (typeof resourceAddress === 'string') {
    if (resourceAddress.startsWith('dsh-resource://file/')) {
      try {
        const rest = resourceAddress.slice('dsh-resource://file/'.length).split('/');
        const scope = rest[0];
        if (scope === 'session') return rest.slice(2).map(decodeURIComponent).join('/');
        if (scope === 'absolute') {
          const unc = rest[1] === '';
          const segs = (unc ? rest.slice(2) : rest.slice(1)).map(decodeURIComponent);
          if (!segs.length) return '';
          if (unc) return `//${segs.join('/')}`;
          return /^[A-Za-z]:$/.test(segs[0]) ? segs.join('/') : `/${segs.join('/')}`;
        }
        return '';
      } catch {
        return '';
      }
    }
    if (resourceAddress.startsWith('file://')) {
      try {
        return decodeURIComponent(resourceAddress.replace(/^file:\/\//, '')).replace(/^\/([A-Za-z]:\/)/, '$1');
      } catch {
        return '';
      }
    }
    return resourceAddress;
  }
  if (resourceAddress && typeof resourceAddress.path === 'string') return resourceAddress.path;
  return '';
}

/** Absolute host path when the host resolved the address, else the readable path from the address itself. */
function useHostPath(props) {
  const resource = typeof props.useResource === 'function' ? props.useResource(String(props.resourceAddress ?? '')) : undefined;
  const fromHost = resource?.value && typeof resource.value.absolutePath === 'string' ? resource.value.absolutePath : '';
  if (fromHost) return { path: fromHost, resource };
  const raw = pathOfAddress(props.resourceAddress);
  const absolute = /^([A-Za-z]:[\\/]|\/|\\\\)/.test(raw);
  return { path: absolute ? raw : '', resource };
}

/** Create an object URL for decoded bytes and revoke it on unmount. */
function useBlobUrl(data, type) {
  const [url, setUrl] = React.useState('');
  React.useEffect(() => {
    if (data === undefined || data === null) return undefined;
    let next = '';
    try {
      next = URL.createObjectURL(new Blob([toBytes(data)], { type: type || 'application/octet-stream' }));
    } catch {
      next = '';
    }
    setUrl(next);
    return () => {
      if (next) URL.revokeObjectURL(next);
    };
  }, [data, type]);
  return url;
}

/** Shared "empty / error / loading" card. */
function Notice(props) {
  return h('div', { className: 'dup-notice' },
    h('div', { className: 'dup-notice-title' }, props.title),
    props.text ? h('div', { className: 'dup-notice-text' }, props.text) : null,
    props.children ?? null);
}

/** A download link for the current file (bytes already in memory). */
function BytesDownload(props) {
  const url = useBlobUrl(props.data, props.type);
  if (!url) return null;
  return h('a', {
    className: 'dup-button',
    href: url,
    download: props.name || 'download',
  }, props.label || '下载');
}

/** Header strip shared by every body: name, size and an optional badge. */
function MetaBar(props) {
  return h('div', { className: 'dup-metabar' },
    h('span', { className: 'dup-metabar-name', title: props.name }, props.name),
    props.items ? props.items.filter(Boolean).map((item, index) => h('span', { key: index, className: 'dup-metabar-item' }, item)) : null,
    props.children ?? null);
}
