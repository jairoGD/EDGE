# GameObject API Reference

This page documents the GameObject-related JavaScript API exposed by `logic`, focused on practical gameplay scripting.

## Quick Start

```js
// self is always the current script owner.
const player = logic.getObject('Player');

if (player && self) {
  self.lookAt(player, '-Z Axis', 'All Axis', 1, 360);
  self.moveTo(logic.getValue(player, 'World Position'), { speed: 4 });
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

- `logic`
- `self` (current script owner)
- `self` (the current script owner)
- `getActiveCamera()` (returns the active camera GameObject or `null`)

### Return behavior

Many mutating methods return `true`/`false` for success.
When a target is invalid, methods usually fail safely (return `false`, `null`, or a zero vector-like object).

## 1. Find and Identify Objects

### `logic.getOwner()`

Returns the GameObject currently executing this script.

### `logic.getObject(reference)`

Resolves one object by name, UUID, or direct reference.

### `logic.getObjects()`

Returns a shallow array copy of all runtime GameObjects.

### `logic.getObjectByTag(tag)`

Returns the first runtime-visible object with the tag.

### `logic.getObjectsByTag(tag)`

Returns all runtime-visible objects with the tag.

### `logic.getName(target)`

Returns object name as string (or empty string when unavailable).

### `logic.checkTag(target, tag)`

Returns:

```js
{ output: boolean, object: GameObject | null }
```

### `logic.isValid(target)`

Returns `true` when object is still valid in scene/runtime.

## Runtime Variables

Variables created in the Game Controller or an object's Inspector can be read and updated without accessing the internal `vars` array.

```js
const player = logic.getObject('Player');

logic.createGlobalVariable('Score', 0, 'Int', true);
logic.createGlobalVariable('CurrentAction', 'idle');
logic.createGlobalVariable('PlayerData', {
  level: 1,
  unlockedActions: ['idle']
}, 'Dictionary');

// Direct indexed access is the supported read/write syntax.
logic.globalvar['Score'] += 10;
logic.globalvar['CurrentAction'] = 'idle';

const playerData = logic.getGlobalVariable('PlayerData', {});
playerData.level += 1;
logic.globalvar['PlayerData'] = playerData;

const health = player.getVariable('Health', 100);
player.setVariable('Health', health - 20);

// Fast indexed access to variables configured in the object Inspector.
player['Health'] -= 20;
logic.getObjectByTag('enemy')['Alert'] = true;

// Inside a script attached to the object, self is already prepared.
self['Health'] += 5;
logic.getObject('Player')['CurrentWeapon'] = 'Sword';
```

Reference-based object access is also available:

```js
logic.getObjectVariable('Player', 'Health', 100);
logic.setObjectVariable('Player', 'Health', 80);
logic.hasObjectVariable('Player', 'Health');
logic.getObjectVariableNames('Player');
```

`createGlobalVariable(name, initialValue, type = 'Auto', saveEnabled = false, debugEnabled = false)` creates a variable shared by every script attachment for the current runtime. All arguments are regular ordered parameters. The explicit types match the Game Controller and Database Editor fields, including `Color`, asset paths, dates, vectors, `Array`, `Dictionary`, `JSON`, `Any`, and `Func`; use `Auto` to infer a common runtime type. Colors use hexadecimal strings such as `#ff8800`. Plain JavaScript objects and Python dictionaries infer `Dictionary`; `Object` is reserved for GameObject references. Creation returns `false` when the name is empty or already exists.

`logic.globalvar[name]` is an indexed proxy over the same variables and is the supported assignment API. Reading and writing an existing entry preserves its Game Controller type, so expressions such as `logic.globalvar['Score'] += 1` work directly. Assigning an unknown name creates a runtime variable with `Auto` type inference. Call `logic.setGlobalVariableSaveEnabled(name, true)` once to include an auto-created variable in Save Game. The proxy keeps a cached name index and is suitable for per-frame access. Use `getGlobalVariable(name, fallback)` when a fallback value is required, and `hasGlobalVariable(name)` when existence must be checked explicitly.

