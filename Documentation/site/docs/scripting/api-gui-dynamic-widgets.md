# Dynamic GUI Widgets

This page documents how to create, style, and manipulate GUI widgets entirely through runtime scripting. Use the dedicated `gui` namespace for every widget, interface, focus, cursor, and layout operation.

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
- `visible` *(boolean)*: Whether the widget is rendered and eligible for pointer interaction upon creation. A hidden widget cannot receive pointer events. Default is `true`.
- `enabled` *(boolean)*: Whether the widget accepts interaction (e.g., clicks). Default is `true`.
- `pivot` *(number[])*: An array representing the normalized pivot point. Example: `[0.5, 0.5]` for center alignment.

---

## 2. Type-Specific Styling & Content (Post-Creation)

IMPORTANT: Specific content properties (like `text`, `value`, or `fillColor`) **CANNOT** be passed inside the `logic.createWidget(options)` object. The creation options only handle layout (`x`, `y`, `width`, `height`, etc.). 

Creation returns a live widget reference. Assign simple content and transform properties directly:

### `'panel'` / `'label'` / `'button'`
- **Text:** Assign `ref.text = "Your Text"`.
- **Text Color:** Use `gui.setWidgetColor(ref, 'color', '#ffffff')`.
- **Background:** Use `gui.setWidgetColor(ref, 'backgroundColor', '#000000')`.

### `'progress-bar'`
- **Fill Amount:** Use `gui.setProgressBarWidgetPercent(ref, 0.5)` (expects a normalized value from `0.0` to `1.0`).
- **Colors:** Use `gui.setWidgetColor(ref, 'fillColor', '#ff0000')`.

### `'slider'`
- **Range:** Use `gui.applyDataToWidget(ref, { minValue: 0, maxValue: 100 })`.
- **Current Value:** Assign `ref.value = 50`.

---

## 3. Styling and Content Manipulation (Post-Creation)

Fine visual properties can combine direct references with specialized appearance APIs:

### `ref.text`
Reads or changes the text of a label, button, or other textual widget.

### `gui.setWidgetColor(ref, field, color)`
Sets specific colors using Hexadecimal strings, RGB, or web color names. Common `field` values are:
- `'backgroundColor'`: Changes the background color (useful for `'panel'`, `'button'`).
- `'color'` (or `'textColor'`): Changes the text font color (useful for `'label'`, `'button'`).
- `'borderColor'`: Changes the border color.

*Example:* `gui.setWidgetColor(myButton, 'backgroundColor', '#2f70dc');`

### Live widget properties
Assign `position`, `size`, `rotation`, `scale`, `pivot`, `opacity`, `visible`, `enabled`, `interactive`, `text`, `value`, `checked`, `activeTabIndex`, or `activeOptionIndex` directly. Setting `visible` to `false` hides the widget and prevents pointer interaction until it is set back to `true`. Use `gui.setWidgetColor()` for colors and `gui.applyDataToWidget()` for fields such as `minValue` and `maxValue`.

---

## 4. Dynamic Hierarchy

You can change a widget's parent dynamically during gameplay:

### `logic.setWidgetParent(ref, parentRef)`
Detaches the widget from its current parent and attaches it to `parentRef`. If `parentRef` is `null`, it returns to the root of the Interface.

---

## 5. Instantiating Widget Prefabs

For highly complex widgets (like a window with 15 buttons or an intricate HUD), design and save a Widget Prefab in the GUI Editor, then instantiate its complete hierarchy at runtime.

### `gui.createWidgetFromPrefab(prefabRef, parentRef?, idPrefix?, interfaceRef?)`
Creates a deep, standalone runtime copy of the complete hierarchy saved in a Widget Prefab and returns its live root widget. The result is not linked to the saved prefab or to other copies, so changing its text, variables, appearance, position, or children affects only that copy. Property bindings are retained, including Texture Layer bindings and bindings whose source is another widget inside the same prefab. `prefabRef` accepts the prefab name or ID. The remaining arguments are ordinary positional parameters: the optional parent widget, unique runtime ID prefix, and target interface.

```js
// Clone a generic slot and place this independent copy in the inventory.
const slot = gui.createWidgetFromPrefab(
    'Inventory Slot',
    'InventoryGrid_LogicName',
    'inventory-slot-0'
);
if (slot) {
    slot.text = 'Health Potion';
    slot.itemId = 'health-potion';

    const amountLabel = gui.getWidgetChildByName(slot, 'Amount');
    if (amountLabel) amountLabel.text = '3';
}
```

