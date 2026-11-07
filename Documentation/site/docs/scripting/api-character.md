# Character API Reference

This page documents runtime character helpers in `logic`, focused on common third-person gameplay.

## Quick Start

```js
function update() {
  logic.getObject('Player').characterController({
    moveSpeed: 6.0,
    turnSpeed: 12.0,
    relativeBy: '@camera'
  });

  logic.playerCamera('Main Camera', 'Player', {
    baseDist: 4.5,
    height: 1.6
  });
}
```

## API Surface

Character helpers are available in two styles:

- Namespace style: `logic.Character.*`
- Object style: `player.characterController(...)`; global queries such as `logic.isGround(...)` remain on `logic`.

## 1. Ground Check

### `logic.Character.isGround(targetReference, distance = 0.1)`

Checks if target is grounded using the engine ground test.

Shortcut equivalent:

- `logic.isGround(targetReference, distance)`

Return:

- `true` when grounded.
- `false` otherwise.

## 2. Jump

### `logic.Character.jump(targetReference, jumpForce = 5, maxJumps = 1)`

Queues/applies jump on a character-capable target.

Parameters:

- `targetReference`: object name/UUID/instance.
- `jumpForce`: jump force/velocity.
- `maxJumps`: max air jumps allowed.

Return:

- `true` when target/API is valid.
- `false` when target cannot be resolved.

Note:

- Use `self.jump(force, maxJumps)` on the current script owner.
- For script readability, `logic.Character.jump(...)` is usually easier.

## 3. Character Controller

### `logic.Character.controller(targetReference, options = {})`

Primary movement helper for character-like control.

Alias:

- `logic.Character.characterController(...)`
- Current owner method: `self.characterController(...)`

Requirements:

- Target must have `mesh` and `body`.

Options:

- `horizontal`: axis input source or numeric value (default input axis `Horizontal`)
- `vertical`: axis input source or numeric value (default input axis `Vertical`)
- `moveSpeed`: movement speed (default `5.0`)
- `turnSpeed`: turn interpolation speed (default `10.0`)
- `forwardAxis`: model forward axis (`+Z`, `-Z`, `+X`, `-X`, `+Y`, `-Y`)
- `relativeBy`: reference object for camera-relative movement (for example `@camera` or a camera object)
- `rootMotionBone`: optional bone name. Its animated movement along the world ground plane moves the character through the physics controller, even when the bone's local forward axis is Y. The bone stays in place relative to the character. During an animation blend, each action's displacement is weighted by its blend influence. Leave it empty for input-driven movement.

Return:

- `true` when controller updated.
- `false` when target is invalid.

### Basic controller example

```js
function update() {
  logic.getObject('Player').characterController({
    moveSpeed: 5.5,
    turnSpeed: 10.0,
    forwardAxis: '+Z'
  });
}
```

### Camera-relative movement example

```js
function update() {
  logic.getObject('Player').characterController({
    moveSpeed: 6.0,
    turnSpeed: 14.0,
    relativeBy: '@camera'
  });
}
```

### Root motion example

```js
function update() {
  const player = logic.getObject('Player');
  player.characterController({ rootMotionBone: 'Root', relativeBy: '@camera' });
}
```

Use a bone with horizontal translation keys in the playing Action. The controller transfers its per-frame displacement to the character collider, including when the Action loops. Vertical bone motion stays in the pose so gravity and jumping continue to use the character controller.

## 4. Player Camera

### `logic.Character.playerCamera(cameraReference, playerReference, options = {})`

Updates a dynamic orbit camera or a fixed-angle follow camera around the player or another target object.

Shortcut:

- `logic.playerCamera(...)`

Options:

- `mode`: `Dynamic` (default) accepts orbit input; `Fixed Angle` follows without rotating around the player
- `lookAtPlayer`: `true` (default) faces the player; `false` keeps the camera's initial direction
- `axisX`: horizontal look axis (default `mouseX`)
- `axisY`: vertical look axis (default `mouseY`)
- `sensX`: horizontal sensitivity (default `1.0`)
- `sensY`: vertical sensitivity (default `1.0`)
- `invX`: invert X axis
- `invY`: invert Y axis
- `baseDist`: desired camera distance (default `5.0`)
- `smooth`: player-position follow lag in seconds (default `0`); does not smooth orbit rotation
- `height`: player-relative follow/focus height in world units (default `1.0`)
- `yOffset`: alias used by the visual Game Camera node; `height` takes priority when both are provided
- `camOffset`: look framing offset `{ x, y }`
- `colTag`: collision tag for camera obstruction handling
- `collisionDistance`: collision clearance/radius in world units (default `0.3`)
- `startAngle`: initial orbit angle in degrees `[pitch, yaw, roll]` in JavaScript or `(pitch, yaw, roll)` in Python; applied when the camera controller initializes or this value changes

Return:

- `true` when camera update is applied.
- `false` when camera/player references are invalid.

Example:

```js
function update() {
  logic.playerCamera('Main Camera', 'Player', {
    sensX: 1.2,
    sensY: 0.9,
    invY: true,
    height: 1.7,
    baseDist: 4.8,
    startAngle: [-15, 180, 0],
    colTag: 'WorldCollision',
    collisionDistance: 0.2
  });
}
```

For a camera that follows the player without orbiting or changing its viewing direction, use `{ mode: 'Fixed Angle', lookAtPlayer: false }`.

## 5. Practical Tips

- Keep one script responsible for controller + camera update to avoid conflicts.
- Use consistent `forwardAxis` per character model to prevent facing mismatch.
- If using `colTag`, ensure level geometry has that exact tag.
- For jump feel tuning, adjust `jumpForce` and `maxJumps` together with movement speed.

## See Also

- [Camera API Reference](/scripting/api-camera)
- [GameObject API Reference](/scripting/api-gameobject)
- [Practical Recipes](/scripting/practical-recipes)