`self` and objects returned by `logic.getObject()`, `logic.getObjectByTag()`, and their list variants expose configured Inspector variables through the same bracket syntax. These accessors are installed once on the live object and use a cached variable-name index, so they are suitable inside `update()`. Assignment preserves the configured type. Only existing Inspector variables receive direct accessors; use `getVariable(name, fallback)` for optional variables. If a variable has the same name as a native object property or method, the native member wins and the variable remains available through `getVariable()` and `setVariable()`.

## 2. Transform and Movement (Reference-Based)

Simple object state is live and writable:

```js
const player = logic.getObject('Player');
player.visible = true;
player.enabled = true;
player.position.x = 4;
player.position = { x: 4, y: 0, z: -2 };
player.rotation.y = Math.PI;
player.scale = { x: 1.2, y: 1.2, z: 1.2 };
```

Direct transform values use local space; rotation uses radians. Keep `setPosition()`, `setRotation()`, `setVisibility()`, and `setActive()` when you need their additional world-space, physics synchronization, interpolation, or `includeChildren` options. Movement, force, velocity, navigation, parenting, and animation methods remain operations because they perform more than a simple assignment.

### `self.setValue(valueType, value, influence = 1)`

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

### `logic.getValue(target, valueType = 'World Position')`

Reads transform values. Returns `{ x, y, z }`.

### `self.setPosition(value, options = {})`

Sets local position through object API.

`options`:

- `axisMode`: `XYZ` (default), `X`, `Y`, `Z`
- `singleValue`: used when axis mode is single-axis
- `influence`: blend factor

### `self.setRotation(value, options = {})`

Sets local rotation (Euler radians), same option model as `setPosition`.

### `self.moveTo(destination, options = {})`

Moves target toward world destination.

`options`:

- `speed` (default `1`)
- `stopDistance` (default `0`)
- `moveAsDynamic` (if true, uses physics velocity instead of teleport-step)

Returns `true` when destination condition is reached; otherwise `false`.

### `self.lookAt(target, front = '-Z Axis', rotationAxis = 'All Axis', influence = 1, turnSpeed = 0, mode = '3D')`

3D aiming/orientation to point at world position or object.

`target` accepts:

- A GameObject or bone reference.
- An object name or UUID.
- A world position such as `{ x: 0, y: 2, z: 8 }`.

Parameters, in order:

- `front`: axis considered "forward" (`-Z Axis`, `+X Axis`, etc.)
- `rotationAxis`: `All Axis`, `X Axis`, `Y Axis`, or `Z Axis`
- `influence`: blend factor `0..1`
- `turnSpeed`: degrees per second; `0` rotates immediately
- `mode`: `3D` (default) or `2D`

```js
self.lookAt(enemy, '-Z Axis', 'Y Axis', 1, 180);
self.lookAt({ x: 0, y: 2, z: 8 }, '+Z Axis', 'All Axis', 0.75, 90);
```

### `self.lookAt2D(target, front = '-Z Axis', influence = 1, turnSpeed = 0)`

Planar facing helper (commonly character yaw facing). It changes yaw without pitching up/down.

Its parameters are also regular ordered arguments: target, planar front axis,
influence, and turn speed in degrees per second.

```js
self.lookAt2D(enemy, '-Z Axis', 1, 240);
```

### `logic.getAxisVector(targetOrAxis, axisName = '+X Axis')`

Returns world-space axis vector `{ x, y, z }`.

Usage forms:

- `logic.getAxisVector('Player', '+Z Axis')`
- `logic.getAxisVector('+Z Axis')`

### `logic.getDistance(a, b, is2D = false)`

Distance between two objects or world positions. If `is2D` is true, Y is ignored.

The same query is available directly on a GameObject:

```js
const distanceToPlayer = enemy.getDistance(player);
const distanceToPoint = enemy.getDistance({ x: 10, y: 2, z: 4 });
const planarDistance = enemy.getDistance(player, true);
```

