const EDGE_PACK_MAGIC = 'EDGEPK01';
const EDGE_PACK_HEADER_SIZE = 12;

function normalizePath(value) {
    let normalized = String(value || '').trim().replace(/\\/g, '/');
    if (!normalized) return '';
    if (/^[a-zA-Z]:$/.test(normalized)) normalized += '/';
    normalized = normalized.replace(/^([a-zA-Z]):\/+/, (_match, letter) => letter.toUpperCase() + ':/');
    return normalized;
}

function encodePath(path) {
    return path
        .split('/')
        .filter(Boolean)
        .map((segment) => encodeURIComponent(segment))
        .join('/');
}

function decodeHexKey(value) {
    const normalized = String(value || '').trim();
    if (!normalized || normalized.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(normalized)) {
        throw new Error('Invalid EDGE pack XOR key.');
    }
    const key = new Uint8Array(normalized.length / 2);
    for (let index = 0; index < key.length; index++) {
        key[index] = Number.parseInt(normalized.slice(index * 2, index * 2 + 2), 16);
    }
    return key;
}

export function parseEdgePack(arrayBuffer, xorKeyHex) {
    if (!(arrayBuffer instanceof ArrayBuffer) || arrayBuffer.byteLength < EDGE_PACK_HEADER_SIZE) {
        throw new Error('Invalid or incomplete EDGE pack.');
    }

    const bytes = new Uint8Array(arrayBuffer);
    const magic = new TextDecoder().decode(bytes.subarray(0, EDGE_PACK_MAGIC.length));
    if (magic !== EDGE_PACK_MAGIC) throw new Error('Invalid EDGE pack signature.');

    const manifestLength = new DataView(arrayBuffer).getUint32(EDGE_PACK_MAGIC.length, true);
    const dataStart = EDGE_PACK_HEADER_SIZE + manifestLength;
    if (manifestLength <= 0 || dataStart > bytes.length) throw new Error('Invalid EDGE pack manifest.');

    let manifest;
    try {
        const manifestText = new TextDecoder().decode(bytes.subarray(EDGE_PACK_HEADER_SIZE, dataStart));
        manifest = JSON.parse(manifestText);
    } catch (_error) {
        throw new Error('EDGE pack manifest could not be decoded.');
    }

    if (!manifest || manifest.version !== 1 || !Array.isArray(manifest.entries)) {
        throw new Error('Unsupported EDGE pack version.');
    }

    const xorKey = decodeHexKey(xorKeyHex);
    const entries = new Map();
    manifest.entries.forEach((rawEntry) => {
        const path = normalizePath(rawEntry && rawEntry.path).replace(/^\/+/, '');
        const offset = Number(rawEntry && rawEntry.offset);
        const size = Number(rawEntry && rawEntry.size);
        if (!path || !Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(size) || size < 0) {
            throw new Error('EDGE pack contains an invalid file entry.');
        }
        if (dataStart + offset + size > bytes.length) {
            throw new Error(`EDGE pack entry exceeds package bounds: ${path}`);
        }
        entries.set(path.toLowerCase(), {
            path,
            offset,
            size,
            contentType: String(rawEntry.contentType || 'application/octet-stream')
        });
    });

    const decodedFiles = new Map();
    function read(path) {
        const normalized = normalizePath(path).replace(/^\/+/, '').toLowerCase();
        const entry = entries.get(normalized);
        if (!entry) return null;
        if (decodedFiles.has(normalized)) return decodedFiles.get(normalized);

        const encrypted = bytes.subarray(dataStart + entry.offset, dataStart + entry.offset + entry.size);
        const decoded = new Uint8Array(entry.size);
        for (let index = 0; index < encrypted.length; index++) {
            decoded[index] = encrypted[index] ^ xorKey[index % xorKey.length];
        }
        decodedFiles.set(normalized, decoded);
        return decoded;
    }

    return {
        manifest,
        entries,
        has(path) {
            return entries.has(normalizePath(path).replace(/^\/+/, '').toLowerCase());
        },
        getEntry(path) {
            return entries.get(normalizePath(path).replace(/^\/+/, '').toLowerCase()) || null;
        },
        read
    };
}

