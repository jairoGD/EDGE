const RPG_ROOT = globalThis.RPGTemplate || (globalThis.RPGTemplate = {});

RPG_ROOT.Main = (function createMainStateMachine() {
  const STATES = {
    START: "START",
    GAME: "GAME",
    DIALOG: "DIALOG"
  };

  const INPUT_ACTIONS = {
    INTERACT: "rpg_interact"
  };

  const data = {
    state: STATES.START,
    lastState: null,
    justEntered: true,
    currentDialogModule: "npcTaberneiroDialogs"
  };

  function start() {
    if (RPG_ROOT.DialogCore) RPG_ROOT.DialogCore.ensureUI();
    hideAllInterfaces();
    setState(STATES.GAME);
  }

  function update() {
    if (data.justEntered) {
      enterState(data.state);
      data.justEntered = false;
      data.lastState = data.state;
      return;
    }

    if (data.state === STATES.GAME) stateGame();
    else if (data.state === STATES.DIALOG) stateDialog();

    data.lastState = data.state;
  }

  function onGUIClick(guiEvent) {
    if (RPG_ROOT.DialogCore && RPG_ROOT.DialogCore.onGUIClick(guiEvent)) return;
  }

  function onMessage(payload) {
    if (!payload || !payload.message) return;

    if (payload.message === "rpg.openDialog") {
      openDialog(payload.content && payload.content.moduleName, payload.content && payload.content.dialogNumber);
    }

    if (payload.message === "rpg.closeDialog") closeDialog();
  }

  function stateGame() {
    setGameplayLocks(false);

    if (pressedInteract()) {
      openDialog(data.currentDialogModule, 1);
    }
  }

  function stateDialog() {
    setGameplayLocks(true);

    if (RPG_ROOT.DialogCore) {
      RPG_ROOT.DialogCore.update();
      if (RPG_ROOT.DialogCore.consumeCloseRequested()) setState(STATES.GAME);
    } else {
      setState(STATES.GAME);
    }
  }

  function openDialog(moduleName, dialogNumber) {
    if (!canOpenInterface() && data.state !== STATES.DIALOG) return false;
    if (!RPG_ROOT.DialogCore) return false;

    RPG_ROOT.DialogCore.start(moduleName || data.currentDialogModule, dialogNumber || 1);
    setState(STATES.DIALOG);
    return true;
  }

  function closeDialog() {
    if (RPG_ROOT.DialogCore) RPG_ROOT.DialogCore.close();
    setState(STATES.GAME);
  }

  function canOpenInterface() {
    return data.state === STATES.GAME;
  }

  function isGameplayMode() {
    return data.state === STATES.GAME;
  }

  function setState(newState) {
    if (!newState || data.state === newState) return;
    exitState(data.state, newState);
    data.state = newState;
    data.justEntered = true;
  }

  function enterState(stateName) {
    if (stateName === STATES.GAME) setGameplayLocks(false);
    if (stateName === STATES.DIALOG) setGameplayLocks(true);
  }

  function exitState(oldState, newState) {
    if (oldState === STATES.DIALOG && newState !== STATES.DIALOG) {
      if (RPG_ROOT.DialogCore && RPG_ROOT.DialogCore.isActive()) {
        RPG_ROOT.DialogCore.close();
        RPG_ROOT.DialogCore.consumeCloseRequested();
      }
    }
  }

  function hideAllInterfaces() {
    if (RPG_ROOT.DialogCore) RPG_ROOT.DialogCore.close();
    setGameplayLocks(false);
  }

  function setGameplayLocks(interfaceOpen) {
    EDGE.setCursorVisible(!!interfaceOpen);

    if (EDGE.System && EDGE.System.setTimeScale) {
      EDGE.System.setTimeScale(interfaceOpen ? 0 : 1);
    }

    RPG_ROOT.interfaceOpen = !!interfaceOpen;
    RPG_ROOT.gameplayLocked = !!interfaceOpen;
  }

  function pressedInteract() {
    return pressedAction(INPUT_ACTIONS.INTERACT);
  }

  function pressedAction(actionName) {
    return !!(Input && Input.pressed && Input.pressed(actionName));
  }

  return {
    STATES,
    data,
    start,
    update,
    onGUIClick,
    onMessage,
    setState,
    openDialog,
    closeDialog,
    canOpenInterface,
    isGameplayMode
  };
})();

function start() {
  RPG_ROOT.Main.start();
}

function update() {
  RPG_ROOT.Main.update();
}

function onGUIClick(guiEvent) {
  RPG_ROOT.Main.onGUIClick(guiEvent);
}

function onMessage(payload) {
  RPG_ROOT.Main.onMessage(payload);
}