```python
distance_to_player = enemy.getDistance(player)
distance_to_point = enemy.getDistance({"x": 10, "y": 2, "z": 4})
planar_distance = enemy.getDistance(player, True)
```

### `logic.getAngleBy(reference, target, options = {})`

Returns facing angle in degrees.

The object shortcut is `reference.getAngleBy(target, options)`.

`options`:

- `front` axis (default `-Z Axis`)
- `up` axis (default `+Y Axis`)

## 3. Hierarchy and Lifecycle

### `self.setParent(parent, options = {})`

Parents target under parent object (or `null` root).

`options`:

- `keepWorldTransform` (default `true`)

### `self.clearParent(options = {})`

Shortcut to remove parent.

### `logic.getParent(target)`

Returns parent object or `null`.

### `logic.getChild(target)`

Returns first child or `null`.

### `logic.getChildAt(target, index = 0)`

Returns child at index or `null`.

### `logic.getChildCount(target)`

Returns child count.

### `logic.getChildList(target)`

Returns children array.

### `self.setActive(active = true, options = {})`

Enables/disables object runtime activity using engine active/enabled flow.

### `self.setVisibility(visible = true, includeChildren = false)`

Shows/hides target.

Parameters, in order:

- `visible`: `true` shows the object; `false` hides it
- `includeChildren`: when `true`, applies the same visibility recursively to child objects

JavaScript:

```js
self.setVisibility(false);       // Hide only this object.
self.setVisibility(true, true);  // Show this object and its children.
```

Python:

```python
self.setVisibility(False)
self.setVisibility(True, includeChildren=True)
```

### `logic.getVisibility(target)`

Returns current render visibility boolean.

### `self.destroy(options = {})`

Removes object from scene/runtime.

`options`:

- `includeChildren`: recursive remove

### `self.setDynamics(options = {})`

Changes runtime dynamic flags.

`options`:

- `suspend`: disable/sleep simulation behavior
- `ghost`: enable ghost/non-blocking behavior (when supported)

## 4. Materials and Mesh

### `self.meshes["meshName"].setMaterial(materialPath)`

Applies a `.mat` asset to one exact render mesh inside the object. Use a name from
`self.meshNames` or `self.getMeshNames()`. Other meshes in the same model are not
changed. If the selected mesh has multiple submaterial slots, the material is applied
to all of them.

```python
body = self.meshes["Body"]
if body:
    body.setMaterial("player_body.mat")
```

```js
const body = self.meshes['Body'];
if (body) {
  body.setMaterial('player_body.mat');
}
```

The `materials/` prefix is implicit and should be omitted. Subfolders are relative to
that category: `body.setMaterial("characters/player_body.mat")` resolves to
`materials/characters/player_body.mat`. The `.mat` extension is also optional, so
`body.setMaterial("player_body")` is valid. The operation starts immediately and returns
a promise. Usually no `await` is necessary; use `await body.setMaterial(...)` only when
the next line must wait for loading to finish.

### `self.setColor(slotIndex, color, influence = 1)`

Sets material color for slot.

`color` is `{ x, y, z }` (RGB normalized style used by engine runtime APIs).

### `logic.getColor(target, slotIndex = 0)`

Reads slot color as `{ x, y, z }`.

### `self.setMaterialColor(slotIndex, color, influence = 1)`

Direct-object variant of color change.

### `logic.getMaterialColor(obj, slotIndex)`

Direct-object variant of color read.

### `self.replaceMesh(srcModelRef, srcMeshName, targetMeshName, targetModelRef = "")`

Replaces one mesh, or all meshes contained in a named group, using regular
positional parameters. The operation is asynchronous and returns a result object.

Parameters:

- `srcModelRef`: path to the `.model` that supplies the replacement geometry and materials.
- `srcMeshName`: exact source mesh or group name inside `srcModelRef`.
- `targetMeshName`: exact mesh or group name to replace on `self`.
- `targetModelRef`: optional path to the target's original `.model`. Leave it empty to use `self.meshPath`, which is the normal case.

