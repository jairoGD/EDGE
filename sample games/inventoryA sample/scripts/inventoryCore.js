const RPG_ROOT = globalThis.RPGTemplate || (globalThis.RPGTemplate = {});

/*
  InventoryCore
  -------------
  Sistema de inventário do template RPG.

  Responsabilidades:
  - carregar o banco de itens em others/itemDB.db;
  - guardar itens, gold e hotkeys em RPG_ROOT.Inventory.data;
  - abrir/fechar a interface criada no GUI Editor;
  - controlar seleção por teclado e mouse;
  - executar ação de item e configurar atalhos 1/2/3;
  - conversar com o Main para trocar GAMEPLAY <-> INVENTORY.
*/

function openInventory() {
  return RPG_ROOT.Inventory.open();
}

function closeInventory() {
  RPG_ROOT.Inventory.close();
  return true;
}

function update() {
  if (RPG_ROOT.Inventory && typeof RPG_ROOT.Inventory.update === "function") {
    RPG_ROOT.Inventory.update();
  }
}

function createInventoryCore() {
  // ---------------------------------------------------------------------------
  // Configuração geral
  // ---------------------------------------------------------------------------

  const INTERFACE = "interface_rpg_inventory";
  const ACTION_INTERFACE = "interface_rpg_inventory_action";
  const ITEM_DB_PATH = "others/itemDB.db";

  const UI = {
    root: "inventory_root",
    title: "inventory_title",
    close: "inventory_close_btn",
    grid: "inventory_grid",
    infoPanel: "inventory_info_panel",
    infoName: "inventory_item_name",
    infoDescription: "inventory_item_description",
    gold: "inventory_gold",
    cursor: "inventory_slot_cursor",
    actionButton: "inventory_action_btn",
    footer: "inventory_footer",
    slotPrefix: "inventory_slot_",
    iconPrefix: "inventory_slot_icon_",
    amountPrefix: "inventory_slot_amount_",
    hotkeyPrefix: "inventory_hotkey_",
    hotkeyIconPrefix: "inventory_hotkey_icon_",
    hotkeyAmountPrefix: "inventory_hotkey_amount_",
    actionPopup: "inventory_action_popup",
    actionPreviewIcon: "inventory_action_preview_icon",
    actionPopupName: "inventory_action_popup_name",
    actionUse: "inventory_action_use",
    actionDrop: "inventory_action_drop",
    actionCancel: "inventory_action_cancel"
  };

  const INPUT_ACTIONS = {
    TOGGLE: "rpg_inventory",
    ACTION: "rpg_interact",
    CANCEL: "rpg_cancel",
    UP: "rpg_inventory_up",
    DOWN: "rpg_inventory_down",
    LEFT: "rpg_inventory_left",
    RIGHT: "rpg_inventory_right",
    POINTER_SELECT: "rpg_pointer_select",
    HOTKEY_1: "rpg_hotkey_1",
    HOTKEY_2: "rpg_hotkey_2",
    HOTKEY_3: "rpg_hotkey_3"
  };

  const MAX_SLOTS = 16;
  const COLUMNS = 4;
  const SLOT_SIZE = 64;
  const SLOT_SPACING = 4;
  const SLOT_GRID_X = 42;
  const SLOT_GRID_Y = 42;
  const DEFAULT_GOLD = 999;

  const EQUIP_TYPES = new Set([
    "HEAD",
    "FACE",
    "BODY",
    "FEET",
    "WEAPON",
    "OFF-HAND",
    "OFFHAND",
    "ACCESSORY1",
    "ACCESSORY2"
  ]);

  const state = {
    active: false,
    selectedIndex: 0,
    openedAt: 0,
    dbLoaded: false,
    dbLoading: false,
    itemDB: [],
    actionMenuOpen: false,
    actionMenuIndex: 0,
    lastClickedSlot: -1,
    lastClickedAt: 0,
    waitToggleRelease: false,
    waitActionRelease: false,
    guiActionBlockedUntil: 0
  };

  const data = RPG_ROOT.InventoryData || (RPG_ROOT.InventoryData = {
    gold: DEFAULT_GOLD,
    items: [],
    hotkeys: [0, 0, 0],
    equips: {}
  });

  // ---------------------------------------------------------------------------
  // API pública
  // ---------------------------------------------------------------------------

  function start() {
    ensureDataShape();
    loadItemDB();
    ensureSeedItems();
    hideInterface();
  }

  function updateInventory() {
    updateToggleReleaseLock();
    updateActionReleaseLock();

    if (!state.active) {
      updateHotkeyConsumption();
      if (pressedAction(INPUT_ACTIONS.TOGGLE) && canOpenInventoryNow()) {
        open();
      }
      return;
    }

    refresh();

    if (isOpeningInputFrame()) return;

    if (state.actionMenuOpen) {
      updateActionMenuInput();
      return;
    }

    if (pressedAction(INPUT_ACTIONS.CANCEL) || pressedAction(INPUT_ACTIONS.TOGGLE)) {
      close();
      return;
    }

    updateSelectionFromMouse();
    updateSelectionFromKeyboard();
    updateHotkeyAssignment();

    if (!isActionInputBlocked() && pressedAction(INPUT_ACTIONS.ACTION)) {
      openActionMenu();
    }
  }

  function open() {
    if (state.active) return true;

    updateToggleReleaseLock();
    if (state.waitToggleRelease) return false;
    if (!canOpenInventoryNow()) return false;

    ensureDataShape();
    loadItemDB();
    ensureSeedItems();

    state.active = true;
    state.openedAt = nowMs();
    state.selectedIndex = clampIndex(state.selectedIndex);
    state.lastClickedSlot = -1;
    state.lastClickedAt = 0;
    closeActionMenu();

    showInterface();
    refresh();
    setMainState("INVENTORY");
    return true;
  }

  function close() {
    if (!state.active) return false;

    closeActionMenu();
    state.active = false;
    blockOpenUntilToggleReleased();
    hideInterface();
    setMainState("GAMEPLAY");
    return true;
  }

  function toggle() {
    return state.active ? close() : open();
  }

  function isActive() {
    return state.active;
  }

  function ensureUI() {
    hideInterface();
  }

  function onGUIClick(guiEvent) {
    if (!state.active || !guiEvent) return false;

    const logicName = getGUIEventName(guiEvent);
    const consumeGUIActionInput = () => blockActionInputFromGUI();

    if (logicName === UI.close) {
      consumeGUIActionInput();
      close();
      return true;
    }

    if (logicName === UI.actionButton) {
      consumeGUIActionInput();
      openActionMenu();
      return true;
    }

    if (logicName === UI.actionUse) {
      consumeGUIActionInput();
      confirmActionMenu(0);
      return true;
    }

    if (logicName === UI.actionDrop) {
      consumeGUIActionInput();
      confirmActionMenu(1);
      return true;
    }

    if (logicName === UI.actionCancel) {
      consumeGUIActionInput();
      closeActionMenu();
      return true;
    }

    if (logicName.startsWith(UI.slotPrefix)) {
      const index = Number(logicName.replace(UI.slotPrefix, ""));
      if (Number.isFinite(index)) {
        consumeGUIActionInput();
        clickSlot(index);
        return true;
      }
    }

    if (logicName.startsWith(UI.hotkeyPrefix)) {
      const index = Number(logicName.replace(UI.hotkeyPrefix, ""));
      if (Number.isFinite(index)) {
        consumeGUIActionInput();
        assignSelectedToHotkey(index);
        return true;
      }
    }

    return false;
  }

  function addItem(itemId, amount = 1) {
    ensureDataShape();
    const itemData = getItemDefinition(itemId);
    if (!itemData) {
      console.warn(`[RPG Inventory] Item nao encontrado no DB: ${itemId}`);
      return false;
    }

    const item = normalizeInventoryItem({
      ...itemData,
      amount: Math.max(1, Number(amount) || 1)
    });

    const result = pushItemIntoInventory(item);
    refresh();
    return result;
  }

  function removeItem(itemId, amount = 1) {
    const safeId = Number(itemId);
    let remaining = Math.max(1, Number(amount) || 1);

    for (let i = data.items.length - 1; i >= 0 && remaining > 0; i -= 1) {
      const item = data.items[i];
      if (Number(item.id) !== safeId) continue;

      if (item.stackable) {
        const take = Math.min(remaining, Math.max(0, Number(item.amount) || 0));
        item.amount -= take;
        remaining -= take;
        if (item.amount <= 0) data.items.splice(i, 1);
      } else {
        data.items.splice(i, 1);
        remaining -= 1;
      }
    }

    syncHotkeysAfterInventoryChange();
    state.selectedIndex = clampIndex(state.selectedIndex);
    refresh();
    return remaining <= 0;
  }

  function getSelectedItem() {
    return data.items[state.selectedIndex] || null;
  }

  // ---------------------------------------------------------------------------
  // Dados e banco de itens
  // ---------------------------------------------------------------------------

  function ensureDataShape() {
    if (!Array.isArray(data.items)) data.items = [];
    if (!Array.isArray(data.dropList)) data.dropList = [];
    if (!Array.isArray(data.hotkeys)) data.hotkeys = [0, 0, 0];
    while (data.hotkeys.length < 3) data.hotkeys.push(0);
    data.hotkeys = data.hotkeys.slice(0, 3).map((value) => Number(value) || 0);
    if (!data.equips || typeof data.equips !== "object") data.equips = {};
    data.gold = Math.max(0, Number(data.gold) || DEFAULT_GOLD);
  }

  function loadItemDB() {
    if (state.dbLoaded || state.dbLoading) return;

    state.dbLoading = true;
    fetchTextFile(resolveProjectPath(ITEM_DB_PATH)).then((text) => {
      const parsed = JSON.parse(text || "[]");
      state.itemDB = Array.isArray(parsed) ? parsed.map(normalizeItemDefinition).filter(Boolean) : [];
      state.dbLoaded = true;
      state.dbLoading = false;
      ensureSeedItems();
      refresh();
    }).catch((error) => {
      state.dbLoading = false;
      console.warn("[RPG Inventory] Falha ao carregar itemDB.db:", error);
    });
  }

  function ensureSeedItems() {
    if (!state.dbLoaded || data.items.length > 0) return;

    [3, 3, 3, 2, 1, 4, 5, 6].forEach((id) => addItem(id, 1));
    data.gold = DEFAULT_GOLD;
  }

  function normalizeItemDefinition(raw) {
    if (!raw || typeof raw !== "object") return null;
    const id = Number(raw.id ?? raw.ID);
    if (!Number.isFinite(id)) return null;

    return {
      id,
      name: String(raw.name ?? raw.Name ?? `Item ${id}`),
      description: String(raw.description ?? raw.info ?? ""),
      icon: String(raw.icon ?? raw.texture ?? ""),
      func: String(raw.func ?? ""),
      type: String(raw.type ?? raw.category ?? "item"),
      stackable: toBool(raw.stackable, true),
      consumable: toBool(raw.consumable ?? raw.isConsumible, false),
      maxStack: Math.max(1, Number(raw.maxStack) || 99),
      amount: Math.max(1, Number(raw.amount) || 1),
      raw
    };
  }

  function normalizeInventoryItem(raw) {
    const definition = normalizeItemDefinition(raw) || {
      id: Number(raw && (raw.id ?? raw.ID)) || 0,
      name: "Unknown Item",
      description: "",
      icon: "",
      func: "",
      type: "item",
      stackable: true,
      consumable: false,
      maxStack: 99,
      amount: 1,
      raw: raw || {}
    };
    return {
      id: definition.id,
      name: definition.name,
      description: definition.description,
      icon: definition.icon,
      func: definition.func,
      type: definition.type,
      stackable: definition.stackable,
      consumable: definition.consumable,
      maxStack: definition.maxStack,
      amount: Math.max(1, Number(raw && raw.amount) || definition.amount || 1)
    };
  }

  function getItemDefinition(itemId) {
    const safeId = Number(itemId);
    return state.itemDB.find((item) => Number(item.id) === safeId) || null;
  }

  function pushItemIntoInventory(item) {
    if (item.stackable) {
      const existing = data.items.find((entry) => Number(entry.id) === Number(item.id) && entry.stackable);
      if (existing) {
        const nextAmount = Math.min(existing.maxStack || item.maxStack || 99, (Number(existing.amount) || 0) + (Number(item.amount) || 1));
        if (nextAmount <= existing.amount) return false;
        existing.amount = nextAmount;
        return true;
      }
    }

    if (data.items.length >= MAX_SLOTS) {
      console.warn("[RPG Inventory] Inventario cheio.");
      return false;
    }

    data.items.push(normalizeInventoryItem(item));
    return true;
  }

  // ---------------------------------------------------------------------------
  // Ações de item e hotkeys
  // ---------------------------------------------------------------------------

  function useSelectedItem() {
    const item = getSelectedItem();
    if (!item) return false;

    if (!item.func) {
      console.log(`[RPG Inventory] ${item.name} nao tem funcao de uso configurada.`);
      refresh();
      return false;
    }

    const handled = runItemFunction(item);
    if (!handled) {
      console.warn(`[RPG Inventory] Funcao de item nao encontrada: ${item.func}`);
    }

    refresh();
    return handled;
  }

  function openActionMenu() {
    const item = getSelectedItem();
    if (!item) return false;

    state.actionMenuOpen = true;
    state.actionMenuIndex = 0;
    refreshActionMenu();
    return true;
  }

  function closeActionMenu() {
    state.actionMenuOpen = false;
    state.actionMenuIndex = 0;
    if (EDGE && EDGE.setWidgetVisible) EDGE.setWidgetVisible(UI.actionPopup, false);
    if (EDGE && EDGE.removeInterface) EDGE.removeInterface(ACTION_INTERFACE);
    refreshActionMenu();
    return true;
  }

  function updateActionMenuInput() {
    updateActionSelectionFromMouse();

    if (pressedAction(INPUT_ACTIONS.CANCEL)) {
      closeActionMenu();
      return;
    }

    if (pressedAction(INPUT_ACTIONS.UP)) {
      state.actionMenuIndex = wrapIndex(state.actionMenuIndex - 1, 3);
      refreshActionMenu();
    }

    if (pressedAction(INPUT_ACTIONS.DOWN)) {
      state.actionMenuIndex = wrapIndex(state.actionMenuIndex + 1, 3);
      refreshActionMenu();
    }

    if (!isActionInputBlocked() && pressedAction(INPUT_ACTIONS.ACTION)) {
      confirmActionMenu(state.actionMenuIndex);
    }
  }

  function confirmActionMenu(index = state.actionMenuIndex) {
    const safeIndex = wrapIndex(index, 3);
    if (safeIndex === 0) {
      closeActionMenu();
      useSelectedItem();
      return true;
    }
    if (safeIndex === 1) {
      closeActionMenu();
      dropSelectedItem();
      return true;
    }
    closeActionMenu();
    return true;
  }

  function dropSelectedItem() {
    const item = getSelectedItem();
    if (!item) return false;

    if (!Array.isArray(data.dropList)) data.dropList = [];
    data.dropList.push({ ...item });
    data.items.splice(state.selectedIndex, 1);
    syncHotkeysAfterInventoryChange();
    state.selectedIndex = clampIndex(Math.min(state.selectedIndex, data.items.length - 1));
    console.log(`[RPG Inventory] Drop: ${item.name}`);
    refresh();
    return true;
  }

  function defaultItemAction(item) {
    const type = String(item.type || "").toUpperCase();
    if (EQUIP_TYPES.has(type)) {
      data.equips[type] = { ...item, amount: 1 };
      removeOneFromSelectedStack();
      console.log(`[RPG Inventory] Equipado: ${item.name}`);
      return;
    }

    if (item.consumable || String(item.type || "").toLowerCase() === "food") {
      removeOneFromSelectedStack();
      console.log(`[RPG Inventory] Usado: ${item.name}`);
      return;
    }

    console.log(`[RPG Inventory] Item selecionado: ${item.name}`);
  }

  function runItemFunction(item) {
    if (!item.func) return false;
    const actions = RPG_ROOT.InventoryActions || null;
    const action = (actions && actions[item.func]) || (typeof globalThis !== "undefined" ? globalThis[item.func] : null);
    if (typeof action !== "function") return false;

    action({
      inventory: api,
      item,
      data,
      state,
      edge: typeof EDGE !== "undefined" ? EDGE : null,
      consumeSelectedItem: removeOneFromSelectedStack,
      dropSelectedItem
    });
    return true;
  }

  function removeOneFromSelectedStack() {
    const item = getSelectedItem();
    if (!item) return false;

    if (item.stackable && item.amount > 1) item.amount -= 1;
    else data.items.splice(state.selectedIndex, 1);

    syncHotkeysAfterInventoryChange();
    state.selectedIndex = clampIndex(state.selectedIndex);
    return true;
  }

  function updateHotkeyAssignment() {
    if (pressedAction(INPUT_ACTIONS.HOTKEY_1)) assignSelectedToHotkey(0);
    if (pressedAction(INPUT_ACTIONS.HOTKEY_2)) assignSelectedToHotkey(1);
    if (pressedAction(INPUT_ACTIONS.HOTKEY_3)) assignSelectedToHotkey(2);
  }

  function updateHotkeyConsumption() {
    if (pressedAction(INPUT_ACTIONS.HOTKEY_1)) consumeHotkey(0);
    if (pressedAction(INPUT_ACTIONS.HOTKEY_2)) consumeHotkey(1);
    if (pressedAction(INPUT_ACTIONS.HOTKEY_3)) consumeHotkey(2);
  }

  function consumeHotkey(index) {
    const slot = Math.max(0, Math.min(2, Math.floor(Number(index) || 0)));
    const itemId = Number(data.hotkeys[slot]) || 0;
    if (!itemId) return false;

    const itemIndex = data.items.findIndex((entry) => Number(entry.id) === itemId);
    if (itemIndex < 0) {
      data.hotkeys[slot] = 0;
      return false;
    }

    const previousIndex = state.selectedIndex;
    state.selectedIndex = itemIndex;
    useSelectedItem();
    state.selectedIndex = clampIndex(Math.min(previousIndex, data.items.length - 1));
    return true;
  }

  function assignSelectedToHotkey(index) {
    const slot = Math.max(0, Math.min(2, Math.floor(Number(index) || 0)));
    const item = getSelectedItem();
    if (!item || !isHotkeyItem(item)) return false;

    for (let i = 0; i < data.hotkeys.length; i += 1) {
      if (i !== slot && Number(data.hotkeys[i]) === Number(item.id)) data.hotkeys[i] = 0;
    }

    data.hotkeys[slot] = Number(item.id) || 0;
    refreshHotkeys();
    return true;
  }

  function isHotkeyItem(item) {
    return !!(item && (item.consumable || String(item.type || "").toLowerCase() === "food"));
  }

  function syncHotkeysAfterInventoryChange() {
    for (let i = 0; i < data.hotkeys.length; i += 1) {
      const itemId = Number(data.hotkeys[i]) || 0;
      if (itemId > 0 && countItem(itemId) <= 0) data.hotkeys[i] = 0;
    }
  }

  function countItem(itemId) {
    const safeId = Number(itemId);
    return data.items.reduce((total, item) => {
      if (Number(item.id) !== safeId) return total;
      return total + (item.stackable ? Math.max(0, Number(item.amount) || 0) : 1);
    }, 0);
  }

  // ---------------------------------------------------------------------------
  // Seleção
  // ---------------------------------------------------------------------------

  function updateSelectionFromKeyboard() {
    let nextIndex = state.selectedIndex;
    if (pressedAction(INPUT_ACTIONS.LEFT)) nextIndex -= 1;
    if (pressedAction(INPUT_ACTIONS.RIGHT)) nextIndex += 1;
    if (pressedAction(INPUT_ACTIONS.UP)) nextIndex -= COLUMNS;
    if (pressedAction(INPUT_ACTIONS.DOWN)) nextIndex += COLUMNS;

    nextIndex = Math.max(0, Math.min(MAX_SLOTS - 1, nextIndex));
    if (nextIndex !== state.selectedIndex) {
      state.selectedIndex = nextIndex;
      refresh();
    }
  }

  function updateActionSelectionFromMouse() {
    const hovered = getHoveredActionIndex();
    if (hovered < 0 || hovered === state.actionMenuIndex) return;

    state.actionMenuIndex = hovered;
    refreshActionMenu();
  }

  function updateSelectionFromMouse() {
    const hovered = getHoveredSlotIndex();
    if (hovered < 0 || hovered === state.selectedIndex) return;

    state.selectedIndex = hovered;
    refresh();
  }

  function clickSlot(index) {
    const slot = Math.max(0, Math.min(MAX_SLOTS - 1, Math.floor(Number(index) || 0)));
    state.selectedIndex = slot;

    if (data.items[slot]) openActionMenu();
    else {
      closeActionMenu();
      refresh();
    }
  }

  function clampIndex(index) {
    return Math.max(0, Math.min(MAX_SLOTS - 1, Math.floor(Number(index) || 0)));
  }

  // ---------------------------------------------------------------------------
  // Interface
  // ---------------------------------------------------------------------------

  function showInterface() {
    if (EDGE.addInterface) EDGE.addInterface(INTERFACE);
    if (EDGE.removeInterface) EDGE.removeInterface(ACTION_INTERFACE);
    EDGE.setWidgetVisible(UI.root, true);
    EDGE.setFocusedWidget && EDGE.setFocusedWidget(UI.slotPrefix + state.selectedIndex);
  }

  function hideInterface() {
    EDGE.setWidgetVisible(UI.actionPopup, false);
    EDGE.setWidgetVisible(UI.cursor, false);
    EDGE.setWidgetVisible(UI.root, false);
    if (EDGE.removeInterface) EDGE.removeInterface(ACTION_INTERFACE);
    if (EDGE.removeInterface) EDGE.removeInterface(INTERFACE);
  }

  function refresh() {
    if (!state.active) return;

    EDGE.setWidgetText(UI.title, "Inventory");
    EDGE.setWidgetText(UI.gold, `◒ ${data.gold}`);
    refreshSlots();
    refreshInfo();
    refreshHotkeys();
    refreshActionMenu();
  }

  function refreshSlots() {
    for (let i = 0; i < MAX_SLOTS; i += 1) {
      const item = data.items[i] || null;
      const slotName = UI.slotPrefix + i;
      const iconName = UI.iconPrefix + i;
      const amountName = UI.amountPrefix + i;

      EDGE.setWidgetVisible(slotName, true);
      EDGE.setWidgetEnabled(slotName, true);
      EDGE.setWidgetText(slotName, "");
      EDGE.setWidgetColor(slotName, "backgroundColor", "rgba(50, 75, 126, 0.72)");
      EDGE.setWidgetColor(slotName, "borderColor", "rgba(154, 177, 228, 0.48)");

      EDGE.setWidgetVisible(iconName, !!item);
      EDGE.applyDataToWidget && EDGE.applyDataToWidget(iconName, { texture: item ? item.icon : "" });

      const showAmount = !!(item && item.stackable && Number(item.amount) > 1);
      EDGE.setWidgetVisible(amountName, showAmount);
      EDGE.setWidgetText(amountName, showAmount ? String(item.amount) : "");
    }

    refreshSlotCursor();
  }

  function refreshSlotCursor() {
    const col = state.selectedIndex % COLUMNS;
    const row = Math.floor(state.selectedIndex / COLUMNS);
    const x = SLOT_GRID_X + col * (SLOT_SIZE + SLOT_SPACING);
    const y = SLOT_GRID_Y + row * (SLOT_SIZE + SLOT_SPACING);
    const size = SLOT_SIZE;

    EDGE.setWidgetVisible && EDGE.setWidgetVisible(UI.cursor, state.active && !state.actionMenuOpen);
    EDGE.applyDataToWidget && EDGE.applyDataToWidget(UI.cursor, {
      x,
      y,
      width: size,
      height: size,
      margin: [x, y, -(x + size), -(y + size)]
    });
  }

  function refreshActionMenu() {
    const item = getSelectedItem();
    const visible = !!(state.actionMenuOpen && item);
    if (visible && EDGE.addInterface) EDGE.addInterface(ACTION_INTERFACE);
    if (!visible && EDGE.removeInterface) EDGE.removeInterface(ACTION_INTERFACE);
    EDGE.setWidgetVisible(UI.actionPopup, visible);
    if (!visible) return;

    EDGE.setWidgetText(UI.actionPopupName, item.name || "");
    EDGE.applyDataToWidget && EDGE.applyDataToWidget(UI.actionPreviewIcon, { texture: item.icon || "" });
    EDGE.setWidgetVisible(UI.actionPreviewIcon, !!item.icon);

    const buttons = [UI.actionUse, UI.actionDrop, UI.actionCancel];
    buttons.forEach((buttonName, index) => {
      const selected = index === state.actionMenuIndex;
      EDGE.setWidgetColor(buttonName, "backgroundColor", selected ? "rgb(100, 135, 198)" : "rgb(80, 110, 170)");
      EDGE.setWidgetColor(buttonName, "borderColor", selected ? "#f5dc8a" : "rgba(154, 177, 228, 0.70)");
    });
  }

  function refreshInfo() {
    const item = getSelectedItem();
    EDGE.setWidgetText(UI.infoName, item ? item.name : "");
    EDGE.setWidgetText(UI.infoDescription, item ? wrapText(item.description || "", 28) : "Selecione um item.");
    EDGE.setWidgetEnabled(UI.actionButton, !!item);
    EDGE.setWidgetColor(UI.actionButton, "backgroundColor", item ? "rgba(77, 147, 255, 0.5)" : "rgba(255,255,255,0.08)");
  }

  function refreshHotkeys() {
    for (let i = 0; i < 3; i += 1) {
      const itemId = Number(data.hotkeys[i]) || 0;
      const item = itemId ? (getItemDefinition(itemId) || data.items.find((entry) => Number(entry.id) === itemId)) : null;
      const total = itemId ? countItem(itemId) : 0;
      const iconName = UI.hotkeyIconPrefix + i;
      const amountName = UI.hotkeyAmountPrefix + i;

      EDGE.setWidgetVisible(iconName, !!item && total > 0);
      EDGE.applyDataToWidget && EDGE.applyDataToWidget(iconName, { texture: item && total > 0 ? item.icon : "" });
      EDGE.setWidgetVisible(amountName, !!item && total > 1);
      EDGE.setWidgetText(amountName, item && total > 1 ? String(total) : "");
    }
  }

  // ---------------------------------------------------------------------------
  // Integração com Main e input
  // ---------------------------------------------------------------------------

  function canOpenInventoryNow() {
    const main = RPG_ROOT.Main || null;
    if (!main || typeof main.canOpenInterface !== "function") return true;
    if (typeof main.getState === "function" && main.getState() === "START") return true;
    return !!main.canOpenInterface("inventory");
  }

  function setMainState(stateName) {
    const main = RPG_ROOT.Main || null;
    if (!main || typeof main.setState !== "function") return;
    main.setState(stateName);
  }

  function blockOpenUntilToggleReleased() {
    state.waitToggleRelease = isToggleDown();
  }

  function updateToggleReleaseLock() {
    if (state.waitToggleRelease && !isToggleDown()) state.waitToggleRelease = false;
  }

  function blockActionInputFromGUI() {
    state.waitActionRelease = true;
    state.guiActionBlockedUntil = Math.max(state.guiActionBlockedUntil, nowMs() + 120);
  }

  function updateActionReleaseLock() {
    if (!state.waitActionRelease && state.guiActionBlockedUntil <= 0) return;
    const stillBlockedByTime = nowMs() < state.guiActionBlockedUntil;
    const stillHeld = isActionDown() || isPointerSelectDown();
    if (!stillBlockedByTime && !stillHeld) {
      state.waitActionRelease = false;
      state.guiActionBlockedUntil = 0;
    }
  }

  function isActionInputBlocked() {
    return state.waitActionRelease || nowMs() < state.guiActionBlockedUntil;
  }

  function isToggleDown() {
    return !!(Input && Input.down && Input.down(INPUT_ACTIONS.TOGGLE));
  }

  function isActionDown() {
    return !!(Input && Input.down && Input.down(INPUT_ACTIONS.ACTION));
  }

  function isPointerSelectDown() {
    return !!(Input && Input.down && Input.down(INPUT_ACTIONS.POINTER_SELECT));
  }

  function pressedAction(actionName) {
    return !!(Input && Input.pressed && Input.pressed(actionName));
  }

  function isOpeningInputFrame() {
    return nowMs() - state.openedAt < 120;
  }

  // ---------------------------------------------------------------------------
  // Mouse e utilitários
  // ---------------------------------------------------------------------------

  function getHoveredSlotIndex() {
    if (typeof document === "undefined" || !document.elementFromPoint) return -1;

    const point = getMouseClientPoint();
    if (!point) return -1;

    let element = document.elementFromPoint(point.x, point.y);
    while (element) {
      const widgetId = String((element.dataset && element.dataset.widgetId) || "");
      if (widgetId.startsWith(UI.slotPrefix)) {
        const index = Number(widgetId.replace(UI.slotPrefix, ""));
        return Number.isFinite(index) ? index : -1;
      }
      element = element.parentElement;
    }
    return -1;
  }

  function getHoveredActionIndex() {
    const hovered = getHoveredWidgetName();
    if (hovered === UI.actionUse) return 0;
    if (hovered === UI.actionDrop) return 1;
    if (hovered === UI.actionCancel) return 2;
    return -1;
  }

  function getHoveredWidgetName() {
    if (typeof document === "undefined" || !document.elementFromPoint) return "";

    const point = getMouseClientPoint();
    if (!point) return "";

    let element = document.elementFromPoint(point.x, point.y);
    while (element) {
      const widgetId = String((element.dataset && element.dataset.widgetId) || "");
      if (widgetId) return widgetId;
      element = element.parentElement;
    }
    return "";
  }

  function getMouseClientPoint() {
    const mouse = getMouseState();
    if (!mouse) return null;

    const clientX = Number(mouse.clientX);
    const clientY = Number(mouse.clientY);
    if (Number.isFinite(clientX) && Number.isFinite(clientY)) return { x: clientX, y: clientY };

    const x = Number(mouse.x);
    const y = Number(mouse.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;

    const canvas = getCanvasElement();
    const rect = canvas && canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
    if (!rect) return { x, y };

    return { x: rect.left + x, y: rect.top + y };
  }

  function getMouseState() {
    if (EDGE && EDGE.getMousePosition) return EDGE.getMousePosition();
    if (Input && Input.mouse) return Input.mouse;
    return null;
  }

  function getCanvasElement() {
    if (EDGE && EDGE.canvas) return EDGE.canvas;
    if (EDGE && EDGE.engine && EDGE.engine.canvas) return EDGE.engine.canvas;
    if (typeof document !== "undefined" && document.querySelector) return document.querySelector("canvas");
    return null;
  }

  function getGUIEventName(guiEvent) {
    const widget = guiEvent.widget || {};
    return String(
      guiEvent.logicName
      || guiEvent.widgetId
      || guiEvent.action
      || widget.logicName
      || widget.id
      || widget.action
      || ""
    );
  }

  function resolveProjectPath(path) {
    const normalized = String(path || "").replace(/\\/g, "/").replace(/^\.?\//, "").trim();
    if (/^[a-zA-Z]:\//.test(normalized) || normalized.startsWith("//")) return normalized;
    const edgeApi = typeof EDGE !== "undefined" ? EDGE : null;
    if (edgeApi && edgeApi.engine && typeof edgeApi.engine.absolutizePath === "function") {
      return edgeApi.engine.absolutizePath(normalized);
    }
    const root = String(
      (typeof window !== "undefined" && window.projectRoot)
      || (edgeApi && edgeApi.engine && edgeApi.engine.projectRoot)
      || ""
    ).replace(/\\/g, "/").replace(/\/$/, "");
    return root ? `${root}/${normalized}` : normalized;
  }

  function fetchTextFile(absolutePath) {
    if (typeof fetch !== "function") {
      return Promise.reject(new Error("fetch indisponivel neste runtime."));
    }
    return fetch(`/fs/read?path=${encodeURIComponent(absolutePath)}&t=${Date.now()}`).then((response) => {
      if (!response.ok) throw new Error(`Arquivo nao encontrado: ${absolutePath}`);
      return response.text();
    });
  }

  function wrapText(text, cols) {
    const result = [];
    const words = String(text || "").split(/\s+/).filter(Boolean);
    let line = "";
    words.forEach((word) => {
      if ((line + " " + word).trim().length > cols && line.length > 0) {
        result.push(line);
        line = word;
      } else {
        line = (line + " " + word).trim();
      }
    });
    if (line.length > 0) result.push(line);
    return result.join("\n");
  }

  function wrapIndex(index, length) {
    if (length <= 0) return 0;
    if (index < 0) return length - 1;
    if (index >= length) return 0;
    return index;
  }

  function toBool(value, fallback = false) {
    if (typeof value === "boolean") return value;
    if (typeof value === "number") return value !== 0;
    if (typeof value === "string") {
      const token = value.trim().toLowerCase();
      if (["true", "yes", "on", "1"].includes(token)) return true;
      if (["false", "no", "off", "0", ""].includes(token)) return false;
    }
    return !!fallback;
  }

  function nowMs() {
    if (typeof performance !== "undefined" && performance.now) return performance.now();
    return Date.now();
  }

  const api = {
    start,
    update: updateInventory,
    open,
    close,
    toggle,
    isActive,
    isSelfUpdating: () => true,
    ensureUI,
    onGUIClick,
    addItem,
    removeItem,
    useSelectedItem,
    consumeSelectedItem: removeOneFromSelectedStack,
    dropSelectedItem,
    assignSelectedToHotkey,
    getSelectedItem,
    data,
    state
  };

  return api;
}

RPG_ROOT.Inventory = createInventoryCore();

this.Inventory = RPG_ROOT.Inventory;
this.start = () => RPG_ROOT.Inventory.start();
this.update = update;
this.openInventory = openInventory;
this.closeInventory = closeInventory;
