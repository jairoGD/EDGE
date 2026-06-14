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

## 6. Functional Example: Interactive Inventory System

This example generates a functional inventory grid that is 100% plug-and-play. It uses a "Loot Item" button to dynamically add items to the inventory state and visually updates the specific grid slot in real-time.

```js
function start() {
    // 1. Initialize persistent state
    if (!State.inventory) {
        State.inventory = [
            "Health Potion", "Empty", "Empty", "Empty", "Empty", "Empty"
        ];
    }

    // 2. Create the base window (Panel)
    const mainWindow = EDGE.createWidget({
        type: 'panel', logicName: 'InventoryWindow',
        x: 300, y: 150, width: 400, height: 420,
        backgroundColor: '#1e1e24'
    });
    
    // 3. Create a Title (Label)
    const title = EDGE.createWidget({
        type: 'label', text: "PLAYER INVENTORY",
        x: 0, y: 10, width: 400, height: 40,
        parent: mainWindow
    });
    EDGE.setWidgetColor(title, 'color', '#f2b53a');
    
    // 4. Create a Grid Layout
    const grid = EDGE.createWidget({
        type: 'grid-layout', logicName: 'InventoryGrid',
        x: 20, y: 60, width: 360, height: 260,
        gridConstraint: 'fixed-columns', gridConstraintCount: 3,
        gridPadding: [10, 10, 10, 10], gridSpacing: [8, 8],
        parent: mainWindow
    });
    EDGE.setWidgetColor(grid, 'backgroundColor', '#111115');
    
    // 5. Populate the Grid with items from State
    for(let i = 0; i < State.inventory.length; i++) {
        const itemName = State.inventory[i];
        const itemBtn = EDGE.createWidget({
            type: 'button', logicName: `inv_slot_${i}`,
            width: 100, height: 80, text: itemName,
            parent: grid
        });
        
        // Color items based on content
        if (itemName === "Empty") {
            EDGE.setWidgetColor(itemBtn, 'backgroundColor', '#222222');
        } else {
            EDGE.setWidgetColor(itemBtn, 'backgroundColor', '#3b475d');
        }
    }
    
    // 6. Create a Loot Button to dynamically add items
    const lootBtn = EDGE.createWidget({
        type: 'button', logicName: 'btn_loot_item',
        x: 100, y: 340, width: 200, height: 40,
        text: "Loot Random Item",
        parent: mainWindow
    });
    EDGE.setWidgetColor(lootBtn, 'backgroundColor', '#2ecc71');
}

// 7. Handle clicks on the generated buttons
function onGUIClick(guiEvent) {
    if (!guiEvent) return;
    
    // Handle Looting
    if (guiEvent.logicName === 'btn_loot_item') {
        // Find first empty slot
        const emptyIndex = State.inventory.indexOf("Empty");
        if (emptyIndex !== -1) {
            State.inventory[emptyIndex] = "Magic Sword"; // Add item
            
            // Update the UI slot directly
            const slotWidget = `inv_slot_${emptyIndex}`;
            EDGE.setWidgetText(slotWidget, "Magic Sword");
            EDGE.setWidgetColor(slotWidget, 'backgroundColor', '#3b475d');
            EDGE.log("Looted a Magic Sword!");
        } else {
            EDGE.log("Inventory is full!");
        }
    }
    
    // Handle Consuming/Equipping from slots
    if (guiEvent.logicName.startsWith('inv_slot_')) {
        const index = parseInt(guiEvent.logicName.replace('inv_slot_', ''), 10);
        const clickedItem = State.inventory[index];
        
        if (clickedItem !== "Empty") {
            EDGE.log(`Player used: ${clickedItem}`);
            
            // Clear the slot
            State.inventory[index] = "Empty";
            EDGE.setWidgetText(guiEvent.logicName, "Empty");
            EDGE.setWidgetColor(guiEvent.logicName, 'backgroundColor', '#222222');
        }
    }
}
```

---

## 7. Functional Example: Pure GUI Charge Bar

This example creates a fully plug-and-play charge bar without any external dependencies or Input configuration. It places clickable buttons on the screen to physically charge and discharge the progress bar.

```js
function start() {
    // 1. Initialize logic state
    if (State.chargeValue == null) State.chargeValue = 0;

    // 2. Create the Progress Bar widget
    EDGE.createWidget({
        type: 'progress-bar', logicName: 'MagicChargeBar',
        x: 50, y: 50, width: 300, height: 30,
        minValue: 0, maxValue: 100, value: State.chargeValue,
        fillColor: '#8a2be2', backgroundColor: '#2c3e50',
        progressFillMode: 'linear', progressDirection: 'left-to-right'
    });

    // 3. Create interactive Charge Button
    const chargeBtn = EDGE.createWidget({
        type: 'button', logicName: 'btn_charge',
        x: 50, y: 100, width: 140, height: 40,
        text: "Charge (+10)"
    });
    EDGE.setWidgetColor(chargeBtn, 'backgroundColor', '#2ecc71');

    // 4. Create interactive Discharge Button
    const dischargeBtn = EDGE.createWidget({
        type: 'button', logicName: 'btn_discharge',
        x: 210, y: 100, width: 140, height: 40,
        text: "Discharge (-10)"
    });
    EDGE.setWidgetColor(dischargeBtn, 'backgroundColor', '#e74c3c');
}

// 5. Handle GUI Clicks to mutate state and update the bar visually
function onGUIClick(guiEvent) {
    if (!guiEvent) return;
    
    let changed = false;

    if (guiEvent.logicName === 'btn_charge') {
        State.chargeValue += 10;
        changed = true;
    }
    
    if (guiEvent.logicName === 'btn_discharge') {
        State.chargeValue -= 10;
        changed = true;
    }

    if (changed) {
        // Clamp value between 0 and 100
        State.chargeValue = Math.max(0, Math.min(100, State.chargeValue));
        
        // Push the new value to the GUI Widget dynamically (value requires normalized 0.0 to 1.0)
        EDGE.setProgressBarWidgetPercent('MagicChargeBar', State.chargeValue / 100);
    }
}
```

> **Note on Updates:** In EDGE `.js` scripts, the `onGUIClick(guiEvent)` hook automatically catches clicks on any button or interactive widget, allowing you to route logic based on the `guiEvent.logicName` you defined during widget creation.
