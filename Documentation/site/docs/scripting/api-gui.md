# GUI API Reference

Use the `gui` namespace for all runtime interface and widget work. Widget references can be an `id`, `logicName`, `name`, or the object returned by `gui.getWidget()`.

```js
function update() {
  if (gui.widgetClicked('btn_pause')) {
    gui.addInterface('PauseMenu');
  }
}
```

## Widget Events

The event methods are polling helpers, intended for `update()`. They are true only in the script frame where the event occurred, matching `input.pressed()` behavior. Use a stable `logicName` for widgets controlled by code.

### `gui.widgetClicked(ref, state = 'click')`

Returns `true` when the widget emits `state`. The default is `click`. The `over` state is continuous and remains true while the cursor is over the enabled widget.

```js
if (gui.widgetClicked('btn_confirm')) console.log('clicked');
if (gui.widgetClicked('btn_confirm', 'hold')) console.log('holding');
if (gui.widgetClicked('btn_confirm', 'released')) console.log('released');
if (gui.widgetClicked('btn_confirm', 'over')) console.log('cursor over button');
```

`gui.widgetClicked(ref, 'over')` is equivalent to `gui.isWidgetHovered(ref)`. Unlike `click` and `released`, it can remain true across multiple update frames.

### `gui.widgetReleased(ref)`

Returns `true` in the frame where an active pointer press is released.

### `gui.widgetHeld(ref)`

Returns `true` while a held widget emits its continuous hold event.

### `gui.isWidgetPressed(ref)` / `gui.isWidgetHovered(ref)` / `gui.isWidgetFocused(ref)`

Return the current state of the widget. `isWidgetPressed()` is available for button widgets; hover and focus are useful for visual/state-driven interface behavior.

### `gui.widgetEvent(ref, state)`

Generic version for the same event states accepted by `widgetClicked`:

- `click`, `pressed`, `hold`, `released`, `over`
- `focus`, `blur`, `input`, `change`
- `submit`, `cancel`
- `focus-changed`, `navigate`
- `widget-created`, `widget-destroyed`

```js
if (gui.widgetEvent('btn_confirm', 'submit')) {
  gui.getWidget('status').text = 'Confirmed';
}
```

### `gui.getLastWidgetEvent(ref?)`

Returns the latest event in the current script frame, including `state`, `logicName`, `action`, and `widget`; returns `null` when there is no event.

For immediate callback handling, an entire JavaScript script can implement `onGUIClick(guiEvent)`. A widget attachment can also select one isolated function with execution mode `On Click`. Polling with `gui.widgetClicked()` is preferable when the decision belongs in `update()`.

## Listing Interfaces and Widgets

`gui.getInterfaceList()` returns every GUI Editor interface. Each result exposes `id`, `name`, `layer`, `visible`, `interactive`, `widgetCount`, and `rootWidgetCount`, and can be passed directly to interface methods.

```js
for (const guiInterface of gui.getInterfaceList()) {
  gui.setInterfaceVisible(guiInterface, false);
}

const pauseMenu = gui.getInterface('PauseMenu');
if (pauseMenu) {
  gui.setInterfaceVisible(pauseMenu, true);
}
```

`gui.getWidgetList(interfaceRef)` returns the widgets belonging to one interface. Omitting the interface returns widgets from every interface.

```js
for (const widget of gui.getWidgetList('PauseMenu')) {
  console.log(widget.name, widget.type, widget.visible);

  if (widget.type === 'button') {
    widget.enabled = false;
  }
}
```

Widget filters support `type`, `visibleOnly`, `enabledOnly`, `interactiveOnly`, and `rootOnly`:

```js
const buttons = gui.getWidgetList('Inventory', {
  type: 'button',
  visibleOnly: true
});

const labels = gui.getWidgetsByType('label', 'Inventory');
```

Related helpers are `getInterfaceCount()`, `isInterfaceVisible()`, `getWidgetCount()`, `getWidgetByIndex()`, `getWidgetByName()`, `getWidgetType()`, and `isWidgetType()`.

## Core Widget Methods

- `gui.getWidget(ref)`, `gui.getWidgetParent(ref)`, `gui.getWidgetChildList(ref)` and the child/index helpers inspect the hierarchy.
- `gui.getWidgetVariable(ref, name, fallback)`, `setWidgetVariable(...)`, `hasWidgetVariable(...)`, and `getWidgetVariableNames(...)` access variables configured in the widget Inspector.
- Widget references expose live `text`, `visible`, `enabled`, and `interactive` properties.
- `gui.setWidgetStyleState(ref, state)` provides visual-state suggestions: `normal`, `over`, `click`, `idle`, `on`, and `off`.
- `gui.setWidgetColor(ref, field, color)`, `gui.setWidgetClass(ref, className)`, and `gui.animateWidget(ref, options)` handle presentation operations beyond direct fields.

