// ============================================================================
// RPG TEMPLATE - MAIN STATE HUB
// ----------------------------------------------------------------------------
// Este script deve ser apenas o "porteiro" dos estados principais do jogo.
// Regras especificas de dialogo ficam no dialogCore.js.
// ============================================================================

const RPG_ROOT = globalThis.RPGTemplate || (globalThis.RPGTemplate = {});

RPG_ROOT.Main = (function createMainStateHub() {
  const STATES = {
    START: "START",
    GAME: "GAME",
    DIALOG: "DIALOG"
  };

  const data = {
    state: STATES.START,
    lastState: null,
    justEntered: true
  };

  // --------------------------------------------------------------------------
  // Lifecycle
  // --------------------------------------------------------------------------

  function start() {
    if (RPG_ROOT.DialogCore) {
      RPG_ROOT.DialogCore.ensureUI();
    }

    setGameplayLocks(false);
    setState(STATES.GAME);
  }

  function update() {
    if (data.justEntered) {
      enterState(data.state);
      data.justEntered = false;
      data.lastState = data.state;
      return;
    }

    if (data.state === STATES.GAME) {
      stateGame();
    } else if (data.state === STATES.DIALOG) {
      stateDialog();
    }

    data.lastState = data.state;
  }

  // --------------------------------------------------------------------------
  // Eventos externos
  // --------------------------------------------------------------------------

  function onGUIClick(guiEvent) {
    if (RPG_ROOT.DialogCore && RPG_ROOT.DialogCore.onGUIClick(guiEvent)) {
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

    return false;
  }

  // --------------------------------------------------------------------------
  // Estados
  // --------------------------------------------------------------------------

  function stateGame() {
    setGameplayLocks(false);
  }

  function stateDialog() {
    setGameplayLocks(true);

    if (!RPG_ROOT.DialogCore || !RPG_ROOT.DialogCore.isActive()) {
      setState(STATES.GAME);
      return;
    }

    RPG_ROOT.DialogCore.update();
  }

  function enterState(stateName) {
    setGameplayLocks(stateName !== STATES.GAME);
  }

  function setState(newState) {
    if (!newState || data.state === newState) return false;

    data.state = newState;
    data.justEntered = true;
    return true;
  }

  // --------------------------------------------------------------------------
  // Pontes finas para outros sistemas
  // --------------------------------------------------------------------------

  function openDialog(moduleName, dialogNumber) {
    if (!RPG_ROOT.DialogCore || typeof RPG_ROOT.DialogCore.open !== "function") return false;
    return RPG_ROOT.DialogCore.open(moduleName, dialogNumber);
  }

  function closeDialog() {
    if (RPG_ROOT.DialogCore && typeof RPG_ROOT.DialogCore.close === "function") {
      RPG_ROOT.DialogCore.close();
    } else {
      setState(STATES.GAME);
    }

    return true;
  }

  function canOpenInterface() {
    return data.state === STATES.GAME;
  }

  function isGameplayMode() {
    return data.state === STATES.GAME;
  }

  function getState() {
    return data.state;
  }

  // --------------------------------------------------------------------------
  // Locks genericos de gameplay
  // --------------------------------------------------------------------------

  function setGameplayLocks(interfaceOpen) {
    const locked = !!interfaceOpen;

    EDGE.setCursorVisible(locked);

    if (EDGE.System && EDGE.System.setTimeScale) {
      EDGE.System.setTimeScale(locked ? 0 : 1);
    }

    RPG_ROOT.interfaceOpen = locked;
    RPG_ROOT.gameplayLocked = locked;
  }

  return {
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
