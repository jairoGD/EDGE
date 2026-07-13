const RPG_ROOT = globalThis.RPGTemplate || (globalThis.RPGTemplate = {});

/*
  ShopCore
  --------
  Sistema de loja do template RPG.

  Uso comum:
  - no dialogo do NPC, chame openBuyShop(target) para comprar;
  - chame openSellShop(target) para vender itens do inventario;
  - no NPC/objeto vendedor, crie uma variavel String chamada shopItems
    com IDs separados por virgula, ex.: "1,2,6".

  A interface foi criada no GUI Editor:
  - interface_rpg_shop
  - interface_rpg_shop_action
*/

function openBuyShop(target, context) {
  const safeContext = getDialogueCallContext(context);
  closeDialogueBeforeOpeningInterface(context);
  return RPG_ROOT.Shop.openBuy(target || getDialogueTarget(context), safeContext);
}

function openSellShop(target, context) {
  const safeContext = getDialogueCallContext(context);
  closeDialogueBeforeOpeningInterface(context);
  return RPG_ROOT.Shop.openSell(target || getDialogueTarget(context), safeContext);
}

function openShop(target, context) {
  const safeContext = getDialogueCallContext(context);
  closeDialogueBeforeOpeningInterface(context);
  return RPG_ROOT.Shop.open(target || getDialogueTarget(context), safeContext);
}

function closeShop() {
  RPG_ROOT.Shop.close();
  return true;
}