Setting `widget.visible = false` hides the widget and prevents it from receiving
pointer interaction. Set it back to `true` to show it and make it eligible for
interaction again. Its interface and parent hierarchy must also be visible, and
the widget must still be enabled and interactive.

```js
const useButton = gui.getWidget('btn_use');
useButton.visible = false; // Hidden; cannot receive pointer interaction.
useButton.visible = true;  // Visible and eligible for interaction again.
```

## Widget Values and Layout

The script equivalent of the **GET WIDGET VALUE** and **SET WIDGET VALUE** Logic Nodes is:

```js
gui.setWidgetValue('inventory_panel', 'Position X', 120);
gui.setWidgetValue('inventory_panel', 'Scale X', 1.2);
gui.setWidgetValue('inventory_panel', 'Opacity', 0.9);

const x = gui.getWidgetValue('inventory_panel', 'Position X');
const opacity = gui.getWidgetValue('inventory_panel', 'Opacity');
```

The field name is the same string shown in the Logic Node. Autocomplete accepts these exact names:

| Logic Node field | Direct live property | Value |
| --- | --- | --- |
| `Position X`, `Position Y` | `x`, `y` or `position.x`, `position.y` | Local GUI pixels |
| `Width`, `Height` | `width`, `height` or `size.x`, `size.y` | Local GUI pixels, minimum `1` |
| `Rotation` | `rotation` | Clockwise degrees |
| `Scale X`, `Scale Y` | `scaleX`, `scaleY` or `scale.x`, `scale.y` | Local scale, minimum `0.01` |
| `Opacity` | `opacity` | Normalized `0..1` |
| `Pivot X`, `Pivot Y` | `pivotX`, `pivotY` or `pivot.x`, `pivot.y` | Normalized `0..1` |
| `Text` | `text` | Text string |
| `Value` | `value` | Slider/Progress Bar value, clamped to its configured range |
| `Checked` | `checked` | Switch state; the generic getter returns `0` or `1` |
| `Active Tab` | `activeTabIndex` | Zero-based tab index |
| `Active Option` | `activeOptionIndex` | Zero-based dropdown option; `-1` clears it |

`gui.getWidget()` is the shorter alternative. It returns a live reference whose assignments immediately update layout, rendering, and interaction state.

| Property | Meaning |
| --- | --- |
| `position.x`, `position.y` or `x`, `y` | Local GUI-pixel offset relative to the anchor and parent |
| `size.x`, `size.y` or `width`, `height` | Local GUI-pixel size, minimum `1` |
| `rotation` | Clockwise rotation in degrees |
| `scale.x`, `scale.y` or `scaleX`, `scaleY` | Local scale, minimum `0.01` |
| `opacity` | Normalized `0..1` |
| `pivot.x`, `pivot.y` | Normalized `0..1` |
| `text` | Widget text |
| `value` | Slider/progress value, clamped to its configured range |
| `checked` | Switch state |
| `activeTabIndex` | Zero-based tab index |
| `activeOptionIndex` | Zero-based dropdown option; `-1` clears the selection |

```js
const panel = gui.getWidget('inventory_panel');
panel.position = { x: 120, y: 48 };
panel.size = { x: 420, y: 260 };
panel.rotation = 8;
panel.opacity = 0.9;

const x = panel.position.x;
const rect = gui.getWidgetRect('inventory_panel');
```

Both forms call the same runtime behavior. Use `setWidgetValue()` when translating a Logic Node directly or when the field is selected dynamically; use live properties for ordinary scripts.

`getWidgetRect()` returns GUI reference-viewport coordinates. `getWidgetScreenRect()` returns actual browser/window pixel coordinates.

Appearance fields remain under `widget.appearance`, `widget.background`, and the Texture Layer accessors. Specialized helpers remain available when they perform extra logic, such as normalized slider/progress operations, animation, focus, scrolling, and hierarchy changes.

## Appearance and Texture Layers

`gui.getWidget()` returns a live widget reference with appearance accessors. Changes refresh the widget immediately:

```js
const button = gui.getWidget('btn_inventory');

// First Texture Layer shortcuts. Frame values are zero-based.
button.background.textureLayers.frameIndex = 20;
button.background.textureLayers.startFrame = 8;
button.background.textureLayers.endFrame = 23;
button.background.textureLayers.fps = 12;

// Hover and click color fields have independent Texture Layer lists.
button.hoverColor.textureLayers[0].frameIndex = 3;
button.clickColor.textureLayers[0].texturePath = 'textures/gui/click.png';

// Change the actual color-picker value.
button.background.value = '#263449';
button.hoverColor.value = '#38577c';
```

`textureLayers.frameIndex` is shorthand for `textureLayers[0].frameIndex`. Use `get(index)`, `[index]`, `add(layer)`, `remove(index)`, `clear()`, or `toArray()` when a field has multiple layers.

Any Inspector appearance field can be addressed by name or dotted path:

```js
button.appearance.set('buttonStates.over.backgroundColor', '#4d93ff');
const hover = button.appearance.get('buttonStates.over.backgroundColor');
const hoverLayers = button.appearance.textureLayers('buttonStates.over.backgroundColor');
```

The same operations are available without retaining a widget object:

```js
gui.setWidgetAppearance('btn_inventory', 'hoverColor', '#4d93ff');
gui.setWidgetTextureLayerProperty('btn_inventory', 'hoverColor', 0, 'frameIndex', 5);

const frame = gui.getWidgetTextureLayerProperty(
  'btn_inventory',
  'hoverColor',
  0,
  'frameIndex',
  0
);
```

Common aliases are `background`, `hoverColor`, `clickColor`, `textColor`, and `border`. Exact paths remain available for every other color picker.

## Runtime Data vs. Visible Properties

`gui.setWidgetData(ref, key, value)` stores cloned, widget-local runtime metadata. It does **not** change position, size, text, colors, or appearance.

```js
gui.setWidgetData('item_slot', 'itemId', 'potion');
gui.setWidgetData('item_slot', 'amount', 3);

const itemId = gui.getWidgetData('item_slot', 'itemId', '');
gui.clearWidgetData('item_slot', 'amount'); // One key
gui.clearWidgetData('item_slot');           // All runtime data
```

Use `applyDataToWidget()` when object data should immediately update widget content or state:

```js
gui.applyDataToWidget('health_bar', {
  value: 75,
  minValue: 0,
  maxValue: 100,
  visible: true
});
```

Stable fields are `text`, `value`, `checked`, `visible`, `enabled`, `opacity`, `color`, `textColor`, `background`, `backgroundColor`, `texture`, `texturePath`, `sprite`, `minValue`, and `maxValue`.

Bindings can read dotted paths:

```js
gui.bindWidgetField('health_bar', 'player.health', 'value');
gui.bindWidgetField('health_label', 'player.healthText', 'text');

const data = {
  player: {
    health: 75,
    healthText: '75 / 100'
  }
};

gui.applyDataToWidget('health_bar', data);
gui.applyDataToWidget('health_label', data);
```

## Colors and Animation

`gui.setWidgetColor(ref, field, color)` accepts CSS color strings. Autocomplete exposes:

- `backgroundColor` / `background`
- `color` / `text`
- `borderColor`, `fillColor`
- `checkedColor`, `uncheckedColor`
- `thumbColor`, `trackColor`

```js
gui.setWidgetColor('health_bar', 'fillColor', '#e5484d');
gui.setWidgetColor('title', 'color', 'rgba(255, 255, 255, 0.9)');
gui.getWidget('overlay').opacity = 0.75;
```

`animateWidget()` animates local position, opacity, and scale. `duration` is measured in seconds; `easing` is `linear` or `smooth`.

```js
gui.animateWidget('pause_panel', {
  x: 80,
  y: 40,
  opacity: 1,
  scaleX: 1,
  scaleY: 1,
  duration: 0.25,
  easing: 'smooth'
});
```

## Scrolling Panels and Grid Layouts

### Selection indicator

`gui.selectionIndicator(indicator, selected)` centers a decorative widget over
the selected widget, even when they have different parents, anchors, or pivots.
Create the indicator in the GUI Editor and keep the selected item in your menu
script. The function positions the visual only: it does not handle directional
input, change GUI focus, or activate the selected item. It makes the indicator
non-interactive so mouse clicks reach the item beneath it.

