export const EDGE_DATABASE_DOCUMENT_FORMAT = 'EDGE_DATABASE';
export const EDGE_DATABASE_DOCUMENT_VERSION = 1;

function parseDatabaseValue(content) {
    const raw = String(content || '').trim();
    if (!raw) return [];

    try {
        return JSON.parse(raw);
    } catch (_jsonError) {
        return Function('"use strict"; return (' + raw + ');')();
    }
}

/**
 * Reads both legacy array-only databases and schema-aware EDGE database documents.
 */
export function parseDatabaseDocument(content) {
    const parsed = parseDatabaseValue(content);
    if (Array.isArray(parsed)) {
        return {
            format: EDGE_DATABASE_DOCUMENT_FORMAT,
            version: 0,
            schema: [],
            items: parsed,
            legacy: true
        };
    }

    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.items)) {
        throw new Error('Database file must contain an array or an EDGE database document.');
    }

    return {
        format: EDGE_DATABASE_DOCUMENT_FORMAT,
        version: Number.isInteger(Number(parsed.version)) ? Number(parsed.version) : EDGE_DATABASE_DOCUMENT_VERSION,
        schema: Array.isArray(parsed.schema) ? parsed.schema : [],
        items: parsed.items,
        legacy: false
    };
}

export function serializeDatabaseDocument(items, schema) {
    return JSON.stringify({
        format: EDGE_DATABASE_DOCUMENT_FORMAT,
        version: EDGE_DATABASE_DOCUMENT_VERSION,
        schema: Array.isArray(schema) ? schema : [],
        items: Array.isArray(items) ? items : []
    }, null, 2);
}

export function extractDatabaseItems(content) {
    return parseDatabaseDocument(content).items;
}
