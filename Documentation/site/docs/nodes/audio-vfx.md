# Audio, VFX, and Spawn Nodes

This page covers gameplay utilities and interface/data-logic support nodes (Audio, GUI, Math, Array, Dictionary, and Utils).

Total on this page: **83** nodes.

## Audio

### `PLAY SOUND` (`EDGE-play-sound`)

Starts the `PLAY SOUND` action with the provided parameters.

Parameters:

- `Sound` (id: `soundPath`, type: `sound`) - Audio path. Relative paths default to /sounds.
- `Origin` (id: `origin`, type: `object`) - Optional sound source object. If empty, logic owner is used.
- `Spatial` (id: `spatial`, type: `toggle`) (default: `true`)
- `Volume` (id: `volume`, type: `float`) (default: `1`; min: `0`; max: `2`; step: `0.05`)
- `Mode` (id: `mode`, type: `select`) (default: `Play`; options: `Play`, `Loop`, `Loop End`) - `Play` is a one-shot, `Loop` restarts on every pulse, and `Loop End` keeps the current loop running across continuous pulses.
- `Pitch` (id: `playbackRate`, type: `float`) (default: `1`; min: `0.1`; max: `4`; step: `0.05`)
- `Ref Dist` (id: `refDistance`, type: `float`) (default: `2`; min: `0.01`; step: `0.01`)
- `Max Dist` (id: `maxDistance`, type: `float`) (default: `30`; min: `0.01`; step: `0.1`)
- `Rolloff` (id: `rolloffFactor`, type: `float`) (default: `1`; min: `0.01`; max: `10`; step: `0.05`) - How fast volume falls with distance. 0 disables attenuation.
- `Cone In` (id: `coneInner`, type: `float`) (default: `360`; min: `0`; max: `360`; step: `1`)
- `Cone Out` (id: `coneOuter`, type: `float`) (default: `0`; min: `0`; max: `360`; step: `1`)
- `Cone Gain` (id: `coneOuterGain`, type: `float`) (default: `0`; min: `0`; max: `1`; step: `0.01`)
- `Offset` (id: `offset`, type: `vec3`) (default: `{"x":0,"y":0,"z":0}`)

### `STOP SOUND` (`EDGE-stop-sound`)

Stops the `STOP SOUND` action using the provided parameters.

Parameters:

- `Sound` (id: `soundPath`, type: `sound`) - Optional sound path filter. Leave empty to stop all matching sounds.
- `Origin` (id: `origin`, type: `object`) - Optional sound source object. Leave empty to stop sounds globally.

## GUI

Notes:

- In GUI nodes that have both `Widget` and `ID`, the `ID` field appears when `Widget` is linked.
- In widget-local logic context, leaving widget target empty can resolve to the current widget (`self`).

### `GET CURSOR POSITION` (`EDGE-get-mouse-position`)

Reads `GET CURSOR POSITION` data/state and returns values through data outputs.

Parameters:

- No input parameters.

Data outputs:

- `X` (id: `x`, type: `float`)
- `Y` (id: `y`, type: `float`)

### `GET GUI WIDGET` (`EDGE-get-gui-widget`)

Reads `GET GUI WIDGET` data/state and returns values through data outputs.

Parameters:

- `ID` (id: `logicName`, type: `string`)

Data outputs:

- `Widget` (id: `output`, type: `object`)

### `GET WIDGET TEXT` (`EDGE-get-widget-text`)

Reads `GET WIDGET TEXT` data/state and returns values through data outputs.

Parameters:

- `Widget` (id: `widget`, type: `object`)
- `ID` (id: `widgetId`, type: `string`)

Data outputs:

- `Text` (id: `text`, type: `string`)

### `GET WIDGET VALUE` (`EDGE-get-widget-value`)

Reads `GET WIDGET VALUE` data/state and returns values through data outputs.

Parameters:

- `Widget` (id: `widget`, type: `object`)
- `ID` (id: `widgetId`, type: `string`)
- `Value` (id: `valueType`, type: `select`) (default: `Position X`; options: `Position X`, `Position Y`, `Width`, `Height`, `Rotation`, `Scale X`, `Scale Y`, `Opacity`, `Pivot X`, `Pivot Y`, `Text`, `Value`, `Checked`, `Active Tab`, `Active Option`)

