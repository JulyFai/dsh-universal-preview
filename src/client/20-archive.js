/** Archive preview: zip (jar/war/apk), tar, gzip, and a clear message for formats the browser cannot unpack. */

const ARCHIVE_ENTRY_LIMIT = 5000;
const ENTRY_INFLATE_LIMIT = 64 * 1024 * 1024;
const ENTRY_TEXT_LIMIT = 200 * 1024;

const TEXT_ENTRY_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'json', 'jsonc', 'yaml', 'yml', 'toml', 'ini', 'cfg', 'conf', 'env', 'log',
  'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'css', 'scss', 'html', 'htm', 'xml', 'svg', 'csv', 'tsv',
  'py', 'rb', 'go', 'rs', 'java', 'kt', 'c', 'h', 'cpp', 'hpp', 'cs', 'php', 'sh', 'bash', 'ps1',
  'bat', 'cmd', 'sql', 'graphql', 'proto', 'gradle', 'properties', 'gitignore', 'dockerfile', 'lock',
  'srt', 'vtt', 'ass', 'ssa', 'tex', 'rst', 'diff', 'patch', 'kicad_sch', 'kicad_pcb', 'hex', 'vcd',
]);

const IMAGE_ENTRY_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'avif', 'svg']);

function u16(view, offset) {
  return view.getUint16(offset, true);
}

function u32(view, offset) {
  return view.getUint32(offset, true);
}

