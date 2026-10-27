# GUI Editor Overview

The GUI Editor is where you build all game UI: HUD, menus, popups, and interactive screens.

## What You Build Here

- Gameplay HUD (`HP`, ammo, stamina, objective text).
- Menus (pause, options, inventory, settings).
- Interactive UI (buttons, tabs, sliders, popovers, dropdowns, text input).

## Main Areas

1. Outliner
- Shows interfaces and widget hierarchy.
- Use it to create parent/child structure and reorder UI layers.

2. Stage
- Visual canvas where you place and resize widgets.
- This is your direct layout preview area.

3. Inspector
- Edits properties of the selected interface/widget.
- This is where you configure visuals, behavior, and runtime bindings.

## Core Concepts

- Interface: a top-level UI layer (`HUD`, `PauseMenu`, `Inventory`).
- Widget: one UI element (`button`, `label`, `sprite`, etc.).
- Layer order: top interfaces draw above lower ones.
- Anchor and pivot: keeps layout stable across different aspect ratios.
- `logicName`: runtime identifier used by nodes/scripts to target a widget.

## Widget Inspector Tabs

Each widget uses four tabs:

- `General`: base settings, naming, transform-related setup. **Dim When Disabled** is always available and controls whether the widget darkens when disabled; disabling a UI Selector leaves it visible but stops its input.
- `Appearance`: visual style (text, colors, sprites, states).
- `Type`: widget-specific behavior (for example slider, switch, tabs config).
- `Logic`: attach `.logic` and `.js` files directly to this widget.

## Logic Tab (Direct Widget Logic)

In the `Logic` tab, you can attach runtime files directly to a widget:

- `.logic` files from `logics/` (including subfolders).
- `.js` files from `scripts/` (including subfolders).

For each attached file you can:

- Enable/disable it with a checkbox.
- Open it for editing.
- Unlink it from the widget.

Important behavior:

- Attachments are stored per widget.
- You can keep same file names in different folders, because selection uses the full path.

## Available Widget Types

The `Add Widget` button and the Stage right-click menu organize widgets into the same four categories. Hover a category to open its widget submenu.

- `Layout`: Empty, Panel, Mask, Grid Layout, Tabs, Popover.
- `Display`: Label, Sprite, Progress Bar, 3D Viewer.
- `Controls`: Button, Slider, Switch, Text Input, Dropdown.
- `Game Input`: Directional Pad, Gesture Pad, UI Selector.

### UI Selector

Add a **UI Selector** to an interface, then choose a widget in its **UI Selector** Inspector tab under **Children Of**. During play, the selector starts on the first visible, enabled, interactive direct child. It follows mouse hover over those children and does not intercept clicks.

Choose Game Controller Actions for **Up**, **Down**, **Left**, **Right**, and **Confirm**. You can also choose horizontal and vertical Axes for an analog stick. The selected child receives hover just as it would under the mouse. Holding Confirm sends a left mouse press; releasing it sends a mouse release and click, so each widget uses its normal pointer behavior. Moving the selector while Confirm is held cancels that press. **Move Speed** controls the transition; `0` moves instantly. The selector's size, texture, background, and border can be edited in **General** and **Appearance**.

See [UI Selector](/editor/ui-selector) for setup, every Inspector field, input behavior, and troubleshooting.

## Quick Start

1. Create an interface (`HUD`, `PauseMenu`, etc.).
2. Add root `panel` widgets, then add child widgets.
3. Set anchors before detailed positioning.
4. Set unique `logicName` for runtime-controlled widgets.
5. If needed, attach `.logic`/`.js` directly in widget `Logic` tab.
6. Test in play mode.

## See Also

- [GUI Editor Workflow](/editor/gui-editor-workflow)
- [3D Viewer Widget](/editor/3d-viewer)
- [Directional Pad](/editor/directional-pad)
- [Gesture Pad](/editor/gesture-pad)
- [UI Selector](/editor/ui-selector)
- [GUI Components and States](/editor/gui-components-and-states)
- [GUI Runtime Integration](/editor/gui-runtime-integration)
