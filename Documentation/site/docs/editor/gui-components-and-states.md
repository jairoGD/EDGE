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

- `progress-bar`
Use for health, stamina, loading, cooldown progress.

- `slider`
Use for adjustable values (volume, sensitivity, brightness).

- `switch`
Use for on/off settings (fullscreen, invert Y, vibration).

- `tabs`
Use to split content into sections inside one screen.

- `dropdown`
Use when there are many options and space is limited.

- `text-input`
Use for text entry (player name, search, custom seed).

- `grid-layout`
Use to auto-place repeated children (inventory slots, item grids).

- `mask`
Use to clip child visuals to a shape/area.

## Interaction States That Matter

For interactive widgets (especially buttons), style these states clearly:

- Normal: default look.
- Hover/Over: pointer is on it.
- Click/Pressed: user is pressing it.
- Disabled: widget is visible but cannot be used.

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

## See Also

- [GUI Editor Workflow](/editor/gui-editor-workflow)
- [GUI Runtime Integration](/editor/gui-runtime-integration)
