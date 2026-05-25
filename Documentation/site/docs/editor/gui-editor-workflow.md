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
- `tabs`, `dropdown`, `text-input` only when needed.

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
- [GUI Components and States](/editor/gui-components-and-states)
- [GUI Runtime Integration](/editor/gui-runtime-integration)
