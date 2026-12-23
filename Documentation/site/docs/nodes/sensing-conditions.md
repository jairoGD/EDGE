# Sensing and Conditions Nodes

This page covers game state reading, input, and variable nodes (Game, Input, and Variables).

Total on this page: **16** nodes.

## Game

### `GET DELTA TIME` (`EDGE-get-delta-time`)

Reads `GET DELTA TIME` data/state and returns values through data outputs.

Parameters:

- No input parameters.

Data outputs:

- `Delta Time` (id: `output`, type: `float`)

### `GET TIME SCALE` (`EDGE-get-time-scale`)

Reads `GET TIME SCALE` data/state and returns values through data outputs.

Parameters:

- No input parameters.

Data outputs:

- `Time Scale` (id: `output`, type: `float`)

### `LOAD GAME` (`EDGE-load-game`)

Executes the `LOAD GAME` action according to connected parameters.

Parameters:

- `File` (id: `fileName`, type: `string`) (default: `savegame`)
- `Slot` (id: `slot`, type: `int`) (default: `0`; min: `0`; step: `1`)
- `Location` (id: `location`, type: `select`) (default: `Auto`; options: `Auto`, `User`, `Executable`, `Project`, `Browser`, `Custom`)
- `Directory` (id: `directory`, type: `string`) - Used when Location is `Custom`.

Data outputs:

- `Success` (id: `success`, type: `boolean`)

### `SAVE GAME` (`EDGE-save-game`)

Executes the `SAVE GAME` action according to connected parameters.

Parameters:

- `File` (id: `fileName`, type: `string`) (default: `savegame`)
- `Slot` (id: `slot`, type: `int`) (default: `0`; min: `0`; step: `1`)
- `Location` (id: `location`, type: `select`) (default: `Auto`; options: `Auto`, `User`, `Executable`, `Project`, `Browser`, `Custom`)
- `Directory` (id: `directory`, type: `string`) - Used when Location is `Custom`.

Data outputs:

- `Success` (id: `success`, type: `boolean`)

### `SEND MESSAGE` (`EDGE-send-message`)

Executes the `SEND MESSAGE` action according to connected parameters.

Parameters:

- `Target` (id: `targetMode`, type: `select`) (default: `Specific Object`; options: `Specific Object`, `All Objects`)
- `Object` (id: `target`, type: `object`)
- `Message` (id: `messageName`, type: `string`) (default: ``)
- `Content` (id: `content`, type: `any`)

### `SET FULLSCREEN` (`EDGE-set-fullscreen`)

Sets or adjusts `SET FULLSCREEN` state/configuration on the target.

Parameters:

- `Mode` (id: `mode`, type: `select`) (default: `Windowed`; options: `Windowed`, `Borderless`, `Fullscreen`) - Changes the current game window display mode.

### `SET VIEWPORT FRAMING` (`EDGE-set-viewport-framing`)

Changes the gameplay viewport's 2D zoom and center. The settings carry over when the active camera changes.

- **Mode** offers **Zoom and Center**, **Zoom**, **Center**, **Follow Object**, and **Zoom and Follow**.
- **Zoom** is an absolute factor. A value of `1` shows the original frame.
- **Center** is a Vector2 with normalized coordinates. Setting it ends automatic follow.
- **Object** accepts a connection such as **Get Object** or a selection from the scene picker. Trigger the node once to start following. **Follow Object** uses the current zoom. **Zoom and Follow** sets zoom and starts following in the same step.
- **Pan Smoothing** ranges from `0` for immediate movement to `1` for the slowest adjustment. The default is `0.25`.

Pan is available at zoom values above `1`. It stops at the edges of the original frame, so an object near a corner may stay off-center.

### `SET TIME SCALE` (`EDGE-set-time-scale`)

Sets or adjusts `SET TIME SCALE` state/configuration on the target.

Parameters:

- `Scale` (id: `scale`, type: `float`) (default: `1`; min: `0`; step: `0.01`)

## Input

### `GET INPUT` (`EDGE-key`)

Executes the `GET INPUT` action according to connected parameters.

Parameters:

- `State` (id: `state`, type: `select`) (options: `pressed`, `hold`, `released`, `Axis`, `Axis2`)
- `Mapping` (id: `keyName`, type: `string`)
- `Any` (id: `any`, type: `toggle`) (default: `false`) - If true, reacts to any input.
- `Level` (id: `level`, type: `toggle`) (default: `false`) - Level detector, trigger of new states(only applicable upon logic state transition).

