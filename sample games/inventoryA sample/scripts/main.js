// ============================================================================
// RPG TEMPLATE - MAIN STATE HUB
// ----------------------------------------------------------------------------
// Este script e o porteiro dos estados principais do jogo.
// Ele nao deve guardar regras internas de mecanicas especificas.
// Exemplo: dialogCore.js controla dialogo; Main so troca GAMEPLAY <-> DIALOG.
// ============================================================================

const RPG_ROOT = globalThis.RPGTemplate || (globalThis.RPGTemplate = {});

RPG_ROOT.Main = RPG_ROOT.Main || (function createMainStateHub() {
  // --------------------------------------------------------------------------
  // Opcoes gerais do template
  // --------------------------------------------------------------------------

  const CONFIG = {
    initialState: "GAMEPLAY",

    // Quando true, interfaces bloqueantes pausam o tempo do jogo.
    pauseGameWhenInterfaceOpen: false,

    // Quando true, o cursor aparece automaticamente com interface aberta.
    showCursorWhenInterfaceOpen: true,

    // Quando true, outros scripts podem consultar data.gameplayLocked.
    setGameplayLockFlag: true,

    // Quando true, outros scripts podem consultar data.interfaceOpen.
    setInterfaceOpenFlag: true,

    // Input Mapping action used to close the currently open RPG window.
    cancelAction: "rpg_cancel",

    // Prevents another script from handling the same cancel press twice.
    cancelHandledWindowMs: 80,

    // Sound messages. Any object can receive these messages and play audio.
    selectSE: "selectSE",
    confirmSE: "confirmSE",
    getItemSE: "getItemSE",
    buyItemSE: "buyItemSE",
    sellItemSE: "sellItemSE",
    openInventorySE: "openInventorySE",
    dropItemSE: "dropItemSE",
    dialogSE: "dialogSE",
    dialogAdvanceSE: "dialogAdvanceSE",
    openShopSE: "openShopSE",
    closeShopSE: "closeShopSE",
    setHotKeyMoveSE: "setHotKeyMoveSE",
    setHotKeySE: "setHotKeySE"
  };

  const STATES = {
    START: "START"
  };

  const data = {
    state: STATES.START,
    previousState: null,
    justEntered: true,
    interfaceOpen: false,
    gameplayLocked: false
  };

  const STATE_HANDLERS = {};

  // --------------------------------------------------------------------------
  // Lifecycle chamado pela logic
  // --------------------------------------------------------------------------

  function start() {
    prepareRuntimeSystems();
    setGameplayLocks(false);
    setState(CONFIG.initialState);
  }

  function update() {
    updateCancelReleaseLock();

    if (data.justEntered) {
      onEnterState(data.state);
      data.justEntered = false;
      return;
    }

    if (handleGlobalCancelInput()) return;
    updateCurrentState();
  }

  function onGUIClick(guiEvent) {
    const dialog = getDialogCore();
    if (dialog && dialog.onGUIClick(guiEvent)) {
      return true;
    }

    const inventory = getInventoryCore();
    if (inventory && inventory.onGUIClick(guiEvent)) {
      return true;
    }

    const shop = getShopCore();
    if (shop && shop.onGUIClick(guiEvent)) {
      return true;
    }

    const craft = getCraftCore();
    if (craft && craft.onGUIClick(guiEvent)) {
      return true;
    }

    return false;
  }

  function onMessage(payload) {
    if (!payload || !payload.message) return false;

    if (payload.message === "rpg.openDialog") {
      const content = payload.content || {};
      return openDialog(content.moduleName, content.dialogNumber);
    }

    if (payload.message === "rpg.closeDialog") {
      return closeDialog();
    }

    if (payload.message === "rpg.openInventory") {
      return openInventory();
    }

    if (payload.message === "rpg.closeInventory") {
      return closeInventory();
    }

    if (payload.message === "rpg.openShop") {
      const content = payload.content || {};
      return openShop(content.mode || "buy", content.items || content.target || null, content);
    }

    if (payload.message === "rpg.closeShop") {
      return closeShop();
    }

    if (payload.message === "rpg.openCraft") {
      const content = payload.content || {};
      return openCraft(content.items || content.target || null, content);
    }

    if (payload.message === "rpg.closeCraft") {
      return closeCraft();
    }

    return false;
  }

  // ----------------------------------------------------------------------------------------------------------------------------------------------------
  // States reais de gameplay
  // ----------------------------------------------------------------------------------------------------------------------------------------------------
  // Para criar um state novo crie uma funcao chamada state_nomeDoState()
  // 
  // Exemplos:
  // - state_gameplay() vira state "GAMEPLAY"
  // - state_dialog() vira state "DIALOG"
  // - state_inventory() vira state "INVENTORY"
  // ----------------------------------------------------------------------------------------------------------------------------------------------------

  function state_gameplay() {
    setGameplayLocks(false);
    if (doOnce(String(Math.random()))){logic.System.sendMessage("unlockPlayer")}// desbloqueia os movimentos do player
  }

  function state_dialog() {
    setGameplayLocks(true);
    if (doOnce(String(Math.random()))){logic.System.sendMessage("lockPlayer")}// bloqueia os movimentos do player
  


    const dialog = getDialogCore();
    if (!dialog || !dialog.isActive()) {
      setState(STATES.GAMEPLAY);
      return;
    }

    if (dialog.isSelfUpdating && dialog.isSelfUpdating()) return;
    dialog.update();
  }

  function state_inventory() {
    setGameplayLocks(true);
    if (doOnce(String(Math.random()))){logic.System.sendMessage("lockPlayer")}// bloqueia os movimentos do player

    const inventory = getInventoryCore();
    if (!inventory || !inventory.isActive()) {
      setState(STATES.GAMEPLAY);
      return;
    }

    if (inventory.isSelfUpdating && inventory.isSelfUpdating()) return;
    inventory.update();
  }

  function state_shop() {
    setGameplayLocks(true);
    if (doOnce(String(Math.random()))){logic.System.sendMessage("lockPlayer")}// bloqueia os movimentos do player

    const shop = getShopCore();
    if (!shop || !shop.isActive()) {
      setState(STATES.GAMEPLAY);
      return;
    }

    if (shop.isSelfUpdating && shop.isSelfUpdating()) return;
    shop.update();
  }

  function state_craft() {
    setGameplayLocks(true);
    if (doOnce(String(Math.random()))){logic.System.sendMessage("lockPlayer")}// bloqueia os movimentos do player

    const craft = getCraftCore();
    if (!craft || !craft.isActive()) {
      setState(STATES.GAMEPLAY);
      return;
    }

    if (craft.isSelfUpdating && craft.isSelfUpdating()) return;
    craft.update();
  }

  registerStateHandlers();















  // ----------------------------------------------------------------------------------------------------------------------------------------------------
  // Transicoes de state machine
  // ----------------------------------------------------------------------------------------------------------------------------------------------------

  function setState(newState) {
    const safeState = normalizeStateName(newState);
    if (!safeState || data.state === safeState) return false;

    data.previousState = data.state;
    data.state = safeState;
    data.justEntered = true;
    return true;
  }

  function onEnterState(stateName) {
    setGameplayLocks(isInterfaceState(stateName));
  }

  function updateCurrentState() {
    const handler = STATE_HANDLERS[data.state];
    if (typeof handler === "function") {
      handler();
    }
  }

  function isInterfaceState(stateName) {
    return stateName !== STATES.START && stateName !== STATES.GAMEPLAY;
  }

  // --------------------------------------------------------------------------
  // API geral para sistemas externos
  // --------------------------------------------------------------------------

  function openDialog(moduleName, dialogNumber) {
    const dialog = getDialogCore();
    if (!dialog) return false;

    const firstArg = String(moduleName || "");
    if (firstArg.toLowerCase().endsWith(".dialogue") && typeof dialog.openAsset === "function") {
      return dialog.openAsset(firstArg, dialogNumber);
    }

    if (typeof dialog.open !== "function") return false;
    return dialog.open(moduleName, dialogNumber);
  }

  function closeDialog() {
    const dialog = getDialogCore();
    if (dialog && typeof dialog.close === "function") {
      dialog.close();
    } else {
      setState(STATES.GAMEPLAY);
    }

    return true;
  }

  function openInventory() {
    const inventory = getInventoryCore();
    if (!inventory || typeof inventory.open !== "function") return false;
    return inventory.open();
  }

  function closeInventory() {
    const inventory = getInventoryCore();
    if (inventory && typeof inventory.close === "function") {
      inventory.close();
    } else {
      setState(STATES.GAMEPLAY);
    }

    return true;
  }

  function openShop(modeOrTarget, targetOrItems, options = {}) {
    const shop = getShopCore();
    if (!shop || typeof shop.open !== "function") return false;

    const mode = String(modeOrTarget || "").trim().toLowerCase();
    if (mode === "sell") return shop.openSell(targetOrItems || null, options || {});
    if (mode === "buy") return shop.openBuy(targetOrItems || null, options || {});

    return shop.open(modeOrTarget || null, targetOrItems || options || {});
  }

  function closeShop() {
    const shop = getShopCore();
    if (shop && typeof shop.close === "function") {
      shop.close();
    } else {
      setState(STATES.GAMEPLAY);
    }

    return true;
  }

  function openCraft(target, options = {}) {
    const craft = getCraftCore();
    if (!craft || typeof craft.open !== "function") return false;
    return craft.open(target || null, options || {});
  }

  function closeCraft() {
    const craft = getCraftCore();
    if (craft && typeof craft.close === "function") {
      craft.close();
    } else {
      setState(STATES.GAMEPLAY);
    }

    return true;
  }

  function handleGlobalCancelInput() {
    if (!isCancelPressed()) return false;
    if (!isInterfaceState(data.state)) return false;
    if (isCancelInputRecentlyHandled()) return false;

    const controller = getActiveInterfaceController();
    if (controller && typeof controller.handleCancel === "function") {
      if (controller.handleCancel()) {
        markCancelInputHandled();
        return true;
      }
    }

    if (data.state === STATES.DIALOG) {
      markCancelInputHandled();
      return closeDialog();
    }
    if (data.state === STATES.INVENTORY) {
      markCancelInputHandled();
      return closeInventory();
    }
    if (data.state === STATES.SHOP) {
      markCancelInputHandled();
      return closeShop();
    }
    if (data.state === STATES.CRAFT) {
      markCancelInputHandled();
      return closeCraft();
    }

    return false;
  }

  function getActiveInterfaceController() {
    if (data.state === STATES.DIALOG) return getDialogCore();
    if (data.state === STATES.INVENTORY) return getInventoryCore();
    if (data.state === STATES.SHOP) return getShopCore();
    if (data.state === STATES.CRAFT) return getCraftCore();
    return null;
  }

  function canOpenInterface() {
    return data.state === STATES.GAMEPLAY;
  }

  function isGameplayMode() {
    return data.state === STATES.GAMEPLAY;
  }

  function getState() {
    return data.state;
  }

  // --------------------------------------------------------------------------
  // Helpers isolados
  // --------------------------------------------------------------------------

  function prepareRuntimeSystems() {
    const dialog = getDialogCore();
    if (dialog) {
      dialog.ensureUI();
    }

    const inventory = getInventoryCore();
    if (inventory) {
      inventory.ensureUI();
    }

    const shop = getShopCore();
    if (shop) {
      shop.ensureUI();
    }

    const craft = getCraftCore();
    if (craft) {
      craft.ensureUI();
    }
  }

  function getDialogCore() {
    return RPG_ROOT.DialogCore || null;
  }

  function getInventoryCore() {
    return RPG_ROOT.Inventory || null;
  }

  function getShopCore() {
    return RPG_ROOT.Shop || null;
  }

  function getCraftCore() {
    return RPG_ROOT.Craft || null;
  }

  function playSelectSE() {
    return playSE("selectSE");
  }

  function playConfirmSE() {
    return playSE("confirmSE");
  }

  function playGetItemSE() {
    return playSE("getItemSE");
  }

  function playBuyItemSE() {
    return playSE("buyItemSE");
  }

  function playSellItemSE() {
    return playSE("sellItemSE");
  }

  function playOpenInventorySE() {
    return playSE("openInventorySE");
  }

  function playDropItemSE() {
    return playSE("dropItemSE");
  }

  function playDialogSE() {
    return playSE("dialogSE");
  }

  function playDialogAdvanceSE() {
    return playSE("dialogAdvanceSE");
  }

  function playOpenShopSE() {
    return playSE("openShopSE");
  }

  function playCloseShopSE() {
    return playSE("closeShopSE");
  }

  function playSetHotKeyMoveSE() {
    return playSE("setHotKeyMoveSE");
  }

  function playSetHotKeySE() {
    return playSE("setHotKeySE");
  }

  function playSE(configKey, content = null) {
    return sendSoundMessage(CONFIG[configKey], content);
  }

  function sendSoundMessage(messageName, content = null) {
    const safeMessage = String(messageName || "").trim();
    if (!safeMessage) return false;
    if (!logic || !logic.System || typeof logic.System.sendMessage !== "function") return false;
    logic.System.sendMessage(safeMessage, undefined, content);
    return true;
  }

  function isCancelPressed() {
    if (!isCancelDown()) return false;
    if (data.waitCancelRelease) return false;
    data.waitCancelRelease = true;
    return true;
  }

  function isCancelDown() {
    return !!(Input && Input.down && Input.down(CONFIG.cancelAction));
  }

  function updateCancelReleaseLock() {
    if (!isCancelDown()) data.waitCancelRelease = false;
  }

  function markCancelInputHandled() {
    RPG_ROOT.cancelInputHandledAt = nowMs();
  }

  function isCancelInputRecentlyHandled() {
    const handledAt = Number(RPG_ROOT.cancelInputHandledAt);
    if (!Number.isFinite(handledAt)) return false;
    return nowMs() - handledAt <= CONFIG.cancelHandledWindowMs;
  }

  function setGameplayLocks(interfaceOpen) {
    const locked = !!interfaceOpen;

    applyCursorLock(locked);
    applyTimeScaleLock(locked);
    applyRuntimeFlags(locked);
  }

  function applyCursorLock(locked) {
    if (!CONFIG.showCursorWhenInterfaceOpen) return;
    logic.setCursorVisible(locked);
  }

  function applyTimeScaleLock(locked) {
    if (!CONFIG.pauseGameWhenInterfaceOpen) return;
    if (logic.System && logic.System.setTimeScale) {
      logic.System.setTimeScale(locked ? 0 : 1);
    }
  }

  function applyRuntimeFlags(locked) {
    if (CONFIG.setInterfaceOpenFlag) {
      data.interfaceOpen = locked;
    }

    if (CONFIG.setGameplayLockFlag) {
      data.gameplayLocked = locked;
    }
  }

  function registerStateHandlers() {
    const source = createMainStateHub.toString();
    const matches = source.matchAll(/function\s+(state_[a-zA-Z0-9_]+)\s*\(/g);

    for (const match of matches) {
      const functionName = match[1];
      let handler = null;

      try {
        handler = eval(functionName);
      } catch (_error) {
        handler = null;
      }

      registerStateHandler(functionName, handler);
    }
  }

  function registerStateHandler(functionName, handler) {
    if (typeof handler !== "function") return;
    if (!String(functionName || "").startsWith("state_")) return;

    const stateName = normalizeStateName(functionName.slice("state_".length));
    if (!stateName) return;

    STATES[stateName] = stateName;
    STATE_HANDLERS[stateName] = handler;
  }

  function normalizeStateName(value) {
    return String(value || "")
      .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
      .replace(/[^a-zA-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .toUpperCase();
  }

  function nowMs() {
    if (typeof performance !== "undefined" && performance.now) return performance.now();
    return Date.now();
  }

  return {
    CONFIG,
    STATES,
    data,

    start,
    update,
    onGUIClick,
    onMessage,

    setState,
    getState,

    openDialog,
    closeDialog,
    openInventory,
    closeInventory,
    openShop,
    closeShop,
    openCraft,
    closeCraft,

    playSE,
    playSelectSE,
    playConfirmSE,
    playGetItemSE,
    playBuyItemSE,
    playSellItemSE,
    playOpenInventorySE,
    playDropItemSE,
    playDialogSE,
    playDialogAdvanceSE,
    playOpenShopSE,
    playCloseShopSE,
    playSetHotKeyMoveSE,
    playSetHotKeySE,
    sendSoundMessage,

    canOpenInterface,
    isGameplayMode
  };
})();

function start(target, context) {
  return RPG_ROOT.Main.start(target, context);
}

function update(target, context) {
  return RPG_ROOT.Main.update(target, context);
}

function onGUIClick(guiEvent) {
  return RPG_ROOT.Main.onGUIClick(guiEvent);
}

function onMessage(payload) {
  return RPG_ROOT.Main.onMessage(payload);
}

this.start = start;
this.update = update;
this.onGUIClick = onGUIClick;
this.onMessage = onMessage;
