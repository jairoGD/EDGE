# Physics and Collision Nodes

This page covers object and scene control nodes, including nodes commonly used with physics and collision (Object and Scene).

Total on this page: **44** nodes.

## Object

### `2D LOOK AT` (`EDGE-face-target`)

Executes the `2D LOOK AT` action according to connected parameters.

Parameters:

- `Object` (id: `target`, type: `object`) - Object that should face the target on the horizontal plane.
- `At Object` (id: `atObject`, type: `object`) - Optional target object. Uses Position when empty.
- `Position` (id: `position`, type: `vec3`) (default: `{"x":0,"y":0,"z":0}`)
- `Influence` (id: `influence`, type: `float`) (default: `1`; min: `0`; max: `1`; step: `0.01`)
- `Turn Speed` (id: `turnSpeed`, type: `float`) (default: `0`; min: `0`; step: `1`) - Degrees per second. 0 turns instantly.
- `Front` (id: `front`, type: `select`) (default: `-Z Axis`; options: `+X Axis`, `-X Axis`, `+Z Axis`, `-Z Axis`)

### `CHECK TAG` (`EDGE-check-tag`)

Executes the `CHECK TAG` action according to connected parameters.

Parameters:

- `Object` (id: `target`, type: `object`) - Object to test. Uses the logic owner when empty.
- `Tag` (id: `tag`, type: `string`)

Data outputs:

- `Has Tag` (id: `output`, type: `boolean`)
- `Object` (id: `object`, type: `object`)

### `CLEAR PARENT` (`EDGE-clear-parent`)

Executes the `CLEAR PARENT` action according to connected parameters.

Parameters:

- `Object` (id: `target`, type: `object`)
- `Keep World` (id: `keepWorld`, type: `toggle`) (default: `true`)

### `DESTROY OBJECT` (`EDGE-destroy-object`)

Executes the `DESTROY OBJECT` action according to connected parameters.

Parameters:

- `Object` (id: `target`, type: `object`)
- `Include Children` (id: `includeChildren`, type: `toggle`) (default: `true`)

### `GET ANGLE BY` (`EDGE-get-angle-by`)

Reads `GET ANGLE BY` data/state and returns values through data outputs.

Parameters:

- `Reference` (id: `reference`, type: `object`) - Reference object that defines the forward/right basis, like Relative By in Character Controller.
- `Compare` (id: `target`, type: `object`) - Object whose angle will be measured relative to the reference.
- `Front` (id: `front`, type: `select`) (default: `-Z Axis`; options: `+X Axis`, `-X Axis`, `+Y Axis`, `-Y Axis`, `+Z Axis`, `-Z Axis`)
- `Up` (id: `up`, type: `select`) (default: `+Y Axis`; options: `+X Axis`, `-X Axis`, `+Y Axis`, `-Y Axis`, `+Z Axis`, `-Z Axis`)

Data outputs:

- `Angle` (id: `output`, type: `float`) - Relative horizontal angle in degrees from 0 to 360.

### `GET BONE` (`EDGE-get-bone`)

Reads `GET BONE` data/state and returns values through data outputs.

Parameters:

- `Object` (id: `target`, type: `object`) - Object that owns the skeleton. Uses the logic owner when empty.
- `Bone` (id: `boneName`, type: `string`)

Data outputs:

- `Bone` (id: `output`, type: `object`)

### `GET CHILD` (`EDGE-get-child`)

Reads `GET CHILD` data/state and returns values through data outputs.

Parameters:

- `Object` (id: `target`, type: `object`) - Object whose first child will be returned. Uses the logic owner when empty.

Data outputs:

- `Child` (id: `output`, type: `object`)

### `GET CHILD BY INDEX` (`EDGE-get-child-at`)

Reads `GET CHILD BY INDEX` data/state and returns values through data outputs.

Parameters:

- `Object` (id: `target`, type: `object`) - Object whose child at the given index will be returned. Uses the logic owner when empty.
- `Index` (id: `index`, type: `int`) (default: `0`; min: `0`; step: `1`)