Data outputs:

- `Value` (id: `value`, type: `any`)

### `GRID LAYOUT` (`EDGE-gui-grid-layout`)

Executes the `GRID LAYOUT` action according to connected parameters.

Parameters:

- `Action` (id: `action`, type: `select`) (default: `GET CHILD COUNT`; options: `GET CHILD COUNT`, `GET CHILD BY INDEX`, `GET CHILD BY NAME`)
- `Widget` (id: `widget`, type: `object`)
- `ID` (id: `widgetId`, type: `string`)
- `Index` (id: `index`, type: `int`) (default: `0`)
- `Name` (id: `name`, type: `string`)

Data outputs:

- `Count` (id: `count`, type: `int`)
- `Child` (id: `child`, type: `object`)

### `GUI WORLD POSITION` (`EDGE-gui-world-position`)

Executes the `GUI WORLD POSITION` action according to connected parameters.

Parameters:

- `Widget` (id: `widget`, type: `object`)
- `ID` (id: `widgetId`, type: `string`)
- `Perspective` (id: `usePerspective`, type: `toggle`) (default: `false`) - Parallax adjust for perspective mode.
- `Depth` (id: `perspectiveDistance`, type: `float`) (default: `10`; min: `0.001`) - Distance from the camera

Data outputs:

- `Position` (id: `position`, type: `vec2`)
- `Mouse` (id: `mouse`, type: `vec2`)

### `HIDE/SHOW CURSOR` (`EDGE-set-cursor-visible`)

Sets or adjusts `HIDE/SHOW CURSOR` state/configuration on the target.

Parameters:

- `Visible` (id: `visible`, type: `toggle`) (default: `true`)

### `MANAGE INTERFACE` (`EDGE-manage-interface`)

Executes the `MANAGE INTERFACE` action according to connected parameters.

Parameters:

- `Action` (id: `action`, type: `select`) (default: `set`; options: `set`, `add`, `remove`)
- `Interface` (id: `interfaceName`, type: `string`)

### `ON GUI CLICK` (`EDGE-on-gui-click`)

Triggers flow when the `ON GUI CLICK` event happens.

Parameters:

- `State` (id: `state`, type: `select`) (options: `click`, `hold`, `released`, `focus`, `blur`, `input`, `change`, `submit`)
- `ID` (id: `logicName`, type: `string`)

Data outputs:

- `Widget` (id: `widget`, type: `object`)
- `Action` (id: `action`, type: `string`)

### `PROGRESS BAR` (`EDGE-gui-progress-bar`)

Executes the `PROGRESS BAR` action according to connected parameters.

Parameters:

- `Action` (id: `action`, type: `select`) (default: `GET PERCENT`; options: `GET PERCENT`, `SET PERCENT`, `GET FILL END`, `SET MIN`, `SET MAX`)
- `Widget` (id: `widget`, type: `object`)
- `ID` (id: `widgetId`, type: `string`)
- `Percent` (id: `percent`, type: `float`) (default: `1`; min: `0`; max: `1`; step: `0.01`) - Normalized fill amount from 0 to 1.
- `Min` (id: `minValue`, type: `float`) (default: `0`)
- `Max` (id: `maxValue`, type: `float`) (default: `1`)

Data outputs:

- `Percent` (id: `percent`, type: `float`)
- `Fill End` (id: `fillEnd`, type: `vec2`)

### `SET CURSOR` (`EDGE-set-cursor`)

Sets or adjusts `SET CURSOR` state/configuration on the target.

Parameters:

- `Texture` (id: `texture`, type: `string`)

### `SET CURSOR POSITION` (`EDGE-set-mouse-position`)

Sets or adjusts `SET CURSOR POSITION` state/configuration on the target.

Parameters:

- `X` (id: `x`, type: `float`) (default: `0`)
- `Y` (id: `y`, type: `float`) (default: `0`)

### `SET WIDGET ENABLED` (`EDGE-set-widget-enabled`)

Sets or adjusts `SET WIDGET ENABLED` state/configuration on the target.

Parameters:

