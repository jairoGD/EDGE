const RPG_ROOT = globalThis.RPGTemplate || (globalThis.RPGTemplate = {});
const PICKED_PHYSICAL_ITEMS = globalThis.RPGPickedPhysicalItems || (globalThis.RPGPickedPhysicalItems = new Set());

/*
  InventoryCore
  -------------
  Sistema de inventario do template RPG.

  Responsabilidades:
  - carregar o banco de itens em others/itemDB.db;
  - guardar itens, gold e hotkeys em RPG_ROOT.Inventory.data;
  - abrir/fechar a interface criada no GUI Editor;
  - controlar selecao por teclado, joystick e mouse;
  - executar a funcao configurada no item;
  - criar itens fisicos ao dropar;
  - conversar com o Main para trocar GAMEPLAY <-> INVENTORY.

  O que este script NAO deve fazer:
  - guardar dados especificos de itens concretos, como "Sword" ou "Potion";
  - conter funcoes especificas de itens. O item aponta para script + functionName;
  - definir itens iniciais de teste. O jogador deve pegar itens fisicos na cena.
*/

function openInventory() {
  return RPG_ROOT.Inventory.open();
}

function closeInventory() {
  RPG_ROOT.Inventory.close();
  return true;
}

function update() {
  if (isPhysicalInventoryObject(getCurrentScriptObject())) return false;
  if (RPG_ROOT.Inventory && typeof RPG_ROOT.Inventory.update === "function") {
    RPG_ROOT.Inventory.update();
  }
  return true;
}

function onTriggerEnter(other) {
  if (RPG_ROOT.Inventory && typeof RPG_ROOT.Inventory.tryPickupPhysicalItem === "function") {
    return RPG_ROOT.Inventory.tryPickupPhysicalItem(gameObject, other);
  }
  return false;
}

function onTrigger(other) {
  if (RPG_ROOT.Inventory && typeof RPG_ROOT.Inventory.tryPickupPhysicalItem === "function") {
    return RPG_ROOT.Inventory.tryPickupPhysicalItem(gameObject, other);
  }
  return false;
}

function onCollisionEnter(other) {
  if (RPG_ROOT.Inventory && typeof RPG_ROOT.Inventory.tryPickupPhysicalItem === "function") {
    return RPG_ROOT.Inventory.tryPickupPhysicalItem(gameObject, other);
  }
  return false;
}

function getCurrentScriptObject() {
  return typeof gameObject !== "undefined" ? gameObject : null;
}

function isPhysicalInventoryObject(target) {
  if (!target) return false;

  if (
    Array.isArray(target.tags)
    && target.tags.some((tag) => String(tag || "").trim() === "Pickup")
  ) {
    return true;
  }

  const vars = Array.isArray(target.vars) ? target.vars : [];
  return vars.some((variable) => (
    variable
    && ["itemId", "Amount", "amount", "itemData"].includes(String(variable.name || ""))
  ));
}

