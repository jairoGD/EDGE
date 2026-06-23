# Animation API Reference

This page covers runtime 3D action control through `EDGE` for GameObjects with animation clips/actions.

## Quick Start

```js
function start() {
  const enemy = EDGE.getObject('Enemy');
  if (!enemy) return;

  EDGE.playAction(enemy, 'enemy_idle', 1.0, true);
}

function update() {
  const enemy = EDGE.getObject('Enemy');
  if (!enemy) return;

  if (EDGE.getDistance(gameObject, enemy) < 3) {
    EDGE.playAction(enemy, 'enemy_attack', 1.2, false, 0.08, 0.12, 1.0, 'Replace', 'Responsive');
  }
}
```

## Before You Use It

- Actions are loaded by name from your project `actions` folder.
- `EDGE.playAction(...)` expects a direct GameObject instance (not just a string name).
- Control methods like `stopAction`, `setActionSpeed`, `setActionLoop`, and `setActionPlayback` accept object references (name, UUID, or object instance).

## How Blending Works in Practice

- `blendIn`: how long the new action takes to reach target weight.
- `blendOut`: how long replaced actions take to leave the pose.
- `influence`: final target weight (`0..1`) for the action.

Quick tuning rule:

- Fast combat: small blends (`0.03` to `0.12`)
- Locomotion: medium blends (`0.08` to `0.25`)

## Playback Modes (Mixing)

- `Replace`: base full-body action flow.
- `Overlay`: layered playback over base actions.
- `Additive`: additive layered playback (good for subtle extra motion).

Common pattern:

1. Keep movement in `Replace`.
2. Fire reactions/attacks in `Overlay` or `Additive`.
3. Stop/fade overlay when it should end.

## Interrupt Mode (Script API Only)

`EDGE.playAction(..., mode, interruptMode)` supports:

- `Smooth`
- `Responsive`
- `Instant`

Meaning:

- `Smooth`: old replace action exits with its own `blendOut`.
- `Responsive`: old replace action exits using incoming `blendIn`.
- `Instant`: old replace action is cut immediately.

## 1. Play Actions

### `EDGE.playAction(obj, actionName, speed = 1, loop = true, blendIn = 0.2, blendOut = 0.2, influence = 1.0, mode = 'Replace', interruptMode = 'Smooth')`

Starts (or re-requests) an action on a target object.

Parameters:

- `obj`: GameObject instance.
- `actionName`: action asset name (without `.action`).
- `speed`: playback speed.
- `loop`: loop enabled or not.
- `blendIn`: fade-in time in seconds.
- `blendOut`: fade-out time in seconds (used when action exits).
- `influence`: weight/intensity (`0..1`).
- `mode`: playback mode (`Replace`, `Overlay`, `Additive`).
- `interruptMode`: transition policy (`Smooth`, `Responsive`, `Instant`).

Return:

- Action handle when successful.
- `null` when object/action is invalid.
- On first load, action creation can be asynchronous internally, so behavior may not be immediate in the same frame.

Example (layered attack over run):

```js
const player = EDGE.getObject('Player');
if (!player) return;

EDGE.playAction(player, 'player_run', 1.0, true, 0.12, 0.12, 1.0, 'Replace', 'Smooth');
EDGE.playAction(player, 'player_attack', 1.0, false, 0.05, 0.08, 1.0, 'Overlay', 'Instant');
```

## 2. Query Current Action

### `EDGE.getCurrentAction(targetReference)`

Returns current active action name as string.

Returns empty string when no action is active.

## 3. Stop Actions

### `EDGE.stopAction(targetReference, actionName = '', fadeTime = 0)`

Stops one action or all actions on target.

Parameters:

- `targetReference`: object reference.
- `actionName`: specific action name. Leave empty to target all.
- `fadeTime`: fade-out duration in seconds.

Return:

- `true` when at least one target action was found and stop was applied.
- `false` when target/action is unavailable.

## 4. Change Speed

### `EDGE.setActionSpeed(targetReference, actionName = '', speed = 1.0)`

Changes playback speed for one action or current active action.

Behavior:

- If `actionName` is provided, applies to that action.
- If empty, applies to active action.

Return: `true` on success, otherwise `false`.

## 5. Change Loop Mode

### `EDGE.setActionLoop(targetReference, actionName = '', loop = true)`

Sets loop mode for one action or current active action.

Behavior:

- `loop = true` uses repeat loop.
- `loop = false` plays once and clamps at end.

Return: `true` on success, otherwise `false`.

## 6. Pause / Resume Playback

### `EDGE.setActionPlayback(targetReference, actionName = '', isPlaying = true)`

Pauses or resumes one action (or active action when name is empty).

Accepted values:

- Boolean: `true` (play/resume), `false` (pause).
- String mode: `play` / `resume` behave as true; other strings behave as pause.

Return: `true` on success, otherwise `false`.

## 7. Using `EDGE.Animation.*` Namespace

These methods are also available under `EDGE.Animation`:

- `EDGE.Animation.getCurrentAction(...)`
- `EDGE.Animation.stopAction(...)`
- `EDGE.Animation.setActionSpeed(...)`
- `EDGE.Animation.setActionLoop(...)`
- `EDGE.Animation.setActionPlayback(...)`

Both styles are valid. Use one style consistently in your scripts.

## 8. Practical Patterns

### Idle -> Run switching

```js
const player = EDGE.getObject('Player');
if (!player) return;

const moving = EDGE.motionSensor(player, { threshold: 0.1 });
if (moving) {
  EDGE.playAction(player, 'player_run', 1.0, true, 0.1, 0.12, 1.0, 'Replace', 'Responsive');
} else {
  EDGE.playAction(player, 'player_idle', 1.0, true, 0.15, 0.15);
}
```

### Hit reaction (one-shot)

```js
const enemy = EDGE.getObject('Enemy');
if (!enemy) return;

EDGE.playAction(enemy, 'enemy_hit', 1.0, false, 0.05, 0.08, 1.0, 'Overlay', 'Instant');
```

### Additive recoil layer

```js
const player = EDGE.getObject('Player');
if (!player) return;

EDGE.playAction(player, 'player_recoil', 1.0, false, 0.03, 0.08, 0.6, 'Additive', 'Instant');
```

### Temporary slow motion on one action

```js
const boss = EDGE.getObject('Boss');
if (!boss) return;

EDGE.setActionSpeed(boss, 'boss_attack', 0.5);
```

## 9. Common Mistakes

- Passing string name directly to `EDGE.playAction` instead of object instance.
- Calling control methods before the object/action is valid.
- Mixing too many replace actions every frame without clear transition conditions.
- Using `loop = false` for an action that should remain active (it will finish and clamp).
- Using high influence additive layers for long periods (can over-deform pose visually).

## See Also

- [Engine: Animation](/engine/animation)
- [Animation Nodes](/nodes/animation)
- [GameObject API Reference](/scripting/api-gameobject)
- [Practical Recipes](/scripting/practical-recipes)
- [Lifecycle and Events](/scripting/events-lifecycle)
