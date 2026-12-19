# 3D View Navigation and UI Elements

This page explains how viewport navigation, selection, transform tools, and keymap customization work in the editor.

## Interface Overview

By default, the workspace is organized as:

1. Outliner on the left.
2. 3D Viewport in the center.
3. Inspector on the right.
4. Asset Browser at the bottom.

You can restore this layout from `File > User Preferences > Interface > Layout > Restore Default Layout`.

## Top Toolbar

The top toolbar contains the main global actions:

- `File`: project actions, save, import, and `User Preferences`.
- `Create`: create objects (Camera, Light, Primitive, etc.).
- `Display`: Camera View, physics simulation/debug toggles, and editor FOV.
- `Windows`: open panels like 3D Viewport, Outliner, Inspector, Asset Browser, Logic Editor, Script Editor, Console, and GUI Editor.
- `Play`: run the game in the editor viewport.
- `Alt + Play`: run the game in a separate game window.

## 3D View Navigation (Default Profile)

In the `Default` keymap profile, the viewport controls are:

- Orbit: `Mouse Middle` or `Alt + Mouse Left`
- Pan: `Shift + Mouse Middle`
- Free look: hold `Mouse Right` and move mouse
- Zoom: `Mouse Wheel`
- Move while free look is active: `W A S D` + `E` (up) + `Q` (down)
- Speed boost: `Shift`

Important: keyboard movement is active only while free look (`Mouse Right` hold) is active.

## Viewport Display Modes

Choose a mode in `Display > Mode` or use the top-row number keys while the pointer is over the 3D View.

| Key | Mode |
| --- | --- |
| `1` | Shaded |
| `2` | Solid |
| `3` | Wireframe |

An active transform uses these keys for numeric input. The numeric keypad keeps its camera navigation bindings.

## Play and Stop Shortcuts (Default Profile)

- `P`: start the game in the editor viewport.
- `Alt + P`: start the game in a separate game window.
- `Esc`: stop in-editor game mode and restore normal editor interaction.

Important:

- `P` and `Alt + P` work when the cursor is over the `3D Viewport` panel.
- `Esc` can stop in-editor gameplay from any editor panel (as long as the editor window is focused).

## Navigation Speed Control

While free look is active (RMB held), mouse wheel changes navigation speed:

- Wheel up: increase speed
- Wheel down: decrease speed

This updates the internal viewport navigation speed value (within min/max limits).

## Object Selection in Viewport

- Click an object to select it.
- `Shift + Click` toggles multi-selection.
- Click empty space clears selection (when `Shift` is not held).
- Press `B` over the viewport, then drag a rectangle to select visible bones. This clears selected objects from the resulting selection, even if an object was selected before the drag. `Shift` + drag or middle-button drag removes bones from the selection.

Default `select_object` is `MouseLeft`, but this can be changed by profile.

## Transform Gizmos (Move / Rotate / Scale)

The viewport overlay contains:

- `Move` (`W`)
- `Rotate` (`E`)
- `Scale` (`R`)
- `Snap` toggle
- `Global/Local` space toggle

During gizmo dragging:

- Transform updates are real-time.
- Multi-selection transforms propagate to all selected objects.
- Non-scalable types (for example Camera and some lights) ignore scale transforms.

## Snap Behavior

Snap can be enabled by:

- Turning on the snap toggle.
- Holding `Shift` while dragging (temporary snap).

Default fallback values:

- Move step: `1`
- Rotate step: `45 degrees` (`PI/4`)
- Scale step: `1`

## Focus and Camera View

- `F` focuses the selected objects in the editor viewport.
- `C` enters the scene's default camera view from the viewport, regardless of which scene object is selected. If the scene has cameras but no default is set, the editor uses the first camera. Press `C` again to return to the previous editor view. You can also toggle this from `Display > Camera View`.
- `Shift + C` makes the selected Camera the default and enters its view. Save the scene to keep that choice.

In Camera View, pan with `Shift + Middle Mouse` and zoom with the mouse wheel to move and scale the camera frame in the editor. The border marks the gameplay image, including the camera's fixed aspect ratio when enabled. The scene outside that frame is dimmed.

Orbit and free navigation leave Camera View from the scene camera's current pose. Enable `Lock View to Camera` in the Camera Inspector under `Render`, below `Show Frustum`, to drive the scene camera with viewport navigation, including pan and zoom.

With a bone or IK control selected, `C` starts circle selection. While Camera View is active, `C` exits the view.

## Editing Primitive Meshes

Select a single primitive such as a Cube, Sphere, or Capsule. Press `Tab` over the viewport or Outliner to enter `Edit Mesh`. You can also open it from `Inspector > Render > Geometry > Model > Edit mesh`.

Press `Tab` again or click `Finish editing mesh` in the same Inspector section to leave mesh editing. When a text field or other input has focus, `Tab` keeps its normal focus-navigation behavior.

In face selection mode, select the faces you want to orient outward and press `Shift+N`. The same action is available in the context menu under `Shading > Recalculate Normals`.

## Merging Primitive Objects

Select two or more primitives, selecting the object whose name and pivot you want to keep last. Right-click a selected object and choose `Merge Objects`. The merged primitive keeps the materials assigned to its faces in separate material slots. Save the scene to keep the merged mesh and its material assignments.

## Modal Transform Workflow

The engine supports modal transform actions via keymap:

- Start modal transform with mapped actions.
- Confirm with `Enter`.
- Cancel with `Esc`.
- While modal transform is active in viewport: left click confirms, right click cancels.

## Keymap Customization

Viewport navigation is configurable in:

1. `File > User Preferences`
2. `Keymap` tab
3. `3D Viewport` section

You can:

- Edit bindings per action (`press`, `hold`, `release`, `double_click`, `hold_time`, `sequence`)
- Switch built-in profiles
- Save custom profiles
- Export/import profile JSON

Camera and play actions in the `3D Viewport` keymap:

- `Toggle Scene Camera View` default: `C`
- `Set Default Scene Camera` default: `Shift + C`
- `Play Game (In Editor)` default: `P`
- `Play Game (Window)` default: `Alt + P`
- `Stop In-Editor Game` default: `Esc`

## Practical Tips

- Use `Shift + Space` on a hovered panel to maximize/restore it.
- If keyboard movement does not work, check whether `Mouse Right` is held for free look.
- If selection behavior is unexpected, verify the active keymap profile in `User Preferences > Keymap`.
