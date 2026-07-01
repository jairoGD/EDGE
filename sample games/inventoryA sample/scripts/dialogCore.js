const RPG_ROOT = globalThis.RPGTemplate || (globalThis.RPGTemplate = {});

/*
  DialogCore
  ----------
  Este arquivo cuida apenas do sistema de diálogo:
  - abre/fecha a interface feita no GUI Editor;
  - lê os dados de diálogo registrados em RPG_ROOT.Dialogs;
  - controla typewriter, escolhas, teclado e mouse;
  - expõe funções simples para serem chamadas por logic nodes.

  Uso recomendado em um logic graph anexado ao NPC:
  Near (tag Player) + On Input rpg_interact -> Run Script
  Run Script:
    Target: vazio, assim o alvo vira o próprio NPC dono do graph
    Script: scripts/dialogCore.js
    Function: openDialog

  No NPC, crie vars opcionais:
    dialogModule = "npcTaberneiroDialogs"
    dialogNumber = 1
*/

/*
  Funções chamadas pelo node Run Script.
  O Run Script passa o Target como primeiro argumento. Por isso, se o Target
  for um NPC, o DialogCore consegue ler as vars desse NPC automaticamente.
*/
function openDialog(target, context) {
  return RPG_ROOT.DialogCore.openFromObject(target, context);
}

function openNpcDialog(target, context) {
  return openDialog(target, context);
}

function closeDialog() {
  RPG_ROOT.DialogCore.close();
  return true;
}

