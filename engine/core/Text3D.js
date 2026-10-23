import * as THREE from 'three';
import { GameObject } from './GameObject.js?v=183';
import { ExtrudeGeometry } from '../geometries/ExtrudeGeometry.js';
import { ShapeGeometry } from '../geometries/ShapeGeometry.js';

const DEFAULT_BITMAP_FONT = Object.freeze({
    A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
    B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
    C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
    D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
    E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
    F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
    G: ['01111', '10000', '10000', '10111', '10001', '10001', '01111'],
    H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
    I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
    J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
    K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
    L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
    M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
    N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
    O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
    P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
    Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
    R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
    S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
    T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
    U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
    V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
    W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
    X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
    Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
    Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
    0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
    1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
    3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
    4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
    5: ['11111', '10000', '10000', '11110', '00001', '00001', '11110'],
    6: ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
    7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
    9: ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
    '?': ['01110', '10001', '00001', '00010', '00100', '00000', '00100'],
    '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
    '.': ['00000', '00000', '00000', '00000', '00000', '00110', '00110'],
    ',': ['00000', '00000', '00000', '00000', '00110', '00110', '01100'],
    ':': ['00000', '00110', '00110', '00000', '00110', '00110', '00000'],
    '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
    '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
    '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
    '\\': ['10000', '01000', '01000', '00100', '00010', '00010', '00001'],
    '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
    ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
    '[': ['01110', '01000', '01000', '01000', '01000', '01000', '01110'],
    ']': ['01110', '00010', '00010', '00010', '00010', '00010', '01110'],
    '#': ['01010', '01010', '11111', '01010', '11111', '01010', '01010'],
    '*': ['00000', '10101', '01110', '11111', '01110', '10101', '00000'],
    '=': ['00000', '00000', '11111', '00000', '11111', '00000', '00000'],
    _: ['00000', '00000', '00000', '00000', '00000', '00000', '11111']
});

const TEXT_3D_FONT_CACHE = new Map();
const TEXT_3D_FONT_DATA_CACHE = new Map();
let TEXT_3D_FONT_LOADER_PROMISE = null;
let TEXT_3D_TTF_LOADER_PROMISE = null;

function toSafeNumber(value, fallback, min = -Infinity, max = Infinity) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, number));
}

function normalizePath(value) {
    return String(value || '').trim().replace(/\\/g, '/');
}

function rectangleShape(x, y, width, height) {
    const shape = new THREE.Shape();
    shape.moveTo(x, y);
    shape.lineTo(x + width, y);
    shape.lineTo(x + width, y + height);
    shape.lineTo(x, y + height);
    shape.lineTo(x, y);
    return shape;
}

function applyItalicSlant(geometry, slant) {
    const position = geometry && geometry.attributes && geometry.attributes.position;
    if (!position || !Number.isFinite(slant) || Math.abs(slant) < 0.0001) return;
    for (let index = 0; index < position.count; index += 1) {
        position.setX(index, position.getX(index) + position.getY(index) * slant);
    }
    position.needsUpdate = true;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
}

export class Text3D extends GameObject {
    constructor(name = '3D Text', uuid = null) {
        super(name, uuid);
        this.type = 'Text3D';
        this.mesh = new THREE.Group();
        this.mesh.name = name;
        this.mesh.userData.gameObject = this;

        this._textValue = '3D Text';
        this._fontPath = '';
        this._fontSize = 1;
        this._depth = 0.12;
        this._curveSegments = 8;
        this._steps = 1;
        this._bevelEnabled = false;
        this._bevelThickness = 0.02;
        this._bevelSize = 0.015;
        this._bevelSegments = 2;
        this._align = 'left';
        this._lineHeight = 1.2;
        this._letterSpacing = 0;
        this._bold = false;
        this._italic = false;
        this._italicSlant = 0.18;
        this._textColor = '#ffffff';
        this._metalness = 0;
        this._roughness = 0.55;
        this._textBuildSerial = 0;
        this._rebuildSuspended = false;
        this._activeFontSource = 'fallback';
        this._lastFontError = '';
        this.textRoot = null;

        this.rebuildTextMesh();
    }

    get textValue() { return this._textValue; }
    set textValue(value) { this._setTextProperty('_textValue', String(value ?? '')); }

    get fontPath() { return this._fontPath; }
    set fontPath(value) { this._setTextProperty('_fontPath', normalizePath(value)); }

    get fontSize() { return this._fontSize; }
    set fontSize(value) { this._setTextProperty('_fontSize', toSafeNumber(value, 1, 0.01, 1000)); }

