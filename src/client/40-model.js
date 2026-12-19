/** 3D model preview: STL / OBJ / PLY / glTF / GLB parsed in the page and drawn on a 2D canvas. */

function concatTriangles(chunks) {
  let total = 0;
  for (const chunk of chunks) total += chunk.length;
  const merged = new Float32Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}

function parseStlBinary(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint32(80, true);
  const max = Math.min(count, 2_000_000);
  const out = new Float32Array(max * 9);
  let cursor = 84;
  for (let index = 0; index < max; index += 1) {
    cursor += 12;
    for (let vertex = 0; vertex < 9; vertex += 1) {
      out[index * 9 + vertex] = view.getFloat32(cursor, true);
      cursor += 4;
    }
    cursor += 2;
    if (cursor > bytes.length) break;
  }
  return out;
}

function parseStlAscii(text) {
  const values = [];
  const pattern = /vertex\s+(-?[\d.eE+]+)\s+(-?[\d.eE+]+)\s+(-?[\d.eE+]+)/g;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    values.push(Number(match[1]), Number(match[2]), Number(match[3]));
  }
  return new Float32Array(values);
}

function parseObj(text) {
  const vertices = [];
  const triangles = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith('v ')) {
      const parts = line.slice(2).trim().split(/\s+/);
      vertices.push(Number(parts[0]), Number(parts[1]), Number(parts[2]));
    } else if (line.startsWith('f ')) {
      const parts = line.slice(2).trim().split(/\s+/).map((token) => {
        const position = Number(token.split('/')[0]);
        return position > 0 ? position - 1 : vertices.length / 3 + position;
      });
      for (let index = 2; index < parts.length; index += 1) {
        triangles.push(parts[0], parts[index - 1], parts[index]);
      }
    }
  }
  const out = new Float32Array(triangles.length * 3);
  for (let index = 0; index < triangles.length; index += 1) {
    const vertex = triangles[index] * 3;
    out[index * 3] = vertices[vertex] ?? 0;
    out[index * 3 + 1] = vertices[vertex + 1] ?? 0;
    out[index * 3 + 2] = vertices[vertex + 2] ?? 0;
  }
  return out;
}

function parsePly(bytes) {
  const text = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 65536)));
  const headerEnd = text.indexOf('end_header');
  if (headerEnd === -1) throw new Error('ply: missing end_header');
  const header = text.slice(0, headerEnd).split(/\r?\n/).filter((line) => line.trim() !== '');
  let format = 'ascii';
  let vertexCount = 0;
  let faceCount = 0;
  const vertexProps = [];
  let inVertex = false;
  let inFace = false;
  for (const line of header) {
    if (line.startsWith('format ')) format = line.split(/\s+/)[1];
    else if (line.startsWith('element vertex')) { vertexCount = Number(line.split(/\s+/)[2]); inVertex = true; inFace = false; }
    else if (line.startsWith('element face')) { faceCount = Number(line.split(/\s+/)[2]); inVertex = false; inFace = true; }
    else if (line.startsWith('property ') && inVertex) {
      const parts = line.split(/\s+/);
      vertexProps.push({ type: parts[1], name: parts[2] });
    }
  }
  const dataStart = headerEnd + 'end_header'.length + 1;
  const out = [];
  if (format === 'ascii') {
    const body = new TextDecoder('utf-8').decode(bytes.subarray(dataStart)).trim().split(/\r?\n/);
    const coords = [];
    for (let index = 0; index < vertexCount && index < body.length; index += 1) {
      const parts = body[index].trim().split(/\s+/);
      const nameAt = (key) => vertexProps.findIndex((property) => property.name === key);
      const x = Number(parts[nameAt('x')]);
      const y = Number(parts[nameAt('y')]);
      const z = Number(parts[nameAt('z')]);
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) coords.push([x, y, z]);
    }
    for (let index = 0; index < faceCount && vertexCount + index < body.length; index += 1) {
      const parts = body[vertexCount + index].trim().split(/\s+/).map(Number);
      const count = parts[0];
      for (let corner = 2; corner < count; corner += 1) {
        const triangle = [parts[1], parts[corner], parts[corner + 1]];
        for (const vertex of triangle) {
          const position = coords[vertex];
          if (position) out.push(position[0], position[1], position[2]);
        }
      }
    }
  } else if (format === 'binary_little_endian') {
    const sizes = { char: 1, uchar: 1, int8: 1, uint8: 1, short: 2, ushort: 2, int16: 2, uint16: 2, int: 4, uint: 4, int32: 4, uint32: 4, float: 4, float32: 4, double: 8, float64: 8 };
    const reader = (type, offset) => {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      switch (type) {
        case 'float': case 'float32': return view.getFloat32(offset, true);
        case 'double': case 'float64': return view.getFloat64(offset, true);
        case 'char': case 'int8': return view.getInt8(offset);
        case 'uchar': case 'uint8': return view.getUint8(offset);
        case 'short': case 'int16': return view.getInt16(offset, true);
        case 'ushort': case 'uint16': return view.getUint16(offset, true);
        case 'int': case 'int32': return view.getInt32(offset, true);
        case 'uint': case 'uint32': return view.getUint32(offset, true);
        default: return 0;
      }
    };
    let offset = dataStart;
    const stride = vertexProps.reduce((sum, property) => sum + (sizes[property.type] ?? 4), 0);
    const coords = [];
    for (let index = 0; index < vertexCount; index += 1) {
      let cursor = offset;
      let x = 0; let y = 0; let z = 0;
      for (const property of vertexProps) {
        const value = reader(property.type, cursor);
        if (property.name === 'x') x = value;
        if (property.name === 'y') y = value;
        if (property.name === 'z') z = value;
        cursor += sizes[property.type] ?? 4;
      }
      coords.push([x, y, z]);
      offset += stride;
    }
    for (let index = 0; index < faceCount; index += 1) {
      const count = reader('uchar', offset);
      offset += 1;
      const indices = [];
      for (let corner = 0; corner < count; corner += 1) {
        indices.push(reader('int', offset));
        offset += 4;
      }
      for (let corner = 2; corner < indices.length; corner += 1) {
        for (const vertex of [indices[0], indices[corner - 1], indices[corner]]) {
          const position = coords[vertex];
          if (position) out.push(position[0], position[1], position[2]);
        }
      }
    }
  } else {
    throw new Error(`ply: unsupported format ${format}`);
  }
  return new Float32Array(out);
}