The return value is the created root widget itself. Existing Inspector variables are live properties, so JavaScript can use `slot.itemId = value` and Python can use `slot["itemId"] = value`. Descendants remain part of the created hierarchy and can be accessed with `gui.getWidgetChildByName()`, `gui.getWidgetChildByIndex()`, or `gui.getWidgetChildList()`. Use a different `idPrefix` for each copy when you want predictable, unique logic names. Use `gui.cloneWidget(widgetRef, options)` instead when the source is an already-created live widget rather than a saved Widget Prefab.

---

## 6. Simple Inventory from a Widget Prefab

This example reuses one slot designed in the GUI Editor. Every call creates a new, independent widget hierarchy, so each slot can hold different variables, text, and appearance without changing the saved prefab or the other slots.

### GUI Editor setup

1. Create a Grid Layout and set its **Logic Name** to `inventory_widget`.
2. Design one generic item slot and save it as a Widget Prefab named `item_test`.
3. On the prefab root, create Number variables named `item_ID` and `quantity`.
4. Bind `item_ID` to **Appearance > Background > Texture Layer > Sprite Frame**. This makes the icon follow the variable automatically.
5. Optionally add Label children named `item_name` and `item_quantity`.

The property binding belongs to each created widget. Assigning a different `item_ID` to each clone immediately selects a different icon frame.

### Python

```python
from edge import gui


# name, texture-layer frame, quantity
ITEMS = [
    ("Health Potion", 1, 3),
    ("Iron Key", 4, 1),
    ("Wood", 7, 12),
]


def start():
    inventory = gui.getWidget("inventory_widget")
    if inventory is None:
        return

    for index, (name, icon_frame, quantity) in enumerate(ITEMS):
        slot = gui.createWidgetFromPrefab(
            "item_test",
            inventory,
            "inventory_slot_" + str(index),
        )
        if slot is None:
            continue

        # These variables belong only to this new widget.
        # The preserved item_ID binding updates the Texture Layer icon.
        slot["item_ID"] = icon_frame
        slot["quantity"] = quantity

        name_label = gui.getWidgetChildByName(slot, "item_name")
        if name_label is not None:
            name_label.text = name

        quantity_label = gui.getWidgetChildByName(slot, "item_quantity")
        if quantity_label is not None:
            quantity_label.text = str(quantity)
```

### JavaScript

```js
// name, texture-layer frame, quantity
const ITEMS = [
    ['Health Potion', 1, 3],
    ['Iron Key', 4, 1],
    ['Wood', 7, 12]
];

function start() {
    const inventory = gui.getWidget('inventory_widget');
    if (!inventory) return;

    ITEMS.forEach(([name, iconFrame, quantity], index) => {
        const slot = gui.createWidgetFromPrefab(
            'item_test',
            inventory,
            `inventory_slot_${index}`
        );
        if (!slot) return;

        // Inspector variables are live properties in JavaScript.
        // The preserved item_ID binding updates the Texture Layer icon.
        slot.item_ID = iconFrame;
        slot.quantity = quantity;

        const nameLabel = gui.getWidgetChildByName(slot, 'item_name');
        if (nameLabel) nameLabel.text = name;

        const quantityLabel = gui.getWidgetChildByName(slot, 'item_quantity');
        if (quantityLabel) quantityLabel.text = String(quantity);
    });
}
```

The third argument is an ID prefix. Give every instance a different prefix so the cloned root and all of its descendants receive unique runtime IDs. Passing the returned `slot` as the first argument to `getWidgetChildByName()` keeps child lookup scoped to that specific inventory slot.

### Alternative: create the entire interface from script

The following example generates the inventory interface itself rather than reusing a Widget Prefab. It uses a "Loot Item" button to add items to the inventory state and updates the selected grid slot in real time.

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
    title.text = "PLAYER INVENTORY";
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
        itemBtn.text = itemName;
        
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
    lootBtn.text = "Loot Random Item";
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
            gui.getWidget(slotLogicName).text = "Magic Sword";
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
            gui.getWidget(guiEvent.logicName).text = "Empty";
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
    chargeBtn.text = "Charge (+10)";
    logic.setWidgetColor(chargeBtn, 'backgroundColor', '#2ecc71');

    // 4. Create interactive Discharge Button
    const dischargeBtn = logic.createWidget({
        type: 'button', logicName: 'btn_discharge',
        x: 210, y: 100, width: 140, height: 40
    });
    dischargeBtn.text = "Discharge (-10)";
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