    get depth() { return this._depth; }
    set depth(value) { this._setTextProperty('_depth', toSafeNumber(value, 0.12, 0, 1000)); }

    get curveSegments() { return this._curveSegments; }
    set curveSegments(value) { this._setTextProperty('_curveSegments', Math.round(toSafeNumber(value, 8, 1, 64))); }

    get steps() { return this._steps; }
    set steps(value) { this._setTextProperty('_steps', Math.round(toSafeNumber(value, 1, 1, 64))); }

    get bevelEnabled() { return this._bevelEnabled; }
    set bevelEnabled(value) { this._setTextProperty('_bevelEnabled', !!value); }

    get bevelThickness() { return this._bevelThickness; }
    set bevelThickness(value) { this._setTextProperty('_bevelThickness', toSafeNumber(value, 0.02, 0, 1000)); }

    get bevelSize() { return this._bevelSize; }
    set bevelSize(value) { this._setTextProperty('_bevelSize', toSafeNumber(value, 0.015, 0, 1000)); }

    get bevelSegments() { return this._bevelSegments; }
    set bevelSegments(value) { this._setTextProperty('_bevelSegments', Math.round(toSafeNumber(value, 2, 0, 32))); }

    get align() { return this._align; }
    set align(value) {
        const normalized = ['left', 'center', 'right'].includes(String(value)) ? String(value) : 'left';
        this._setTextProperty('_align', normalized);
    }

    get lineHeight() { return this._lineHeight; }
    set lineHeight(value) { this._setTextProperty('_lineHeight', toSafeNumber(value, 1.2, 0.1, 20)); }

    get letterSpacing() { return this._letterSpacing; }
    set letterSpacing(value) { this._setTextProperty('_letterSpacing', toSafeNumber(value, 0, -10, 10)); }

    get bold() { return this._bold; }
    set bold(value) { this._setTextProperty('_bold', !!value); }

    get italic() { return this._italic; }
    set italic(value) { this._setTextProperty('_italic', !!value); }

    get italicSlant() { return this._italicSlant; }
    set italicSlant(value) { this._setTextProperty('_italicSlant', toSafeNumber(value, 0.18, -2, 2)); }

    get textColor() { return this._textColor; }
    set textColor(value) {
        const color = String(value || '#ffffff').trim();
        this._setTextProperty('_textColor', color || '#ffffff');
    }

    get metalness() { return this._metalness; }
    set metalness(value) { this._setTextProperty('_metalness', toSafeNumber(value, 0, 0, 1)); }

    get roughness() { return this._roughness; }
    set roughness(value) { this._setTextProperty('_roughness', toSafeNumber(value, 0.55, 0, 1)); }

    _setTextProperty(key, value) {
        if (this[key] === value) return;
        this[key] = value;
        if (!this._rebuildSuspended) this.rebuildTextMesh();
    }

    setText(value) {
        this.textValue = value;
        return this;
    }

    setFont(path) {
        this.fontPath = path;
        return this;
    }

    _createMaterial() {
        return new THREE.MeshStandardMaterial({
            color: new THREE.Color(this.textColor || '#ffffff'),
            roughness: this.roughness,
            metalness: this.metalness,
            side: THREE.DoubleSide
        });
    }

    _createGeometry(shapes) {
        const safeShapes = Array.isArray(shapes) && shapes.length ? shapes : [rectangleShape(0, 0, this.fontSize, this.fontSize * 0.2)];
        const options = {
            depth: this.depth,
            steps: this.steps,
            curveSegments: this.curveSegments,
            bevelEnabled: this.bevelEnabled,
            bevelThickness: this.bevelThickness,
            bevelSize: this.bevelSize,
            bevelSegments: this.bevelSegments
        };
        const geometry = this.depth > 0 ? new ExtrudeGeometry(safeShapes, options) : new ShapeGeometry(safeShapes, this.curveSegments);
        if (this.italic) applyItalicSlant(geometry, this.italicSlant);
        this._applyAlignment(geometry);
        return geometry;
    }

    _applyAlignment(geometry) {
        geometry.computeBoundingBox();
        const box = geometry.boundingBox;
        if (!box) return;
        let offsetX = 0;
        if (this.align === 'center') offsetX = -(box.min.x + box.max.x) * 0.5;
        if (this.align === 'right') offsetX = -box.max.x;
        if (offsetX !== 0) geometry.translate(offsetX, 0, 0);
    }

