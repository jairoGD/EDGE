export const MATERIAL_SHADER_COLOR_RAMP_STOP_SOCKET_PREFIX = 'Stop Color::';

export function createMaterialShaderColorRampStopId(index = 0) {
    return `stop-${Date.now().toString(36)}-${index}-${Math.random().toString(36).slice(2, 7)}`;
}

export function ensureMaterialShaderColorRampStopIds(stops) {
    const usedIds = new Set();
    return (Array.isArray(stops) ? stops : []).map((stop, index) => {
        const source = stop && typeof stop === 'object' ? stop : {};
        let id = typeof source.id === 'string' ? source.id.trim() : '';
        if (!id || usedIds.has(id)) {
            id = `stop-${index}`;
            let suffix = 1;
            while (usedIds.has(id)) {
                id = `stop-${index}-${suffix}`;
                suffix += 1;
            }
        }
        usedIds.add(id);
        return { ...source, id };
    });
}

export function getMaterialShaderColorRampStopSocket(stopOrId) {
    const id = typeof stopOrId === 'string'
        ? stopOrId
        : String(stopOrId && stopOrId.id || '');
    return `${MATERIAL_SHADER_COLOR_RAMP_STOP_SOCKET_PREFIX}${id}`;
}

export function getMaterialShaderColorRampStopIdFromSocket(socketName) {
    const socket = String(socketName || '');
    if (!socket.startsWith(MATERIAL_SHADER_COLOR_RAMP_STOP_SOCKET_PREFIX)) return '';
    return socket.slice(MATERIAL_SHADER_COLOR_RAMP_STOP_SOCKET_PREFIX.length);
}

export function isMaterialShaderColorRampStopSocket(socketName) {
    return !!getMaterialShaderColorRampStopIdFromSocket(socketName);
}
