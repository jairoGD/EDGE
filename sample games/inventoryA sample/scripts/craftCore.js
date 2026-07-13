const RPG_ROOT = globalThis.RPGTemplate || (globalThis.RPGTemplate = {});

/*
  CraftCore
  ---------
  Sistema de craft do template RPG.

  Uso:
  - No NPC, crie uma variavel String "craftItems" com IDs separados por virgula.
  - Nos itens do itemDB.db, use craftMat e craftMatAmount para definir receita.
  - No Dialogue Editor, chame openCraft() em scripts/craftCore.js.
*/

function openCraft(target, context) {
  const safeContext = getDialogueCallContext(context);
  closeDialogueBeforeOpeningInterface(context);
  return RPG_ROOT.Craft.open(target || getDialogueTarget(context), safeContext);
}

function closeCraft() {
  RPG_ROOT.Craft.close();
  return true;
}

function update() {
  if (RPG_ROOT.Craft && typeof RPG_ROOT.Craft.update === "function") {
    RPG_ROOT.Craft.update();
  }
  return true;
}

function getDialogueCallContext(context) {
  return context && context.context ? context.context : (context || {});
}

function getDialogueTarget(context) {
  if (context && context.target) return context.target;
  const dialogState = RPG_ROOT.DialogCore && RPG_ROOT.DialogCore.state;
  return dialogState && dialogState.currentTarget ? dialogState.currentTarget : null;
}

function closeDialogueBeforeOpeningInterface(context) {
  const dialog = context && context.dialog ? context.dialog : (RPG_ROOT.DialogCore || null);
  if (dialog && typeof dialog.isActive === "function" && !dialog.isActive()) return false;
  if (dialog && typeof dialog.close === "function") {
    dialog.close();
    return true;
  }
  return false;
}