function parseGltf(bytes) {
  deps: {
    // GLB container
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let json;
    let bin;
    if (view.getUint32(0, true) === 0x46546c67) {
      const length = view.getUint32(8, true);
      let offset = 12;
      while (offset < length && offset < bytes.length) {
        const chunkLength = view.getUint32(offset, true);
        const chunkType = view.getUint32(offset + 4, true);
        const start = offset + 8;
        if (chunkType === 0x4e4f534a) json = JSON.parse(new TextDecoder('utf-8').decode(bytes.subarray(start, start + chunkLength)));
        else if (chunkType === 0x004e4942) bin = bytes.subarray(start, start + chunkLength);
        offset = start + chunkLength;
      }
    } else {
      json = JSON.parse(new TextDecoder('utf-8').decode(bytes));
      bin = undefined;
    }
    if (!json) break deps;
    const componentSize = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
    const componentRead = (view2, offset, componentType) => {
      switch (componentType) {
        case 5120: return view2.getInt8(offset);
        case 5121: return view2.getUint8(offset);
        case 5122: return view2.getInt16(offset, true);
        case 5123: return view2.getUint16(offset, true);
        case 5125: return view2.getUint32(offset, true);
        default: return view2.getFloat32(offset, true);
      }
    };
    const readAccessor = (index) => {
      const accessor = json.accessors?.[index];
      if (!accessor) return undefined;
      const bufferView = json.bufferViews?.[accessor.bufferView ?? -1];
      const target = bufferView ? (bin ? bin : undefined) : undefined;
      if (!bufferView || !target) return undefined;
      const base = (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
      const stride = bufferView.byteStride ?? (componentSize[accessor.componentType] ?? 4) * ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[accessor.type] ?? 3);
      const components = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[accessor.type] ?? 3;
      const view2 = new DataView(target.buffer, target.byteOffset, target.byteLength);
      const values = new Float32Array(accessor.count * components);
      for (let element = 0; element < accessor.count; element += 1) {
        for (let component = 0; component < components; component += 1) {
          values[element * components + component] = componentRead(view2, base + element * stride + component * (componentSize[accessor.componentType] ?? 4), accessor.componentType);
        }
      }
      return { values, components, count: accessor.count };
    };
    const triangles = [];
    for (const mesh of json.meshes ?? []) {
      for (const primitive of mesh.primitives ?? []) {
        if ((primitive.mode ?? 4) !== 4) continue;
        const positions = readAccessor(primitive.attributes?.POSITION);
        if (!positions) continue;
        if (primitive.indices !== undefined) {
          const indices = readAccessor(primitive.indices);
          if (!indices) continue;
          for (let index = 0; index + 2 < indices.count && index + 2 < indices.values.length; index += 3) {
            for (let corner = 0; corner < 3; corner += 1) {
              const vertex = indices.values[index + corner];
              triangles.push(
                positions.values[vertex * 3] ?? 0,
                positions.values[vertex * 3 + 1] ?? 0,
                positions.values[vertex * 3 + 2] ?? 0);
            }
          }
        } else {
          for (let index = 0; index + 2 < positions.count; index += 3) {
            for (let corner = 0; corner < 3; corner += 1) {
              const vertex = index + corner;
              triangles.push(
                positions.values[vertex * 3] ?? 0,
                positions.values[vertex * 3 + 1] ?? 0,
                positions.values[vertex * 3 + 2] ?? 0);
            }
          }
        }
      }
    }
    return new Float32Array(triangles);
  }
  return new Float32Array(0);
}

