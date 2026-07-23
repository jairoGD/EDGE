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

export const GLOBAL_VARIABLE_TYPES = Object.freeze([
    ...DATABASE_FIELD_TYPES,
    'Dictionary'
]);