function createCraftCore() {
  const CONFIG = {
    interface: "interface_rpg_craft",
    actionInterface: "interface_rpg_craft_action",
    visibleSlots: 6,
    maxVisibleMaterials: 5,
    craftedAmount: 1,

    // Text/icon shown before the amount owned by the player in each craft slot.
    ownedItemIcon: "👜",

    openCraftSE: "openCraftSE", // Audio: craft window opened.
    closeCraftSE: "closeCraftSE", // Audio: craft window closed.
    craftItemSE: "craftItemSE" // Audio: item crafted successfully.
  };

  const UI = {
    root: "craft_root",
    title: "craft_title",
    close: "craft_close_btn",
    description: "craft_description",
    listPanel: "craft_list_panel",
    listGrid: "craft_list_grid",
    slotCursor: "craft_slot_cursor",
    slotPrefix: "craft_slot_",
    iconPrefix: "craft_slot_icon_",
    namePrefix: "craft_slot_name_",
    ownedPrefix: "craft_slot_owned_",
    materialIconPrefix: "craft_mat_icon_",
    materialNamePrefix: "craft_mat_name_",
    materialAmountPrefix: "craft_mat_amount_",
    actionRoot: "craft_action_root",
    actionIcon: "craft_action_icon",
    actionName: "craft_action_name",
    actionConfirm: "craft_action_confirm",
    actionCancel: "craft_action_cancel",
    actionCursor: "craft_action_cursor"
  };

  const INPUT_ACTIONS = {
    ACTION: "rpg_interact",
    CANCEL: "rpg_cancel",
    UP: "rpg_inventory_up",
    DOWN: "rpg_inventory_down",
    POINTER_SELECT: "rpg_pointer_select"
  };

  const WARNINGS = {
    cannotOpenCraft: "Cannot open craft right now.",
    selectItem: "Select an item to craft.",
    inventoryUnavailable: "Inventory is unavailable.",
    missingMaterials: "Not enough materials.",
    inventoryFull: "Inventory is full.",
    invalidRecipe: "This item has no craft recipe."
  };

  const ACTION_MENU = {
    buttons: [UI.actionConfirm, UI.actionCancel],
    cursor: UI.actionCursor,
    x: 0,
    y: -36,
    width: 288,
    height: 54,
    spacing: 18,
    normalBackground: "rgb(80, 110, 170)",
    selectedBackground: "rgb(100, 135, 198)",
    normalBorder: "rgba(185, 205, 248, 0.75)",
    selectedBorder: "#f5dc8a"
  };

  const state = {
    active: false,
    selectedIndex: 0,
    scrollIndex: 0,
    actionOpen: false,
    actionIndex: 0,
    openedAt: 0,
    items: [],
    craftItemIds: [],
    target: null,
    mouseHoverLocked: true,
    mouseLockPoint: null,
    waitActionRelease: false,
    waitCancelRelease: false
  };

  function start() {
    hideInterface();
    return true;
  }

  function ensureUI() {
    hideInterface();
  }

  function open(target, context = {}) {
    if (!canOpenCraftNow()) {
      notifyWarning(WARNINGS.cannotOpenCraft);
      return false;
    }

    state.target = target || null;
    state.craftItemIds = parseItemIds(
      (context && (context.items || context.craftItems || context.itemList))
      || readObjectVar(target, "craftItems", readObjectVar(target, "craftItens", readObjectVar(target, "itemList", "")))
    );
    state.items = getCraftItems();
    return openCommon();
  }

  function close() {
    if (!state.active) return false;
    state.active = false;
    state.actionOpen = false;
    hideInterface();
    setMainState("GAMEPLAY");
    logic.System.sendMessage(CONFIG.closeCraftSE); // Audio: craft window closed.
    return true;
  }

  function isActive() {
    return state.active;
  }

  function updateCraft() {
    if (!state.active) return false;

    state.items = getCraftItems();
    syncVirtualGridScroll();
    updateActionReleaseLock();
    refresh();
    if (isOpeningInputFrame()) return true;

    if (state.actionOpen) {
      updateActionMenuInput();
      return true;
    }

    if (pressedCancelAction()) {
      markCancelInputHandled();
      close();
      return true;
    }

    updateSelectionFromMouse();
    updateSelectionFromKeyboard();

    if (!isActionInputBlocked() && pressedAction(INPUT_ACTIONS.ACTION)) {
      openActionMenu();
    }

    return true;
  }

  function onGUIClick(guiEvent) {
    if (!guiEvent || !state.active) return false;
    const logicName = getGUIEventName(guiEvent);

    if (state.actionOpen) {
      if (logicName === UI.actionConfirm) {
        state.actionIndex = 0;
        playTemplateSE("confirmSE");
        confirmAction();
        consumeActionInput();
        return true;
      }

      if (logicName === UI.actionCancel) {
        state.actionIndex = 1;
        playTemplateSE("confirmSE");
        confirmAction();
        consumeActionInput();
        return true;
      }

      return true;
    }

    if (isCloseWidgetEvent(guiEvent, logicName)) {
      playTemplateSE("confirmSE");
      close();
      consumeActionInput();
      return true;
    }

    if (logicName.startsWith(UI.slotPrefix)) {
      const visibleIndex = Number(logicName.replace(UI.slotPrefix, ""));
      const virtualIndex = Number(guiEvent && guiEvent.widget && guiEvent.widget.virtualIndex);
      const itemIndex = Number.isFinite(virtualIndex) && virtualIndex >= 0 ? virtualIndex : state.scrollIndex + visibleIndex;

      if (itemIndex >= 0 && itemIndex < state.items.length) {
        const changed = itemIndex !== state.selectedIndex;
        state.selectedIndex = itemIndex;
        if (changed) playTemplateSE("selectSE");
        playTemplateSE("confirmSE");
        openActionMenu();
      }

      consumeActionInput();
      return true;
    }

    return false;
  }

  function handleCancel() {
    if (!state.active) return false;
    if (state.actionOpen) {
      closeActionMenu();
      return true;
    }
    return close();
  }

  function openCommon() {
    state.active = true;
    state.selectedIndex = 0;
    state.scrollIndex = 0;
    state.actionOpen = false;
    state.actionIndex = 0;
    state.openedAt = nowMs();
    lockMouseHoverUntilMoved();
    showInterface();
    refresh();
    setMainState("CRAFT");
    logic.System.sendMessage(CONFIG.openCraftSE); // Audio: craft window opened.
    return true;
  }

  function openActionMenu() {
    const item = getSelectedItem();
    if (!item) {
      notifyWarning(WARNINGS.selectItem);
      return false;
    }

    state.actionOpen = true;
    state.actionIndex = 0;
    if (logic.addInterface) logic.addInterface(CONFIG.actionInterface);
    if (logic.setWidgetVisible) logic.setWidgetVisible(UI.actionRoot, true);
    refresh();
    return true;
  }

  function closeActionMenu() {
    state.actionOpen = false;
    state.actionIndex = 0;
    if (logic.setWidgetVisible) logic.setWidgetVisible(UI.actionRoot, false);
    if (logic.removeInterface) logic.removeInterface(CONFIG.actionInterface);
    refresh();
  }

  function updateActionMenuInput() {
    updateActionSelectionFromMouse();

    if (pressedCancelAction()) {
      markCancelInputHandled();
      closeActionMenu();
      return;
    }

    if (pressedAction(INPUT_ACTIONS.UP) || pressedAction(INPUT_ACTIONS.DOWN)) {
      state.actionIndex = state.actionIndex === 0 ? 1 : 0;
      playTemplateSE("selectSE");
      refreshActionMenu();
    }

    if (!isActionInputBlocked() && pressedAction(INPUT_ACTIONS.ACTION)) {
      playTemplateSE("confirmSE");
      confirmAction();
    }
  }

  function confirmAction() {
    if (state.actionIndex !== 0) {
      closeActionMenu();
      return true;
    }

    const result = craftSelectedItem();
    if (result) closeActionMenu();
    refresh();
    return result;
  }

  function craftSelectedItem() {
    const inventory = getInventoryCore();
    const item = getSelectedItem();
    if (!inventory || !inventory.data) {
      notifyWarning(WARNINGS.inventoryUnavailable);
      return false;
    }
    if (!item) {
      notifyWarning(WARNINGS.selectItem);
      return false;
    }

    const recipe = getRecipe(item);
    if (recipe.length <= 0) {
      notifyWarning(WARNINGS.invalidRecipe);
      return false;
    }
    if (!hasAllMaterials(recipe)) {
      notifyWarning(WARNINGS.missingMaterials);
      return false;
    }
    if (!canReceiveItem(item)) {
      notifyWarning(WARNINGS.inventoryFull);
      return false;
    }

    for (const material of recipe) {
      if (!inventory.removeItem || !inventory.removeItem(material.id, material.amount)) {
        notifyWarning(WARNINGS.missingMaterials);
        return false;
      }
    }

    const crafted = inventory.addItemObject
      ? inventory.addItemObject({ ...cloneItem(item), amount: CONFIG.craftedAmount, Amount: CONFIG.craftedAmount })
      : false;

    if (!crafted) {
      for (const material of recipe) {
        if (inventory.addItem) inventory.addItem(material.id, material.amount);
      }
      notifyWarning(WARNINGS.inventoryFull);
      return false;
    }

    logic.System.sendMessage(CONFIG.craftItemSE, undefined, { item: cloneItem(item), amount: CONFIG.craftedAmount }); // Audio: item crafted successfully.
    return true;
  }

  function showInterface() {
    if (logic.addInterface) logic.addInterface(CONFIG.interface);
    if (logic.removeInterface) logic.removeInterface(CONFIG.actionInterface);
    logic.setWidgetVisible(UI.root, true);
    setCraftListInteractive(true);
    logic.clearGuiFocus && logic.clearGuiFocus();
  }

  function hideInterface() {
    setCraftListInteractive(true);
    if (logic.setWidgetVisible) {
      logic.setWidgetVisible(UI.actionRoot, false);
      logic.setWidgetVisible(UI.root, false);
    }
    if (logic.removeInterface) {
      logic.removeInterface(CONFIG.actionInterface);
      logic.removeInterface(CONFIG.interface);
    }
  }

  function refresh() {
    if (!state.active) return;
    clampSelection(false);
    state.scrollIndex = clampScrollIndex(state.scrollIndex);

    logic.setWidgetText(UI.title, "Craft");
    setCraftListInteractive(!state.actionOpen);
    refreshVirtualGrid();
    refreshSlots();
    refreshSlotCursor();
    refreshDescription();
    refreshMaterials();
    refreshActionMenu();
  }

  function setCraftListInteractive(interactive) {
    if (logic.setVirtualGridInteractive) {
      logic.setVirtualGridInteractive(UI.listGrid, !!interactive);
      return;
    }
    if (logic.setWidgetInteractive) logic.setWidgetInteractive(UI.listGrid, !!interactive);
  }

  function refreshVirtualGrid() {
    if (!logic.setVirtualGridItemCount || !logic.setVirtualGridStartIndex) return;
    logic.setVirtualGridItemCount(UI.listGrid, state.items.length);
    logic.setVirtualGridStartIndex(UI.listGrid, state.scrollIndex);
  }

  function refreshSlots() {
    for (let index = 0; index < CONFIG.visibleSlots; index += 1) {
      const itemIndex = state.scrollIndex + index;
      const item = state.items[itemIndex] || null;
      const selected = itemIndex === state.selectedIndex;
      const row = UI.slotPrefix + index;

      logic.setWidgetVisible(row, true);
      logic.setWidgetText(row, "");
      logic.setWidgetColor(row, "backgroundColor", selected ? "rgba(115, 145, 205, 0.58)" : "rgba(60, 88, 145, 0.20)");
      logic.setWidgetColor(row, "borderColor", selected ? "#f5dc8a" : "rgba(154, 177, 228, 0.28)");
      logic.setWidgetVisible(UI.iconPrefix + index, !!item);
      logic.applyDataToWidget && logic.applyDataToWidget(UI.iconPrefix + index, { texture: item ? item.icon : "" });
      logic.setWidgetText(UI.namePrefix + index, item ? item.name : "");
      logic.setWidgetText(UI.ownedPrefix + index, item ? formatOwnedAmount(item) : "");
    }
  }

  function refreshSlotCursor() {
    const visibleIndex = state.selectedIndex - state.scrollIndex;
    const visible = !!(
      state.active && !state.actionOpen && visibleIndex >= 0 && visibleIndex < CONFIG.visibleSlots
      && state.selectedIndex >= 0 && state.selectedIndex < state.items.length
    );

    if (logic.setWidgetVisible) logic.setWidgetVisible(UI.slotCursor, visible);
    if (!visible || !logic.applyDataToWidget) return;

    const rect = getSelectedSlotRect(visibleIndex);
    const parentRect = logic.getWidgetRect ? logic.getWidgetRect(UI.listPanel) : null;
    if (!rect || !parentRect) return;

    const width = Math.max(1, Number(rect.width) || 1);
    const height = Math.max(1, Number(rect.height) || 1);
    const parentWidth = Math.max(1, Number(parentRect.width) || 1);
    const parentHeight = Math.max(1, Number(parentRect.height) || 1);
    const x = Number(rect.x) + width / 2 - parentWidth / 2;
    const y = Number(rect.y) + height / 2 - parentHeight / 2;

    logic.applyDataToWidget(UI.slotCursor, {
      x,
      y,
      width,
      height,
      margin: [x - width / 2, y - height / 2, -(x + width / 2), -(y + height / 2)]
    });
  }

  function refreshDescription() {
    const item = getSelectedItem();
    logic.setWidgetText(UI.description, item ? wrapText(item.description || "", 34) : "Select an item.");
  }

  function refreshMaterials() {
    const recipe = getRecipe(getSelectedItem());
    for (let index = 0; index < CONFIG.maxVisibleMaterials; index += 1) {
      const material = recipe[index] || null;
      const definition = material ? getItemDefinition(material.id) : null;
      const have = material ? countInventoryItem(material.id) : 0;
      const hasEnough = material ? have >= material.amount : false;

      logic.setWidgetVisible(UI.materialIconPrefix + index, !!material);
      logic.setWidgetVisible(UI.materialNamePrefix + index, !!material);
      logic.setWidgetVisible(UI.materialAmountPrefix + index, !!material);
      logic.applyDataToWidget && logic.applyDataToWidget(UI.materialIconPrefix + index, { texture: definition ? definition.icon : "" });
      logic.setWidgetText(UI.materialNamePrefix + index, definition ? definition.name : (material ? `Item ${material.id}` : ""));
      logic.setWidgetText(UI.materialAmountPrefix + index, material ? `${have}/${material.amount}` : "");
      logic.setWidgetColor(UI.materialAmountPrefix + index, "color", hasEnough ? "#f4f6fb" : "#ffb0a8");
    }
  }

  function refreshActionMenu() {
    const item = getSelectedItem();
    const visible = !!(state.actionOpen && item);
    if (visible && logic.addInterface) logic.addInterface(CONFIG.actionInterface);
    if (!visible && logic.removeInterface) logic.removeInterface(CONFIG.actionInterface);
    if (logic.setWidgetVisible) logic.setWidgetVisible(UI.actionRoot, visible);
    if (!visible) return;

    logic.setWidgetText(UI.actionName, item.name || "");
    logic.applyDataToWidget && logic.applyDataToWidget(UI.actionIcon, { texture: item.icon || "" });
    logic.setWidgetVisible(UI.actionIcon, !!item.icon);
    logic.setWidgetText(UI.actionConfirm, "Create");
    logic.setWidgetText(UI.actionCancel, "Cancel");
    refreshVerticalOptionCursor(ACTION_MENU, state.actionIndex, true);
  }

  function refreshVerticalOptionCursor(menu, selectedIndex, visible = true) {
    const buttons = Array.isArray(menu.buttons) ? menu.buttons : [];
    const safeIndex = wrapIndex(Math.floor(Number(selectedIndex) || 0), buttons.length);
    const cursorVisible = !!(visible && menu.cursor && buttons.length > 0);

    logic.setWidgetVisible && logic.setWidgetVisible(menu.cursor, cursorVisible);
    buttons.forEach((buttonName, index) => {
      const selected = cursorVisible && index === safeIndex;
      logic.setWidgetColor(buttonName, "backgroundColor", selected ? menu.selectedBackground : menu.normalBackground);
      logic.setWidgetColor(buttonName, "borderColor", selected ? menu.selectedBorder : menu.normalBorder);
      logic.setWidgetColor(buttonName, "color", selected ? "#ffffff" : "#f4f6fb");
    });

    if (!cursorVisible || !logic.applyDataToWidget) return;
    const y = menu.y + safeIndex * (menu.height + menu.spacing);
    logic.applyDataToWidget(menu.cursor, {
      x: menu.x,
      y,
      width: menu.width,
      height: menu.height,
      margin: [menu.x - menu.width / 2, y - menu.height / 2, -(menu.x + menu.width / 2), -(y + menu.height / 2)]
    });
  }

  function updateSelectionFromKeyboard() {
    let nextIndex = state.selectedIndex;
    if (pressedAction(INPUT_ACTIONS.UP)) nextIndex -= 1;
    if (pressedAction(INPUT_ACTIONS.DOWN)) nextIndex += 1;
    nextIndex = Math.max(0, Math.min(Math.max(0, state.items.length - 1), nextIndex));

    if (nextIndex !== state.selectedIndex) {
      state.selectedIndex = nextIndex;
      playTemplateSE("selectSE");
      ensureSelectionVisible();
      lockMouseHoverUntilMoved();
      refresh();
    }
  }

  function updateSelectionFromMouse() {
    const point = getMouseClientPoint();
    if (!point) return;
    if (state.mouseHoverLocked) {
      if (!hasMouseMovedSinceLock(point)) return;
      state.mouseHoverLocked = false;
    }

    const hovered = getHoveredSlotInfo(point);
    if (!hovered || hovered.itemIndex < 0 || hovered.itemIndex >= state.items.length || hovered.itemIndex === state.selectedIndex) return;

    state.selectedIndex = hovered.itemIndex;
    playTemplateSE("selectSE");
    refresh();
  }

  function updateActionSelectionFromMouse() {
    const hovered = getHoveredActionIndex();
    if (hovered < 0 || hovered === state.actionIndex) return;
    state.actionIndex = hovered;
    playTemplateSE("selectSE");
    refreshActionMenu();
  }

  function getCraftItems() {
    if (state.craftItemIds.length <= 0) return getCraftableDefinitions();
    return state.craftItemIds
      .map((itemId) => getItemDefinition(itemId))
      .filter(Boolean)
      .map(cloneItem);
  }

  function getCraftableDefinitions() {
    return getItemDB().filter((item) => getRecipe(item).length > 0).map(cloneItem);
  }

  function getRecipe(item) {
    const source = item && typeof item === "object" ? item : {};
    const raw = source.raw && typeof source.raw === "object" ? source.raw : {};
    const ids = normalizeArray(source.craftMat ?? source.craftMaterials ?? raw.craftMat ?? raw.craftMaterials);
    const amounts = normalizeArray(source.craftMatAmount ?? source.craftMaterialAmounts ?? raw.craftMatAmount ?? raw.craftMaterialAmounts);

    return ids.map((itemId, index) => ({
      id: Number(itemId),
      amount: Math.max(1, Number(amounts[index]) || 1)
    })).filter((entry) => Number.isFinite(entry.id) && entry.id > 0);
  }

  function hasAllMaterials(recipe) {
    return recipe.every((material) => countInventoryItem(material.id) >= material.amount);
  }

  function canReceiveItem(item) {
    const inventory = getInventoryCore();
    const data = getInventoryData();
    if (!inventory || !data || !Array.isArray(data.items)) return false;

    if (item && item.stackable) {
      const maxStack = Math.max(1, Number(item.maxStack) || 99);
      const targetStack = data.items.find((entry) => (
        Number(entry.id) === Number(item.id)
        && entry.stackable
        && readItemAmount(entry, 1) < maxStack
      ));
      if (targetStack) return true;
    }

    const maxSlots = Number(inventory.MAX_SLOTS) || 16;
    return data.items.length < maxSlots;
  }

  function countInventoryItem(itemId) {
    return getInventoryItems().reduce((total, item) => (
      Number(item.id) === Number(itemId)
        ? total + (item.stackable ? readItemAmount(item, 1) : 1)
        : total
    ), 0);
  }

  function formatOwnedAmount(item) {
    const icon = String(CONFIG.ownedItemIcon || "");
    return `${icon}${countInventoryItem(item && item.id)}`;
  }

  function parseItemIds(value) {
    if (Array.isArray(value)) return value.map((entry) => Number(entry)).filter((entry) => Number.isFinite(entry));
    return String(value || "")
      .split(/[,\s;|]+/)
      .map((entry) => Number(entry.trim()))
      .filter((entry) => Number.isFinite(entry));
  }

  function normalizeArray(value) {
    if (Array.isArray(value)) return value;
    if (typeof value === "string") return value.split(/[,\s;|]+/).map((entry) => entry.trim()).filter(Boolean);
    return [];
  }

  function getItemDB() {
    const inventory = getInventoryCore();
    return inventory && inventory.state && Array.isArray(inventory.state.itemDB) ? inventory.state.itemDB : [];
  }

  function getItemDefinition(itemId) {
    return getItemDB().find((item) => Number(item.id) === Number(itemId)) || null;
  }

  function getInventoryCore() {
    return RPG_ROOT.Inventory || null;
  }

  function getInventoryData() {
    const inventory = getInventoryCore();
    return inventory && inventory.data ? inventory.data : null;
  }

  function getInventoryItems() {
    const data = getInventoryData();
    return data && Array.isArray(data.items) ? data.items : [];
  }

  function getSelectedItem() {
    return state.items[state.selectedIndex] || null;
  }

  function readObjectVar(target, name, fallback = null) {
    const variants = [target, target && target.userData, target && target.userData && target.userData.gameObject];
    for (const candidate of variants) {
      const vars = candidate && Array.isArray(candidate.vars) ? candidate.vars : [];
      const found = vars.find((entry) => entry && entry.name === name);
      if (found) return found.value;
    }
    return fallback;
  }

  function readItemAmount(source, fallback = 1) {
    if (!source || typeof source !== "object") return Math.max(1, Number(fallback) || 1);
    return Math.max(1, Number(source.amount ?? source.Amount ?? source.quantity ?? source.qty ?? fallback) || Number(fallback) || 1);
  }

  function cloneItem(item) {
    return JSON.parse(JSON.stringify(item || {}));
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

  function clampSelection(keepVisible = true) {
    state.selectedIndex = Math.max(0, Math.min(Math.max(0, state.items.length - 1), Math.floor(Number(state.selectedIndex) || 0)));
    if (keepVisible) ensureSelectionVisible();
  }

  function syncVirtualGridScroll() {
    if (!logic.getVirtualGridVisibleRange) return;
    const range = logic.getVirtualGridVisibleRange(UI.listGrid);
    const startIndex = Number(range && range.startIndex);
    if (!Number.isFinite(startIndex)) return;

    const nextScrollIndex = clampScrollIndex(startIndex);
    const scrollChanged = nextScrollIndex !== state.scrollIndex;
    state.scrollIndex = nextScrollIndex;
    if (scrollChanged && state.items.length > 0 && (state.selectedIndex < state.scrollIndex || state.selectedIndex >= state.scrollIndex + CONFIG.visibleSlots)) {
      state.selectedIndex = Math.min(state.items.length - 1, state.scrollIndex);
    }
  }

  function ensureSelectionVisible() {
    if (state.selectedIndex < state.scrollIndex) state.scrollIndex = state.selectedIndex;
    if (state.selectedIndex >= state.scrollIndex + CONFIG.visibleSlots) state.scrollIndex = state.selectedIndex - CONFIG.visibleSlots + 1;
    state.scrollIndex = clampScrollIndex(state.scrollIndex);
  }

  function clampScrollIndex(index) {
    return Math.max(0, Math.min(Math.max(0, state.items.length - CONFIG.visibleSlots), Math.floor(Number(index) || 0)));
  }

  function getSelectedSlotRect(visibleIndex) {
    if (logic.getVirtualGridItemRect) {
      const rect = logic.getVirtualGridItemRect(UI.listGrid, state.selectedIndex, UI.listPanel);
      if (isValidRect(rect)) return rect;
    }
    if (logic.getVirtualGridSlotRect) {
      const rect = logic.getVirtualGridSlotRect(UI.listGrid, visibleIndex, UI.listPanel);
      if (isValidRect(rect)) return rect;
    }
    if (logic.getWidgetRect) {
      const rect = logic.getWidgetRect(UI.slotPrefix + visibleIndex);
      if (isValidRect(rect)) return rect;
    }
    return null;
  }

  function isValidRect(rect) {
    return !!(rect && Number.isFinite(Number(rect.x)) && Number.isFinite(Number(rect.y)) && Number(rect.width) > 0 && Number(rect.height) > 0);
  }

  function getHoveredSlotInfo(point = null) {
    if (typeof document === "undefined" || !document.elementFromPoint) return null;
    const safePoint = point || getMouseClientPoint();
    if (!safePoint) return null;

    let element = document.elementFromPoint(safePoint.x, safePoint.y);
    while (element) {
      const widgetId = String((element.dataset && element.dataset.widgetId) || "");
      if (widgetId.startsWith(UI.slotPrefix)) {
        const visibleIndex = Number(widgetId.replace(UI.slotPrefix, ""));
        const virtualIndex = Number(element.dataset && element.dataset.virtualIndex);
        return {
          visibleIndex,
          itemIndex: Number.isFinite(virtualIndex) && virtualIndex >= 0 ? virtualIndex : state.scrollIndex + visibleIndex
        };
      }
      element = element.parentElement;
    }
    return null;
  }

  function getHoveredActionIndex() {
    const hovered = getHoveredWidgetName();
    if (hovered === UI.actionConfirm) return 0;
    if (hovered === UI.actionCancel) return 1;
    return -1;
  }

  function getHoveredWidgetName(point = null) {
    if (typeof document === "undefined" || !document.elementFromPoint) return "";
    const safePoint = point || getMouseClientPoint();
    if (!safePoint) return "";

    let element = document.elementFromPoint(safePoint.x, safePoint.y);
    while (element) {
      const widgetId = String((element.dataset && element.dataset.widgetId) || "");
      if (widgetId) return widgetId;
      element = element.parentElement;
    }
    return "";
  }

  function lockMouseHoverUntilMoved() {
    state.mouseHoverLocked = true;
    state.mouseLockPoint = getMouseClientPoint();
  }

  function hasMouseMovedSinceLock(point) {
    const origin = state.mouseLockPoint;
    if (!origin) return true;
    return Math.abs(point.x - origin.x) > 2 || Math.abs(point.y - origin.y) > 2;
  }

  function getMouseClientPoint() {
    const mouse = logic && logic.getMousePosition ? logic.getMousePosition() : (Input && Input.mouse ? Input.mouse : null);
    if (!mouse) return null;
    if (Number.isFinite(Number(mouse.clientX)) && Number.isFinite(Number(mouse.clientY))) return { x: Number(mouse.clientX), y: Number(mouse.clientY) };

    const x = Number(mouse.x);
    const y = Number(mouse.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;

    const canvas = logic && logic.engine && logic.engine.canvas ? logic.engine.canvas : (document && document.querySelector ? document.querySelector("canvas") : null);
    const rect = canvas && canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
    return rect ? { x: rect.left + x, y: rect.top + y } : { x, y };
  }

  function pressedAction(actionName) {
    return !!(Input && Input.pressed && Input.pressed(actionName));
  }

  function pressedCancelAction() {
    const down = !!(Input && Input.down && Input.down(INPUT_ACTIONS.CANCEL));
    if (!down) {
      state.waitCancelRelease = false;
      return false;
    }
    if (state.waitCancelRelease) return false;
    state.waitCancelRelease = true;
    return true;
  }

  function updateActionReleaseLock() {
    if (!state.waitActionRelease) return;
    if (!Input || !Input.down || !Input.down(INPUT_ACTIONS.ACTION)) state.waitActionRelease = false;
  }

  function consumeActionInput() {
    state.waitActionRelease = true;
  }

  function isActionInputBlocked() {
    return state.waitActionRelease || !!(Input && Input.down && Input.down(INPUT_ACTIONS.POINTER_SELECT));
  }

  function isOpeningInputFrame() {
    return nowMs() - state.openedAt < 120;
  }

  function wrapIndex(index, length) {
    if (length <= 0) return 0;
    if (index < 0) return length - 1;
    if (index >= length) return 0;
    return index;
  }

  function getGUIEventName(guiEvent) {
    const widget = guiEvent.widget || {};
    return String(guiEvent.logicName || guiEvent.widgetId || guiEvent.action || widget.logicName || widget.id || widget.action || "");
  }

  function isCloseWidgetEvent(guiEvent, logicName = "") {
    const widget = guiEvent && guiEvent.widget ? guiEvent.widget : {};
    const candidates = [logicName, guiEvent && guiEvent.logicName, guiEvent && guiEvent.widgetId, guiEvent && guiEvent.action, widget.logicName, widget.id, widget.action, widget.name]
      .map((value) => String(value || "").trim());
    return candidates.some((value) => value === UI.close);
  }

  function canOpenCraftNow() {
    const main = RPG_ROOT.Main || null;
    if (!main || typeof main.canOpenInterface !== "function") return true;
    if (typeof main.getState === "function" && main.getState() === "START") return true;
    return !!main.canOpenInterface("craft");
  }

  function setMainState(stateName) {
    const main = RPG_ROOT.Main || null;
    if (main && typeof main.setState === "function") main.setState(stateName);
  }

  function playTemplateSE(configKey, content = null) {
    const main = RPG_ROOT.Main || null;
    if (main && typeof main.playSE === "function") return main.playSE(configKey, content);
    return false;
  }

  function notifyWarning(message, content = null) {
    const safeMessage = String(message || "").trim();
    if (!safeMessage) return false;
    const payload = content && typeof content === "object" ? { message: safeMessage, ...content } : safeMessage;

    if (typeof logic !== "undefined" && logic) {
      if (logic.System && typeof logic.System.sendMessage === "function") {
        logic.System.sendMessage("warning", undefined, payload);
        return true;
      }
      if (typeof logic.sendMessage === "function") {
        logic.sendMessage("warning", undefined, payload);
        return true;
      }
    }
    return false;
  }

  function markCancelInputHandled() {
    RPG_ROOT.cancelInputHandledAt = nowMs();
  }

  function nowMs() {
    if (typeof performance !== "undefined" && performance.now) return performance.now();
    return Date.now();
  }

  return {
    start,
    update: updateCraft,
    open,
    close,
    isActive,
    isSelfUpdating: () => true,
    ensureUI,
    onGUIClick,
    handleCancel,
    craftSelectedItem,
    getSelectedItem,
    CONFIG,
    state
  };
}

RPG_ROOT.Craft = RPG_ROOT.Craft || createCraftCore();

this.Craft = RPG_ROOT.Craft;
this.start = () => RPG_ROOT.Craft.start();
this.update = update;
this.openCraft = openCraft;
this.closeCraft = closeCraft;
this.onGUIClick = (guiEvent) => RPG_ROOT.Craft.onGUIClick(guiEvent);