    _disposeTextRoot() {
        if (!this.textRoot) return;
        this.mesh.remove(this.textRoot);
        this.textRoot.traverse((node) => {
            if (node.geometry && typeof node.geometry.dispose === 'function') node.geometry.dispose();
            if (node.material && typeof node.material.dispose === 'function') node.material.dispose();
        });
        this.textRoot = null;
    }

    _applyShapes(shapes) {
        this._disposeTextRoot();
        const root = new THREE.Group();
        root.name = 'Text3DGeometry';
        root.userData.gameObject = this;

        const geometry = this._createGeometry(shapes);
        const material = this._createMaterial();
        const mesh = new THREE.Mesh(geometry, material);
        mesh.name = `${this.name}_Text`;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.gameObject = this;
        root.add(mesh);

        if (this.bold) {
            const boldMesh = new THREE.Mesh(geometry.clone(), this._createMaterial());
            boldMesh.name = `${this.name}_Text_Bold`;
            boldMesh.position.x = this.fontSize * 0.035;
            boldMesh.castShadow = true;
            boldMesh.receiveShadow = true;
            boldMesh.userData.gameObject = this;
            root.add(boldMesh);
        }

        root.traverse((node) => {
            node.userData.gameObject = this;
        });
        this.textRoot = root;
        this.mesh.add(root);
    }

    rebuildTextMesh() {
        const serial = ++this._textBuildSerial;
        this._lastFontError = '';

        if (!this.fontPath) {
            this._activeFontSource = 'fallback';
            this._applyShapes(this._generateFallbackShapes());
            return;
        }

        const hadRenderedText = !!this.textRoot;
        if (!hadRenderedText) {
            this._activeFontSource = 'fallback';
            this._applyShapes(this._generateFallbackShapes());
        }

        this._loadFontData(this.fontPath).then((fontData) => {
            if (serial !== this._textBuildSerial) return;
            if (!fontData) {
                this._lastFontError = 'Font did not load or is not a typeface JSON.';
                if (!hadRenderedText && !this.textRoot) {
                    this._activeFontSource = 'fallback';
                    this._applyShapes(this._generateFallbackShapes());
                }
                return;
            }
            return this._generateFontShapes(fontData).then((shapes) => {
                if (serial !== this._textBuildSerial) return;
                if (shapes.length > 0) {
                    this._activeFontSource = this.fontPath;
                    this._applyShapes(shapes);
                } else {
                    this._lastFontError = 'Font loaded but produced no shapes for this text.';
                    console.warn('[Text3D] Font loaded but produced no shapes:', this.fontPath);
                    if (!hadRenderedText && !this.textRoot) {
                        this._activeFontSource = 'fallback';
                        this._applyShapes(this._generateFallbackShapes());
                    }
                }
            });
        }).catch((error) => {
            this._lastFontError = error && error.message ? error.message : String(error || 'Unknown font error');
            console.warn('[Text3D] Font rebuild failed:', this.fontPath, error);
            if (!hadRenderedText && !this.textRoot) {
                this._activeFontSource = 'fallback';
                this._applyShapes(this._generateFallbackShapes());
            }
        });
    }

    async _generateFontShapes(fontData) {
        const officialFont = await this._createOfficialThreeFont(fontData);
        if (officialFont && typeof officialFont.generateShapes === 'function') {
            return officialFont.generateShapes(String(this.textValue || ''), this.fontSize);
        }
        return this._generateTypefaceShapes(fontData);
    }

    async _createOfficialThreeFont(fontData) {
        if (!TEXT_3D_FONT_LOADER_PROMISE) {
            TEXT_3D_FONT_LOADER_PROMISE = import('three/addons/loaders/FontLoader.js')
                .then((module) => module && module.FontLoader ? module.FontLoader : null)
                .catch((error) => {
                    console.warn('[Text3D] Official Three FontLoader unavailable, using local fallback:', error);
                    return null;
                });
        }
        const FontLoader = await TEXT_3D_FONT_LOADER_PROMISE;
        if (!FontLoader) return null;
        try {
            return new FontLoader().parse(fontData);
        } catch (error) {
            console.warn('[Text3D] Official Three FontLoader failed to parse font, using local fallback:', error);
            return null;
        }
    }

