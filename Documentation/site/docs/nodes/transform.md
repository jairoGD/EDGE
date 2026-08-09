# Transform and Movement Nodes

This page covers movement and character control nodes (Transform and Character).

Total on this page: **15** nodes.

## Transform

### `APPLY FORCE` (`EDGE-add-force`)

Executes the `APPLY FORCE` action according to connected parameters.

Parameters:

- `Object` (id: `targetName`, type: `object`) - The physics object to push continuously.
- `Force` (id: `force`, type: `vec3`) - Continuous force vector
- `Local` (id: `isLocal`, type: `toggle`) - If true, force direction is relative to object rotation

### `APPLY IMPULSE` (`EDGE-apply-impulse`)

Executes the `APPLY IMPULSE` action according to connected parameters.

Parameters:

- `Object` (id: `targetName`, type: `object`) - The physics object to push
- `Impulse` (id: `impulse`, type: `vec3`) - Instant force vector
- `Local` (id: `isLocal`, type: `toggle`) - If true, impulse direction is relative to object rotation

### `APPLY ROTATION` (`EDGE-rotate`)

Executes the `APPLY ROTATION` action according to connected parameters.

Parameters:

- `Object` (id: `targetName`, type: `object`) - The object to rotate
- `Rotation` (id: `vec3`, type: `vec3`) - Rotation vector to apply
- `Local` (id: `isGlobal`, type: `toggle`) (default: `true`) - If true, rotation is relative to the object rotation

### `MOVE TO` (`EDGE-move-to`)

Executes the `MOVE TO` action according to connected parameters.

Parameters:

- `Object` (id: `target`, type: `object`) - Object that should move to the target location
- `Target Location` (id: `location`, type: `vec3`) (default: `{"x":0,"y":0,"z":0}`)
- `Move as Dynamic` (id: `moveAsDynamic`, type: `toggle`) (default: `false`) - Use linear velocity if the object has a rigid body
- `Speed` (id: `speed`, type: `float`) (default: `1`; min: `0.001`)
- `Stop At Dist.` (id: `stopDistance`, type: `float`) (default: `0.5`; min: `0`)

### `SET ANGULAR VELOCITY` (`EDGE-set-angular-velocity`)

Sets or adjusts `SET ANGULAR VELOCITY` state/configuration on the target.

Parameters:

- `Object` (id: `targetName`, type: `object`) - The physics object to rotate
- `Velocity` (id: `velocity`, type: `vec3`) - Target angular velocity (radians/s)
- `Local` (id: `isLocal`, type: `toggle`) - If true, rotation axis is relative to object rotation

### `SET POSITION` (`EDGE-set-position`)

Sets or adjusts `SET POSITION` state/configuration on the target.

Parameters:

- `Object` (id: `target`, type: `object`) - Object whose local position will be updated.
- `Axis` (id: `axisMode`, type: `select`) (default: `XYZ`; options: `XYZ`, `X`, `Y`, `Z`)
- `Position` (id: `value`, type: `vec3`) (default: `{"x":0,"y":0,"z":0}`)
- `Value` (id: `singleValue`, type: `float`) (default: `0`)
- `Influence` (id: `influence`, type: `float`) (default: `1`; min: `0`; max: `1`; step: `0.01`)

### `SET ROTATION` (`EDGE-set-rotation`)

Sets or adjusts `SET ROTATION` state/configuration on the target.

Parameters:

- `Object` (id: `target`, type: `object`) - Object whose local rotation will be updated.
- `Axis` (id: `axisMode`, type: `select`) (default: `XYZ`; options: `XYZ`, `X`, `Y`, `Z`)
- `Rotation` (id: `value`, type: `vec3`) (default: `{"x":0,"y":0,"z":0}`)
- `Value` (id: `singleValue`, type: `float`) (default: `0`)
- `Influence` (id: `influence`, type: `float`) (default: `1`; min: `0`; max: `1`; step: `0.01`) - Uses local angle in degrees.

### `SET SCALE` (`EDGE-set-scale`)

Sets or adjusts `SET SCALE` state/configuration on the target.

Parameters:

- `Object` (id: `target`, type: `object`) - Object whose local scale will be updated.
- `Axis` (id: `axisMode`, type: `select`) (default: `XYZ`; options: `XYZ`, `X`, `Y`, `Z`)
- `Scale` (id: `value`, type: `vec3`) (default: `{"x":1,"y":1,"z":1}`)
- `Value` (id: `singleValue`, type: `float`) (default: `1`)
- `Influence` (id: `influence`, type: `float`) (default: `1`; min: `0`; max: `1`; step: `0.01`) - Blend between current scale (0) and target scale (1).

### `SET VELOCITY` (`EDGE-set-velocity`)

Sets or adjusts `SET VELOCITY` state/configuration on the target.

Parameters:

- `Object` (id: `targetName`, type: `object`) - The physics object to move
- `Velocity` (id: `velocity`, type: `vec3`) - Target linear velocity
- `Local` (id: `isLocal`, type: `toggle`) - If true, velocity is relative to object rotation

### `APPLY MOVEMENT` (`EDGE-apply-movement`)

Moves the target directly in world or local space using values multiplied by frame delta time. It does not apply force, velocity, or collision-resolved physics movement.

Parameters:

- `Target` (id: `targetName`, type: `object`)
- `Translation` (id: `vec3`, type: `vec3`)
- `Local` (id: `isGlobal`, type: `toggle`)

## Character

### `GAME CAMERA` (`EDGE-3rd-person-camera`)

Executes the `GAME CAMERA` action according to connected parameters. The node can be used for different gameplay camera profiles despite retaining its internal type id.

Parameters:

- `Camera` (id: `target`, type: `object`) - The Scene Camera Object to control
- `Player` (id: `player`, type: `object`) - The Player Character/Target to orbit around
- `Axis X` (id: `axisX`, type: `object`) - Raw String Input Name (e.g Mouse X) or Float Logic Link
- `Axis Y` (id: `axisY`, type: `object`) - Raw String Input Name (e.g Mouse Y) or Float Logic Link
- `Min Dist` (id: `minDist`, type: `float`) (default: `2`) - Absolute Minimum Cam Distance allowed
- `Max Dist` (id: `maxDist`, type: `float`) (default: `10`) - Absolute Maximum Cam Distance allowed
- `Base Distance` (id: `baseDist`, type: `float`) (default: `5`) - Dynamic Zoom Parameter (Can be overwritten by Links)
- `Sens. X` (id: `sensX`, type: `float`) (default: `1`) - Horizontal Mouse Sensitivity
- `Sens. Y` (id: `sensY`, type: `float`) (default: `1`) - Vertical Mouse Sensitivity
- `Height Adjust` (id: `yOffset`, type: `float`) (default: `1`) - Vertical offset applied to player focus point
- `Cam offset adjust` (id: `camOffset`, type: `vec2`) (default: `{"x":0,"y":0}`) - Framing offset relative to camera axes (H = horizontal, V = vertical)
- `Invert X` (id: `invX`, type: `toggle`) (default: `false`) - Invert Horizontal Look Direction
- `Invert Y` (id: `invY`, type: `toggle`) (default: `false`) - Invert Vertical Look Direction
- `Col. Tag` (id: `colTag`, type: `string`) (default: ``) - Collision Tag for raycast Anti-Clipping (e.g Use "static" to collide against all map terrain)
- `Col. Distance` (id: `collisionDistance`, type: `float`) (default: `0.3`) - Clearance/radius kept between the camera and collision surfaces.

### `CHARACTER CONTROLLER` (`EDGE-character-controller`)

Executes the `CHARACTER CONTROLLER` action according to connected parameters.

Parameters:

- `Player` (id: `target`, type: `object`) - The Player Character to move
- `Horiz. Axis` (id: `horizontal`, type: `object`) - Raw String Input (e.g Horizontal) or Float Link
- `Vert. Axis` (id: `vertical`, type: `object`) - Raw String Input (e.g Vertical) or Float Link
- `Move Speed` (id: `moveSpeed`, type: `float`) (default: `5`) - Movement Velocity
- `Relative By` (id: `relativeBy`, type: `object`) - Optional: Object to make movement relative to (e.g Camera). Use "@camera" for active camera.
- `Forward Axis` (id: `forwardAxis`, type: `select`) (options: `+Z`, `-Z`, `+X`, `-X`, `+Y`, `-Y`) - Mesh default facing direction
- `Turn Speed` (id: `turnSpeed`, type: `float`) (default: `10`) - How fast the character turns to face movement

### `IS GROUND` (`EDGE-is-ground`)

Executes the `IS GROUND` action according to connected parameters.

Parameters:

- `Object` (id: `target`, type: `object`) - The object to check if grounded
- `Distance` (id: `distance`, type: `float`) (default: `0.1`; min: `0`; step: `0.01`) - Extra downward check distance from collider base

Data outputs:

- `Grounded` (id: `output`, type: `boolean`)

### `IS MOVING` (`EDGE-is-moving`)

Executes the `IS MOVING` action according to connected parameters.

Parameters:

- `Object` (id: `target`, type: `object`) - Object to check movement state.

Data outputs:

- `Moving` (id: `output`, type: `boolean`)

### `JUMP` (`EDGE-jump`)

Executes the `JUMP` action according to connected parameters.

Parameters:

- `Object` (id: `target`, type: `object`) - The physics object to jump
- `Jump Force` (id: `jumpForce`, type: `float`) (default: `5`)
- `Max Jumps` (id: `maxJumps`, type: `int`) (default: `1`)

## See Also

- [Nodes: Physics and Collision Nodes](/nodes/physics)
