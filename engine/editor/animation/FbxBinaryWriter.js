// Encodes the small FBX 7.4 document subset emitted by ActionFbxExport.
// Binary record layout follows Blender's published FBX binary format notes.
const encoder = new TextEncoder();
const MAGIC = encoder.encode('Kaydara FBX Binary  \0\x1a\0');
const NULL_RECORD = new Uint8Array(13);
const FOOT_ID = Uint8Array.from([0xfa, 0xbc, 0xab, 0x09, 0xd0, 0xc8, 0xd4, 0x66, 0xb1, 0x76, 0xfb, 0x83, 0x1c, 0xf7, 0x26, 0x7e]);
const FOOT_MAGIC = Uint8Array.from([0xf8, 0x5a, 0x8c, 0x6a, 0xde, 0xf5, 0xd9, 0x7e, 0xec, 0xe9, 0x0c, 0xe3, 0x75, 0x8f, 0x29, 0x0b]);

function csv(text) {
    const values = [];
    let value = '', quoted = false, escaped = false;
    for (const char of text) {
        if (escaped) { value += char; escaped = false; continue; }
        if (char === '\\' && quoted) { escaped = true; continue; }
        if (char === '"') { quoted = !quoted; continue; }
        if (char === ',' && !quoted) { values.push(value.trim()); value = ''; continue; }
        value += char;
    }
    if (quoted) throw new Error('Invalid quoted FBX property.');
    values.push(value.trim());
    return values;
}

