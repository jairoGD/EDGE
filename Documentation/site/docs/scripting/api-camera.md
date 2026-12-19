# Camera API Reference

This page documents camera control available to runtime scripts in `logic`.

## Quick Start

```js
function start() {
  // Switch active camera to a camera GameObject by name
  logic.setCamera('Main Camera');

  const camera = logic.getActiveCamera();
  camera.projection = 'perspective';
  camera.fov = 70;
}
```

## Switching Cameras During Gameplay

Call `logic.setCamera(target)` when a cutscene starts, a trigger fires, or a game state changes. Pass a Camera object, its name, UUID, or tag. The method returns `true` on success and `false` if the reference cannot be resolved. The switch changes the runtime camera and leaves the scene's saved default camera as configured in the editor.

```python
from edge import logic

def start():
    if logic.setCamera("Cinematic Camera"):
        logic.Camera.fov = 60
```

Use `logic.Camera.setActive(...)` when you need the optional source, controller ID, or explicit-activation settings.

## 1. Core Camera API

## `logic.Camera.setActive(targetReference, source, controlId, explicit)`

Sets a camera GameObject as the active runtime camera.

Accepted references:

- GameObject instance
- object name
- object UUID
- object tag

The remaining arguments are optional regular values, not a configuration
dictionary: `source` identifies who requested the switch, `controlId` identifies
the controller, and `explicit` determines whether automatic camera controllers
may replace it.

Requirements:

- Target must resolve to a camera-capable object (`cameraComponent`, `mesh`, or object itself with `isCamera`).

Return:

- `true` if camera switch succeeded.
- `false` if target is invalid or not a camera.

Example:

```js
const ok = logic.Camera.setActive('Cinematic Camera');
if (!ok) {
  console.warn('Could not activate camera');
}
```

## `logic.getActiveCamera()`

Returns the currently active camera GameObject.

Return:

- Camera GameObject when available.
- `null` when active camera cannot be resolved.

Example:

```js
const activeCam = logic.getActiveCamera();
if (activeCam) {
  console.log('Active camera:', logic.getName(activeCam));
}
```

Use `logic.setCamera(...)` to switch cameras and `logic.getActiveCamera()` to read the current camera.

## 2D Gameplay Framing

