# Action Editor

The Action Editor creates and edits `.action` animation assets. An action can animate a scene object, an armature, or a GUI widget, as long as the selected target exposes channels compatible with the action.

The editor opens as a tab beside the Asset Browser by default. Double-click any `.action` asset to open it.

## Create an Action

1. Open the `actions` category in the Asset Browser.
2. Click `New Action` in the category header.
3. Enter a name.
4. Open the new `.action` file.
5. Set a target before inserting the first keyframe.

A new action has no tracks and can accept any supported target. After tracks exist, another target is accepted only when it provides every channel already stored in the action. This prevents an incompatible object or widget from silently replacing the animation structure.

## Set the Target

The `Target` field determines which live object supplies values for new keyframes and receives the timeline preview.

You can set it in two ways:

- Open the target picker, search by name, and choose a scene object or GUI widget.
- Click the eyedropper beside `Target`, then click an object in the 3D View or a widget in the GUI Editor.

The target picker is grouped into `Scene Objects` and `GUI Widgets`. Selecting a GameObject that contains a skeleton also exposes its bones.

::: tip
Keep the 3D View open while editing objects or armatures, and keep the GUI Editor open while editing widgets. Moving the playhead then updates the corresponding editor immediately.
:::

## Supported Targets and Channels

### Scene Objects

Simple GameObjects expose:

- Position
- Rotation
- Scale
- Visible

Object rotation is stored as a quaternion internally. The editor handles the channel values and preview automatically.

### Armatures and Bones

An object containing bones exposes transform channels for each named bone:

- Position
- Rotation
- Scale

Imported actions can be edited by selecting the object that owns the matching `.model`. Existing bone and channel names must match the names stored in the action. Armature editing is still an initial implementation, but key creation, timeline preview, interpolation, and normal key editing are available.

### GUI Widgets

Widgets expose the properties that can be animated safely in the GUI Editor:

- Position X and Position Y
- Width and Height
- Rotation
- Scale X and Scale Y
- Opacity
- Visible
- Enabled
- Value, when the widget has a numeric value
- Checked, when the widget has a checked state

Timeline preview writes these values into the live widget data. Selecting the widget again does not discard the animated value.

Layout-managed widgets can still be constrained by their parent layout. For example, a Grid Layout may control a child's position or size after the action applies it.

## Insert Keyframes

1. Set the action target.
2. Expand the target and its channels in the left panel.
3. Click the toggle beside every channel you want to key.
4. Move the playhead to the desired frame.
5. Transform the object, bone, or widget in its normal editor.
6. Press `I` or click `Insert Key`.

A normal click on a channel toggle selects that channel exclusively. Hold `Shift`, `Ctrl`, or `Cmd` while clicking to add or remove channels from the current keying set.

Inserting a key at a frame that already has one replaces that channel's value at the frame.

## Timeline Navigation

- Click and drag on the ruler or an empty timeline area to scrub.
- Press `Left Arrow` or `Right Arrow` to move one frame.
- Enable `Snap` to keep both the playhead and moved keyframes on whole frames.
- Enter an exact value in `Frame` to jump directly to it.
- The playhead can move beyond the final keyframe, allowing new keys to extend the action.
- Use the channel search field to filter bones and channels. Search results preserve the hierarchy's manual collapsed or expanded state.
- Hold `Ctrl` or `Cmd` and use the mouse wheel over the timeline to zoom around the cursor.

## Playback

Set `FPS`, choose a starting frame, and click `Play`.

- `Loop` is enabled by default and restarts the preview at the beginning.
- Disable `Loop` to stop playback on the final keyframe.
- Scrubbing or editing the action stops playback.
- Playback previews the action on the bound target; it does not start the game runtime.

## Dope Sheet and Graph Editor

The two tabs show the same action data in different forms:

- `Dope Sheet` is best for timing, selecting, and moving keyframes.
- `Graph Editor` displays animated values as curves, making interpolation and value changes easier to inspect.
- The `Summary` channel at the top of the Dope Sheet combines keyframes from every channel. Selecting a summary key selects every keyframe stored at that time.