```js
const grid = gui.getWidget('inventory_grid');
const indicator = gui.getWidget('inventory_item_cursor');
const selected = gui.getGridLayoutWidgetChildByIndex(grid, selectedIndex);
gui.selectionIndicator(indicator, selected, true, grid);

// No current selection: hide the indicator.
gui.selectionIndicator(indicator, null);
```

The optional third argument `reveal` defaults to `false`; when enabled, it
scrolls the selected direct child into view before positioning. The optional
fourth argument `scrollParent` defaults to the selected widget's immediate
parent. Call again after a selection or layout/scroll change if the
indicator needs to follow it. The function returns `true` when it positioned
the indicator; invalid, hidden, or cross-interface selections hide it and
return `false`.

Use `scrollWidgetToChild()` when keyboard or controller navigation selects a
child that may be outside the visible part of a Panel or Grid Layout:

```js
const grid = gui.getWidget('inventory_grid');
const selectedSlot = gui.getGridLayoutWidgetChildByIndex(grid, selectedIndex);

if (selectedSlot) {
  // Default "nearest": moves only enough to make the complete slot visible.
  gui.scrollWidgetToChild(grid, selectedSlot);
}
```

Use `{ align: 'center' }` as the third argument to center the child. The related
methods are:

| Method | Purpose |
| --- | --- |
| `scrollWidgetToChild(parent, child, options?)` | Reveals a direct child with `nearest` or `center` alignment. |
| `scrollWidgetBy(ref, dx, dy, options?)` | Moves by GUI pixels; `{ page: true }` interprets the values as viewport pages. |
| `setWidgetScroll(ref, { x, y })` | Sets absolute GUI-pixel positions; `{ percent: true }` interprets `x` and `y` as normalized `0..1` values. |
| `getWidgetScroll(ref)` | Returns `x`, `y`, `maxX`, `maxY`, `percentX`, and `percentY`. |
| `getVisibleChildRange(ref)` | Returns `start`, `end`, `count`, and the `visible` child references. |

```js
gui.setWidgetScroll(grid, { y: 0.75, percent: true });
gui.scrollWidgetBy(grid, 0, 1, { page: true });

const scroll = gui.getWidgetScroll(grid);
console.log(scroll.y, scroll.maxY, scroll.percentY);
```

Runtime relayouts preserve scroll while children are created, destroyed, or
temporarily hidden. A shorter final layout is limited to its new maximum instead
of resetting unconditionally to the beginning.

## Specific Widgets

- Slider: the Inspector **Value** field is `gui.getWidget(ref).value`. Use
  `getSliderWidgetPercent()` / `setSliderWidgetPercent()` only for a normalized
  `0..1` position.
- Progress Bar: the Inspector **Value** field is `gui.getWidget(ref).value`.
  Normalized fill uses `getProgressBarWidgetPercent()` /
  `setProgressBarWidgetPercent()`; range setters are
  `setProgressBarWidgetMin()` and `setProgressBarWidgetMax()`.
- Switch: the Inspector **Checked** field is `gui.getWidget(ref).checked`.
- Text Input: entered content is the live `gui.getWidget(ref).text` property. It
  can be read, assigned, or cleared without rebuilding the GUI.
- Tabs: selection is the zero-based `gui.getWidget(ref).activeTabIndex`.
- Dropdown: selection is the zero-based `activeOptionIndex`; `-1` means none.
- Sprite: `gui.setSpriteWidgetSimpleTexture(ref, texturePath)` (or the equivalent `setSpriteWidgetTexture`) overrides the Inspector's Composite layers while the path is non-empty. Pass `""` to show those layers again. Animation, frame/FPS/loop/flip, and playback controls apply to the simple texture.
- 3D Viewer: switch between a `.model` asset and a live scene object, then use
  the scene animation or a separate `.action`. See
  [3D Viewer Widget](../editor/3d-viewer.md).
- Grid Layout: child helpers and `gui.setGridLayoutSettings(...)`. The Inspector
  **Direction** field keeps the original child order and anchors the resulting
  block either to the top or to the bottom.
- Directional Pad: read `widget.directionX`, `widget.directionY`, `widget.direction`, or `gui.getDirectionalPadState(widget)`. Values are normalized from `-1` to `1`; upward movement is negative Y. See the [complete Directional Pad guide](../editor/directional-pad.md) for activation-area setup, events, multitouch, and Android usage.
- Gesture Pad: one finger drives `widget.dragX`/`dragY`; two or more fingers drive `panX`/`panY`, `zoom`, and `rotation`. Every output is a current-frame `-1..1` input where `0` is neutral. See the [complete Gesture Pad guide](../editor/gesture-pad.md).

