# GUI Editor Workflow

Use this workflow to build a UI screen from layout to gameplay integration.

## Recommended Order

1. Define the screen role
- Decide if the interface is HUD, menu, popup, or input form.
- Keep one clear role per interface.

2. Build hierarchy first
- Create interface root (`HUD`, `PauseMenu`, etc.).
- Add structural `panel` widgets first.
- Add children after parents are in place.

3. Anchor before fine positioning
- Set anchors/pivot first.
- Then adjust width, height, and offsets.
- Validate layout at different aspect ratios.

4. Add functional widgets
- `label` for text.
- `button` for actions.
- `progress-bar`/`slider`/`switch` for values.
- `directional-pad` for floating analog touch input on mobile.
- `gesture-pad` for invisible one-finger drag plus multi-touch pan, pinch, and rotation.
- `tabs`, `popover`, `dropdown`, `text-input` only when needed.

5. Style interaction states
- Make hover/pressed/disabled clearly different.
- Keep text readable at real gameplay scale.
- Keep spacing/radius consistent on the same screen.

6. Choose runtime control model
- `logicName` + external logic (GameObject/global logic) for shared systems.
- Direct widget logic (widget `Logic` tab) for widget-local behavior.

7. Connect runtime behavior
- Use GUI nodes/scripts to update text, values, visibility, and enabled state.
- Bind interaction events (`click`, `hold`, `released`, `focus`, `blur`, `input`, `change`, `submit`) to gameplay actions.

8. Test in play mode
- Confirm interactions fire as expected.
- Confirm runtime updates target the correct widget.
- Confirm layout still works at your target resolutions.
- Validate your UI in the same resolution/aspect profile used by your Game Controller setup.

## Direct Widget Logic Workflow

1. Select the widget.
2. Open Inspector `Logic` tab.
3. Attach:
- `.logic` from `logics/` (and subfolders).
- `.js` from `scripts/` (and subfolders).
4. Enable/disable each attachment with its checkbox.
5. Test in play mode.

## Visual Variable Bindings

Widget properties can follow variables without requiring a script:

1. Right-click a supported field in the widget Inspector.
2. Choose `Set Variable...`.
3. Select `This Widget`, `Global Variable`, or `Game Object`.
4. Select the source variable and click `Apply`.

This works with common transform/state fields, appearance colors, and Texture Layer properties such as `Frame Index`, animation range, FPS, opacity, scale, and blend mode. A diamond and accent border identify bound fields.

Bindings are one-way: the variable controls the widget property. Applying a binding immediately replaces the field value in the editor, and later variable edits remain visible before play mode starts. The picker only lists compatible variables, preventing values such as dictionaries or vectors from being connected to numeric, Boolean, color, text, or asset-path fields.

During gameplay, bindings update when the variable changes rather than scanning every binding each frame. Existing bindings can be edited or removed from the field context menu or from `Logic > Property Bindings`.

## Texture Layer Preview

The Texture Layers window shows a correctly proportioned composite preview above the layer list. It combines the field's base color with every configured layer, including texture or solid `RGB` sources, opacity, blend modes, sprite-sheet frames, 9-slice settings, and animated playback. This makes button states such as hover, click, and disabled visible while editing, without starting play mode.

## Persistent Interfaces With Keep

Enable **Keep** in an interface Inspector when that interface must preserve its current visibility during `setInterface()` calls. This is useful for persistent overlays such as fades, loading screens, HUD layers, subtitles, and debug interfaces.

`setInterface()` continues to show the selected non-Keep interface and hide the other non-Keep interfaces. Every Keep interface is ignored and remains visible or hidden exactly as it was. `addInterface()`, `removeInterface()`, and `setInterfaceVisible()` can still change a Keep interface explicitly.

## Practical Checklist Before Shipping

1. Every runtime-controlled widget has a unique `logicName`.
2. No hidden/overlay widget is blocking clicks by accident.
3. Interactive states are visually clear.
4. Screen works in target resolutions/aspect ratios.
5. Ownership is clear: widget-local logic vs global/object logic.

## Useful Editing Shortcuts

- `Ctrl/Cmd + C`: copy selected widget.
- `Ctrl/Cmd + V`: paste widget.
- `Shift + D`: duplicate widget.
- `Delete` / `Backspace`: delete selected widget(s).
- `Esc`: clear selection.

## See Also

- [GUI Editor Overview](/editor/gui-editor-overview)
- [Directional Pad](/editor/directional-pad)
- [Gesture Pad](/editor/gesture-pad)
- [GUI Components and States](/editor/gui-components-and-states)
- [GUI Runtime Integration](/editor/gui-runtime-integration)