Data outputs:

- `Value` (id: `output`, type: `object`)

### `MOUSE OVER` (`EDGE-mouse-over`)

Executes the `MOUSE OVER` action according to connected parameters.

Parameters:

- `Filter` (id: `filterType`, type: `select`) (default: `Any`; options: `Any`, `Name`, `Tag`)
- `Value` (id: `filterValue`, type: `string`)

Data outputs:

- `Output` (id: `output`, type: `boolean`)
- `Object` (id: `object`, type: `object`)
- `Point` (id: `point`, type: `vec3`)
- `Normal` (id: `normal`, type: `vec3`)
- `Distance` (id: `distance`, type: `float`)

## Variables

### `GET GLOBAL VAR` (`EDGE-get-global-var`)

Reads `GET GLOBAL VAR` data/state and returns values through data outputs.

Parameters:

- `Name` (id: `varName`, type: `string`)

Data outputs:

- `Value` (id: `value`, type: `object`)

### `GET OBJECT VAR (LEGACY)` (`EDGE-get-object-var`)

Reads `GET OBJECT VAR (LEGACY)` data/state and returns values through data outputs.

Parameters:

- `Object` (id: `target`, type: `object`)
- `Name` (id: `varName`, type: `string`)

Data outputs:

- `Value` (id: `value`, type: `object`)

### `LOCAL VAR` (`EDGE-local-var`)

Use **New** to declare a name and type and assign an initial value when the node runs. Running New again with the same name preserves the current value.

**Set** and **Get** list the names declared by New nodes in the current graph, including Main and other states. Set updates an existing value using its declared type. Get returns null until New runs.

Local variables are separate for each running instance of the logic, survive state changes, and reset when a new instance starts. Array and Dictionary values can be linked or entered as JSON.

### `GET VAR` (`EDGE-get-var`)

Reads `GET VAR` data/state and returns values through data outputs.

Parameters:

- `Object` (id: `target`, type: `object`)
- `Name` (id: `varName`, type: `string`)

Data outputs:

- `Value` (id: `value`, type: `object`)

### `NEW VAR` (`EDGE-new-var`)

Executes the `NEW VAR` action according to connected parameters.

Parameters:

- `Object` (id: `target`, type: `object`) - Target object. Leave empty to use the logic owner.
- `Name` (id: `varName`, type: `string`) (default: `newVar`)
- `Type` (id: `varType`, type: `select`) (default: `Float`; options: `Float`, `Int`, `String`, `Boolean`, `Array`, `Object`, `Vector2`, `Vector3`, `Prefab`)
- `Value` (id: `value`, type: `any`) (default: `0`) - Initial value used when creating the variable.
- `Save/Load` (id: `saveEnabled`, type: `toggle`) (default: `false`) - Include this variable in Save Game / Load Game.

Data outputs:

- `Created` (id: `created`, type: `boolean`)
- `Value` (id: `value`, type: `object`)

### `SET GLOBAL VAR` (`EDGE-set-global-var`)

Sets or adjusts `SET GLOBAL VAR` state/configuration on the target.

Parameters:

- `Name` (id: `varName`, type: `string`)
- `Mode` (id: `operation`, type: `select`) (default: `Assign`; options: `Assign`, `Add`, `Subtract`, `Multiply`, `Toggle`)
- `Value` (id: `value`, type: `object`)

### `SET OBJECT VAR (LEGACY)` (`EDGE-set-object-var`)

Sets or adjusts `SET OBJECT VAR (LEGACY)` state/configuration on the target.

Parameters:

- `Object` (id: `target`, type: `object`)
- `Name` (id: `varName`, type: `string`)
- `Value` (id: `value`, type: `object`)

### `SET VAR` (`EDGE-set-var`)

Sets or adjusts `SET VAR` state/configuration on the target.

Parameters:

- `Object` (id: `target`, type: `object`)
- `Name` (id: `varName`, type: `string`)
- `Mode` (id: `operation`, type: `select`) (default: `Assign`; options: `Assign`, `Add`, `Subtract`, `Multiply`, `Toggle`)
- `Value` (id: `value`, type: `object`)

## See Also

- [Nodes: Flow and State Nodes](flow.md)