Viewport zoom and pan carry over when the active camera changes. See [2D Gameplay Framing](./api-system#2d-gameplay-framing) for the System methods.

## Camera properties

Camera settings are regular readable and writable properties. They work on the
camera object returned by `logic.getActiveCamera()` and on `logic.Camera`, which
forwards them to the active camera. No configuration object is required.

Projection accepts either a name or a numeric alias:

- `"perspective"` or `0`
- `"orthographic"` or `1`
- `"fisheye"` or `2`

The getter always returns the canonical string name.

```js
const camera = logic.getActiveCamera();

camera.projection = 'orthographic';
camera.orthographicSize = 18;
camera.near = 0.05;
camera.far = 2000;

// Numeric form is equivalent.
camera.projection = 0;
camera.fov = 65;
camera.zoom = 1.2;
```

```python
from edge import logic

camera = logic.getActiveCamera()

camera.projection = "fisheye"
camera.fisheyeFov = 210
camera.fisheyeZoom = 1.15
camera.near = 0.05
camera.far = 2000

# The active-camera facade exposes the same properties.
logic.Camera.projection = 1
logic.Camera.orthographicSize = 18
```

Available properties:

- `projection`: projection name or numeric alias
- `fov`: perspective vertical field of view in degrees (`1` to `179`)
- `near`, `far`: clipping planes
- `aspect`: projection aspect ratio; set `fixedAspect = false` to control it directly
- `zoom`: perspective or orthographic camera zoom
- `focalLength`: perspective focal length
- `orthographicSize`: vertical size of the orthographic view
- `fisheyeFov`: fisheye field of view in degrees (`30` to `360`)
- `fisheyeZoom`: fisheye zoom (`0.1` to `4`)
- `fisheyeEdgeFeather`: softness at the fisheye edge (`0` to `0.25`)
- `fisheyeResolution`: cubemap resolution in pixels, rounded to an integer from `128` to `2048`
- `fixedAspect`, `resolutionWidth`, `resolutionHeight`: fixed output aspect controls

`projectionType` remains available as the lower-level alias of `projection`.

## 2. Player Camera Helper (Gameplay)

The configurable gameplay camera is exposed by `Character API` and called from `logic` as:

- `logic.playerCamera(cameraReference, playerReference, options)`

This is the main gameplay camera rig helper currently available in scripts.

## `logic.playerCamera(cameraReference, playerReference, options = {})`

Positions and orients a camera around a player using mouse/input axes and orbit distance rules.

Main options:

- `axisX`: horizontal look input (default uses `mouseX`)
- `axisY`: vertical look input (default uses `mouseY`)
- `sensX`: horizontal sensitivity (default `1.0`)
- `sensY`: vertical sensitivity (default `1.0`)
- `invX`: invert horizontal input
- `invY`: invert vertical input
- `height`: player-relative follow/focus height in world units (default `1.0`)
- `yOffset`: alias used by the visual Game Camera node; `height` takes priority when both are provided
- `baseDist`: desired camera distance (default `5.0`)
- `minDist`: minimum clamp distance (default `2.0`)
- `maxDist`: maximum clamp distance (default `10.0`)
- `smooth`: player-position follow lag in seconds (default `0`). `0` follows immediately; orbit rotation remains immediate at any value
- `camOffset`: look target offset `{ x, y }` (horizontal/vertical framing offset)
- `colTag`: optional tag used to test camera obstruction and pull camera forward when blocked
- `collisionDistance`: collision clearance/radius in world units (default `0.3`); lower values let the camera approach surfaces more closely
- `startAngle`: initial rotation in degrees as `[x, y, z]` in JavaScript or `(x, y, z)` in Python, where `x` is orbit pitch, `y` is orbit yaw and `z` is camera roll. A Vector3 object is also accepted. It is applied when the controller initializes or this value changes

Return:

- `true` when update applied.
- `false` when camera/player references are invalid.

Example:

```js
function update() {
  logic.playerCamera('Main Camera', 'Player', {
    sensX: 1.1,
    sensY: 0.9,
    height: 1.6,
    baseDist: 4.5,
    minDist: 2.0,
    maxDist: 7.5,
    invY: true,
    startAngle: [-15, 180, 0],
    colTag: 'WorldCollision',
    collisionDistance: 0.2
  });
}
```

## 3. Mouse Look

## `logic.mouseLook(rootReference, options = {})`

Applies Mouse Look to a root object. Call it continuously from `update()` or from an active state function.

Arguments:

1. `rootReference`: object that receives both horizontal yaw and vertical pitch.
2. `options`: look input, sensitivity, limits and collision settings.

### Basic use

Both yaw and pitch are applied exclusively to the root:

```js
function update() {
  logic.mouseLook('mouseLookRoot', {
    mouseSensitivity: 0.002,
    minPitch: -1.2,
    maxPitch: 1.2
  });
}
```

```python
from edge import logic

def update():
    logic.mouseLook(logic.getObject("mouseLookRoot"), {
        "startAngle": (45, 0, 0),
        "mouseSensitivity": 0.002,
        "minPitch": -1.2,
        "maxPitch": 1.2
    })
```

### Parented camera

Pass only the root even when a camera is parented to it:

```python
from edge import logic

def update():
    logic.mouseLook(
        logic.getObject("mouseLookRoot"),
        {
            "mouseSensitivity": 0.002,
            "invertY": False,
            "minPitch": -1.2,
            "maxPitch": 1.2,
            "colTag": "wall",
            "collisionDistance": 0.3
        }
    )
```

`mouseLook()` never writes to the camera's local rotation. A camera parented to the root naturally follows the root in world space, while its own local `rotation` remains unchanged.

Options:

- `axisX`, `axisY`: input mapping names or numeric analog values
- `mouseEnabled`: enables raw mouse delta; default `true`
- `requireLock`: only reads mouse while pointer lock is active; default `true`
- `stickEnabled`: enables analog axis input; default `true`
- `mouseSensitivity`: mouse radians per pixel; default `0.002`
- `stickSensitivity`: analog radians per second; default `3.0`
- `deadzone`: analog deadzone; default `0.05`
- `invertX`, `invertY`: invert horizontal or vertical movement
- `minPitch`, `maxPitch`: vertical limits in radians; defaults `-1.2` and `1.2`
- `startAngle`: initial root rotation in degrees as `[x, y, z]` in JavaScript or `(x, y, z)` in Python, where `x` is pitch, `y` is yaw and `z` is roll. A Vector3 object is also accepted. It is applied when internal state initializes or this value changes
- `reset`: reinitializes internal rotation; when `startAngle` is present it reapplies that configured angle
- `colTag`: collision tag used for camera anti-clipping
- `collisionDistance`: collision clearance; default `0.3`
- `controlId`: separates persistent state when multiple controllers use the same targets

Return value:

- `yaw`, `pitch`, `roll`: accumulated angles
- `deltaX`, `deltaY`: input applied during the current frame
- `active`: whether look input was applied
- `collision`: whether camera collision correction was applied
- `null`: the root reference could not be resolved

`mouseLook()` keeps its accumulated angle even when another state temporarily
stops calling it. Use `logic.setMouseLookAngle(rootReference, angle=None,
controlId="")` to change or clear that stored angle. Angles use degrees in the
same `(pitch, yaw, roll)` order as `startAngle`.

Omit `angle` when a state should start from `startAngle` again:

```python
from edge import logic, state


def state_Game():
    if state.entered():
        logic.setMouseLookAngle(self)

    logic.mouseLook(self, {
        "startAngle": (0, 180, 0),
        "mouseSensitivity": 0.002
    })
```

Pass a Vector3/tuple to choose a new angle explicitly. This example looks 90
degrees to the right with no pitch or roll:

```python
logic.setMouseLookAngle(self, (0, 90, 0))
```

Passing `(0, 0, 0)` explicitly sets all three angles to zero; it is different
from omitting the argument. The object rotates immediately when an angle is
provided, and the next `mouseLook()` call continues from that angle. Normal
input deltas and pitch limits are still applied by that next call.

If `mouseLook()` uses a custom `controlId`, pass it as the third argument:

```python
# Reset this controller to its configured startAngle.
logic.setMouseLookAngle(self, None, "game_camera")

# Set this controller to pitch=-10, yaw=180, roll=0 degrees.
logic.setMouseLookAngle(self, (-10, 180, 0), "game_camera")
```

When `angle` is omitted, the call does not rotate the object immediately. It
clears the stored controller angle, and the next `mouseLook()` call initializes
from its `startAngle`. The existing `reset` option remains available when a
per-call boolean is more convenient.

## 4. Practical Tips

- Keep only one script controlling camera position per frame to avoid jitter/conflicts.
- Use `logic.Camera.setActive(...)` once on state enter/start, not every frame.
- For third-person collisions, ensure level collision objects share a consistent tag used by `colTag`.
- Pass only the camera root when calling `logic.mouseLook(...)`.
- Start with moderate `sensX/sensY` and tune with real gameplay movement speed.

## See Also

- [GameObject API Reference](api-gameobject.md)
- [Animation API Reference](api-animation.md)
- [Audio API Reference](api-audio.md)
- [Practical Recipes](practical-recipes.md)