- `Widget` (id: `widget`, type: `object`)
- `Enabled` (id: `enabled`, type: `toggle`) (default: `true`)

### `SET WIDGET TEXT` (`EDGE-set-widget-text`)

Sets or adjusts `SET WIDGET TEXT` state/configuration on the target.

Parameters:

- `Widget` (id: `widget`, type: `object`)
- `ID` (id: `widgetId`, type: `string`)
- `Text` (id: `text`, type: `string`)

### `SET WIDGET VALUE` (`EDGE-set-widget-value`)

Sets or adjusts `SET WIDGET VALUE` state/configuration on the target.

Parameters:

- `Widget` (id: `widget`, type: `object`)
- `ID` (id: `widgetId`, type: `string`)
- `Value` (id: `valueType`, type: `select`) (default: `Position X`; options: `Position X`, `Position Y`, `Width`, `Height`, `Rotation`, `Scale X`, `Scale Y`, `Opacity`, `Pivot X`, `Pivot Y`, `Text`, `Value`, `Checked`, `Active Tab`, `Active Option`)
- `Value` (id: `value`, type: `any`) (default: `0`)

### `SET WIDGET VISIBLE` (`EDGE-set-widget-visible`)

Sets or adjusts `SET WIDGET VISIBLE` state/configuration on the target.

Parameters:

- `Widget` (id: `widget`, type: `object`)
- `Visible` (id: `visible`, type: `toggle`) (default: `true`)

### `SLIDER` (`EDGE-gui-slider`)

Executes the `SLIDER` action according to connected parameters.

Parameters:

- `Action` (id: `action`, type: `select`) (default: `GET PERCENT`; options: `GET PERCENT`, `SET PERCENT`)
- `Widget` (id: `widget`, type: `object`)
- `ID` (id: `widgetId`, type: `string`)
- `Percent` (id: `percent`, type: `float`) (default: `1`; min: `0`; max: `1`; step: `0.01`) - Normalized slider value from 0 to 1.

Data outputs:

- `Percent` (id: `percent`, type: `float`)

### `SPRITE` (`EDGE-gui-sprite`)

Executes the `SPRITE` action according to connected parameters.

Parameters:

- `Action` (id: `action`, type: `select`) (default: `SET ANIMATION`; options: `SET ANIMATION`, `SET SPRITE`, `FRAME RANGE`, `ANIMATION FPS`, `SET LOOP`, `SPRITE FLIP`, `GET CURRENT FRAME`, `SET FRAME`, `STOP ANIMATION`, `PAUSE / RESUME`)
- `Widget` (id: `widget`, type: `object`)
- `ID` (id: `widgetId`, type: `string`)
- `Sprite` (id: `spritePath`, type: `string`) - Texture path (typically from `textures/`).
- `Animation` (id: `animationName`, type: `string`)
- `Start` (id: `startFrame`, type: `int`) (default: `1`; min: `1`; step: `1`)
- `End` (id: `endFrame`, type: `int`) (default: `1`; min: `1`; step: `1`)
- `FPS` (id: `fps`, type: `float`) (default: `8`; min: `0.1`; step: `0.1`)
- `Loop` (id: `loop`, type: `toggle`) (default: `true`)
- `Flip X` (id: `flipX`, type: `toggle`) (default: `false`)
- `Flip Y` (id: `flipY`, type: `toggle`) (default: `false`)
- `Frame` (id: `frame`, type: `int`) (default: `1`; min: `1`; step: `1`)
- `Mode` (id: `mode`, type: `select`) (default: `Pause`; options: `Pause`, `Resume`)

Data outputs:

- `Start` (id: `startFrame`, type: `int`)
- `End` (id: `endFrame`, type: `int`)
- `FPS` (id: `fps`, type: `float`)
- `Frame` (id: `frame`, type: `int`)

### `SWITCH` (`EDGE-gui-switch`)

Executes the `SWITCH` action according to connected parameters.

Parameters:

- `Action` (id: `action`, type: `select`) (default: `GET VALUE`; options: `GET VALUE`, `SET VALUE`)
- `Widget` (id: `widget`, type: `object`)
- `ID` (id: `widgetId`, type: `string`)
- `Value` (id: `value`, type: `toggle`) (default: `true`)