```js
const slider = gui.getWidget('volume_slider');
const actualValue = slider.value;
const normalizedPercent = gui.getSliderWidgetPercent(slider);

const switchWidget = gui.getWidget('music_switch');
const checked = switchWidget.checked;
```

### Gesture Pad

Gesture Pad is an invisible touch area. One finger measures drag; two or more
measure pan, pinch zoom, and rotation. It does not control a camera or object
automatically.

Use the live widget properties when reading input every frame:

```js
const pad = gui.getWidget('camera_gestures');

if (pad?.active) {
  const lookX = pad.dragX;       // One finger: -1 left, 1 right
  const lookY = pad.dragY;       // One finger: -1 up, 1 down
  const panX = pad.panX;         // Two or more fingers
  const panY = pad.panY;
  const zoomInput = pad.zoom;    // -1 together, 1 apart
  const rotationInput = pad.rotation; // -1 counter-clockwise, 1 clockwise
}
```

| Method | Return value |
| --- | --- |
| `getGesturePadState(ref)` | Complete normalized snapshot containing active state, touch count, drag, pan, zoom, and rotation. |
| `getGesturePadDragX(ref)` | One-finger horizontal drag input from `-1` to `1`. |
| `getGesturePadDragY(ref)` | One-finger vertical drag input from `-1` to `1`. |
| `getGesturePadPanX(ref)` | Multi-touch horizontal pan input from `-1` to `1`. |
| `getGesturePadPanY(ref)` | Multi-touch vertical pan input from `-1` to `1`. |
| `getGesturePadZoom(ref)` | Current signed zoom input from `-1` to `1`; `0` is neutral. |
| `getGesturePadRotation(ref)` | Current signed rotation input from `-1` to `1`. |

The snapshot returned by `getGesturePadState()` contains:

```js
{
  active,
  touchCount,
  dragX,
  dragY,
  panX,
  panY,
  zoom,
  rotation
}
```

All gesture values represent only movement received during the current frame
and automatically return to `0`. See the
[Gesture Pad guide](../editor/gesture-pad.md) for the gesture lifecycle, Xray
behavior, numeric examples, JavaScript/Python usage, and troubleshooting.

### 3D Viewer

Use the dedicated methods for changes that must reload a model or animation:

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
gui.set3DViewerWidgetAnimation(preview, 'actions/idle.action', { mode: 'action' });

// Return to the animation currently playing on the scene object.
gui.set3DViewerWidgetAnimation(preview, '', { mode: 'scene' });
```

| Method | Result |
| --- | --- |
| `set3DViewerWidgetModel(ref, modelPath)` | Switches to Model Asset mode and loads the project-relative `.model`. |
| `set3DViewerWidgetSceneObject(ref, objectReference)` | Switches to Scene Object mode. Accepts an object, name, UUID, or `null` to clear it. |
| `set3DViewerWidgetAnimation(ref, actionPath?, options?)` | Selects the `.action`; options accept `mode`, `play`, `loop`, and `speed`. |
| `set3DViewerWidgetAnimationSpeed(ref, speed)` | Sets the animation multiplier from `0` to `100`. |
| `set3DViewerWidgetLoop(ref, loop)` | Changes looping. |
| `set3DViewerWidgetPlayback(ref, isPlaying)` | Plays or pauses the selected `.action`. |

For Scene Object mode, `{ mode: 'scene' }` mirrors the live scene pose and
`{ mode: 'action' }` plays the selected `.action` while keeping live materials,
visibility, and `replaceMesh()` changes. Camera fields are available through
the live widget reference; all remaining View and appearance fields can use
`setWidgetAppearance()`.

See [3D Viewer Widget](../editor/3d-viewer.md) for Inspector settings, performance
behavior, and complete JavaScript/Python examples.

### Text Input

The Text Input Inspector has three **Input Mode** values:

- `Disabled`: displays the field but rejects keyboard input and focus.
- `When Focused`: accepts input only after a click, Auto Focus, or `focus()` call.
- `Always`: accepts keyboard characters while the game window is active even
  when the HTML input itself is not focused. If several widgets use `Always`,
  the GUI-focused one has priority; otherwise the first visible one is used.

**Auto Focus** focuses the input when it becomes visible. The runtime restores
that focus if another GUI change rebuilds the interface. Input capture is
event-driven and does not run a text-input polling loop in `update()`.

**Consume Keyboard Input** is enabled by default. While enabled, keys accepted
by the Text Input are not exposed to gameplay keyboard methods or Input
Mappings. Disable it when the same key must both type into the field and reach
`input.keyboardPressed()`, `input.keyboardDown()`, or a mapped action.

```js
const playerName = gui.getWidget('player_name');

