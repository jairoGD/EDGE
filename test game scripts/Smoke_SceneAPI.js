// Smoke test for Scene APIs
// Press UP to run one snapshot test and print results.

function update() {
    if (!this || !edge || !edge.Input) return;
    if (!edge.Input.pressed('up')) return;

    const byName = edge.getObject(this.name);
    const allObjects = edge.getObjects();
    const byTagPlayer = edge.getObjectByTag('player');
    const allEnemies = edge.getObjectsByTag('enemy');
    const axis = edge.getAxisVector(this, '+Z Axis');
    const screen = edge.getScreenPosition(this);
    const visible = edge.isOnScreen(this, {
        checkType: 'Point/Axis',
        mode: 'X-ray'
    });
    const ray = edge.raycast(this, {
        direction: { x: 0, y: 0, z: 1 },
        distance: 6,
        shape: 'Line',
        xRay: true,
        showDebug: true
    });
    const moving = edge.motionSensor(this, {
        axis: 'All axis',
        threshold: 0.01
    });

    console.log('[Smoke][Scene]', {
        selfResolved: !!byName,
        totalObjects: allObjects.length,
        firstPlayer: byTagPlayer ? byTagPlayer.name : '',
        enemyCount: allEnemies.length,
        axisZ: axis,
        screenXY: { x: screen.x, y: screen.y },
        onScreen: visible,
        rayHit: !!ray.hit,
        rayHitObject: ray.hitObject ? ray.hitObject.name : '',
        moving: moving
    });
}