function buildTriangles(bytes, ext) {
  if (ext === 'stl') {
    const head = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 2048))).toLowerCase();
    if (head.startsWith('solid') && head.includes('facet')) return { positions: parseStlAscii(new TextDecoder('utf-8').decode(bytes)), source: 'stl' };
    return { positions: parseStlBinary(bytes), source: 'stl' };
  }
  if (ext === 'obj') return { positions: parseObj(new TextDecoder('utf-8').decode(bytes)), source: 'obj' };
  if (ext === 'ply') return { positions: parsePly(bytes), source: 'ply' };
  if (ext === 'glb' || ext === 'gltf') return { positions: parseGltf(bytes), source: 'gltf' };
  throw new Error(`unsupported model ${ext}`);
}

function ModelCanvas(props) {
  const canvasRef = React.useRef(null);
  const stateRef = React.useRef({ rotX: -0.35, rotY: 0.6, zoom: 1, dragging: false, lastX: 0, lastY: 0 });
  const [wire, setWire] = React.useState(false);
  const points = props.positions;

  const draw = React.useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || points.length === 0) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth || 320;
    const height = canvas.clientHeight || 240;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, width, height);

    let minX = Infinity; let minY = Infinity; let minZ = Infinity;
    let maxX = -Infinity; let maxY = -Infinity; let maxZ = -Infinity;
    const count = points.length / 3;
    for (let index = 0; index < count; index += 1) {
      const x = points[index * 3]; const y = points[index * 3 + 1]; const z = points[index * 3 + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    const centerX = (minX + maxX) / 2; const centerY = (minY + maxY) / 2; const centerZ = (minZ + maxZ) / 2;
    const radius = Math.max(maxX - minX, maxY - minY, maxZ - minZ) || 1;
    const scale = (Math.min(width, height) * 0.42 * stateRef.current.zoom) / radius;
    const cosY = Math.cos(stateRef.current.rotY); const sinY = Math.sin(stateRef.current.rotY);
    const cosX = Math.cos(stateRef.current.rotX); const sinX = Math.sin(stateRef.current.rotX);
    const project = (x, y, z) => {
      let px = x - centerX; let py = y - centerY; let pz = z - centerZ;
      const rx = px * cosY - pz * sinY;
      const rz = px * sinY + pz * cosY;
      const ry = py * cosX - rz * sinX;
      const rz2 = py * sinX + rz * cosX;
      const perspective = 2.6 / (2.6 + rz2 / radius);
      return { x: width / 2 + rx * scale * perspective, y: height / 2 - ry * scale * perspective, z: rz2 };
    };
    const light = [0.35, 0.6, 0.72];
    const triangles = [];
    for (let index = 0; index + 8 < points.length; index += 9) {
      const a = project(points[index], points[index + 1], points[index + 2]);
      const b = project(points[index + 3], points[index + 4], points[index + 5]);
      const c = project(points[index + 6], points[index + 7], points[index + 8]);
      const ux = b.x - a.x; const uy = b.y - a.y;
      const vx = c.x - a.x; const vy = c.y - a.y;
      const area = ux * vy - uy * vx;
      if (Math.abs(area) < 1e-6) continue;
      const depth = (a.z + b.z + c.z) / 3;
      const nx = (b.y - a.y) * (c.z - a.z) - (b.z - a.z) * (c.y - a.y);
      const ny = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);
      const nz = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      const length = Math.hypot(nx, ny, nz) || 1;
      const shade = Math.max(0.18, Math.abs((nx * light[0] + ny * light[1] + nz * light[2]) / length));
      triangles.push({ depth, a, b, c, shade });
    }
    triangles.sort((left, right) => left.depth - right.depth);
    for (const triangle of triangles) {
      const value = Math.round(90 + 150 * triangle.shade);
      ctx.beginPath();
      ctx.moveTo(triangle.a.x, triangle.a.y);
      ctx.lineTo(triangle.b.x, triangle.b.y);
      ctx.lineTo(triangle.c.x, triangle.c.y);
      ctx.closePath();
      if (wire) {
        ctx.strokeStyle = `rgb(${value},${value + 10},${value + 20})`;
        ctx.stroke();
      } else {
        ctx.fillStyle = `rgb(${value},${value + 6},${value + 16})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(${value},${value + 6},${value + 16},0.9)`;
        ctx.stroke();
      }
    }
  }, [points, wire]);

  React.useEffect(() => {
    draw();
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver !== 'function') return undefined;
    const observer = new ResizeObserver(() => draw());
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [draw]);

  return h('canvas', {
    ref: canvasRef,
    className: 'dup-canvas',
    onPointerDown: (event) => {
      const state = stateRef.current;
      state.dragging = true;
      state.lastX = event.clientX;
      state.lastY = event.clientY;
      event.currentTarget.setPointerCapture?.(event.pointerId);
    },
    onPointerMove: (event) => {
      const state = stateRef.current;
      if (!state.dragging) return;
      state.rotY += (event.clientX - state.lastX) * 0.01;
      state.rotX += (event.clientY - state.lastY) * 0.01;
      state.rotX = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, state.rotX));
      state.lastX = event.clientX;
      state.lastY = event.clientY;
      draw();
    },
    onPointerUp: (event) => {
      stateRef.current.dragging = false;
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    },
    onWheel: (event) => {
      event.preventDefault();
      const state = stateRef.current;
      state.zoom = Math.max(0.2, Math.min(8, state.zoom * (event.deltaY > 0 ? 0.9 : 1.1)));
      draw();
    },
    onDoubleClick: () => {
      stateRef.current = { rotX: -0.35, rotY: 0.6, zoom: 1, dragging: false, lastX: 0, lastY: 0 };
      draw();
    },
  });
}