When both names identify individual meshes, only that mesh is replaced. When
they identify groups, every renderable child is paired in traversal order. The
source group, original target group, and live target group must contain exactly
the same number of meshes. Skinning and weight-paint compatibility are checked
for every pair before any replacement is applied, so a failed group operation
does not leave a partially replaced model. Each source child keeps its own
geometry, material, and material side configuration.

```js
// Individual mesh
const one = await self.replaceMesh(
  'models/outfits.model',
  'haroinBodyVariant_1',
  'haroinBody_1'
);

// Complete four-part group
const group = await self.replaceMesh(
  'models/outfits.model',
  'haroinBodyVariant',
  'haroinBody'
);

if (!group.success) console.error(group.reason);
```

```python
# Individual mesh
one = await self.replaceMesh(
    "models/outfits.model",
    "haroinBodyVariant_1",
    "haroinBody_1"
)

# Complete group; targetModelRef is normally omitted
group = await self.replaceMesh(
    "models/outfits.model",
    "haroinBodyVariant",
    "haroinBody"
)

if not group.success:
    print(group.reason)
```

The namespace form lists the target object first:

```js
await logic.object.replaceMesh(
  hero,
  'models/outfits.model',
  'haroinBodyVariant',
  'haroinBody'
);
```

The returned object contains:

- `success`: whether the complete operation succeeded.
- `reason`: failure explanation when `success` is `false`.
- `output`: replaced mesh for an individual operation, or the live target group for a group operation.
- `outputs`: array containing every replaced mesh.
- `compatibility`: skinning compatibility result for one mesh, or an array for a group.
- `sourceOrigin`: whether the replacement came from the source model or the target's original model.

### Inspecting model meshes

Use the exact mesh name, UUID, or zero-based index to inspect an individual part
of a `.model`. Names must come from `getMeshNames()` or the `name` field of
`getMeshes()`. Parent-group names are additionally accepted by `replaceMesh()`
for complete group replacement, but not by these individual mesh inspection APIs.

```js
const meshes = hero.getMeshes();
const names = hero.getMeshNames();
const bodyInfo = hero.getMesh('Body');
const body = hero.meshes['Body'];

if (body && body.visible) body.visible = false;

const firstTenWorldVertices = hero.getMeshVertices('Body', {
  space: 'world',
  count: 10
});
const indices = hero.getMeshIndices('Body');
```

For live state, use the mesh collection. It can be addressed by exact mesh name
or zero-based index. Its runtime properties update immediately and can be assigned
directly:

```js
const skirt = hero.meshes['skirt'];
if (skirt) {
  if (skirt.visible) console.log(skirt.vertexCount, skirt.materialNames);
  skirt.setMaterial('cotton.mat');
  skirt.visible = false;
  skirt.castShadow = false;
  skirt.receiveShadow = true;
  skirt.frustumCulled = false;
  skirt.renderOrder = 5;
  skirt.position.x = 0.25;
  skirt.rotation = { x: 0, y: Math.PI, z: 0 };
  skirt.scale = { x: 1.1, y: 1.1, z: 1.1 };
}

// The internal Three.js root also receives convenient mesh-name shortcuts.
if (hero.mesh['skirt']?.visible === true) {
  console.log('skirt is locally visible');
}
```

```python
skirt = hero.meshes["skirt"]
if skirt:
    if skirt.visible:
        print(skirt.vertexCount, skirt.materialNames)
    skirt.setMaterial("cotton.mat")
    skirt.visible = False
    skirt.castShadow = False
    skirt.receiveShadow = True
    skirt.frustumCulled = False
    skirt.renderOrder = 5
    skirt.position.x = 0.25
    skirt.rotation = {"x": 0, "y": 3.14159, "z": 0}
    skirt.scale = {"x": 1.1, "y": 1.1, "z": 1.1}

# This shorthand is also supported for model mesh names.
if hero.mesh["skirt"].visible == True:
    print("skirt is visible")
```

