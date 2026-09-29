import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import * as THREE from 'three';
import {
    AUDIO_ASSET_EXTENSIONS,
    getAssetOpenExtension,
    getAssetOpenProgram,
    setAssetOpenProgram,
    TEXTURE_ASSET_EXTENSIONS,
    VIDEO_ASSET_EXTENSIONS
} from '../assets/AssetOpenService.js?v=1';

export function createFileInspectorController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = windowRef ? (windowRef.document || globalThis.document) : globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__fileInspectorController) return windowRef.__fileInspectorController;

    const getProjectRoot = () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : windowRef.projectRoot || '');
    const getCurrentSceneName = () => (typeof options.getCurrentSceneName === 'function' ? options.getCurrentSceneName() : windowRef.currentSceneName || '');
    const getBuildSceneInspectorContent = () => (typeof options.buildSceneInspectorContent === 'function' ? options.buildSceneInspectorContent : windowRef.buildSceneInspectorContent);
    const getBindSceneInspectorControls = () => (typeof options.bindSceneInspectorControls === 'function' ? options.bindSceneInspectorControls : windowRef.bindSceneInspectorControls);
    const getRenderModelHierarchy = () => (typeof options.renderModelHierarchy === 'function' ? options.renderModelHierarchy : windowRef.uiRenderModelHierarchy);
    const THREERef = options.THREE || windowRef.THREE || globalThis.THREE || THREE;
    const TEXTURE_EXTENSIONS = TEXTURE_ASSET_EXTENSIONS;
    const AUDIO_EXTENSIONS = AUDIO_ASSET_EXTENSIONS;
    const VIDEO_EXTENSIONS = VIDEO_ASSET_EXTENSIONS;
    const MODEL_PREVIEW_STRIP_TEXTURE_KEYS = [
        'map',
        'alphaMap',
        'aoMap',
        'bumpMap',
        'displacementMap',
        'emissiveMap',
        'envMap',
        'lightMap',
        'metalnessMap',
        'normalMap',
        'roughnessMap',
        'specularMap',
        'clearcoatMap',
        'clearcoatNormalMap',
        'clearcoatRoughnessMap',
        'sheenColorMap',
        'sheenRoughnessMap',
        'transmissionMap',
        'thicknessMap',
        'iridescenceMap',
        'iridescenceThicknessMap',
        'anisotropyMap',
        'gradientMap'
    ];
    let activeAudioObjectUrl = '';

    function getFilePreviewUrl(selectedFilePath) {
        return '/fs/read?path=' + encodeURIComponent(String(selectedFilePath || ''));
    }

    function toRelativePath(selectedFilePath) {
        const normalizedPath = String(selectedFilePath || '').replace(/\\/g, '/');
        const normalizedRoot = String(getProjectRoot() || '').replace(/\\/g, '/');
        if (normalizedRoot && normalizedPath.startsWith(normalizedRoot)) {
            return normalizedPath.substring(normalizedRoot.length).replace(/^\//, '');
        }
        return selectedFilePath;
    }

    function normalizeInspectablePath(selectedFilePath) {
        return String(selectedFilePath || '').replace(/\\/g, '/');
    }

    function isActiveInspection(contentDiv, expectedPath) {
        if (!contentDiv) return false;
        return String(contentDiv.dataset.inspectedFilePath || '') === String(expectedPath || '');
    }

    function mountAssetOpenProgramPicker(contentDiv, selectedFilePath, kind) {
        if (!contentDiv || !selectedFilePath || !kind) return;
        const host = contentDiv.querySelector('[data-asset-open-program-picker]');
        if (!host) return;

        const programPath = getAssetOpenProgram(windowRef, selectedFilePath);
        const extension = getAssetOpenExtension(selectedFilePath);
        const isScript = kind === 'script';
        const defaultLabel = isScript ? 'Built-in Script Editor' : 'Windows default app';
        const label = isScript ? 'External Editor' : 'Open With';
        const displayValue = String(programPath || defaultLabel)
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
        host.innerHTML = `
            <div style="margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--editor-border); text-align: left;">
                <div style="font-size: 11px; color: var(--editor-text-soft); margin-bottom: 5px;">${label}</div>
                <div style="display: flex; gap: 6px; align-items: center;">
                    <input type="text" readonly value="${displayValue}" title="${displayValue}"
                           style="flex: 1; min-width: 0; padding: 5px 6px; border: 1px solid var(--editor-border); border-radius: 3px; background: var(--editor-surface-1); color: var(--editor-text-soft); font-size: 10px;">
                    <button type="button" data-asset-open-program-browse class="gc-btn-small">Browse...</button>
                    <button type="button" data-asset-open-program-clear class="gc-btn-small" ${programPath ? '' : 'disabled'}>Default</button>
                </div>
                <div style="font-size: 10px; color: var(--editor-text-muted); margin-top: 5px;">Applies to all ${extension} files. ${isScript ? 'Without an external editor, double-click opens the built-in Script Editor.' : 'Without a selection, double-click uses the Windows default app.'}</div>
            </div>
        `;

        const rerender = () => renderSelectedFileInspector({ contentDiv, selectedFilePath });
        const browseButton = host.querySelector('[data-asset-open-program-browse]');
        const clearButton = host.querySelector('[data-asset-open-program-clear]');
        if (browseButton) {
            browseButton.onclick = () => {
                if (typeof windowRef.showPicker !== 'function') return;
                windowRef.showPicker('Select Application', programPath || 'C:/', (pickedPath) => {
                    if (!pickedPath) return;
                    if (setAssetOpenProgram(windowRef, selectedFilePath, pickedPath)) rerender();
                }, ['.exe'], { confirmLabel: 'Select Application' });
            };
        }
        if (clearButton) {
            clearButton.onclick = () => {
                if (setAssetOpenProgram(windowRef, selectedFilePath, '')) rerender();
            };
        }
    }

    function cleanupModelInspectorPreview(contentDiv) {
        if (!contentDiv) return;
        const cleanup = contentDiv.__modelFilePreviewCleanup;
        if (typeof cleanup === 'function') {
            try { cleanup(); } catch (_error) { /* ignore */ }
        }
        contentDiv.__modelFilePreviewCleanup = null;
    }

    function sanitizeModelPreviewJson(modelData) {
        if (!modelData || typeof modelData !== 'object') return modelData;
        const sanitized = { ...modelData };
        if (Array.isArray(modelData.images)) sanitized.images = [];
        if (Array.isArray(modelData.textures)) sanitized.textures = [];
        if (Array.isArray(modelData.materials)) {
            sanitized.materials = modelData.materials.map((material) => {
                if (!material || typeof material !== 'object') return material;
                const stripped = { ...material };
                MODEL_PREVIEW_STRIP_TEXTURE_KEYS.forEach((key) => {
                    if (key in stripped) delete stripped[key];
                });
                return stripped;
            });
        }
        return sanitized;
    }

    function disposePreviewObject(root) {
        if (!root || typeof root.traverse !== 'function') return;
        root.traverse((child) => {
            if (!child || (!child.isMesh && !child.isSkinnedMesh && !child.isPoints && !child.isLine)) return;
            if (child.geometry && typeof child.geometry.dispose === 'function') {
                child.geometry.dispose();
            }
            const materials = Array.isArray(child.material) ? child.material : [child.material];
            materials.forEach((material) => {
                if (!material || typeof material.dispose !== 'function') return;
                try { material.dispose(); } catch (_error) { /* ignore */ }
            });
        });
    }

    async function parseModelForInspectorPreview(modelData) {
        if (!THREERef || typeof THREERef.ObjectLoader !== 'function') return null;
        const loader = new THREERef.ObjectLoader();
        const sanitized = sanitizeModelPreviewJson(modelData);
        if (typeof loader.parseAsync === 'function') {
            return loader.parseAsync(sanitized);
        }
        return loader.parse(sanitized);
    }

    async function mountModelInspectorPreview({ contentDiv, selectedFilePath, modelData, hostId }) {
        if (!contentDiv || !selectedFilePath || !modelData || !hostId) return;
        cleanupModelInspectorPreview(contentDiv);

        const host = contentDiv.querySelector(`#${hostId}`);
        if (!host) return;
        if (!THREERef || typeof THREERef.WebGLRenderer !== 'function') {
            host.innerHTML = '<div style="font-size:11px; color: var(--editor-text-soft);">3D preview unavailable.</div>';
            return;
        }

        const inspectedPath = normalizeInspectablePath(selectedFilePath);
        const canvas = documentRef.createElement('canvas');
        canvas.style.width = '100%';
        canvas.style.height = '100%';
        canvas.style.display = 'block';
        host.innerHTML = '';
        host.appendChild(canvas);

        let renderer = null;
        let rafId = 0;
        let stopped = false;
        let modelRoot = null;
        let previewMeshMaterial = null;
        let previewLineMaterial = null;
        let previewPointsMaterial = null;
        const swappedMaterials = [];

        const stop = () => {
            if (stopped) return;
            stopped = true;
            if (rafId) {
                try { windowRef.cancelAnimationFrame(rafId); } catch (_error) { /* ignore */ }
                rafId = 0;
            }
            try { windowRef.removeEventListener('resize', handleResize); } catch (_error) { /* ignore */ }
            swappedMaterials.forEach(({ child, original }) => {
                try {
                    if (child) child.material = original;
                } catch (_error) {
                    // ignore
                }
            });
            if (previewMeshMaterial && typeof previewMeshMaterial.dispose === 'function') previewMeshMaterial.dispose();
            if (previewLineMaterial && typeof previewLineMaterial.dispose === 'function') previewLineMaterial.dispose();
            if (previewPointsMaterial && typeof previewPointsMaterial.dispose === 'function') previewPointsMaterial.dispose();
            if (modelRoot) {
                try { pivot.remove(modelRoot); } catch (_error) { /* ignore */ }
                disposePreviewObject(modelRoot);
                modelRoot = null;
            }
            if (renderer) {
                try { renderer.dispose(); } catch (_error) { /* ignore */ }
                try { renderer.forceContextLoss(); } catch (_error) { /* ignore */ }
            }
            renderer = null;
        };
        contentDiv.__modelFilePreviewCleanup = stop;

        const scene = new THREERef.Scene();
        const camera = new THREERef.PerspectiveCamera(34, 1, 0.01, 200);
        const ambient = new THREERef.AmbientLight(0xffffff, 1);
        scene.add(ambient);
        const pivot = new THREERef.Group();
        scene.add(pivot);

        const camDirection = new THREERef.Vector3(1.2, 0.8, 1.5).normalize();

        const renderFrame = () => {
            if (stopped || !renderer) return;
            renderer.render(scene, camera);
        };

        const handleResize = () => {
            if (!renderer) return;
            const width = Math.max(1, Math.floor(host.clientWidth || 1));
            const height = Math.max(1, Math.floor(host.clientHeight || 1));
            const pixelRatio = Math.min(2, Math.max(1, Number(windowRef.devicePixelRatio) || 1));
            renderer.setPixelRatio(pixelRatio);
            renderer.setSize(width, height, false);
            camera.aspect = width / Math.max(1, height);
            camera.updateProjectionMatrix();
            renderFrame();
        };

        try {
            renderer = new THREERef.WebGLRenderer({
                canvas,
                alpha: true,
                antialias: true,
                powerPreference: 'low-power'
            });
            renderer.setClearColor(0x000000, 0);
            if ('outputColorSpace' in renderer && THREERef.SRGBColorSpace !== undefined) {
                renderer.outputColorSpace = THREERef.SRGBColorSpace;
            } else if ('outputEncoding' in renderer && THREERef.sRGBEncoding !== undefined) {
                renderer.outputEncoding = THREERef.sRGBEncoding;
            }

            modelRoot = await parseModelForInspectorPreview(modelData);
            if (!modelRoot) {
                host.innerHTML = '<div style="font-size:11px; color: var(--editor-text-soft);">Model preview unavailable.</div>';
                stop();
                return;
            }

            let hasRenderableGeometry = false;
            modelRoot.traverse((child) => {
                if (hasRenderableGeometry) return;
                if (child && (child.isMesh || child.isSkinnedMesh || child.isPoints || child.isLine)) {
                    hasRenderableGeometry = true;
                }
            });
            if (!hasRenderableGeometry) {
                host.innerHTML = '<div style="font-size:11px; color: var(--editor-text-soft);">Model has no renderable geometry.</div>';
                stop();
                return;
            }

            previewMeshMaterial = new THREERef.MeshNormalMaterial({ side: THREERef.DoubleSide });
            previewLineMaterial = new THREERef.LineBasicMaterial({ color: 0x8ec6ff });
            previewPointsMaterial = new THREERef.PointsMaterial({ color: 0x8ec6ff, size: 0.025, sizeAttenuation: true });

            modelRoot.traverse((child) => {
                if (!child) return;
                if (child.isMesh || child.isSkinnedMesh) {
                    swappedMaterials.push({ child, original: child.material });
                    child.material = previewMeshMaterial;
                } else if (child.isLine) {
                    swappedMaterials.push({ child, original: child.material });
                    child.material = previewLineMaterial;
                } else if (child.isPoints) {
                    swappedMaterials.push({ child, original: child.material });
                    child.material = previewPointsMaterial;
                }
            });

            pivot.add(modelRoot);
            modelRoot.updateMatrixWorld(true);
            const box = new THREERef.Box3().setFromObject(modelRoot);
            if (box.isEmpty()) {
                host.innerHTML = '<div style="font-size:11px; color: var(--editor-text-soft);">Could not frame model preview.</div>';
                stop();
                return;
            }
            const center = new THREERef.Vector3();
            const size = new THREERef.Vector3();
            box.getCenter(center);
            box.getSize(size);
            modelRoot.position.sub(center);
            modelRoot.updateMatrixWorld(true);

            const radius = Math.max(size.length() * 0.5, 0.0001);
            const fovRad = (THREERef.MathUtils && typeof THREERef.MathUtils.degToRad === 'function')
                ? THREERef.MathUtils.degToRad(camera.fov)
                : camera.fov * Math.PI / 180;
            const distance = Math.max((radius / Math.sin(Math.max(0.0001, fovRad * 0.5))) * 1.24, 0.6);
            camera.position.copy(camDirection).multiplyScalar(distance);
            camera.lookAt(0, 0, 0);
            pivot.rotation.set(-0.2, 0.55, 0);

            handleResize();
            windowRef.addEventListener('resize', handleResize);

            const animate = () => {
                if (stopped) return;
                if (!canvas.isConnected || !isActiveInspection(contentDiv, inspectedPath)) {
                    stop();
                    return;
                }
                pivot.rotation.y += 0.005;
                renderFrame();
                rafId = windowRef.requestAnimationFrame(animate);
            };
            animate();
        } catch (error) {
            console.warn('[FileInspector] Model 3D preview failed:', error);
            host.innerHTML = '<div style="font-size:11px; color: var(--editor-text-soft);">Failed to render 3D preview.</div>';
            stop();
        }
    }

    function formatBytes(sizeInBytes) {
        const value = Number(sizeInBytes);
        if (!Number.isFinite(value) || value < 0) return '-';
        if (value < 1024) return `${Math.round(value)} B`;
        const units = ['KB', 'MB', 'GB', 'TB'];
        let scaled = value / 1024;
        let unitIndex = 0;
        while (scaled >= 1024 && unitIndex < units.length - 1) {
            scaled /= 1024;
            unitIndex += 1;
        }
        const precision = scaled >= 100 ? 0 : (scaled >= 10 ? 1 : 2);
        return `${scaled.toFixed(precision)} ${units[unitIndex]}`;
    }

    function formatMegabytes(sizeInBytes) {
        const value = Number(sizeInBytes);
        if (!Number.isFinite(value) || value < 0) return '-';
        const mb = value / (1024 * 1024);
        return `${mb.toFixed(2)} MB`;
    }

    function formatInteger(value) {
        const safe = Number(value);
        if (!Number.isFinite(safe)) return '0';
        return Math.round(safe).toLocaleString();
    }

    function computeAspectRatioLabel(width, height) {
        const w = Math.max(0, Math.round(Number(width) || 0));
        const h = Math.max(0, Math.round(Number(height) || 0));
        if (w <= 0 || h <= 0) return '-';
        const gcd = (a, b) => {
            let x = Math.abs(a);
            let y = Math.abs(b);
            while (y !== 0) {
                const t = x % y;
                x = y;
                y = t;
            }
            return x || 1;
        };
        const d = gcd(w, h);
        return `${Math.round(w / d)}:${Math.round(h / d)}`;
    }

    function collectUsedGeometryUuids(objectRoot) {
        const used = new Set();
        const visit = (node) => {
            if (!node || typeof node !== 'object') return;
            if (node.geometry && typeof node.geometry === 'string') used.add(node.geometry);
            if (Array.isArray(node.children)) node.children.forEach(visit);
        };
        visit(objectRoot);
        return used;
    }

    function normalizeVec3(x, y, z) {
        const length = Math.sqrt((x * x) + (y * y) + (z * z));
        if (!Number.isFinite(length) || length <= 1e-12) return { x: 0, y: 0, z: 0 };
        return { x: x / length, y: y / length, z: z / length };
    }

    function dotVec3(a, b) {
        return (Number(a && a.x) || 0) * (Number(b && b.x) || 0)
            + (Number(a && a.y) || 0) * (Number(b && b.y) || 0)
            + (Number(a && a.z) || 0) * (Number(b && b.z) || 0);
    }

    function estimatePolygonFacesFromGeometry(data, positionArray, itemSize) {
        if (!Array.isArray(positionArray) || positionArray.length < (itemSize * 3)) return 0;
        const stride = Math.max(3, Number(itemSize) || 3);
        const indexArray = data && data.index && Array.isArray(data.index.array) ? data.index.array : null;

        const canonicalVertexIds = new Map();
        const canonicalPositions = [];
        const vertexCacheByRawIndex = new Map();
        const quantize = (value) => Math.round((Number(value) || 0) * 1000000) / 1000000;
        const getCanonicalVertexId = (rawVertexIndex) => {
            const raw = Number(rawVertexIndex);
            if (!Number.isFinite(raw) || raw < 0) return -1;
            if (vertexCacheByRawIndex.has(raw)) return vertexCacheByRawIndex.get(raw);
            const base = raw * stride;
            if (base + 2 >= positionArray.length) return -1;
            const x = quantize(positionArray[base]);
            const y = quantize(positionArray[base + 1]);
            const z = quantize(positionArray[base + 2]);
            const key = `${x},${y},${z}`;
            let canonicalId = canonicalVertexIds.get(key);
            if (canonicalId === undefined) {
                canonicalId = canonicalPositions.length;
                canonicalVertexIds.set(key, canonicalId);
                canonicalPositions.push({ x, y, z });
            }
            vertexCacheByRawIndex.set(raw, canonicalId);
            return canonicalId;
        };

        const triangles = [];
        const addTriangle = (aRaw, bRaw, cRaw) => {
            const a = getCanonicalVertexId(aRaw);
            const b = getCanonicalVertexId(bRaw);
            const c = getCanonicalVertexId(cRaw);
            if (a < 0 || b < 0 || c < 0) return;
            if (a === b || b === c || a === c) return;
            const pa = canonicalPositions[a];
            const pb = canonicalPositions[b];
            const pc = canonicalPositions[c];
            if (!pa || !pb || !pc) return;
            const abx = pb.x - pa.x;
            const aby = pb.y - pa.y;
            const abz = pb.z - pa.z;
            const acx = pc.x - pa.x;
            const acy = pc.y - pa.y;
            const acz = pc.z - pa.z;
            const nx = (aby * acz) - (abz * acy);
            const ny = (abz * acx) - (abx * acz);
            const nz = (abx * acy) - (aby * acx);
            const normal = normalizeVec3(nx, ny, nz);
            triangles.push({ verts: [a, b, c], normal });
        };

        if (indexArray && indexArray.length >= 3) {
            for (let i = 0; i + 2 < indexArray.length; i += 3) {
                addTriangle(indexArray[i], indexArray[i + 1], indexArray[i + 2]);
            }
        } else {
            const rawVertexCount = Math.floor(positionArray.length / stride);
            for (let i = 0; i + 2 < rawVertexCount; i += 3) {
                addTriangle(i, i + 1, i + 2);
            }
        }

        const triangleCount = triangles.length;
        if (triangleCount <= 0) return 0;

        const edgeMap = new Map();
        triangles.forEach((triangle, triIndex) => {
            const [a, b, c] = triangle.verts;
            const edges = [[a, b], [b, c], [c, a]];
            edges.forEach(([v1, v2]) => {
                const key = v1 < v2 ? `${v1}|${v2}` : `${v2}|${v1}`;
                const bucket = edgeMap.get(key) || [];
                bucket.push(triIndex);
                edgeMap.set(key, bucket);
            });
        });

        // Merge each pair of adjacent, near-coplanar triangles into one polygon face (quad-like recovery).
        let mergedPairs = 0;
        const consumedTriangles = new Set();
        edgeMap.forEach((triIndices) => {
            if (!Array.isArray(triIndices) || triIndices.length !== 2) return;
            const t0 = triIndices[0];
            const t1 = triIndices[1];
            if (consumedTriangles.has(t0) || consumedTriangles.has(t1)) return;
            const n0 = triangles[t0].normal;
            const n1 = triangles[t1].normal;
            const alignment = Math.abs(dotVec3(n0, n1));
            if (alignment < 0.98) return;
            consumedTriangles.add(t0);
            consumedTriangles.add(t1);
            mergedPairs += 1;
        });

        return Math.max(0, triangleCount - mergedPairs);
    }

    function computeModelGeometryStats(modelData) {
        const geometries = Array.isArray(modelData && modelData.geometries) ? modelData.geometries : [];
        const usedGeometryUuids = collectUsedGeometryUuids(modelData && modelData.object);
        const restrictToUsed = usedGeometryUuids.size > 0;

        let geometryCount = 0;
        let vertexCount = 0;
        let triangleCount = 0;
        let faceCount = 0;

        geometries.forEach((geometry) => {
            if (!geometry || typeof geometry !== 'object') return;
            if (restrictToUsed && !usedGeometryUuids.has(String(geometry.uuid || ''))) return;

            geometryCount += 1;
            const data = geometry.data || {};
            const attributes = data.attributes || {};
            const position = attributes.position || {};
            const positionArray = Array.isArray(position.array) ? position.array : null;
            const itemSize = Math.max(1, Number(position.itemSize) || 3);
            const localVertices = positionArray ? Math.floor(positionArray.length / itemSize) : 0;
            vertexCount += localVertices;

            let localTriangles = 0;
            let localFaces = 0;
            const indexArray = data.index && Array.isArray(data.index.array) ? data.index.array : null;
            if (indexArray && indexArray.length >= 3) {
                localTriangles = Math.floor(indexArray.length / 3);
            } else if (Array.isArray(data.faces) && data.faces.length > 0) {
                localFaces = data.faces.length;
                localTriangles = localFaces;
            } else if (localVertices >= 3) {
                localTriangles = Math.floor(localVertices / 3);
            }

            if (Array.isArray(data.faces) && data.faces.length > 0) {
                localFaces = data.faces.length;
            } else {
                localFaces = estimatePolygonFacesFromGeometry(data, positionArray, itemSize);
                if (!Number.isFinite(localFaces) || localFaces <= 0) {
                    localFaces = localTriangles;
                }
            }

            triangleCount += localTriangles;
            faceCount += localFaces;
        });

        return {
            geometryCount,
            vertexCount,
            triangleCount,
            faceCount
        };
    }

    function renderScriptFileInspector(contentDiv, selectedFilePath, filename) {
        const normalizedPath = String(selectedFilePath || '').replace(/\\/g, '/');
        const isPython = filename.toLowerCase().endsWith('.py');
        const statusId = `python-script-status-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
        const compileButtonId = `${statusId}-compile`;
        contentDiv.innerHTML = `
            <div style="padding: 10px; color: var(--editor-text-soft); text-align: center; font-size: 12px;">
                <div style="font-weight: bold; margin-bottom: 5px; color: #dcb67a;">${isPython ? 'Python Script Asset' : 'Script File'}</div>
                <div style="font-size: 11px; margin-bottom: 10px; color: var(--editor-text-soft); border-bottom: 1px solid var(--editor-border); padding-bottom: 5px;">${filename}</div>
                ${isPython ? `<div id="${statusId}" style="font-size:11px; text-align:left; background:var(--editor-bg-elevated); border:1px solid var(--editor-border); padding:8px; margin-bottom:10px; white-space:pre-wrap; word-break:break-word;">Loading compilation status...</div>` : ''}
                <p>Editing is now handled in the <b>Script Editor</b> window.</p>
                <button class="gc-btn-small" onclick="window.layoutMgr.openPanel('scripteditor'); window.uiScriptEditorLoad('${normalizedPath}')">Open Editor</button>
                ${isPython ? `<button id="${compileButtonId}" class="gc-btn-small" style="margin-left:6px;">Recompile</button>` : ''}
                <div data-asset-open-program-picker></div>
            </div>
        `;

        mountAssetOpenProgramPicker(contentDiv, selectedFilePath, 'script');
        if (!isPython) return;

        const statusElement = documentRef.getElementById(statusId);
        const compileButton = documentRef.getElementById(compileButtonId);
        const renderStatus = (status = {}) => {
            if (!statusElement) return;
            const state = String(status.status || 'not-compiled');
            const lines = [
                `Status: ${state}`,
                status.id ? `Asset ID: ${status.id}` : '',
                status.compiler ? `Compiler: ${status.compiler}` : '',
                status.compiledAt ? `Compiled: ${status.compiledAt}` : '',
                status.error ? `\n${status.error}` : ''
            ].filter(Boolean);
            statusElement.textContent = lines.join('\n');
            statusElement.style.color = state === 'compiled'
                ? 'var(--editor-success)'
                : (state === 'error' ? 'var(--editor-danger)' : 'var(--editor-text-soft)');
        };
        const loadStatus = async () => {
            try {
                const response = await windowRef.fetch('/api/python/status?path=' + encodeURIComponent(selectedFilePath), { cache: 'no-store' });
                renderStatus(await response.json());
            } catch (error) {
                renderStatus({ status: 'error', error: error.message });
            }
        };
        if (compileButton) {
            compileButton.onclick = async () => {
                renderStatus({ status: 'compiling' });
                try {
                    const response = await windowRef.fetch('/api/python/compile', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ path: selectedFilePath })
                    });
                    renderStatus(await response.json());
                } catch (error) {
                    renderStatus({ status: 'error', error: error.message });
                }
            };
        }
        loadStatus();
    }

    function renderModelFileInspector(contentDiv, selectedFilePath, filename) {
        const renderModelHierarchy = getRenderModelHierarchy();
        cleanupModelInspectorPreview(contentDiv);
        contentDiv.innerHTML = '<div style="padding:10px; color:var(--editor-text-muted); font-style: italic;">Loading model hierarchy...</div>';

        windowRef.fetch('/fs/read?path=' + encodeURIComponent(selectedFilePath), { cache: 'no-store' })
            .then((res) => res.text())
            .then((rawText) => {
                let data = {};
                try {
                    data = JSON.parse(rawText);
                } catch (_error) {
                    data = {};
                }

                const utf8Size = (typeof TextEncoder !== 'undefined')
                    ? new TextEncoder().encode(rawText || '').length
                    : String(rawText || '').length;
                const stats = computeModelGeometryStats(data);
                if (!isActiveInspection(contentDiv, normalizeInspectablePath(selectedFilePath))) return;
                const previewHostId = `model-file-preview-${Math.random().toString(36).slice(2, 10)}`;

                let hierarchyHtml = '';
                if (data.object) {
                    const materialMap = {};
                    if (Array.isArray(data.materials)) {
                        data.materials.forEach((mat) => {
                            materialMap[mat.uuid] = mat.name;
                        });
                    }
                    hierarchyHtml = renderModelHierarchy ? renderModelHierarchy(data.object, materialMap) : '';
                } else {
                    hierarchyHtml = '<div style="color:#666; font-style:italic;">No hierarchy data found.</div>';
                }

                contentDiv.innerHTML = `
                    <div style="padding: 10px;">
                        <div style="font-weight: bold; margin-bottom: 10px; color: #dcb67a;">Model Inspector</div>
                        <div style="font-size: 11px; margin-bottom: 5px; color: var(--editor-text-soft); border-bottom: 1px solid var(--editor-border); padding-bottom: 5px;">${filename}</div>
                        <div style="margin-top:10px; margin-bottom:8px;">
                            <div style="font-size: 11px; margin-bottom: 6px; color: var(--editor-text-muted); font-weight: bold;">3D Preview:</div>
                            <div id="${previewHostId}" style="height: 180px; border:1px solid var(--editor-border); border-radius:6px; background: #10151e; overflow:hidden; position: relative;">
                                <div style="position:absolute; inset:0; display:flex; align-items:center; justify-content:center; color: var(--editor-text-soft); font-size:11px;">Preparing preview...</div>
                            </div>
                        </div>
                        <div style="background:#161616; border:1px solid var(--editor-border); border-radius:6px; padding:10px; margin-top:10px; margin-bottom:8px;">
                            <div style="font-size:11px; color:var(--editor-text); margin-bottom:4px;"><span style="color:var(--editor-text-muted);">Triangles:</span> <strong>${formatInteger(stats.triangleCount)}</strong></div>
                            <div style="font-size:11px; color:var(--editor-text); margin-bottom:4px;"><span style="color:var(--editor-text-muted);">Faces:</span> <strong>${formatInteger(stats.faceCount)}</strong></div>
                            <div style="font-size:11px; color:var(--editor-text); margin-bottom:4px;"><span style="color:var(--editor-text-muted);">Vertices:</span> <strong>${formatInteger(stats.vertexCount)}</strong></div>
                            <div style="font-size:11px; color:var(--editor-text);"><span style="color:var(--editor-text-muted);">File Size:</span> <strong>${formatBytes(utf8Size)}</strong></div>
                        </div>
                        <div style="font-size: 11px; margin-top: 10px; margin-bottom: 8px; color: var(--editor-text-muted); font-weight: bold;">Inner Hierarchy:</div>
                        <div style="background: #111; border: 1px solid var(--editor-border); border-radius: 4px; max-height: 500px; overflow-y: auto; padding: 10px; font-family: 'Consolas', 'Monaco', monospace; font-size: 11px; box-shadow: inset 0 0 10px rgba(0,0,0,0.5);">
                            ${hierarchyHtml}
                        </div>
                        <div style="margin-top: 15px; font-size: 10px; color: #555;">
                            Tip: This structure is preserved from Blender. Use <code>getObjectByName(name)</code> in scripts to access specific parts.
                        </div>
                    </div>
                `;

                mountModelInspectorPreview({
                    contentDiv,
                    selectedFilePath,
                    modelData: data,
                    hostId: previewHostId
                });
            })
            .catch((error) => {
                console.error('[ModelInspector] Error:', error);
                cleanupModelInspectorPreview(contentDiv);
                contentDiv.innerHTML = '<div style="padding:10px; color:#f44;">Error parsing model hierarchy.</div>';
            });
    }

    function summarizeActionClipData(actionData) {
        const tracks = Array.isArray(actionData && actionData.tracks) ? actionData.tracks : [];
        const duration = Number(actionData && actionData.duration);
        const clipName = String((actionData && actionData.name) || '').trim();

        let totalKeyframes = 0;
        let maxTrackFrames = 0;
        let minPositiveStep = Infinity;
        const uniqueTargets = new Set();
        const channelCounts = new Map();

        const parseTrackName = (name) => {
            const safe = String(name || '');
            const lastDot = safe.lastIndexOf('.');
            if (lastDot <= 0) return { target: safe || '(root)', channel: 'value' };
            return {
                target: safe.slice(0, lastDot) || '(root)',
                channel: safe.slice(lastDot + 1) || 'value'
            };
        };

        tracks.forEach((track) => {
            const times = Array.isArray(track && track.times) ? track.times : [];
            const frameCount = times.length;
            totalKeyframes += frameCount;
            if (frameCount > maxTrackFrames) maxTrackFrames = frameCount;

            for (let i = 1; i < times.length; i++) {
                const previous = Number(times[i - 1]);
                const current = Number(times[i]);
                if (!Number.isFinite(previous) || !Number.isFinite(current)) continue;
                const step = current - previous;
                if (step > 1e-5 && step < minPositiveStep) minPositiveStep = step;
            }

            const parsed = parseTrackName(track && track.name);
            uniqueTargets.add(parsed.target);
            channelCounts.set(parsed.channel, (channelCounts.get(parsed.channel) || 0) + 1);
        });

        const estimatedFps = Number.isFinite(minPositiveStep) && minPositiveStep > 0
            ? Math.min(240, Math.max(1, Math.round(1 / minPositiveStep)))
            : 30;
        const estimatedFrames = (Number.isFinite(duration) && duration > 0 && estimatedFps > 0)
            ? Math.max(1, Math.round(duration * estimatedFps))
            : Math.max(1, maxTrackFrames);
        const displayFrameCount = estimatedFrames;
        const averageKeysPerTrack = tracks.length > 0 ? (totalKeyframes / tracks.length) : 0;
        const channels = Array.from(channelCounts.entries())
            .sort((a, b) => b[1] - a[1])
            .map(([channel, count]) => ({ channel, count }));

        return {
            clipName: clipName || '-',
            duration,
            trackCount: tracks.length,
            targetCount: uniqueTargets.size,
            totalKeyframes,
            maxTrackFrames,
            estimatedFps,
            estimatedFrames,
            displayFrameCount,
            averageKeysPerTrack,
            channels
        };
    }

    function renderActionFileInspector(contentDiv, selectedFilePath, filename) {
        const normalizedPath = normalizeInspectablePath(selectedFilePath);
        const relativePath = toRelativePath(selectedFilePath);
        contentDiv.innerHTML = '<div style="padding:10px; color:var(--editor-text-muted); font-style: italic;">Loading action metadata...</div>';

        windowRef.fetch('/fs/read?path=' + encodeURIComponent(selectedFilePath), { cache: 'no-store' })
            .then((res) => res.text())
            .then((rawText) => {
                let data = {};
                try {
                    data = JSON.parse(rawText);
                } catch (_error) {
                    data = {};
                }

                const utf8Size = (typeof TextEncoder !== 'undefined')
                    ? new TextEncoder().encode(rawText || '').length
                    : String(rawText || '').length;
                const isActionSource = filename.toLowerCase().endsWith('.actionsrc') || Array.isArray(data.layers);
                const summaryData = isActionSource
                    ? {
                        name: data.name,
                        duration: data.duration,
                        tracks: (data.layers || []).flatMap((layer) => layer?.clip?.tracks || [])
                    }
                    : data;
                const stats = summarizeActionClipData(summaryData);
                if (!isActiveInspection(contentDiv, normalizedPath)) return;

                contentDiv.innerHTML = `
                    <div style="padding: 10px;">
                        <div style="font-weight: bold; margin-bottom: 10px; color: #dcb67a;">${isActionSource ? 'Action Source Inspector' : 'Action Inspector'}</div>
                        <div style="font-size: 13px; margin-bottom: 8px;"><strong>${filename}</strong></div>
                        <div style="font-size: 11px; margin-bottom: 10px; color: var(--editor-text-muted); word-break: break-all;">${relativePath}</div>
                        <div style="background:#161616; border:1px solid var(--editor-border); border-radius:6px; padding:10px; margin-top:10px; margin-bottom:8px;">
                            <div style="font-size:11px; color:var(--editor-text); margin-bottom:4px;"><span style="color:var(--editor-text-muted);">Frames:</span> <strong>${formatInteger(stats.displayFrameCount)}</strong></div>
                            ${isActionSource ? `<div style="font-size:11px; color:var(--editor-text); margin-bottom:4px;"><span style="color:var(--editor-text-muted);">Layers:</span> <strong>${formatInteger((data.layers || []).length)}</strong></div>` : ''}
                            <div style="font-size:11px; color:var(--editor-text);"><span style="color:var(--editor-text-muted);">File Size:</span> <strong>${formatMegabytes(utf8Size)}</strong></div>
                        </div>
                    </div>
                `;
            })
            .catch((error) => {
                console.error('[ActionInspector] Error:', error);
                contentDiv.innerHTML = '<div style="padding:10px; color:#f44;">Error reading action metadata.</div>';
            });
    }

    function renderTextureFileInspector(contentDiv, selectedFilePath, filename) {
        const previewUrl = getFilePreviewUrl(selectedFilePath);
        const relativePath = toRelativePath(selectedFilePath);
        const metadataId = `file-inspector-texture-meta-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
        contentDiv.innerHTML = `
            <div style="padding: 10px;">
                <div style="font-weight: bold; margin-bottom: 10px; color: #dcb67a;">Texture Inspector</div>
                <div style="font-size: 13px; margin-bottom: 8px;"><strong>${filename}</strong></div>
                <div style="font-size: 11px; margin-bottom: 10px; color: var(--editor-text-muted); word-break: break-all;">${relativePath}</div>
                <div style="border: 1px solid var(--editor-border); border-radius: 6px; background: #111; padding: 8px; display:flex; align-items:center; justify-content:center; min-height: 240px; max-height: 520px;">
                    <img src="${previewUrl}" alt="${filename}" style="max-width: 100%; max-height: 500px; width: auto; height: auto; object-fit: contain; image-rendering: auto;">
                </div>
                <div id="${metadataId}" style="margin-top: 10px;">
                    <div style="background:#161616; border:1px solid var(--editor-border); border-radius:6px; padding:10px;">
                        <div style="font-size:11px; color:var(--editor-text);"><span style="color:var(--editor-text-muted);">Loading metadata...</span></div>
                    </div>
                </div>
                <div data-asset-open-program-picker></div>
            </div>
        `;

        mountAssetOpenProgramPicker(contentDiv, selectedFilePath, 'texture');

        const updateMetadata = (values) => {
            if (!isActiveInspection(contentDiv, normalizeInspectablePath(selectedFilePath))) return;
            const host = documentRef.getElementById(metadataId);
            if (!host) return;
            host.innerHTML = `
                <div style="background:#161616; border:1px solid var(--editor-border); border-radius:6px; padding:10px;">
                    <div style="font-size:11px; color:var(--editor-text); margin-bottom:4px;"><span style="color:var(--editor-text-muted);">Resolution:</span> <strong>${values.resolution}</strong></div>
                    <div style="font-size:11px; color:var(--editor-text); margin-bottom:4px;"><span style="color:var(--editor-text-muted);">File Size:</span> <strong>${values.fileSize}</strong></div>
                    <div style="font-size:11px; color:var(--editor-text); margin-bottom:4px;"><span style="color:var(--editor-text-muted);">Aspect Ratio:</span> <strong>${values.aspectRatio}</strong></div>
                    <div style="font-size:11px; color:var(--editor-text);"><span style="color:var(--editor-text-muted);">Format:</span> <strong>${values.format}</strong></div>
                </div>
            `;
        };

        const previewUrlWithBust = previewUrl + (previewUrl.includes('?') ? '&' : '?') + 't=' + Date.now();
        windowRef.fetch(previewUrlWithBust, { cache: 'no-store' })
            .then((response) => {
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                return response.blob();
            })
            .then((blob) => {
                if (!isActiveInspection(contentDiv, normalizeInspectablePath(selectedFilePath))) return;
                const objectUrl = windowRef.URL.createObjectURL(blob);
                const probe = new windowRef.Image();
                probe.onload = () => {
                    const width = Number(probe.naturalWidth) || 0;
                    const height = Number(probe.naturalHeight) || 0;
                    updateMetadata({
                        resolution: (width > 0 && height > 0) ? `${formatInteger(width)} x ${formatInteger(height)}` : '-',
                        fileSize: formatBytes(blob.size),
                        aspectRatio: computeAspectRatioLabel(width, height),
                        format: blob.type || (filename.includes('.') ? filename.split('.').pop().toUpperCase() : '-')
                    });
                    try { windowRef.URL.revokeObjectURL(objectUrl); } catch (_error) { /* ignore */ }
                };
                probe.onerror = () => {
                    updateMetadata({
                        resolution: '-',
                        fileSize: formatBytes(blob.size),
                        aspectRatio: '-',
                        format: blob.type || (filename.includes('.') ? filename.split('.').pop().toUpperCase() : '-')
                    });
                    try { windowRef.URL.revokeObjectURL(objectUrl); } catch (_error) { /* ignore */ }
                };
                probe.src = objectUrl;
            })
            .catch((error) => {
                console.warn('[TextureInspector] Failed to load metadata:', error);
                updateMetadata({
                    resolution: '-',
                    fileSize: '-',
                    aspectRatio: '-',
                    format: (filename.includes('.') ? filename.split('.').pop().toUpperCase() : '-')
                });
            });
    }

    function renderAudioFileInspector(contentDiv, selectedFilePath, filename) {
        const previewUrl = getFilePreviewUrl(selectedFilePath);
        const cacheBustedPreviewUrl = previewUrl + (previewUrl.includes('?') ? '&' : '?') + 't=' + Date.now();
        const relativePath = toRelativePath(selectedFilePath);
        const audioId = `file-inspector-audio-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
        const statusId = `${audioId}-status`;
        contentDiv.innerHTML = `
            <div style="padding: 10px;">
                <div style="font-weight: bold; margin-bottom: 10px; color: #dcb67a;">Audio Inspector</div>
                <div style="font-size: 13px; margin-bottom: 8px;"><strong>${filename}</strong></div>
                <div style="font-size: 11px; margin-bottom: 12px; color: var(--editor-text-muted); word-break: break-all;">${relativePath}</div>
                <div style="border: 1px solid var(--editor-border); border-radius: 6px; background: #111; padding: 10px;">
                    <audio id="${audioId}" controls preload="auto" style="width: 100%;">
                        Your browser does not support audio playback.
                    </audio>
                    <div id="${statusId}" style="margin-top: 8px; font-size: 11px; color: var(--editor-text-muted);">Loading audio metadata...</div>
                </div>
                <div data-asset-open-program-picker></div>
            </div>
        `;

        mountAssetOpenProgramPicker(contentDiv, selectedFilePath, 'audio');
        const audioEl = documentRef.getElementById(audioId);
        const statusEl = documentRef.getElementById(statusId);
        if (!audioEl) return;

        const updateStatus = (text) => {
            if (statusEl) statusEl.textContent = text;
        };

        const clearStatus = () => {
            if (statusEl) statusEl.style.display = 'none';
        };

        windowRef.fetch(cacheBustedPreviewUrl, { cache: 'no-store' })
            .then((response) => {
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                return response.blob();
            })
            .then((blob) => {
                if (!contentDiv.contains(audioEl)) return;
                if (activeAudioObjectUrl) {
                    try { windowRef.URL.revokeObjectURL(activeAudioObjectUrl); } catch (_error) { /* ignore */ }
                    activeAudioObjectUrl = '';
                }
                activeAudioObjectUrl = windowRef.URL.createObjectURL(blob);
                audioEl.src = activeAudioObjectUrl;
                audioEl.load();
                clearStatus();
            })
            .catch((error) => {
                console.warn('[FileInspector] Blob audio preview failed. Falling back to direct stream URL.', error);
                if (!contentDiv.contains(audioEl)) return;
                audioEl.src = cacheBustedPreviewUrl;
                audioEl.load();
                updateStatus('Streaming preview mode. Metadata may appear gradually for some files.');
            });
    }

    function renderVideoFileInspector(contentDiv, selectedFilePath, filename) {
        const previewUrl = getFilePreviewUrl(selectedFilePath);
        const relativePath = toRelativePath(selectedFilePath);
        const videoId = `file-inspector-video-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
        const statusId = `${videoId}-status`;
        contentDiv.innerHTML = `
            <div style="padding: 10px;">
                <div style="font-weight: bold; margin-bottom: 10px; color: #dcb67a;">Video Inspector</div>
                <div style="font-size: 13px; margin-bottom: 8px;"><strong>${filename}</strong></div>
                <div style="font-size: 11px; margin-bottom: 12px; color: var(--editor-text-muted); word-break: break-all;">${relativePath}</div>
                <div style="border: 1px solid var(--editor-border); border-radius: 6px; background: #111; padding: 10px;">
                    <video id="${videoId}" controls preload="metadata" style="width: 100%; max-height: 220px; background: #000;"></video>
                    <div id="${statusId}" style="margin-top: 8px; font-size: 11px; color: var(--editor-text-muted);">Loading video metadata...</div>
                </div>
                <div data-asset-open-program-picker></div>
            </div>
        `;

        mountAssetOpenProgramPicker(contentDiv, selectedFilePath, 'video');
        const videoEl = documentRef.getElementById(videoId);
        const statusEl = documentRef.getElementById(statusId);
        if (!videoEl) return;
        videoEl.onloadedmetadata = () => {
            if (!statusEl) return;
            const width = Number(videoEl.videoWidth) || 0;
            const height = Number(videoEl.videoHeight) || 0;
            const duration = Number(videoEl.duration);
            const durationLabel = Number.isFinite(duration) ? `${duration.toFixed(2)}s` : 'Unknown duration';
            statusEl.textContent = `${width && height ? `${width} x ${height}` : 'Unknown resolution'} • ${durationLabel}`;
        };
        videoEl.onerror = () => {
            if (statusEl) statusEl.textContent = 'Preview unavailable for this video format.';
        };
        videoEl.src = previewUrl + (previewUrl.includes('?') ? '&' : '?') + `t=${Date.now()}`;
        videoEl.load();
    }

    function renderGenericFileInspector(contentDiv, selectedFilePath, filename) {
        const currentSceneName = getCurrentSceneName();
        const buildSceneInspectorContent = getBuildSceneInspectorContent();
        const bindSceneInspectorControls = getBindSceneInspectorControls();

        const isSceneFile = filename.endsWith('.scene');
        const sceneNameFromFile = filename.replace('.scene', '');
        const isCurrentlyLoaded = isSceneFile && currentSceneName === sceneNameFromFile;
        const relativePath = toRelativePath(selectedFilePath);
        const escapedPath = String(selectedFilePath).replace(/'/g, "\\'");

        contentDiv.innerHTML = `
            <div style="padding: 10px;">
                <div style="font-weight: bold; margin-bottom: 10px; color: #dcb67a;">File Inspector</div>
                <div style="font-size: 13px; margin-bottom: 10px; display: flex; flex-direction: column; gap: 8px;">
                    <div><span style="color:var(--editor-text-soft)">Name:</span> <strong>${filename}</strong></div>
                    <div><span style="color:var(--editor-text-soft)">Path:</span> <span style="font-size: 11px; color: var(--editor-text-muted); word-break: break-all;">${relativePath}</span></div>
                    ${isCurrentlyLoaded ? `<div style="color: var(--editor-success); font-size: 11px;">[Loaded] Currently Loaded</div>` : ''}
                </div>
                ${isSceneFile ? `
                    <button class="pm-btn" style="padding: 8px; width: 100%; font-size: 12px; margin-top: 10px;"
                            onclick="window.loadScene('${escapedPath}')">
                        Load Scene
                    </button>
                ` : ''}
                ${isCurrentlyLoaded && buildSceneInspectorContent ? `
                    <div class="inspector-tab-content">
                        ${buildSceneInspectorContent()}
                    </div>
                ` : ''}
            </div>
        `;

        if (isCurrentlyLoaded && bindSceneInspectorControls) {
            bindSceneInspectorControls(selectedFilePath);
        }
    }

    function renderSelectedFileInspector({ contentDiv, selectedFilePath }) {
        if (!contentDiv || !selectedFilePath) return false;
        cleanupModelInspectorPreview(contentDiv);
        if (activeAudioObjectUrl) {
            try { windowRef.URL.revokeObjectURL(activeAudioObjectUrl); } catch (_error) { /* ignore */ }
            activeAudioObjectUrl = '';
        }

        const normalized = normalizeInspectablePath(selectedFilePath);
        contentDiv.dataset.inspectedFilePath = normalized;
        const filename = normalized.split('/').pop();
        if (!filename) return false;
        if (filename.endsWith('.mat')) return false;

        if (filename.endsWith('.js') || filename.endsWith('.py')) {
            renderScriptFileInspector(contentDiv, selectedFilePath, filename);
            return true;
        }

        if (filename.endsWith('.model')) {
            renderModelFileInspector(contentDiv, selectedFilePath, filename);
            return true;
        }

        if (filename.endsWith('.action') || filename.endsWith('.actionsrc')) {
            renderActionFileInspector(contentDiv, selectedFilePath, filename);
            return true;
        }

        const ext = filename.includes('.') ? filename.split('.').pop().toLowerCase() : '';
        if (TEXTURE_EXTENSIONS.has(ext)) {
            renderTextureFileInspector(contentDiv, selectedFilePath, filename);
            return true;
        }

        if (AUDIO_EXTENSIONS.has(ext)) {
            renderAudioFileInspector(contentDiv, selectedFilePath, filename);
            return true;
        }

        if (VIDEO_EXTENSIONS.has(ext)) {
            renderVideoFileInspector(contentDiv, selectedFilePath, filename);
            return true;
        }

        renderGenericFileInspector(contentDiv, selectedFilePath, filename);
        return true;
    }

    const controller = {
        renderSelectedFileInspector,
        installGlobals() {
            windowRef.renderSelectedFileInspector = renderSelectedFileInspector;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__fileInspectorController = controller;
    setEditorContextValue('fileInspectorController', controller);
    return controller;
}