export async function installWebBuildFsBridge(config = {}, options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    if (!windowRef || windowRef.__EDGEStaticFsBridgeInstalled) {
        return windowRef && windowRef.__EDGEWebBuildFsBridge
            ? windowRef.__EDGEWebBuildFsBridge
            : null;
    }

    const originalFetch = windowRef.fetch.bind(windowRef);
    const root = normalizePath(config.projectRoot || 'project').replace(/^\/+|\/+$/g, '');
    const rootLower = root.toLowerCase();
    const absoluteProjectRoot = normalizePath(config.projectAbsoluteRoot || '').replace(/\/+$/g, '');
    const absoluteRootLower = absoluteProjectRoot.toLowerCase();
    const packageConfig = config.package && config.package.enabled === true ? config.package : null;
    let edgePack = null;

    function toBuildAssetKey(inputPath) {
        let normalized = normalizePath(inputPath || '');
        if (!normalized) return '';

        const lower = normalized.toLowerCase();
        if (absoluteRootLower && lower.startsWith(absoluteRootLower)) {
            normalized = normalized.substring(absoluteProjectRoot.length);
            if (!normalized.startsWith('/')) normalized = '/' + normalized;
            normalized = root + normalized;
        }

        const engineMarker = '/engine/';
        const lowered = normalized.toLowerCase();
        const engineMarkerIndex = lowered.indexOf(engineMarker);
        if (engineMarkerIndex >= 0) {
            normalized = 'engine/' + normalized.substring(engineMarkerIndex + engineMarker.length);
        } else if (lowered.startsWith('/engine/')) {
            normalized = normalized.substring(1);
        } else if (lowered.startsWith('engine/')) {
            normalized = normalized;
        } else if (lowered.startsWith('/' + rootLower + '/')) {
            normalized = normalized.substring(1);
        } else if (rootLower && !lowered.startsWith(rootLower + '/')) {
            normalized = normalized.startsWith('/') ? root + normalized : root + '/' + normalized;
        }

        return normalized.replace(/^\/+/, '');
    }

    function appendCacheKey(url) {
        const cacheKey = String(config.assetCacheKey || config.generatedAt || '').trim();
        if (!cacheKey) return url;
        return url + (url.includes('?') ? '&' : '?') + 'v=' + encodeURIComponent(cacheKey);
    }

    function resolveAssetRequest(rawUrl) {
        if (typeof rawUrl !== 'string' || /^(data:|blob:|about:|javascript:)/i.test(rawUrl)) return null;

        let parsed;
        try {
            parsed = new URL(rawUrl, windowRef.location.href);
        } catch (_error) {
            return null;
        }

        const pathName = normalizePath(parsed.pathname).toLowerCase();
        const isFsRead = pathName === '/fs/read' || pathName.endsWith('/fs/read');
        const isFsImport = pathName === '/fs/import' || pathName.endsWith('/fs/import');
        if (isFsRead || isFsImport) {
            const assetKey = toBuildAssetKey(parsed.searchParams.get('path') || '');
            if (!assetKey) return null;
            return {
                assetKey,
                staticUrl: appendCacheKey('./' + encodePath(assetKey))
            };
        }

        let decodedPathName;
        try {
            decodedPathName = normalizePath(decodeURIComponent(parsed.pathname));
        } catch (_error) {
            decodedPathName = normalizePath(parsed.pathname);
        }
        const decodedPathLower = decodedPathName.toLowerCase();
        const rootMarker = '/' + rootLower + '/';
        const rootIndex = rootLower ? decodedPathLower.lastIndexOf(rootMarker) : -1;
        if (rootIndex < 0) return null;

        const assetKey = decodedPathName.substring(rootIndex + 1).replace(/^\/+/, '');
        if (!assetKey) return null;
        return {
            assetKey,
            staticUrl: rawUrl
        };
    }

    if (packageConfig) {
        const packageUrl = appendCacheKey(String(packageConfig.file || 'project.edgepack'));
        const packageResponse = await originalFetch(packageUrl, { cache: 'no-store' });
        if (!packageResponse.ok) {
            throw new Error(`EDGE pack could not be loaded (${packageResponse.status}): ${packageUrl}`);
        }
        edgePack = parseEdgePack(await packageResponse.arrayBuffer(), packageConfig.xorKey);
    }

    const objectUrls = new Map();
    function getPackedObjectUrl(assetKey) {
        if (!edgePack || !edgePack.has(assetKey)) return '';
        const normalized = assetKey.toLowerCase();
        if (objectUrls.has(normalized)) return objectUrls.get(normalized);
        const entry = edgePack.getEntry(assetKey);
        const bytes = edgePack.read(assetKey);
        const objectUrl = windowRef.URL.createObjectURL(new windowRef.Blob([bytes], { type: entry.contentType }));
        objectUrls.set(normalized, objectUrl);
        return objectUrl;
    }

    function rewriteElementUrl(rawUrl) {
        const resolved = resolveAssetRequest(rawUrl);
        if (!resolved) return rawUrl;
        return getPackedObjectUrl(resolved.assetKey) || resolved.staticUrl;
    }

    function createPackedResponse(assetKey, method = 'GET') {
        if (!edgePack || !edgePack.has(assetKey)) return null;
        const entry = edgePack.getEntry(assetKey);
        const bytes = edgePack.read(assetKey);
        const body = String(method || 'GET').toUpperCase() === 'HEAD' ? null : bytes.slice().buffer;
        return new windowRef.Response(body, {
            status: 200,
            headers: {
                'Content-Type': entry.contentType,
                'Content-Length': String(entry.size),
                'Cache-Control': 'public, max-age=31536000, immutable',
                'X-EDGE-Pack': '1'
            }
        });
    }

    windowRef.fetch = (input, init) => {
        const rawUrl = typeof input === 'string'
            ? input
            : (input instanceof windowRef.URL || input instanceof windowRef.Request ? input.url : String(input || ''));
        const resolved = resolveAssetRequest(rawUrl);
        if (!resolved) return originalFetch(input, init);

        const method = init && init.method
            ? init.method
            : (input instanceof windowRef.Request ? input.method : 'GET');
        const packedResponse = createPackedResponse(resolved.assetKey, method);
        if (packedResponse) return Promise.resolve(packedResponse);

        if (input instanceof windowRef.Request) {
            return originalFetch(new windowRef.Request(resolved.staticUrl, input), init);
        }
        return originalFetch(resolved.staticUrl, init);
    };

    function patchElementSrc(ElementCtor) {
        if (!ElementCtor || !ElementCtor.prototype) return;
        const descriptor = Object.getOwnPropertyDescriptor(ElementCtor.prototype, 'src');
        if (!descriptor || typeof descriptor.get !== 'function' || typeof descriptor.set !== 'function') return;

        Object.defineProperty(ElementCtor.prototype, 'src', {
            configurable: true,
            enumerable: descriptor.enumerable,
            get() {
                return descriptor.get.call(this);
            },
            set(value) {
                descriptor.set.call(this, rewriteElementUrl(String(value || '')));
            }
        });
    }

    patchElementSrc(windowRef.HTMLImageElement);
    patchElementSrc(windowRef.HTMLMediaElement);
    patchElementSrc(windowRef.HTMLSourceElement);

    const bridge = {
        packaged: !!edgePack,
        fileCount: edgePack ? edgePack.entries.size : 0,
        resolveAssetRequest,
        resolveAssetUrl(rawUrl) {
            return rewriteElementUrl(String(rawUrl || ''));
        },
        dispose() {
            objectUrls.forEach((url) => windowRef.URL.revokeObjectURL(url));
            objectUrls.clear();
        }
    };
    windowRef.__EDGEStaticFsBridgeInstalled = true;
    windowRef.__EDGEWebBuildFsBridge = bridge;
    return bridge;
}
