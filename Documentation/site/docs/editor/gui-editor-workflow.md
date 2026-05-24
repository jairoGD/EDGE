# GUI Editor Workflow

Use this workflow when building a new UI screen, from first layout to playable result.

## Recommended Order

1. Define screen purpose
- Decide exactly what the screen does: display info, receive input, or both.
- Keep one clear purpose per interface.

2. Create interface structure first
- Add top-level interface (example: `HUD` or `PauseMenu`).
- Add base containers (`panel`) before small elements.
- Build parent/child hierarchy early (it avoids layout chaos later).

3. Place and anchor major blocks
- Set anchor presets first (corners/center).
- Then adjust size and offset.
- Validate at more than one resolution before adding details.

4. Add functional widgets
- Labels for text values.
- Buttons for actions.
- Progress bars/sliders/switches where needed.
- Tabs/dropdown/text-input only when the flow really needs them.

5. Style states and readability
- Make hover/click/disabled states visually obvious.
- Check text contrast and font size for readability.
- Keep spacing and radius consistent across the same screen.

6. Connect to gameplay
- Assign `logicName` to widgets controlled by logic.
- Use logic nodes to update values (text, percent, visibility, enabled state).
- Wire button/switch events to gameplay actions.

7. Test in play mode
- Confirm click/toggle behavior.
- Confirm values update during gameplay.
- Confirm no overlap or clipping in different aspect ratios.

## Practical Checklist Before Shipping a Screen

1. UI still works on your target resolutions.
2. Important actions are reachable in one or two clicks.
3. There are no hidden widgets blocking clicks.
4. Every runtime-controlled widget has a unique `logicName`.
5. Disabled/locked controls look clearly non-interactive.

## Useful Editing Shortcuts

- `Ctrl/Cmd + C`: copy selected widget.
- `Ctrl/Cmd + V`: paste widget.
- `Shift + D`: duplicate widget.
- `Delete` / `Backspace`: delete selected widget(s).
- `Esc`: clear current selection.

## See Also

- [GUI Editor Overview](/editor/gui-editor-overview)
- [GUI Components and States](/editor/gui-components-and-states)