Data outputs:

- `Value` (id: `value`, type: `boolean`)

## Math

### `ABS` (`EDGE-abs`)

Executes the `ABS` action according to connected parameters.

Parameters:

- `Value` (id: `input`, type: `float`) (default: `0`)

Data outputs:

- `Result` (id: `output`, type: `float`)

### `ADD` (`EDGE-add`)

Executes the `ADD` action according to connected parameters.

Parameters:

- No input parameters.

Data outputs:

- `Result` (id: `output`, type: `float`)

### `CLAMP` (`EDGE-clamp`)

Executes the `CLAMP` action according to connected parameters.

Parameters:

- `Value` (id: `input`, type: `float`) (default: `0`)
- `Min` (id: `min`, type: `float`) (default: `0`)
- `Max` (id: `max`, type: `float`) (default: `1`)

Data outputs:

- `Result` (id: `output`, type: `float`)

### `COMBINE XYZ` (`EDGE-combine-xyz`)

Executes the `COMBINE XYZ` action according to connected parameters.

Parameters:

- `X` (id: `x`, type: `float`) (default: `0`)
- `Y` (id: `y`, type: `float`) (default: `0`)
- `Z` (id: `z`, type: `float`) (default: `0`)

Data outputs:

- `Vector` (id: `vector`, type: `vec3`)

### `COMPARE` (`EDGE-compare`)

Executes the `COMPARE` action according to connected parameters.

Parameters:

- `Value` (id: `a`, type: `object`) (default: `0`)
- `Op` (id: `op`, type: `select`) (default: `==`; options: `==`, `!=`, `>`, `<`, `>=`, `<=`, `interval`)
- `B` (id: `b`, type: `object`) (default: `0`)
- `Min` (id: `minValue`, type: `float`) (default: `0`)
- `Max` (id: `maxValue`, type: `float`) (default: `0`)

Data outputs:

- `Result` (id: `output`, type: `boolean`)

### `COSINE` (`EDGE-cos`)

Executes the `COSINE` action according to connected parameters.

Parameters:

- `Rad` (id: `input`, type: `float`) (default: `0`)

Data outputs:

- `Result` (id: `output`, type: `float`)

### `DIVIDE` (`EDGE-div`)

Executes the `DIVIDE` action according to connected parameters.

Parameters:

- `A` (id: `a`, type: `float`) (default: `0`)
- `B` (id: `b`, type: `float`) (default: `1`)

Data outputs:

- `Result` (id: `output`, type: `float`)

### `DOT PRODUCT` (`EDGE-dot-product`)

Executes the `DOT PRODUCT` action according to connected parameters.

Parameters:

- `A` (id: `a`, type: `vec3`) (default: `{"x":0,"y":0,"z":0}`)
- `B` (id: `b`, type: `vec3`) (default: `{"x":0,"y":0,"z":0}`)

Data outputs:

- `Result` (id: `output`, type: `float`)

### `LERP FLOAT` (`EDGE-lerp-float`)

Executes the `LERP FLOAT` action according to connected parameters.

Parameters:

- `A` (id: `a`, type: `float`) (default: `0`)
- `B` (id: `b`, type: `float`) (default: `1`)
- `Factor` (id: `factor`, type: `float`) (default: `0.5`; min: `0`; max: `1`; step: `0.01`)

Data outputs:

- `Result` (id: `output`, type: `float`)

### `LERP VECTOR` (`EDGE-lerp-vector`)

Executes the `LERP VECTOR` action according to connected parameters.

Parameters:

- `A` (id: `a`, type: `vec3`) (default: `{"x":0,"y":0,"z":0}`)
- `B` (id: `b`, type: `vec3`) (default: `{"x":1,"y":1,"z":1}`)
- `Factor` (id: `factor`, type: `float`) (default: `0.5`; min: `0`; max: `1`; step: `0.01`)

Data outputs:

- `Result` (id: `output`, type: `vec3`)

### `MODULO` (`EDGE-mod`)

Executes the `MODULO` action according to connected parameters.

Parameters:

- `A` (id: `a`, type: `float`) (default: `0`)
- `B` (id: `b`, type: `float`) (default: `1`)

Data outputs:

- `Result` (id: `output`, type: `float`)

### `MULTIPLY` (`EDGE-mul`)

Executes the `MULTIPLY` action according to connected parameters.

Parameters:

- No input parameters.

Data outputs:

- `Result` (id: `output`, type: `float`)

### `NORMALIZE VECTOR` (`EDGE-normalize-vector`)

Executes the `NORMALIZE VECTOR` action according to connected parameters.

Parameters:

- `Vector` (id: `vector`, type: `vec3`) (default: `{"x":0,"y":0,"z":0}`)

Data outputs:

- `Vector` (id: `output`, type: `vec3`)

### `POWER` (`EDGE-pow`)

Executes the `POWER` action according to connected parameters.

Parameters:

- `Base` (id: `a`, type: `float`) (default: `1`)
- `Exp` (id: `b`, type: `float`) (default: `1`)

Data outputs:

- `Result` (id: `output`, type: `float`)

### `RANDOM FLOAT` (`EDGE-random-float`)

Executes the `RANDOM FLOAT` action according to connected parameters.

Parameters:

- `Min` (id: `min`, type: `float`) (default: `0`)
- `Max` (id: `max`, type: `float`) (default: `1`)

Data outputs:

- `Result` (id: `output`, type: `float`)

### `RANDOM INT` (`EDGE-random-int`)

Executes the `RANDOM INT` action according to connected parameters.

Parameters:

- `Min` (id: `min`, type: `int`) (default: `0`; step: `1`)
- `Max` (id: `max`, type: `int`) (default: `10`; step: `1`)

Data outputs:

- `Result` (id: `output`, type: `int`)

### `SEPARATE XYZ` (`EDGE-separate-xyz`)

Executes the `SEPARATE XYZ` action according to connected parameters.

Parameters:

- `Vector` (id: `vector`, type: `vec3`) (default: `{"x":0,"y":0,"z":0}`)

Data outputs:

- `X` (id: `x`, type: `float`)
- `Y` (id: `y`, type: `float`)
- `Z` (id: `z`, type: `float`)

### `SINE` (`EDGE-sin`)

Executes the `SINE` action according to connected parameters.

Parameters:

- `Rad` (id: `input`, type: `float`) (default: `0`)

Data outputs:

- `Result` (id: `output`, type: `float`)

### `SUBTRACT` (`EDGE-sub`)

Executes the `SUBTRACT` action according to connected parameters.

Parameters:

- `A` (id: `a`, type: `float`) (default: `0`)
- `B` (id: `b`, type: `float`) (default: `0`)

Data outputs:

- `Result` (id: `output`, type: `float`)

### `TANGENT` (`EDGE-tan`)

Executes the `TANGENT` action according to connected parameters.

Parameters:

- `Rad` (id: `input`, type: `float`) (default: `0`)

Data outputs:

- `Result` (id: `output`, type: `float`)

### `VECTOR LENGTH` (`EDGE-vector-length`)

Executes the `VECTOR LENGTH` action according to connected parameters.

Parameters:

- `Vector` (id: `vector`, type: `vec3`) (default: `{"x":0,"y":0,"z":0}`)

Data outputs:

- `Length` (id: `output`, type: `float`)

## Array

### `ARRAY CLEAR` (`EDGE-array-clear`)

Executes the `ARRAY CLEAR` action according to connected parameters.

Parameters:

- `Array` (id: `array`, type: `object`)

Data outputs:

- `Array` (id: `arrayOut`, type: `object`)

### `ARRAY CONCAT` (`EDGE-array-concat`)

Executes the `ARRAY CONCAT` action according to connected parameters.

Parameters:

- `A` (id: `a`, type: `object`)
- `B` (id: `b`, type: `object`)

Data outputs:

- `Array` (id: `output`, type: `object`)

### `ARRAY CONTAINS` (`EDGE-array-contains`)

Executes the `ARRAY CONTAINS` action according to connected parameters.

Parameters:

- `Array` (id: `array`, type: `object`)
- `Value` (id: `value`, type: `object`)

Data outputs:

- `Result` (id: `output`, type: `boolean`)

### `ARRAY FILTER` (`EDGE-array-filter`)