function update() {
  if (RPG_ROOT.Shop && typeof RPG_ROOT.Shop.update === "function") {
    RPG_ROOT.Shop.update();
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

function createShopCore() {
  // ---------------------------------------------------------------------------
  // Configuracao geral
  // ---------------------------------------------------------------------------

  const CONFIG = {
    // Interface created in the GUI Editor.
    interface: "interface_rpg_shop",

    // Action popup interface created in the GUI Editor.
    actionInterface: "interface_rpg_shop_action",

    // Number of slot templates inside the Virtual Grid.
    visibleSlots: 6,

    // Text/icon shown before gold and item prices.
    coinIcon: "◒",

    // Text/icon shown before the amount owned by the player in each shop slot.
    ownedItemIcon: "👜"
  };

  const UI = {
    root: "shop_root",
    title: "shop_title",
    close: "shop_close_btn",
    modalBlocker: "shop_modal_blocker",
    gold: "shop_gold",
    description: "shop_description",
    listPanel: "shop_list_panel",
    listGrid: "shop_list_grid",
    slotCursor: "shop_slot_cursor",
    slotPrefix: "shop_slot_",
    iconPrefix: "shop_slot_icon_",
    namePrefix: "shop_slot_name_",
    ownedPrefix: "shop_slot_owned_",
    pricePrefix: "shop_slot_price_",
    actionRoot: "shop_action_root",
    actionIcon: "shop_action_icon",
    actionName: "shop_action_name",
    actionConfirm: "shop_action_confirm",
    actionCancel: "shop_action_cancel",
    actionCursor: "shop_action_cursor"
  };

  const INPUT_ACTIONS = {
    ACTION: "rpg_interact",
    CANCEL: "rpg_cancel",
    UP: "rpg_inventory_up",
    DOWN: "rpg_inventory_down",
    LEFT: "rpg_inventory_left",
    RIGHT: "rpg_inventory_right",
    POINTER_SELECT: "rpg_pointer_select"
  };

  // Warning messages sent through sendMessage("warning", ...).
  // Keep them here so template text is easy to edit or translate later.
  const WARNINGS = {
    cannotOpenShop: "Cannot open the shop right now.",
    selectItem: "Select an item.",
    inventoryUnavailable: "Inventory is unavailable.",
    itemNotForSale: (itemName) => `${itemName || "This item"} is not for sale.`,
    notEnoughGold: "Not enough gold.",
    inventoryFull: "Inventory is full.",
    itemNotInInventory: "This item is not in the inventory.",
    itemCannotBeSold: (itemName) => `${itemName || "This item"} cannot be sold.`,
    invalidAmount: "Invalid amount."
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
    mode: "buy",
    selectedIndex: 0,
    scrollIndex: 0,
    actionOpen: false,
    actionIndex: 0,
    actionQty: 1,
    openedAt: 0,
    items: [],
    shopItemIds: [],
    target: null,
    gridItemCount: -1,
    gridStartIndex: -1,
    gridSlotCount: CONFIG.visibleSlots,
    mouseHoverLocked: true,
    mouseLockPoint: null,
    waitActionRelease: false
  };

  // ---------------------------------------------------------------------------
  // API publica
  // ---------------------------------------------------------------------------

  function start() {
    hideInterface();
    return true;
  }

  function ensureUI() {
    hideInterface();
  }

  function open(target, context = {}) {
    const mode = normalizeMode(
      context && (context.mode || context.shopMode || context.type)
      || readObjectVar(target, "shopMode", "buy")
    );
    return mode === "sell" ? openSell(target, context) : openBuy(target, context);
  }

  function openBuy(target, context = {}) {
    if (!canOpenShopNow()) {
      notifyWarning(WARNINGS.cannotOpenShop);
      return false;
    }
    state.mode = "buy";
    state.target = target || null;
    state.shopItemIds = parseShopItemIds(
      (context && (context.items || context.shopItems || context.sellItens || context.itemList))
      || readObjectVar(target, "shopItems", readObjectVar(target, "sellItens", readObjectVar(target, "itemList", "")))
    );
    state.items = resolveBuyItems(state.shopItemIds);
    return openCommon();
  }

  function openSell(target, context = {}) {
    if (!canOpenShopNow()) {
      notifyWarning(WARNINGS.cannotOpenShop);
      return false;
    }
    state.mode = "sell";
    state.target = target || null;
    state.shopItemIds = [];
    state.items = getInventoryItems();
    return openCommon();
  }

  function close() {
    if (!state.active) return false;
    state.active = false;
    state.actionOpen = false;
    hideInterface();
    setMainState("GAMEPLAY");
    playTemplateSE("closeShopSE");
    return true;
  }

  function isActive() {
    return state.active;
  }

  function updateShop() {
    if (!state.active) return false;

    if (state.mode === "sell") state.items = getInventoryItems();
    else state.items = resolveBuyItems(state.shopItemIds);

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

      // Menu de acao aberto = modal. O painel da loja ao fundo nao responde.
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
      if (Number.isFinite(visibleIndex)) {
        const eventVirtualIndex = Number(guiEvent && guiEvent.widget && guiEvent.widget.virtualIndex);
        const itemIndex = Number.isFinite(eventVirtualIndex) && eventVirtualIndex >= 0
          ? eventVirtualIndex
          : state.scrollIndex + visibleIndex;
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
    }

    return false;
  }

  function openCommon() {
    state.active = true;
    state.selectedIndex = 0;
    state.scrollIndex = 0;
    state.actionOpen = false;
    state.actionIndex = 0;
    state.actionQty = 1;
    state.openedAt = nowMs();
    state.gridItemCount = -1;
    state.gridStartIndex = -1;
    state.gridSlotCount = CONFIG.visibleSlots;
    lockMouseHoverUntilMoved();
    showInterface();
    refresh();
    setMainState("SHOP");
    playTemplateSE("openShopSE");
    return true;
  }

  // ---------------------------------------------------------------------------
  // Acoes de compra/venda
  // ---------------------------------------------------------------------------

  function openActionMenu() {
    const item = getSelectedItem();
    if (!item) {
      notifyWarning(WARNINGS.selectItem);
      return false;
    }
    state.actionOpen = true;
    state.actionIndex = 0;
    state.actionQty = 1;
    if (logic.addInterface) logic.addInterface(CONFIG.actionInterface);
    if (logic.setWidgetVisible) logic.setWidgetVisible(UI.actionRoot, true);
    refresh();
    return true;
  }

  function closeActionMenu() {
    state.actionOpen = false;
    state.actionIndex = 0;
    state.actionQty = 1;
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

    if (state.actionIndex === 0) {
      if (pressedAction(INPUT_ACTIONS.LEFT)) {
        state.actionQty = Math.max(1, state.actionQty - 1);
        clampActionQty();
        refreshActionMenu();
      }
      if (pressedAction(INPUT_ACTIONS.RIGHT)) {
        state.actionQty += 1;
        clampActionQty();
        refreshActionMenu();
      }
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

    const item = getSelectedItem();
    if (!item) {
      closeActionMenu();
      notifyWarning(WARNINGS.selectItem);
      return false;
    }

    clampActionQty();
    const qty = Math.max(0, Math.floor(Number(state.actionQty) || 0));
    const result = state.mode === "sell" ? sellItem(item, qty) : buyItem(item, qty);
    if (result) closeActionMenu();
    refresh();
    return result;
  }

  function buyItem(item, amount) {
    const inventory = getInventoryCore();
    const data = getInventoryData();
    const price = getBuyPrice(item);
    const qty = Math.min(amount, getMaxBuyAmount(item));
    if (!inventory || !data) {
      notifyWarning(WARNINGS.inventoryUnavailable);
      return false;
    }
    if (!item) {
      notifyWarning(WARNINGS.selectItem);
      return false;
    }
    if (price <= 0) {
      notifyWarning(WARNINGS.itemNotForSale(item.name));
      return false;
    }
    if ((Number(data.gold) || 0) < price) {
      notifyWarning(WARNINGS.notEnoughGold);
      return false;
    }
    if (qty <= 0) {
      notifyWarning(WARNINGS.inventoryFull);
      console.log("[RPG Shop] Compra bloqueada: inventario cheio.");
      return false;
    }

    const beforeCount = countInventoryItem(item.id);
    const beforeGold = Number(data.gold) || 0;
    let bought = 0;

    for (let i = 0; i < qty; i += 1) {
      if ((Number(data.gold) || 0) < price) break;
      const added = inventory.addItemObject ? inventory.addItemObject({ ...cloneItem(item), amount: 1, Amount: 1 }) : false;
      if (!added) break;
      data.gold = Math.max(0, (Number(data.gold) || 0) - price);
      bought += 1;
    }

    if (bought <= 0) {
      data.gold = beforeGold;
      notifyWarning((Number(data.gold) || 0) < price ? WARNINGS.notEnoughGold : WARNINGS.inventoryFull);
      console.log("[RPG Shop] Nao foi possivel comprar.");
      return false;
    }

    console.log(`[RPG Shop] Comprou ${item.name} x${bought}. Antes: ${beforeCount}, depois: ${countInventoryItem(item.id)}.`);
    playTemplateSE("buyItemSE", { item: cloneItem(item), amount: bought });
    return true;
  }

  function sellItem(item, amount) {
    const data = getInventoryData();
    if (!data) {
      notifyWarning(WARNINGS.inventoryUnavailable);
      return false;
    }
    const index = getInventoryItems().indexOf(item);
    if (index < 0) {
      notifyWarning(WARNINGS.itemNotInInventory);
      return false;
    }

    const price = getSellPrice(item);
    const qty = Math.min(amount, getMaxSellAmount(item));
    if (price <= 0) {
      notifyWarning(WARNINGS.itemCannotBeSold(item && item.name));
      return false;
    }
    if (qty <= 0) {
      notifyWarning(WARNINGS.invalidAmount);
      return false;
    }

    if (item.stackable) {
      const current = readItemAmount(item, 1);
      const remaining = current - qty;
      if (remaining > 0) {
        item.amount = remaining;
        item.Amount = remaining;
      } else {
        data.items.splice(index, 1);
      }
    } else {
      data.items.splice(index, 1);
    }

    data.gold = Math.max(0, (Number(data.gold) || 0) + qty * price);
    clampSelection(true);
    console.log(`[RPG Shop] Vendeu ${item.name} x${qty}.`);
    playTemplateSE("sellItemSE", { item: cloneItem(item), amount: qty });
    return true;
  }

  function clampActionQty() {
    const item = getSelectedItem();
    const maxQty = state.mode === "sell" ? getMaxSellAmount(item) : getMaxBuyAmount(item);
    state.actionQty = Math.max(1, Math.min(Math.max(1, maxQty), Math.floor(Number(state.actionQty) || 1)));
  }

  function getMaxBuyAmount(item) {
    const data = getInventoryData();
    const price = getBuyPrice(item);
    if (!item || !data || price <= 0) return 0;

    const byMoney = Math.floor((Number(data.gold) || 0) / price);
    if (byMoney <= 0) return 0;

    if (!item.stackable) {
      return Math.min(byMoney, getFreeSlotCount());
    }

    const maxStack = Math.max(1, Number(item.maxStack) || 99);
    const roomInExistingStacks = getInventoryItems().reduce((total, entry) => {
      if (Number(entry.id) !== Number(item.id) || !entry.stackable) return total;
      return total + Math.max(0, maxStack - readItemAmount(entry, 1));
    }, 0);
    const roomInNewStacks = getFreeSlotCount() * maxStack;
    return Math.min(byMoney, roomInExistingStacks + roomInNewStacks);
  }

  function getMaxSellAmount(item) {
    if (!item) return 0;
    return item.stackable ? readItemAmount(item, 1) : 1;
  }

  // ---------------------------------------------------------------------------
  // Renderizacao
  // ---------------------------------------------------------------------------

  function showInterface() {
    if (logic.addInterface) logic.addInterface(CONFIG.interface);
    if (logic.removeInterface) logic.removeInterface(CONFIG.actionInterface);
    logic.setWidgetVisible(UI.root, true);
    setShopListInteractive(true);
    logic.clearGuiFocus && logic.clearGuiFocus();
  }

  function hideInterface() {
    setShopListInteractive(true);
    if (logic.setWidgetVisible) {
      logic.setWidgetVisible(UI.actionRoot, false);
      logic.setWidgetVisible(UI.modalBlocker, false);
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

    logic.setWidgetText(UI.title, state.mode === "sell" ? "Sell Item" : "Buy Item");
    logic.setWidgetText(UI.gold, `${CONFIG.coinIcon} ${getGold()}`);
    if (logic.setWidgetVisible) logic.setWidgetVisible(UI.modalBlocker, !!state.actionOpen);
    setShopListInteractive(!state.actionOpen);
    refreshVirtualGrid(false);
    refreshSlots();
    refreshSlotCursor();
    refreshDescription();
    refreshActionMenu();
  }

  function setShopListInteractive(interactive) {
    if (logic.setVirtualGridInteractive) {
      logic.setVirtualGridInteractive(UI.listGrid, !!interactive);
      return;
    }
    if (logic.setWidgetInteractive) {
      logic.setWidgetInteractive(UI.listGrid, !!interactive);
    }
  }

  function refreshVirtualGrid(force = false) {
    const itemCount = state.items.length;
    const startIndex = clampScrollIndex(state.scrollIndex);
    state.scrollIndex = startIndex;

    let applied = false;
    if (logic.setVirtualGridItemCount && logic.setVirtualGridStartIndex) {
      applied = logic.setVirtualGridItemCount(UI.listGrid, itemCount) !== false;
      applied = logic.setVirtualGridStartIndex(UI.listGrid, startIndex) !== false && applied;
    } else if (logic.setGridLayoutSettings) {
      applied = logic.setGridLayoutSettings(UI.listGrid, {
        itemCount,
        startIndex,
        slotCount: CONFIG.visibleSlots,
        scrollStep: 1,
        wheelStep: 1
      });
    }

    if (applied !== false) {
      state.gridItemCount = itemCount;
      state.gridStartIndex = startIndex;
      state.gridSlotCount = CONFIG.visibleSlots;
    }
  }

  function refreshSlots() {
    for (let i = 0; i < CONFIG.visibleSlots; i += 1) {
      const itemIndex = state.scrollIndex + i;
      const item = state.items[itemIndex] || null;
      const selected = itemIndex === state.selectedIndex;
      const row = UI.slotPrefix + i;

      logic.setWidgetVisible(row, true);
      logic.setWidgetText(row, "");
      logic.setWidgetColor(row, "backgroundColor", selected ? "rgba(115, 145, 205, 0.58)" : "rgba(60, 88, 145, 0.20)");
      logic.setWidgetColor(row, "borderColor", selected ? "#f5dc8a" : "rgba(154, 177, 228, 0.28)");
      logic.setWidgetVisible(UI.iconPrefix + i, !!item);
      logic.applyDataToWidget && logic.applyDataToWidget(UI.iconPrefix + i, { texture: item ? item.icon : "" });
      logic.setWidgetText(UI.namePrefix + i, item ? item.name : "");
      logic.setWidgetText(UI.ownedPrefix + i, item ? formatOwnedAmount(item) : "");
      logic.setWidgetText(UI.pricePrefix + i, item ? `${CONFIG.coinIcon} ${state.mode === "sell" ? getSellPrice(item) : getBuyPrice(item)}` : "");
    }
  }

  function refreshSlotCursor() {
    const visibleIndex = state.selectedIndex - state.scrollIndex;
    const visible = !!(
      state.active
      && !state.actionOpen
      && visibleIndex >= 0
      && visibleIndex < CONFIG.visibleSlots
      && state.selectedIndex >= 0
      && state.selectedIndex < state.items.length
    );

    if (logic.setWidgetVisible) logic.setWidgetVisible(UI.slotCursor, visible);
    if (!visible || !logic.applyDataToWidget) return;

    const rect = getSelectedSlotRect(visibleIndex);
    if (!rect) {
      logic.setWidgetVisible && logic.setWidgetVisible(UI.slotCursor, false);
      return;
    }
    const cursorWidth = Math.max(1, Number(rect.width) || 1);
    const cursorHeight = Math.max(1, Number(rect.height) || 1);
    const parentRect = logic.getWidgetRect ? logic.getWidgetRect(UI.listPanel) : null;
    const parentWidth = Math.max(1, Number(parentRect && parentRect.width) || 1);
    const parentHeight = Math.max(1, Number(parentRect && parentRect.height) || 1);
    const x = Number(rect.x) + cursorWidth / 2 - parentWidth / 2;
    const y = Number(rect.y) + cursorHeight / 2 - parentHeight / 2;
    logic.applyDataToWidget(UI.slotCursor, {
      x,
      y,
      width: cursorWidth,
      height: cursorHeight,
      margin: [
        x - cursorWidth / 2,
        y - cursorHeight / 2,
        -(x + cursorWidth / 2),
        -(y + cursorHeight / 2)
      ]
    });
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
    return !!(
      rect
      && Number.isFinite(Number(rect.x))
      && Number.isFinite(Number(rect.y))
      && Number(rect.width) > 0
      && Number(rect.height) > 0
    );
  }

  function refreshDescription() {
    const item = getSelectedItem();
    logic.setWidgetText(UI.description, item ? wrapText(item.description || "", 34) : "Select an item.");
  }

  function refreshActionMenu() {
    const item = getSelectedItem();
    const visible = !!(state.actionOpen && item);
    if (visible && logic.addInterface) logic.addInterface(CONFIG.actionInterface);
    if (!visible && logic.removeInterface) logic.removeInterface(CONFIG.actionInterface);
    if (logic.setWidgetVisible) logic.setWidgetVisible(UI.actionRoot, visible);
    if (!visible) return;

    clampActionQty();
    logic.setWidgetText(UI.actionName, item.name || "");
    logic.applyDataToWidget && logic.applyDataToWidget(UI.actionIcon, { texture: item.icon || "" });
    logic.setWidgetVisible(UI.actionIcon, !!item.icon);
    logic.setWidgetText(UI.actionConfirm, `${state.mode === "sell" ? "Sell" : "Buy"} ${state.actionQty} x`);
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

  // ---------------------------------------------------------------------------
  // Entrada teclado/mouse
  // ---------------------------------------------------------------------------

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
    if (!hovered || hovered.visibleIndex < 0) return;
    const itemIndex = hovered.itemIndex;
    if (itemIndex < 0 || itemIndex >= state.items.length || itemIndex === state.selectedIndex) return;
    state.selectedIndex = itemIndex;
    playTemplateSE("selectSE");
    refresh();
  }

  function handleCancel() {
    if (!state.active) return false;
    if (state.actionOpen) {
      closeActionMenu();
      return true;
    }
    return close();
  }

  function updateActionSelectionFromMouse() {
    const hovered = getHoveredActionIndex();
    if (hovered < 0 || hovered === state.actionIndex) return;
    state.actionIndex = hovered;
    playTemplateSE("selectSE");
    refreshActionMenu();
  }

  function getHoveredSlotIndex(point = null) {
    const info = getHoveredSlotInfo(point);
    return info ? info.visibleIndex : -1;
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
        if (!Number.isFinite(visibleIndex)) return null;
        const virtualIndex = Number(element.dataset && element.dataset.virtualIndex);
        return {
          visibleIndex,
          itemIndex: Number.isFinite(virtualIndex) && virtualIndex >= 0
            ? virtualIndex
            : state.scrollIndex + visibleIndex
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
    if (Number.isFinite(Number(mouse.clientX)) && Number.isFinite(Number(mouse.clientY))) {
      return { x: Number(mouse.clientX), y: Number(mouse.clientY) };
    }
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

  // ---------------------------------------------------------------------------
  // Dados e helpers
  // ---------------------------------------------------------------------------

  function resolveBuyItems(ids) {
    const definitions = getItemDB();
    if (!Array.isArray(ids) || ids.length === 0) return [];
    return ids
      .map((id) => definitions.find((item) => Number(item.id) === Number(id)))
      .filter(Boolean)
      .map(cloneItem);
  }

  function parseShopItemIds(value) {
    if (Array.isArray(value)) return value.map((entry) => Number(entry)).filter((entry) => Number.isFinite(entry));
    return String(value || "")
      .split(/[,\s;|]+/)
      .map((entry) => Number(entry.trim()))
      .filter((entry) => Number.isFinite(entry));
  }

  function getItemDB() {
    const inventory = getInventoryCore();
    return inventory && inventory.state && Array.isArray(inventory.state.itemDB) ? inventory.state.itemDB : [];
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

  function getGold() {
    const data = getInventoryData();
    return data ? Math.max(0, Number(data.gold) || 0) : 0;
  }

  function getBuyPrice(item) {
    return Math.max(0, Number(item && (item.buyPrice ?? item.buy ?? item.price)) || 0);
  }

  function getSellPrice(item) {
    return Math.max(0, Number(item && (item.sellPrice ?? item.sell ?? Math.floor(getBuyPrice(item) / 2))) || 0);
  }

  function getFreeSlotCount() {
    const inventory = getInventoryCore();
    const maxSlots = Number(inventory && inventory.MAX_SLOTS) || 16;
    return Math.max(0, maxSlots - getInventoryItems().length);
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
    if (
      scrollChanged
      && state.items.length > 0
      && (state.selectedIndex < state.scrollIndex || state.selectedIndex >= state.scrollIndex + CONFIG.visibleSlots)
    ) {
      state.selectedIndex = Math.min(state.items.length - 1, state.scrollIndex);
    }
  }

  function ensureSelectionVisible() {
    if (state.selectedIndex < state.scrollIndex) state.scrollIndex = state.selectedIndex;
    if (state.selectedIndex >= state.scrollIndex + CONFIG.visibleSlots) {
      state.scrollIndex = state.selectedIndex - CONFIG.visibleSlots + 1;
    }
    state.scrollIndex = clampScrollIndex(state.scrollIndex);
  }

  function clampScrollIndex(index) {
    return Math.max(0, Math.min(Math.max(0, state.items.length - CONFIG.visibleSlots), Math.floor(Number(index) || 0)));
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

  function getStackSignature(item) {
    const copy = cloneItem(item);
    delete copy.amount;
    delete copy.Amount;
    return stableStringify(copy);
  }

  function stableStringify(value) {
    if (value === null || typeof value !== "object") return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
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

  function wrapIndex(index, length) {
    if (length <= 0) return 0;
    if (index < 0) return length - 1;
    if (index >= length) return 0;
    return index;
  }

  function normalizeMode(value) {
    return String(value || "").trim().toLowerCase() === "sell" ? "sell" : "buy";
  }

  function getGUIEventName(guiEvent) {
    const widget = guiEvent.widget || {};
    return String(guiEvent.logicName || guiEvent.widgetId || guiEvent.action || widget.logicName || widget.id || widget.action || "");
  }

  function isCloseWidgetEvent(guiEvent, logicName = "") {
    const widget = guiEvent && guiEvent.widget ? guiEvent.widget : {};
    const candidates = [
      logicName,
      guiEvent && guiEvent.logicName,
      guiEvent && guiEvent.widgetId,
      guiEvent && guiEvent.action,
      widget.logicName,
      widget.id,
      widget.action,
      widget.name
    ].map((value) => String(value || "").trim());

    return candidates.some((value) => value === UI.close);
  }

  function canOpenShopNow() {
    const main = RPG_ROOT.Main || null;
    if (!main || typeof main.canOpenInterface !== "function") return true;
    if (typeof main.getState === "function" && main.getState() === "START") return true;
    return !!main.canOpenInterface("shop");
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

    const payload = content && typeof content === "object"
      ? { message: safeMessage, ...content }
      : safeMessage;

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

    const main = RPG_ROOT.Main || null;
    if (main && typeof main.sendSoundMessage === "function") {
      return main.sendSoundMessage("warning", payload);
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

  const api = {
    start,
    update: updateShop,
    open,
    openBuy,
    openSell,
    close,
    isActive,
    isSelfUpdating: () => true,
    ensureUI,
    onGUIClick,
    handleCancel,
    buyItem,
    sellItem,
    CONFIG,
    data: state,
    state
  };

  return api;
}

RPG_ROOT.Shop = RPG_ROOT.Shop || createShopCore();

this.Shop = RPG_ROOT.Shop;
this.start = () => RPG_ROOT.Shop.start();
this.update = update;
this.openShop = openShop;
this.openBuyShop = openBuyShop;
this.openSellShop = openSellShop;
this.closeShop = closeShop;
