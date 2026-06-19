// simple_inventory.js
// Coloque este script em um objeto sempre ativo, tipo GameController.
// Tecla: I para abrir/fechar.
// Recebe mensagem: "inventory_add" com { id, name, qty, maxStack, type, heal, description }

const INV_COLS = 4;
const INV_ROWS = 4;
const INV_SIZE = INV_COLS * INV_ROWS;

const UI = {
  window: 'inv_window',
  title: 'inv_title',
  grid: 'inv_grid',
  desc: 'inv_desc',
  useBtn: 'inv_use_btn',
  dropBtn: 'inv_drop_btn',
  closeBtn: 'inv_close_btn'
};

function start() {
  initInventoryState();
  createInventoryUI();
  seedDemoItems();
  refreshInventoryUI();
  setInventoryVisible(false);
}

function update() {
  const pressedMapped = Input.pressed && Input.pressed('Inventory');
  const pressedRaw = Input.keysPressed && Input.keysPressed.has('i');

  if (pressedMapped || pressedRaw) {
    toggleInventory();
  }
}

function onGUIClick(guiEvent) {
  if (!guiEvent || !guiEvent.logicName) return;

  const name = guiEvent.logicName;

  if (name === UI.closeBtn) {
    setInventoryVisible(false);
    return;
  }

  if (name === UI.useBtn) {
    useSelectedItem();
    return;
  }

  if (name === UI.dropBtn) {
    removeSelectedItem(1);
    return;
  }

  if (name.startsWith('inv_slot_')) {
    const index = parseInt(name.replace('inv_slot_', ''), 10);
    selectSlot(index);
  }
}

function onMessage(payload) {
  if (!payload || payload.message !== 'inventory_add') return;

  if (addItem(payload.content)) {
    refreshInventoryUI();
  }
}

function onTriggerEnter(other) {
  if (!other) return;

  const itemId = other.itemId || other.inventoryId;
  if (!itemId) return;

  const item = {
    id: itemId,
    name: other.itemName || itemId,
    qty: other.itemQty || 1,
    maxStack: other.maxStack || 99,
    type: other.itemType || 'misc',
    heal: other.heal || 0,
    description: other.description || ''
  };

  if (addItem(item)) {
    refreshInventoryUI();

    if (EDGE.destroyObject) {
      EDGE.destroyObject(other, { includeChildren: true });
    }
  }
}

function initInventoryState() {
  if (!State.inventory) State.inventory = [];
  if (State.selectedSlot == null) State.selectedSlot = -1;
  if (State.inventoryOpen == null) State.inventoryOpen = false;

  while (State.inventory.length < INV_SIZE) {
    State.inventory.push(null);
  }
}

function seedDemoItems() {
  // Apague esta função se não quiser itens iniciais.
  if (State.inventorySeeded) return;

  addItem({
    id: 'potion',
    name: 'Potion',
    qty: 3,
    maxStack: 10,
    type: 'consumable',
    heal: 25,
    description: 'Recupera 25 HP.'
  });

  addItem({
    id: 'key',
    name: 'Key',
    qty: 1,
    maxStack: 1,
    type: 'key',
    description: 'Uma chave simples.'
  });

  State.inventorySeeded = true;
}

function createInventoryUI() {
  if (EDGE.getWidget && EDGE.getWidget(UI.window)) return;

  const win = EDGE.createWidget({
    type: 'panel',
    logicName: UI.window,
    x: 280,
    y: 100,
    width: 430,
    height: 470,
    visible: true
  });

  EDGE.setWidgetColor(win, 'backgroundColor', '#181820');
  EDGE.setWidgetColor(win, 'borderColor', '#55556a');

  const title = EDGE.createWidget({
    type: 'label',
    logicName: UI.title,
    parent: win,
    x: 18,
    y: 12,
    width: 300,
    height: 34,
    text: 'INVENTORY'
  });

  EDGE.setWidgetColor(title, 'color', '#ffffff');

  const close = EDGE.createWidget({
    type: 'button',
    logicName: UI.closeBtn,
    parent: win,
    x: 366,
    y: 12,
    width: 42,
    height: 32,
    text: 'X'
  });

  EDGE.setWidgetColor(close, 'backgroundColor', '#3a3a48');
  EDGE.setWidgetColor(close, 'color', '#ffffff');

  const grid = EDGE.createWidget({
    type: 'grid-layout',
    logicName: UI.grid,
    parent: win,
    x: 18,
    y: 58,
    width: 394,
    height: 250,
    gridConstraint: 'fixed-columns',
    gridConstraintCount: INV_COLS,
    gridPadding: [10, 10, 10, 10],
    gridSpacing: [8, 8],
    gridChildAlignment: [0.5, 0.5]
  });

  EDGE.setWidgetColor(grid, 'backgroundColor', '#101016');

  for (let i = 0; i < INV_SIZE; i++) {
    const slot = EDGE.createWidget({
      type: 'button',
      logicName: `inv_slot_${i}`,
      parent: grid,
      width: 86,
      height: 52,
      text: ''
    });

    EDGE.setWidgetColor(slot, 'backgroundColor', '#2b2b35');
    EDGE.setWidgetColor(slot, 'color', '#ffffff');
  }

  const desc = EDGE.createWidget({
    type: 'label',
    logicName: UI.desc,
    parent: win,
    x: 18,
    y: 322,
    width: 394,
    height: 62,
    text: 'Selecione um item.'
  });

  EDGE.setWidgetColor(desc, 'color', '#d8d8e8');

  const useBtn = EDGE.createWidget({
    type: 'button',
    logicName: UI.useBtn,
    parent: win,
    x: 18,
    y: 400,
    width: 185,
    height: 42,
    text: 'Use'
  });

  EDGE.setWidgetColor(useBtn, 'backgroundColor', '#345c36');
  EDGE.setWidgetColor(useBtn, 'color', '#ffffff');

  const dropBtn = EDGE.createWidget({
    type: 'button',
    logicName: UI.dropBtn,
    parent: win,
    x: 227,
    y: 400,
    width: 185,
    height: 42,
    text: 'Drop -1'
  });

  EDGE.setWidgetColor(dropBtn, 'backgroundColor', '#5a3535');
  EDGE.setWidgetColor(dropBtn, 'color', '#ffffff');
}

