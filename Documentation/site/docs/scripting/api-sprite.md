# Sprite / 2D Animation API Reference

This page covers 2D sprite-sheet animation control exposed by `logic` for material texture layers.

## Quick Start

```js
function start() {
  logic.set2DAnimation('M_PlayerSprite', 'idle');
  logic.set2DFps('M_PlayerSprite', 'idle', 12);
  logic.set2DLoop('M_PlayerSprite', 'idle', true);
}
```

## API Surface

All methods below exist in both styles:

- Shortcut style: `logic.set2DAnimation(...)`
- Namespace style: `logic.Sprite.set2DAnimation(...)`

## Targeting Rules (Important)

These methods target sprite-enabled texture layers by `materialName`.

Optional owner targeting:

- `options.owner`
- `options.target`
- `options.targetName`

When owner is provided, the change is scoped to that object usage when possible.

## `Synchronized` Checkbox (Editor) and Script Impact

In the material layer inspector (`Animate Texture` section), each animated layer has a `Synchronized` checkbox.

- `Synchronized = ON`:
  - All objects using that material layer share the same animation timing/state.
  - Changing animation/frame/playback usually affects all of them together.
- `Synchronized = OFF`:
  - Each object can run its own independent animation state for that same material layer.
  - In scripts, prefer passing `options.owner` (or `target` / `targetName`) so you control the correct object instance.

Practical rule:

- If many objects must look identical in time, keep `Synchronized` ON.
- If each object must animate on its own timing (for example enemies blinking at different moments), set it OFF and script with owner targeting.

## 1. Select Active Animation

### `logic.set2DAnimation(materialName, animationName, options = {})`

Selects and starts an animation on matching sprite layer(s).

Return:

- `true` when at least one layer was updated.
- `false` when no valid target was found.

## 2. Frame Range

### `logic.set2DFrameRange(materialName, animationName, startFrame, endFrame, options = {})`

Sets start/end frame boundaries for an animation.

Return:

```js
{
  changed: boolean,
  startFrame: number,
  endFrame: number
}
```

Notes:

- Frames are normalized to integer values `>= 1`.
- Playback is reset after range change.

## 3. FPS

### `logic.set2DFps(materialName, animationName, fps, options = {})`

Sets animation FPS.

Return:

```js
{
  changed: boolean,
  fps: number
}
```

Notes:

- FPS is normalized to non-zero magnitude.
- Negative values are supported internally (sign preserved).

## 4. Loop

### `logic.set2DLoop(materialName, animationName, loop = true, options = {})`

Enables/disables looping for an animation.

Return:

```js
{
  changed: boolean,
  loop: boolean
}
```

## 5. Flip

### `logic.set2DFlip(materialName, flipX = false, flipY = false, options = {})`

Flips sprite rendering on X/Y.

Return:

```js
{
  changed: boolean,
  flipX: boolean,
  flipY: boolean
}
```

## 6. Set Current Frame

### `logic.set2DFrame(materialName, animationName, frame, options = {})`

Forces current frame (and pauses playback state for direct frame control).

Return:

```js
{
  changed: boolean,
  frame: number
}
```

## 7. Playback State

### `logic.stop2DAnimation(materialName, animationName, options = {})`

Stops animation playback and resets to start frame.

Return:

- `true`/`false`

### `logic.set2DAnimationPlayback(materialName, animationName, modeOrPlaying = 'Pause', options = {})`

Pauses/resumes playback.

Accepted playback values:

- Boolean: `true` / `false`
- String: `play` / `resume` => play, anything else => pause

Return:

- `true`/`false`

### `logic.get2DCurrentFrame(materialName, animationName, options = {})`

Reads current frame.

Return:

- current frame number
- fallback `0` when unresolved

## 8. Practical Examples

### Change player to run animation

```js
logic.set2DAnimation('M_PlayerSprite', 'run', { owner: 'Player' });
logic.set2DFps('M_PlayerSprite', 'run', 16, { owner: 'Player' });
```

### Unsynchronized layer (independent per object)

```js
// Material layer has Synchronized = OFF in inspector
logic.set2DAnimation('M_EnemySprite', 'alert', { owner: 'Enemy_03' });
logic.set2DAnimationPlayback('M_EnemySprite', 'alert', 'play', { owner: 'Enemy_03' });
```

### Freeze sprite on hit frame

```js
logic.set2DFrame('M_EnemySprite', 'hit', 3, { owner: 'Enemy' });
logic.set2DAnimationPlayback('M_EnemySprite', 'hit', false, { owner: 'Enemy' });
```

### Global material flip (mirror)

```js
logic.set2DFlip('M_PlayerSprite', true, false);
```

### One-shot intro then stop

```js
logic.set2DAnimation('M_LogoSprite', 'intro');
logic.set2DLoop('M_LogoSprite', 'intro', false);
```

## 9. Practical Tips

- Keep material names consistent and unique to avoid unexpected broad matches.
- Use `owner` when multiple objects share the same sprite material.
- Use `set2DFrame` for deterministic pose control (for example aiming, damage frame, or pause state).
- Keep gameplay logic responsible for when to switch animations; keep animation methods focused on playback settings.

## See Also

- [GameObject API Reference](/scripting/api-gameobject)
- [Animation API Reference](/scripting/api-animation)
- [Practical Recipes](/scripting/practical-recipes)