Prefer `self.meshes[name]` in reusable scripts. `self.mesh[name]` is a shorthand
on the internal Three.js root and cannot replace native root property names such as
`position`, `children`, or `visible`.

Writable properties are `visible`, `castShadow`, `receiveShadow`, `frustumCulled`,
`renderOrder`, `position`, `rotation`, and `scale`. Use `setMaterial(path)` on the mesh
view to replace its material. The three transforms are local to
the mesh parent inside the model. `visibleInHierarchy` is read-only and also checks
hidden parents. Metadata such as material details, attribute availability,
morph-target count, bounds, vertex/triangle counts, and skinning remains read-only.

Use `mesh.getVertex(index)` to inspect position, normal, tangent, UV sets, vertex color,
and skin data. `mesh.getPolygon(index)` returns the triangle's vertex and material indices.
The equivalent direct methods are `self.getMeshVertex(...)` and
`self.getMeshPolygon(...)`.

Game objects also expose `meshCount`, `meshNames`, effective `visible`, `invalid`, and
the flattened read-only `childrenRecursive` hierarchy.

`getMeshes()` returns safe metadata: `index`, `name`, `uuid`, `type`, visibility,
vertex/triangle counts, index usage, attributes, and material names. The same read
functions are available through `logic`, for example `logic.getMeshes(hero)`.

Assign `mesh.visible` to show or hide a single mesh without disabling the whole game
object. This state persists while the game is running and is restored independently
from whole-object visibility. The redundant `setMeshVisible()` method is no longer
part of the API.

### Blend shapes / shape keys

Models with morph targets expose a live `blendShape` map by name.

```js
const names = Object.keys(self.blendShape);
const weight = self.blendShape['Smile']; // null when missing
self.blendShape['Smile'] = 0.75;
const hero = logic.getObject('Hero');
hero.blendShape['Blink'] = 1;
```

A name shared by multiple meshes changes all of them. Editor sliders use 0–1;
scripts accept any finite number. Assignments affect this model instance and
survive a model reload.

### Editing vertices

```js
hero.setMeshVertex('Body', 0, { x: 0, y: 1, z: 0 });
hero.setMeshVertices('Body', [
  { x: 0, y: 1, z: 0 },
  { x: 1, y: 1, z: 0 }
], { start: 12 });
```

Vertex writes clone that mesh geometry before changing it, so another object using
the same `.model` is not modified. `space` accepts `local` (default) or `world`;
set `recomputeNormals: false` only when batching edits and handling normals yourself.

## 5. Spatial Queries and Sensing

### `logic.raycast(targetOrOptions, options = {})`

Performs physics raycast from target object.

Accepted call styles:

```js
logic.raycast(target, options);
logic.raycast({ target, ...options });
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

### `logic.isMoving(target, threshold = 0.1, axis = 'All')`

Returns `true` when the object's physics velocity or transform movement reaches
the velocity threshold. Its parameters are regular positional arguments; no
options dictionary is needed.

```py
player = logic.getObject("Player")

moving = logic.isMoving(player)
moving_fast = logic.isMoving(player, 2.0)
moving_right = logic.isMoving(player, 0.1, "+X")
```

`axis` is measured in world space and accepts `All`, `X`, `Y`, `Z`, `+X`, `-X`,
`+Y`, `-Y`, `+Z`, or `-Z`. `All` measures total speed. The first call for an
object without a physics body records its position and returns `false`; following
calls detect its displacement between frames.

The same query is available directly on an object:

```py
if self.isMoving(0.1, "Z"):
    print("Moving on the Z axis")
