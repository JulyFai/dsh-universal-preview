/**
 * Archive reader smoke test with in-memory fixtures, so the repository is self-contained.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const dir = path.join(root, 'src', 'client');
const code = fs.readdirSync(dir).filter((n) => n.endsWith('.js')).sort().map((n) => fs.readFileSync(path.join(dir, n), 'utf8')).join('\n');
const ReactStub = { createElement: () => null, useState: (v) => [v, () => {}], useEffect() {}, useRef: (v) => ({ current: v }), useCallback: (f) => f, useMemo: (f) => f() };
const api = new Function('React', 'h', 'document', 'window', `${code}\nreturn { readZip, readTar, entriesOf, sniffArchive };`)(ReactStub, () => null, undefined, undefined);

const results = [];
const check = (name, ok, detail = '') => results.push({ name, ok: Boolean(ok), detail });

/** Build a zip with stored (uncompressed) entries: enough to exercise the central directory reader. */
function makeZip(files) {
  const chunks = [];
  const central = [];
  let offset = 0;
  const encoder = new TextEncoder();
  for (const [name, content] of Object.entries(files)) {
    const nameBytes = encoder.encode(name);
    const data = encoder.encode(content);
    const crc = zlib.crc32 ? zlib.crc32(data) : 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, Buffer.from(nameBytes), Buffer.from(data));
    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(20, 6);
    header.writeUInt16LE(0, 8);
    header.writeUInt16LE(0, 10);
    header.writeUInt16LE(0, 12);
    header.writeUInt16LE(0, 14);
    header.writeUInt32LE(crc, 16);
    header.writeUInt32LE(data.length, 20);
    header.writeUInt32LE(data.length, 24);
    header.writeUInt16LE(nameBytes.length, 28);
    header.writeUInt16LE(0, 30);
    header.writeUInt16LE(0, 32);
    header.writeUInt16LE(0, 34);
    header.writeUInt16LE(0, 36);
    header.writeUInt32LE(0, 38);
    header.writeUInt32LE(offset, 42);
    central.push(header, Buffer.from(nameBytes));
    offset += local.length + nameBytes.length + data.length;
  }
  const centralBuffer = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(centralBuffer.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return new Uint8Array(Buffer.concat([...chunks, centralBuffer, end]));
}

/** Build an uncompressed ustar archive. */
function makeTar(files) {
  const blocks = [];
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content);
    const header = Buffer.alloc(512);
    header.write(name, 0, 'utf8');
    header.write('0000644\0', 100);
    header.write('0000000\0', 108);
    header.write('0000000\0', 116);
    header.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124);
    header.write('00000000000\0', 136);
    header.write('        ', 148);
    header.write('0', 156);
    header.write('ustar\0', 257);
    header.write('00', 263);
    let sum = 0;
    for (const byte of header) sum += byte;
    header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
    blocks.push(header, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  blocks.push(Buffer.alloc(1024));
  return new Uint8Array(Buffer.concat(blocks));
}

const zip = makeZip({ 'a.txt': 'hello', 'dir/b.md': '# title' });
check('zip magic', api.sniffArchive(zip) === 'zip');
const zipEntries = api.readZip(zip);
check('zip entries', zipEntries.length === 2 && zipEntries[1].name === 'dir/b.md', JSON.stringify(zipEntries.map((e) => e.name)));
const first = zipEntries[0];
const firstData = await first.open();
check('zip entry bytes', new TextDecoder().decode(firstData) === 'hello', new TextDecoder().decode(firstData));

const tar = makeTar({ 'x.txt': 'tar body' });
const tarEntries = api.readTar(tar);
check('tar entries', tarEntries.length === 1 && tarEntries[0].name === 'x.txt', JSON.stringify(tarEntries.map((e) => e.name)));
check('tar bytes', new TextDecoder().decode(await tarEntries[0].open()) === 'tar body');

const tgz = new Uint8Array(zlib.gzipSync(Buffer.from(tar)));
const parsed = await api.entriesOf(tgz);
check('tgz kind', parsed.kind === 'tar.gz', parsed.kind);
check('tgz entries', parsed.entries.length === 1, String(parsed.entries.length));

const failed = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.name}${r.detail && !r.ok ? ` — ${r.detail}` : ''}`);
if (failed.length) {
  console.error(`${failed.length} failing`);
  process.exitCode = 1;
} else {
  console.log('all archive checks passed');
}
