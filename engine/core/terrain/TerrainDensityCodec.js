export function encodeTerrainDensity(values) {
    if (!values || typeof globalThis.btoa !== 'function') return '';
    const bytes = new Uint8Array(values.buffer, values.byteOffset, values.byteLength);
    let binary = '';
    const chunkSize = 0x8000;
    for (let index = 0; index < bytes.length; index += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
    }
    return globalThis.btoa(binary);
}

export function decodeTerrainDensity(encoded, expectedLength) {
    if (!encoded || typeof globalThis.atob !== 'function') return null;
    try {
        const binary = globalThis.atob(encoded);
        const bytes = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
        const values = new Float32Array(bytes.buffer);
        if (values.length !== expectedLength) return null;
        return new Float32Array(values);
    } catch (_error) {
        return null;
    }
}

export function encodeTerrainBytes(values) {
    if (!values || typeof globalThis.btoa !== 'function') return '';
    const bytes = values instanceof Uint8Array
        ? values : new Uint8Array(values.buffer, values.byteOffset, values.byteLength);
    let binary = '';
    const chunkSize = 0x8000;
    for (let index = 0; index < bytes.length; index += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
    }
    return globalThis.btoa(binary);
}

export function decodeTerrainBytes(encoded, expectedLength) {
    if (!encoded || typeof globalThis.atob !== 'function') return null;
    try {
        const binary = globalThis.atob(encoded);
        if (binary.length !== expectedLength) return null;
        const values = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index += 1) values[index] = binary.charCodeAt(index);
        return values;
    } catch (_error) {
        return null;
    }
}
