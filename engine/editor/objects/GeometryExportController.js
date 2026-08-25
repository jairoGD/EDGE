function sanitizeFileName(value) {
    const normalized = String(value || 'Blockout')
        .trim()
        .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_')
        .replace(/[. ]+$/g, '');
    return normalized || 'Blockout';
}

function hasSelectedAncestor(object, selectedObjects) {
    let parent = object ? object.parent : null;
    while (parent) {
        if (selectedObjects.has(parent)) return true;
        parent = parent.parent;
    }
    return false;
}

export function getGeometryExportRootObjects(objects = []) {
    const uniqueObjects = [];
    const seen = new Set();
    (Array.isArray(objects) ? objects : []).forEach((object) => {
        if (!object || object.isVirtual || seen.has(object)) return;
        seen.add(object);
        uniqueObjects.push(object);
    });
    const selectedObjects = new Set(uniqueObjects);
    return uniqueObjects.filter((object) => !hasSelectedAncestor(object, selectedObjects));
}

function isEditorHelperNode(node) {
    if (!node) return true;
    if (node.userData && (node.userData.isHelper || node.userData.editorHelper)) return true;
    const name = String(node.name || '');
    return name === 'EmptyGizmo'
        || name.startsWith('__editor')
        || name.endsWith('Helper');
}

function nodeBelongsToGameObject(node, gameObject) {
    let current = node;
    while (current) {
        if (isEditorHelperNode(current)) return false;
        const owner = current.userData && current.userData.gameObject;
        if (owner && owner !== gameObject) return false;
        if (current === gameObject.mesh) return true;
        current = current.parent;
    }
    return false;
}

export function collectExportableGeometryEntries(objects = []) {
    const roots = getGeometryExportRootObjects(objects);
    const entries = [];
    const visitedGameObjects = new Set();
    const visitedNodes = new Set();

    const visitGameObject = (gameObject) => {
        if (!gameObject || visitedGameObjects.has(gameObject)) return;
        visitedGameObjects.add(gameObject);

        const objectRoot = gameObject.mesh;
        if (objectRoot && typeof objectRoot.traverse === 'function') {
            if (typeof objectRoot.updateWorldMatrix === 'function') objectRoot.updateWorldMatrix(true, true);
            else if (typeof objectRoot.updateMatrixWorld === 'function') objectRoot.updateMatrixWorld(true);

            objectRoot.traverse((node) => {
                if (!node || visitedNodes.has(node) || !node.geometry) return;
                if (!(node.isMesh || node.isSkinnedMesh || node.isInstancedMesh)) return;
                if (!nodeBelongsToGameObject(node, gameObject)) return;
                visitedNodes.add(node);
                entries.push({ gameObject, node });
            });
        }

        (Array.isArray(gameObject.children) ? gameObject.children : []).forEach(visitGameObject);
    };

    roots.forEach(visitGameObject);
    return entries;
}

function copyColor(target, source) {
    if (!target || !source || typeof target.copy !== 'function') return;
    target.copy(source);
}

function createPortableMaterial(THREE, sourceMaterial, fallbackName) {
    const material = new THREE.MeshStandardMaterial();
    material.name = String(sourceMaterial && sourceMaterial.name || fallbackName || 'Material');
    copyColor(material.color, sourceMaterial && sourceMaterial.color);
    copyColor(material.emissive, sourceMaterial && sourceMaterial.emissive);
    material.emissiveIntensity = Number.isFinite(sourceMaterial && sourceMaterial.emissiveIntensity)
        ? sourceMaterial.emissiveIntensity
        : 1;
    material.metalness = Number.isFinite(sourceMaterial && sourceMaterial.metalness)
        ? sourceMaterial.metalness
        : 0;
    material.roughness = Number.isFinite(sourceMaterial && sourceMaterial.roughness)
        ? sourceMaterial.roughness
        : 1;
    material.opacity = Number.isFinite(sourceMaterial && sourceMaterial.opacity)
        ? sourceMaterial.opacity
        : 1;
    material.transparent = material.opacity < 1 || !!(sourceMaterial && sourceMaterial.transparent);
    material.alphaTest = Number.isFinite(sourceMaterial && sourceMaterial.alphaTest)
        ? sourceMaterial.alphaTest
        : 0;
    material.vertexColors = !!(sourceMaterial && sourceMaterial.vertexColors);
    material.side = sourceMaterial && sourceMaterial.side === THREE.DoubleSide
        ? THREE.DoubleSide
        : THREE.FrontSide;
    return material;
}

