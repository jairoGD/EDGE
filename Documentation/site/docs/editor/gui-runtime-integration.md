# GUI Runtime Integration

This is how GUI becomes gameplay-ready: widgets receive data, send events, and react in real time.

## Runtime Targets: How Nodes Find a Widget

Most GUI nodes can target widgets in two ways:

- `Widget` input: direct widget reference.
- `ID` input: widget `logicName`/id lookup.

Important behavior:

- If a GUI node has `Widget` input and it is connected, `ID` appears.
- If `Widget` is not connected, `ID` is hidden (cleaner inspector).
- When logic is attached directly to a widget, leaving widget target empty uses that current widget as context (`self` behavior).

## Widget-Local Logic vs External Logic

You can run GUI behavior from:

- External logic (GameObject/global logic): best for shared HUD systems and game state managers.
- Widget-local logic (`Logic` tab on widget): best for behavior that belongs only to one widget/screen.

Widget-local attachments support:

- `.logic` files (`logics/` and subfolders)
- `.js` files (`scripts/` and subfolders)

Each attachment can be enabled/disabled individually.

For `.js` widget scripts, common runtime entry points are:

- `start()`
- `update()`
- `fixedUpdate()`
- `onGUIClick(guiEvent)` (click event callback)

## GUI Event States You Can Use

`ON GUI CLICK` and GUI event dispatch support:

- `click`
- `pressed`
- `hold`
- `released`
- `focus`
- `blur`
- `input`
- `change`
- `submit`

Use cases:

- `focus`/`blur`: input focus handling.
- `input`: live typing updates.
- `change`: value committed/changed.
- `submit`: final text input submit flow.
- `pressed`: a Directional Pad or Gesture Pad acquired its first pointer.

Directional Pad also emits `change` when its normalized vector changes,
`hold` while a pointer controls it, and `released`/`cancel` when control ends.
See [Directional Pad](/editor/directional-pad) for setup, axes, multitouch, and
JavaScript/Python examples.

Gesture Pad emits the same transition/hold events. One touch reports
`dragX`/`dragY`; two or more report `panX`/`panY`, `zoom`, and `rotation`.
Every gesture axis is normalized to `-1..1` and returns to `0` without new
movement. See [Gesture Pad](/editor/gesture-pad).

Important:

- For `.logic` flows, you can filter all states above.
- For `.js` callback hooks (`onGUIClick`), use it as click callback flow.

## Common Runtime Tasks

### 1. Update text
- `SET WIDGET TEXT` for labels, hints, counters.

### 2. Update value widgets
- `SLIDER`, `PROGRESS BAR`, `SWITCH` nodes for settings and status values.

### 3. Show/hide and enable/disable
- `SET WIDGET VISIBLE` and `SET WIDGET ENABLED` for contextual UI behavior.

### 4. Manage full interfaces
- `MANAGE INTERFACE` (`set`, `add`, `remove`) for HUD/menu flow.

### 5. Sprite widget runtime control
- `SPRITE` node can animate, set frame, flip, pause/resume, and now swap texture (`SET SPRITE`).

### 6. 3D Viewer runtime control

- `gui.set3DViewerWidgetModel()` changes the Model Asset source.
- `gui.set3DViewerWidgetSceneObject()` changes the live Scene Object source.
- `gui.set3DViewerWidgetAnimation()` selects scene animation or a `.action`.
- Dedicated methods control speed, loop, and play/pause state.

Scene Object previews keep live materials and `replaceMesh()` changes even when
their animation comes from a separate `.action`. See
[3D Viewer Widget](/editor/3d-viewer) for the complete behavior and examples.

## Internal Scroll Preservation

`GUIManager` preserves scroll positions when a runtime hierarchy rebuild causes
several complete renders in the same operation. This matters for dynamic lists:
removing old children can temporarily make the layout empty before replacement
children are created.

The internal helpers are:

| Internal method | Responsibility |
| --- | --- |
| `captureWidgetScrollPositions()` | Reads the current `scrollLeft` and `scrollTop` of every scrollable widget before rebuilding the DOM. |
| `getRenderScrollPositions()` | Keeps the first valid snapshot for the complete synchronous render burst. |
| `restoreWidgetScrollPositions()` | Restores the snapshot after the new widget tree has been attached. |
| `rememberRenderScrollPosition()` | Updates the active snapshot after an explicit scripting scroll, preventing a later relayout from undoing it. |

These are renderer implementation methods, not scripting API methods. Gameplay
scripts should use `gui.scrollWidgetToChild()`, `gui.scrollWidgetBy()`,
`gui.setWidgetScroll()`, `gui.getWidgetScroll()`, and
`gui.getVisibleChildRange()`.

## Practical Rules

1. Keep one source of truth for gameplay values.
2. Avoid two unrelated flows writing to the same widget at the same time.
3. Keep `logicName` stable once integrated.
4. Test interactive screens in play mode, not only editor layout.

## Quick Troubleshooting

- Widget not changing:
Check target selection (`Widget`/`ID`/self context) and whether logic path is executing.

- Event not firing:
Check widget visibility, enabled state, and event state filter (`click`, `input`, etc.).

- Wrong widget changed:
Check duplicate names and verify which widget is linked in node inputs.

## See Also

- [GUI Editor Overview](/editor/gui-editor-overview)
- [GUI Editor Workflow](/editor/gui-editor-workflow)
- [3D Viewer Widget](/editor/3d-viewer)
- [Directional Pad](/editor/directional-pad)
- [Gesture Pad](/editor/gesture-pad)
- [GUI Components and States](/editor/gui-components-and-states)
- [GUI API Reference](/scripting/api-gui)
- [GUI Nodes (Audio, VFX, and Spawn)](/nodes/audio-vfx)
