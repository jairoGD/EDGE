# Animation Nodes

This page covers 3D animation and 2D material/sprite-sheet animation (Animation and 2D Animation).

Total on this page: **15** nodes.

## Animation

### `GET CURRENT ACTION` (`EDGE-get-current-action`)

Reads `GET CURRENT ACTION` data/state and returns values through data outputs.

Parameters:

- `Object` (id: `targetName`, type: `object`)

Data outputs:

- `Action` (id: `actionName`, type: `string`)

### `PAUSE / RESUME ACTION` (`EDGE-set-action-playback`)

Sets or adjusts `PAUSE / RESUME ACTION` state/configuration on the target.

Parameters:

- `Object` (id: `targetName`, type: `object`)
- `Action` (id: `actionName`, type: `string`)
- `Mode` (id: `mode`, type: `select`) (default: `Pause`; options: `Pause`, `Resume`)

### `PLAY ACTION` (`EDGE-play-action`)

Starts the `PLAY ACTION` action with the provided parameters.

Parameters:

- `Object` (id: `targetName`, type: `object`)
- `Action` (id: `actionName`, type: `string`)
- `Speed` (id: `speed`, type: `float`) (default: `1`; min: `-10`; max: `10`; step: `0.1`)
- `Loop` (id: `loop`, type: `toggle`) (default: `true`)
- `Blend In` (id: `blendIn`, type: `float`) (default: `0.2`; min: `0`; max: `10`; step: `0.05`)
- `Blend Out` (id: `blendOut`, type: `float`) (default: `0.2`; min: `0`; max: `10`; step: `0.05`)
- `Mode` (id: `mode`, type: `select`) (default: `Replace`; options: `Replace`, `Overlay`, `Additive`)
- `Instant Interrupt` (id: `interruptMode`, type: `toggle`) (default: `false`) - When enabled, the previous replace action is cut immediately. The new action still respects its Blend In.
- `Influence` (id: `influence`, type: `float`) (default: `1`; min: `0`; max: `1`; step: `0.01`)

Data outputs:

- `Frame` (id: `currentFrame`, type: `int`) - Current action frame
- `Finished` (id: `finished`, type: `boolean`) - Pulses when action finishes (one-shot) and can pulse on loop wrap for looping actions.

Behavior notes:

- For `Loop = false`, the node has one-shot latch behavior: it will not re-trigger every frame while the same pulse is continuously active.
- To re-trigger the same one-shot cleanly, let the trigger go low for at least one frame, then pulse again.
- `Mode = Replace` is your base full-body action.
- `Mode = Overlay` is layered playback.
- `Mode = Additive` is additive layered playback.
- `Instant Interrupt = true` cuts previous replace action immediately. When `false`, transition is smooth.

### `SET ACTION LOOP` (`EDGE-set-action-loop`)

Sets or adjusts `SET ACTION LOOP` state/configuration on the target.

Parameters:

- `Object` (id: `targetName`, type: `object`)
- `Action` (id: `actionName`, type: `string`)
- `Loop` (id: `loop`, type: `toggle`) (default: `true`)

### `SET ACTION SPEED` (`EDGE-set-action-speed`)

Sets or adjusts `SET ACTION SPEED` state/configuration on the target.

Parameters:

- `Object` (id: `targetName`, type: `object`)
- `Action` (id: `actionName`, type: `string`)
- `Speed` (id: `speed`, type: `float`) (default: `1`; min: `-10`; max: `10`; step: `0.1`)

### `STOP ACTION` (`EDGE-stop-action`)

Stops the `STOP ACTION` action using the provided parameters.

Parameters:

- `Object` (id: `targetName`, type: `object`)
- `Action` (id: `actionName`, type: `string`)
- `Fade (s)` (id: `fadeTime`, type: `float`) (default: `0`; min: `0`; max: `10`; step: `0.05`)

## Node Workflows for Blending and Mixing

### 1. Smooth locomotion switch (`idle` -> `run`)

Use `PLAY ACTION` in `Replace` mode with:

- `Blend In`: `0.08` to `0.2`
- `Blend Out`: `0.08` to `0.2`
- `Instant Interrupt`: `false`

This gives natural transitions between movement states.

### 2. Attack layer over locomotion

Keep movement action in `Replace`, then trigger attack in `Overlay` (or `Additive`) with:

- `Loop`: `false`
- Short `Blend In` (`0.03` to `0.1`)
- Short `Blend Out` (`0.05` to `0.12`)

Movement keeps running while attack layer plays.

### 3. State transition after attack ends

Use `ON ACTION FINISHED` filtered by attack action name to transition back to next logic state.

