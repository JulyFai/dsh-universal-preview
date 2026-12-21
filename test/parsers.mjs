/**
 * Parser smoke test: concatenate the browser sources inside a stub sandbox and
 * exercise the pure parsers against generated fixtures.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const dir = path.join(root, 'src', 'client');
const names = fs.readdirSync(dir).filter((n) => n.endsWith('.js')).sort();
const code = names.map((n) => fs.readFileSync(path.join(dir, n), 'utf8')).join('\n');

const ReactStub = {
  createElement() { return null; },
  useState(v) { return [v, () => {}]; },
  useEffect() {},
  useRef(v) { return { current: v }; },
  useCallback(f) { return f; },
  useMemo(f) { return f(); },
};

const factory = new Function('React', 'h', 'document', 'window', `${code}\nreturn {
  parseToml, parseIntelHex, readZip, readTar, sniffArchive, entriesOf,
  parseStlBinary, parseStlAscii, parseObj, parsePly, buildTriangles,
  parseSrtVtt, parseAss, htmlToText, joinPath, fmtSize, fmtTime,
  describeWav, mediaErrorText,
};`);

const api = factory(ReactStub, () => null, undefined, undefined);
const results = [];
const check = (name, condition, detail = '') => {
  results.push({ name, ok: Boolean(condition), detail });
};

// --- TOML ------------------------------------------------------------------
const toml = `
title = "DSH"
count = 3
ratio = 1.5
enabled = true
[owner]
name = "lead"
[[servers]]
host = "a"
[[servers]]
host = "b"
`;
const parsed = api.parseToml(toml);
check('toml scalar', parsed.title === 'DSH' && parsed.count === 3 && parsed.ratio === 1.5 && parsed.enabled === true, JSON.stringify(parsed));
check('toml table', parsed.owner?.name === 'lead', JSON.stringify(parsed.owner));
check('toml array tables', Array.isArray(parsed.servers) && parsed.servers.length === 2 && parsed.servers[1].host === 'b', JSON.stringify(parsed.servers));

// --- Intel HEX -------------------------------------------------------------
const hexText = [':10010000214601360121470136007EFE09D2190140', ':00000001FF'].join('\n');
const hex = api.parseIntelHex(hexText);
check('hex records', hex.records.length === 2, String(hex.records.length));
check('hex bytes', hex.segments.length === 1 && hex.segments[0].bytes.length === 16, JSON.stringify(hex.segments.map((s) => s.start)));

// --- STL -------------------------------------------------------------------
const stlAscii = `solid demo
facet normal 0 0 1
 outer loop
  vertex 0 0 0
  vertex 1 0 0
  vertex 0 1 0
 endloop
endfacet
endsolid demo`;
const stl = api.buildTriangles(new TextEncoder().encode(stlAscii), 'stl');
check('stl ascii', stl.positions.length === 9, String(stl.positions.length));

const binaryLength = 84 + 50;
const stlBin = new Uint8Array(binaryLength);
const view = new DataView(stlBin.buffer);
view.setUint32(80, 1, true);
let cursor = 84 + 12;
for (const value of [0, 0, 0, 1, 0, 0, 0, 1, 0]) {
  view.setFloat32(cursor, value, true);
  cursor += 4;
}
const stlB = api.parseStlBinary(stlBin);
check('stl binary', stlB.length === 9 && stlB[3] === 1, Array.from(stlB).join(','));

// --- OBJ -------------------------------------------------------------------
const obj = 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n';
const objTri = api.parseObj(obj);
check('obj triangle', objTri.length === 9, String(objTri.length));

// --- PLY -------------------------------------------------------------------
const plyAscii = `ply
format ascii 1.0
element vertex 3
property float x
property float y
property float z
element face 1
property list uchar int vertex_indices
end_header
0 0 0
1 0 0
0 1 0
3 0 1 2
`;
const ply = api.parsePly(new TextEncoder().encode(plyAscii));
check('ply ascii', ply.length === 9, String(ply.length));

// --- SRT/VTT ---------------------------------------------------------------
const srt = `1
00:00:01,000 --> 00:00:03,500
你好

2
00:00:04,000 --> 00:00:05,000
world
`;
const cues = api.parseSrtVtt(srt);
check('srt cues', cues.length === 2 && cues[0].end === 3.5, JSON.stringify(cues));

const ass = `[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,{\\i1}hi\\Nthere
`;
const assCues = api.parseAss(ass);
check('ass cues', assCues.length === 1 && assCues[0].text.includes('there'), JSON.stringify(assCues));

// --- HTML to text ----------------------------------------------------------
const text = api.htmlToText('<html><head><title>t</title></head><body><h1>Hi</h1><p>A &amp; B</p><script>x()</script></body></html>');
check('html text', text.includes('Hi') && text.includes('A & B') && !text.includes('x()'), JSON.stringify(text));

check('join path', api.joinPath('OEBPS', '../Text/a.xhtml') === 'Text/a.xhtml', api.joinPath('OEBPS', '../Text/a.xhtml'));

// --- WAV header description (used by the media error card) -----------------
const wavHeader = new Uint8Array(64);
const wavView = new DataView(wavHeader.buffer);
wavHeader.set(new TextEncoder().encode('RIFF'), 0);
wavView.setUint32(4, 12946602, true);
wavHeader.set(new TextEncoder().encode('WAVE'), 8);
wavHeader.set(new TextEncoder().encode('fmt '), 12);
wavView.setUint32(16, 16, true);
wavView.setUint16(20, 1, true);      // PCM
wavView.setUint16(22, 2, true);      // stereo
wavView.setUint32(24, 48000, true);  // 48 kHz
wavView.setUint32(28, 192000, true); // byte rate
wavView.setUint16(32, 4, true);      // block align
wavView.setUint16(34, 16, true);     // 16 bit
wavHeader.set(new TextEncoder().encode('data'), 36);
wavView.setUint32(40, 12946560, true);
const described = api.describeWav(wavHeader);
check('wav describe', described.includes('PCM') && described.includes('48000 Hz') && described.includes('16 bit'), described);
check('media error text', api.mediaErrorText(4, (key) => key) === 'media.errorUnsupported', api.mediaErrorText(4, (key) => key));

const failed = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.name}${r.detail && !r.ok ? ` — ${r.detail}` : ''}`);
if (failed.length) {
  console.error(`${failed.length} failing`);
  process.exitCode = 1;
} else {
  console.log('all parser checks passed');
}