function createInventoryCore() {
  // ---------------------------------------------------------------------------
  // Configuracao geral
  // ---------------------------------------------------------------------------

  // Interfaces criadas no GUI Editor.
  const HUD_INTERFACE = "interface_rpg_hud";
  const INTERFACE = "interface_rpg_inventory";
  const ACTION_INTERFACE = "interface_rpg_inventory_action";

  // Arquivos usados pelo sistema.
  const ITEM_DB_PATH = "others/itemDB.db";
  const DROPPED_ITEM_PREFAB = "prefabs/pickups/itemPickup.prefab";

  // Nomes/IDs dos widgets. Se renomear algo no GUI Editor, ajuste aqui.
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
    hudRoot: "hud_root",
    hudHotkeyPrefix: "hud_hotkey_",
    hudHotkeyIconPrefix: "hud_hotkey_icon_",
    hudHotkeyAmountPrefix: "hud_hotkey_amount_",
    hudHotkeyFlyIcon: "hud_hotkey_fly_icon",
    actionPopup: "inventory_action_popup",
    actionPreviewIcon: "inventory_action_preview_icon",
    actionPopupName: "inventory_action_popup_name",
    actionCursor: "inventory_action_cursor",
    actionUse: "inventory_action_use",
    actionDrop: "inventory_action_drop",
    actionCancel: "inventory_action_cancel"
  };

  // Actions cadastradas no Input Mapping do projeto.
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

  // Warning messages sent through sendMessage("warning", ...).
  // Keep them here so template text is easy to edit or translate later.
  const WARNINGS = {
    cannotOpenInventory: "Cannot open the inventory right now.",
    itemNotFound: (itemId) => `Item not found: ${itemId}.`,
    invalidItem: "Invalid item.",
    stackLimitReached: (itemName) => `${itemName || "Item"} reached the stack limit.`,
    stackLimitExceeded: (itemName) => `${itemName || "Item"} exceeds the stack limit.`,
    inventoryFull: "Inventory is full.",
    selectItem: "Select an item.",
    itemCannotBeUsed: (itemName) => `${itemName || "This item"} cannot be used.`,
    cannotUseItem: (itemName) => `Could not use ${itemName || "this item"}.`,
    selectItemToDrop: "Select an item to drop.",
    itemCannotBeEquipped: (itemName) => `${itemName || "This item"} cannot be equipped.`,
    cannotSwapEquipmentInventoryFull: "Inventory is full. Could not swap equipment.",
    cannotUnequipInventoryFull: "Inventory is full. Could not unequip.",
    itemNoLongerInInventory: "This item is no longer in the inventory.",
    emptyHotkey: "There is no item in this hotkey.",
    hotkeyItemMissing: "The item in this hotkey is no longer in the inventory.",
    selectItemForHotkey: "Select an item to assign to a hotkey.",
    itemCannotBeHotkeyed: (itemName) => `${itemName || "This item"} cannot be assigned to a hotkey.`
  };

  // Layout do grid. Estes valores acompanham a interface feita no GUI Editor.
  const MAX_SLOTS = 16;
  const COLUMNS = 4;
  const SLOT_SIZE = 64;
  const SLOT_SPACING = 4;
  const SLOT_GRID_X = 42;
  const SLOT_GRID_Y = 42;
  const DEFAULT_GOLD = 999;
  const ACTION_MENU = {
    cursor: "inventory_action_cursor",
    buttons: ["inventory_action_use", "inventory_action_drop", "inventory_action_cancel"],
    x: 24,
    y: 134,
    width: 272,
    height: 44,
    spacing: 6,
    normalBackground: "rgb(80, 110, 170)",
    selectedBackground: "rgb(100, 135, 198)",
    normalBorder: "rgba(185, 205, 248, 0.75)",
    selectedBorder: "#f5dc8a"
  };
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

  // Estado temporario de runtime. Nao representa um item salvo no DB.
  const state = {
    active: false,
    selectedIndex: 0,
    openedAt: 0,
    dbLoaded: false,
    dbLoading: false,
    dropPrefabLoading: {},
    dropPrefabReady: {},
    itemActionScriptCache: {},
    itemDB: [],
    actionMenuOpen: false,
    actionMenuIndex: 0,
    hotkeyAssignAnim: null,
    mouseHoverLocked: true,
    mouseLockPoint: null,
    lastClickedSlot: -1,
    lastClickedAt: 0,
    waitToggleRelease: false,
    waitActionRelease: false,
    guiActionBlockedUntil: 0
  };

  // Dados vivos do inventario. Outros scripts acessam por RPG_ROOT.Inventory.data.
  const data = RPG_ROOT.InventoryData || (RPG_ROOT.InventoryData = {
    gold: DEFAULT_GOLD,
    items: [],
    mainChest: [],
    dropList: [],
    holdingItem: [],
    hotkeys: [0, 0, 0],
    equips: {}
  });

  // ---------------------------------------------------------------------------
  // API publica
  // ---------------------------------------------------------------------------

  function start() {
    ensureDataShape();
    loadItemDB({ force: true });

    // Antes do DB carregar so conhecemos o fallback generico.
    // Depois do DB, os prefabs de item.dropPrefab tambem sao preparados.
    getDroppedPrefabPaths().forEach((prefabPath) => preloadDroppedItemPrefab(prefabPath));
    showHUD();
    hideInterface();
  }

  function updateInventory() {
    // Locks evitam abrir/fechar/acionar duas vezes segurando o mesmo input.
    updateToggleReleaseLock();
    updateActionReleaseLock();

    // Drops que aguardam prefab pronto ficam em data.dropList e tentam novamente.
    processPendingDrops();
    updateHotkeyAssignAnimation();
    refreshHUDHotkeys();

    if (!state.active) {
      // Fora do inventario, as hotkeys continuam podendo usar itens.
      updateHotkeyConsumption();
      if (pressedAction(INPUT_ACTIONS.TOGGLE)) {
        if (canOpenInventoryNow()) open();
        else notifyWarning(WARNINGS.cannotOpenInventory);
      }
      return;
    }

    refresh();

    // Evita que o mesmo botao usado para abrir ja selecione/execute item.
    if (isOpeningInputFrame()) return;

    if (state.actionMenuOpen) {
      updateActionMenuInput();
      return;
    }

    if (pressedCancelAction() || pressedAction(INPUT_ACTIONS.TOGGLE)) {
      if (state.waitCancelRelease) markCancelInputHandled();
      close();
      return;
    }

    updateSelectionFromMouse();
    updateSelectionFromKeyboard();
    updateHotkeyAssignment();

    if (!isActionInputBlocked() && pressedAction(INPUT_ACTIONS.ACTION)) {
      if (openActionMenu()) blockActionInputFromKeyboard();
    }
  }

  function open() {
    if (state.active) return true;

    updateToggleReleaseLock();
    if (state.waitToggleRelease) return false;
    if (!canOpenInventoryNow()) {
      notifyWarning(WARNINGS.cannotOpenInventory);
      return false;
    }

    ensureDataShape();
    loadItemDB();

    state.active = true;
    state.openedAt = nowMs();
    state.selectedIndex = clampIndex(state.selectedIndex);
    state.lastClickedSlot = -1;
    state.lastClickedAt = 0;
    lockMouseHoverUntilMoved();
    closeActionMenu();

    showInterface();
    refresh();
    setMainState("INVENTORY");
    playTemplateSE("openInventorySE");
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
    showHUD();
    hideInterface();
  }

  function onGUIClick(guiEvent) {
    if (!guiEvent) return false;

    const logicName = getGUIEventName(guiEvent);

    if (logicName.startsWith(UI.hudHotkeyPrefix)) {
      const index = Number(logicName.replace(UI.hudHotkeyPrefix, ""));
      if (Number.isFinite(index)) {
        blockActionInputFromGUI();
        playTemplateSE("confirmSE");
        consumeHotkey(index);
        return true;
      }
    }

    if (!state.active) return false;

    // Cliques da GUI podem cair no mesmo frame do input "Action".
    // Este bloqueio impede duplo acionamento.
    const consumeGUIActionInput = () => blockActionInputFromGUI();

    if (state.actionMenuOpen) {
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
        playTemplateSE("confirmSE");
        closeActionMenu();
        return true;
      }

      // Menu de acao aberto = modal. O painel do inventario ao fundo nao responde.
      return true;
    }

    if (logicName === UI.close) {
      consumeGUIActionInput();
      playTemplateSE("confirmSE");
      close();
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
      playTemplateSE("confirmSE");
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

    return false;
  }

  function addItem(itemId, amount = 1) {
    // Adiciona um item pelo ID do itemDB.db.
    // Use para recompensas simples, lojas, baus etc.
    ensureDataShape();
    const itemData = getItemDefinition(itemId);
    if (!itemData) {
      console.warn(`[RPG Inventory] Item nao encontrado no DB: ${itemId}`);
      notifyWarning(WARNINGS.itemNotFound(itemId));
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

  function addItemObject(rawItem) {
    // Adiciona um item completo, preservando campos customizados de runtime.
    // Usado principalmente pelos prefabs fisicos ao pegar um item do mundo.
    ensureDataShape();
    const item = normalizeInventoryItem(rawItem);
    if (!item || !Number.isFinite(Number(item.id)) || Number(item.id) <= 0) {
      console.warn("[RPG Inventory] Item fisico invalido:", rawItem);
      notifyWarning(WARNINGS.invalidItem);
      return false;
    }

    const result = pushItemIntoInventory(item);
    refresh();
    return result;
  }

  function removeItem(itemId, amount = 1) {
    // Remove uma quantidade pelo ID, consumindo stacks primeiro.
    const safeId = Number(itemId);
    let remaining = Math.max(1, Number(amount) || 1);

    for (let i = data.items.length - 1; i >= 0 && remaining > 0; i -= 1) {
      const item = data.items[i];
      if (Number(item.id) !== safeId) continue;

      if (item.stackable) {
        const currentAmount = readItemAmount(item, 1);
        const take = Math.min(remaining, currentAmount);
        item.amount = currentAmount - take;
        item.Amount = item.amount;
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
    // Garante que estruturas antigas/incompletas nao quebrem o template.
    // Importante quando o jogo e reiniciado dentro do editor sem recarregar a pagina.
    if (!Array.isArray(data.items)) data.items = [];
    data.items = data.items
      .map((item) => normalizeInventoryItem(item))
      .filter((item) => item && Number(item.id) > 0);
    if (!Array.isArray(data.mainChest)) data.mainChest = [];
    data.mainChest = data.mainChest
      .map((item) => normalizeInventoryItem(item))
      .filter((item) => item && Number(item.id) > 0);
    if (!Array.isArray(data.dropList)) data.dropList = [];
    if (!Array.isArray(data.holdingItem)) data.holdingItem = [];
    if (!Array.isArray(data.hotkeys)) data.hotkeys = [0, 0, 0];
    while (data.hotkeys.length < 3) data.hotkeys.push(0);
    data.hotkeys = data.hotkeys.slice(0, 3).map((value) => Number(value) || 0);
    if (!data.equips || typeof data.equips !== "object") data.equips = {};
    data.gold = Math.max(0, Number(data.gold) || DEFAULT_GOLD);
  }

  function loadItemDB(options = {}) {
    // Carrega o .db criado no Database Editor.
    // O arquivo guarda dados de item, incluindo dropPrefab e func { script, functionName }.
    const force = !!(options && options.force);
    if (state.dbLoading) return;
    if (state.dbLoaded && !force) return;

    state.dbLoading = true;
    fetchTextFile(resolveProjectPath(ITEM_DB_PATH)).then((text) => {
      const parsed = JSON.parse(text || "[]");
      state.itemDB = Array.isArray(parsed) ? parsed.map(normalizeItemDefinition).filter(Boolean) : [];
      state.dbLoaded = true;
      state.dbLoading = false;
      ensureDataShape();
      getDroppedPrefabPaths().forEach((prefabPath) => preloadDroppedItemPrefab(prefabPath));
      preloadItemActionScripts();
      refresh();
    }).catch((error) => {
      state.dbLoading = false;
      console.warn("[RPG Inventory] Falha ao carregar itemDB.db:", error);
    });
  }

  function normalizeItemDefinition(raw) {
    // Normaliza um registro vindo do itemDB.db para o formato usado internamente.
    if (!raw || typeof raw !== "object") return null;
    const id = Number(raw.id ?? raw.ID);
    if (!Number.isFinite(id)) return null;

    return {
      id,
      name: String(raw.name ?? raw.Name ?? `Item ${id}`),
      description: String(raw.description ?? raw.info ?? ""),
      icon: normalizeAssetPath(raw.icon ?? raw.Icon ?? raw.image ?? raw.Image ?? raw.texture ?? raw.Texture ?? raw.sprite ?? raw.Sprite ?? ""),
      func: normalizeItemFunctionRef(raw.func),
      type: String(raw.type ?? raw.category ?? "item"),
      stackable: toBool(raw.stackable, true),
      consumable: toBool(raw.consumable ?? raw.isConsumible, false),
      maxStack: Math.max(1, Number(raw.maxStack) || 99),
      buyPrice: Math.max(0, Number(raw.buyPrice ?? raw.buy ?? raw.price) || 0),
      sellPrice: Math.max(0, Number(raw.sellPrice ?? raw.sell ?? Math.floor(Number(raw.buyPrice ?? raw.buy ?? raw.price) / 2)) || 0),
      craftMat: normalizeIdList(raw.craftMat ?? raw.craftMaterials ?? raw.CraftMat),
      craftMatAmount: normalizeAmountList(raw.craftMatAmount ?? raw.craftMaterialAmounts ?? raw.CraftMatAmount),
      amount: readItemAmount(raw, 1),
      dropPrefab: String(raw.dropPrefab ?? raw.prefabPath ?? raw.physicalPrefab ?? ""),
      raw
    };
  }

  function normalizeInventoryItem(raw) {
    // Normaliza um item real dentro do inventario.
    // Diferente do DB, este objeto pode ter dados de runtime como amount, durabilidade etc.
    const source = raw && typeof raw === "object" ? raw : {};
    const rawId = Number(source.id ?? source.ID ?? source.itemId);
    const sourceDefinition = normalizeItemDefinition(source);
    const dbDefinition = getItemDefinition(rawId);
    const definition = dbDefinition || sourceDefinition || {
      id: rawId || 0,
      name: "Unknown Item",
      description: "",
      icon: "",
      func: normalizeItemFunctionRef(null),
      type: "item",
      stackable: true,
      consumable: false,
      maxStack: 99,
      amount: 1,
      dropPrefab: "",
      raw: source
    };
    const merged = {
      ...definition,
      ...source
    };
    delete merged.raw;
    const staticFields = dbDefinition || merged;

    return {
      ...merged,
      id: Number(merged.id ?? merged.ID ?? definition.id) || 0,
      name: String(staticFields.name ?? staticFields.Name ?? definition.name ?? "Unknown Item"),
      description: String(staticFields.description ?? staticFields.info ?? definition.description ?? ""),
      icon: normalizeAssetPath(staticFields.icon ?? staticFields.Icon ?? staticFields.image ?? staticFields.Image ?? staticFields.texture ?? staticFields.Texture ?? staticFields.sprite ?? staticFields.Sprite ?? definition.icon ?? ""),
      func: normalizeItemFunctionRef(staticFields.func ?? definition.func),
      type: String(staticFields.type ?? staticFields.category ?? definition.type ?? "item"),
      stackable: toBool(staticFields.stackable, definition.stackable),
      consumable: toBool(staticFields.consumable ?? staticFields.isConsumible, definition.consumable),
      maxStack: Math.max(1, Number(staticFields.maxStack) || Number(definition.maxStack) || 99),
      buyPrice: Math.max(0, Number(staticFields.buyPrice ?? staticFields.buy ?? staticFields.price ?? definition.buyPrice) || 0),
      sellPrice: Math.max(0, Number(staticFields.sellPrice ?? staticFields.sell ?? definition.sellPrice ?? Math.floor(Number(staticFields.buyPrice ?? staticFields.buy ?? staticFields.price ?? definition.buyPrice) / 2)) || 0),
      craftMat: normalizeIdList(staticFields.craftMat ?? staticFields.craftMaterials ?? definition.craftMat),
      craftMatAmount: normalizeAmountList(staticFields.craftMatAmount ?? staticFields.craftMaterialAmounts ?? definition.craftMatAmount),
      dropPrefab: String(staticFields.dropPrefab ?? staticFields.prefabPath ?? staticFields.physicalPrefab ?? definition.dropPrefab ?? ""),
      amount: readItemAmount(merged, definition.amount || 1),
      Amount: readItemAmount(merged, definition.amount || 1)
    };
  }

  function normalizeIdList(value) {
    const source = Array.isArray(value)
      ? value
      : String(value || "").split(/[,\s;|]+/).map((entry) => entry.trim()).filter(Boolean);
    return source.map((entry) => Number(entry)).filter((entry) => Number.isFinite(entry) && entry > 0);
  }

  function normalizeAmountList(value) {
    const source = Array.isArray(value)
      ? value
      : String(value || "").split(/[,\s;|]+/).map((entry) => entry.trim()).filter(Boolean);
    return source.map((entry) => Math.max(1, Number(entry) || 1));
  }

  function getItemDefinition(itemId) {
    const safeId = Number(itemId);
    return state.itemDB.find((item) => Number(item.id) === safeId) || null;
  }

  function normalizeItemFunctionRef(value) {
    // Formato novo: { script: "scripts/itemActions.js", functionName: "useConsumable" }.
    // Strings antigas ainda sao aceitas como fallback para nao quebrar dados temporarios.
    if (typeof value === "string") {
      return {
        script: "",
        functionName: value.trim()
      };
    }

    const source = value && typeof value === "object" ? value : {};
    return {
      script: normalizeAssetPath(source.script ?? source.scriptPath ?? source.path ?? ""),
      functionName: String(source.functionName ?? source.function ?? source.name ?? "").trim()
    };
  }

  function formatFunctionRef(functionRef) {
    const ref = normalizeItemFunctionRef(functionRef);
    return ref.script ? `${ref.script}.${ref.functionName}` : ref.functionName;
  }

  function pushItemIntoInventory(item) {
    // Adiciona item respeitando stack.
    // Itens stackaveis so juntam se todos os campos, exceto amount, forem iguais.
    const normalized = normalizeInventoryItem(item);

    if (normalized.stackable) {
      const itemSignature = getStackSignature(normalized);
      const maxStack = Math.max(1, Number(normalized.maxStack) || 99);
      const incomingAmount = readItemAmount(normalized, 1);
      const targetStack = data.items.find((entry) => (
        Number(entry.id) === Number(normalized.id)
        && entry.stackable
        && getStackSignature(entry) === itemSignature
      ));

      if (targetStack) {
        const combinedAmount = readItemAmount(targetStack, 1) + incomingAmount;
        if (combinedAmount > maxStack) {
          console.warn(`[RPG Inventory] MaxStack atingido para ${normalized.name}.`);
          notifyWarning(WARNINGS.stackLimitReached(normalized.name));
          return false;
        }
        targetStack.amount = combinedAmount;
        targetStack.Amount = combinedAmount;
        return true;
      }

      if (data.items.length >= MAX_SLOTS) {
        console.warn("[RPG Inventory] Inventario cheio.");
        notifyWarning(WARNINGS.inventoryFull);
        return false;
      }

      if (incomingAmount > maxStack) {
        console.warn(`[RPG Inventory] Stack inicial maior que maxStack para ${normalized.name}.`);
        notifyWarning(WARNINGS.stackLimitExceeded(normalized.name));
        return false;
      }

      data.items.push({
        ...normalized,
        amount: incomingAmount,
        Amount: incomingAmount
      });

      return true;
    }

    if (data.items.length >= MAX_SLOTS) {
      console.warn("[RPG Inventory] Inventario cheio.");
      notifyWarning(WARNINGS.inventoryFull);
      return false;
    }

    data.items.push(normalized);
    return true;
  }

  // ---------------------------------------------------------------------------
  // Acoes de item
  // ---------------------------------------------------------------------------

  function useSelectedItem() {
    // Usa o item selecionado chamando a funcao configurada no Database Editor.
    const item = getSelectedItem();
    if (!item) {
      notifyWarning(WARNINGS.selectItem);
      return false;
    }
    const functionRef = normalizeItemFunctionRef(item.func);

    if (!functionRef.functionName) {
      console.log(`[RPG Inventory] ${item.name} nao tem funcao de uso configurada.`);
      notifyWarning(WARNINGS.itemCannotBeUsed(item.name));
      refresh();
      return false;
    }

    const handled = runItemFunction(item);
    if (handled === "pending") {
      console.log(`[RPG Inventory] Carregando funcao de item: ${functionRef.script}`);
      return false;
    }
    if (!handled) {
      console.warn(`[RPG Inventory] Funcao de item nao encontrada: ${formatFunctionRef(functionRef)}`);
      notifyWarning(WARNINGS.cannotUseItem(item.name));
    }

    refresh();
    return handled;
  }

  function openActionMenu() {
    const item = getSelectedItem();
    if (!item) {
      notifyWarning(WARNINGS.selectItem);
      return false;
    }

    playTemplateSE("confirmSE");
    state.actionMenuOpen = true;
    state.actionMenuIndex = 0;
    refreshActionMenu();
    return true;
  }

  function closeActionMenu() {
    state.actionMenuOpen = false;
    state.actionMenuIndex = 0;
    if (logic && logic.setWidgetVisible) logic.setWidgetVisible(UI.actionPopup, false);
    if (logic && logic.removeInterface) logic.removeInterface(ACTION_INTERFACE);
    refreshActionMenu();
    return true;
  }

  function handleCancel() {
    if (!state.active) return false;
    if (state.actionMenuOpen) {
      closeActionMenu();
      return true;
    }
    return close();
  }

  function updateActionMenuInput() {
    updateActionSelectionFromMouse();

    if (pressedCancelAction()) {
      markCancelInputHandled();
      closeActionMenu();
      return;
    }

    if (pressedAction(INPUT_ACTIONS.UP)) {
      state.actionMenuIndex = wrapIndex(state.actionMenuIndex - 1, 3);
      playSelectSE();
      refreshActionMenu();
    }

    if (pressedAction(INPUT_ACTIONS.DOWN)) {
      state.actionMenuIndex = wrapIndex(state.actionMenuIndex + 1, 3);
      playSelectSE();
      refreshActionMenu();
    }

    if (!isActionInputBlocked() && pressedAction(INPUT_ACTIONS.ACTION)) {
      confirmActionMenu(state.actionMenuIndex);
    }
  }

  function confirmActionMenu(index = state.actionMenuIndex) {
    const safeIndex = wrapIndex(index, 3);
    playTemplateSE("confirmSE");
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
    if (!item) {
      notifyWarning(WARNINGS.selectItemToDrop);
      return false;
    }

    const droppedItem = cloneItem(item);
    data.items.splice(state.selectedIndex, 1);
    syncHotkeysAfterInventoryChange();
    state.selectedIndex = clampIndex(Math.min(state.selectedIndex, data.items.length - 1));

    const dropPosition = getDropPosition();
    const prefabPath = getDroppedPrefabPath(droppedItem);
    const spawned = spawnDroppedPhysicalItem(droppedItem, dropPosition, prefabPath);
    if (!spawned) queuePendingDrop(droppedItem, dropPosition, prefabPath);

    console.log(`[RPG Inventory] Drop: ${droppedItem.name}`, droppedItem);
    playTemplateSE("dropItemSE", { item: cloneItem(droppedItem) });
    refresh();
    return true;
  }

  function runItemFunction(item) {
    // Executa uma funcao externa apontada pelo item.
    // O InventoryCore nao conhece funcoes concretas como useConsumable/equipItem.
    const functionRef = normalizeItemFunctionRef(item && item.func);
    if (!functionRef.functionName) return false;
    const action = resolveItemFunction(functionRef);
    if (action === "pending") return "pending";
    if (typeof action !== "function") return false;

    return action({
      inventory: api,
      item,
      data,
      state,
      edge: typeof logic !== "undefined" ? logic : null,
      consumeSelectedItem: () => consumeInventoryItem(item, 1),
      dropSelectedItem,
      equipItem: () => equipInventoryItem(item),
      unequipItem
    });
  }

  function equipInventoryItem(item, options = {}) {
    // Regra baseada no template BGE:
    // - o type do item define o slot de equipamento;
    // - itens stackaveis nao equipam por padrao;
    // - se ja existir item no slot, ele volta ao inventario;
    // - se nao conseguir devolver o item antigo, faz rollback.
    if (!item) return false;

    const index = findInventoryItemIndex(item);
    if (index < 0) return false;

    const source = data.items[index];
    const slotKey = normalizeEquipSlot(source.type);
    if (!slotKey || !EQUIP_TYPES.has(slotKey)) {
      console.warn(`[RPG Inventory] Tipo de equipamento invalido: ${source.type || "(vazio)"}`);
      notifyWarning(WARNINGS.itemCannotBeEquipped(source.name));
      return false;
    }

    const allowStackables = !!options.allowStackables;
    if (source.stackable && !allowStackables) {
      console.warn(`[RPG Inventory] Item stackavel nao pode ser equipado: ${source.name}`);
      notifyWarning(WARNINGS.itemCannotBeEquipped(source.name));
      return false;
    }

    const previousSelection = state.selectedIndex;
    const previousEquipped = data.equips[slotKey] ? cloneItem(data.equips[slotKey]) : null;
    const originalSourceAmount = readItemAmount(source, 1);
    let removedSource = false;
    let equippedItem;

    if (source.stackable) {
      const currentAmount = readItemAmount(source, 1);
      equippedItem = {
        ...cloneItem(source),
        amount: 1,
        Amount: 1
      };

      if (currentAmount <= 1) {
        data.items.splice(index, 1);
        removedSource = true;
      }
      else {
        source.amount = currentAmount - 1;
        source.Amount = source.amount;
      }
    } else {
      equippedItem = cloneItem(source);
      data.items.splice(index, 1);
      removedSource = true;
    }

    data.equips[slotKey] = equippedItem;

    if (previousEquipped && !pushItemIntoInventory(previousEquipped)) {
      if (source.stackable) {
        if (removedSource) data.items.splice(Math.min(index, data.items.length), 0, source);
        else {
          source.amount = originalSourceAmount;
          source.Amount = originalSourceAmount;
        }
      } else {
        data.items.splice(Math.min(index, data.items.length), 0, equippedItem);
      }
      data.equips[slotKey] = previousEquipped;
      state.selectedIndex = clampIndex(previousSelection);
      refresh();
      notifyWarning(WARNINGS.cannotSwapEquipmentInventoryFull);
      return false;
    }

    syncHotkeysAfterInventoryChange();
    state.selectedIndex = clampIndex(Math.min(previousSelection, data.items.length - 1));
    refresh();
    return true;
  }

  function unequipItem(slotKey) {
    const safeSlot = normalizeEquipSlot(slotKey);
    if (!safeSlot || !Object.prototype.hasOwnProperty.call(data.equips, safeSlot)) return false;

    const equippedItem = data.equips[safeSlot];
    if (!equippedItem) return false;

    if (!pushItemIntoInventory(equippedItem)) {
      console.warn("[RPG Inventory] Inventario cheio, nao foi possivel desequipar.");
      notifyWarning(WARNINGS.cannotUnequipInventoryFull);
      return false;
    }

    data.equips[safeSlot] = null;
    refresh();
    return true;
  }

  function resolveItemFunction(functionRef) {
    // Resolve a referencia de funcao. Se houver script, ele e carregado sob demanda.
    const safeName = String(functionRef && functionRef.functionName || "").trim();
    if (!safeName) return null;

    const safeScriptPath = normalizeAssetPath(functionRef.script || "");
    if (!safeScriptPath) {
      return typeof globalThis !== "undefined" && typeof globalThis[safeName] === "function"
        ? globalThis[safeName]
        : null;
    }

    const entry = getItemActionScriptEntry(safeScriptPath);
    if (!entry || entry.pending) return "pending";
    return entry.script
      && entry.script._scope
      && typeof entry.script._scope[safeName] === "function"
      ? entry.script._scope[safeName]
      : null;
  }

  function getItemActionScriptEntry(scriptPath) {
    // Cacheia scripts de acoes de item para evitar recarregar a cada uso.
    const safePath = normalizeAssetPath(scriptPath);
    const edgeApi = typeof logic !== "undefined" ? logic : null;
    if (!safePath || !edgeApi || !edgeApi.engine) return null;

    const cached = state.itemActionScriptCache[safePath];
    if (cached) return cached;

    const entry = {
      pending: true,
      script: null
    };
    state.itemActionScriptCache[safePath] = entry;

    edgeApi.engine.loadProjectScriptAsset(safePath).then((asset) => {
      if (!asset || asset.kind !== "script") {
        entry.pending = false;
        return;
      }

      const runtimeScript = {
        path: safePath,
        enabled: true,
        instance: null,
        state: {},
        _started: true,
        _inventoryCallable: true
      };

      if (typeof edgeApi.engine._createProjectScriptCall === "function") {
        runtimeScript._callBridge = edgeApi.engine._createProjectScriptCall(gameObject || null, runtimeScript);
      }

      if (typeof edgeApi.engine.runScriptSource === "function") {
        runtimeScript.instance = edgeApi.engine.runScriptSource(gameObject || null, runtimeScript, asset.data, {
          call: runtimeScript._callBridge || (() => {})
        });
      }

      entry.script = runtimeScript;
      entry.pending = false;
    }).catch((error) => {
      entry.pending = false;
      console.warn(`[RPG Inventory] Falha ao carregar script de item ${safePath}:`, error);
    });

    return entry;
  }

  function removeOneFromSelectedStack() {
    // Remove apenas 1 unidade do item selecionado. Usado por consumiveis/equipamentos.
    const item = getSelectedItem();
    return consumeInventoryItem(item, 1);
  }

  function consumeInventoryItem(item, amount = 1) {
    // Consome uma quantidade de um item especifico.
    // Evita depender cegamente do selectedIndex, porque mouse/refresh podem alterar
    // o estado da UI no mesmo frame da acao.
    if (!item) {
      notifyWarning(WARNINGS.selectItem);
      return false;
    }

    const index = findInventoryItemIndex(item);
    if (index < 0) {
      notifyWarning(WARNINGS.itemNoLongerInInventory);
      return false;
    }

    const target = data.items[index];
    const currentAmount = readItemAmount(target, 1);
    const consumeAmount = Math.max(1, Number(amount) || 1);

    if (target.stackable && currentAmount > consumeAmount) {
      target.amount = currentAmount - consumeAmount;
      target.Amount = target.amount;
    } else {
      data.items.splice(index, 1);
    }

    syncHotkeysAfterInventoryChange();
    state.selectedIndex = clampIndex(state.selectedIndex);
    refresh();
    return true;
  }

  function findInventoryItemIndex(item) {
    const byReference = data.items.indexOf(item);
    if (byReference >= 0) return byReference;

    const selected = data.items[state.selectedIndex];
    if (selected && Number(selected.id) === Number(item.id)) return state.selectedIndex;

    return data.items.findIndex((entry) => (
      Number(entry.id) === Number(item.id)
      && getStackSignature(entry) === getStackSignature(item)
    ));
  }

  function transferItemBetweenLists(srcList, dstList, srcIndex, qty = 1, dstMaxSlots = MAX_SLOTS) {
    // Versao JS da transferencia generica do template BGE.
    // Move quantidade entre inventario, bau ou outra lista de itens, respeitando stack.
    if (!Array.isArray(srcList) || !Array.isArray(dstList)) {
      return { moved: 0, reason: "lista invalida" };
    }

    const index = Math.floor(Number(srcIndex) || 0);
    if (index < 0 || index >= srcList.length) {
      return { moved: 0, reason: "srcIndex invalido" };
    }

    const source = normalizeInventoryItem(srcList[index]);
    const available = readItemAmount(source, 1);
    const requested = Math.max(1, Number(qty) || 1);
    const limit = Math.max(0, Number(dstMaxSlots) || MAX_SLOTS);
    let remainingToMove = Math.min(requested, available);
    let moved = 0;

    if (source.stackable) {
      const sourceSignature = getStackSignature(source);
      for (const target of dstList) {
        if (remainingToMove <= 0) break;
        if (!target || Number(target.id) !== Number(source.id)) continue;
        if (getStackSignature(target) !== sourceSignature) continue;

        const targetMax = Math.max(1, Number(target.maxStack) || Number(source.maxStack) || 99);
        const free = Math.max(0, targetMax - readItemAmount(target, 1));
        const add = Math.min(free, remainingToMove);
        if (add <= 0) continue;

        const nextAmount = readItemAmount(target, 1) + add;
        target.amount = nextAmount;
        target.Amount = nextAmount;
        remainingToMove -= add;
        moved += add;
      }
    }

    while (remainingToMove > 0 && dstList.length < limit) {
      const put = source.stackable
        ? Math.min(remainingToMove, Math.max(1, Number(source.maxStack) || 99))
        : 1;
      const newStack = {
        ...cloneItem(source),
        amount: put,
        Amount: put
      };
      dstList.push(newStack);
      remainingToMove -= put;
      moved += put;
      if (!source.stackable) break;
    }

    if (moved <= 0) {
      return {
        moved: 0,
        reason: dstList.length >= limit ? "destino sem slots" : "limite de stack no destino"
      };
    }

    const left = available - moved;
    if (left > 0) {
      srcList[index].amount = left;
      srcList[index].Amount = left;
    } else {
      srcList.splice(index, 1);
    }

    return {
      moved,
      reason: moved < Math.min(requested, available)
        ? (dstList.length >= limit ? "destino sem slots" : "limite de stack no destino")
        : null
    };
  }

  // ---------------------------------------------------------------------------
  // Itens fisicos no mundo: drop e pickup
  // ---------------------------------------------------------------------------

  function preloadDroppedItemPrefab(prefabPath = DROPPED_ITEM_PREFAB) {
    // Prepara o prefab antes do spawn para evitar drop falhar por carregamento atrasado.
    const edgeApi = typeof logic !== "undefined" ? logic : null;
    const engine = edgeApi && edgeApi.engine ? edgeApi.engine : null;
    if (!engine || typeof engine.ensurePrefabRuntimeReady !== "function") return;
    const safePath = normalizePrefabPath(prefabPath);
    if (!safePath) return;
    if (state.dropPrefabLoading[safePath] || state.dropPrefabReady[safePath]) return;

    state.dropPrefabLoading[safePath] = true;
    engine.ensurePrefabRuntimeReady(safePath).then(() => {
      state.dropPrefabReady[safePath] = true;
      state.dropPrefabLoading[safePath] = false;
      processPendingDrops();
    }).catch((error) => {
      state.dropPrefabLoading[safePath] = false;
      console.warn(`[RPG Inventory] Falha ao preparar prefab de drop (${safePath}):`, error);
    });
  }

  function isDroppedItemPrefabReady(prefabPath = DROPPED_ITEM_PREFAB) {
    const edgeApi = typeof logic !== "undefined" ? logic : null;
    const engine = edgeApi && edgeApi.engine ? edgeApi.engine : null;
    const safePath = normalizePrefabPath(prefabPath);
    if (!safePath) return false;
    if (!engine || typeof engine.isPrefabRuntimeReady !== "function") return true;
    const ready = !!engine.isPrefabRuntimeReady(safePath);
    state.dropPrefabReady[safePath] = ready;
    if (!ready) preloadDroppedItemPrefab(safePath);
    return ready;
  }

  function spawnDroppedPhysicalItem(item, position = getDropPosition(), prefabPath = getDroppedPrefabPath(item)) {
    if (!item || typeof logic === "undefined" || typeof logic.spawnPrefab !== "function") return false;
    const safePath = normalizePrefabPath(prefabPath);
    if (!isDroppedItemPrefabReady(safePath)) return false;

    const spawned = logic.spawnPrefab(safePath, { position });
    if (!spawned) return false;

    writePhysicalItemVars(spawned, item);
    return true;
  }

  function queuePendingDrop(item, position, prefabPath = getDroppedPrefabPath(item)) {
    ensureDataShape();
    data.dropList.push({
      item: cloneItem(item),
      position: cloneVectorLike(position || getDropPosition()),
      prefabPath: normalizePrefabPath(prefabPath)
    });
  }

  function processPendingDrops() {
    ensureDataShape();
    if (data.dropList.length <= 0) return;

    const pending = data.dropList.splice(0, data.dropList.length);
    pending.forEach((entry) => {
      const item = cloneItem(entry && entry.item ? entry.item : entry);
      const position = cloneVectorLike(entry && entry.position ? entry.position : getDropPosition());
      const prefabPath = normalizePrefabPath(entry && entry.prefabPath ? entry.prefabPath : getDroppedPrefabPath(item));
      if (!spawnDroppedPhysicalItem(item, position, prefabPath)) {
        data.dropList.push({ item, position, prefabPath });
      }
    });
  }

  function writePhysicalItemVars(target, item) {
    // Escreve o item completo no objeto fisico.
    // Isso preserva amount e campos runtime customizados quando o item e pego de volta.
    if (!target) return false;
    if (!Array.isArray(target.vars)) target.vars = [];
    const normalized = normalizeInventoryItem(item);

    const storedItem = {
      ...normalized,
      Amount: Math.max(1, Number(normalized.amount) || Number(normalized.Amount) || 1)
    };
    storedItem.amount = storedItem.Amount;

    setObjectVar(target, "itemId", Number(storedItem.id) || 0, "Int");
    setObjectVar(target, "Amount", storedItem.Amount, "Int");
    setObjectVar(target, "itemData", JSON.stringify(storedItem), "String");
    resetPhysicalItemRuntimeState(target);
    return true;
  }

  function tryPickupPhysicalItem(physicalObject, other) {
    // Comportamento dos itens fisicos no mundo.
    // Fica aqui para manter pickup/drop junto do sistema de inventario, como no template BGE.
    if (!physicalObject) return false;
    if (isPhysicalItemAlreadyPicked(physicalObject)) return false;
    if (!hasTag(other, "Player")) return false;

    const item = readPhysicalItemData(physicalObject);
    if (!item || !Number.isFinite(Number(item.id)) || Number(item.id) <= 0) {
      console.warn("[RPG Inventory] Item fisico sem itemId/itemData valido:", physicalObject && physicalObject.name);
      notifyWarning(WARNINGS.invalidItem);
      return false;
    }

    if (!addItemObject(item)) {
      console.warn(`[RPG Inventory] Inventario cheio, nao pegou: ${item.name || item.id}`);
      return false;
    }

    markPhysicalItemPicked(physicalObject);
    console.log(`[RPG Inventory] Pegou: ${item.name || `Item ${item.id}`} x${item.amount || item.Amount || 1}`);
    playTemplateSE("getItemSE", { item: cloneItem(item) });
    setTimeout(() => {
      if (physicalObject && typeof physicalObject.destroy === "function") {
        physicalObject.destroy({ includeChildren: true });
      }
    }, 0);
    return true;
  }

  function readPhysicalItemData(physicalObject) {
    const objectItemId = Number(readObjectVar(physicalObject, "itemId", 0)) || 0;
    const itemData = readObjectVar(physicalObject, "itemData", "");
    const parsed = parseJSON(itemData);
    if (parsed && typeof parsed === "object") {
      const parsedId = Number(parsed.id ?? parsed.ID ?? parsed.itemId) || 0;

      // itemData guarda o item completo quando ele foi dropado pelo jogador.
      // Mas para itens colocados/editados manualmente na cena, itemId deve mandar.
      // Assim trocar itemId no Inspector realmente muda o item pego, mesmo que
      // exista um itemData antigo vindo do prefab/copiar-colar.
      if (objectItemId > 0 && objectItemId !== parsedId) {
        const amount = readPhysicalAmount(physicalObject, null);
        return {
          id: objectItemId,
          amount,
          Amount: amount
        };
      }

      parsed.id = parsedId;
      parsed.amount = readPhysicalAmount(physicalObject, parsed);
      parsed.Amount = parsed.amount;
      return parsed;
    }

    const amount = readPhysicalAmount(physicalObject, null);
    return {
      id: objectItemId,
      amount,
      Amount: amount
    };
  }

  function readPhysicalAmount(physicalObject, item = null) {
    return Math.max(
      1,
      Number(item && (item.amount ?? item.Amount))
      || Number(readObjectVar(physicalObject, "Amount", readObjectVar(physicalObject, "amount", 1)))
      || 1
    );
  }

  function readObjectVar(target, name, fallback = null) {
    const vars = target && Array.isArray(target.vars) ? target.vars : [];
    const variable = vars.find((entry) => entry && entry.name === name);
    return variable ? variable.value : fallback;
  }

  function parseJSON(value) {
    if (!value) return null;
    if (typeof value === "object") return cloneItem(value);
    if (typeof value !== "string") return null;
    try {
      return JSON.parse(value);
    } catch (_error) {
      return null;
    }
  }

  function getPhysicalPickupKey(physicalObject) {
    return String(
      (physicalObject && (physicalObject.uuid || physicalObject.id || physicalObject.name))
      || ""
    );
  }

  function isPhysicalItemAlreadyPicked(physicalObject) {
    const key = getPhysicalPickupKey(physicalObject);
    return !!key && PICKED_PHYSICAL_ITEMS.has(key);
  }

  function markPhysicalItemPicked(physicalObject) {
    const key = getPhysicalPickupKey(physicalObject);
    if (key) PICKED_PHYSICAL_ITEMS.add(key);
  }

  function resetPhysicalItemRuntimeState(target) {
    if (!target) return;
    const scripts = Array.isArray(target.scripts) ? target.scripts : [];
    scripts.forEach((script) => {
      if (!script) return;
      if (!script.state || typeof script.state !== "object") script.state = {};
      script.state.picked = false;
      if (script._scope && script._scope.State) script._scope.State.picked = false;
    });
  }

  function getDroppedPrefabPath(item) {
    const customPath = item && (item.dropPrefab || item.prefabPath || item.physicalPrefab);
    return normalizePrefabPath(customPath || DROPPED_ITEM_PREFAB);
  }

  function getDroppedPrefabPaths() {
    return Array.from(new Set([
      DROPPED_ITEM_PREFAB,
      ...state.itemDB.map((item) => item && item.dropPrefab)
    ].map(normalizePrefabPath).filter(Boolean)));
  }

  function preloadItemActionScripts() {
    state.itemDB.forEach((item) => {
      const functionRef = normalizeItemFunctionRef(item && item.func);
      if (functionRef.script) getItemActionScriptEntry(functionRef.script);
    });
  }

  function normalizeAssetPath(path) {
    return String(path || "").trim().replace(/\\/g, "/").replace(/^\/+/, "");
  }

  function normalizePrefabPath(prefabPath) {
    const normalized = normalizeAssetPath(prefabPath);
    if (!normalized) return "";
    return normalized.toLowerCase().endsWith(".prefab") ? normalized : `${normalized}.prefab`;
  }

  function setObjectVar(target, name, value, type = "String") {
    const safeName = String(name || "").trim();
    if (!safeName || !target) return false;
    if (!Array.isArray(target.vars)) target.vars = [];

    let variable = target.vars.find((entry) => entry && entry.name === safeName);
    if (!variable) {
      variable = {
        name: safeName,
        type,
        saveEnabled: false,
        debugEnabled: true,
        value
      };
      target.vars.push(variable);
    } else {
      variable.type = variable.type || type;
      variable.value = value;
    }
    return true;
  }

  function getDropPosition() {
    const edgeApi = typeof logic !== "undefined" ? logic : null;
    const player = edgeApi && typeof edgeApi.getObjectByTag === "function" ? edgeApi.getObjectByTag("Player") : null;
    const base = edgeApi && typeof edgeApi.getValue === "function" && player
      ? edgeApi.getValue(player, "World Position")
      : { x: 0, y: 1, z: 0 };
    return {
      x: (Number(base && base.x) || 0) + 0.8,
      y: (Number(base && base.y) || 0) + 0.45,
      z: (Number(base && base.z) || 0) + 0.8
    };
  }

  // ---------------------------------------------------------------------------
  // Hotkeys 1/2/3
  // ---------------------------------------------------------------------------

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
    if (!itemId) {
      notifyWarning(WARNINGS.emptyHotkey);
      return false;
    }

    const itemIndex = data.items.findIndex((entry) => Number(entry.id) === itemId);
    if (itemIndex < 0) {
      data.hotkeys[slot] = 0;
      notifyWarning(WARNINGS.hotkeyItemMissing);
      return false;
    }

    const previousIndex = state.selectedIndex;
    state.selectedIndex = itemIndex;
    useSelectedItem();
    state.selectedIndex = clampIndex(Math.min(previousIndex, data.items.length - 1));
    refreshHUDHotkeys();
    return true;
  }

  function assignSelectedToHotkey(index) {
    const slot = Math.max(0, Math.min(2, Math.floor(Number(index) || 0)));
    const item = getSelectedItem();
    if (!item) {
      notifyWarning(WARNINGS.selectItemForHotkey);
      return false;
    }
    if (!isHotkeyItem(item)) {
      notifyWarning(WARNINGS.itemCannotBeHotkeyed(item.name));
      return false;
    }

    const lockedSlots = new Set([slot]);
    for (let i = 0; i < data.hotkeys.length; i += 1) {
      if (i !== slot && Number(data.hotkeys[i]) === Number(item.id)) {
        lockedSlots.add(i);
        data.hotkeys[i] = 0;
      }
    }

    data.hotkeys[slot] = Number(item.id) || 0;
    playTemplateSE("setHotKeyMoveSE", { slot, item: cloneItem(item) });
    const animationStarted = startHotkeyAssignAnimation(slot, item, Array.from(lockedSlots));
    if (!animationStarted) {
      refreshHUDHotkeys();
      playTemplateSE("setHotKeySE", { slot, item: cloneItem(item) });
    }
    return true;
  }

  function startHotkeyAssignAnimation(slot, item, lockedSlots = [slot]) {
    if (!item || !logic.applyDataToWidget) return false;

    const from = getInventorySlotScreenRect(state.selectedIndex);
    const to = getHUDHotkeyScreenRect(slot);
    if (!from || !to) return false;

    const start = guiScreenPointToLocal(centerOfRect(from));
    const end = guiScreenPointToLocal(centerOfRect(to));
    state.hotkeyAssignAnim = {
      slot,
      lockedSlots,
      icon: item.icon || "",
      start,
      end,
      startedAt: nowMs(),
      duration: 400
    };

    logic.applyDataToWidget(UI.hudHotkeyFlyIcon, {
      texture: item.icon || "",
      x: state.hotkeyAssignAnim.start.x - 19,
      y: state.hotkeyAssignAnim.start.y - 19,
      width: 38,
      height: 38,
      margin: [
        state.hotkeyAssignAnim.start.x - 19,
        state.hotkeyAssignAnim.start.y - 19,
        -(state.hotkeyAssignAnim.start.x + 19),
        -(state.hotkeyAssignAnim.start.y + 19)
      ]
    });
    logic.setWidgetVisible && logic.setWidgetVisible(UI.hudHotkeyFlyIcon, true);
    return true;
  }

  function updateHotkeyAssignAnimation() {
    const anim = state.hotkeyAssignAnim;
    if (!anim) return false;

    const t = Math.min(1, Math.max(0, (nowMs() - anim.startedAt) / Math.max(1, anim.duration)));
    const eased = smoothStep(t);
    const x = lerp(anim.start.x, anim.end.x, eased);
    const y = lerp(anim.start.y, anim.end.y, eased);

    if (logic.applyDataToWidget) {
      logic.applyDataToWidget(UI.hudHotkeyFlyIcon, {
        texture: anim.icon || "",
        x: x - 19,
        y: y - 19,
        width: 38,
        height: 38,
        margin: [x - 19, y - 19, -(x + 19), -(y + 19)]
      });
    }
    logic.setWidgetVisible && logic.setWidgetVisible(UI.hudHotkeyFlyIcon, true);

    if (t >= 1) {
      logic.setWidgetVisible && logic.setWidgetVisible(UI.hudHotkeyFlyIcon, false);
      const completedSlot = anim.slot;
      const completedItem = data.items.find((item) => Number(item.id) === Number(data.hotkeys[completedSlot])) || null;
      state.hotkeyAssignAnim = null;
      refreshHUDHotkeys();
      playTemplateSE("setHotKeySE", { slot: completedSlot, item: completedItem ? cloneItem(completedItem) : null });
    }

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
  // Navegacao por teclado/joystick e mouse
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
      playSelectSE();
      lockMouseHoverUntilMoved();
      refresh();
    }
  }

  function updateActionSelectionFromMouse() {
    const hovered = getHoveredActionIndex();
    if (hovered < 0 || hovered === state.actionMenuIndex) return;

    state.actionMenuIndex = hovered;
    playSelectSE();
    refreshActionMenu();
  }

  function updateSelectionFromMouse() {
    const point = getMouseClientPoint();
    if (!point) return;

    if (state.mouseHoverLocked) {
      if (!hasMouseMovedSinceLock(point)) return;
      state.mouseHoverLocked = false;
    }

    const hovered = getHoveredSlotIndex(point);
    if (hovered < 0 || hovered === state.selectedIndex) return;

    state.selectedIndex = hovered;
    playSelectSE();
    refresh();
  }

  function clickSlot(index) {
    const slot = Math.max(0, Math.min(MAX_SLOTS - 1, Math.floor(Number(index) || 0)));
    const changed = slot !== state.selectedIndex;
    state.selectedIndex = slot;
    if (changed) playSelectSE();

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
  // Renderizacao da interface
  // ---------------------------------------------------------------------------

  function showHUD() {
    if (logic.addInterface) logic.addInterface(HUD_INTERFACE);
    if (logic.setWidgetVisible) logic.setWidgetVisible(UI.hudRoot, true);
    refreshHUDHotkeys();
  }

  function showInterface() {
    if (logic.addInterface) logic.addInterface(INTERFACE);
    if (logic.removeInterface) logic.removeInterface(ACTION_INTERFACE);
    logic.setWidgetVisible(UI.root, true);
    refreshFooterHints();
    logic.clearGuiFocus && logic.clearGuiFocus();
  }

  function hideInterface() {
    logic.setWidgetVisible(UI.actionPopup, false);
    logic.setWidgetVisible(UI.cursor, false);
    logic.setWidgetVisible(UI.root, false);
    if (logic.removeInterface) logic.removeInterface(ACTION_INTERFACE);
    if (logic.removeInterface) logic.removeInterface(INTERFACE);
  }

  function refresh() {
    if (!state.active) return;

    logic.setWidgetText(UI.title, "Inventory");
    logic.setWidgetText(UI.gold, `◒ ${data.gold}`);
    refreshSlots();
    refreshInfo();
    refreshActionMenu();
  }

  function refreshSlots() {
    for (let i = 0; i < MAX_SLOTS; i += 1) {
      const item = data.items[i] || null;
      const slotName = UI.slotPrefix + i;
      const iconName = UI.iconPrefix + i;
      const amountName = UI.amountPrefix + i;

      logic.setWidgetVisible(slotName, true);
      logic.setWidgetEnabled(slotName, true);
      logic.setWidgetText(slotName, "");
      logic.setWidgetColor(slotName, "backgroundColor", "rgba(50, 75, 126, 0.72)");
      logic.setWidgetColor(slotName, "borderColor", "rgba(154, 177, 228, 0.48)");

      logic.setWidgetVisible(iconName, !!item);
      logic.applyDataToWidget && logic.applyDataToWidget(iconName, { texture: item ? item.icon : "" });

      const showAmount = !!(item && item.stackable && Number(item.amount) > 1);
      logic.setWidgetVisible(amountName, showAmount);
      logic.setWidgetText(amountName, showAmount ? String(item.amount) : "");
    }

    refreshSlotCursor();
  }

  function refreshSlotCursor() {
    const col = state.selectedIndex % COLUMNS;
    const row = Math.floor(state.selectedIndex / COLUMNS);
    const x = SLOT_GRID_X + col * (SLOT_SIZE + SLOT_SPACING);
    const y = SLOT_GRID_Y + row * (SLOT_SIZE + SLOT_SPACING);
    const size = SLOT_SIZE;

    logic.setWidgetVisible && logic.setWidgetVisible(UI.cursor, state.active && !state.actionMenuOpen);
    logic.applyDataToWidget && logic.applyDataToWidget(UI.cursor, {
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
    if (visible && logic.addInterface) logic.addInterface(ACTION_INTERFACE);
    if (!visible && logic.removeInterface) logic.removeInterface(ACTION_INTERFACE);
    logic.setWidgetVisible(UI.actionPopup, visible);
    refreshVerticalOptionCursor(ACTION_MENU, state.actionMenuIndex, visible);
    if (!visible) return;

    logic.setWidgetText(UI.actionPopupName, item.name || "");
    logic.applyDataToWidget && logic.applyDataToWidget(UI.actionPreviewIcon, { texture: item.icon || "" });
    logic.setWidgetVisible(UI.actionPreviewIcon, !!item.icon);

    refreshVerticalOptionCursor(ACTION_MENU, state.actionMenuIndex, true);
  }

  function refreshVerticalOptionCursor(menu, selectedIndex, visible = true) {
    // Helper reutilizavel para menus verticais em cascata.
    // Basta informar cursor, lista de botoes, x/y, altura e espacamento.
    if (!menu) return false;

    const buttons = Array.isArray(menu.buttons) ? menu.buttons : [];
    const safeIndex = wrapIndex(Math.floor(Number(selectedIndex) || 0), buttons.length);
    const cursorName = menu.cursor || "";
    const cursorVisible = !!(visible && cursorName && buttons.length > 0);

    if (logic.setWidgetVisible && cursorName) logic.setWidgetVisible(cursorName, cursorVisible);

    buttons.forEach((buttonName, index) => {
      const selected = cursorVisible && index === safeIndex;
      logic.setWidgetColor(buttonName, "backgroundColor", selected ? menu.selectedBackground : menu.normalBackground);
      logic.setWidgetColor(buttonName, "borderColor", selected ? menu.selectedBorder : menu.normalBorder);
      logic.setWidgetColor(buttonName, "color", selected ? "#ffffff" : "#f4f6fb");
    });

    if (!cursorVisible || !logic.applyDataToWidget) return true;

    const x = Number(menu.x) || 0;
    const y = (Number(menu.y) || 0) + safeIndex * ((Number(menu.height) || 0) + (Number(menu.spacing) || 0));
    const width = Number(menu.width) || 0;
    const height = Number(menu.height) || 0;

    logic.applyDataToWidget(cursorName, {
      x,
      y,
      width,
      height,
      margin: [x, y, -(x + width), -(y + height)]
    });

    logic.setWidgetColor(cursorName, "backgroundColor", "rgba(245, 220, 138, 0.13)");
    logic.setWidgetColor(cursorName, "borderColor", menu.selectedBorder || "#f5dc8a");
    return true;
  }

  function refreshInfo() {
    const item = getSelectedItem();
    logic.setWidgetText(UI.infoName, item ? item.name : "");
    logic.setWidgetText(UI.infoDescription, item ? wrapText(item.description || "", 28) : "");
  }

  function refreshFooterHints() {
    if (logic.setWidgetText) logic.setWidgetText(UI.actionButton, "E  Action");
    if (logic.setWidgetColor) {
      logic.setWidgetColor(UI.actionButton, "backgroundColor", "rgba(77,147,255,0.38)");
      logic.setWidgetColor(UI.actionButton, "borderColor", "rgba(154, 177, 228, 0.62)");
      logic.setWidgetColor(UI.actionButton, "color", "#f4f6fb");
    }

    for (let i = 0; i < 3; i += 1) {
      const keyName = UI.hotkeyPrefix + i;
      if (logic.setWidgetText) logic.setWidgetText(keyName, String(i + 1));
      if (logic.setWidgetVisible) {
        logic.setWidgetVisible(UI.hotkeyIconPrefix + i, false);
        logic.setWidgetVisible(UI.hotkeyAmountPrefix + i, false);
      }
    }
  }

  function refreshHUDHotkeys() {
    const lockedSlots = state.hotkeyAssignAnim ? state.hotkeyAssignAnim.lockedSlots : [];
    refreshHotkeyWidgets(UI.hudHotkeyIconPrefix, UI.hudHotkeyAmountPrefix, true, lockedSlots);
  }

  function refreshHotkeyWidgets(iconPrefix, amountPrefix, updateButtonText = false, skipSlots = []) {
    const skipped = new Set(Array.isArray(skipSlots) ? skipSlots.map(Number) : [Number(skipSlots)]);

    for (let i = 0; i < 3; i += 1) {
      if (skipped.has(i)) continue;

      const itemId = Number(data.hotkeys[i]) || 0;
      const item = itemId ? (getItemDefinition(itemId) || data.items.find((entry) => Number(entry.id) === itemId)) : null;
      const total = itemId ? countItem(itemId) : 0;
      const iconName = iconPrefix + i;
      const amountName = amountPrefix + i;
      const buttonName = updateButtonText ? UI.hudHotkeyPrefix + i : "";

      if (buttonName && logic.setWidgetText) logic.setWidgetText(buttonName, item && total > 0 ? "" : String(i + 1));
      logic.setWidgetVisible(iconName, !!item && total > 0);
      logic.applyDataToWidget && logic.applyDataToWidget(iconName, { texture: item && total > 0 ? item.icon : "" });
      logic.setWidgetVisible(amountName, !!item && total > 1);
      logic.setWidgetText(amountName, item && total > 1 ? String(total) : "");
    }
  }

  // ---------------------------------------------------------------------------
  // Comunicacao com Main/state machine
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

  function playSelectSE() {
    playTemplateSE("selectSE");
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

  // ---------------------------------------------------------------------------
  // Entrada/input helpers
  // ---------------------------------------------------------------------------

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

  function blockActionInputFromKeyboard() {
    state.waitActionRelease = isActionDown();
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

  function isOpeningInputFrame() {
    return nowMs() - state.openedAt < 120;
  }

  // ---------------------------------------------------------------------------
  // Mouse e utilitarios
  // ---------------------------------------------------------------------------

  function lockMouseHoverUntilMoved() {
    state.mouseHoverLocked = true;
    state.mouseLockPoint = getMouseClientPoint();
  }

  function hasMouseMovedSinceLock(point) {
    const origin = state.mouseLockPoint;
    if (!origin) return true;

    const deltaX = Math.abs(Number(point.x) - Number(origin.x));
    const deltaY = Math.abs(Number(point.y) - Number(origin.y));
    return deltaX > 2 || deltaY > 2;
  }

  function getHoveredSlotIndex(point = null) {
    if (typeof document === "undefined" || !document.elementFromPoint) return -1;

    const safePoint = point || getMouseClientPoint();
    if (!safePoint) return -1;

    let element = document.elementFromPoint(safePoint.x, safePoint.y);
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
    if (logic && logic.getMousePosition) return logic.getMousePosition();
    if (Input && Input.mouse) return Input.mouse;
    return null;
  }

  function getCanvasElement() {
    if (logic && logic.canvas) return logic.canvas;
    if (logic && logic.engine && logic.engine.canvas) return logic.engine.canvas;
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

  // ---------------------------------------------------------------------------
  // Utilitarios gerais
  // ---------------------------------------------------------------------------

  function resolveProjectPath(path) {
    const normalized = String(path || "").replace(/\\/g, "/").replace(/^\.?\//, "").trim();
    if (/^[a-zA-Z]:\//.test(normalized) || normalized.startsWith("//")) return normalized;
    const edgeApi = typeof logic !== "undefined" ? logic : null;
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

  function cloneItem(item) {
    if (!item || typeof item !== "object") return {};
    return JSON.parse(JSON.stringify(item));
  }

  function cloneVectorLike(value) {
    return {
      x: Number(value && value.x) || 0,
      y: Number(value && value.y) || 0,
      z: Number(value && value.z) || 0
    };
  }

  function getInventorySlotScreenRect(index) {
    const slot = Math.max(0, Math.min(MAX_SLOTS - 1, Math.floor(Number(index) || 0)));
    const rect = getWidgetScreenRect(UI.slotPrefix + slot);
    if (rect) return rect;
    return null;
  }

  function getHUDHotkeyScreenRect(slot) {
    const safeSlot = Math.max(0, Math.min(2, Math.floor(Number(slot) || 0)));
    const rect = getWidgetScreenRect(UI.hudHotkeyPrefix + safeSlot);
    if (rect) return rect;
    return null;
  }

  function getWidgetScreenRect(widgetName) {
    if (typeof logic === "undefined" || !logic || typeof logic.getWidgetScreenRect !== "function") return null;
    const rect = logic.getWidgetScreenRect(widgetName);
    const width = Number(rect && rect.width) || 0;
    const height = Number(rect && rect.height) || 0;
    if (width <= 0 || height <= 0) return null;
    return {
      x: Number(rect.x) || 0,
      y: Number(rect.y) || 0,
      width,
      height
    };
  }

  function guiScreenPointToLocal(point) {
    if (typeof logic !== "undefined" && logic && typeof logic.guiScreenToLocalPoint === "function") {
      return logic.guiScreenToLocalPoint(Number(point && point.x) || 0, Number(point && point.y) || 0);
    }
    return {
      x: Number(point && point.x) || 0,
      y: Number(point && point.y) || 0
    };
  }

  function getScreenSize() {
    const canvas = getCanvasElement();
    const rect = canvas && canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
    const width = Number(rect && rect.width) || Number(canvas && canvas.width) || Number(typeof window !== "undefined" && window.innerWidth) || 1280;
    const height = Number(rect && rect.height) || Number(canvas && canvas.height) || Number(typeof window !== "undefined" && window.innerHeight) || 720;
    return { width, height };
  }

  function centerOfRect(rect) {
    return {
      x: (Number(rect && rect.x) || 0) + (Number(rect && rect.width) || 0) * 0.5,
      y: (Number(rect && rect.y) || 0) + (Number(rect && rect.height) || 0) * 0.5
    };
  }

  function lerp(a, b, t) {
    return Number(a) + (Number(b) - Number(a)) * Number(t);
  }

  function smoothStep(t) {
    const clamped = Math.min(1, Math.max(0, Number(t) || 0));
    return clamped * clamped * (3 - 2 * clamped);
  }

  function getStackSignature(item) {
    const normalized = normalizeInventoryItem(item);
    const copy = cloneItem(normalized);
    delete copy.amount;
    delete copy.Amount;
    return stableStringify(copy);
  }

  function readItemAmount(source, fallback = 1) {
    if (!source || typeof source !== "object") return Math.max(1, Number(fallback) || 1);
    return Math.max(
      1,
      Number(source.amount ?? source.Amount ?? source.quantity ?? source.qty ?? fallback) || Number(fallback) || 1
    );
  }

  function normalizeEquipSlot(value) {
    const token = String(value || "").trim().toUpperCase();
    if (token === "OFFHAND") return "OFF-HAND";
    return token;
  }

  function hasTag(target, tag) {
    const wanted = String(tag || "").trim();
    if (!wanted) return false;

    const visited = new Set();
    const stack = [target];
    while (stack.length > 0) {
      const current = stack.pop();
      if (!current || visited.has(current)) continue;
      visited.add(current);

      if (
        Array.isArray(current.tags)
        && current.tags.some((entry) => String(entry || "").trim() === wanted)
      ) {
        return true;
      }

      if (current.userData && current.userData.gameObject) stack.push(current.userData.gameObject);
      if (current.mesh && current.mesh.userData && current.mesh.userData.gameObject) stack.push(current.mesh.userData.gameObject);
      if (current.parent) stack.push(current.parent);
    }

    return false;
  }

  function stableStringify(value) {
    if (value === null || typeof value !== "object") return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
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

  // API exposta para outros scripts do template.
  // Exemplo: RPG_ROOT.Inventory.addItem(1, 3).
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
    handleCancel,
    addItem,
    addItemObject,
    removeItem,
    useSelectedItem,
    consumeSelectedItem: removeOneFromSelectedStack,
    dropSelectedItem,
    equipItem: equipInventoryItem,
    unequipItem,
    transferItemBetweenLists,
    tryPickupPhysicalItem,
    assignSelectedToHotkey,
    getSelectedItem,
    MAX_SLOTS,
    data,
    state
  };

  return api;
}

RPG_ROOT.Inventory = RPG_ROOT.Inventory || createInventoryCore();

this.Inventory = RPG_ROOT.Inventory;
this.start = () => {
  if (isPhysicalInventoryObject(getCurrentScriptObject())) return true;
  return RPG_ROOT.Inventory.start();
};
this.update = update;
this.openInventory = openInventory;
this.closeInventory = closeInventory;
