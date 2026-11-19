# Input, Time and Script Context

This page explains what exists automatically inside script scope and how to use the lowercase `input` API and the `Time` API in gameplay scripts.

## 1. Script Scope (Auto-Injected)

When a script runs, these names are available:

- `logic`
- `self` (current script owner)
- `getActiveCamera()` (active camera GameObject or `null`)
- `input`
- `Time`
- `State`
- `deltaTime`

## What each one is for

- `logic`: engine gameplay API (objects, animation, audio, GUI, etc.).
- `self`: current object running the script.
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

`input` is backed by the runtime input system. It has two intentionally separate levels:

- **Input Mapping:** `down`, `pressed`, `released`, `axis`, and `axis2` receive names configured in Game Controller > Input Mapping, such as `"Jump"` or `"Fire"`.
- **Direct device input:** `keyboardDown`, `keyboardPressed`, `keyboardReleased`, and the mouse helpers receive a keyboard key or mouse button directly.

Do not pass a key such as `"W"` to `input.down()`, unless you actually created an Input Mapping action named `W`. Use `input.keyboardDown("W")` for the keyboard key itself.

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

These methods detect keyboard keys, mouse buttons, and gamepad buttons without requiring Input Mapping. Mouse clicks on GUI widgets also count. Typing in a Text Input counts for these generic activity methods, while `keyboardPressed()` and mapped actions remain suppressed so text entry does not accidentally move or control the game.

`anyPressed()` is a one-frame pulse, so check it from `update()`:

```python
from edge import input

def update():
    if input.anyPressed():
        print("Any key or button was pressed")
```

## Pointer lock

### `input.requestPointerLock()`

Requests pointer lock on the canvas.

## Direct keyboard helpers

- `input.keyboardDown(key)`: `true` while the keyboard key remains held.
- `input.keyboardPressed(key)`: `true` only during the frame the keyboard key goes down.
- `input.keyboardReleased(key)`: `true` only during the frame the keyboard key goes up.

Names are case-insensitive. The runtime follows `KeyboardEvent.key`, but also accepts friendly aliases such as `"Space"`, `"Ctrl"`, `"Esc"`, and `"Left"`.

```js
function update() {
  if (input.keyboardPressed('Escape')) console.log('Escape pressed');
  if (input.keyboardDown('Shift')) console.log('Shift is held');
}
```

```python
from edge import input

def update():
    if input.keyboardPressed("Escape"):
        print("Escape pressed")
```

### Keyboard key-name reference

These names are included in JavaScript and Python autocomplete:

| Category | Accepted names |
| --- | --- |
| Letters | `A` through `Z` |
| Numbers | `0` through `9` |
| Whitespace/editing | `Space`, `Enter`, `Tab`, `Escape`, `Backspace`, `Delete`, `Insert` |
| Navigation | `Home`, `End`, `PageUp`, `PageDown`, `ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight` |
| Modifiers | `Shift`, `Control`, `Alt`, `AltGraph`, `Meta` |
| Locks/system | `CapsLock`, `NumLock`, `ScrollLock`, `Pause`, `PrintScreen`, `ContextMenu` |
| Function keys | `F1` through `F24` |

Friendly aliases:

| Alias | Equivalent key |
| --- | --- |
| `Spacebar` | `Space` |
| `Esc` | `Escape` |
| `Ctrl`, `Ctl` | `Control` |
| `Return` | `Enter` |
| `Del` | `Delete` |
| `Ins` | `Insert` |
| `PgUp`, `PgDn` | `PageUp`, `PageDown` |
| `Left`, `Right`, `Up`, `Down` | Corresponding arrow key |
| `Cmd`, `Command`, `Win`, `Windows`, `Super` | `Meta` |

Punctuation and localized keyboard values are also accepted by passing the exact `KeyboardEvent.key` text, for example `";"`, `"+"`, or `"ç"`.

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

Atmospheric clock time is separate from runtime elapsed time. Read or assign `logic.TimeOfDay` to control the Atmospheric scene system directly:

```python
logic.TimeOfDay = 6.5  # 06:30
```

The value is expressed in hours and clamped to `0`–`24`. It affects the scene visually when **Ambient Method** is set to **Atmospheric**.

### `Time.deltaTime`

Frame delta in seconds (already scaled by `Time.scale`).

### `Time.elapsedTime`

Accumulated runtime time in seconds.

### `Time.scale`

Global time scale multiplier.

### `Time.reset()`

Resets internal timer reference.

### `wait(timeMs, key?, options?)`

In `update()` and `fixedUpdate()`, `wait(500, 'spawn')` becomes true after 500 ms and stays true until `resetWait('spawn')`. With `{ repeat: true }`, the first call is true immediately. Each successful call starts a 500 ms cooldown that continues even when the function is not called. `resetWait()` rearms the keyed timer.

```js
function update() {
  if (wait(500, 'spawn', { repeat: true })) {
    spawnEnemy(); // Immediately, then no sooner than 500 ms after the last spawn.
  }
}
```

In one-shot events such as `start()`, `wait()` without `repeat` schedules one delayed restart of the function. With `{ repeat: true }`, it acts as an immediate gate with a cooldown between calls; it does not restart the event automatically.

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

- Use mapped `pressed`/`released` for configurable actions and direct `keyboardPressed`/`keyboardReleased` for specific keys.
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
