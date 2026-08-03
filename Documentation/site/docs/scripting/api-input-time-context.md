# Input, Time and Script Context

This page explains what exists automatically inside script scope and how to use `Input` and `Time` APIs in gameplay scripts.

## 1. Script Scope (Auto-Injected)

When a script runs, these names are available:

- `logic`
- `self` (current script owner)
- `getSelf()` (explicit current-owner helper)
- `getActiveCamera()` (active camera GameObject or `null`)
- `Input`
- `Time`
- `State`
- `deltaTime`

## What each one is for

- `logic`: engine gameplay API (objects, animation, audio, GUI, etc.).
- `self`: current object running the script.
- `getSelf()`: returns the same owner, especially useful when the Inspector runs one selected function directly.
- `getActiveCamera()`: current active camera object.
- `Input`: mapped action/axis and raw input helpers.
- `Time`: global time object (`deltaTime`, `elapsedTime`, `scale`).
- `State`: persistent per-script data object.
- `deltaTime`: shortcut value for current frame delta.

## 2. `State` (Persistent Script Data)

Use `State` to keep values between frames without polluting global logic.

Example:

```js
function start() {
  if (State.shotsFired == null) State.shotsFired = 0;
}

function update() {
  if (Input.pressed('Fire')) {
    State.shotsFired += 1;
  }
}
```

## 3. Input API

`Input` is backed by the runtime input system (actions, axes, mouse, gamepad).

## Actions

### `Input.down(actionName)`

Returns `true` while action is held.

### `Input.pressed(actionName)`

Returns `true` only on press frame.

### `Input.released(actionName)`

Returns `true` only on release frame.

## Axes

### `Input.axis(axisName)`

Returns scalar in `[-1, 1]`.

### `Input.axis2(axis2Name)`

Returns:

```js
{ x: number, y: number }
```

## Global activity checks

### `Input.anyDown()`
### `Input.anyPressed()`
### `Input.anyReleased()`

Useful for generic input detection and idle logic.

## Pointer lock

### `Input.requestPointerLock()`

Requests pointer lock on the canvas.

## Raw mouse state (`Input.mouse`)

Main fields:

- `x`, `y` (canvas-relative)
- `dx`, `dy` (movement delta this frame)
- `wheel`, `wheelUp`, `wheelDown`
- `locked`
- button maps/sets (`buttons`, `buttonsPressed`, `buttonsReleased`)

## 4. Time API

`Time` gives frame timing and global time scaling.

### `Time.deltaTime`

Frame delta in seconds (already scaled by `Time.scale`).

### `Time.elapsedTime`

Accumulated runtime time in seconds.

### `Time.scale`

Global time scale multiplier.

### `Time.reset()`

Resets internal timer reference.

## `deltaTime` vs `Time.deltaTime`

Both are valid shortcuts to frame delta in script context.  
For consistency in teams, pick one style and keep it consistent.

## 5. Common Patterns

### Frame-rate independent movement

```js
function update() {
  const speed = 4.0;
  const horizontal = Input.axis('Horizontal');
  const vertical = Input.axis('Vertical');
  self.move(horizontal * speed, 0, vertical * speed, false);
}
```

### One-shot input actions

```js
function update() {
  if (Input.pressed('Jump')) {
    logic.Character.jump(self, 6.5, 1);
  }
}
```

### One execution per continuous pulse

Use `doOnce()` when the source remains active for several frames, but its action should
run only at the beginning of each activation:

```js
function update() {
  if (Input.down('Interact') && doOnce('interact')) {
    console.log('Runs once per key hold');
  }
}
```

While the key remains held, `doOnce('interact')` stays closed. After one or more frames
without the call, pressing the key again starts a new pulse. This uses engine frame
continuity and is independent of FPS. `resetDoOnce('interact')` rearms it immediately.

### Pause toggle using time scale

```js
function update() {
  if (Input.pressed('Pause')) {
    const paused = Time.scale === 0;
    logic.System.setTimeScale(paused ? 1 : 0);
  }
}
```

## 6. Practical Tips

- Use `pressed`/`released` for one-shot behavior, not `down`.
- Keep movement based on axes and avoid hard-coded key names in scripts.
- Prefer `State` for script-local persistence.
- Use mapped actions/axes in project input config for easier rebinding later.

## 7. Hook Summary (JS Scripts)

Common lifecycle hooks:

- `start()`
- `update()`
- `fixedUpdate()`

Common event hooks:

- `onMessage(payload)`
- `onCollision(other)`, `onCollisionEnter(other)`, `onCollisionExit(other)`
- `onTrigger(other)`, `onTriggerEnter(other)`, `onTriggerExit(other)`
- `onGUIClick(guiEvent)` (click event callback)

## See Also

- [System API Reference](/scripting/api-system)
- [Character API Reference](/scripting/api-character)
- [JavaScript Scripting Overview](/scripting/logic-api)
- [Python Context, Lifecycle and Functions](/python/context-lifecycle)