Data outputs:

- `Child` (id: `output`, type: `object`)

### `GET CHILD COUNT` (`EDGE-get-child-count`)

Reads `GET CHILD COUNT` data/state and returns values through data outputs.

Parameters:

- `Object` (id: `target`, type: `object`) - Object whose direct children will be counted. Uses the logic owner when empty.

Data outputs:

- `Count` (id: `output`, type: `int`)

### `GET CHILD LIST` (`EDGE-get-child-list`)

Reads `GET CHILD LIST` data/state and returns values through data outputs.

Parameters:

- `Object` (id: `target`, type: `object`) - Object whose children will be returned. Uses the logic owner when empty.

Data outputs:

- `Children` (id: `output`, type: `object`)

### `GET COLOR` (`EDGE-get-color`)

Reads `GET COLOR` data/state and returns values through data outputs.

Parameters:

- `Object` (id: `target`, type: `object`) - Object whose material slot base color will be read.
- `Slot` (id: `slotIndex`, type: `int`) (default: `0`; min: `0`; step: `1`)

Data outputs:

- `Color` (id: `color`, type: `vec3`)

### `GET DISTANCE` (`EDGE-get-distance`)

Reads `GET DISTANCE` data/state and returns values through data outputs.

Parameters:

- `A` (id: `a`, type: `object`) - First object. Uses the logic owner when empty.
- `B` (id: `b`, type: `object`) - Second object. Uses the logic owner when empty.
- `2D` (id: `is2D`, type: `toggle`) (default: `false`) - Ignore height and measure only the horizontal distance between the objects.

Data outputs:

- `Distance` (id: `output`, type: `float`)

### `GET NAME` (`EDGE-get-name`)

Reads `GET NAME` data/state and returns values through data outputs.

Parameters:

- `Object` (id: `target`, type: `object`) - Object whose name will be returned. Uses the logic owner when empty.

Data outputs:

- `Name` (id: `output`, type: `string`)

### `GET OWNER` (`EDGE-get-owner`)

Reads `GET OWNER` data/state and returns values through data outputs.

Parameters:

- No input parameters.

Data outputs:

- `Owner` (id: `owner`, type: `object`)

### `GET PARENT` (`EDGE-get-parent`)

Reads `GET PARENT` data/state and returns values through data outputs.

Parameters:

- `Object` (id: `child`, type: `object`) - Object used to resolve its parent in the scene hierarchy

Data outputs:

- `Parent Object` (id: `output`, type: `object`)

### `GET VECTOR 3 VALUE` (`EDGE-get-value`)

Reads `GET VECTOR 3 VALUE` data/state and returns values through data outputs.
The Axis menu returns the full vector (`XYZ`) or one component as a float (`X`, `Y`, `Z`).

Parameters:

- `Value Type` (id: `valueType`, type: `select`) (default: `World Position`; options: `Color`, `World Torque`, `World Velocity`, `Local Torque`, `Local Velocity`, `Scale`, `Local Transform`, `Local Orientation`, `Local Angle`, `Local Position`, `World Transform`, `World Orientation`, `Global Angle`, `World Position`, `Get Dimensions`)
- `Object` (id: `target`, type: `object`)
- `Axis` (id: `axisMode`, type: `select`) (default: `XYZ`; options: `XYZ`, `X`, `Y`, `Z`)

Data outputs:

- `Value` (id: `value`, type: `vec3`) when Axis is `XYZ`
- `Value` (id: `singleValue`, type: `float`) when Axis is `X`, `Y`, or `Z`

### `GET VISIBILITY` (`EDGE-get-visibility`)

Reads `GET VISIBILITY` data/state and returns values through data outputs.

Parameters:

- `Object` (id: `target`, type: `object`) - Object whose visibility will be returned. Uses the logic owner when empty.

Data outputs:

- `Visible` (id: `output`, type: `boolean`)

