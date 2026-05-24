# Character API Reference

This page documents runtime character helpers in `EDGE`, focused on common third-person gameplay.

## Quick Start

```js
function update() {
  EDGE.characterController('Player', {
    moveSpeed: 6.0,
    turnSpeed: 12.0,
    relativeBy: '@camera'
  });

  EDGE.thirdPersonCamera('Main Camera', 'Player', {
    baseDist: 4.5,
    minDist: 2.0,
    maxDist: 7.0,
    yOffset: 1.6
  });
}
```

## API Surface

Character helpers are available in two styles:

- Namespace style: `EDGE.Character.*`
- Shortcut style (for selected methods): `EDGE.characterController(...)`, `EDGE.thirdPersonCamera(...)`, `EDGE.isGround(...)`

## 1. Ground Check

### `EDGE.Character.isGround(targetReference, distance = 0.1)`

Checks if target is grounded using the engine ground test.

Shortcut equivalent:

- `EDGE.isGround(targetReference, distance)`

Return:

- `true` when grounded.
- `false` otherwise.

## 2. Jump

### `EDGE.Character.jump(targetReference, jumpForce = 5, maxJumps = 1)`

Queues/applies jump on a character-capable target.

Parameters:

- `targetReference`: object name/UUID/instance.
- `jumpForce`: jump force/velocity.
- `maxJumps`: max air jumps allowed.

Return:

- `true` when target/API is valid.
- `false` when target cannot be resolved.

Note:

- There is also `EDGE.jump(obj, force, maxJumps)`, but that one expects a direct object instance.
- For script readability, `EDGE.Character.jump(...)` is usually easier.

## 3. Character Controller

### `EDGE.Character.controller(targetReference, options = {})`

Primary movement helper for character-like control.

Alias:

- `EDGE.Character.characterController(...)`
- Shortcut: `EDGE.characterController(...)`

Requirements:

- Target must have `mesh` and `body`.

Options:

- `horizontal`: axis input source or numeric value (default input axis `Horizontal`)
- `vertical`: axis input source or numeric value (default input axis `Vertical`)
- `moveSpeed`: movement speed (default `5.0`)
- `turnSpeed`: turn interpolation speed (default `10.0`)
- `forwardAxis`: model forward axis (`+Z`, `-Z`, `+X`, `-X`, `+Y`, `-Y`)
- `relativeBy`: reference object for camera-relative movement (for example `@camera` or a camera object)

Return:

- `true` when controller updated.
- `false` when target is invalid.

### Basic controller example

```js
function update() {
  EDGE.characterController('Player', {
    moveSpeed: 5.5,
    turnSpeed: 10.0,
    forwardAxis: '+Z'
  });
}
```

### Camera-relative movement example

```js
function update() {
  EDGE.characterController('Player', {
    moveSpeed: 6.0,
    turnSpeed: 14.0,
    relativeBy: '@camera'
  });
}
```

## 4. Third-Person Camera Follow

### `EDGE.Character.thirdPersonCamera(cameraReference, playerReference, options = {})`

Updates orbit/follow third-person camera around player.

Aliases:

- `EDGE.Character.thirdPerson(...)`
- Shortcut: `EDGE.thirdPersonCamera(...)`

Options:

- `axisX`: horizontal look axis (default `Mouse X`)
- `axisY`: vertical look axis (default `Mouse Y`)
- `sensX`: horizontal sensitivity (default `1.0`)
- `sensY`: vertical sensitivity (default `1.0`)
- `invX`: invert X axis
- `invY`: invert Y axis
- `baseDist`: desired camera distance (default `5.0`)
- `minDist`: minimum distance (default `2.0`)
- `maxDist`: maximum distance (default `10.0`)
- `yOffset`: player focus height offset (default `1.0`)
- `camOffset`: look framing offset `{ x, y }`
- `colTag`: collision tag for camera obstruction handling

Return:

- `true` when camera update is applied.
- `false` when camera/player references are invalid.

Example:

```js
function update() {
  EDGE.thirdPersonCamera('Main Camera', 'Player', {
    sensX: 1.2,
    sensY: 0.9,
    invY: true,
    yOffset: 1.7,
    baseDist: 4.8,
    minDist: 2.0,
    maxDist: 8.0,
    colTag: 'WorldCollision'
  });
}
```

## 5. Practical Tips

- Keep one script responsible for controller + camera update to avoid conflicts.
- Use consistent `forwardAxis` per character model to prevent facing mismatch.
- If using `colTag`, ensure level geometry has that exact tag.
- For jump feel tuning, adjust `jumpForce` and `maxJumps` together with movement speed.

## See Also

- [Camera API Reference](/scripting/api-camera)
- [GameObject API Reference](/scripting/api-gameobject)
- [Practical Recipes](/scripting/practical-recipes)