    async _convertOpenTypeFont(arrayBuffer) {
        if (!TEXT_3D_TTF_LOADER_PROMISE) {
            TEXT_3D_TTF_LOADER_PROMISE = import('three/addons/loaders/TTFLoader.js')
                .then((module) => module && module.TTFLoader ? module.TTFLoader : null)
                .catch((error) => {
                    console.warn('[Text3D] Official Three TTFLoader unavailable:', error);
                    return null;
                });
        }
        const TTFLoader = await TEXT_3D_TTF_LOADER_PROMISE;
        if (!TTFLoader) return null;
        try {
            return new TTFLoader().parse(arrayBuffer);
        } catch (error) {
            console.warn('[Text3D] TTF/OTF font conversion failed:', error);
            return null;
        }
    }

    _generateFallbackShapes() {
        const shapes = [];
        const cell = this.fontSize / 7;
        const glyphWidth = cell * 5;
        const baseGap = cell;
        const spacing = this.letterSpacing * this.fontSize;
        let cursorX = 0;
        let cursorY = 0;
        const text = String(this.textValue || '');

        for (const character of text) {
            if (character === '\n') {
                cursorX = 0;
                cursorY -= this.fontSize * this.lineHeight;
                continue;
            }
            if (character === ' ') {
                cursorX += glyphWidth * 0.75 + spacing;
                continue;
            }
            const glyph = DEFAULT_BITMAP_FONT[character.toUpperCase()] || DEFAULT_BITMAP_FONT['?'];
            for (let row = 0; row < glyph.length; row += 1) {
                const line = glyph[row];
                for (let column = 0; column < line.length; column += 1) {
                    if (line[column] !== '1') continue;
                    const x = cursorX + column * cell;
                    const y = cursorY + (glyph.length - row - 1) * cell;
                    shapes.push(rectangleShape(x, y, cell * 0.86, cell * 0.86));
                }
            }
            cursorX += glyphWidth + baseGap + spacing;
        }

        return shapes;
    }

    async _loadFontData(path) {
        const normalized = this._resolveFontPath(path);
        if (!normalized) return null;
        if (TEXT_3D_FONT_DATA_CACHE.has(normalized)) return TEXT_3D_FONT_DATA_CACHE.get(normalized);
        if (TEXT_3D_FONT_CACHE.has(normalized)) return TEXT_3D_FONT_CACHE.get(normalized);
        const extension = normalized.split('?')[0].split('.').pop().toLowerCase();
        const request = fetch(`/fs/read?path=${encodeURIComponent(normalized)}&t=${Date.now()}`)
            .then((response) => {
                if (!response.ok) {
                    console.warn('[Text3D] Font file could not be read:', normalized);
                    return null;
                }
                if (extension === 'ttf' || extension === 'otf') return response.arrayBuffer();
                return response.text();
            })
            .then((payload) => {
                if (!payload) return null;
                if (payload instanceof ArrayBuffer) {
                    return this._convertOpenTypeFont(payload);
                }
                const data = JSON.parse(payload);
                if (data && data.glyphs) return data;
                console.warn('[Text3D] Font JSON is not a Three.js typeface font:', normalized);
                return null;
            })
            .catch((error) => {
                console.warn('[Text3D] Font failed to load:', normalized, error);
                return null;
            })
            .then((fontData) => {
                if (fontData) TEXT_3D_FONT_DATA_CACHE.set(normalized, fontData);
                return fontData;
            });
        TEXT_3D_FONT_CACHE.set(normalized, request);
        return request;
    }

