# GUI Editor Overview

The GUI Editor is where you create your in-game UI: HUD, menus, dialogue panels, and interactive screens.

## What You Build Here

- HUD elements (health, ammo, stamina, objective text).
- Menus (pause, options, inventory, settings).
- Interaction UI (dialogue choices, prompts, buttons, tabs, dropdowns).

## The 3 Areas You Use Most

1. Outliner
- Shows interfaces and widget hierarchy.
- Use it to organize parents/children and reorder elements.

2. Stage
- Visual canvas where you position and resize widgets.
- This is your direct "what the player sees" area.

3. Inspector
- Edit properties of the selected widget (size, colors, text, anchor, behavior).
- Use this to style and configure interaction.

## Core Concepts (User-Focused)

- Interface: a top-level UI layer (for example `HUD`, `PauseMenu`, `Inventory`).
- Widget: a UI element (button, label, panel, sprite, slider, switch, etc.).
- Layer order: interfaces with higher visual priority should be placed above others.
- Anchor and pivot: controls how elements stay positioned across different resolutions.
- `logicName`: the identifier used by Logic Editor/runtime to find a widget.

## Available Widget Types

The editor supports these widget types:

- `button`
- `label`
- `panel`
- `sprite`
- `mask`
- `grid-layout`
- `slider`
- `progress-bar`
- `switch`
- `tabs`
- `text-input`
- `dropdown`

## Quick Start

1. Create an interface for your screen (`HUD`, `PauseMenu`, etc.).
2. Add root panels first, then add child widgets inside them.
3. Set anchor presets before fine positioning.
4. Fill `logicName` for widgets you want to control via logic.
5. Save and test in play mode.

## See Also

- [GUI Editor Workflow](/editor/gui-editor-workflow)
- [GUI Components and States](/editor/gui-components-and-states)
- [GUI Runtime Integration](/editor/gui-runtime-integration)
