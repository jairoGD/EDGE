from edge import gui, logic, self


# SETUP
# 1. Attach this script to the object you want to control.
# 2. Keep the script attachment function set to "Entire script" so update() runs.
# 3. Select the object, open the Physics section, and set Type to "Character".
# 4. Adjust Collider Offset, Thickness, and Height until the capsule fits the model.
# 5. Give the floor and walls Static physics with colliders so the character can collide with them.
# 6. Set an Initial Camera in the scene, or activate a camera before this script updates.
#
# New EDGE projects already map the "horizontal" and "vertical" axes to WASD
# and the arrow keys. If your project uses different axis names, change them below.

MOVE_SPEED = 5.0
TURN_SPEED = 10.0
# Change this if the model faces backward or sideways: "+Z", "-Z", "+X", or "-X".
FORWARD_AXIS = "+Z"

# THIRD-PERSON CAMERA
CAMERA_DISTANCE = 4.5
CAMERA_MIN_DISTANCE = 2.0
CAMERA_MAX_DISTANCE = 7.5
CAMERA_HEIGHT = 1.6
CAMERA_SENSITIVITY_X = 1.1
CAMERA_SENSITIVITY_Y = 0.9
CAMERA_START_ANGLE = (-15.0, 180.0, 0.0)

_camera_missing_printed = False


def start():
    gui.setCursorVisible(False)


def game_camera():
    """Update the active scene camera as a third-person player camera."""
    global _camera_missing_printed

    active_camera = logic.getActiveCamera()
    if active_camera is None:
        if not _camera_missing_printed:
            print("[Character Controller] Active scene camera not found.")
            _camera_missing_printed = True
        return None

    _camera_missing_printed = False
    logic.playerCamera(active_camera, self, {
        "axisX": "mouseX",
        "axisY": "mouseY",
        "sensX": CAMERA_SENSITIVITY_X,
        "sensY": CAMERA_SENSITIVITY_Y,
        "invX": False,
        "invY": False,
        "yOffset": CAMERA_HEIGHT,
        "baseDist": CAMERA_DISTANCE,
        "minDist": CAMERA_MIN_DISTANCE,
        "maxDist": CAMERA_MAX_DISTANCE,
        "startAngle": CAMERA_START_ANGLE,
    })
    return active_camera


def update():
    # Resolve and update this every frame so the controller follows whichever
    # scene camera is currently active. Without one, movement uses world axes.
    active_camera = game_camera()

    # This only handles physics-based movement and facing. It does not play animations.
    self.characterController({
        "horizontal": "horizontal",
        "vertical": "vertical",
        "moveSpeed": MOVE_SPEED,
        "turnSpeed": TURN_SPEED,
        "forwardAxis": FORWARD_AXIS,
        "relativeBy": active_camera,
    })
