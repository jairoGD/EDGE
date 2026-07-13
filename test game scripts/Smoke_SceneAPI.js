// Smoke test for Scene APIs
// Press UP to run one snapshot test and print results.

function update() {
    if (!this || !logic || !logic.Input) return;
    if (!logic.Input.pressed('up')) return;

    const byName = logic.getObject(this.name);
    const allObjects = logic.getObjects();
    const byTagPlayer = logic.getObjectByTag('player');
    const allEnemies = logic.getObjectsByTag('enemy');
    const axis = logic.getAxisVector(this, '+Z Axis');
    const screen = logic.getScreenPosition(this);
    const visible = logic.isOnScreen(this, {
        checkType: 'Point/Axis',
        mode: 'X-ray'
    });
    const ray = logic.raycast(this, {
        direction: { x: 0, y: 0, z: 1 },
        distance: 6,
        shape: 'Line',
        xRay: true,
        showDebug: true
    });
    const moving = logic.motionSensor(this, {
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