function parseAsciiDocument(ascii) {
    const root = { children: [] };
    const stack = [root];
    for (const raw of ascii.split(/\r?\n/)) {
        const line = raw.trim();
        if (!line || line.startsWith(';')) continue;
        if (line === '}') { if (stack.length < 2) throw new Error('Unexpected FBX block end.'); stack.pop(); continue; }
        const start = line.match(/^(\w+):\s*(.*?)\s*\{$/);
        if (start) {
            const node = { name: start[1], raw: start[2], children: [] };
            stack.at(-1).children.push(node);
            stack.push(node);
            continue;
        }
        const leaf = line.match(/^(\w+):\s*(.*)$/);
        if (!leaf) throw new Error(`Unsupported FBX syntax: ${line.slice(0, 80)}`);
        if (leaf[1] === 'a' && /^\*\d+$/.test(stack.at(-1).raw)) {
            stack.at(-1).arrayValues = csv(leaf[2]).map(Number);
        } else {
            stack.at(-1).children.push({ name: leaf[1], raw: leaf[2], children: [] });
        }
    }
    if (stack.length !== 1) throw new Error('Unclosed FBX block.');
    return root.children;
}

function typed(type, value) { return { type, value }; }

function properties(node) {
    const { name, raw } = node;
    if (/^\*\d+$/.test(raw)) {
        const kind = {
            KeyTime: 'l', KeyValueFloat: 'f', KeyAttrFlags: 'i', KeyAttrDataFloat: 'f', KeyAttrRefCount: 'i',
            Matrix: 'd', Vertices: 'd', PolygonVertexIndex: 'i', Normals: 'd', UV: 'd',
            Indexes: 'i', Weights: 'd', Transform: 'd', TransformLink: 'd', TransformAssociateModel: 'd'
        }[name];
        if (!kind || !node.arrayValues || node.arrayValues.length !== Number(raw.slice(1))) {
            throw new Error(`Invalid FBX array: ${name}`);
        }
        return [typed(kind, node.arrayValues)];
    }
    if (!raw) return [];
    const values = csv(raw);
    if (name === 'FileId') {
        const hex = values[0];
        if (!/^[0-9a-f]{32}$/i.test(hex)) throw new Error('Invalid FBX file ID.');
        return [typed('R', Uint8Array.from(hex.match(/../g), (byte) => parseInt(byte, 16)))];
    }
    if (name === 'P') {
        return values.map((value, index) => typed(index < 4 ? 'S'
            : values[1] === 'KTime' ? 'L'
                : ['int', 'enum', 'bool'].includes(values[1]) ? 'I'
                    : ['object', 'KString', 'string', 'Url', 'DateTime'].includes(values[1]) ? 'S' : 'D', value));
    }
    if (name === 'C') return values.map((value, index) => typed(index === 1 || index === 2 ? 'L' : 'S', value));
    if (name === 'Document') return values.map((value, index) => typed(index === 0 ? 'L' : 'S', value));
    if (name === 'SceneInfo') return values.map((value, index) => typed('S', index === 0 ? 'GlobalInfo\0\x01SceneInfo' : value));
    if (name === 'LocalTime' || name === 'ReferenceTime' || name === 'RootNode') {
        return values.map((value) => typed('L', value));
    }
    if (['Model', 'NodeAttribute', 'AnimationStack', 'AnimationLayer', 'AnimationCurveNode', 'AnimationCurve', 'Pose', 'Geometry', 'Material', 'Deformer'].includes(name)) {
        return values.map((value, index) => {
            if (index === 0) return typed('L', value);
            if (index === 1) {
                const match = value.match(/^([^:]+)::(.*)$/);
                return typed('S', match ? `${match[2]}\0\x01${match[1]}` : value);
            }
            return typed('S', value);
        });
    }
    if (name === 'Shading') return [typed('C', raw === 'T')];
    if (name === 'Node') return [typed('L', values[0])];
    if (['FBXHeaderVersion', 'FBXVersion', 'EncryptionType', 'Version', 'Year', 'Month', 'Day',
        'Hour', 'Minute', 'Second', 'Millisecond', 'Count', 'KeyVer', 'NbPoseNodes'].includes(name)) {
        return [typed('I', values[0])];
    }
    if (name === 'Default') return [typed('D', values[0])];
    return values.map((value) => typed('S', value));
}

function bytesOfProperty(property) {
    const { type, value } = property;
    const typeByte = encoder.encode(type)[0];
    if (type === 'S') {
        const payload = encoder.encode(String(value));
        const result = new Uint8Array(5 + payload.length);
        const view = new DataView(result.buffer);
        result[0] = typeByte;
        view.setUint32(1, payload.length, true);
        result.set(payload, 5);
        return result;
    }
    if (type === 'R') {
        const result = new Uint8Array(5 + value.length);
        const view = new DataView(result.buffer);
        result[0] = typeByte;
        view.setUint32(1, value.length, true);
        result.set(value, 5);
        return result;
    }
    if (['l', 'i', 'f', 'd'].includes(type)) {
        const width = type === 'l' || type === 'd' ? 8 : 4;
        const result = new Uint8Array(13 + value.length * width);
        const view = new DataView(result.buffer);
        result[0] = typeByte;
        view.setUint32(1, value.length, true);
        view.setUint32(5, 0, true); // uncompressed
        view.setUint32(9, value.length * width, true);
        value.forEach((item, index) => {
            const offset = 13 + index * width;
            if (type === 'l') view.setBigInt64(offset, BigInt(item), true);
            else if (type === 'i') view.setInt32(offset, Number(item), true);
            else if (type === 'd') view.setFloat64(offset, Number(item), true);
            else view.setFloat32(offset, Number(item), true);
        });
        return result;
    }
    const widths = { C: 1, I: 4, L: 8, D: 8 };
    const result = new Uint8Array(1 + widths[type]);
    const view = new DataView(result.buffer);
    result[0] = typeByte;
    if (type === 'C') result[1] = value ? 1 : 0;
    else if (type === 'I') view.setInt32(1, Number(value), true);
    else if (type === 'L') view.setBigInt64(1, BigInt(value), true);
    else if (type === 'D') view.setFloat64(1, Number(value), true);
    else throw new Error(`Unsupported FBX property type: ${type}`);
    return result;
}

function join(parts) {
    const result = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
    let offset = 0;
    parts.forEach((part) => { result.set(part, offset); offset += part.length; });
    return result;
}

function writeNode(node, startOffset, isLast = false) {
    const name = encoder.encode(node.name);
    if (name.length > 255) throw new Error('FBX node name is too long.');
    const props = properties(node).map(bytesOfProperty);
    const propertyData = join(props);
    const header = new Uint8Array(13 + name.length);
    const view = new DataView(header.buffer);
    view.setUint32(4, props.length, true);
    view.setUint32(8, propertyData.length, true);
    header[12] = name.length;
    header.set(name, 13);
    let offset = startOffset + header.length + propertyData.length;
    const children = node.children.map((child, index) => {
        const bytes = writeNode(child, offset, index === node.children.length - 1);
        offset += bytes.length;
        return bytes;
    });
    const sentinel = children.length || (!props.length && !isLast)
        || ['AnimationStack', 'AnimationLayer'].includes(node.name)
        ? NULL_RECORD : new Uint8Array(0);
    offset += sentinel.length;
    if (offset > 0xffffffff) throw new Error('FBX file exceeds the 7.4 size limit.');
    view.setUint32(0, offset, true);
    return join([header, propertyData, ...children, sentinel]);
}

export function encodeFbx7400(ascii) {
    const nodes = parseAsciiDocument(ascii);
    const version = new Uint8Array(4);
    new DataView(version.buffer).setUint32(0, 7400, true);
    const parts = [MAGIC, version];
    let offset = MAGIC.length + version.length;
    nodes.forEach((node, index) => {
        const bytes = writeNode(node, offset, index === nodes.length - 1);
        parts.push(bytes);
        offset += bytes.length;
    });
    parts.push(NULL_RECORD, FOOT_ID, new Uint8Array(4));
    offset += NULL_RECORD.length + FOOT_ID.length + 4;
    parts.push(new Uint8Array(16 - (offset % 16 || 0)));
    parts.push(version, new Uint8Array(120), FOOT_MAGIC);
    return join(parts);
}
