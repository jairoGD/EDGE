# Input, Time and Script Context

This page explains what exists automatically inside script scope and how to use the lowercase `input` API and the `Time` API in gameplay scripts.

## 1. Script Scope (Auto-Injected)

When a script runs, these names are available:

- `logic`
- `self` (current script owner)
- `getSelf()` (explicit current-owner helper)
- `getActiveCamera()` (active camera GameObject or `null`)
- `input`
- `Time`
- `State`
- `deltaTime`

## What each one is for

- `logic`: engine gameplay API (objects, animation, audio, GUI, etc.).
- `self`: current object running the script.
- `getSelf()`: returns the same owner, especially useful when the Inspector runs one selected function directly.
- `getActiveCamera()`: current active camera object.
- `input`: mapped action/axis and raw keyboard, mouse, wheel, and pointer-lock helpers.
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
  if (input.pressed('Fire')) {
    State.shotsFired += 1;
  }
}
```

## 3. Input API

`input` is backed by the runtime input system. Prefer mapped actions and axes for configurable controls; use the raw keyboard and mouse members when the exact physical input matters.

## Actions

### `input.down(actionName)`

Returns `true` while action is held.

### `input.pressed(actionName)`

Returns `true` only on press frame.

### `input.released(actionName)`

Returns `true` only on release frame.

## Axes

### `input.axis(axisName)`

Returns scalar in `[-1, 1]`.

### `input.axis2(axis2Name)`

Returns:

```js
{ x: number, y: number }
```

## Global activity checks

### `input.anyDown()`
### `input.anyPressed()`
### `input.anyReleased()`

Useful for generic input detection and idle logic.

## Pointer lock

### `input.requestPointerLock()`

Requests pointer lock on the canvas.

## Raw keyboard helpers

- `input.keyDown(key)`: `true` while the physical key remains held.
- `input.keyPressed(key)`: `true` only during the frame the physical key goes down.
- `input.keyReleased(key)`: `true` only during the frame the physical key goes up.

Key names follow `KeyboardEvent.key` and are case-insensitive: `"Escape"`, `"a"`, `"ArrowLeft"`, `" "` for Space, and so on.

```js
function update() {
  if (input.keyPressed('Escape')) console.log('Escape pressed');
  if (input.keyDown('Shift')) console.log('Shift is held');
}
```

```python
from edge import input

def update():
    if input.keyPressed("Escape"):
        print("Escape pressed")
```

## Raw mouse helpers

- `input.mouseDown(button)`: `true` while the button remains held.
- `input.mousePressed(button)`: `true` only on the press frame.
- `input.mouseReleased(button)`: `true` only on the release frame.
- Button `0`: left; `1`: middle; `2`: right.

```js
if (input.mousePressed(0)) console.log('Left click');
if (input.mouseDown(2)) console.log('Right button held');
```

## Raw mouse state (`input.mouse`)

Main fields:

- `x`, `y`: cursor position in pixels relative to the game canvas.
- `dx`, `dy`: movement accumulated during the current frame; both reset to `0` after the frame.
- `wheel`: native wheel delta accumulated during the current frame. Negative means up; positive means down; `0` means no wheel movement. It resets after the frame.
- `wheelUp`: `true` only during a frame that received upward wheel movement.
- `wheelDown`: `true` only during a frame that received downward wheel movement.
- `locked`: remains `true` while the game canvas owns pointer lock.
- `buttons`, `buttonsPressed`, `buttonsReleased`: low-level read-only collections. Prefer the mouse helper methods above.

```js
function update() {
  if (input.mouse.wheelUp) zoom -= 1;
  if (input.mouse.wheelDown) zoom += 1;

  if (input.mouse.locked) {
    cameraYaw += input.mouse.dx * 0.002;
    cameraPitch += input.mouse.dy * 0.002;
  }
}
```

```python
from edge import input

def update():
    if input.mouse.wheelUp:
        print("Wheel moved up")
    if input.mouse.locked:
        print(input.mouse.dx, input.mouse.dy)
```

`wheelUp`, `wheelDown`, `wheel`, `dx`, `dy`, `pressed`, and `released` are frame states. Read them from `update()` or another function executed during that frame. `down` and `locked` persist while their condition remains active.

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
  const horizontal = input.axis('Horizontal');
  const vertical = input.axis('Vertical');
  self.applyMovement(horizontal * speed, 0, vertical * speed, false);
}
```

### One-shot input actions

```js
function update() {
  if (input.pressed('Jump')) {
    logic.Character.jump(self, 6.5, 1);
  }
}
```

### One execution per continuous pulse

Use `doOnce()` when the source remains active for several frames, but its action should
run only at the beginning of each activation:

```js
function update() {
  if (input.down('Interact') && doOnce('interact')) {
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
  if (input.pressed('Pause')) {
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
