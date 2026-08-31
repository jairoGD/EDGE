const COMMON_APPEARANCE_FIELDS = Object.freeze([
    'color',
    'backgroundColor',
    'borderColor',
    'borderWidth',
    'radius',
    'colorTextureLayers'
]);

const TYPOGRAPHY_FIELDS = Object.freeze([
    'fontSize',
    'fontWeight',
    'fontPath',
    'fontItalic',
    'textLayout',
    'textAlign'
]);

const TEXT_EFFECT_FIELDS = Object.freeze([
    'textShadowColor',
    'textShadowX',
    'textShadowY',
    'textShadowBlur',
    'textStrokeColor',
    'textStrokeWidth'
]);

const SCROLLBAR_APPEARANCE_FIELDS = Object.freeze([
    'panelScrollbarTrackColor',
    'panelScrollbarTrackRadius',
    'panelScrollbarTrackBorderWidth',
    'panelScrollbarTrackBorderColor',
    'panelScrollbarThumbColor',
    'panelScrollbarThumbHoverColor',
    'panelScrollbarThumbRadius',
    'panelScrollbarThumbBorderWidth',
    'panelScrollbarThumbBorderColor',
    'panelScrollbarArrowColor',
    'panelScrollbarArrowHoverColor',
    'panelScrollbarArrowShape',
    'panelScrollbarArrowRadius',
    'panelScrollbarArrowBorderWidth',
    'panelScrollbarArrowBorderColor'
]);

const SPRITE_APPEARANCE_FIELDS = Object.freeze([
    'texturePath',
    'animateTexture',
    'flipX',
    'flipY',
    'spriteSheetColumns',
    'spriteSheetRows',
    'spriteAnimations',
    'activeAnimationIndex'
]);

const TYPE_APPEARANCE_FIELDS = Object.freeze({
    button: [
        ...TYPOGRAPHY_FIELDS,
        'appearanceMode',
        'buttonStates',
        'spriteSheet',
        'spriteStates',
        'clickScale',
        'clickScaleAnimate',
        'clickScaleSpeed'
    ],
    label: [...TYPOGRAPHY_FIELDS, ...TEXT_EFFECT_FIELDS],
    panel: [...SCROLLBAR_APPEARANCE_FIELDS],
    sprite: [...SPRITE_APPEARANCE_FIELDS],
    mask: [...SPRITE_APPEARANCE_FIELDS],
    'grid-layout': [...SCROLLBAR_APPEARANCE_FIELDS],
    'directional-pad': [
        'directionalPadBaseColor',
        'directionalPadBaseBorderColor',
        'directionalPadBaseBorderWidth',
        'directionalPadKnobColor',
        'directionalPadKnobBorderColor',
        'directionalPadKnobBorderWidth',
        'directionalPadKnobShadowColor',
        'directionalPadKnobShadowX',
        'directionalPadKnobShadowY',
        'directionalPadKnobShadowBlur',
        'directionalPadKnobShadowSpread',
        'directionalPadActiveBaseColor',
        'directionalPadActiveBaseBorderColor',
        'directionalPadActiveBaseBorderWidth',
        'directionalPadActiveKnobColor',
        'directionalPadActiveKnobBorderColor',
        'directionalPadActiveKnobBorderWidth',
        'directionalPadActiveKnobShadowColor',
        'directionalPadActiveKnobShadowX',
        'directionalPadActiveKnobShadowY',
        'directionalPadActiveKnobShadowBlur',
        'directionalPadActiveKnobShadowSpread'
    ],
    slider: [
        'fillColor',
        'handleColor',
        'sliderHandleSize',
        'sliderHandleRadius',
        'sliderHandleBorderWidth',
        'sliderHandleBorderColor',
        'sliderHandleShadowColor',
        'sliderHandleShadowX',
        'sliderHandleShadowY',
        'sliderHandleShadowBlur',
        'sliderHandleShadowSpread'
    ],
    'progress-bar': ['fillColor'],
    switch: [
        ...TYPOGRAPHY_FIELDS,
        ...TEXT_EFFECT_FIELDS,
        'switchAppearance',
        'checkedBackgroundColor',
        'checkmarkColor',
        'switchCheckmarkStrokeColor',
        'switchCheckmarkStrokeWidth',
        'switchBoxBorderColor',
        'switchBoxBorderWidth',
        'switchBoxRadius',
        'switchBoxShadowColor',
        'switchBoxShadowX',
        'switchBoxShadowY',
        'switchBoxShadowBlur',
        'switchBoxShadowSpread',
        'onColor',
        'offColor',
        'switchTrackBorderColor',
        'switchTrackBorderWidth',
        'switchTrackRadius',
        'switchTrackShadowColor',
        'switchTrackShadowX',
        'switchTrackShadowY',
        'switchTrackShadowBlur',
        'switchTrackShadowSpread',
        'thumbColor',
        'switchThumbBorderColor',
        'switchThumbBorderWidth',
        'switchThumbRadius',
        'switchThumbShadowColor',
        'switchThumbShadowX',
        'switchThumbShadowY',
        'switchThumbShadowBlur',
        'switchThumbShadowSpread',
        'switchSpriteSheet',
        'switchSpriteStates'
    ],
    tabs: [
        ...TYPOGRAPHY_FIELDS,
        ...TEXT_EFFECT_FIELDS,
        'tabBarBackgroundColor',
        'tabActiveColor',
        'tabInactiveColor',
        'tabTextColor',
        'tabBarPosition',
        'tabBarThickness',
        'tabTextUpright',
        'tabTextFacingInward'
    ],
    'text-input': [
        ...TYPOGRAPHY_FIELDS,
        ...TEXT_EFFECT_FIELDS,
        'placeholderColor',
        'maxLength'
    ],
    dropdown: [
        ...TYPOGRAPHY_FIELDS,
        ...TEXT_EFFECT_FIELDS,
        'dropdownArrowColor'
    ]
});

function cloneAppearanceValue(value) {
    if (typeof globalThis.structuredClone === 'function') {
        try {
            return globalThis.structuredClone(value);
        } catch (_error) {
        }
    }
    if (Array.isArray(value)) {
        return value.map((entry) => cloneAppearanceValue(entry));
    }
    if (value && typeof value === 'object') {
        return Object.fromEntries(
            Object.entries(value).map(([key, entry]) => [key, cloneAppearanceValue(entry)])
        );
    }
    return value;
}

export function getWidgetAppearancePropertyNames(widgetType) {
    const type = String(widgetType || '').trim().toLowerCase();
    return Array.from(new Set([
        ...COMMON_APPEARANCE_FIELDS,
        ...(TYPE_APPEARANCE_FIELDS[type] || [])
    ]));
}

export function createWidgetAppearancePatch(widget) {
    if (!widget || typeof widget !== 'object') return {};
    const patch = {};
    getWidgetAppearancePropertyNames(widget.type).forEach((propertyName) => {
        if (!Object.prototype.hasOwnProperty.call(widget, propertyName)) return;
        patch[propertyName] = cloneAppearanceValue(widget[propertyName]);
    });
    return patch;
}
