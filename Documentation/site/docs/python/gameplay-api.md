# Python Gameplay API Examples

Python uses the same runtime objects and methods as JavaScript. This page focuses on recently added APIs and common gameplay combinations.

## Find Objects and the Active Camera

```python
from edge import logic, getActiveCamera


def start():
    player = logic.getObject("Player")
    enemies = logic.getObjectsByTag("Enemy")
    camera = getActiveCamera()

    if player:
        print("Player:", player.name)
    print("Enemies:", len(enemies))
    if camera:
        print("Active camera:", camera.name)
```

Camera aliases:

- `getActiveCamera()`
- `logic.getActiveCamera()`
- `logic.Camera.getActiveCamera()`
- `logic.Camera.getActive()`

## Look At in 3D

```python
from edge import logic, getSelf


def update():
    target = logic.getObject("Target")
    if not target:
        return

    getSelf().lookAt(target, {
        "front": "-Z Axis",
        "rotAxis": "All Axis",
        "weight": 1.0,
        "turnSpeed": 180,
    })
```

`front` accepts `+X Axis`, `-X Axis`, `+Y Axis`, `-Y Axis`, `+Z Axis`, and `-Z Axis`. `rotAxis` accepts `All Axis`, `X Axis`, `Y Axis`, or `Z Axis`.

The focus may be an object, object name, bone, or world position dictionary:

```python
getSelf().lookAt({"x": 0, "y": 2, "z": 8}, {
    "front": "+Z Axis",
    "turnSpeed": 90,
})
```

## Look At in 2D

Use `lookAt2D()` when a character should rotate only on the horizontal plane:

```python
def face_player():
    player = logic.getObject("Player")
    if player:
        getSelf().lookAt2D(player, {
            "front": "-Z Axis",
            "influence": 1.0,
            "turnSpeed": 240,
        })
```

`faceTarget()` is an alias of `lookAt2D()`.

## Play Actions and Interrupt Modes

The fourth `playAction()` parameter controls how the previous action is interrupted:

- `Smooth`: previous action uses its own blend-out.
- `Responsive`: previous action exits using the incoming blend-in.
- `Instant`: previous Replace action is cut immediately, active fades are cancelled, `blendIn` is ignored, and the new pose is sampled in the same frame.

```python
from edge import getSelf


def play_idle():
    getSelf().playAction(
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
    getSelf().playAction("hero_hit", 1.0, False, "Instant", 0.0, 0.08, 1.0, "Overlay")
```

## Global and Object Variables

Global variables can be created at runtime from any script. Object variables must first exist in the object Inspector. Setters preserve the configured type and return `False` for unknown variable names.

```python
from edge import logic, self


def add_score():
    logic.createGlobalVariable("Score", 0, "Int", {"saveEnabled": True})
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
logic.createGlobalVariable("currentAction", "fellatio")
logic.createGlobalVariable("currentStage", "A")
logic.createGlobalVariable(
    "playerData",
    {"level": 1, "unlockedActions": ["idle"]},
    "Dictionary",
    {"saveEnabled": True, "debugEnabled": True},
)


def unlock_action(action_name):
    player_data = logic.getGlobalVariable("playerData", {})
    player_data["unlockedActions"].append(action_name)
    logic.setGlobalVariable("playerData", player_data)
```

For concise access, `logic.globalvar` supports normal Python index operations:

```python
logic.globalvar["currentStage"] = 2
logic.globalvar["score"] += 1
current_action = logic.globalvar["currentAction"]
```

Existing variables keep their configured Game Controller type. Assigning an unknown name creates an `Auto`-typed runtime variable. The proxy and its name index are cached, so this form is appropriate inside `update()`. Use `getGlobalVariable(name, fallback)` when you need a fallback for a potentially missing name.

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
from edge import getSelf


def print_meshes():
    model = getSelf()
    for mesh in model.getMeshes():
        print(mesh["index"], mesh["name"], mesh["vertexCount"], mesh["visible"])


def hide_hair():
    getSelf().setMeshVisible("Hair", False)


def show_hair():
    getSelf().setMeshVisible("Hair", True)
```

Useful methods:

- `getMeshes()` and `getMeshNames()`
- `getMesh(meshReference)`
- `getMeshVertices(meshReference, options)`
- `getMeshIndices(meshReference)`
- `setMeshVisible(meshReference, visible)`

## Read and Edit Vertices

```python
def inspect_vertices():
    vertices = getSelf().getMeshVertices("Body", {
        "space": "world",
        "start": 0,
        "count": 10,
    })
    for vertex in vertices:
        print(vertex.x, vertex.y, vertex.z)


def move_first_vertex():
    getSelf().setMeshVertex("Body", 0, {
        "x": 0,
        "y": 1,
        "z": 0,
    })
```

Vertex edits clone the selected mesh geometry first, preventing changes from affecting other objects that share the same `.model`.

## Bones

```python
def rotate_head():
    head = getSelf().getBone("Head")
    if head:
        head.setLocalRotation(0.15, 0, 0)
        print(head.getWorldPosition())
```

Bone rotations use radians. Bone references expose local/world transforms, hierarchy, length/head/root helpers, and object attachment methods.

## Movement and Physics

```python
from edge import input, getSelf


def update_movement():
    horizontal = input.axis("Horizontal")
    vertical = input.axis("Vertical")
    getSelf().applyMovement(horizontal * 4.0, 0, -vertical * 4.0, True)


def jump():
    getSelf().jump(6.5, 1)
```

## See Also

- [Python Context, Lifecycle and Functions](/python/context-lifecycle)
- [Python GUI and Widgets](/python/gui)
- [GameObject API Reference](/scripting/api-gameobject)
- [Animation API Reference](/scripting/api-animation)