Channel groups for objects and bones are collapsible. Keyframe selection is shared between both views.

### Graph Editor Navigation

- Scroll the mouse wheel over the graph to zoom the timeline horizontally. The visible left edge remains fixed, so the graph expands from the beginning of the visible timeline instead of following the mouse cursor.
- Hold the middle mouse button and drag left or right to pan through time.
- Hold the middle mouse button and drag up or down to move the value view freely and inspect curves outside the automatic framing.
- Hold `Ctrl/Cmd` and scroll to expand or compress the timeline vertically. In the Dope Sheet this changes channel height; in the Graph Editor it changes the vertical curve scale.
- Selecting a different channel restores automatic vertical framing for the newly displayed curves.

## Edit Keys

The `Edit` menu provides:

- `Undo` and `Redo`
- `Copy` and `Paste`
- `Delete`
- `Frame`, which centers the selected keys

Common shortcuts are also supported:

| Action | Shortcut |
| --- | --- |
| Insert key | `I` |
| Play or pause | `Alt + A` |
| Copy | `Ctrl/Cmd + C` |
| Paste at playhead | `Ctrl/Cmd + V` |
| Delete selected keys | `Delete` or `Backspace` |
| Undo | `Ctrl/Cmd + Z` |
| Redo | `Ctrl/Cmd + Y` or `Ctrl/Cmd + Shift + Z` |
| Frame selection | `F` |
| Save | `Ctrl/Cmd + S` |

Action Editor shortcuts are consumed by the panel, so deleting keyframes does not delete widgets or scene objects in another editor.

## Interpolation

Select one or more channels and use `Interpolation`:

- `Constant / Step`: holds the previous value until the next keyframe.
- `Linear`: changes at a constant rate between keys.
- `Smooth`: uses a smooth curve between numeric or vector keys.

Boolean and string channels use constant interpolation. Quaternion rotation supports constant or linear interpolation.

### Free Smooth Handles

In the `Graph Editor`, select a keyframe on a channel using `Smooth` interpolation. The key displays independent incoming and outgoing handles:

- Drag either handle horizontally to control how quickly the curve approaches or leaves the key.
- Drag it vertically to control the tangent value and curve shape.
- Incoming and outgoing handles are free and do not force each other to remain aligned.
- End keys display only the handle that affects an existing segment.

Custom handles are stored inside the `.action` track, support Undo/Redo, follow their key when it is moved, and are used by both editor preview and runtime playback. Tracks without custom handles keep their normal Smooth behavior.

When a GLB provides interpolation metadata, imported `.action` tracks preserve it, including Blender `Constant` animation exported as glTF `STEP`. A source animation that was baked with a key on every frame remains dense after import; use cleanup only when those consecutive values are actually repeated.

## Clean Repeated Keys

Select the channels to process and click `Clean Repeated`. The operation removes consecutive keyframes that repeat the previous value while preserving the meaningful changes in the channel.

This is useful for imported or baked animation, but review constant animations before saving because deliberately repeated hold keys may be part of the intended timing.

## File Operations

The `File` menu provides:

- `Save`: writes the current `.action` file.
- `Reload`: discards unsaved edits and reloads it from disk.
- `Revert`: restores the last saved state.

Reload and Revert use the engine confirmation dialog. Unsaved actions display an asterisk in the editor title and an `Unsaved changes` status.

## Reusing an Action

An action can be retargeted to another compatible object:

- Simple objects can share an action when their required channel names match.
- Armatures must provide every named bone/channel used by the action.
- Widgets can share an action when they expose every property channel stored in it.

If a target is incompatible, the editor keeps the previous target and reports the missing channels.

## Runtime Playback

The Action Editor edits the asset. Runtime playback is handled separately by animation nodes or the scripting API.

- [Animation System](/engine/animation)
- [Animation Nodes](/nodes/animation)
- [Animation API Reference](/scripting/api-animation)