function createPortableMaterials(THREE, entry) {
    const sourceMaterials = Array.isArray(entry.node.material)
        ? entry.node.material
        : [entry.node.material];
    const slotNames = Array.isArray(entry.gameObject.materialSlotNames)
        ? entry.gameObject.materialSlotNames
        : [];
    const materials = sourceMaterials.map((sourceMaterial, index) => createPortableMaterial(
        THREE,
        sourceMaterial,
        slotNames[index] || `Material_${index + 1}`
    ));
    return Array.isArray(entry.node.material) ? materials : materials[0];
}

function applyWorldMatrix(THREE, target, matrix) {
    if (!target || !matrix) return;
    if (target.matrix && typeof target.matrix.copy === 'function') target.matrix.copy(matrix);
    if (typeof matrix.decompose === 'function') {
        matrix.decompose(target.position, target.quaternion, target.scale);
    }
    target.matrixAutoUpdate = true;
}

function createExportMesh(THREE, entry, matrix, instanceSuffix = '') {
    const geometry = entry.node.geometry;
    const material = createPortableMaterials(THREE, entry);
    const mesh = new THREE.Mesh(geometry, material);
    const objectName = String(entry.gameObject.name || 'Object');
    const meshName = String(entry.node.name || 'Mesh');
    mesh.name = `${objectName}_${meshName}${instanceSuffix}`;
    mesh.userData = {
        sourceObjectName: objectName,
        sourceObjectUUID: String(entry.gameObject.uuid || ''),
        sourceMeshName: meshName
    };
    applyWorldMatrix(THREE, mesh, matrix);
    return mesh;
}

export function buildGeometryExportGroup(THREE, objects = []) {
    if (!THREE || typeof THREE.Group !== 'function' || typeof THREE.Mesh !== 'function') return null;
    const entries = collectExportableGeometryEntries(objects);
    const group = new THREE.Group();
    group.name = 'EDGE_Blockout_Export';

    entries.forEach((entry) => {
        const node = entry.node;
        if (node.isInstancedMesh && Number(node.count) > 0 && typeof node.getMatrixAt === 'function') {
            for (let index = 0; index < node.count; index += 1) {
                const instanceMatrix = new THREE.Matrix4();
                const worldMatrix = new THREE.Matrix4();
                node.getMatrixAt(index, instanceMatrix);
                worldMatrix.multiplyMatrices(node.matrixWorld, instanceMatrix);
                group.add(createExportMesh(THREE, entry, worldMatrix, `_Instance_${index + 1}`));
            }
            return;
        }

        group.add(createExportMesh(THREE, entry, node.matrixWorld));
    });

    return group;
}

function normalizeExportPath(value) {
    return String(value || '').trim().replace(/\\/g, '/').replace(/\/{2,}/g, '/');
}

function getParentExportPath(value) {
    const normalized = normalizeExportPath(value).replace(/\/+$/g, '');
    const separatorIndex = normalized.lastIndexOf('/');
    if (separatorIndex < 0) return '';
    if (separatorIndex === 2 && /^[a-zA-Z]:/.test(normalized)) return normalized.slice(0, 3);
    return normalized.slice(0, separatorIndex);
}

export function resolveGeometryExportPath(selection, fallbackFileName = 'Blockout.glb') {
    if (!selection || typeof selection !== 'object') return '';
    let directory = normalizeExportPath(selection.path);
    if (/\.glb$/i.test(directory)) directory = getParentExportPath(directory);
    if (!directory) return '';

    let fileName = sanitizeFileName(selection.fileName || fallbackFileName);
    if (!/\.glb$/i.test(fileName)) fileName += '.glb';
    return `${directory.replace(/\/+$/g, '')}/${fileName}`;
}

