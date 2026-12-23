# Flow and State Nodes

This page covers flow, event, and logic control nodes (Events, Flow, Logic, and Groups).

Total on this page: **34** nodes.

## Events

### `COLLISION` (`EDGE-on-collision`)

Triggers flow when the `COLLISION` event happens.

Parameters:

- `Pivot` (id: `target`, type: `object`) - Object that receives yaw and, when no camera is set, pitch.
- `Camera` (id: `camera`, type: `object`) - Optional camera that receives pitch and collision correction.
- `Axis X` (id: `axisX`, type: `object`) - Horizontal input axis or float link.
- `Axis Y` (id: `axisY`, type: `object`) - Vertical input axis or float link.
- `Mouse` (id: `mouseEnabled`, type: `toggle`) (default: `true`)
- `Require Lock` (id: `requireLock`, type: `toggle`) (default: `true`)
- `Stick` (id: `stickEnabled`, type: `toggle`) (default: `true`)
- `Mouse Sens` (id: `mouseSensitivity`, type: `float`) (default: `0.002`)
- `Stick Sens` (id: `stickSensitivity`, type: `float`) (default: `3`)
- `Deadzone` (id: `deadzone`, type: `float`) (default: `0.05`)
- `Invert X` (id: `invertX`, type: `toggle`) (default: `false`)
- `Invert Y` (id: `invertY`, type: `toggle`) (default: `false`)
- `Min Pitch` (id: `minPitch`, type: `float`) (default: `-1.2`)
- `Max Pitch` (id: `maxPitch`, type: `float`) (default: `1.2`)
- `Reset` (id: `reset`, type: `boolean`) (default: `false`)
- `Col. Tag` (id: `colTag`, type: `string`) - Tag used by camera anti-clipping.
- `Col. Distance` (id: `collisionDistance`, type: `float`) (default: `0.3`) - Clearance/radius kept between the camera and collision surfaces.

Data outputs:

- `Object` (id: `other`, type: `object`)
- `Point` (id: `point`, type: `vec3`)
- `Normal` (id: `normal`, type: `vec3`)
- `(Obj,Pt,Norm) Set` (id: `objectSet`, type: `object`)

### `COLLISION ENTER` (`EDGE-on-collision-enter`)

Triggers flow when the `COLLISION ENTER` event happens.

Parameters:

- No input parameters.

Data outputs:

- `Object` (id: `other`, type: `object`)
- `Point` (id: `point`, type: `vec3`)
- `Normal` (id: `normal`, type: `vec3`)
- `(Obj,Pt,Norm) Set` (id: `objectSet`, type: `object`)

### `COLLISION EXIT` (`EDGE-on-collision-exit`)

Triggers flow when the `COLLISION EXIT` event happens.

Parameters:

- No input parameters.

Data outputs:

- `Object` (id: `other`, type: `object`)
- `Point` (id: `point`, type: `vec3`)
- `Normal` (id: `normal`, type: `vec3`)
- `(Obj,Pt,Norm) Set` (id: `objectSet`, type: `object`)

### `MOUSE` (`EDGE-mouse`)

Executes the `MOUSE` action according to connected parameters.

Parameters:

- `Sensor` (id: `sensor`, type: `select`) (default: `Left Click`; options: `Left Click`, `Right Click`, `Middle Button Click`, `Wheel Up`, `Wheel Down`, `Mouse Movement`)
- `State` (id: `buttonState`, type: `select`) appears for the three mouse buttons. `Pressed` (default) fires when the button is pressed, `Hold` fires each frame while held, and `Released` fires when released. All three use the object currently under the pointer and respect the filter.
- `Filter` (id: `filterType`, type: `select`) (default: `Any`; options: `Any`, `Name`, `Tag`)
- `Value` (id: `filterValue`, type: `string`)

Data outputs:

- `Object` (id: `object`, type: `object`)
- `Point` (id: `point`, type: `vec3`)
- `Normal` (id: `normal`, type: `vec3`)
- `Distance` (id: `distance`, type: `float`)
- `Value` (id: `value`, type: `float`)
- `Yaw` (id: `yaw`, type: `float`)
- `Pitch` (id: `pitch`, type: `float`)
- `Delta X` (id: `deltaX`, type: `float`)
- `Delta Y` (id: `deltaY`, type: `float`)
- `Active` (id: `active`, type: `boolean`)

### `MOUSE LOOK` (`EDGE-mouse-look`)

Executes the `MOUSE LOOK` action according to connected parameters.

