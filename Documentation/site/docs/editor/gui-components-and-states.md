# GUI Components and States

This page helps you choose the right widget quickly and style interaction states clearly.

## Widget Types and When to Use Them

- `panel`
Use as container/background for sections. Start most screens with panels.

- `label`
Use for static or dynamic text (titles, counters, hints).

- `button`
Use for explicit actions (Play, Resume, Confirm, Buy).

- `sprite`
Use for image-based UI elements and icon animations.

- `3d-viewer`
Use for `.model` previews, inventory items, equipment, or a live scene object
such as the player character. See [3D Viewer Widget](3d-viewer.md).

- `html-viewer`
Use for a complete interface authored in HTML, CSS, and JavaScript. Add **HTML Viewer** from the GUI widget menu, then pick the project's HTML entry file in **HTML Source**. **New HTML Interface** creates `index.html`, `style.css`, and `main.js` in a folder under **Scripts**.

The GUI Editor shows the HTML and CSS preview. In **Play**, the viewer also runs JavaScript and provides the same `edge` API as gameplay scripts. Use relative paths for local scripts, stylesheets, and images.

Use the **Expand** anchor preset to fill the GUI canvas. To ship an interface with linked CSS, JavaScript, or images, export the game with **Pack project files** disabled so the browser can load the files by their relative URLs.

```js
const items = Object.entries(edge.globalvar.inventory ?? {});
const list = document.querySelector('#inventory');
list.replaceChildren(...items.map(([name, quantity]) => {
    const row = document.createElement('li');
    row.textContent = `${name} × ${quantity}`;
    return row;
}));
```

- `progress-bar`
Use for health, stamina, loading, cooldown progress.

- `slider`
Use for adjustable values (volume, sensitivity, brightness).

- `switch`
Use for on/off settings (fullscreen, invert Y, vibration).

- `tabs`
Use to split content into sections inside one screen.

- `dropdown`
Use for single-value selection. It shows the selected direct child and closes when an option is chosen.

- `popover`
Use for an expandable floating menu that contains arbitrary interactive widgets. It stays open while its children are used and closes when the trigger is pressed again or the pointer/touch presses anywhere outside its list.

- `text-input`
Use for text entry (player name, search, custom seed).

- `grid-layout`
Use to auto-place repeated children (inventory slots, item grids).

- `directional-pad`
Use for floating analog movement or aiming on touch screens. Its resizable
rectangle is the activation area; see [Directional Pad](directional-pad.md).

- `gesture-pad`
Use as an invisible touch area. One finger returns normalized drag; two or more
return normalized pan, pinch zoom, and rotation; see
[Gesture Pad](gesture-pad.md).

- `ui-selector`
Use as a visual cursor to navigate and activate the direct children of a Panel
or Grid Layout with Input Mappings; see [UI Selector](ui-selector.md).

- `mask`
Use to clip child visuals to a shape/area.

## Interaction States That Matter

For interactive widgets (especially buttons), style these states clearly:

- Normal: default look.
- Hover/Over: pointer is on it.
- Click/Pressed: user is pressing it.
- Disabled: widget is visible but cannot be used.
- Hidden: widget is not rendered and cannot receive pointer interaction. Turning
  visibility back on makes it eligible for interaction again.

If these states look too similar, players feel the UI is unresponsive.

## State Design Rules

1. Hover should be noticeable in less than one second.
2. Click state should give immediate feedback.
3. Disabled state should not look clickable.
4. Keep one visual language per screen (same radius, spacing, font scale).

## Naming Convention (Recommended)

- `hud_*` for gameplay HUD widgets.
- `menu_*` for pause/options/main menu widgets.
- `popup_*` for modal/temporary overlays.
- `btn_*`, `txt_*`, `bar_*`, `tabs_*` for quick scanning in Outliner.

## Logic-Friendly Setup

If a widget will be controlled by gameplay logic:

1. Give it a unique, stable `logicName`.
2. Avoid renaming it late in production.
3. Keep one clear purpose per widget (display value, receive click, etc.).

## Event-Friendly Setup

For interactive forms (especially `text-input`, `dropdown`, and settings widgets), plan events explicitly:

- `click`, `pressed`, `hold`, `released`, `cancel` for pointer interaction.
- `focus`, `blur` for input focus transitions.
- `input` for live typing/value preview.
- `change` for committed value changes.
- `submit` for final confirmation (for example Enter in text input).

This keeps UI logic predictable and avoids mixing one-shot actions with live-update actions.

## Text Input Settings

The Text Input tab in the Inspector groups its behavior settings:

- **Input Mode — Disabled:** show the field without accepting keyboard input.
- **Input Mode — When Focused:** accept text after the player clicks it or code calls `focus()`.
- **Input Mode — Always:** accept physical-keyboard text while the game window is active, even without element focus.
- **Auto Focus:** focus the field when it becomes visible.
- **Placeholder:** text shown while the field is empty.
- **Max Length:** maximum accepted character count; `0` means unlimited.

Use **When Focused** for normal forms. **Always** is useful for dedicated typing
screens or search widgets that must work immediately without a click. Runtime
scripts can read and assign `gui.getWidget(ref).text`, call `focus()`, `blur()`,
or `clear()`, and poll the `input`, `submit`, and `cancel` events.

## Widget-Local Runtime Logic

Any widget can have direct runtime attachments in Inspector `Logic` tab:

- `.logic` (from `logics/` and subfolders)
- `.js` (from `scripts/` and subfolders)

Use widget-local logic when behavior belongs only to that widget. Use external logic when behavior is shared across many widgets/interfaces.

## Sprite Widgets at Runtime

For `sprite` widgets, runtime control supports:

- animation selection and playback
- frame control (set/get frame, frame range, fps)
- loop and flip
- simple sprite texture swap (`SET SPRITE` or `gui.setSpriteWidgetSimpleTexture(...)`)

The **Texture** picker appears above **Composite** in the Sprite
Inspector. When it contains a texture, that texture is displayed instead of the
Base Color Texture Layers. The layers remain saved; clear Texture to show
the composite again. This makes Simple Texture a good fit for runtime-swapped
inventory icons while Composite remains available for layered visual effects.

## 3D Viewer Widgets at Runtime

For `3d-viewer` widgets, runtime control supports:

- changing the `.model` used by Model Asset mode
- changing the live object used by Scene Object mode
- mirroring the scene animation or selecting a separate `.action`
- play/pause, loop, and animation-speed control
- live scene materials, visibility, and `replaceMesh()` changes

The widgets share one low-cost WebGL renderer. See
[3D Viewer Widget](3d-viewer.md) for Inspector settings and JS/Python
examples.

## See Also

- [GUI Editor Workflow](gui-editor-workflow.md)
- [3D Viewer Widget](3d-viewer.md)
- [Directional Pad](directional-pad.md)
- [Gesture Pad](gesture-pad.md)
- [GUI Runtime Integration](gui-runtime-integration.md)
