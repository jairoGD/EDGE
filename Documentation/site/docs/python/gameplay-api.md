# Python Gameplay API Examples

Python uses the same runtime objects and methods as JavaScript. This page focuses on recently added APIs and common gameplay combinations.

## Find Objects and the Active Camera

```python
from edge import logic


def start():
    player = logic.getObject("Player")
    enemies = logic.getObjectsByTag("Enemy")
    camera = logic.getActiveCamera()

    if player:
        print("Player:", player.name)
    print("Enemies:", len(enemies))
    if camera:
        print("Active camera:", camera.name)
```

Use `logic.getActiveCamera()` to read the active camera and `logic.setCamera("Camera Name")` to change it. See the [Camera API](../scripting/api-camera.md#switching-cameras-during-gameplay) and [scene background controls](../engine/scene-settings.md#changing-the-background-from-scripts).

## Normalized Screen Position

`logic.getNormalizedScreenPosition(target)` returns an object's position relative to the active camera as `x` and `y` floats. `(0, 0)` is the top-left corner and `(1, 1)` is the bottom-right. Off-screen values can be outside that range.

`logic.setNormalizedScreenPosition(target, x, y)` moves the object to that screen location at its current camera depth. Both methods use the current camera projection, so call the setter again after a resize or in `update()` when the object must remain anchored to the same screen location.

```python
from edge import logic, self


def update():
    current = self.getNormalizedScreenPosition()
    if current is not None:
        self.setNormalizedScreenPosition(0.5, current.y)

    player = logic.getObject("Player")
    if player:
        logic.setNormalizedScreenPosition(player, 0.25, 0.75)
```

## Look At in 3D

```python
from edge import logic, self


def update():
    target = logic.getObject("Target")
    if not target:
        return

    self.lookAt(
        target,
        front="-Z Axis",
        rotationAxis="All Axis",
        influence=1.0,
        turnSpeed=180,
    )
```

The signature is `lookAt(target, front="-Z Axis", rotationAxis="All Axis", influence=1.0, turnSpeed=0, mode="3D")`. `front` accepts `+X Axis`, `-X Axis`, `+Y Axis`, `-Y Axis`, `+Z Axis`, and `-Z Axis`. `rotationAxis` accepts `All Axis`, `X Axis`, `Y Axis`, or `Z Axis`.

The focus may be an object, object name, bone, or world position dictionary:

```python
self.lookAt({"x": 0, "y": 2, "z": 8}, front="+Z Axis", turnSpeed=90)
```

## Look At in 2D

Use `lookAt2D()` when a character should rotate only on the horizontal plane:

```python
def face_player():
    player = logic.getObject("Player")
    if player:
        self.lookAt2D(player, front="-Z Axis", influence=1.0, turnSpeed=240)
```

Use `lookAt2D()` to rotate an object toward a target on the horizontal plane.

## Play Actions and Interrupt Modes

The fourth `playAction()` parameter controls how the previous action is interrupted:

- `Smooth`: previous action uses its own blend-out.
- `Responsive`: previous action exits using the incoming blend-in.
- `Instant`: previous Replace action is cut immediately, active fades are cancelled, `blendIn` is ignored, and the new pose is sampled in the same frame.

```python
from edge import self


def play_idle():
    self.playAction(
        "hero_idle",  # action name
        1.0,          # speed
        True,         # loop
        "Smooth",     # interrupt mode
        0.15,         # blend in
        0.15,         # blend out
        1.0,          # influence
        "Replace",    # Replace, Overlay, or Additive
    )


def play_hit():
    self.playAction("hero_hit", 1.0, False, "Instant", 0.0, 0.08, 1.0, "Overlay")
```

## Global and Object Variables

Global variables can be created at runtime from any script. Object variables must first exist in the object Inspector. Setters preserve the configured type and return `False` for unknown variable names.

```python
from edge import logic, self


def add_score():
    logic.createGlobalVariable("Score", 0, "Int", True)
    logic.globalvar["Score"] += 10


def damage_self(amount=10):
    self["Health"] = max(0, self["Health"] - amount)


def damage_player(amount=10):
    player = logic.getObject("Player")
    player["Health"] -= amount

    logic.getObject("Enemy")["Alert"] = True


def alert_enemy():
    enemy = logic.getObjectByTag("enemy")
    enemy["Alert"] = True
```

Global state can also be initialized directly at module level. Calling creation again is safe because an existing variable is not overwritten:

```python
logic.createGlobalVariable("currentAction", "idle")
logic.createGlobalVariable("currentStage", "A")
logic.createGlobalVariable(
    "playerData",
    {"level": 1, "unlockedActions": ["idle"]},
    "Dictionary",
    True,  # saveEnabled
    True,  # debugEnabled
)


def unlock_action(action_name):
    player_data = logic.getGlobalVariable("playerData", {})
    player_data["unlockedActions"].append(action_name)
    logic.globalvar["playerData"] = player_data
```

For concise access, `logic.globalvar` supports normal Python index operations:

```python
logic.globalvar["currentStage"] = 2
logic.globalvar["score"] += 1
current_action = logic.globalvar["currentAction"]
```

Existing variables keep their configured Game Controller type. Assigning an unknown name creates an `Auto`-typed runtime variable. The proxy writes directly to the indexed variable record and is the supported assignment syntax, including inside `update()`. Use `getGlobalVariable(name, fallback)` when you need a fallback for a potentially missing name.

To make an automatically created variable persistent, mark it once after creating it:

```python
logic.globalvar["checkpoint"] = 3
logic.setGlobalVariableSaveEnabled("checkpoint", True)
```

The full creation signature is `createGlobalVariable(name, initialValue=None, type="Auto", saveEnabled=False, debugEnabled=False)`.

`self` and objects returned by `logic.getObject()`, `logic.getObjectByTag()`, and their list variants support bracket access for variables previously configured in the object Inspector. These accessors preserve the variable type and use a cached name index, so they are appropriate inside `update()`. Use `getVariable(name, fallback)` for optional variables. When a variable name conflicts with a native object member, use `getVariable()` and `setVariable()`.

Simple object state and local transforms are live properties:

```python
player = logic.getObject("Player")
player.visible = True
player.enabled = True
player.position.x = 4
player.position = {"x": 4, "y": 0, "z": -2}
player.rotation.y = 3.14159
player.scale = {"x": 1.2, "y": 1.2, "z": 1.2}
```

Use `setVisibility()` when the same change should optionally reach child objects. Its parameters are regular arguments, not an options dictionary:

```python
self.setVisibility(False)                        # Hide only self.
self.setVisibility(True, True)                   # Show self and all children.
self.setVisibility(False, includeChildren=True)  # Named arguments also work.
```

The signature is `setVisibility(visible=True, includeChildren=False)`.

Keep transform, visibility, movement, physics, navigation, parenting, and animation methods when you need world-space handling, interpolation, child propagation, collision, or another operation beyond direct assignment.

The type argument is optional and defaults to `Auto`. Explicit types match the Game Controller and Database Editor fields, including `Color`, asset paths, dates, vectors, `Array`, `Dictionary`, `JSON`, `Any`, and `Func`. Colors use hexadecimal strings such as `"#ff8800"`. Python dictionaries infer `Dictionary` automatically; `Object` is reserved for GameObject references. `createGlobalVariable()` returns `False` without changing the existing value when that name already exists.

Reference-based variants are also available:

```python
logic.getObjectVariable("Player", "Health", 100)
logic.setObjectVariable("Player", "Health", 80)
logic.hasObjectVariable("Player", "Health")
logic.getObjectVariableNames("Player")
```

## Inspect Model Meshes

A mesh reference is an exact mesh name, UUID, or zero-based index returned by the mesh API. Scene-object names and parent group names are not valid mesh references.

```python
from edge import self


def print_meshes():
    model = self
    for mesh in model.getMeshes():
        print(mesh["index"], mesh["name"], mesh["vertexCount"], mesh["visible"])


def hide_hair():
    hair = self.meshes["Hair"]
    if hair:
        hair.visible = False


def show_hair():
    hair = self.meshes["Hair"]
    if hair:
        hair.visible = True
```

Useful methods:

- `getMeshes()` and `getMeshNames()`
- `getMesh(meshReference)`
- `getMeshVertices(meshReference, options)`
- `getMeshIndices(meshReference)`
- `meshes[meshReference]` for live property access

The mesh view exposes direct read/write properties:

```python
body = self.meshes["Body"]
if body:
    print(body.visible, body.visibleInHierarchy)
    body.visible = True
    body.castShadow = True
    body.receiveShadow = True
    body.frustumCulled = True
    body.renderOrder = 2
    body.position.x = 0.25
    body.rotation = {"x": 0, "y": 1.57, "z": 0}
    body.scale = {"x": 1.1, "y": 1.1, "z": 1.1}
```

`visibleInHierarchy` includes parent visibility and is read-only. Mesh transforms are
local to the mesh parent inside the `.model`.

## Read and Edit Vertices

```python
def inspect_vertices():
    vertices = self.getMeshVertices("Body", {
        "space": "world",
        "start": 0,
        "count": 10,
    })
    for vertex in vertices:
        print(vertex.x, vertex.y, vertex.z)


def move_first_vertex():
    self.setMeshVertex("Body", 0, {
        "x": 0,
        "y": 1,
        "z": 0,
    })
```

Vertex edits clone the selected mesh geometry first, preventing changes from affecting other objects that share the same `.model`.

## Blend Shapes / Shape Keys

```python
weight = self.blendShape["Smile"]  # None when missing
self.blendShape["Smile"] = 0.75
hero = logic.getObject("Hero")
hero.blendShape["Blink"] = 1.0
```

A name used by several meshes controls every matching target.
The editor sliders cover 0–1; scripts accept any finite numeric weight.

## Bones

```python
def rotate_head():
    head = self.getBone("Head")
    if head:
        head.setLocalRotation(0.15, 0, 0)
        print(head.getWorldPosition())
```

Bone rotations use radians. Bone references expose local/world transforms, hierarchy, length/head/root helpers, and object attachment methods.

## Movement and Physics

```python
from edge import input, self


def update_movement():
    horizontal = input.axis("Horizontal")
    vertical = input.axis("Vertical")
    self.applyMovement(horizontal * 4.0, 0, -vertical * 4.0, True)


def jump():
    self.jump(6.5, 1)
```

## See Also

- [Python Context, Lifecycle and Functions](context-lifecycle.md)
- [Python GUI and Widgets](gui.md)
- [GameObject API Reference](../scripting/api-gameobject.md)
- [Animation API Reference](../scripting/api-animation.md)
