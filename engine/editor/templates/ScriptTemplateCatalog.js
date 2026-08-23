export const SCRIPT_TEMPLATE_CATALOG = Object.freeze({
    python: Object.freeze([
        Object.freeze({
            id: 'state-machine',
            label: 'State Machine',
            filename: 'state_machine.py',
            sourcePath: 'engine/editor/templates/python/state_machine.py',
            description: 'Native per-script state machine with START, MENU, and GAME example states.'
        }),
        Object.freeze({
            id: 'character-controller',
            label: 'Character Controller',
            filename: 'character_controller.py',
            sourcePath: 'engine/editor/templates/python/character_controller.py',
            description: 'Simple camera-relative character movement using the active camera and default input axes.'
        })
    ])
});

export function getScriptTemplates(language) {
    const normalizedLanguage = String(language || '').trim().toLowerCase();
    const templates = SCRIPT_TEMPLATE_CATALOG[normalizedLanguage];
    return Array.isArray(templates) ? templates.slice() : [];
}

export function getScriptTemplate(language, templateId) {
    const normalizedId = String(templateId || '').trim().toLowerCase();
    return getScriptTemplates(language).find((template) => template.id === normalizedId) || null;
}
