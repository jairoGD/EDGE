# Camera API Reference

This page documents camera control available to runtime scripts in `logic`.

## Quick Start

```js
function start() {
  // Switch active camera to a camera GameObject by name
  logic.Camera.setActive('Main Camera');
}
```

## 1. Core Camera API

## `logic.Camera.setActive(targetReference)`

Sets a camera GameObject as the active runtime camera.

Accepted references:

- GameObject instance
- object name
- object UUID

Requirements:

- Target must resolve to a camera-capable object (`cameraComponent`, `mesh`, or object itself with `isCamera`).

Return:

- `true` if camera switch succeeded.
- `false` if target is invalid or not a camera.

Example:

```js
const ok = logic.Camera.setActive('Cinematic Camera');
if (!ok) {
  console.warn('Could not activate camera');
}
```

## `logic.Camera.getActive()`

Returns the currently active camera GameObject.

Return:

- Camera GameObject when available.
- `null` when active camera cannot be resolved.

Example:

```js
const activeCam = logic.Camera.getActive();
if (activeCam) {
  console.log('Active camera:', logic.getName(activeCam));
}
```

Aliases available in script scope:

- `logic.Camera.getActiveCamera()`
- `logic.getActiveCamera()`
- `getActiveCamera()`

## 2. Third-Person Camera Helper (Gameplay)

In practice, third-person camera behavior is exposed by `Character API` and called from `logic` as:

- `logic.thirdPersonCamera(cameraReference, playerReference, options)`

This is the main gameplay camera rig helper currently available in scripts.

## `logic.thirdPersonCamera(cameraReference, playerReference, options = {})`

Positions and orients a camera around a player using mouse/input axes and orbit distance rules.

Main options:

- `axisX`: horizontal look input (default uses `Mouse X`)
- `axisY`: vertical look input (default uses `Mouse Y`)
- `sensX`: horizontal sensitivity (default `1.0`)
- `sensY`: vertical sensitivity (default `1.0`)
- `invX`: invert horizontal input
- `invY`: invert vertical input
- `yOffset`: player focus height offset (default `1.0`)
- `baseDist`: desired camera distance (default `5.0`)
- `minDist`: minimum clamp distance (default `2.0`)
- `maxDist`: maximum clamp distance (default `10.0`)
- `camOffset`: look target offset `{ x, y }` (horizontal/vertical framing offset)
- `colTag`: optional tag used to test camera obstruction and pull camera forward when blocked
- `collisionDistance`: collision clearance/radius in world units (default `0.3`); lower values let the camera approach surfaces more closely

Return:

- `true` when update applied.
- `false` when camera/player references are invalid.

Example:

```js
function update() {
  logic.thirdPersonCamera('Main Camera', 'Player', {
    sensX: 1.1,
    sensY: 0.9,
    yOffset: 1.6,
    baseDist: 4.5,
    minDist: 2.0,
    maxDist: 7.5,
    invY: true,
    colTag: 'WorldCollision',
    collisionDistance: 0.2
  });
}
```

## 3. Practical Tips

- Keep only one script controlling camera position per frame to avoid jitter/conflicts.
- Use `logic.Camera.setActive(...)` once on state enter/start, not every frame.
- For third-person collisions, ensure level collision objects share a consistent tag used by `colTag`.
- Start with moderate `sensX/sensY` and tune with real gameplay movement speed.

## See Also

- [GameObject API Reference](/scripting/api-gameobject)
- [Animation API Reference](/scripting/api-animation)
- [Audio API Reference](/scripting/api-audio)
- [Practical Recipes](/scripting/practical-recipes)
