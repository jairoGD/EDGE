// Smoke test for Animation APIs
// UP: stop current action
// RIGHT: toggle speed (0.35 / 1.8)
// LEFT: toggle loop
// DOWN: pause/resume

let speedFast = false;
let loopEnabled = true;
let paused = false;

function _getCurrentAction(target) {
    if (!target || !logic) return '';
    if (typeof logic.getCurrentAction === 'function') {
        return String(logic.getCurrentAction(target) || '');
    }
    const nodeApi = logic.engine && logic.engine.logic ? logic.engine.logic : null;
    return nodeApi && typeof nodeApi.getCurrentAction === 'function'
        ? String(nodeApi.getCurrentAction(target) || '')
        : '';
}

function start() {
    const current = _getCurrentAction(this);
    console.log('[Smoke][Animation] started', { currentAction: current });
}

function update() {
    if (!this || !logic || !logic.Input) return;

    const current = _getCurrentAction(this);
    if (!current) {
        return;
    }

    if (logic.Input.pressed('right')) {
        speedFast = !speedFast;
        const speed = speedFast ? 1.8 : 0.35;
        const nodeApi = logic.engine && logic.engine.logic ? logic.engine.logic : null;
        if (nodeApi && typeof nodeApi.setActionSpeed === 'function') {
            nodeApi.setActionSpeed(this, current, speed);
        }
        console.log('[Smoke][Animation] setActionSpeed', { action: current, speed: speed });
    }

    if (logic.Input.pressed('left')) {
        loopEnabled = !loopEnabled;
        const nodeApi = logic.engine && logic.engine.logic ? logic.engine.logic : null;
        if (nodeApi && typeof nodeApi.setActionLoop === 'function') {
            nodeApi.setActionLoop(this, current, loopEnabled);
        }
        console.log('[Smoke][Animation] setActionLoop', { action: current, loop: loopEnabled });
    }

    if (logic.Input.pressed('down')) {
        paused = !paused;
        const nodeApi = logic.engine && logic.engine.logic ? logic.engine.logic : null;
        if (nodeApi && typeof nodeApi.setActionPlayback === 'function') {
            nodeApi.setActionPlayback(this, current, !paused);
        }
        console.log('[Smoke][Animation] setActionPlayback', { action: current, paused: paused });
    }

    if (logic.Input.pressed('up')) {
        if (typeof this.stopAction === 'function') {
            this.stopAction(current, 0.1);
        }
        console.log('[Smoke][Animation] stopAction', { action: current });
    }
}
