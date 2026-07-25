# Dynamic GUI Widgets

This page documents how to create, style, and manipulate GUI widgets entirely through runtime scripting. New scripts should use the dedicated `gui` namespace; the older `logic` widget methods shown in some complete examples remain aliases of the same runtime API.

## Quick Start

```js
function start() {
    // Dynamically create a health bar
    const hpBar = logic.createWidget({
        type: 'progress-bar',
        logicName: 'dyn_health_bar',
        x: 20,
        y: 20,
        width: 300,
        height: 30
    });
    
    // Style and initialize the progress bar immediately after creation
    logic.setProgressBarWidgetPercent(hpBar, 1.0);
    logic.setWidgetColor(hpBar, 'fillColor', '#2ecc71');
    logic.setWidgetColor(hpBar, 'backgroundColor', '#2c3e50');
}

function onGUIClick(guiEvent) {
    if (guiEvent && guiEvent.logicName === 'btn_heal') {
        logic.setProgressBarWidgetPercent('dyn_health_bar', 1.0);
    }
}
```

## 1. Creating Widgets from Scratch

The primary function for instantiating new widgets via script is `logic.createWidget(options)`. This function creates a new widget within the current GUI context and returns its reference.

### `logic.createWidget(options)`

Returns a normalized widget reference object (or `null`), which can be used in other `logic.setWidget...` methods.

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

## 2. Type-Specific Styling & Content (Post-Creation)

IMPORTANT: Specific content properties (like `text`, `value`, or `fillColor`) **CANNOT** be passed inside the `logic.createWidget(options)` object. The creation options only handle layout (`x`, `y`, `width`, `height`, etc.). 

To style or set the content of a widget, you MUST use the global setter functions immediately after creation:

### `'panel'` / `'label'` / `'button'`
- **Text:** Use `logic.setWidgetText(ref, "Your Text")` to set the string.
- **Text Color:** Use `logic.setWidgetColor(ref, 'color', '#ffffff')`.
- **Background:** Use `logic.setWidgetColor(ref, 'backgroundColor', '#000000')`.

### `'progress-bar'`
- **Fill Amount:** Use `logic.setProgressBarWidgetPercent(ref, 0.5)` (expects a normalized value from `0.0` to `1.0`).
- **Colors:** Use `logic.setWidgetColor(ref, 'fillColor', '#ff0000')`.

### `'slider'`
- **Range:** Use `gui.applyDataToWidget(ref, { minValue: 0, maxValue: 100 })`.
- **Current Value:** Use `gui.setWidgetValue(ref, 'value', 50)`.

---

## 3. Styling and Content Manipulation (Post-Creation)

Fine visual properties must be configured using global APIs immediately after creation:

### `logic.setWidgetText(ref, text)`
Sets the internal text of the widget. Required for changing `'label'` or `'button'` strings dynamically.

### `logic.setWidgetColor(ref, field, color)`
Sets specific colors using Hexadecimal strings, RGB, or web color names. Common `field` values are:
- `'backgroundColor'`: Changes the background color (useful for `'panel'`, `'button'`).
- `'color'` (or `'textColor'`): Changes the text font color (useful for `'label'`, `'button'`).
- `'borderColor'`: Changes the border color.

*Example:* `logic.setWidgetColor(myButton, 'backgroundColor', '#2f70dc');`

### `gui.setWidgetValue(ref, valueType, value)`
Changes transformation and general styling behaviors:
- **Transform:** `'position x'`, `'position y'`, `'width'`, `'height'`, `'rotation'`, `'scale x'`, `'scale y'`, `'pivot x'`, `'pivot y'`
- **Style:** `'opacity'` (0 to 1)
- **Content/state:** `'text'`, `'value'`, `'checked'`, `'active tab'`, `'active option'`

It does not accept arbitrary property names. Use `gui.setWidgetColor()` for colors and `gui.applyDataToWidget()` for fields such as `minValue` and `maxValue`.

---

## 4. Dynamic Hierarchy

You can change a widget's parent dynamically during gameplay:

### `logic.setWidgetParent(ref, parentRef)`
Detaches the widget from its current parent and attaches it to `parentRef`. If `parentRef` is `null`, it returns to the root of the Interface.

---

## 5. Instantiating from Templates (Prefabs)

For highly complex widgets (like a window with 15 buttons or an intricate HUD), designing them in the GUI Editor and instantiating them as templates is easier than coding them entirely from scratch.

### `logic.createWidgetFromTemplate(templateRef, options)`
Instantiates the complete widget hierarchy saved in the template. The `options` object allows you to override properties like `x`, `y`, and `parent`.

