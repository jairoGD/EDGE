# Dynamic GUI Widgets

This page documents how to create, style, and manipulate GUI widgets entirely through runtime scripting using the `EDGE` API. This is particularly useful for generating dynamic menus, inventory grids, or any procedural UI element without relying strictly on the visual GUI Editor.

## Quick Start

```js
function start() {
    // Dynamically create a health bar
    const hpBar = EDGE.createWidget({
        type: 'progress-bar',
        logicName: 'dyn_health_bar',
        x: 20,
        y: 20,
        width: 300,
        height: 30,
        minValue: 0,
        maxValue: 100,
        value: 100,
        fillColor: '#2ecc71',
        backgroundColor: '#2c3e50'
    });
}

function onGUIClick(guiEvent) {
    if (guiEvent && guiEvent.logicName === 'btn_heal') {
        EDGE.setProgressBarWidgetPercent('dyn_health_bar', 1.0);
    }
}
```

## 1. Creating Widgets from Scratch

The primary function for instantiating new widgets via script is `EDGE.createWidget(options)`. This function creates a new widget within the current GUI context and returns its reference.

### `EDGE.createWidget(options)`

Returns a normalized widget reference object (or `null`), which can be used in other `EDGE.setWidget...` methods.

**Base Options Object Properties (Applicable to ALL widgets):**

- `type` *(string)*: The type of widget to create. Supported types are listed below. Default is `'panel'`.
- `name` *(string)*: The display name of the widget in the hierarchy.
- `logicName` *(string)*: A unique logical name, highly recommended for referencing the widget later in events or scripts.
- `x` *(number)*: The X (horizontal) position relative to its parent. Default is `120`.
- `y` *(number)*: The Y (vertical) position relative to its parent. Default is `120`.
- `width` *(number)*: The width of the widget.
- `height` *(number)*: The height of the widget.
- `parent` / `parentRef` *(string | ref)*: The `id`, `logicName`, `name`, or widget reference object of the parent. The new widget will be attached as a child.
- `interfaceName` / `interfaceRef` *(string)*: Used if `parent` is not provided. Attaches the widget directly to the specified GUI Interface (e.g., `'HUD'`).
- `visible` *(boolean)*: Whether the widget is visible upon creation. Default is `true`.
- `enabled` *(boolean)*: Whether the widget accepts interaction (e.g., clicks). Default is `true`.
- `pivot` *(number[])*: An array representing the normalized pivot point. Example: `[0.5, 0.5]` for center alignment.

---

## 2. Type-Specific Options

When specifying the `type` property in `EDGE.createWidget`, you can pass specific fields to the `options` object depending on the chosen type.

### `'panel'` / `'label'` / `'button'`
- `text` *(string)*: The initial text.

### `'slider'`
A draggable slider for controlling numeric values.
- `minValue` *(number)*: Minimum allowed value. Default `0`.
- `maxValue` *(number)*: Maximum allowed value. Default `1`.
- `value` *(number)*: Initial value.
- `step` *(number)*: The step increment size. `0` for continuous.
- `fillColor` *(string)*: Color of the filled track.
- `handleColor` *(string)*: Color of the draggable thumb handle.

### `'progress-bar'`
A fillable bar (e.g., health bar, loading bar).
- `minValue` *(number)*: Default `0`.
- `maxValue` *(number)*: Default `1`.
- `value` *(number)*: Initial fill value.
- `fillColor` *(string)*: Color of the filled progress portion.
- `progressFillMode` *(string)*: Example `'linear'`, `'radial'`.
- `progressDirection` *(string)*: Example `'left-to-right'`, `'clockwise'`.

### `'grid-layout'`
A container that automatically arranges its children in a grid (very useful for inventories).
- `gridConstraint` *(string)*: Layout constraint logic. Example `'fixed-columns'`, `'fixed-rows'`.
- `gridConstraintCount` *(number)*: Number of columns or rows. Default `4`.
- `gridStartAxis` *(string)*: `'horizontal'` or `'vertical'`.
- `gridPadding` *(number[])*: Array for padding `[top, right, bottom, left]`.
- `gridSpacing` *(number[])*: Array for spacing `[horizontal, vertical]`.
- `gridChildAlignment` *(number[])*: Inner alignment of child items. Ex: `[0.5, 0.5]`.

### `'switch'` (or `'checkbox'`, `'toggle'`)
A toggleable on/off switch.
- `checked` *(boolean)*: Initial state. Default `false`.
- `switchAppearance` *(string)*: `'toggle'` or `'checkbox'`.
- `checkedBackgroundColor` *(string)*: Active background color.
- `onColor` *(string)* / `offColor` *(string)*: Track colors for ON and OFF states.

### `'text-input'`
An input field for the player to type text.
- `placeholder` *(string)*: Hint text when empty.
- `placeholderColor` *(string)*: Color of the hint text.
- `maxLength` *(number)*: Maximum characters. `0` means infinite.

### `'dropdown'`
A selectable dropdown list of options.
- `activeOptionIndex` *(number)*: Which option is currently selected. Default `-1`.
- `dropdownArrowColor` *(string)*: Color of the drop arrow icon.