function ModelBody(props) {
  const t = makeT(props);
  const bytes = toBytes(props.content?.kind === 'bytes' ? props.content.data : undefined);
  const name = baseName(props.resourceAddress?.path ?? props.resourceAddress ?? '');
  const ext = extOf(name);
  const [model, setModel] = React.useState(null);
  const [failed, setFailed] = React.useState('');
  const [wire, setWire] = React.useState(false);

  React.useEffect(() => {
    try {
      const built = buildTriangles(bytes, ext);
      setModel(built);
    } catch (error) {
      setFailed(String(error?.message ?? error));
    }
  }, [bytes, ext]);

  if (failed) {
    return h('div', { className: 'dup-body' },
      h(MetaBar, { name, items: [fmtSize(bytes.length)] }),
      h(Notice, { title: t('model.failed'), text: failed },
        h(BytesDownload, { data: bytes, name, label: t('common.download') })));
  }
  if (!model) return h('div', { className: 'dup-body' }, h('div', { className: 'dup-center' }, t('common.loading')));

  const triangles = model.positions.length / 9;
  return h('div', { className: 'dup-body' },
    h(MetaBar, { name, items: [`${Math.round(triangles)} ${t('model.triangles')}`, fmtSize(bytes.length)] }),
    h('div', { className: 'dup-toolbar' },
      h('span', { className: 'dup-metabar-item' }, t('model.info'))),
    h('div', { className: 'dup-model-wrap' },
      h(ModelCanvas, { positions: model.positions, wire })),
    h('div', { className: 'dup-toolbar' },
      h('button', {
        type: 'button',
        className: cx('dup-toggle', wire && 'is-on'),
        onClick: () => setWire((value) => !value),
      }, t('model.wire'))));
}
