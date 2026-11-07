const SPRITE_MUTATIONS = Object.freeze({
    'EDGE-sprite-set-animation': (api, target, read) => api.play(target, read('animationName'), read('restart')),
    'EDGE-sprite-set-direction': (api, target, read) => api.setDirection(target, read('direction')),
    'EDGE-sprite-set-speed': (api, target, read) => api.setSpeed(target, read('animationName'), read('speed')),
    'EDGE-sprite-set-loop': (api, target, read) => api.setLoop(target, read('animationName'), read('loop')),
    'EDGE-sprite-set-frame': (api, target, read) => api.setFrame(target, read('frame')),
    'EDGE-sprite-set-layer-visible': (api, target, read) => api.setLayerVisible(target, read('animationName'), read('layer'), read('visible'))
});

export class SpriteNodeExecutionService {
    constructor(engine) {
        this.engine = engine;
    }

    handleNode(node, runtime = {}) {
        const mutation = SPRITE_MUTATIONS[node?.type];
        const isState = node?.type === 'EDGE-sprite-get-state';
        const isLayer = node?.type === 'EDGE-sprite-get-layer-visible';
        const isCompletion = node?.type === 'EDGE-sprite-check-end';
        if (!mutation && !isState && !isLayer && !isCompletion) return { handled: false, stop: false };
        const api = this.engine?.logic?.Sprite;
        if (!api) return { handled: true, stop: true };

        const read = field => runtime.resolveData(node, field);
        const target = runtime.resolveTargetFromInput(node, 'target', read('target'), true);
        if (!node.data) node.data = {};
        if (mutation) {
            node.data.success = !!mutation(api, target, read);
            runtime.followExec('execOut');
        } else if (isState) {
            Object.assign(node.data, api.getState(target, read('animationName')));
        } else if (isCompletion) {
            Object.assign(node.data, api.getCompletion(target));
        } else {
            node.data.visible = api.getLayerVisible(target, read('animationName'), read('layer'));
        }
        return { handled: true, stop: true };
    }
}