### `IS VALID` (`EDGE-is-valid`)

Executes the `IS VALID` action according to connected parameters.

Parameters:

- `Object` (id: `target`, type: `object`) - Returns true when the object still exists in the current runtime scene.

Data outputs:

- `Valid` (id: `output`, type: `boolean`)

### `LOOK AT` (`EDGE-look-at`)

Executes the `LOOK AT` action according to connected parameters.

Parameters:

- `Object` (id: `target`, type: `object`)
- `At Object` (id: `atObject`, type: `object`)
- `Position` (id: `position`, type: `vec3`) (default: `{"x":0,"y":0,"z":0}`)
- `Influence` (id: `weight`, type: `float`) (default: `1`; min: `0`; max: `1`; step: `0.01`) - Blend between current/base pose (0) and full look-at (1).
- `Turn Speed` (id: `turnSpeed`, type: `float`) (default: `0`; min: `0`; step: `1`) - Degrees per second. 0 turns instantly.
- `Rot Axis` (id: `rotAxis`, type: `select`) (default: `All Axis`; options: `All Axis`, `X Axis`, `Y Axis`, `Z Axis`)
- `Front` (id: `front`, type: `select`) (default: `-Z Axis`; options: `+X Axis`, `-X Axis`, `+Y Axis`, `-Y Axis`, `+Z Axis`, `-Z Axis`)

### `REPLACE MESH` (`EDGE-replace-mesh`)

Executes the `REPLACE MESH` action according to connected parameters.

Parameters:

- `Object` (id: `target`, type: `object`) - Scene object that receives the replacement (target .model is read from object meshPath)
- `Mesh` (id: `targetMesh`, type: `string`)
- `Src .model` (id: `srcModel`, type: `model`)
- `Src Mesh` (id: `srcMesh`, type: `string`)

Data outputs:

- `Success` (id: `success`, type: `boolean`)
- `Mesh` (id: `output`, type: `object`)

### `SET ACTIVE` (`EDGE-set-active`)

Sets or adjusts `SET ACTIVE` state/configuration on the target.

Parameters:

- `Object` (id: `target`, type: `object`)
- `Active` (id: `active`, type: `toggle`) (default: `true`)
- `Include Children` (id: `includeChildren`, type: `toggle`) (default: `false`)

### `SET COLOR` (`EDGE-set-color`)

Sets or adjusts `SET COLOR` state/configuration on the target.

Parameters:

- `Object` (id: `target`, type: `object`) - Object whose material slot base color will be updated.
- `Slot` (id: `slotIndex`, type: `int`) (default: `0`; min: `0`; step: `1`)
- `Color` (id: `color`, type: `vec3`) (default: `{"x":1,"y":1,"z":1}`)
- `Influence` (id: `influence`, type: `float`) (default: `1`; min: `0`; max: `1`; step: `0.01`)

### `SET COLLISION GROUP` (`EDGE-set-collision-group`)

Enable or disable one of the object's 16 collision group layers while the game runs. An empty Object input uses the logic owner.

Parameters:

- `Object` (id: `target`, type: `object`)
- `Layer` (id: `layer`, type: `int`) (default: `0`; min: `0`; max: `15`)
- `Enabled` (id: `enabled`, type: `toggle`) (default: `true`)

### `SET COLLISION MASK` (`EDGE-set-collision-mask`)

Enable or disable one of the object's 16 collision mask layers while the game runs. An empty Object input uses the logic owner.

Parameters:

- `Object` (id: `target`, type: `object`)
- `Layer` (id: `layer`, type: `int`) (default: `0`; min: `0`; max: `15`)
- `Enabled` (id: `enabled`, type: `toggle`) (default: `true`)

### `SET DYNAMICS (PHYSICS)` (`EDGE-set-dynamics`)

Sets or adjusts `SET DYNAMICS (PHYSICS)` state/configuration on the target.

Parameters:

- `Object` (id: `target`, type: `object`)
- `Suspend` (id: `suspend`, type: `toggle`) (default: `false`)
- `Ghost` (id: `ghost`, type: `toggle`) (default: `false`)

### `SET MATERIAL` (`EDGE-set-material`)

Sets or adjusts `SET MATERIAL` state/configuration on the target.

Parameters:

- `Object` (id: `target`, type: `object`) - Object that owns the material slot.
- `Slot` (id: `slotIndex`, type: `int`) (default: `0`; min: `0`; step: `1`) - Material slot index to replace.
- `Material` (id: `materialPath`, type: `material`)

### `SET PARENT` (`EDGE-set-parent`)

Sets or adjusts `SET PARENT` state/configuration on the target.

Parameters:

- `Object` (id: `target`, type: `object`)
- `Parent` (id: `parent`, type: `object`)
- `Keep World` (id: `keepWorld`, type: `toggle`) (default: `true`)

### `SET VECTOR 3 VALUE` (`EDGE-set-value`)

Sets or adjusts `SET VECTOR 3 VALUE` state/configuration on the target.
The Axis menu accepts a full vector (`XYZ`) or a float for one component (`X`, `Y`, `Z`), preserving the other two. Use `Local Position`, `Local Angle` (degrees), or `Scale` for transforms, and `World Velocity` or `Local Velocity` for movement. For kinematic characters, execute velocity changes each frame while movement is wanted.

Parameters:

- `Value Type` (id: `valueType`, type: `select`) (default: `World Position`; options: `Color`, `World Torque`, `World Velocity`, `Local Torque`, `Local Velocity`, `Scale`, `Local Transform`, `Local Orientation`, `Local Angle`, `Local Position`, `World Transform`, `World Orientation`, `Global Angle`, `World Position`)
- `Object` (id: `target`, type: `object`)
- `Axis` (id: `axisMode`, type: `select`) (default: `XYZ`; options: `XYZ`, `X`, `Y`, `Z`)
- `Value` (id: `value`, type: `vec3`) when Axis is `XYZ` (default: `{"x":0,"y":0,"z":0}`)
- `Value` (id: `singleValue`, type: `float`) when Axis is `X`, `Y`, or `Z` (default: `0`)
- `Influence` (id: `influence`, type: `float`) (default: `1`; min: `0`; max: `1`; step: `0.01`) - Blend between current value (0) and target value (1).

### `SET VISIBILITY` (`EDGE-set-visibility`)

Sets or adjusts `SET VISIBILITY` state/configuration on the target.

Parameters:

- `Object` (id: `target`, type: `object`)
- `Visible` (id: `visible`, type: `toggle`) (default: `true`)
- `Include Children` (id: `includeChildren`, type: `toggle`) (default: `false`)

### `SPAWN PREFAB` (`EDGE-add-objects`)

Executes the `SPAWN PREFAB` action according to connected parameters.

Parameters:

- `Prefab` (id: `prefabPath`, type: `prefab`) - Prefab asset to spawn from the project prefabs folder
- `At Object` (id: `atObject`, type: `object`) - Optional object or object name. If set, the prefab spawns at this object position
- `Local` (id: `local`, type: `boolean`) (default: `false`) - When enabled, the spawned prefab inherits the world rotation of At Object
- `Offset Adjust` (id: `offsetAdjust`, type: `vec3`) (default: `{"x":0,"y":0,"z":0}`) - Offset added after the spawn base position is resolved
- `Position` (id: `position`, type: `vec3`) (default: `{"x":0,"y":0,"z":0}`) - Fallback world position used when At Object is empty
- `Life Time (ms)` (id: `lifeTime`, type: `float`) (default: `0`; min: `0`; step: `1`) - If above 0, the spawned prefab is removed after this many milliseconds

Data outputs:

- `Spawned Object` (id: `addedObject`, type: `object`) - Primary root object created from the prefab

## Scene

### `GET ACTIVE CAMERA` (`EDGE-get-active-camera`)