```js
// Instantiates a pre-designed item layout and places it in the inventory
const myItem = logic.createWidgetFromTemplate('InventoryItemTemplate', {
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
    // 1. Initialize persistent state using 'this' to persist across events
    if (!this.inventory) {
        this.inventory = [
            "Health Potion", "Empty", "Empty", "Empty", "Empty", "Empty"
        ];
    }

    // 2. Create the base window (Panel)
    const mainWindow = logic.createWidget({
        type: 'panel', logicName: 'InventoryWindow',
        x: 300, y: 150, width: 400, height: 420
    });
    logic.setWidgetColor(mainWindow, 'backgroundColor', '#1e1e24');
    
    // 3. Create a Title (Label)
    const title = logic.createWidget({
        type: 'label',
        x: 0, y: 10, width: 400, height: 40,
        parent: mainWindow
    });
    logic.setWidgetText(title, "PLAYER INVENTORY");
    logic.setWidgetColor(title, 'color', '#f2b53a');
    
    // 4. Create a Grid Layout
    const grid = logic.createWidget({
        type: 'grid-layout', logicName: 'InventoryGrid',
        x: 20, y: 60, width: 360, height: 260,
        parent: mainWindow
    });
    logic.setGridLayoutSettings(grid, {
        constraint: 'fixed-columns',
        constraintCount: 3
    });
    logic.setWidgetColor(grid, 'backgroundColor', '#111115');
    
    // 5. Populate the Grid with items from State
    for (let i = 0; i < this.inventory.length; i++) {
        const itemName = this.inventory[i];
        const itemBtn = logic.createWidget({
            type: 'button', logicName: `inv_slot_${i}`,
            width: 100, height: 80,
            parent: grid
        });
        logic.setWidgetText(itemBtn, itemName);
        
        // Color items based on content
        if (itemName === "Empty") {
            logic.setWidgetColor(itemBtn, 'backgroundColor', '#222222');
        } else {
            logic.setWidgetColor(itemBtn, 'backgroundColor', '#3b475d');
        }
    }
    
    // 6. Create a Loot Button to dynamically add items
    const lootBtn = logic.createWidget({
        type: 'button', logicName: 'btn_loot_item',
        x: 100, y: 340, width: 200, height: 40,
        parent: mainWindow
    });
    logic.setWidgetText(lootBtn, "Loot Random Item");
    logic.setWidgetColor(lootBtn, 'backgroundColor', '#2ecc71');
}

// 7. Handle clicks on the generated buttons
function onGUIClick(guiEvent) {
    if (!guiEvent) return;
    
    // Check if the event is specifically a 'click' to avoid double-triggering on 'released'
    if (guiEvent.eventType !== 'click') return;

    // Handle Looting
    if (guiEvent.logicName === 'btn_loot_item') {
        // Find first empty slot
        const emptyIndex = this.inventory.indexOf("Empty");
        if (emptyIndex !== -1) {
            this.inventory[emptyIndex] = "Magic Sword"; // Add item
            
            // Update the UI slot directly using the slot logic name
            const slotLogicName = `inv_slot_${emptyIndex}`;
            logic.setWidgetText(slotLogicName, "Magic Sword");
            logic.setWidgetColor(slotLogicName, 'backgroundColor', '#3b475d');
            console.log("Looted a Magic Sword!");
        } else {
            console.log("Inventory is full!");
        }
    }
    
    // Handle Consuming/Equipping from slots
    if (guiEvent.logicName.startsWith('inv_slot_')) {
        const index = parseInt(guiEvent.logicName.replace('inv_slot_', ''), 10);
        const clickedItem = this.inventory[index];
        
        if (clickedItem !== "Empty") {
            console.log(`Player used: ${clickedItem}`);
            
            // Clear the slot
            this.inventory[index] = "Empty";
            logic.setWidgetText(guiEvent.logicName, "Empty");
            logic.setWidgetColor(guiEvent.logicName, 'backgroundColor', '#222222');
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
    if (this.chargeValue == null) this.chargeValue = 0;

    // 2. Create the Progress Bar widget
    const chargeBar = logic.createWidget({
        type: 'progress-bar', logicName: 'MagicChargeBar',
        x: 50, y: 50, width: 300, height: 30
    });
    logic.setProgressBarWidgetPercent(chargeBar, this.chargeValue / 100);
    logic.setWidgetColor(chargeBar, 'fillColor', '#8a2be2');
    logic.setWidgetColor(chargeBar, 'backgroundColor', '#2c3e50');

    // 3. Create interactive Charge Button
    const chargeBtn = logic.createWidget({
        type: 'button', logicName: 'btn_charge',
        x: 50, y: 100, width: 140, height: 40
    });
    logic.setWidgetText(chargeBtn, "Charge (+10)");
    logic.setWidgetColor(chargeBtn, 'backgroundColor', '#2ecc71');

    // 4. Create interactive Discharge Button
    const dischargeBtn = logic.createWidget({
        type: 'button', logicName: 'btn_discharge',
        x: 210, y: 100, width: 140, height: 40
    });
    logic.setWidgetText(dischargeBtn, "Discharge (-10)");
    logic.setWidgetColor(dischargeBtn, 'backgroundColor', '#e74c3c');
}

// 5. Handle GUI Clicks to mutate state and update the bar visually
function onGUIClick(guiEvent) {
    if (!guiEvent) return;
    
    // Only process 'click' events, ignore 'released' or 'pointerdown'
    if (guiEvent.eventType !== 'click') return;
    
    let changed = false;

    if (guiEvent.logicName === 'btn_charge') {
        this.chargeValue += 10;
        changed = true;
    }
    
    if (guiEvent.logicName === 'btn_discharge') {
        this.chargeValue -= 10;
        changed = true;
    }

    if (changed) {
        // Clamp value between 0 and 100
        this.chargeValue = Math.max(0, Math.min(100, this.chargeValue));
        
        // Push the new value to the GUI Widget dynamically (value requires normalized 0.0 to 1.0)
        logic.setProgressBarWidgetPercent('MagicChargeBar', this.chargeValue / 100);
    }
}
```

> **Note on Updates:** In EDGE `.js` scripts, the `onGUIClick(guiEvent)` hook automatically catches clicks on any button or interactive widget, allowing you to route logic based on the `guiEvent.logicName` you defined during widget creation.