Executes the `ARRAY FILTER` action according to connected parameters.

Parameters:

- `Array` (id: `array`, type: `object`)
- `Mode` (id: `mode`, type: `select`) (default: `==`; options: `==`, `!=`, `>`, `<`, `>=`, `<=`, `Contains`)
- `Value` (id: `value`, type: `object`)

Data outputs:

- `Array` (id: `output`, type: `object`)

### `ARRAY GET` (`EDGE-array-get`)

Executes the `ARRAY GET` action according to connected parameters.

Parameters:

- `Array` (id: `array`, type: `object`)
- `Index` (id: `index`, type: `int`) (default: `0`; step: `1`)

Data outputs:

- `Item` (id: `output`, type: `object`)

### `ARRAY INDEX OF` (`EDGE-array-index-of`)

Executes the `ARRAY INDEX OF` action according to connected parameters.

Parameters:

- `Array` (id: `array`, type: `object`)
- `Value` (id: `value`, type: `object`)

Data outputs:

- `Index` (id: `output`, type: `int`)

### `ARRAY INSERT` (`EDGE-array-insert`)

Executes the `ARRAY INSERT` action according to connected parameters.

Parameters:

- `Array` (id: `array`, type: `object`)
- `Index` (id: `index`, type: `int`) (default: `0`; step: `1`)
- `Value` (id: `value`, type: `object`)

Data outputs:

- `Array` (id: `arrayOut`, type: `object`)
- `Length` (id: `length`, type: `int`)

### `ARRAY LENGTH` (`EDGE-array-length`)

Executes the `ARRAY LENGTH` action according to connected parameters.

Parameters:

- `Array` (id: `array`, type: `object`)

Data outputs:

- `Length` (id: `output`, type: `int`)

### `ARRAY MAP` (`EDGE-array-map`)

Executes the `ARRAY MAP` action according to connected parameters.

Parameters:

- `Array` (id: `array`, type: `object`)
- `Mode` (id: `mode`, type: `select`) (default: `Identity`; options: `Identity`, `To String`, `To Int`, `To Float`, `Uppercase`, `Lowercase`, `Negate Number`, `Not Boolean`, `Add`, `Subtract`, `Multiply`, `Divide`)
- `Value` (id: `value`, type: `object`)

Data outputs:

- `Array` (id: `output`, type: `object`)

### `ARRAY POP` (`EDGE-array-pop`)

Executes the `ARRAY POP` action according to connected parameters.

Parameters:

- `Array` (id: `array`, type: `object`)

Data outputs:

- `Array` (id: `arrayOut`, type: `object`)
- `Item` (id: `item`, type: `object`)
- `Length` (id: `length`, type: `int`)

### `ARRAY PUSH` (`EDGE-array-push`)

Executes the `ARRAY PUSH` action according to connected parameters.

Parameters:

- `Array` (id: `array`, type: `object`)
- `Value` (id: `value`, type: `object`)

Data outputs:

- `Array` (id: `arrayOut`, type: `object`)
- `Length` (id: `length`, type: `int`)

### `ARRAY REMOVE AT` (`EDGE-array-remove-at`)

Executes the `ARRAY REMOVE AT` action according to connected parameters.

Parameters:

- `Array` (id: `array`, type: `object`)
- `Index` (id: `index`, type: `int`) (default: `0`; step: `1`)

Data outputs:

- `Array` (id: `arrayOut`, type: `object`)
- `Item` (id: `item`, type: `object`)
- `Length` (id: `length`, type: `int`)
- `Success` (id: `success`, type: `boolean`)

### `ARRAY REVERSE` (`EDGE-array-reverse`)

Executes the `ARRAY REVERSE` action according to connected parameters.

Parameters:

- `Array` (id: `array`, type: `object`)

Data outputs:

- `Array` (id: `output`, type: `object`)

### `ARRAY SET` (`EDGE-array-set`)

Executes the `ARRAY SET` action according to connected parameters.

Parameters:

- `Array` (id: `array`, type: `object`)
- `Index` (id: `index`, type: `int`) (default: `0`; step: `1`)
- `Value` (id: `value`, type: `object`)

Data outputs:

- `Array` (id: `arrayOut`, type: `object`)

