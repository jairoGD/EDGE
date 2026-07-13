# GUI API Reference

This page documents runtime GUI scripting through `logic` APIs.

## Quick Start

```js
function updateHUD(hp, maxHp) {
  const percent = maxHp > 0 ? hp / maxHp : 0;
  logic.setProgressBarWidgetPercent('hud_health_bar', percent);
  logic.setWidgetText('hud_health_text', `${Math.max(0, Math.floor(hp))}`);
}
```

## Widget References

Most GUI methods accept `ref` as:

- widget `id`
- widget `logicName`
- widget `name`
- widget ref object returned by `logic.getWidget(...)`

Resolution is flexible and supports common runtime lookup patterns.

## 1. Generic Widget Access

### `logic.getWidget(ref)`

Returns a normalized widget reference object (or `null`).

Useful fields include:

- `id`, `logicName`, `type`, `name`
- `text`, `value`, `checked`
- `activeTabIndex`, `activeTabName`
- `activeOptionIndex`, `activeOptionName`

### `logic.setWidgetText(ref, text)`

Sets widget text.

### `logic.getWidgetText(ref)`

Gets widget text (`string`).

## 2. Generic Value API

### `logic.getWidgetValue(ref, valueType)`
### `logic.setWidgetValue(ref, valueType, value)`

Supported `valueType` tokens:

- `position x`
- `position y`
- `width`
- `height`
- `rotation`
- `scale x`
- `scale y`
- `opacity`
- `pivot x`
- `pivot y`
- `text`
- `value`
- `checked`
- `active tab`
- `active option`

Notes:

- Tokens are normalized internally, so case/spacing variations are tolerated.
- Some setters are queued when widget is not ready yet, so they may return `true` before visual application.

## 3. Visibility and Interaction

### `logic.setWidgetVisible(ref, visible)`

Shows/hides a widget.

### `logic.setWidgetEnabled(ref, enabled)`

Enables/disables interaction.

## 4. Switch Widgets

### `logic.getSwitchWidgetValue(ref)`

Returns `boolean`.

### `logic.setSwitchWidgetValue(ref, checked)`

Sets switch checked state.

## 5. Slider Widgets

### `logic.getSliderWidgetPercent(ref)`

Returns normalized percent `0..1`.

### `logic.setSliderWidgetPercent(ref, percent)`

Sets slider by percent `0..1` (clamped and snapped by slider step when configured).

## 6. Grid Layout Widgets

### `logic.getGridLayoutWidgetChildCount(ref)`

Returns visible child count.

### `logic.getGridLayoutWidgetChildByIndex(ref, index)`

Returns child widget ref or `null`.

### `logic.getGridLayoutWidgetChildByName(ref, name)`

Returns child widget ref by `id/logicName/name` match or `null`.

## 7. Progress Bar Widgets

### `logic.getProgressBarWidgetPercent(ref)`

Returns normalized percent `0..1`.

### `logic.setProgressBarWidgetPercent(ref, percent)`

Sets progress by percent `0..1` (clamped, step-aware).

### `logic.getProgressBarWidgetFillEnd(ref)`

Returns fill endpoint in GUI container coordinates:

```js
{ x: number, y: number }
```

### `logic.setProgressBarWidgetMin(ref, minValue)`
### `logic.setProgressBarWidgetMax(ref, maxValue)`

Adjust range safely (engine auto-fixes invalid min/max ordering).

## 8. Sprite Widgets (GUI Sprite Animations)

### `logic.setSpriteWidgetTexture(ref, texturePath)`

Swaps the sprite widget texture at runtime (uses your `textures/` assets).

### `logic.setSpriteWidgetAnimation(ref, animationName)`

Sets active animation and starts playback.

### `logic.setSpriteWidgetFrameRange(ref, animationName, startFrame, endFrame)`

Sets animation frame range.

### `logic.setSpriteWidgetAnimationFps(ref, animationName, fps)`

Sets animation FPS (`>= 0.1` effective minimum).

### `logic.setSpriteWidgetLoop(ref, animationName, loop)`

Sets animation loop mode.

### `logic.setSpriteWidgetFlip(ref, flipX, flipY)`

Flips sprite widget rendering.

### `logic.getSpriteWidgetCurrentFrame(ref, animationName)`

Returns current frame (`number`).

### `logic.setSpriteWidgetFrame(ref, frame, options = {})`

Sets explicit frame (manual frame control).

Useful options:

- `animationRef`
- `pause`
- `resetElapsed`

### `logic.stopSpriteWidgetAnimation(ref, animationName)`

Stops animation and resets to start frame.

### `logic.setSpriteWidgetPlayback(ref, isPlaying, options = {})`

Pauses/resumes sprite widget animation.

Useful options:

- `animationRef`
- `restart`
- `resetToStart`

## 9. Interface-Level Control

### `logic.setInterface(ref)`

Shows only this interface (hides others).

### `logic.addInterface(ref)`

Shows interface without hiding others.

### `logic.removeInterface(ref)`

Hides interface.

## 10. Cursor and Mouse Helpers

### `logic.setCursorVisible(visible)`

Shows/hides runtime cursor.

### `logic.setCursor(texturePath)`

Sets cursor texture path. Empty path resets to default cursor image.

### `logic.setMousePosition(x, y)`

Sets cursor/mouse position (clamped to canvas bounds when GUI manager is active).

### `logic.getMousePosition()`

Returns:

```js
{ x: number, y: number }
```

## 11. Practical Tips

- Prefer stable `logicName` for runtime-controlled widgets.
- Use one logic flow per important widget to avoid conflicting writes.
- For sliders/progress bars, work in `0..1` percent space for simple gameplay math.
- Use `setInterface` for full screen changes (HUD -> Pause), and `add/removeInterface` for overlays.
- If you attach logic directly to a widget, GUI nodes can use that widget as context when no explicit target is provided.
- In `.js` scripts, `onGUIClick(guiEvent)` handles click callbacks; for extended GUI event states (`hold`, `focus`, `input`, `change`, etc.), use logic-node event flow (`ON GUI CLICK` node).

## See Also

- [GUI Runtime Integration](/editor/gui-runtime-integration)
- [Sprite / 2D Animation API](/scripting/api-sprite)
- [Practical Recipes](/scripting/practical-recipes)
