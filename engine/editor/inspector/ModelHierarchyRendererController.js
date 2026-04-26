import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createModelHierarchyRendererController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__modelHierarchyRendererController) return windowRef.__modelHierarchyRendererController;

    const uiIcon = (...args) => {
        if (typeof options.uiIcon === 'function') return options.uiIcon(...args);
        if (typeof windowRef.uiIcon === 'function') return windowRef.uiIcon(...args);
        return '[]';
    };

    function renderModelHierarchy(node, materialMap = {}, depth = 0) {
        let html = `<div style="padding-left: ${depth * 15}px; margin-bottom: 3px; display: flex; align-items: center; white-space: nowrap;">`;

        let icon = uiIcon('object');
        let color = '#dcb67a';
        let extraInfo = '';

        if (node.type === 'Mesh' || node.type === 'SkinnedMesh') {
            icon = uiIcon('mesh');
            color = 'var(--editor-success)';

            if (node.material) {
                const mats = Array.isArray(node.material) ? node.material : [node.material];
                const names = mats.map((uuid) => materialMap[uuid] || uuid.substring(0, 8));
                extraInfo = `<span style="color: var(--editor-text-soft); margin-left: 10px; font-size: 10px;">(Mat: ${names.join(', ')})</span>`;
            }
        } else if (node.type === 'Bone') {
            icon = uiIcon('bone');
            color = '#ce9178';
        } else if (node.type === 'PerspectiveCamera' || node.type === 'OrthographicCamera') {
            icon = uiIcon('camera');
            color = '#569cd6';
        } else if (node.type.includes('Light')) {
            icon = uiIcon('light');
            color = '#dcdcaa';
        }

        html += `<span class="icon-glyph" style="margin-right: 6px; font-size: 12px;">${icon}</span>`;
        html += `<span style="color: ${color}; font-weight: ${depth === 0 ? 'bold' : 'normal'};">${node.name || '<span style="color:#666; font-style:italic;">unnamed</span>'}</span>`;
        html += `<span style="color: #555; font-size: 9px; margin-left: 8px;">${node.type}</span>`;
        html += extraInfo;
        html += '</div>';

        if (node.children && node.children.length > 0) {
            node.children.forEach((child) => {
                html += renderModelHierarchy(child, materialMap, depth + 1);
            });
        }

        return html;
    }

    function installGlobals() {
        windowRef.uiRenderModelHierarchy = renderModelHierarchy;
    }

    const controller = {
        renderModelHierarchy,
        installGlobals
    };

    installGlobals();
    windowRef.__modelHierarchyRendererController = controller;
    setEditorContextValue('modelHierarchyRendererController', controller);
    return controller;
}