### `ARRAY SHUFFLE` (`EDGE-array-shuffle`)

Executes the `ARRAY SHUFFLE` action according to connected parameters.

Parameters:

- `Array` (id: `array`, type: `object`)

Data outputs:

- `Array` (id: `output`, type: `object`)

### `ARRAY SLICE` (`EDGE-array-slice`)

Executes the `ARRAY SLICE` action according to connected parameters.

Parameters:

- `Array` (id: `array`, type: `object`)
- `Start` (id: `start`, type: `int`) (default: `0`; step: `1`)
- `End` (id: `end`, type: `int`) (default: `0`; step: `1`)

Data outputs:

- `Array` (id: `output`, type: `object`)

### `ARRAY SORT` (`EDGE-array-sort`)

Executes the `ARRAY SORT` action according to connected parameters.

Parameters:

- `Array` (id: `array`, type: `object`)
- `Order` (id: `mode`, type: `select`) (default: `Asc`; options: `Asc`, `Desc`)
- `Type` (id: `valueType`, type: `select`) (default: `Auto`; options: `Auto`, `Number`, `String`)

Data outputs:

- `Array` (id: `output`, type: `object`)

### `ARRAY UNIQUE` (`EDGE-array-unique`)

Executes the `ARRAY UNIQUE` action according to connected parameters.

Parameters:

- `Array` (id: `array`, type: `object`)

Data outputs:

- `Array` (id: `output`, type: `object`)

### `FOR EACH` (`EDGE-for-each`)

Executes the `FOR EACH` action according to connected parameters.

Parameters:

- `List` (id: `list`, type: `object`)
- `Use Range` (id: `useRange`, type: `toggle`) (default: `false`)
- `Start` (id: `start`, type: `int`) (default: `0`)
- `End` (id: `end`, type: `int`) (default: `0`)
- `Step` (id: `step`, type: `int`) (default: `1`)

Data outputs:

- `Item` (id: `item`, type: `object`)
- `Index` (id: `index`, type: `int`)

### `GET DATABASE` (`EDGE-get-database`)

Reads `GET DATABASE` data/state and returns values through data outputs.

Parameters:

- `Path` (id: `path`, type: `database`) - Database path relative to project root.

Data outputs:

- `Array` (id: `output`, type: `object`)

## Dictionary

### `DICT CLEAR` (`EDGE-dict-clear`)

Executes the `DICT CLEAR` action according to connected parameters.

Parameters:

- `Dict` (id: `dict`, type: `object`)

Data outputs:

- `Dict` (id: `dictOut`, type: `object`)

### `DICT FIND BY KEY` (`EDGE-dict-get`)

Reads one value from a dictionary/object using the key name. If the key does not exist, the `Default` input is returned.

Parameters:

- `Dict` (id: `dict`, type: `object`)
- `Key` (id: `key`, type: `string`) (default: ``)
- `Default` (id: `defaultValue`, type: `object`)

Data outputs:

- `Value` (id: `output`, type: `object`)

### `DICT HAS KEY` (`EDGE-dict-has-key`)

Executes the `DICT HAS KEY` action according to connected parameters.

Parameters:

- `Dict` (id: `dict`, type: `object`)
- `Key` (id: `key`, type: `string`) (default: ``)

Data outputs:

- `Result` (id: `output`, type: `boolean`)

### `DICT KEYS` (`EDGE-dict-keys`)

Executes the `DICT KEYS` action according to connected parameters.

Parameters:

- `Dict` (id: `dict`, type: `object`)

Data outputs:

- `Keys` (id: `output`, type: `object`)

### `DICT LENGTH` (`EDGE-dict-length`)

Executes the `DICT LENGTH` action according to connected parameters.

Parameters:

- `Dict` (id: `dict`, type: `object`)

Data outputs:

- `Length` (id: `output`, type: `int`)

### `DICT REMOVE` (`EDGE-dict-remove`)

Executes the `DICT REMOVE` action according to connected parameters.

Parameters:

- `Dict` (id: `dict`, type: `object`)
- `Key` (id: `key`, type: `string`) (default: ``)

Data outputs:

- `Dict` (id: `dictOut`, type: `object`)
- `Value` (id: `value`, type: `object`)
- `Success` (id: `success`, type: `boolean`)

### `DICT SET BY KEY` (`EDGE-dict-set`)

Creates or updates one field in a dictionary/object using the key name, then outputs the updated dictionary.

Parameters:

- `Dict` (id: `dict`, type: `object`)
- `Key` (id: `key`, type: `string`) (default: ``)
- `Value` (id: `value`, type: `object`)

Data outputs:

- `Dict` (id: `dictOut`, type: `object`)
- `Value` (id: `valueOut`, type: `object`)

### `DICT VALUES` (`EDGE-dict-values`)

Executes the `DICT VALUES` action according to connected parameters.

Parameters:

- `Dict` (id: `dict`, type: `object`)

Data outputs:

- `Values` (id: `output`, type: `object`)

## Utils

### `BOOLEAN` (`EDGE-const-boolean`)

Executes the `BOOLEAN` action according to connected parameters.

Parameters:

- `Value` (id: `value`, type: `boolean`) (default: `false`)

Data outputs:

- `Value` (id: `output`, type: `boolean`)

### `FLOAT` (`EDGE-const-float`)

Executes the `FLOAT` action according to connected parameters.

Parameters:

- `Value` (id: `value`, type: `float`) (default: `0`)

Data outputs:

- `Value` (id: `output`, type: `float`)

### `FRAME` (`EDGE-frame`)

Executes the `FRAME` action according to connected parameters.

Parameters:

- No input parameters.

### `INT` (`EDGE-const-int`)

Executes the `INT` action according to connected parameters.

Parameters:

- `Value` (id: `value`, type: `int`) (default: `0`)

Data outputs:

- `Value` (id: `output`, type: `int`)

### `PRINT` (`EDGE-print`)

Executes the `PRINT` action according to connected parameters.

Parameters:

- `Message` (id: `value`, type: `any`) (default: ``) - The data to log to the debug console

Data outputs:

- `Value` (id: `output`, type: `object`)

### `REROUTE` (`EDGE-reroute`)

Executes the `REROUTE` action according to connected parameters.

Parameters:

- `in` (id: `in`, type: `any`)

Data outputs:

- `out` (id: `out`, type: `any`)

### `STRING` (`EDGE-const-string`)

Executes the `STRING` action according to connected parameters.

Parameters:

- `Value` (id: `value`, type: `string`) (default: ``)

Data outputs:

- `Value` (id: `output`, type: `string`)

### `TO FLOAT` (`EDGE-to-float`)

Executes the `TO FLOAT` action according to connected parameters.

Parameters:

- `Value` (id: `value`, type: `any`) (default: `0`)

Data outputs:

- `Value` (id: `output`, type: `float`)

### `TO INT` (`EDGE-to-int`)

Executes the `TO INT` action according to connected parameters.

Parameters:

- `Value` (id: `value`, type: `any`) (default: `0`)

Data outputs:

- `Value` (id: `output`, type: `int`)

### `TO STRING` (`EDGE-to-string`)

Executes the `TO STRING` action according to connected parameters.

Parameters:

- `Value` (id: `value`, type: `any`) (default: ``)

Data outputs:

- `Value` (id: `output`, type: `string`)

### `TYPE` (`EDGE-type`)

Executes the `TYPE` action according to connected parameters.

Parameters:

- `Value` (id: `value`, type: `any`) - Value to inspect

Data outputs:

- `Type` (id: `output`, type: `string`)

### `VECTOR2` (`EDGE-const-vector2`)

Executes the `VECTOR2` action according to connected parameters.

Parameters:

- `Value` (id: `value`, type: `vec2`) (default: `{"x":0,"y":0}`)

Data outputs:

- `Value` (id: `output`, type: `vec2`)

### `VECTOR3` (`EDGE-const-vector3`)

Executes the `VECTOR3` action according to connected parameters.

Parameters:

- `Value` (id: `value`, type: `vec3`) (default: `{"x":0,"y":0,"z":0}`)

Data outputs:

- `Value` (id: `output`, type: `vec3`)

## See Also

- [Engine: Prefabs](../engine/prefabs.md)
- [Engine: Materials](../engine/materials.md)
