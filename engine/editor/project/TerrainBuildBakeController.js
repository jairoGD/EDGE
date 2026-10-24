import { bakeTerrainMeshAsset } from '../../core/terrain/TerrainBakedMesh.js?v=1';

function markBakedTerrainObjects(value) {
    let changed = false;
    const visit = (entry) => {
        if (!entry || typeof entry !== 'object') return;
        if (entry.type === 'Terrain' && entry.terrain?.assetPath) {
            entry.terrain.baked = true;
            changed = true;
        }
        if (Array.isArray(entry)) entry.forEach(visit);
        else Object.values(entry).forEach(visit);
    };
    visit(value);
    return changed;
}

export async function bakeTerrainAssetsInBuildProject(projectRoot, fetchRef = globalThis.fetch, THREE = globalThis.THREE) {
    const root = String(projectRoot || '').replace(/\\/g, '/').replace(/\/$/, '');
    if (!root || !fetchRef) throw new Error('Build project path is required for Terrain bake.');
    const terrainPaths = [];
    const scenePaths = [];
    const pending = [root];
    while (pending.length) {
        const directory = pending.pop();
        const response = await fetchRef('/fs/list?path=' + encodeURIComponent(directory));
        if (!response.ok) throw new Error(`Could not scan build project: ${directory}`);
        const data = await response.json();
        for (const item of data.items || []) {
            const path = `${directory}/${item.name}`;
            if (item.isDir) pending.push(path);
            else if (item.name.toLowerCase().endsWith('.terrain.model')) terrainPaths.push(path);
            else if (/\.(scene|prefab)$/i.test(item.name)) scenePaths.push(path);
        }
    }
    const readJson = async (path) => {
        const response = await fetchRef('/fs/read?path=' + encodeURIComponent(path));
        if (!response.ok) throw new Error(`Could not read build asset: ${path}`);
        return response.json();
    };
    const writeJson = async (path, value) => {
        const response = await fetchRef('/api/save', {
            method: 'POST', body: JSON.stringify({ path, content: JSON.stringify(value) })
        });
        if (!response.ok) throw new Error(`Could not write baked Terrain asset: ${path}`);
    };
    for (const path of terrainPaths) {
        const source = await readJson(path);
        if (source?.metadata?.type !== 'EDGEVoxelTerrain') throw new Error(`Invalid Terrain asset in build: ${path}`);
        await writeJson(path, bakeTerrainMeshAsset(source, {}, THREE));
    }
    for (const path of scenePaths) {
        const scene = await readJson(path);
        if (markBakedTerrainObjects(scene)) await writeJson(path, scene);
    }
    return { terrainCount: terrainPaths.length, sceneCount: scenePaths.length };
}
