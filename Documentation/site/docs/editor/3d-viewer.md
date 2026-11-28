# 3D Viewer Widget

The `3d-viewer` widget renders a `.model` inside a normal GUI rectangle. It is
intended for inventory previews, character screens, equipment menus, and other
interfaces that need a lightweight 3D preview.

The widget supports transparent or styled backgrounds, borders, clipping, GUI
layout, and child widgets like any other GUI element.

## Source Modes

### Model Asset

**Model Asset** loads a `.model` from the project. Set it from the Inspector,
drop a model from the Asset Browser onto the widget, or call
`gui.set3DViewerWidgetModel()`.

An optional `.action` is played on the loaded model when the skeleton and
animation tracks are compatible.

### Scene Object

**Scene Object** displays a live clone of an object already in the scene. The
source can be selected in the Inspector or dropped from the 3D View onto the
widget.

The preview follows the scene object's current geometry, materials, visibility,
and changes made by `replaceMesh()`. Its animation source is configured
separately:

- **Scene Animation** mirrors the object's live pose and morph state.
- **.action** keeps the scene appearance but plays the selected `.action` on
  the preview clone.

## Inspector Settings

| Section | Important fields |
| --- | --- |
| 3D Source | Source mode, `.model` or scene object, animation source, `.action`, Play, Loop, Speed |
| View | Yaw, Pitch, Zoom, FOV, Pan X, Pan Y, Padding, Auto Rotate |
| Lighting | Ambient and key-light colors and intensities |
| Performance | Render FPS, Resolution Scale, Max Resolution |

Yaw and Pitch start at `0`. Pan X and Pan Y move the framed model horizontally
and vertically without changing the widget rectangle.

## Runtime API

| Method | Behavior |
| --- | --- |
| `set3DViewerWidgetModel(ref, modelPath)` | Switches to Model Asset and loads a project-relative `.model`. |
| `set3DViewerWidgetSceneObject(ref, objectReference)` | Switches to Scene Object. Accepts an object reference, name, UUID, or `null` to clear it. |
| `set3DViewerWidgetAnimation(ref, actionPath?, options?)` | Selects a `.action` and optionally changes animation mode, playback, loop, and speed. |
| `set3DViewerWidgetAnimationSpeed(ref, speed)` | Sets the playback multiplier, clamped to `0..100`. |
| `set3DViewerWidgetLoop(ref, loop)` | Enables or disables animation looping. |
| `set3DViewerWidgetPlayback(ref, isPlaying)` | Plays or pauses the selected `.action`. |

`set3DViewerWidgetAnimation()` accepts these options:

```js
{
  mode: 'scene' | 'action',
  play: true,
  loop: true,
  speed: 1
}
```

`mode` only changes how a Scene Object preview is animated. Passing a non-empty
`.action` path selects `action` mode automatically. Passing an empty path while
the widget uses Scene Object returns it to `scene` mode unless `mode` is
specified explicitly.

### JavaScript

```js
const preview = gui.getWidget('item_preview');

gui.set3DViewerWidgetModel(preview, 'models/sword.model');
gui.set3DViewerWidgetAnimation(preview, 'actions/spin.action', {
  play: true,
  loop: true,
  speed: 1.25
});

const player = logic.getObject('Player');
gui.set3DViewerWidgetSceneObject(preview, player);

// Keep the player's scene appearance, but use a specific animation.
gui.set3DViewerWidgetAnimation(preview, 'actions/idle.action', {
  mode: 'action'
});

// Mirror the animation currently playing on the scene object again.
gui.set3DViewerWidgetAnimation(preview, '', { mode: 'scene' });
```

### Python

```python
from edge import gui, logic


def start():
    preview = gui.getWidget("item_preview")
    gui.set3DViewerWidgetModel(preview, "models/sword.model")
    gui.set3DViewerWidgetAnimation(
        preview,
        "actions/spin.action",
        {"play": True, "loop": True, "speed": 1.25},
    )

    player = logic.getObject("Player")
    gui.set3DViewerWidgetSceneObject(preview, player)
    gui.set3DViewerWidgetAnimation(
        preview, "actions/idle.action", {"mode": "action"}
    )
```

## View and Appearance from Code

The common view fields are live widget properties:

```js
preview.viewerYaw = 20;
preview.viewerPitch = -5;
preview.viewerZoom = 1.2;
preview.viewerPanX = 0.15;
preview.viewerPanY = -0.1;
```

Other Inspector values do not need dedicated methods. Use the generic
appearance API:

```js
preview.setAppearance('viewerFov', 40);
preview.setAppearance('viewerPadding', 0.2);
preview.setAppearance('backgroundColor', 'transparent');
```

## Performance Behavior

All visible 3D Viewer widgets share one WebGL renderer instead of creating one
GPU context per widget. Model templates and `.action` clips are cached. Static
Model Asset previews render only when something changes; live scene previews,
animations, and auto rotation obey the widget's Render FPS limit.

For small inventory icons, lower **Resolution Scale**, **Max Resolution**, and
**Render FPS** before reducing the model itself. Hidden or disconnected widgets
do not keep rendering.

## See Also

- [GUI Editor Overview](gui-editor-overview.md)
- [GUI Runtime Integration](gui-runtime-integration.md)
- [JavaScript GUI API](../scripting/api-gui.md)
- [Python GUI API](../python/gui.md)
- [Python Widget Property Reference](../python/widget-properties.md)