    _resolveFontPath(path) {
        const normalized = normalizePath(path);
        if (!normalized) return '';
        if (/^[A-Za-z]:\//.test(normalized) || normalized.startsWith('//')) return normalized;
        const engine = globalThis.window && globalThis.window.engineRef;
        if (engine && typeof engine.absolutizePath === 'function') return normalizePath(engine.absolutizePath(normalized));
        const projectRoot = globalThis.window && globalThis.window.projectRoot;
        return projectRoot ? normalizePath(`${projectRoot}/${normalized.replace(/^\/+/, '')}`) : normalized;
    }

    _generateTypefaceShapes(fontData) {
        const scale = this.fontSize / (fontData.resolution || 1000);
        const shapes = [];
        const lines = String(this.textValue || '').split('\n');

        lines.forEach((line, lineIndex) => {
            let offsetX = 0;
            const offsetY = -lineIndex * this.fontSize * this.lineHeight;
            for (const character of line) {
                const result = this._createGlyphPath(character, scale, offsetX, offsetY, fontData);
                if (result.path) shapes.push(...result.path.toShapes());
                offsetX += result.advance + this.letterSpacing * this.fontSize;
            }
        });

        return shapes;
    }

    _createGlyphPath(character, scale, offsetX, offsetY, fontData) {
        const glyphs = fontData.glyphs || {};
        const glyph = glyphs[character] || glyphs[character.toUpperCase()] || glyphs[character.toLowerCase()] || glyphs['?'];
        if (!glyph) return { path: null, advance: this.fontSize * 0.5 };
        const path = new THREE.ShapePath();
        const outline = String(glyph.o || '').trim().split(/\s+/);
        let index = 0;

        while (index < outline.length) {
            const action = outline[index++];
            if (action === 'm') {
                path.moveTo(offsetX + Number(outline[index++]) * scale, offsetY + Number(outline[index++]) * scale);
            } else if (action === 'l') {
                path.lineTo(offsetX + Number(outline[index++]) * scale, offsetY + Number(outline[index++]) * scale);
            } else if (action === 'q') {
                const x = offsetX + Number(outline[index++]) * scale;
                const y = offsetY + Number(outline[index++]) * scale;
                const cpx = offsetX + Number(outline[index++]) * scale;
                const cpy = offsetY + Number(outline[index++]) * scale;
                path.quadraticCurveTo(cpx, cpy, x, y);
            } else if (action === 'b') {
                const x = offsetX + Number(outline[index++]) * scale;
                const y = offsetY + Number(outline[index++]) * scale;
                const cp1x = offsetX + Number(outline[index++]) * scale;
                const cp1y = offsetY + Number(outline[index++]) * scale;
                const cp2x = offsetX + Number(outline[index++]) * scale;
                const cp2y = offsetY + Number(outline[index++]) * scale;
                path.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y);
            } else {
                break;
            }
        }

        return {
            path,
            advance: toSafeNumber(glyph.ha, 500, 0, 10000) * scale
        };
    }

    toJSON() {
        const data = super.toJSON();
        data.type = 'Text3D';
        data.text3D = {
            textValue: this.textValue,
            fontPath: this.fontPath,
            fontSize: this.fontSize,
            depth: this.depth,
            curveSegments: this.curveSegments,
            steps: this.steps,
            bevelEnabled: this.bevelEnabled,
            bevelThickness: this.bevelThickness,
            bevelSize: this.bevelSize,
            bevelSegments: this.bevelSegments,
            align: this.align,
            lineHeight: this.lineHeight,
            letterSpacing: this.letterSpacing,
            bold: this.bold,
            italic: this.italic,
            italicSlant: this.italicSlant,
            textColor: this.textColor,
            metalness: this.metalness,
            roughness: this.roughness
        };
        return data;
    }

    fromJSON(data) {
        this._rebuildSuspended = true;
        super.fromJSON(data || {});
        this.type = 'Text3D';
        const settings = data && data.text3D ? data.text3D : {};
        this._textValue = String(settings.textValue ?? this._textValue);
        this._fontPath = normalizePath(settings.fontPath ?? this._fontPath);
        this._fontSize = toSafeNumber(settings.fontSize, this._fontSize, 0.01, 1000);
        this._depth = toSafeNumber(settings.depth, this._depth, 0, 1000);
        this._curveSegments = Math.round(toSafeNumber(settings.curveSegments, this._curveSegments, 1, 64));
        this._steps = Math.round(toSafeNumber(settings.steps, this._steps, 1, 64));
        this._bevelEnabled = !!settings.bevelEnabled;
        this._bevelThickness = toSafeNumber(settings.bevelThickness, this._bevelThickness, 0, 1000);
        this._bevelSize = toSafeNumber(settings.bevelSize, this._bevelSize, 0, 1000);
        this._bevelSegments = Math.round(toSafeNumber(settings.bevelSegments, this._bevelSegments, 0, 32));
        this._align = ['left', 'center', 'right'].includes(settings.align) ? settings.align : this._align;
        this._lineHeight = toSafeNumber(settings.lineHeight, this._lineHeight, 0.1, 20);
        this._letterSpacing = toSafeNumber(settings.letterSpacing, this._letterSpacing, -10, 10);
        this._bold = !!settings.bold;
        this._italic = !!settings.italic;
        this._italicSlant = toSafeNumber(settings.italicSlant, this._italicSlant, -2, 2);
        this._textColor = String(settings.textColor || this._textColor);
        this._metalness = toSafeNumber(settings.metalness, this._metalness, 0, 1);
        this._roughness = toSafeNumber(settings.roughness, this._roughness, 0, 1);
        this._rebuildSuspended = false;
        this.rebuildTextMesh();
    }
}
