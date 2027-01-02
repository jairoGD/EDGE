export const DATABASE_FIELD_TYPES = Object.freeze([
    'String',
    'Text',
    'Int',
    'Float',
    'Boolean',
    'Texture',
    'Sound',
    'Prefab',
    'Model',
    'Material',
    'Scene',
    'Logic',
    'Action',
    'Func',
    'Script',
    'Color',
    'URL',
    'Date',
    'Time',
    'DateTime',
    'Vector2',
    'Vector3',
    'Database',
    'Font',
    'Video',
    'File',
    'Array',
    'Object',
    'JSON',
    'Any'
]);

export const VARIABLE_TYPE_CATEGORIES = Object.freeze({
    Common: Object.freeze(['Boolean', 'Int', 'Float', 'String', 'Text', 'Object', 'Vector2', 'Vector3', 'Color']),
    Collections: Object.freeze(['Array', 'Dictionary', 'JSON', 'Any']),
    Assets: Object.freeze(['Prefab', 'Texture', 'Sound', 'Model', 'Material', 'Scene', 'Action', 'Logic', 'Script', 'Database', 'Font', 'Video', 'File']),
    Advanced: Object.freeze(['Func', 'URL', 'Date', 'Time', 'DateTime'])
});

export const GLOBAL_VARIABLE_TYPES = Object.freeze(Object.values(VARIABLE_TYPE_CATEGORIES).flat());
