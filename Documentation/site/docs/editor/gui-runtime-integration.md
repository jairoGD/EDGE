# GUI Runtime Integration

This is how your GUI stops being "just visuals" and starts reacting to gameplay.

## Main Goal

Connect widgets to game logic so you can:

- Show live values (HP, ammo, objective text).
- React to player input (button click, switch change).
- Open/close interfaces based on game state.

## What to Configure in the GUI Editor

1. Set a unique `logicName` on runtime-controlled widgets.
2. Keep names stable (renaming later can break bindings).
3. Separate static decoration from functional widgets.

## Common Runtime Tasks

### 1. Update text at runtime
Use logic to set widget text for:

- quest text
- ammo count
- interaction prompts

### 2. Update values (bars/sliders/switches)
Use logic to set/get values for:

- health/stamina progress bars
- option sliders
- on/off toggles

### 3. Show/hide widgets
Use visibility control for:

- contextual prompts
- temporary warnings
- combat-only HUD elements

### 4. Enable/disable interactions
Keep widgets visible but non-interactive when needed (cooldown, locked action, unavailable option).

### 5. React to clicks
Handle GUI events in logic (for example with GUI click/event nodes), then route to gameplay actions.

## Interface-Level Control

You can manage whole interfaces at runtime (set/add/remove) for flows like:

- switching from HUD to Pause Menu
- opening inventory overlay
- returning to gameplay UI

## Practical Rules That Prevent Bugs

1. Use one source of truth for important values (HP, ammo, objective state).
2. Do not drive the same widget from multiple unrelated logic chains.
3. Keep naming consistent across GUI and Logic Editor.
4. Test every interactive screen in play mode, not only in editor preview.

## Quick Troubleshooting

- Widget does not update:
Check `logicName`, then confirm your logic path is running.

- Click does nothing:
Check if widget/interface is visible and interactive, and if event logic is connected.

- Wrong widget updates:
Check duplicate or reused `logicName`.

## See Also

- [GUI Editor Overview](/editor/gui-editor-overview)
- [GUI Editor Workflow](/editor/gui-editor-workflow)
- [Logic Editor Concepts](/editor/logic-editor)