function toggleInventory() {
  setInventoryVisible(!State.inventoryOpen);
}

function setInventoryVisible(visible) {
  State.inventoryOpen = !!visible;

  EDGE.setWidgetVisible(UI.window, State.inventoryOpen);
  EDGE.setCursorVisible(State.inventoryOpen);

  if (EDGE.System && EDGE.System.setTimeScale) {
    EDGE.System.setTimeScale(State.inventoryOpen ? 0 : 1);
  }
}

function selectSlot(index) {
  if (index < 0 || index >= INV_SIZE) return;

  State.selectedSlot = index;
  refreshInventoryUI();
}

function refreshInventoryUI() {
  for (let i = 0; i < INV_SIZE; i++) {
    const slotName = `inv_slot_${i}`;
    const item = State.inventory[i];
    const selected = i === State.selectedSlot;

    if (!item) {
      EDGE.setWidgetText(slotName, selected ? '[ Empty ]' : 'Empty');
      EDGE.setWidgetColor(slotName, 'backgroundColor', selected ? '#56566a' : '#2b2b35');
      continue;
    }

    const qty = item.qty > 1 ? ` x${item.qty}` : '';

    EDGE.setWidgetText(slotName, `${item.name}${qty}`);
    EDGE.setWidgetColor(slotName, 'backgroundColor', selected ? '#6a5a34' : '#363642');
  }

  const item = State.inventory[State.selectedSlot];

  if (!item) {
    EDGE.setWidgetText(UI.desc, 'Selecione um item.');
    EDGE.setWidgetEnabled(UI.useBtn, false);
    EDGE.setWidgetEnabled(UI.dropBtn, false);
    return;
  }

  const desc = item.description || 'Sem descrição.';

  EDGE.setWidgetText(UI.desc, `${item.name}\n${desc}`);
  EDGE.setWidgetEnabled(UI.useBtn, item.type === 'consumable');
  EDGE.setWidgetEnabled(UI.dropBtn, true);
}

function addItem(rawItem) {
  if (!rawItem) return false;

  const item = normalizeItem(rawItem);

  if (!item.id || item.qty <= 0) return false;

  let remaining = item.qty;

  // Primeiro tenta completar stacks existentes.
  for (let i = 0; i < INV_SIZE; i++) {
    const slot = State.inventory[i];

    if (!slot || slot.id !== item.id) continue;
    if (slot.qty >= slot.maxStack) continue;

    const free = slot.maxStack - slot.qty;
    const moved = Math.min(free, remaining);

    slot.qty += moved;
    remaining -= moved;

    if (remaining <= 0) return true;
  }

  // Depois tenta colocar em slots vazios.
  for (let i = 0; i < INV_SIZE; i++) {
    if (State.inventory[i]) continue;

    const moved = Math.min(item.maxStack, remaining);

    State.inventory[i] = Object.assign({}, item, {
      qty: moved
    });

    remaining -= moved;

    if (remaining <= 0) return true;
  }

  // Inventário cheio.
  return remaining < item.qty;
}

function normalizeItem(raw) {
  return {
    id: String(raw.id || raw.name || '').trim(),
    name: String(raw.name || raw.id || 'Item'),
    qty: Math.max(1, Math.floor(Number(raw.qty || 1))),
    maxStack: Math.max(1, Math.floor(Number(raw.maxStack || 99))),
    type: raw.type || 'misc',
    heal: Number(raw.heal || 0),
    description: raw.description || ''
  };
}

function useSelectedItem() {
  const item = State.inventory[State.selectedSlot];

  if (!item || item.type !== 'consumable') return;

  if (item.heal > 0) {
    EDGE.System.sendMessage(
      null,
      'player_heal',
      {
        amount: item.heal,
        itemId: item.id
      },
      {
        broadcast: true,
        sender: gameObject
      }
    );
  }

  removeSelectedItem(1);
}

function removeSelectedItem(amount) {
  const index = State.selectedSlot;
  const item = State.inventory[index];

  if (!item) return;

  item.qty -= Math.max(1, amount || 1);

  if (item.qty <= 0) {
    State.inventory[index] = null;
  }

  refreshInventoryUI();
}

// Helper opcional para outro script no mesmo objeto.
function inventoryAdd(id, name, qty, maxStack, type, heal, description) {
  const ok = addItem({
    id,
    name,
    qty,
    maxStack,
    type,
    heal,
    description
  });

  refreshInventoryUI();

  return ok;
}