/*
  O loader de scripts da EDGE executa o arquivo dentro de um escopo próprio.
  Funções declaradas com "function nome()" existem no arquivo, mas o node
  Run Script procura métodos exportados nesse escopo. Por isso registramos
  explicitamente as funções públicas em "this".
*/
function createDialogCore() {
  // ---------------------------------------------------------------------------
  // Configuração geral
  // ---------------------------------------------------------------------------

  const INTERFACE = "interface_rpg_dialog";

  const UI = {
    window: "dialog_window",
    namePanel: "dialog_name_panel",
    name: "dialog_name",
    text: "dialog_text",
    hint: "dialog_hint",
    close: "dialog_close_btn",
    optionsPanel: "dialog_options_panel",
    optionPrefix: "dialog_option_"
  };

  const INPUT_ACTIONS = {
    CONFIRM: "rpg_interact",
    CANCEL: "rpg_cancel",
    UP: "rpg_dialog_up",
    DOWN: "rpg_dialog_down",
    POINTER_SELECT: "rpg_pointer_select"
  };

  const DEFAULT_DIALOG_MODULE = "npcTaberneiroDialogs";
  const DEFAULT_DIALOG_NUMBER = 1;
  const TYPEWRITER_MS_PER_CHAR = 26;
  const TEXT_WRAP_COLS = 70;
  const OPTION_WRAP_COLS = 28;
  const MAX_OPTIONS = 4;
  const OPTION_ROW_HEIGHT = 38;
  const OPTION_GRID_PADDING_Y = 20;
  const OPTION_GRID_SPACING_Y = 6;

  // Estado interno do diálogo atual.
  const state = {
    active: false,
    moduleName: DEFAULT_DIALOG_MODULE,
    dialogNumber: DEFAULT_DIALOG_NUMBER,
    lineIndex: 0,
    openedAt: 0,
    selectedOption: 0,
    typewriterKey: "",
    typewriterText: "",
    typewriterIndex: 0,
    typewriterNextAt: 0,
    closeRequested: false,
    currentTarget: null,
    currentContext: null,
    waitInteractRelease: false
  };

  const progressByModule = {};

  // ---------------------------------------------------------------------------
  // API pública
  // ---------------------------------------------------------------------------

  function start(moduleName, dialogNumber) {
    const safeModuleName = String(moduleName || state.moduleName || DEFAULT_DIALOG_MODULE);
    const progress = getProgress(safeModuleName, dialogNumber);
    const safeDialogNumber = progress.dialogNumber;

    if (!dialogExists(safeModuleName, safeDialogNumber)) {
      console.warn(`[RPG Dialog] Dialogo nao encontrado: ${safeModuleName} #${safeDialogNumber}`);
      return false;
    }

    state.active = true;
    state.moduleName = safeModuleName;
    state.dialogNumber = safeDialogNumber;
    state.lineIndex = progress.lineIndex;
    state.openedAt = nowMs();
    state.selectedOption = 0;
    state.closeRequested = false;
    resetTypewriter();

    showInterface();
    refresh();
    return true;
  }

  /*
    Porta de entrada principal do dialogo.
    Toda regra especifica de dialogo fica aqui:
    - nao abrir duas conversas;
    - nao reabrir enquanto o botao de interacao ainda esta pressionado;
    - pedir para o Main trocar para o estado DIALOG depois que abriu.
  */
  function open(moduleName, dialogNumber) {
    if (state.active) return true;

    updateInteractReleaseLock();
    if (state.waitInteractRelease) return false;

    if (!canOpenDialogNow()) return false;
    if (!start(moduleName, dialogNumber)) return false;

    setMainState("DIALOG");
    return true;
  }

  /*
    Abre um diálogo lendo as vars do objeto recebido.
    Esta é a função usada pelo Run Script via openDialog/openNpcDialog.
  */
  function openFromObject(target, context) {
    if (state.active) return true;

    state.currentTarget = target || null;
    state.currentContext = context || null;

    const dialogInfo = getDialogInfoFromObject(target, context);
    return open(dialogInfo.moduleName, dialogInfo.dialogNumber);
  }

  function gotoDialog(dialogNumber) {
    const safeDialogNumber = normalizeDialogNumber(dialogNumber, DEFAULT_DIALOG_NUMBER);
    if (!dialogExists(state.moduleName, safeDialogNumber)) return false;

    state.dialogNumber = safeDialogNumber;
    state.lineIndex = 0;
    state.selectedOption = 0;
    saveProgress();
    resetTypewriter();
    refresh();
    return true;
  }

  function advanceSentence() {
    state.lineIndex += 1;
    state.selectedOption = 0;
    saveProgress();
    resetTypewriter();
    refresh();
  }

  function close() {
    if (!state.active) return;

    state.lineIndex = 0;
    saveProgress();
    state.active = false;
    state.closeRequested = true;
    blockOpenUntilInteractReleased();
    resetTypewriter();
    clearOptions();
    hideInterface();
    setMainState("GAMEPLAY");
  }

  function consumeCloseRequested() {
    const requested = state.closeRequested;
    state.closeRequested = false;
    return requested;
  }

  function isActive() {
    return state.active;
  }

  function ensureUI() {
    hideInterface();
  }

  // ---------------------------------------------------------------------------
  // Atualização principal
  // ---------------------------------------------------------------------------

  function update() {
    if (!state.active) return;

    refresh();

    const line = getCurrentLine();
    if (!line) {
      close();
      return;
    }

    if (getLineKind(line) === "changeDialog") {
      gotoDialog(line[1]);
      return;
    }

    if (isBackPressed()) {
      close();
      return;
    }

    if (getLineKind(line) === "question") {
      updateQuestion(line);
      return;
    }

    if (isKeyboardConfirmPressed()) {
      advanceCurrentTextLine(line);
    }
  }

  function onGUIClick(guiEvent) {
    if (!state.active || !guiEvent) return false;

    const logicName = getGUIEventName(guiEvent);

    if (logicName === UI.close) {
      close();
      return true;
    }

    if (logicName === UI.window || logicName === UI.text || logicName === UI.hint) {
      advanceFromPointer();
      return true;
    }

    if (!logicName.startsWith(UI.optionPrefix)) return false;

    const index = Number(logicName.replace(UI.optionPrefix, ""));
    if (!Number.isFinite(index)) return false;

    const line = getCurrentLine();
    if (!line || getLineKind(line) !== "question") return true;

    if (!typewriterDone()) {
      finishTypewriter();
      refresh();
      return true;
    }

    chooseOption(index);
    return true;
  }

  function advanceCurrentTextLine(line) {
    if (isOpeningInputFrame()) return;

    if (!typewriterDone()) {
      finishTypewriter();
      refresh();
      return;
    }

    if (getLineKind(line) === "textAction") runAction(line[3]);
    if (getLineKind(line) === "endDialog") close();
    else advanceSentence();
  }

  function advanceFromPointer() {
    const line = getCurrentLine();
    if (!line || getLineKind(line) === "question") return;
    advanceCurrentTextLine(line);
  }

  // ---------------------------------------------------------------------------
  // Perguntas e opções
  // ---------------------------------------------------------------------------

  function updateQuestion(line) {
    if (isOpeningInputFrame()) return;
    if (!typewriterDone()) return;

    const options = getQuestionOptions(line);
    if (options.length <= 0) return;

    updateSelectionFromMouse(options.length);
    updateSelectionFromKeyboard(options.length);

    if (isKeyboardConfirmPressed()) chooseOption(state.selectedOption);

    const hoveredOption = getHoveredOptionIndex(options.length);
    if (hoveredOption >= 0 && mousePressed()) chooseOption(hoveredOption);
  }

  function updateSelectionFromMouse(optionCount) {
    const hoveredOption = getHoveredOptionIndex(optionCount);
    if (hoveredOption < 0 || hoveredOption === state.selectedOption) return;

    state.selectedOption = hoveredOption;
    refreshOptions(getQuestionOptions(getCurrentLine()));
  }

  function updateSelectionFromKeyboard(optionCount) {
    if (pressedAction(INPUT_ACTIONS.UP)) {
      state.selectedOption = wrapIndex(state.selectedOption - 1, optionCount);
      refreshOptions(getQuestionOptions(getCurrentLine()));
    }

    if (pressedAction(INPUT_ACTIONS.DOWN)) {
      state.selectedOption = wrapIndex(state.selectedOption + 1, optionCount);
      refreshOptions(getQuestionOptions(getCurrentLine()));
    }
  }

  function chooseOption(index) {
    const line = getCurrentLine();
    if (!line || getLineKind(line) !== "question") return;

    const options = getQuestionOptions(line);
    const actions = Array.isArray(line[3]) ? line[3] : [];
    if (index < 0 || index >= options.length) return;

    state.selectedOption = index;
    refreshOptions(options);
    runAction(actions[index]);
    clearOptions();
  }

  function runAction(actionName) {
    if (!actionName) return;

    const module = getDialogModule();
    const actions = module && module.ACTIONS ? module.ACTIONS : null;
    const action = actions && actions[actionName];

    if (typeof action === "function") {
      action({
        dialog: api,
        state,
        main: RPG_ROOT.Main || null,
        target: state.currentTarget || null,
        context: state.currentContext || null,
        edge: typeof EDGE !== "undefined" ? EDGE : null
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Dados dos diálogos
  // ---------------------------------------------------------------------------

  function getCurrentLine() {
    const module = getDialogModule();
    if (!module || !module.DIALOGS) return null;

    const dialog = module.DIALOGS[state.dialogNumber];
    if (!Array.isArray(dialog)) return null;

    return dialog[state.lineIndex] || null;
  }

  function getDialogModule(moduleName = state.moduleName) {
    const dialogs = RPG_ROOT.Dialogs || {};
    return dialogs[moduleName] || null;
  }

  function dialogExists(moduleName, dialogNumber) {
    const module = getDialogModule(moduleName);
    return !!(module && module.DIALOGS && Array.isArray(module.DIALOGS[dialogNumber]));
  }

  function getLineKind(line) {
    return String(line && line[0] || "");
  }

  function getQuestionOptions(line) {
    if (!line || !Array.isArray(line[2])) return [];
    return line[2].slice(1).map((value) => String(value || ""));
  }

  function getDialogInfoFromObject(target, context) {
    const moduleName = readDialogValue(target, context, [
      "dialogModule",
      "dialog_module",
      "moduleName"
    ], state.moduleName || DEFAULT_DIALOG_MODULE);

    const dialogNumber = readDialogValue(target, context, [
      "dialogNumber",
      "dialog_number",
      "dialogId",
      "dialog_id"
    ], DEFAULT_DIALOG_NUMBER);

    return {
      moduleName: String(moduleName || DEFAULT_DIALOG_MODULE),
      dialogNumber: normalizeDialogNumber(dialogNumber, DEFAULT_DIALOG_NUMBER)
    };
  }

  function readDialogValue(target, context, names, fallback) {
    for (let i = 0; i < names.length; i += 1) {
      const value = readObjectVar(target, names[i]);
      if (value !== undefined && value !== null && value !== "") return value;
    }

    for (let i = 0; i < names.length; i += 1) {
      const value = context && context[names[i]];
      if (value !== undefined && value !== null && value !== "") return value;
    }

    return fallback;
  }

  function readObjectVar(target, name) {
    if (!target || !name) return undefined;

    const wanted = String(name).trim().toLowerCase();
    const variableLists = [
      target.vars,
      target.variables,
      target.userData && target.userData.vars,
      target.userData && target.userData.variables,
      target.userData && target.userData.gameObject && target.userData.gameObject.vars
    ];

    for (let i = 0; i < variableLists.length; i += 1) {
      const variables = variableLists[i];
      if (!Array.isArray(variables)) continue;

      const found = variables.find((entry) => (
        entry && String(entry.name || "").trim().toLowerCase() === wanted
      ));

      if (found) return found.value;
    }

    if (target[name] !== undefined) return target[name];
    if (target.userData && target.userData[name] !== undefined) return target.userData[name];
    return undefined;
  }

  function normalizeDialogNumber(value, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0) return Number(fallback) || DEFAULT_DIALOG_NUMBER;
    return Math.floor(number);
  }

  function getProgress(moduleName, fallbackDialogNumber) {
    const key = String(moduleName || DEFAULT_DIALOG_MODULE);
    if (!progressByModule[key]) {
      progressByModule[key] = {
        dialogNumber: normalizeDialogNumber(fallbackDialogNumber, DEFAULT_DIALOG_NUMBER),
        lineIndex: 0
      };
    }

    const progress = progressByModule[key];
    return {
      dialogNumber: normalizeDialogNumber(progress.dialogNumber, fallbackDialogNumber || DEFAULT_DIALOG_NUMBER),
      lineIndex: Math.max(0, Math.floor(Number(progress.lineIndex) || 0))
    };
  }

  function saveProgress() {
    if (!state.moduleName) return;

    progressByModule[state.moduleName] = {
      dialogNumber: normalizeDialogNumber(state.dialogNumber, DEFAULT_DIALOG_NUMBER),
      lineIndex: Math.max(0, Math.floor(Number(state.lineIndex) || 0))
    };
  }

  function isOpeningInputFrame() {
    return nowMs() - state.openedAt < 120;
  }

  function canOpenDialogNow() {
    const main = RPG_ROOT.Main || null;
    if (!main || typeof main.canOpenInterface !== "function") return true;
    if (typeof main.getState === "function" && main.getState() === "START") return true;
    return !!main.canOpenInterface("dialog");
  }

  function setMainState(stateName) {
    const main = RPG_ROOT.Main || null;
    if (!main || typeof main.setState !== "function") return;
    main.setState(stateName);
  }

  function blockOpenUntilInteractReleased() {
    state.waitInteractRelease = isInteractDown();
  }

  function updateInteractReleaseLock() {
    if (state.waitInteractRelease && !isInteractDown()) {
      state.waitInteractRelease = false;
    }
  }

  function isInteractDown() {
    return !!(Input && Input.down && Input.down(INPUT_ACTIONS.CONFIRM));
  }

  // ---------------------------------------------------------------------------
  // Interface
  // ---------------------------------------------------------------------------

  function refresh() {
    const line = getCurrentLine();
    if (!line) return;

    const kind = getLineKind(line);
    const speaker = String(line[1] || "");
    const text = kind === "question"
      ? String((Array.isArray(line[2]) && line[2][0]) || "")
      : String(line[2] || "");

    EDGE.setWidgetText(UI.name, speaker);
    EDGE.setWidgetText(UI.text, typewriter(text, TYPEWRITER_MS_PER_CHAR, TEXT_WRAP_COLS));
    EDGE.setWidgetText(UI.hint, typewriterDone() ? "Confirm / click: advance    Cancel: close" : "Confirm / click: skip");

    if (kind === "question" && typewriterDone()) refreshOptions(getQuestionOptions(line));
    else clearOptions();
  }

  function refreshOptions(options) {
    const optionCount = Math.min(options.length, MAX_OPTIONS);
    const gridHeight = OPTION_GRID_PADDING_Y
      + optionCount * OPTION_ROW_HEIGHT
      + Math.max(0, optionCount - 1) * OPTION_GRID_SPACING_Y;

    EDGE.setWidgetVisible(UI.optionsPanel, true);
    setWidgetValue(UI.optionsPanel, "height", gridHeight);

    for (let i = 0; i < MAX_OPTIONS; i += 1) {
      const optionName = UI.optionPrefix + i;
      const visible = i < optionCount;
      EDGE.setWidgetVisible(optionName, visible);
      EDGE.setWidgetEnabled(optionName, visible);
      if (!visible) continue;

      const marker = i === state.selectedOption ? "> " : "";
      EDGE.setWidgetText(optionName, marker + wrapText(options[i], OPTION_WRAP_COLS));
      EDGE.setWidgetColor(optionName, "backgroundColor", i === state.selectedOption ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0)");
      EDGE.setWidgetColor(optionName, "borderColor", i === state.selectedOption ? "rgba(255,255,255,0.34)" : "rgba(255,255,255,0)");
    }
  }

  function clearOptions() {
    EDGE.setWidgetVisible(UI.optionsPanel, false);

    for (let i = 0; i < MAX_OPTIONS; i += 1) {
      EDGE.setWidgetVisible(UI.optionPrefix + i, false);
    }
  }

  function showInterface() {
    if (EDGE.addInterface) EDGE.addInterface(INTERFACE);
    EDGE.setWidgetVisible(UI.window, true);
    EDGE.setWidgetVisible(UI.namePanel, true);
  }

  function hideInterface() {
    clearOptions();
    EDGE.setWidgetVisible(UI.namePanel, false);
    EDGE.setWidgetVisible(UI.window, false);
    if (EDGE.removeInterface) EDGE.removeInterface(INTERFACE);
  }

  function setWidgetValue(ref, valueType, value) {
    if (EDGE.setWidgetValue) {
      EDGE.setWidgetValue(ref, valueType, value);
    }
  }

  // ---------------------------------------------------------------------------
  // Typewriter e texto
  // ---------------------------------------------------------------------------

  function typewriter(text, msPerChar, cols) {
    const wrapped = wrapText(text, cols);
    const key = wrapped + "|" + msPerChar + "|" + cols;
    const now = nowMs();

    if (state.typewriterKey !== key) {
      state.typewriterKey = key;
      state.typewriterText = wrapped;
      state.typewriterIndex = 0;
      state.typewriterNextAt = now + msPerChar;
    }

    while (state.typewriterIndex < state.typewriterText.length && now >= state.typewriterNextAt) {
      state.typewriterIndex += 1;
      state.typewriterNextAt += msPerChar;
    }

    return state.typewriterText.slice(0, state.typewriterIndex);
  }

  function typewriterDone() {
    return state.typewriterIndex >= state.typewriterText.length;
  }

  function finishTypewriter() {
    state.typewriterIndex = state.typewriterText.length;
  }

  function resetTypewriter() {
    state.typewriterKey = "";
    state.typewriterText = "";
    state.typewriterIndex = 0;
    state.typewriterNextAt = 0;
  }

  function wrapText(text, cols) {
    const result = [];
    const paragraphs = String(text || "").split(/\r?\n/);

    for (let p = 0; p < paragraphs.length; p += 1) {
      const words = paragraphs[p].split(/\s+/).filter(Boolean);
      let line = "";

      if (words.length === 0) {
        result.push("");
        continue;
      }

      for (let i = 0; i < words.length; i += 1) {
        const word = words[i];
        if ((line + " " + word).trim().length > cols && line.length > 0) {
          result.push(line);
          line = word;
        } else {
          line = (line + " " + word).trim();
        }
      }

      if (line.length > 0) result.push(line);
    }

    return result.join("\n");
  }

  // ---------------------------------------------------------------------------
  // Input
  // ---------------------------------------------------------------------------

  function isKeyboardConfirmPressed() {
    return pressedAction(INPUT_ACTIONS.CONFIRM);
  }

  function isBackPressed() {
    return pressedAction(INPUT_ACTIONS.CANCEL);
  }

  function mousePressed() {
    return pressedAction(INPUT_ACTIONS.POINTER_SELECT);
  }

  function pressedAction(actionName) {
    return !!(Input && Input.pressed && Input.pressed(actionName));
  }

  function getHoveredOptionIndex(optionCount) {
    if (typeof document === "undefined" || !document.elementFromPoint) return -1;

    const point = getMouseClientPoint();
    if (!point) return -1;

    let element = document.elementFromPoint(point.x, point.y);
    while (element) {
      const widgetId = String((element.dataset && element.dataset.widgetId) || "");
      if (widgetId.startsWith(UI.optionPrefix)) {
        const index = Number(widgetId.replace(UI.optionPrefix, ""));
        return Number.isFinite(index) && index >= 0 && index < optionCount ? index : -1;
      }

      element = element.parentElement;
    }

    return -1;
  }

  function getMouseClientPoint() {
    const mouse = getMouseState();
    if (!mouse) return null;

    const clientX = Number(mouse.clientX);
    const clientY = Number(mouse.clientY);
    if (Number.isFinite(clientX) && Number.isFinite(clientY)) {
      return { x: clientX, y: clientY };
    }

    const x = Number(mouse.x);
    const y = Number(mouse.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;

    const canvas = getCanvasElement();
    const rect = canvas && canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
    if (!rect) return { x, y };

    return {
      x: rect.left + x,
      y: rect.top + y
    };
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

  // ---------------------------------------------------------------------------
  // Utilitários
  // ---------------------------------------------------------------------------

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

  function wrapIndex(index, length) {
    if (length <= 0) return 0;
    if (index < 0) return length - 1;
    if (index >= length) return 0;
    return index;
  }

  function nowMs() {
    if (typeof performance !== "undefined" && performance.now) return performance.now();
    return Date.now();
  }

  const api = {
    start,
    open,
    openFromObject,
    update,
    onGUIClick,
    gotoDialog,
    goto_dialog: gotoDialog,
    advanceSentence,
    advance_sentence: advanceSentence,
    close,
    close_dialog: close,
    consumeCloseRequested,
    isActive,
    ensureUI,
    state
  };

  return api;
}

if (!RPG_ROOT.DialogCore) {
  RPG_ROOT.DialogCore = createDialogCore();
}

this.DialogCore = RPG_ROOT.DialogCore;
this.openDialog = openDialog;
this.openNpcDialog = openNpcDialog;
this.closeDialog = closeDialog;
