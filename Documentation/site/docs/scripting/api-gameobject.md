# GameObject API Reference

This page documents the GameObject-related JavaScript API exposed by `EDGE`, focused on practical gameplay scripting.

## Quick Start

```js
// In script scope you can use EDGE / edge / gameObject
const self = EDGE.getOwner();
const player = EDGE.getObject('Player');

if (player && self) {
  EDGE.lookAt(self, { atObject: player, turnSpeed: 360 });
  EDGE.moveTo(self, EDGE.getValue(player, 'World Position'), { speed: 4 });
}
```

## Reference Conventions

### Object references

Most methods accept one of these:

- A GameObject instance.
- Object name (`"Player"`).
- Object UUID string.
- `@camera` (where camera references are supported by resolver).

### Script context helpers

In runtime scripts (`start()`, `update()`), the engine injects:

- `EDGE`
- `edge` (alias)
- `gameObject` (current script owner)

### Return behavior

Many mutating methods return `true`/`false` for success.
When a target is invalid, methods usually fail safely (return `false`, `null`, or a zero vector-like object).

## 1. Find and Identify Objects

### `EDGE.getOwner()`

Returns the GameObject currently executing this script.

### `EDGE.getObject(reference)`

Resolves one object by name, UUID, or direct reference.

### `EDGE.getObjects()`

Returns a shallow array copy of all runtime GameObjects.

### `EDGE.getObjectByTag(tag)`

Returns the first runtime-visible object with the tag.

### `EDGE.getObjectsByTag(tag)`

Returns all runtime-visible objects with the tag.

### `EDGE.getName(target)`

Returns object name as string (or empty string when unavailable).

### `EDGE.checkTag(target, tag)`

Returns:

```js
{ output: boolean, object: GameObject | null }
```

### `EDGE.isValid(target)`

Returns `true` when object is still valid in scene/runtime.

## 2. Transform and Movement (Reference-Based)

### `EDGE.setValue(target, valueType, value, influence = 1)`

General transform setter.

Supported `valueType`:

- `Local Position`
- `World Position`
- `Local Angle`
- `World Angle`
- `Scale`
- `Local Transform` (position)
- `World Transform` (position)

`value` is `{ x, y, z }`.

### `EDGE.getValue(target, valueType = 'World Position')`

Reads transform values. Returns `{ x, y, z }`.

### `EDGE.setPosition(target, value, options = {})`

Sets local position through object API.

`options`:

- `axisMode`: `XYZ` (default), `X`, `Y`, `Z`
- `singleValue`: used when axis mode is single-axis
- `influence`: blend factor

### `EDGE.setRotation(target, value, options = {})`

Sets local rotation (Euler radians), same option model as `setPosition`.

### `EDGE.moveTo(target, destination, options = {})`

Moves target toward world destination.

`options`:

- `speed` (default `1`)
- `stopDistance` (default `0`)
- `moveAsDynamic` (if true, uses physics velocity instead of teleport-step)

Returns `true` when destination condition is reached; otherwise `false`.

### `EDGE.lookAt(target, options = {})`

3D aiming/orientation to point at world position or object.

`options`:

- `atObject`: object reference to look at
- `position`: `{ x, y, z }` world focus position
- `weight`: blend factor `0..1` (default `1`)
- `turnSpeed`: degrees per second (0 means immediate by weight result)
- `rotAxis`: `All Axis`, `X Axis`, `Y Axis`, `Z Axis`
- `front`: axis considered "forward" (`-Z Axis`, `+X Axis`, etc.)

### `EDGE.faceTarget(target, options = {})`

Planar facing helper (commonly character yaw facing).

`options`:

- `atObject` or `position`
- `influence` (`0..1`)
- `turnSpeed` (degrees/s)
- `front` (planar forward axis)

### `EDGE.getAxisVector(targetOrAxis, axisName = '+X Axis')`

Returns world-space axis vector `{ x, y, z }`.

Usage forms:

- `EDGE.getAxisVector('Player', '+Z Axis')`
- `EDGE.getAxisVector('+Z Axis')`

### `EDGE.getDistance(a, b, is2D = false)`

Distance between two objects. If `is2D` is true, Y is ignored.

### `EDGE.getAngleBy(reference, target, options = {})`

Returns facing angle in degrees.

`options`:

- `front` axis (default `-Z Axis`)
- `up` axis (default `+Y Axis`)

## 3. Hierarchy and Lifecycle

### `EDGE.setParent(target, parent, options = {})`

Parents target under parent object (or `null` root).

`options`:

- `keepWorldTransform` (default `true`)

### `EDGE.clearParent(target, options = {})`

Shortcut to remove parent.

### `EDGE.getParent(target)`

Returns parent object or `null`.

### `EDGE.getChild(target)`

Returns first child or `null`.

### `EDGE.getChildAt(target, index = 0)`

Returns child at index or `null`.

### `EDGE.getChildCount(target)`

Returns child count.

### `EDGE.getChildList(target)`

Returns children array.

### `EDGE.setActive(target, active = true, options = {})`

Enables/disables object runtime activity using engine active/enabled flow.

### `EDGE.setVisibility(target, notVisible = false, options = {})`

Shows/hides target.

`options`:

- `includeChildren`: apply visibility recursively

### `EDGE.getVisibility(target)`

Returns current render visibility boolean.

### `EDGE.destroyObject(target, options = {})`

Removes object from scene/runtime.

`options`:

- `includeChildren`: recursive remove

### `EDGE.setDynamics(target, options = {})`

Changes runtime dynamic flags.

`options`:

- `suspend`: disable/sleep simulation behavior
- `ghost`: enable ghost/non-blocking behavior (when supported)

## 4. Materials and Mesh

### `EDGE.setMaterial(target, slotIndex, materialRef)`

Sets material slot by runtime material reference/path.

### `EDGE.setColor(target, slotIndex, color, influence = 1)`

Sets material color for slot.

`color` is `{ x, y, z }` (RGB normalized style used by engine runtime APIs).

### `EDGE.getColor(target, slotIndex = 0)`

Reads slot color as `{ x, y, z }`.

### `EDGE.setMaterialSlot(obj, slotIndex, materialRef)`

Direct-object variant of material assignment.

### `EDGE.setMaterialColor(obj, slotIndex, color, influence = 1)`

Direct-object variant of color change.

### `EDGE.getMaterialColor(obj, slotIndex)`

Direct-object variant of color read.

### `EDGE.replaceMesh(target, srcModelRef, srcMeshName, targetMeshName, options = {})`

Replaces target mesh part using source model mesh.

Returns an object like:

```js
{ success: boolean, reason?: string }
```

`options`:

- `targetModelRef` (optional override; defaults to target model path)

## 5. Spatial Queries and Sensing

### `EDGE.raycast(targetOrOptions, options = {})`

Performs physics raycast from target object.

Accepted call styles:

```js
EDGE.raycast(target, options);
EDGE.raycast({ target, ...options });
```

Main options:

- `target`
- `direction`: local-space direction vector (default `{ x: 0, y: 0, z: 1 }`)
- `distance` (default `10`)
- `tag` (filter hit tag)
- `shape`: `Line`, `Cone`, `Disk`
- `angle` (for cone/disk, default `45`)
- `xRay` (collect through/intermediate hits)
- `showDebug` (draw debug line)

Return structure:

```js
{
  hit: boolean,
  hitObject: GameObject | null,
  hitPoint: { x, y, z },
  hits: [{ object, point: { x, y, z }, distance }]
}
```

### `EDGE.motionSensor(targetOrOptions, options = {})`

Checks if body velocity matches threshold/direction filter.

Main options:

- `target`
- `axis`: `All axis`, `+X axis`, `-X axis`, `+Y axis`, `-Y axis`, `+Z axis`, `-Z axis`
- Direction booleans: `dirAny`, `dirPosX`, `dirNegX`, `dirPosY`, `dirNegY`, `dirPosZ`, `dirNegZ`
- `threshold` (default `0.1`)

Returns `true`/`false`.

### `EDGE.getScreenPosition(target)`

Returns:

```js
{
  x, y,
  ndcX, ndcY, ndcZ,
  inFront
}
```

Useful for UI indicators and visibility checks.

### `EDGE.isOnScreen(targetOrOptions, options = {})`

Checks if object is on camera screen.

Options:

- `target`
- `checkType`: `Point/Axis` (default) or `Mesh`
- `mode`: `Visible Only` (occlusion-aware) or `X-Ray` (frustum-only)

### `EDGE.onScreen(targetOrOptions, options = {})`

Alias of `isOnScreen`.

### `EDGE.getBone(target, boneName)`

Finds a named bone under target hierarchy.

## 6. Direct-Object Movement/Physics Helpers

These helpers expect a direct GameObject instance (`obj`), not string reference.

### `EDGE.move(obj, x, y, z, isGlobal = true)`

Moves by speed-like values multiplied by `deltaTime`.

### `EDGE.rotate(obj, x, y, z, isGlobal = true)`

Rotates by radians-per-second style values multiplied by `deltaTime`.

### `EDGE.setScale(obj, x, y, z, influence = 1)`

Sets or blends object scale (`influence` `0..1`).

### `EDGE.getPosition(obj)`, `EDGE.getRotation(obj)`, `EDGE.getScale(obj)`

Reads world position / local rotation / local scale.

### `EDGE.applyImpulse(obj, x, y, z)`

Applies impulse to dynamic body.

### `EDGE.applyForce(obj, x, y, z)`

Applies force to dynamic body.

### `EDGE.setVelocity(obj, x, y, z, isGlobal = true)`

Sets linear velocity (supports character and rigid body cases).

### `EDGE.setAngularVelocity(obj, x, y, z, isGlobal = true)`

Sets angular velocity for non-character physics bodies.

### `EDGE.jump(obj, force = 5, maxJumps = 1)`

Queues/applies jump for character or dynamic object behavior.

### `EDGE.isGrounded(obj, distance = 0.1)`

Ground check via downward ray from physics body.

## 7. Spawn and Removal Workflow (Common Pattern)

```js
const bullet = EDGE.spawnPrefab('assets/prefabs/bullet.json', {
  atObject: gameObject,
  position: { x: 0, y: 0, z: 1.2 },
  local: true
});

if (bullet) {
  EDGE.setVelocity(bullet, 0, 0, 24, false);
}
```

Notes for `spawnPrefab` options:

- `atObject`: spawn relative to this object
- `position`: base offset
- `offsetAdjust`: extra offset
- `local`: interpret position in local space
- `lifeTimeMs`: auto-destroy timer

## 8. Practical Tips

- Prefer `EDGE.getObject(...)` + reference-based methods for most gameplay scripts.
- Use direct-object helpers when you already have the object instance and need low-level control.
- Check return values (`false`, `null`) before chaining operations.
- For per-frame movement, prefer one clear movement path (transform move or dynamic velocity), avoiding mixed control in the same frame.

## See Also

- [Practical Recipes](/scripting/practical-recipes)
- [EDGE API Basics](/scripting/edge-api)
- [Lifecycle and Events](/scripting/events-lifecycle)