function pickGeometryExportPath(windowRef, defaultFileName) {
    if (!windowRef || typeof windowRef.showPicker !== 'function') return Promise.resolve('');
    const startPath = normalizeExportPath(windowRef.projectRoot || 'C:/') || 'C:/';
    return new Promise((resolve) => {
        windowRef.showPicker(
            'Export Geometry (.glb)',
            startPath,
            (selection) => resolve(resolveGeometryExportPath(selection, defaultFileName)),
            ['.glb'],
            {
                confirmLabel: 'Export',
                fileName: {
                    label: 'File Name',
                    placeholder: 'Blockout.glb',
                    value: defaultFileName
                }
            }
        );
    });
}

async function saveGeometryBlob(windowRef, blob, filePath, fetchOverride = null) {
    const fetchRef = fetchOverride || (windowRef && windowRef.fetch
        ? windowRef.fetch.bind(windowRef)
        : globalThis.fetch);
    if (typeof fetchRef !== 'function') throw new Error('Binary save API is unavailable.');

    const response = await fetchRef(`/api/save_binary?path=${encodeURIComponent(filePath)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'model/gltf-binary' },
        body: blob
    });
    if (!response || !response.ok) {
        throw new Error(`Could not save GLB${response ? ` (HTTP ${response.status})` : ''}.`);
    }

    const documentRef = windowRef && windowRef.document;
    const browserContent = documentRef && documentRef.getElementById
        ? documentRef.getElementById('browser-content')
        : null;
    const visibleDirectory = normalizeExportPath(browserContent && browserContent.dataset
        ? browserContent.dataset.currentPath
        : '').replace(/\/+$/g, '').toLowerCase();
    const exportDirectory = getParentExportPath(filePath).replace(/\/+$/g, '').toLowerCase();
    if (visibleDirectory && visibleDirectory === exportDirectory && typeof windowRef.loadDirectory === 'function') {
        await Promise.resolve(windowRef.loadDirectory(getParentExportPath(filePath)));
    }
    return true;
}

export async function exportGameObjectGeometry(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const THREE = options.THREE || (windowRef && windowRef.THREE);
    const roots = getGeometryExportRootObjects(options.objects || []);
    const group = buildGeometryExportGroup(THREE, roots);
    const meshCount = group && Array.isArray(group.children) ? group.children.length : 0;
    if (!group || meshCount === 0) {
        return { exported: false, meshCount: 0, reason: 'NO_GEOMETRY' };
    }

    const baseName = roots.length === 1 ? roots[0].name : 'Blockout';
    const defaultFileName = `${sanitizeFileName(baseName)}.glb`;
    const filePath = options.filePath
        ? normalizeExportPath(options.filePath)
        : await pickGeometryExportPath(windowRef, defaultFileName);
    if (!filePath) {
        return {
            exported: false,
            cancelled: true,
            meshCount,
            reason: windowRef && typeof windowRef.showPicker === 'function'
                ? 'CANCELLED'
                : 'PICKER_UNAVAILABLE'
        };
    }

    const loadExporter = typeof options.loadExporter === 'function'
        ? options.loadExporter
        : () => import('three/addons/exporters/GLTFExporter.js');
    const { GLTFExporter } = await loadExporter();
    const exporter = new GLTFExporter();
    const result = typeof exporter.parseAsync === 'function'
        ? await exporter.parseAsync(group, { binary: true, onlyVisible: false })
        : await new Promise((resolve, reject) => {
            exporter.parse(group, resolve, reject, { binary: true, onlyVisible: false });
        });

    const fileName = filePath.split('/').pop() || defaultFileName;
    const BlobRef = options.Blob || (windowRef && windowRef.Blob) || globalThis.Blob;
    const blob = new BlobRef([result], { type: 'model/gltf-binary' });
    const saved = typeof options.save === 'function'
        ? await options.save(blob, filePath)
        : await saveGeometryBlob(windowRef, blob, filePath, options.fetch);

    return {
        exported: saved !== false,
        meshCount,
        fileName,
        filePath,
        blob
    };
}
