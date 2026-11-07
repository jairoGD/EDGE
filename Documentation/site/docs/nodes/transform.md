# Transform and Movement Nodes

This page covers movement and character control nodes (Transform and Character).

Total on this page: **16** nodes.

## Transform

### `ANIMATION CURVE` (`EDGE-animation-curve`)

Outputs a float sampled from an editable normalized multi-key curve and remapped
from `Start` to `End`. Use the
`Preset` dropdown above the graph to replace the current keys with a ready-made
curve; after loading it, every key and tangent remains editable.

Available presets:

- `Linear`: constant-rate interpolation.
- `Ease In (CSS)`: slow start using the standard `cubic-bezier(0.42, 0, 1, 1)`.
- `Ease Out (CSS)`: fast start and slow finish using `cubic-bezier(0, 0, 0.58, 1)`.
- `Ease In Out (CSS)`: slow at both ends using `cubic-bezier(0.42, 0, 0.58, 1)`.
- `Smooth Rise & Fall (Sine)`: smooth `0 → 1 → 0` sine cycle.
- `Bounce Out (W3C)`: progressively smaller bounces that settle at `1`.
- `Squash & Stretch`: neutral, squash, stretch, and settle curve.
- `Anticipation & Follow-through`: pulls back before the main motion, then settles.
- `Recoil / Kick`: fast impact followed by diminishing recoil.

The editable curve remains normalized to `0–1`, while the `Value` output uses
`Start + curveValue × (End - Start)`. For example, `Start = -20` and `End = 80`
produce values in that range. Setting `Start` higher than `End` reverses the
output direction. The node is not tied to any particular property or object type.

Parameters:

- Editable graph: click empty space to add a key, drag keys to change time/value, and drag tangent handles to reshape interpolation.
- `Start`: output produced when the normalized curve value is `0`.
- `End`: output produced when the normalized curve value is `1`.
- `Time (s)`: animation duration.
- `Mode`: `Play`, `Play Stop`, `Play End`, `Loop`, or `Loop End`.

Outputs:

- `Out`: emits while the curve is running.
- `Value`: normalized curve sample remapped from `Start` to `End`.
- `Finished`: reports completion or loop wrap according to the selected mode.

The CSS Bézier values and bounce points follow the [W3C CSS Easing Functions specification](https://www.w3.org/TR/css-easing-2/). The game-oriented names follow established tween terminology and animation principles documented by [Godot](https://docs.godotengine.org/en/stable/classes/class_tween.html) and [Walt Disney Animation Studios](https://www.disneyanimation.com/process/animation/).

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
- `Player` (id: `player`, type: `object`) - The Player Character/Target to follow
- `Mode` (id: `mode`, type: `select`) (default: `Dynamic`; options: `Dynamic`, `Fixed Angle`) - Dynamic accepts orbit input; Fixed Angle keeps the starting orbit angle while following the player.
- `Axis X` (id: `axisX`, type: `object`; Dynamic only) - Raw String Input Name (e.g Mouse X) or Float Logic Link
- `Axis Y` (id: `axisY`, type: `object`; Dynamic only) - Raw String Input Name (e.g Mouse Y) or Float Logic Link
- `Base Distance` (id: `baseDist`, type: `float`) (default: `5`) - Dynamic Zoom Parameter (Can be overwritten by Links)
- `Smooth` (id: `smooth`, type: `float`) (default: `0`; min: `0`) - Follow lag in seconds. `0` follows the player immediately; higher values add position lag without smoothing orbit rotation.
- `Sens. X` (id: `sensX`, type: `float`; Dynamic only) (default: `1`) - Horizontal Mouse Sensitivity
- `Sens. Y` (id: `sensY`, type: `float`; Dynamic only) (default: `1`) - Vertical Mouse Sensitivity
- `Height Adjust` (id: `yOffset`, type: `float`) (default: `1`) - Vertical offset applied to player focus point
- `Cam offset adjust` (id: `camOffset`, type: `vec2`) (default: `{"x":0,"y":0}`) - Framing offset relative to camera axes (H = horizontal, V = vertical)
- `Invert X` (id: `invX`, type: `toggle`; Dynamic only) (default: `false`) - Invert Horizontal Look Direction
- `Invert Y` (id: `invY`, type: `toggle`; Dynamic only) (default: `false`) - Invert Vertical Look Direction
- `Look at Player` (id: `lookAtPlayer`, type: `toggle`) (default: `true`) - Face the player while following. When off, the camera keeps its direction from the start of play.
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