---

## 3. Styling and Content Manipulation (Post-Creation)

Fine visual properties must be configured using global APIs immediately after creation:

### `EDGE.setWidgetText(ref, text)`
Sets the internal text of the widget. Required for changing `'label'` or `'button'` strings dynamically.

### `EDGE.setWidgetColor(ref, field, color)`
Sets specific colors using Hexadecimal strings, RGB, or web color names. Common `field` values are:
- `'backgroundColor'`: Changes the background color (useful for `'panel'`, `'button'`).
- `'color'` (or `'textColor'`): Changes the text font color (useful for `'label'`, `'button'`).
- `'borderColor'`: Changes the border color.

*Example:* `EDGE.setWidgetColor(myButton, 'backgroundColor', '#2f70dc');`

### `EDGE.setWidgetValue(ref, valueType, value)`
Changes transformation and general styling behaviors:
- **Transform:** `'position x'`, `'position y'`, `'width'`, `'height'`, `'rotation'`, `'scale x'`, `'scale y'`, `'pivot x'`, `'pivot y'`
- **Style:** `'opacity'` (0 to 1)

---

## 4. Dynamic Hierarchy

You can change a widget's parent dynamically during gameplay:

### `EDGE.setWidgetParent(ref, parentRef)`
Detaches the widget from its current parent and attaches it to `parentRef`. If `parentRef` is `null`, it returns to the root of the Interface.

---

## 5. Instantiating from Templates (Prefabs)

For highly complex widgets (like a window with 15 buttons or an intricate HUD), designing them in the GUI Editor and instantiating them as templates is easier than coding them entirely from scratch.

### `EDGE.createWidgetFromTemplate(templateRef, options)`
Instantiates the complete widget hierarchy saved in the template. The `options` object allows you to override properties like `x`, `y`, and `parent`.

```js
// Instantiates a pre-designed item layout and places it in the inventory
const myItem = EDGE.createWidgetFromTemplate('InventoryItemTemplate', {
    x: 0,
    y: 0,
    parent: 'InventoryGrid_LogicName'
});
```

---

## 6. Comprehensive Example: Procedural Inventory UI

If you need to write a script that generates a complex UI interface dynamically and handles its events, follow this pattern:

```js
function start() {
    // 1. Create the base window (Panel)
    const mainWindow = EDGE.createWidget({
        type: 'panel',
        logicName: 'InventoryWindow',
        x: 300, y: 150, width: 400, height: 400,
        backgroundColor: '#1e1e24'
    });
    EDGE.setWidgetColor(mainWindow, 'backgroundColor', '#1e1e24');

    // 2. Create a Title (Label)
    const title = EDGE.createWidget({
        type: 'label',
        x: 0, y: 10, width: 400, height: 40,
        text: "PLAYER INVENTORY",
        parent: mainWindow
    });
    EDGE.setWidgetColor(title, 'color', '#f2b53a'); // Golden text
    
    // 3. Create a Grid Layout strictly configured for 4 items per row
    const grid = EDGE.createWidget({
        type: 'grid-layout',
        logicName: 'InventoryGrid',
        x: 20, y: 60, width: 360, height: 260,
        gridConstraint: 'fixed-columns',
        gridConstraintCount: 4,
        gridPadding: [10, 10, 10, 10],
        gridSpacing: [8, 8],
        parent: mainWindow
    });
    EDGE.setWidgetColor(grid, 'backgroundColor', '#111115'); // Darker inner background
    
    // 4. Populate the Grid procedurally
    for(let i = 0; i < 16; i++) {
        const itemBox = EDGE.createWidget({
            type: 'button', // Buttons are interactive!
            logicName: `inv_slot_${i}`,
            width: 70, height: 70,
            text: `Slot ${i}`,
            parent: grid // Attaching to grid handles positioning automatically!
        });
        EDGE.setWidgetColor(itemBox, 'backgroundColor', '#333333');
    }
    
    // 5. Create a slider to control window opacity
    const opacitySlider = EDGE.createWidget({
        type: 'slider',
        logicName: 'WindowOpacitySlider',
        x: 100, y: 340, width: 200, height: 20,
        minValue: 0.1, maxValue: 1.0, value: 1.0,
        parent: mainWindow
    });
}

function onGUIClick(guiEvent) {
    if (!guiEvent) return;
    
    // Intercept clicks dynamically generated buttons
    if (guiEvent.logicName.startsWith('inv_slot_')) {
        EDGE.log(`Player clicked on ${guiEvent.logicName}!`);
    }
}
```

> [!WARNING]
> **Avoid Common Hallucinations:** You **CANNOT** use `onClick: function() {}` inside the `options` object, nor can you use generic DOM methods like `addEventListener('click')`. The `EDGE` API is not HTML DOM. You MUST capture all clicks exclusively through the global `onGUIClick(guiEvent)` script hook.

> **Note on Updates:** In EDGE `.js` scripts, the `onGUIClick(guiEvent)` hook automatically catches clicks on any button or interactive widget, allowing you to route logic based on the `guiEvent.logicName` you defined during widget creation.