This is cleaner than timing with hardcoded delays.

## 2D Animation

### `ANIMATION FPS` (`EDGE-set-2d-fps`)

Sets or adjusts `ANIMATION FPS` state/configuration on the target.

Parameters:

- `Object` (id: `targetName`, type: `object`) - Optional owner object. Use this when the material animation is unsynchronized.
- `Material` (id: `materialName`, type: `material`)
- `Animation` (id: `animationName`, type: `string`)
- `FPS` (id: `fps`, type: `float`) (default: `8`; min: `-120`; step: `0.1`)

Data outputs:

- `FPS` (id: `fps`, type: `float`)

### `FRAME RANGE` (`EDGE-set-2d-frame-range`)

Sets or adjusts `FRAME RANGE` state/configuration on the target.

Parameters:

- `Object` (id: `targetName`, type: `object`) - Optional owner object. Use this when the material animation is unsynchronized.
- `Material` (id: `materialName`, type: `material`)
- `Animation` (id: `animationName`, type: `string`)
- `Start` (id: `startFrame`, type: `int`) (default: `1`; min: `1`; step: `1`)
- `End` (id: `endFrame`, type: `int`) (default: `1`; min: `1`; step: `1`)

Data outputs:

- `Start` (id: `startFrame`, type: `int`)
- `End` (id: `endFrame`, type: `int`)

### `GET CURRENT FRAME` (`EDGE-get-2d-current-frame`)

Reads `GET CURRENT FRAME` data/state and returns values through data outputs.

Parameters:

- `Object` (id: `targetName`, type: `object`) - Optional owner object. Use this when the material animation is unsynchronized.
- `Material` (id: `materialName`, type: `material`)
- `Animation` (id: `animationName`, type: `string`)

Data outputs:

- `Frame` (id: `frame`, type: `int`)

### `PAUSE / RESUME` (`EDGE-set-2d-animation-playback`)

Sets or adjusts `PAUSE / RESUME` state/configuration on the target.

Parameters:

- `Object` (id: `targetName`, type: `object`) - Optional owner object. Use this when the material animation is unsynchronized.
- `Material` (id: `materialName`, type: `material`)
- `Animation` (id: `animationName`, type: `string`)
- `Mode` (id: `mode`, type: `select`) (default: `Pause`; options: `Pause`, `Resume`)

### `SET ANIMATION` (`EDGE-set-2d-animation`)

Sets or adjusts `SET ANIMATION` state/configuration on the target.

Parameters:

- `Object` (id: `targetName`, type: `object`) - Optional owner object. Use this when the material animation is unsynchronized.
- `Material` (id: `materialName`, type: `material`)
- `Animation` (id: `animationName`, type: `string`)

### `SET FRAME` (`EDGE-set-2d-frame`)

Sets or adjusts `SET FRAME` state/configuration on the target.

Parameters:

- `Object` (id: `targetName`, type: `object`) - Optional owner object. Use this when the material animation is unsynchronized.
- `Material` (id: `materialName`, type: `material`)
- `Animation` (id: `animationName`, type: `string`)
- `Frame` (id: `frame`, type: `int`) (default: `1`; min: `1`; step: `1`)

Data outputs:

- `Frame` (id: `frame`, type: `int`)

### `SET LOOP` (`EDGE-set-2d-loop`)

Sets or adjusts `SET LOOP` state/configuration on the target.

Parameters:

- `Object` (id: `targetName`, type: `object`) - Optional owner object. Use this when the material animation is unsynchronized.
- `Material` (id: `materialName`, type: `material`)
- `Animation` (id: `animationName`, type: `string`)
- `Loop` (id: `loop`, type: `toggle`) (default: `true`)

### `SPRITE FLIP` (`EDGE-set-2d-flip`)

Sets or adjusts `SPRITE FLIP` state/configuration on the target.

Parameters:

- `Object` (id: `targetName`, type: `object`) - Optional owner object. Use this when the material animation is unsynchronized.
- `Material` (id: `materialName`, type: `material`)
- `Flip X` (id: `flipX`, type: `toggle`) (default: `false`)
- `Flip Y` (id: `flipY`, type: `toggle`) (default: `false`)

### `STOP ANIMATION` (`EDGE-stop-2d-animation`)

Stops the `STOP ANIMATION` action using the provided parameters.

Parameters:

- `Object` (id: `targetName`, type: `object`) - Optional owner object. Use this when the material animation is unsynchronized.
- `Material` (id: `materialName`, type: `material`)
- `Animation` (id: `animationName`, type: `string`)

## See Also

- [Engine: Animation](/engine/animation)