/** Inflate raw DEFLATE bytes (zip method 8) with the platform decoder. */
async function inflateRaw(bytes) {
  if (typeof DecompressionStream !== 'function') throw new Error('DecompressionStream is unavailable');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

/** Inflate a gzip member with the platform decoder. */
async function gunzip(bytes) {
  if (typeof DecompressionStream !== 'function') throw new Error('DecompressionStream is unavailable');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

/**
 * Read the zip central directory.
 * @returns entries with an `open()` that inflates just that entry.
 */
function readZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i -= 1) {
    if (u32(view, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error('zip: end of central directory not found');
  const count = u16(view, eocd + 10);
  let offset = u32(view, eocd + 16);
  const entries = [];
  for (let index = 0; index < count && index < ARCHIVE_ENTRY_LIMIT; index += 1) {
    if (u32(view, offset) !== 0x02014b50) break;
    const method = u16(view, offset + 10);
    const compressedSize = u32(view, offset + 20);
    const size = u32(view, offset + 24);
    const nameLength = u16(view, offset + 28);
    const extraLength = u16(view, offset + 30);
    const commentLength = u16(view, offset + 32);
    const localOffset = u32(view, offset + 42);
    const name = new TextDecoder('utf-8').decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    const directory = name.endsWith('/');
    entries.push({
      name,
      size,
      directory,
      open: directory
        ? undefined
        : async () => {
            if (u32(view, localOffset) !== 0x04034b50) throw new Error('zip: bad local header');
            const localNameLength = u16(view, localOffset + 26);
            const localExtraLength = u16(view, localOffset + 28);
            const start = localOffset + 30 + localNameLength + localExtraLength;
            const raw = bytes.subarray(start, start + compressedSize);
            if (method === 0) return raw;
            if (method !== 8) throw new Error(`zip: unsupported compression method ${method}`);
            if (compressedSize > ENTRY_INFLATE_LIMIT) throw new Error('entry too large');
            return inflateRaw(raw);
          },
    });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/** Parse ustar headers. */
function readTar(bytes) {
  const entries = [];
  let offset = 0;
  const decoder = new TextDecoder('utf-8');
  const field = (start, length) => {
    const slice = bytes.subarray(start, start + length);
    const end = slice.indexOf(0);
    return decoder.decode(end === -1 ? slice : slice.subarray(0, end)).trim();
  };
  while (offset + 512 <= bytes.length && entries.length < ARCHIVE_ENTRY_LIMIT) {
    const name = field(offset, 100);
    if (!name) break;
    const prefix = field(offset + 345, 155);
    const fullName = prefix ? `${prefix}/${name}` : name;
    const size = Number.parseInt(field(offset + 124, 12) || '0', 8) || 0;
    const type = String.fromCharCode(bytes[offset + 156] || 48);
    const isDirectory = type === '5' || fullName.endsWith('/');
    const dataStart = offset + 512;
    if (!isDirectory && type === '0' && size > 0) {
      entries.push({
        name: fullName,
        size,
        directory: false,
        open: async () => bytes.subarray(dataStart, dataStart + size),
      });
    } else if (isDirectory) {
      entries.push({ name: fullName, size: 0, directory: true });
    }
    offset = dataStart + Math.ceil(size / 512) * 512;
  }
  return entries;
}

function looksLikeTar(bytes) {
  if (bytes.length < 512) return false;
  const magic = new TextDecoder('latin1').decode(bytes.subarray(257, 262));
  return magic === 'ustar';
}

function sniffArchive(bytes) {
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b) return 'zip';
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) return 'gzip';
  if (looksLikeTar(bytes)) return 'tar';
  if (bytes.length >= 6 && bytes[0] === 0x37 && bytes[1] === 0x7a) return '7z';
  if (bytes.length >= 4 && bytes[0] === 0x52 && bytes[1] === 0x61 && bytes[2] === 0x72 && bytes[3] === 0x21) return 'rar';
  return 'unknown';
}

async function entriesOf(bytes) {
  const kind = sniffArchive(bytes);
  if (kind === 'zip') return { kind, entries: readZip(bytes) };
  if (kind === 'tar') return { kind, entries: readTar(bytes) };
  if (kind === 'gzip') {
    const inflated = await gunzip(bytes);
    if (looksLikeTar(inflated)) return { kind: 'tar.gz', entries: readTar(inflated) };
    return { kind: 'gz', entries: [{ name: '(uncompressed)', size: inflated.length, directory: false, open: async () => inflated }] };
  }
  return { kind, entries: [] };
}

async function entryPreview(entry) {
  const ext = extOf(entry.name);
  if (IMAGE_ENTRY_EXTENSIONS.has(ext)) {
    const data = await entry.open();
    return { kind: 'image', data, type: `image/${ext === 'svg' ? 'svg+xml' : ext}` };
  }
  const data = await entry.open();
  const slice = data.length > ENTRY_TEXT_LIMIT ? data.subarray(0, ENTRY_TEXT_LIMIT) : data;
  const binary = slice.indexOf(0) !== -1 && !TEXT_ENTRY_EXTENSIONS.has(ext);
  if (!TEXT_ENTRY_EXTENSIONS.has(ext) && binary) return { kind: 'binary', size: data.length };
  return { kind: 'text', text: new TextDecoder('utf-8', { fatal: false }).decode(slice), truncated: data.length > slice.length };
}

/** One image entry inside an archive, decoded from its bytes. */
function EntryImage(props) {
  const url = useBlobUrl(props.data, props.type);
  if (!url) return h(Notice, { title: props.alt, text: '' });
  return h('img', { src: url, alt: props.alt, style: { maxWidth: '100%' } });
}

function ArchiveBody(props) {
  const t = makeT(props);
  const bytes = toBytes(props.content?.kind === 'bytes' ? props.content.data : undefined);
  const name = baseName(props.resourceAddress?.path ?? props.resourceAddress ?? '');
  const [state, setState] = React.useState({ phase: 'loading' });
  const [selected, setSelected] = React.useState(null);

  React.useEffect(() => {
    let cancelled = false;
    setState({ phase: 'loading' });
    setSelected(null);
    entriesOf(bytes)
      .then((parsed) => {
        if (cancelled) return;
        setState({ phase: 'ready', kind: parsed.kind, entries: parsed.entries });
      })
      .catch((error) => {
        if (!cancelled) setState({ phase: 'failed', message: String(error?.message ?? error) });
      });
    return () => {
      cancelled = true;
    };
  }, [bytes]);

  const openEntry = async (entry) => {
    setSelected({ entry, phase: 'loading' });
    try {
      const preview = await entryPreview(entry);
      setSelected({ entry, phase: 'ready', preview });
    } catch (error) {
      setSelected({ entry, phase: 'failed', message: String(error?.message ?? error) });
    }
  };

  const header = h(MetaBar, { name, items: state.phase === 'ready' ? [`${state.entries.length} ${t('archive.entries')}`, fmtSize(bytes.length)] : [fmtSize(bytes.length)] });

  if (state.phase === 'loading') {
    return h('div', { className: 'dup-body' }, header, h('div', { className: 'dup-center' }, t('common.loading')));
  }
  if (state.phase === 'failed') {
    return h('div', { className: 'dup-body' }, header, h(Notice, { title: t('archive.unsupported'), text: state.message },
      h(BytesDownload, { data: bytes, name, label: t('common.download') })));
  }
  if (state.kind === '7z' || state.kind === 'rar' || state.kind === 'unknown') {
    return h('div', { className: 'dup-body' }, header, h(Notice, { title: t('archive.unsupported'), text: name },
      h(BytesDownload, { data: bytes, name, label: t('common.download') })));
  }

  if (selected) {
    const back = h('div', { className: 'dup-breadcrumb' },
      h('button', { type: 'button', className: 'dup-link', onClick: () => setSelected(null) }, `← ${t('archive.back')}`),
      h('span', { className: 'dup-metabar-item' }, selected.entry.name));
    if (selected.phase === 'loading') {
      return h('div', { className: 'dup-body' }, header, back, h('div', { className: 'dup-center' }, t('common.loading')));
    }
    if (selected.phase === 'failed') {
      return h('div', { className: 'dup-body' }, header, back, h(Notice, { title: t('archive.binary'), text: selected.message }));
    }
    const preview = selected.preview;
    if (preview.kind === 'text') {
      return h('div', { className: 'dup-body' }, header, back,
        h('div', { className: 'dup-scroll' },
          h('pre', { className: 'dup-pre' }, preview.text),
          preview.truncated ? h('div', { className: 'dup-metabar-item dup-pad' }, t('archive.tooBig')) : null));
    }
    if (preview.kind === 'image') {
      return h('div', { className: 'dup-body' }, header, back,
        h('div', { className: 'dup-scroll dup-pad' },
          h(EntryImage, { data: preview.data, type: preview.type, alt: selected.entry.name })));
    }
    return h('div', { className: 'dup-body' }, header, back,
      h(Notice, { title: t('archive.binary'), text: `${fmtSize(preview.size ?? selected.entry.size)}` }));
  }

  const rows = state.entries.map((entry, index) => h('tr', {
    key: `${entry.name}-${index}`,
    className: entry.directory ? undefined : 'dup-row',
    onClick: entry.directory ? undefined : () => openEntry(entry),
  },
  h('td', { className: 'dup-mono' }, entry.directory ? `📁 ${entry.name}` : entry.name),
  h('td', { className: 'dup-metabar-item' }, entry.directory ? '' : fmtSize(entry.size))));

  return h('div', { className: 'dup-body' }, header,
    h('div', { className: 'dup-scroll' },
      h('table', { className: 'dup-table' },
        h('thead', null, h('tr', null, h('th', null, t('archive.entry')), h('th', null, ''))),
        h('tbody', null, rows))));
}