```

### `logic.getScreenPosition(target)`

Returns:

```js
{
  x, y,
  ndcX, ndcY, ndcZ,
  inFront
}
```

Useful for UI indicators and visibility checks.

### `logic.getNormalizedScreenPosition(target)` / `logic.setNormalizedScreenPosition(target, x, y)`

`getNormalizedScreenPosition()` returns `{ x, y }` in canvas coordinates. `(0, 0)` is the top-left corner, `(0.5, 0.5)` is the center, and `(1, 1)` is the bottom-right corner. An off-screen object can return values outside `0..1`.

`setNormalizedScreenPosition()` moves an object to the given screen coordinates while preserving its current depth relative to the active camera. It returns `false` when the object or camera is unavailable or the object is outside the camera depth range. The coordinates are evaluated using the camera's current projection, so calls made after a viewport resize use the new size. Like other position setters, it changes the position when called; call it again on resize or each frame if the object must stay pinned to the same screen location.

```js
const player = logic.getObject('Player');
const position = logic.getNormalizedScreenPosition(player);
logic.setNormalizedScreenPosition(player, 0.5, position.y);
```

These methods are also available as `self.getNormalizedScreenPosition()` and `self.setNormalizedScreenPosition(x, y)` in object scripts, and through the Python API with the same names.

### `logic.isOnScreen(targetOrOptions, options = {})`

Checks if object is on camera screen.

Options:

- `target`
- `checkType`: `Point/Axis` (default) or `Mesh`
- `mode`: `Visible Only` (occlusion-aware) or `X-Ray` (frustum-only)

## Armatures and Bones

Bone access belongs to the object that owns the armature. `logic.getBone(...)` is not part of the public API.

```js
const character = logic.getObject('Player');
const head = character?.getBone('Head');

