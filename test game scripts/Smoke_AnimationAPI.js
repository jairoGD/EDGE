// Smoke test for Animation APIs
// UP: stop current action
// RIGHT: toggle speed (0.35 / 1.8)
// LEFT: toggle loop
// DOWN: pause/resume

let speedFast = false;
let loopEnabled = true;
let paused = false;

function _getCurrentAction(target) {
    if (!target || !edge) return '';
    if (typeof edge.getCurrentAction === 'function') {
        return String(edge.getCurrentAction(target) || '');
    }
    const nodeApi = edge.engine && edge.engine.EDGE ? edge.engine.EDGE : null;
    return nodeApi && typeof nodeApi.getCurrentAction === 'function'
        ? String(nodeApi.getCurrentAction(target) || '')
        : '';
}

function start() {
    const current = _getCurrentAction(this);
    console.log('[Smoke][Animation] started', { currentAction: current });
}

function update() {
    if (!this || !edge || !edge.Input) return;

    const current = _getCurrentAction(this);
    if (!current) {
        return;
    }

    if (edge.Input.pressed('right')) {
        speedFast = !speedFast;
        const speed = speedFast ? 1.8 : 0.35;
        const nodeApi = edge.engine && edge.engine.EDGE ? edge.engine.EDGE : null;
        if (nodeApi && typeof nodeApi.setActionSpeed === 'function') {
            nodeApi.setActionSpeed(this, current, speed);
        }
        console.log('[Smoke][Animation] setActionSpeed', { action: current, speed: speed });
    }

    if (edge.Input.pressed('left')) {
        loopEnabled = !loopEnabled;
        const nodeApi = edge.engine && edge.engine.EDGE ? edge.engine.EDGE : null;
        if (nodeApi && typeof nodeApi.setActionLoop === 'function') {
            nodeApi.setActionLoop(this, current, loopEnabled);
        }
        console.log('[Smoke][Animation] setActionLoop', { action: current, loop: loopEnabled });
    }

    if (edge.Input.pressed('down')) {
        paused = !paused;
        const nodeApi = edge.engine && edge.engine.EDGE ? edge.engine.EDGE : null;
        if (nodeApi && typeof nodeApi.setActionPlayback === 'function') {
            nodeApi.setActionPlayback(this, current, !paused);
        }
        console.log('[Smoke][Animation] setActionPlayback', { action: current, paused: paused });
    }

    if (edge.Input.pressed('up')) {
        if (typeof edge.stopAction === 'function') {
            edge.stopAction(this, current, 0.1);
        }
        console.log('[Smoke][Animation] stopAction', { action: current });
    }
}
