# Animation API Reference

This page covers runtime 3D action control directly on GameObjects and widgets.

## Quick Start

```js
function start() {
  const enemy = logic.getObject('Enemy');
  if (!enemy) return;

  enemy.playAction('enemy_idle', 1.0, true);
}

function update() {
  const enemy = logic.getObject('Enemy');
  if (!enemy) return;

  if (logic.getDistance(self, enemy) < 3) {
    enemy.playAction('enemy_attack', 1.2, false, 'Responsive', 0.08, 0.12, 1.0, 'Replace');
  }
}
```

## Before You Use It

- Actions are loaded by name from your project `actions` folder.
- `self.playAction(...)` is called directly on the current script owner.
- Control methods like `stopAction`, `setActionSpeed`, `setActionLoop`, and `setActionPlayback` run on the target itself.

## Animator state machine

For an object with a `.anmtr` assigned, use `self.animator` (or `logic.getObject('Player').animator`):

```js
function update() {
  const animator = self.animator;
  if (!animator) return;
  if (animator.justFinished('Attack')) self.setVariable('Attacking', false);
  if (animator.isInState('Run')) animator.setSpeed('Run', 1.5);
}
```

`state` is the current destination state; `fromState` names the source while blending. `normalizedTime` runs from 0 to 1 and wraps on loops. `isBlending` and `speed` report the current transition and playback speed. `justStarted(name?)`, `justFinished(name?)`, `justLooped(name?)`, and `justFinishedBlend()` are true for one update after their respective event. An omitted name matches any state. `justFinished` applies only to non-looping clips that reached their end; leaving early does not count.

Call `setSpeed(speed)` for the current state or `setSpeed(stateName, speed)` for a named state. The value persists during the gameplay run and applies to both source and destination clips during a blend. Speed `0` pauses. Use this method for `.anmtr` states; `setActionSpeed` controls standalone actions and is overwritten by Animator playback.

These properties and calls use Base by default. To query another layer, call `getLayerState('Upper Body')`, which returns `state`, `fromState`, `normalizedTime`, `isBlending`, `speed`, and the effective `weight`. State/event queries accept an optional layer name: `isInState('Sheath', 'Upper Body')`, `justFinished('Sheath', 'Upper Body')`, or `justFinishedBlend('Upper Body')`. Set a named layer state's speed with `setSpeed('Sheath', 1.5, 'Upper Body')`. Layer weight can be bound to a local or global Float variable in the Animator inspector and controlled by changing that variable through the usual scripting or Logic variable controls.

The same calls work in Python scripts:

```python
def update():
    if self.animator and self.animator.justFinished("Attack"):
        self.setVariable("Attacking", False)
```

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

The fourth parameter of `self.playAction(..., interruptMode, ...)` supports:

- `Smooth`
- `Responsive`
- `Instant`

Meaning:

- `Smooth`: old replace action exits with its own `blendOut`.
- `Responsive`: old replace action exits using incoming `blendIn`.
- `Instant`: old replace action is cut immediately, active fades are cancelled, incoming `blendIn` is ignored, and the new pose is sampled in the same frame.

## 1. Play Actions

### `self.playAction(actionName, speed = 1, loop = true, interruptMode = 'Smooth', blendIn = 0.2, blendOut = 0.2, influence = 1.0, mode = 'Replace')`

Starts (or re-requests) an action on a target object.

Parameters:

- `obj`: GameObject instance.
- `actionName`: action asset name (without `.action`).
- `speed`: playback speed.
- `loop`: loop enabled or not.
- `interruptMode`: transition policy (`Smooth`, `Responsive`, `Instant`).
- `blendIn`: fade-in time in seconds. Ignored when `interruptMode` is `Instant`.
- `blendOut`: fade-out time in seconds (used when action exits).
- `influence`: weight/intensity (`0..1`).
- `mode`: playback mode (`Replace`, `Overlay`, `Additive`).

Return:

- Action handle when successful.
- `null` when object/action is invalid.
- On first load, action creation can be asynchronous internally, so behavior may not be immediate in the same frame.

Example (layered attack over run):

```js
const player = logic.getObject('Player');
if (!player) return;

player.playAction('player_run', 1.0, true, 'Smooth', 0.12, 0.12, 1.0, 'Replace');
player.playAction('player_attack', 1.0, false, 'Instant', 0, 0.08, 1.0, 'Overlay');
```

## 2. Query Current Action

### `target.getCurrentActionName()`

Returns current active action name as string.

Returns empty string when no action is active.

## 3. Stop Actions

### `self.stopAction(actionName = '', fadeTime = 0)`

Stops one action or all actions on target.

Parameters:

- `targetReference`: object reference.
- `actionName`: specific action name. Leave empty to target all.
- `fadeTime`: fade-out duration in seconds.

Return:

- `true` when at least one target action was found and stop was applied.
- `false` when target/action is unavailable.

## 4. Change Speed

### `self.setActionSpeed(actionName = '', speed = 1.0)`

Changes playback speed for one action or current active action.

Behavior:

- If `actionName` is provided, applies to that action.
- If empty, applies to active action.

Return: `true` on success, otherwise `false`.

## 5. Change Loop Mode

### `self.setActionLoop(actionName = '', loop = true)`

Sets loop mode for one action or current active action.

Behavior:

- `loop = true` uses repeat loop.
- `loop = false` plays once and clamps at end.

Return: `true` on success, otherwise `false`.

## 6. Pause / Resume Playback

### `self.setActionPlayback(actionName = '', isPlaying = true)`

Pauses or resumes one action (or active action when name is empty).

Accepted values:

- Boolean: `true` (play/resume), `false` (pause).
- String mode: `play` / `resume` behave as true; other strings behave as pause.

Return: `true` on success, otherwise `false`.

## 7. Practical Patterns

### Idle -> Run switching

```js
const player = logic.getObject('Player');
if (!player) return;

const moving = logic.isMoving(player, 0.1);
if (moving) {
  player.playAction('player_run', 1.0, true, 'Responsive', 0.1, 0.12, 1.0, 'Replace');
} else {
  player.playAction('player_idle', 1.0, true, 'Smooth', 0.15, 0.15);
}
```

### Hit reaction (one-shot)

```js
const enemy = logic.getObject('Enemy');
if (!enemy) return;

enemy.playAction('enemy_hit', 1.0, false, 'Instant', 0, 0.08, 1.0, 'Overlay');
```

### Additive recoil layer

```js
const player = logic.getObject('Player');
if (!player) return;

player.playAction('player_recoil', 1.0, false, 'Instant', 0, 0.08, 0.6, 'Additive');
```

### Temporary slow motion on one action

```js
const boss = logic.getObject('Boss');
if (!boss) return;

boss.setActionSpeed('boss_attack', 0.5);
```

## 8. Common Mistakes

- Calling `playAction` before resolving the object with `logic.getObject(...)`.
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
