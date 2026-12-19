/** Small text-format previews: TOML trees, Intel HEX dumps, and images Chromium only decodes through a URL. */

/** Tolerant TOML subset parser: tables, arrays of tables, dotted keys, strings, numbers, booleans, arrays, inline tables. */
function parseToml(text) {
  const root = {};
  let current = root;
  const stripComment = (line) => {
    let quote = '';
    for (let index = 0; index < line.length; index += 1) {
      const char = line[index];
      if (quote) {
        if (char === '\\' && (quote === '"' || quote === "'")) index += 1;
        else if (char === quote) quote = '';
      } else if (char === '"' || char === "'") {
        quote = char;
      } else if (char === '#') {
        return line.slice(0, index);
      }
    }
    return line;
  };
  const unquote = (value) => {
    const trimmed = value.trim();
    if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
      const inner = trimmed.slice(1, -1);
      return trimmed.startsWith("'") ? inner : inner.replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    }
    return undefined;
  };
  const parseValue = (raw) => {
    const value = raw.trim();
    const quoted = unquote(value);
    if (quoted !== undefined) return quoted;
    if (value === 'true') return true;
    if (value === 'false') return false;
    if (value.startsWith('[') && value.endsWith(']')) {
      const inner = value.slice(1, -1).trim();
      if (!inner) return [];
      return splitTopLevel(inner).map(parseValue);
    }
    if (value.startsWith('{') && value.endsWith('}')) {
      const object = {};
      for (const part of splitTopLevel(value.slice(1, -1))) {
        const equals = part.indexOf('=');
        if (equals === -1) continue;
        object[part.slice(0, equals).trim()] = parseValue(part.slice(equals + 1));
      }
      return object;
    }
    if (/^[+-]?\d[\d_]*$/.test(value)) return Number(value.replace(/_/g, ''));
    if (/^[+-]?(\d[\d_]*)?\.\d[\d_]*([eE][+-]?\d+)?$/.test(value) || /^[+-]?\d[\d_]*[eE][+-]?\d+$/.test(value)) return Number(value.replace(/_/g, ''));
    if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value;
    return value;
  };
  const splitTopLevel = (text_) => {
    const parts = [];
    let depth = 0;
    let quote = '';
    let start = 0;
    for (let index = 0; index < text_.length; index += 1) {
      const char = text_[index];
      if (quote) {
        if (char === '\\') index += 1;
        else if (char === quote) quote = '';
      } else if (char === '"' || char === "'") quote = char;
      else if (char === '[' || char === '{') depth += 1;
      else if (char === ']' || char === '}') depth -= 1;
      else if (char === ',' && depth === 0) {
        parts.push(text_.slice(start, index));
        start = index + 1;
      }
    }
    parts.push(text_.slice(start));
    return parts.map((part) => part.trim()).filter((part) => part !== '');
  };
  const descend = (path) => {
    let node = root;
    for (const key of path) {
      if (Array.isArray(node[key])) node = node[key][node[key].length - 1];
      else if (typeof node[key] !== 'object' || node[key] === null) node[key] = {};
      node = node[key];
    }
    return node;
  };

  for (const rawLine of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = stripComment(rawLine).trim();
    if (!line) continue;
    if (line.startsWith('[[') && line.endsWith(']]')) {
      const path = line.slice(2, -2).split('.').map((part) => part.trim().replace(/^["']|["']$/g, ''));
      const parent = descend(path.slice(0, -1));
      const key = path[path.length - 1];
      if (!Array.isArray(parent[key])) parent[key] = [];
      const table = {};
      parent[key].push(table);
      current = table;
      continue;
    }
    if (line.startsWith('[') && line.endsWith(']')) {
      const path = line.slice(1, -1).split('.').map((part) => part.trim().replace(/^["']|["']$/g, ''));
      current = descend(path);
      continue;
    }
    const equals = line.indexOf('=');
    if (equals === -1) continue;
    const keyPath = line.slice(0, equals).split('.').map((part) => part.trim().replace(/^["']|["']$/g, ''));
    const value = parseValue(line.slice(equals + 1));
    const parent = current;
    let node = parent;
    for (const branch of keyPath.slice(0, -1)) {
      if (typeof node[branch] !== 'object' || node[branch] === null) node[branch] = {};
      node = node[branch];
    }
    node[keyPath[keyPath.length - 1]] = value;
  }
  return root;
}

function flattenToml(value, prefix, rows) {
  if (Array.isArray(value)) {
    rows.push({ key: prefix, value: `${value.length} 项`, raw: JSON.stringify(value) });
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      flattenToml(child, prefix ? `${prefix}.${key}` : key, rows);
    }
    return;
  }
  rows.push({ key: prefix, value: typeof value === 'string' ? value : String(value), raw: JSON.stringify(value) });
}

function TomlBody(props) {
  const t = makeT(props);
  const text = props.content?.kind === 'text' ? String(props.content.text ?? '') : decodeText(props.content?.data);
  const name = baseName(props.resourceAddress?.path ?? props.resourceAddress ?? '');
  const [view, setView] = React.useState('tree');
  let rows = [];
  let failed = '';
  try {
    rows = [];
    flattenToml(parseToml(text), '', rows);
  } catch (error) {
    failed = String(error?.message ?? error);
  }
  return h('div', { className: 'dup-body' },
    h(MetaBar, { name, items: [t('toml.title')] }),
    h('div', { className: 'dup-toolbar' },
      h('button', { type: 'button', className: cx('dup-toggle', view === 'tree' && 'is-on'), onClick: () => setView('tree') }, t('subtitle.parsed')),
      h('button', { type: 'button', className: cx('dup-toggle', view === 'raw' && 'is-on'), onClick: () => setView('raw') }, t('subtitle.raw'))),
    h('div', { className: 'dup-scroll' },
      failed
        ? h('pre', { className: 'dup-pre' }, text)
        : view === 'raw'
          ? h('pre', { className: 'dup-pre' }, text)
          : h('table', { className: 'dup-table' },
              h('thead', null, h('tr', null, h('th', null, 'Key'), h('th', null, 'Value'))),
              h('tbody', null, rows.map((row, index) => h('tr', { key: index },
                h('td', { className: 'dup-mono' }, row.key),
                h('td', { className: 'dup-mono' }, row.value)))))));
}

/** Intel HEX → contiguous memory segments. */
function parseIntelHex(text) {
  const segments = [];
  const records = [];
  let upper = 0;
  let bad = 0;
  const bytesByAddress = new Map();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith(':')) continue;
    const bytes = [];
    for (let index = 1; index + 1 < line.length; index += 2) bytes.push(Number.parseInt(line.slice(index, index + 2), 16));
    if (bytes.length < 5) continue;
    const length = bytes[0];
    const address = (bytes[1] << 8) | bytes[2];
    const type = bytes[3];
    const data = bytes.slice(4, 4 + length);
    const checksum = bytes[4 + length];
    const sum = bytes.slice(0, 4 + length).reduce((total, value) => total + value, 0);
    const ok = ((sum + checksum) & 0xff) === 0;
    if (!ok) bad += 1;
    records.push({ address, type, length, ok });
    const base = upper + address;
    if (type === 0) {
      data.forEach((value, offset) => bytesByAddress.set(base + offset, value));
    } else if (type === 2 && data.length === 2) {
      upper = ((data[0] << 8) | data[1]) << 4;
    } else if (type === 4 && data.length === 2) {
      upper = ((data[0] << 8) | data[1]) << 16;
    }
  }
  const addresses = [...bytesByAddress.keys()].sort((left, right) => left - right);
  let current = null;
  for (const address of addresses) {
    if (!current || address !== current.end) {
      current = { start: address, end: address + 1, bytes: [] };
      segments.push(current);
    }
    current.bytes.push(bytesByAddress.get(address));
    current.end = address + 1;
  }
  return { segments, records, bad };
}

function HexDump(props) {
  const { segment } = props;
  const lines = [];
  for (let offset = 0; offset < segment.bytes.length; offset += 16) {
    const slice = segment.bytes.slice(offset, offset + 16);
    const hex = slice.map((value) => value.toString(16).padStart(2, '0')).join(' ').padEnd(47, ' ');
    const ascii = slice.map((value) => (value >= 32 && value < 127 ? String.fromCharCode(value) : '.')).join('');
    lines.push(`${(segment.start + offset).toString(16).padStart(8, '0')}  ${hex}  ${ascii}`);
  }
  return h('pre', { className: 'dup-hexdump' }, lines.join('\n'));
}

function HexBody(props) {
  const t = makeT(props);
  const text = props.content?.kind === 'text' ? String(props.content.text ?? '') : decodeText(props.content?.data);
  const name = baseName(props.resourceAddress?.path ?? props.resourceAddress ?? '');
  let parsed;
  try {
    parsed = parseIntelHex(text);
  } catch {
    parsed = { segments: [], records: [], bad: 0 };
  }
  const total = parsed.segments.reduce((sum, segment) => sum + segment.bytes.length, 0);
  return h('div', { className: 'dup-body' },
    h(MetaBar, {
      name,
      items: [`${parsed.records.length} ${t('hex.records')}`, fmtSize(total), parsed.bad ? `${parsed.bad} ${t('hex.checksumBad')}` : ''],
    }),
    h('div', { className: 'dup-scroll' },
      parsed.segments.length === 0
        ? h(Notice, { title: t('hex.title'), text: text.slice(0, 400) })
        : parsed.segments.map((segment, index) => h('div', { key: index },
            h('div', { className: 'dup-toolbar' },
              h('span', { className: 'dup-metabar-item' }, `0x${segment.start.toString(16)} – 0x${(segment.end - 1).toString(16)} · ${fmtSize(segment.bytes.length)}`)),
            h(HexDump, { segment })))));
}

/** AVIF / HEIC / TIFF / JPEG XL: let the browser decode through the host route, explain when it cannot. */
function ImageBody(props) {
  const t = makeT(props);
  const { path: filePath } = useHostPath(props);
  const [failed, setFailed] = React.useState(false);
  const name = baseName(filePath || props.resourceAddress?.path || props.resourceAddress || '');
  if (!filePath) {
    return h(Notice, { title: t('media.noPath'), text: String(props.resourceAddress ?? '') });
  }
  const src = routeUrl('/media', { p: filePath });
  if (failed) {
    return h('div', { className: 'dup-body' },
      h(MetaBar, { name, items: [extOf(name).toUpperCase()] }),
      h(Notice, { title: t('image.failed'), text: name },
        h('a', { className: 'dup-button', href: `${src}&dl=1` }, t('media.download'))));
  }
  return h('div', { className: 'dup-body' },
    h(MetaBar, { name, items: [extOf(name).toUpperCase()] }),
    h('div', { className: 'dup-scroll', style: { background: 'var(--dsw-surface-sunken, #111)' } },
      h('div', { className: 'dup-pad', style: { display: 'flex', justifyContent: 'center' } },
        h('img', {
          src,
          alt: name,
          onError: () => setFailed(true),
          style: { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' },
        }))));
}
