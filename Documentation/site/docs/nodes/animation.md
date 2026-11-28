# Animation Nodes

This page covers the available 3D animation nodes.

Total on this page: **8** nodes.

## Animation

### `GET ANIMATOR STATE` (`EDGE-get-animator-state`)

Reads the `.anmtr` assigned to an object. Leave **Filter State** empty to receive events from any state, or enter a state name such as `Attack` to filter the **Started**, **Finished**, and **Looped** outputs. **State** always reports the current state, even when a filter is set. During a blend, **State** is the destination and **From State** is the source.

Parameters:

- `Object` (id: `targetName`, type: `object`) — defaults to the Logic owner's object.
- `Filter State` (id: `stateName`, type: `string`) — optional event filter.

Data outputs:

- `State` (id: `state`, type: `string`)
- `From State` (id: `fromState`, type: `string`)
- `Progress` (id: `normalizedTime`, type: `float`) — current clip time from 0 to 1; wraps for looping states.
- `Speed` (id: `speed`, type: `float`)
- `Blending` (id: `isBlending`, type: `boolean`)
- `Started` (id: `justStarted`, type: `boolean`) — true for one update after entering a state.
- `Finished` (id: `justFinished`, type: `boolean`) — true for one update when a non-looping state reaches the end of its clip. An early transition does not count.
- `Looped` (id: `justLooped`, type: `boolean`) — true for one update when a looping clip wraps.
- `Blend Finished` (id: `blendFinished`, type: `boolean`) — true for one update when the transition blend completes; unaffected by Filter State.

### `SET ANIMATOR SPEED` (`EDGE-set-animator-speed`)

Sets playback speed on the object's Animator. Leave **State** empty to change the current state, or enter a state name to configure it before entering it. The speed remains in effect during that gameplay run, including while the state is part of a blend. `0` pauses playback.

Parameters:

- `Object` (id: `targetName`, type: `object`) — defaults to the Logic owner's object.
- `State` (id: `stateName`, type: `string`) — optional state name.
- `Speed` (id: `speed`, type: `float`) — nonnegative playback speed.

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
- `Instant Interrupt` (id: `interruptMode`, type: `toggle`) (default: `false`) - Cuts the previous Replace action immediately, cancels active fades, ignores Blend In, and samples the new pose in the same frame.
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

## See Also

- [Engine: Animation](../engine/animation.md)
