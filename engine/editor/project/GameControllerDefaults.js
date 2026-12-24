import { normalizeLoadingScreenSettings } from '../../shared/LoadingScreenSettings.js?v=1';

export const DEFAULT_GAME_CONTROLLER_RENDER_SETTINGS = Object.freeze({
    antialias: false,
    useMipmaps: false,
    useInterfaceMipmaps: false
});

const DEFAULT_GAME_CONTROLLER_ACTIONS = Object.freeze([
    Object.freeze({ name: 'up', bindings: Object.freeze([
        Object.freeze({ type: 'key', value: 'w' }),
        Object.freeze({ type: 'key', value: 'arrowup' })
    ]) }),
    Object.freeze({ name: 'down', bindings: Object.freeze([
        Object.freeze({ type: 'key', value: 's' }),
        Object.freeze({ type: 'key', value: 'arrowdown' })
    ]) }),
    Object.freeze({ name: 'left', bindings: Object.freeze([
        Object.freeze({ type: 'key', value: 'a' }),
        Object.freeze({ type: 'key', value: 'arrowleft' })
    ]) }),
    Object.freeze({ name: 'right', bindings: Object.freeze([
        Object.freeze({ type: 'key', value: 'd' }),
        Object.freeze({ type: 'key', value: 'arrowright' })
    ]) }),
    Object.freeze({ name: 'confirm', bindings: Object.freeze([
        Object.freeze({ type: 'key', value: 'enter' })
    ]) })
]);

const DEFAULT_GAME_CONTROLLER_AXES = Object.freeze([
    Object.freeze({ name: 'horizontal', bindings: Object.freeze([
        Object.freeze({ type: 'key', value: 'a', scale: -1 }),
        Object.freeze({ type: 'key', value: 'arrowleft', scale: -1 }),
        Object.freeze({ type: 'key', value: 'd', scale: 1 }),
        Object.freeze({ type: 'key', value: 'arrowright', scale: 1 })
    ]) }),
    Object.freeze({ name: 'vertical', bindings: Object.freeze([
        Object.freeze({ type: 'key', value: 's', scale: -1 }),
        Object.freeze({ type: 'key', value: 'arrowdown', scale: -1 }),
        Object.freeze({ type: 'key', value: 'w', scale: 1 }),
        Object.freeze({ type: 'key', value: 'arrowup', scale: 1 })
    ]) }),
    Object.freeze({ name: 'mouseX', bindings: Object.freeze([
        Object.freeze({ type: 'mouse', value: 'deltaX', scale: 1, sensitivity: 0.01 })
    ]) }),
    Object.freeze({ name: 'mouseY', bindings: Object.freeze([
        Object.freeze({ type: 'mouse', value: 'deltaY', scale: 1, sensitivity: 0.01 })
    ]) })
]);

const DEFAULT_GAME_CONTROLLER_AXIS2 = Object.freeze([
    Object.freeze({ name: 'movement', xAxis: 'horizontal', yAxis: 'vertical' })
]);

function cloneBindings(bindings) {
    return bindings.map((binding) => ({ ...binding }));
}

export function createDefaultGameControllerData(overrides = {}) {
    return {
        initialScene: 'scenes/mainScene.scene',
        globalLogicPath: '',
        globalScripts: [],
        loadingScreen: normalizeLoadingScreenSettings(),
        ...DEFAULT_GAME_CONTROLLER_RENDER_SETTINGS,
        projectTags: ['Untagged', 'Player', 'Enemy', 'Projectile', 'Obstacle'],
        sceneAppearanceProfiles: [],
        globalVariableCategories: [],
        globalVars: [],
        actions: DEFAULT_GAME_CONTROLLER_ACTIONS.map((action) => ({
            name: action.name,
            bindings: cloneBindings(action.bindings)
        })),
        axes: DEFAULT_GAME_CONTROLLER_AXES.map((axis) => ({
            name: axis.name,
            bindings: cloneBindings(axis.bindings)
        })),
        axis2: DEFAULT_GAME_CONTROLLER_AXIS2.map((axis) => ({ ...axis })),
        windowWidth: 1280,
        windowHeight: 720,
        internalRes: 1,
        fpsLimit: 0,
        vsync: true,
        ...(overrides || {})
    };
}