Parameters:

- No input parameters.

Data outputs:

- `X` (id: `x`, type: `float`)
- `Y` (id: `y`, type: `float`)
- `Any` (id: `any`, type: `boolean`)

### `ON ACTION FINISHED` (`EDGE-on-action-finished`)

Triggers flow when the `ON ACTION FINISHED` event happens.

Parameters:

- `Object` (id: `targetName`, type: `object`)
- `Action` (id: `actionName`, type: `string`)

Data outputs:

- `Action` (id: `finishedAction`, type: `string`)

Notes:

- Best used with one-shot actions (`loop = false`).
- Use `Action` filter when you only want a specific clip to trigger this event.

### `ON INPUT` (`EDGE-on-input`)

Triggers flow when the `ON INPUT` event happens.

Parameters:

- `State` (id: `state`, type: `select`) (options: `pressed`, `hold`, `released`, `Axis`)
- `Mapping` (id: `keyName`, type: `string`)
- `Any` (id: `any`, type: `toggle`) (default: `false`) - If true, reacts to any input.
- `Level` (id: `level`, type: `toggle`) (default: `false`) - Level detector, trigger of new states(only applicable upon logic state transition).

Data outputs:

- `Value` (id: `output`, type: `object`)

### `ON TIMER` (`EDGE-on-timer`)

Triggers flow when the `ON TIMER` event happens.

Parameters:

- `Time (ms)` (id: `time`, type: `float`) (default: `1000`; min: `0`) - Delay between timer pulses in milliseconds.
- `Repeat` (id: `repeat`, type: `toggle`) (default: `true`) - If true, keeps pulsing every interval. If false, fires once per state entry.

### `ON TRIGGER ENTER` (`EDGE-on-trigger-enter`)

Triggers flow when the `ON TRIGGER ENTER` event happens.

Parameters:

- No input parameters.

Data outputs:

- `Object` (id: `other`, type: `object`)
- `Object Set` (id: `objectSet`, type: `object`)

### `ON TRIGGER EXIT` (`EDGE-on-trigger-exit`)

Triggers flow when the `ON TRIGGER EXIT` event happens.

Parameters:

- No input parameters.

Data outputs:

- `Object` (id: `other`, type: `object`)
- `Object Set` (id: `objectSet`, type: `object`)

### `ON TRIGGER STAY` (`EDGE-on-trigger`)

Triggers flow when the `ON TRIGGER STAY` event happens.

Parameters:

- No input parameters.

Data outputs:

- `Object` (id: `other`, type: `object`)
- `Object Set` (id: `objectSet`, type: `object`)

### `RECEIVE MESSAGE` (`EDGE-receive-message`)

Runs when a message is received. Use `Message` as an optional filter; leave it empty to receive every message.

The `Message` input accepts **any data type**. Numbers, booleans, objects, arrays, and other values are converted to text automatically before the filter is compared. For example, a numeric input of `10` matches a message named `"10"`, so a `TO STRING` node is not required.

Parameters:

- `Message` (id: `messageFilter`, type: `any`) — optional message-name filter; automatically converted to `string`.

Data outputs:

- `Content` (id: `content`, type: `any`)
- `Sender` (id: `sender`, type: `object`)
- `Message` (id: `messageName`, type: `string`) — name of the message that triggered the node.

### `START` (`EDGE-start`)

Executes the `START` action according to connected parameters.

Parameters:

- No input parameters.

### `UPDATE` (`EDGE-update`)

Executes the `UPDATE` action according to connected parameters.

Parameters:

- No input parameters.

## Flow

### `AND` (`EDGE-and-flow`)

Executes the `AND` action according to connected parameters.

Parameters:

- No input parameters.

### `BRANCH` (`EDGE-branch`)

Executes the `BRANCH` action according to connected parameters.

Parameters:

- `Condition` (id: `condition`, type: `boolean`)

### `CASE` (`EDGE-case`)

Executes the `CASE` action according to connected parameters.

Parameters:

- `Value` (id: `value`, type: `any`)

Data outputs:

- `Default` (id: `default`, type: `boolean`)

### `DO ONCE` (`EDGE-do-once`)

Executes the `DO ONCE` action according to connected parameters.

Parameters:

- `Start Closed` (id: `startClosed`, type: `toggle`) (default: `false`)

### `FLIP FLOP` (`EDGE-flip-flop`)

Executes the `FLIP FLOP` action according to connected parameters.

Parameters:

- `Start With B` (id: `startWithB`, type: `toggle`) (default: `false`)