if (head) {
  head.setLocalRotation(0.2, 0, 0); // radians
  console.log(head.getWorldPosition());
}
```

### Armature lookup on `self`

- `self.getBone(name)`: finds by exact name, UUID, then case-insensitive name.
- `self.getBoneByIndex(index)`: returns a bone by armature traversal order.
- `self.getBones(recursive = true)`: returns all bones; with `false`, returns only root bones.
- `self.getRootBones()`: returns bones without a bone parent inside this armature.
- `self.getBoneCount()`: returns the total bone count.
- `self.hasBone(name)`: checks whether a bone exists.
- `self.resetBonePose()`: restores the bind pose for every skeleton under the object.

The returned `EdgeBone` reference is stable while its underlying Three.js bone exists.

### Bone transforms

Euler rotations use radians.

- Local: `getLocalPosition`, `setLocalPosition`, `getLocalRotation`, `setLocalRotation`, `getLocalScale`, `setLocalScale`.
- World: `getWorldPosition`, `setWorldPosition`, `getWorldRotation`, `setWorldRotation`, `getWorldScale`, `setWorldScale`.
- Quaternion: `getLocalQuaternion`, `setLocalQuaternion`, `getWorldQuaternion`, `setWorldQuaternion`.
- Convenience: `getPosition(world)`, `setPosition(..., world)`, `getRotation(world)`, `setRotation(..., world)`, `getScale(world)`, `setScale(..., world)`.
- Matrices: `getMatrix(world)`, `getBindMatrix`, `getInverseBindMatrix`.

### Bone shape

- `getLength(childName = '')` and `setLength(length, options)`.
- `getRootPosition(space = 'world')` and `setRootPosition(position, space)`.
- `getHeadPosition(space = 'world', childName = '')` and `setHeadPosition(position, space, options)`.
- `getDirection(space = 'world', childName = '')`.

Supported point spaces are:

- `world`: scene coordinates.
- `armature` or `local`: coordinates relative to the owner object's root.
- `parent`: coordinates relative to the bone parent.
- `bone`: coordinates relative to the bone itself.

For bones with children, the first direct child is the default head endpoint. Pass a child name when a branching bone needs an explicit endpoint. A leaf bone uses its stored length and local `+Y` axis.

`setLength` moves direct child bones by default. Pass `{ moveChildren: false }` to change only the stored leaf/fallback length.

### Bone hierarchy

- `getParentBone`, `getRootBone`.
- `getChildBone`, `getChildBones`, `getChildBoneCount`.
- `getAncestorBones`, `getDescendantBones`, `getSiblingBones`.
- `getIndex`, `getSkeletonIndex`, `getSkinnedMeshes`.
- `getInfo`: returns a transform and hierarchy snapshot.

### Objects attached to bones

- `getAttachedObjects(recursive = false)`.
- `getAttachedObjectCount(recursive = false)`.
- `attachObject(gameObject, { keepWorldTransform: true })`.
- `detachObject(gameObject, { keepWorldTransform: true })`.

Attachments reuse the engine's existing GameObject hierarchy and bone parenting path; they do not create a separate scene system.

## 6. Direct-Object Movement/Physics Helpers

These helpers expect a direct GameObject instance (`obj`), not string reference.

### `self.applyMovement(x, y, z, isGlobal = true)`

Moves the object directly by speed-like values multiplied internally by `Time.deltaTime`.

- `isGlobal = true`: uses world axes.
- `isGlobal = false`: uses the object's local axes.
- This is direct transform movement. It does not apply force, set velocity, or resolve movement through the physics simulation.
- Use `self.setVelocity(...)`, `self.applyForce(...)`, or `self.applyImpulse(...)` when physics should drive the motion.

```js
// Four units per second along the object's local forward direction.
self.applyMovement(0, 0, -4, false);
```

```python
# Four units per second along the object's local forward direction.
self.applyMovement(0, 0, -4, False)
```

### `self.rotate(x, y, z, isGlobal = true)`

Rotates by radians-per-second style values multiplied by `deltaTime`.

### `self.setScale(x, y, z)`

Sets or blends object scale (`influence` `0..1`).

### `logic.getPosition(obj)`, `logic.getRotation(obj)`, `logic.getScale(obj)`

Reads world position / local rotation / local scale.

### `self.applyImpulse(x, y, z)`

Applies impulse to dynamic body.

### `self.applyForce(x, y, z)`

Applies force to dynamic body.

### `self.setVelocity(x, y, z, isGlobal = true)`

Sets linear velocity (supports character and rigid body cases).
For a kinematic character, call it each frame while movement is wanted. Vertical velocity set by this call stops when the call stops; horizontal movement still follows surface friction. Gravity and jumps continue to affect vertical motion.

### `self.setAngularVelocity(x, y, z, isGlobal = true)`

Sets angular velocity for non-character physics bodies.

### `self.jump(force = 5, maxJumps = 1)`

Queues/applies jump for character or dynamic object behavior.

### `logic.isGrounded(obj, distance = 0.1)`

Ground check using a downward ray at the collider center and six rays around its base. The first valid ground hit returns `true`.

## 7. Spawn and Removal Workflow (Common Pattern)

```js
const bullet = logic.spawnPrefab('assets/prefabs/bullet.json', {
  atObject: self,
  position: { x: 0, y: 0, z: 1.2 },
  local: true
});

if (bullet) {
  bullet.setVelocity(0, 0, 24, false);
}
```

Notes for `spawnPrefab` options:

- `atObject`: spawn relative to this object
- `position`: base offset
- `offsetAdjust`: extra offset
- `local`: interpret position in local space
- `lifeTimeMs`: auto-destroy timer

## 8. Practical Tips

- Prefer `logic.getObject(...)` + reference-based methods for most gameplay scripts.
- Use direct-object helpers when you already have the object instance and need low-level control.
- Check return values (`false`, `null`) before chaining operations.
- For per-frame movement, prefer one clear movement path (transform move or dynamic velocity), avoiding mixed control in the same frame.

## See Also

- [Practical Recipes](/scripting/practical-recipes)
- [JavaScript Scripting Overview](/scripting/logic-api)
- [Lifecycle and Events](/scripting/events-lifecycle)
- [Collision and Trigger API](/scripting/api-collisions)
- [Python Gameplay API Examples](/python/gameplay-api)