Reads `GET ACTIVE CAMERA` data/state and returns values through data outputs.

Parameters:

- No input parameters.

Data outputs:

- `Camera` (id: `output`, type: `object`)

### `GET AXIS VECTOR` (`EDGE-get-axis-vector`)

Reads `GET AXIS VECTOR` data/state and returns values through data outputs.

Parameters:

- `Axis` (id: `axis`, type: `select`) (default: `+X Axis`; options: `+X Axis`, `-X Axis`, `+Y Axis`, `-Y Axis`, `+Z Axis`, `-Z Axis`)
- `Object` (id: `target`, type: `object`) - Optional object. When set, returns the axis in world space for that object.

Data outputs:

- `Vector` (id: `vector`, type: `vec3`)

### `GET CURRENT SCENE` (`EDGE-get-current-scene`)

Reads `GET CURRENT SCENE` data/state and returns values through data outputs.

Parameters:

- No input parameters.

Data outputs:

- `Scene` (id: `scenePath`, type: `scene`)

### `GET FIRST OBJECT BY TAG` (`EDGE-get-object-by-tag`)

Reads `GET FIRST OBJECT BY TAG` data/state and returns values through data outputs.

Parameters:

- `Tag` (id: `tag`, type: `string`)

Data outputs:

- `Object` (id: `output`, type: `object`)

### `GET OBJECT` (`EDGE-get-object`)

Reads `GET OBJECT` data/state and returns values through data outputs.

Parameters:

- `Name` (id: `objName`, type: `string`)

Data outputs:

- `Object` (id: `output`, type: `object`)

### `GET OBJECTS` (`EDGE-get-objects`)

Reads `GET OBJECTS` data/state and returns values through data outputs.

Parameters:

- No input parameters.

Data outputs:

- `Objects` (id: `output`, type: `object`)

### `GET OBJECTS BY TAG` (`EDGE-get-objects-by-tag`)

Reads `GET OBJECTS BY TAG` data/state and returns values through data outputs.

Parameters:

- `Tag` (id: `tag`, type: `string`)

Data outputs:

- `Objects` (id: `output`, type: `object`)

### `GET SCREEN POSITION` (`EDGE-get-screen-position`)

Reads `GET SCREEN POSITION` data/state and returns values through data outputs.

Parameters:

- `Object` (id: `target`, type: `object`)

Data outputs:

- `X` (id: `x`, type: `float`)
- `Y` (id: `y`, type: `float`)

### `GET NORMALIZED SCREEN POSITION` (`EDGE-get-normalized-screen-position`)

Returns the object's current canvas position as normalized floats. `(0, 0)` is the top-left corner and `(1, 1)` is the bottom-right. Values outside `0..1` are possible off-screen. The projection is read from the active camera each time the node is evaluated.

Parameters:

- `Object` (id: `target`, type: `object`)

Data outputs:

- `X` (id: `x`, type: `float`)
- `Y` (id: `y`, type: `float`)

### `SET NORMALIZED SCREEN POSITION` (`EDGE-set-normalized-screen-position`)

Moves an object to normalized canvas coordinates while keeping its current camera depth. `(0.5, 0.5)` is the center. The active camera projection is used on each execution, including after a viewport resize. Execute the node again on resize or each frame to keep an object pinned to a screen location.

Parameters:

- `Object` (id: `target`, type: `object`)
- `X` (id: `x`, type: `float`, default: `0.5`)
- `Y` (id: `y`, type: `float`, default: `0.5`)

Execution input and output: `execIn` → `execOut`.

### `MOTION SENSOR` (`EDGE-motion-sensor`)

Executes the `MOTION SENSOR` action according to connected parameters.

Parameters:

- `Object` (id: `target`, type: `object`)
- `Any` (id: `dirAny`, type: `toggle`) (default: `true`)
- `+X` (id: `dirPosX`, type: `toggle`) (default: `false`)
- `-X` (id: `dirNegX`, type: `toggle`) (default: `false`)
- `+Y` (id: `dirPosY`, type: `toggle`) (default: `false`)
- `-Y` (id: `dirNegY`, type: `toggle`) (default: `false`)
- `+Z` (id: `dirPosZ`, type: `toggle`) (default: `false`)
- `-Z` (id: `dirNegZ`, type: `toggle`) (default: `false`)
- `Threshold` (id: `threshold`, type: `float`) (default: `0.1`; min: `0`)

Data outputs:

- `Moving` (id: `moving`, type: `boolean`)

### `ON SCREEN` (`EDGE-on-screen`)

Triggers flow when the `ON SCREEN` event happens.

Parameters:

- `Object` (id: `target`, type: `object`)
- `Check` (id: `checkType`, type: `select`) (default: `Point/Axis`; options: `Point/Axis`, `Mesh`)
- `Mode` (id: `mode`, type: `select`) (default: `Visible Only`; options: `X-ray`, `Visible Only`)

Data outputs:

- `Visible` (id: `output`, type: `boolean`)

### `RAYCAST` (`EDGE-raycast`)

Executes the `RAYCAST` action according to connected parameters.

Parameters:

- `Origin` (id: `target`, type: `object`) - The object where the search starts
- `Direction` (id: `direction`, type: `vec3`) (default: `{"x":0,"y":0,"z":1}`) - The local direction of the search
- `Distance` (id: `distance`, type: `float`) (default: `10`) - How far the search reaches
- `Filter Tag` (id: `tag`, type: `string`) - Only hit objects with this tag
- `Shape` (id: `shape`, type: `select`) (default: `Line`; options: `Line`, `Cone`, `Disk`) - Volume type: Ray, 3D Cone, or 2D Radar
- `Angle` (id: `angle`, type: `float`) (default: `45`; min: `0`; max: `180`) - Half-angle for Cone/Disk search (0-180)
- `Show Debug` (id: `showDebug`, type: `toggle`) (default: `false`) - Visualize the search area in the viewport
- `X Ray` (id: `xRay`, type: `toggle`) (default: `false`) - Continue search after first hit (returns all)

Data outputs:

- `Hit` (id: `hit`, type: `boolean`) - True if something was detected
- `Hit Object` (id: `hitObject`, type: `object`) - The first object detected
- `Hit Point` (id: `hitPoint`, type: `vec3`) - World position of the detection

### `RELOAD SCENE` (`EDGE-reload-scene`)

Executes the `RELOAD SCENE` action according to connected parameters.

Parameters:

- No input parameters.

### `SET BACKGROUND` (`EDGE-set-background`)

Changes the current scene's 3D View Background when the input pulse arrives. Choose a mode to show its controls.

| Mode | Controls |
| --- | --- |
| Solid Color | Pick a color or link a color value. |
| Gradient | Set the top and bottom colors, choose Dynamic (screen-space) or Fixed (world-space), and set Transition Hardness from 0 to 1. |
| Panoramic Texture | Pick or link an equirectangular image or video from the project. |
| Texture | Pick or link a flat image or video and choose Expand or Repeat. |
| Clear Textures | Clear both saved media paths while keeping the current mode. |

Leave **Texture / Video** empty to clear the media for the selected mode. The output pulse continues after the settings are applied. Images and videos may still be loading at that point. If the scene sky overrides the background, the new settings become visible when the override is disabled.

### `SET CAMERA` (`EDGE-set-camera`)

Sets or adjusts `SET CAMERA` state/configuration on the target.

Parameters:

- `Camera` (id: `target`, type: `object`) - Camera object that becomes the active game view camera.

### `SET SCENE` (`EDGE-set-scene`)

Sets or adjusts `SET SCENE` state/configuration on the target.

Parameters:

- `Scene` (id: `scenePath`, type: `scene`) - Scene asset inside the project scenes folder.

## See Also

- [Engine: Physics](../engine/physics.md)