Data outputs:

- `Is A` (id: `isA`, type: `boolean`)

### `GATE` (`EDGE-gate`)

Executes the `GATE` action according to connected parameters.

Parameters:

- `Start Closed` (id: `startClosed`, type: `toggle`) (default: `false`)

### `GET GLOBAL STATE` (`EDGE-get-global-state`)

Reads `GET GLOBAL STATE` data/state and returns values through data outputs.

Parameters:

- No input parameters.

Data outputs:

- `State` (id: `state`, type: `string`)

### `GET STATE` (`EDGE-get-state`)

Reads `GET STATE` data/state and returns values through data outputs.

Parameters:

- `Object` (id: `target`, type: `object`) - Optional target object. When connected, reads state from that object logic.
- `Logic` (id: `logicPath`, type: `string`) - Optional .logic name/path from the target object. If empty, uses the first attached logic.

Data outputs:

- `State` (id: `state`, type: `string`)

### `NOT` (`EDGE-not-flow`)

Executes the `NOT` action according to connected parameters.

Parameters:

- No input parameters.

### `OR` (`EDGE-or-flow`)

Executes the `OR` action according to connected parameters.

Parameters:

- No input parameters.

### `SEQUENCE` (`EDGE-sequence`)

Executes the `SEQUENCE` action according to connected parameters.

Parameters:

- No input parameters.

### `SET GLOBAL STATE` (`EDGE-set-global-state`)

Sets or adjusts `SET GLOBAL STATE` state/configuration on the target.

Parameters:

- `State Name` (id: `state`, type: `string`)

### `SET STATE` (`EDGE-set-state`)

Sets or adjusts `SET STATE` state/configuration on the target.

Parameters:

- `Object` (id: `target`, type: `object`) - Optional target object. When connected, switches state on that object logic.
- `Logic` (id: `logicPath`, type: `string`) - Optional .logic name/path from the target object. If empty, uses the first attached logic.
- `State Name` (id: `state`, type: `string`)

### `TIME GATE` (`EDGE-time-gate`)

Executes the `TIME GATE` action according to connected parameters.

Parameters:

- `Start (ms)` (id: `start`, type: `float`) (default: `0`; min: `0`; step: `1`) - Time window start in milliseconds.
- `End (ms)` (id: `end`, type: `float`) (default: `1000`; min: `0`; step: `1`) - Time window end in milliseconds.

Data outputs:

- `Out` (id: `output`, type: `boolean`)

### `WAIT` (`EDGE-wait`)

Executes the `WAIT` action according to connected parameters.

Parameters:

- `Time (ms)` (id: `time`, type: `float`) (default: `1000`) - Duration to wait in milliseconds
- `Interval` (id: `repeat`, type: `toggle`) (default: `false`) - Fires immediately on the first trigger. The cooldown continues without input; the next trigger after the interval fires immediately. When false, waits first and then stays true.
- `Hold Trigger` (id: `holdTrigger`, type: `toggle`) (default: `false`) - Starts from one input pulse; with Interval enabled, keeps pulsing automatically.
- `Once` (id: `once`, type: `toggle`) (default: `false`) - If true, only fires once until the state is reset

With both `Interval` and `Hold Trigger` enabled, one incoming pulse starts an immediate pulse followed by timed pulses. `Once` limits the node to the first pulse. `Time (ms) = 0` pulses on each call or update.

Data outputs:

- `Out` (id: `output`, type: `boolean`)

## Logic

### `AND` (`EDGE-and`)

Executes the `AND` action according to connected parameters.

Parameters:

- No input parameters.

Data outputs:

- `Result` (id: `output`, type: `boolean`)

### `NOT` (`EDGE-not`)

Executes the `NOT` action according to connected parameters.

Parameters:

- `In` (id: `input`, type: `object`)

Data outputs:

- `Result` (id: `output`, type: `boolean`)

### `OR` (`EDGE-or`)

Executes the `OR` action according to connected parameters.

Parameters:

- No input parameters.

Data outputs:

- `Result` (id: `output`, type: `boolean`)

## Groups

### `INPUTS` (`EDGE-group-inputs`)

Executes the `INPUTS` action according to connected parameters.

Parameters:

- No input parameters.

### `OUTPUTS` (`EDGE-group-outputs`)

Executes the `OUTPUTS` action according to connected parameters.

Parameters:

- No input parameters.

## See Also

- [Editor: Logic Editor Concepts](../editor/logic-editor.md)