playerName.text = 'Jairo';       // Edit
console.log(playerName.text);    // Read
playerName.clear();              // Clear and emit "input"
playerName.focus(true);          // Focus and select all
playerName.blur();

playerName.inputMode = 'always';
playerName.autoFocus = true;
playerName.consumeKeyboardInput = false; // Text Input and gameplay both receive keys
const ownsKeyboardFocus = playerName.focused;
```

The namespace equivalents are `gui.focusTextInput(ref, selectAll)`,
`gui.blurTextInput(ref)`, `gui.clearTextInput(ref)`, and
`gui.isTextInputFocused(ref)`. Poll `input`, `change`, `submit`, `cancel`,
`focus`, and `blur` with `gui.widgetEvent(ref, state)`. Enter emits `submit`;
Escape emits `cancel`.

For Python examples and the complete per-type property table, see
[Python Widget Property Reference](../python/widget-properties.md).

## Creation, Layout, and Focus

- Create/destroy: `gui.createWidget(options)`, `gui.createWidgetFromPrefab(...)`, `gui.cloneWidget(...)`, `gui.destroyWidget(ref)`, and `gui.clearWidgetChildren(ref)`.
- Hierarchy/layout: `gui.setWidgetParent(...)`, sibling-index methods, `gui.refreshWidgetLayout(...)`, rectangle helpers, and scrolling methods.
- Focus/navigation: `gui.setFocusedWidget(...)`, `gui.moveGuiFocus(...)`, `gui.setFocusNavigation(...)`, `gui.activateFocusedWidget(...)`, and input/UI context methods.

## Interfaces and Cursor

- `gui.setInterface(ref)` shows only one non-Keep interface. Interfaces marked **Keep** in the GUI Editor preserve their current visibility.
- `gui.addInterface(ref)`, `gui.removeInterface(ref)`, and `gui.setInterfaceVisible(ref, visible)` manage overlays.
- `gui.setCursorVisible(visible)`, `gui.setCursor(texturePath)`, `gui.setMousePosition(x, y)`, and `gui.getMousePosition()` control the runtime cursor.
- `gui.sendWidgetMessage(widget, messageName, content?, options?)` sends a message only to scripts attached to a widget.

`logic` still contains the underlying methods, but new scripts should use `gui` so UI code remains grouped and easy to discover.

`gui.createWidgetFromPrefab(prefabNameOrId, parentRef?, idPrefix?, interfaceRef?)` deep-clones the saved Widget Prefab as an independent runtime hierarchy and returns the created root widget directly. It uses ordinary positional parameters rather than an options object. The returned widget and its Inspector variables can be changed immediately without modifying the prefab or any other clone; descendants are available through the widget hierarchy methods. `gui.cloneWidget(...)` performs the same kind of independent copy from an existing live widget.

See [Simple Inventory from a Widget Prefab](api-gui-dynamic-widgets.md#_6-simple-inventory-from-a-widget-prefab) for complete Python and JavaScript examples that create multiple slots, change variables on each clone, and drive a Texture Layer through a retained property binding.

## Widget Inspector Variables

Inside a script attached to the widget itself, the script owner exposes the same variable helpers as a GameObject:

```js
function showPrice() {
  const price = self.getVariable('Price', 0);
  self.setVariable('Price', price + 1);
}
```

From another object or widget, use the explicit GUI API:

```js
const price = gui.getWidgetVariable('shop_button', 'Price', 0);
gui.setWidgetVariable('shop_button', 'Price', price + 1);

const leftBar = gui.getWidget('leftBar');
leftBar['percent'] += 0.1;
leftBar['locked'] = true;
```

Widget references returned by `gui.getWidget()` and the widget list/hierarchy functions expose configured Inspector variables directly through brackets. Reads and writes use a cached variable-name lookup and preserve the configured type. Setters and indexed access only update variables already defined in the widget Inspector. If a variable name conflicts with a native widget property such as `name`, use `getWidgetVariable()` and `setWidgetVariable()` explicitly.

For Python syntax and widget examples, see [Python: GUI and Widgets](../python/gui.md)
and [Python Widget Property Reference](../python/widget-properties.md).
