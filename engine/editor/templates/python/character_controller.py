from edge import logic, self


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


def update():
    # Resolve this every frame so movement follows the current active camera,
    # even if another script changes cameras while the game is running.
    # Without an active camera, the controller safely falls back to world axes.
    active_camera = logic.getActiveCamera()

    # This only handles physics-based movement and facing. It does not play animations.
    self.characterController({
        "horizontal": "horizontal",
        "vertical": "vertical",
        "moveSpeed": MOVE_SPEED,
        "turnSpeed": TURN_SPEED,
        "forwardAxis": FORWARD_AXIS,
        "relativeBy": active_camera,
    })
