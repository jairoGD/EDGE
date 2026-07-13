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
    dialoguePath = "others/npcTaberneiro.dialogue"
    dialogueSheet = "sheet_inicio"

  O formato antigo tambem continua aceito:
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

function update() {
  if (RPG_ROOT.DialogCore && typeof RPG_ROOT.DialogCore.update === "function") {
    RPG_ROOT.DialogCore.update();
  }
}

function onGUIClick(guiEvent) {
  if (RPG_ROOT.DialogCore && typeof RPG_ROOT.DialogCore.onGUIClick === "function") {
    return RPG_ROOT.DialogCore.onGUIClick(guiEvent);
  }
  return false;
}

/*
  O loader de scripts da logic executa o arquivo dentro de um escopo próprio.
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
    speakerImage: "dialog_speaker_image",
    text: "dialog_text",
    hint: "dialog_hint",
    close: "dialog_close_btn",
    optionsPanel: "dialog_options_panel",
    optionsOverlay: "dialog_options_overlay",
    optionCursor: "dialog_options_cursor",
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
  const DEFAULT_DIALOGUE_PATH = "others/npcTaberneiro.dialogue";
  const DEFAULT_DIALOGUE_SHEET = "";

  const CONFIG = {
    // Enables the letter-by-letter text animation.
    enableTypewriter: true,

    // Allows Confirm/click to skip the current typewriter animation.
    allowSkipTypewriter: false,

    // Typewriter speed in milliseconds per character. Use 0 for instant text.
    typewriterMsPerChar: 20,

    // Hint shown while the current text is still being typed.
    hintTextWhenTyping: "",

    // Hint shown after the current text is fully visible.
    hintTextWhenReady: "➤",

    // Enables speaker portraits and text offset when no portrait is set.
    enableSpeakerImage: true,

    // X offset added to the dialogue text when no speaker image is set.
    speakerImageOffsetX: -100
  };

  const TEXT_WRAP_COLS = 70;
  const OPTION_WRAP_COLS = 28;
  const MAX_OPTIONS = 4;
  const OPTION_ROW_HEIGHT = 38;
  const OPTION_GRID_PADDING_Y = 20;
  const OPTION_GRID_SPACING_Y = 6;

  // Estado interno do diálogo atual.
  const state = {
    active: false,
    mode: "legacy",
    moduleName: DEFAULT_DIALOG_MODULE,
    dialogNumber: DEFAULT_DIALOG_NUMBER,
    dialoguePath: "",
    sheetId: "",
    commandStack: [],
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
    waitInteractRelease: false,
    waitInteractReleaseStartedAt: 0,
    pendingOpenKey: "",
    textMissingImageOffsetApplied: false,
    textMissingImageOffsetX: 0,
    executedCommandKeys: {}
  };

  const progressByModule = {};
  const progressByAsset = {};
  const dialogueAssetCache = {};
  const dialogueAssetLoads = {};
  const functionScriptCache = {};

  installPointerSelectListeners();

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
    state.mode = "legacy";
    state.moduleName = safeModuleName;
    state.dialogNumber = safeDialogNumber;
    state.dialoguePath = "";
    state.sheetId = "";
    state.commandStack = [];
    state.lineIndex = progress.lineIndex;
    state.openedAt = nowMs();
    state.selectedOption = 0;
    state.closeRequested = false;
    state.executedCommandKeys = {};
    resetTypewriter();

    showInterface();
    refresh();
    playTemplateSE("dialogSE");
    return true;
  }

  function startAsset(dialoguePath, sheetId) {
    const safePath = normalizeAssetPath(dialoguePath || DEFAULT_DIALOGUE_PATH);
    const asset = getDialogueAsset(safePath);
    if (!asset) return false;

    const progress = getAssetProgress(safePath, sheetId || asset.initialSheet || DEFAULT_DIALOGUE_SHEET);
    const safeSheetId = findSheetId(asset, progress.sheetId);
    const sheet = getDialogueSheet(asset, safeSheetId);
    if (!sheet) {
      console.warn(`[RPG Dialog] Sheet nao encontrada em ${safePath}: ${safeSheetId}`);
      return false;
    }

    state.active = true;
    state.mode = "asset";
    state.dialoguePath = safePath;
    state.sheetId = sheet.id;
    state.moduleName = safePath;
    state.dialogNumber = 1;
    state.commandStack = [{ sheetId: sheet.id, commands: sheet.commands || [], index: 0 }];
    state.lineIndex = 0;
    state.openedAt = nowMs();
    state.selectedOption = 0;
    state.closeRequested = false;
    state.pendingOpenKey = "";
    state.executedCommandKeys = {};
    saveAssetProgress();
    resetTypewriter();

    showInterface();
    refresh();
    playTemplateSE("dialogSE");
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

  function openAsset(dialoguePath, sheetId) {
    if (state.active) return true;

    updateInteractReleaseLock();
    if (state.waitInteractRelease) return false;
    if (!canOpenDialogNow()) return false;

    const safePath = normalizeAssetPath(dialoguePath || DEFAULT_DIALOGUE_PATH);
    const openKey = `${safePath}#${String(sheetId || "")}`;

    if (getDialogueAsset(safePath)) {
      if (!startAsset(safePath, sheetId)) return false;
      setMainState("DIALOG");
      return true;
    }

    if (state.pendingOpenKey === openKey) return true;
    state.pendingOpenKey = openKey;

    loadDialogueAsset(safePath).then((asset) => {
      if (state.active || state.pendingOpenKey !== openKey || !asset) return;
      if (!canOpenDialogNow()) {
        state.pendingOpenKey = "";
        return;
      }
      if (startAsset(safePath, sheetId)) setMainState("DIALOG");
    }).catch((error) => {
      console.warn(`[RPG Dialog] Falha ao carregar ${safePath}:`, error);
      state.pendingOpenKey = "";
    });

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
    if (dialogInfo.dialoguePath) {
      return openAsset(dialogInfo.dialoguePath, dialogInfo.sheetId);
    }

    return open(dialogInfo.moduleName, dialogInfo.dialogNumber);
  }

  function gotoDialog(dialogNumber) {
    if (state.mode === "asset") {
      return gotoSheet(dialogNumber);
    }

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

  function gotoSheet(sheetId) {
    const asset = getDialogueAsset(state.dialoguePath);
    const safeSheetId = findSheetId(asset, sheetId);
    const sheet = getDialogueSheet(asset, safeSheetId);
    if (!sheet) return false;

    state.sheetId = sheet.id;
    state.commandStack = [{ sheetId: sheet.id, commands: sheet.commands || [], index: 0 }];
    state.lineIndex = 0;
    state.selectedOption = 0;
    state.executedCommandKeys = {};
    saveAssetProgress();
    resetTypewriter();
    refresh();
    return true;
  }

  function advanceSentence() {
    if (state.mode === "asset") advanceAssetCommand();
    else state.lineIndex += 1;

    state.selectedOption = 0;
    saveProgress();
    resetTypewriter();
    refresh();
  }

  function close() {
    if (!state.active) return;

    if (state.mode === "legacy") {
      state.lineIndex = 0;
      saveProgress();
    } else if (state.mode === "asset") {
      saveAssetProgress();
    }

    state.active = false;
    state.closeRequested = true;
    state.pendingOpenKey = "";
    state.commandStack = [];
    state.executedCommandKeys = {};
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
    updateInteractReleaseLock();

    if (!state.active) return;

    const line = getCurrentLine();
    if (!line) {
      close();
      return;
    }

    if (getLineKind(line) === "changeDialog") {
      gotoDialog(line[1]);
      return;
    }

    if (getLineKind(line) === "setSheet") {
      if (!gotoSheet(line[1])) advanceSentence();
      return;
    }

    if (getLineKind(line) === "message") {
      sendDialogueMessage(line[1], line[2]);
      advanceSentence();
      return;
    }

    if (getLineKind(line) === "function") {
      const result = runDialogueFunction(line[1], line[2], line[3]);
      if (result === "pending") return;
      if (!state.active) return;
      advanceSentence();
      return;
    }

    refresh();

    if (isBackPressed()) {
      markCancelInputHandled();
      close();
      return;
    }

    if (getLineKind(line) === "question") {
      updateQuestion(line);
      return;
    }

    if (isKeyboardConfirmPressed()) {
      playTemplateSE("dialogAdvanceSE");
      advanceCurrentTextLine(line);
    }
  }

  function onGUIClick(guiEvent) {
    if (!state.active || !guiEvent) return false;

    const logicName = getGUIEventName(guiEvent);

    if (logicName === UI.close) {
      playTemplateSE("confirmSE");
      close();
      return true;
    }

    if (logicName === UI.window || logicName === UI.text || logicName === UI.hint) {
      playTemplateSE("dialogAdvanceSE");
      advanceFromPointer();
      return true;
    }

    if (!logicName.startsWith(UI.optionPrefix)) return false;

    const index = Number(logicName.replace(UI.optionPrefix, ""));
    if (!Number.isFinite(index)) return false;

    const line = getCurrentLine();
    if (!line || getLineKind(line) !== "question") return true;

    if (!typewriterDone()) {
      trySkipTypewriter();
      return true;
    }

    const changed = index !== state.selectedOption;
    state.selectedOption = index;
    if (changed) playSelectSE();
    playTemplateSE("confirmSE");
    refreshOptions(getQuestionOptions(line));
    chooseOption(index);
    return true;
  }

  function advanceCurrentTextLine(line) {
    if (isOpeningInputFrame()) return;

    if (!typewriterDone()) {
      trySkipTypewriter();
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

    updateSelectionFromKeyboard(options.length);

    if (isKeyboardConfirmPressed()) {
      playTemplateSE("confirmSE");
      chooseOption(state.selectedOption);
    }
  }

  function updateSelectionFromKeyboard(optionCount) {
    if (pressedAction(INPUT_ACTIONS.UP)) {
      state.selectedOption = wrapIndex(state.selectedOption - 1, optionCount);
      playSelectSE();
      refreshOptions(getQuestionOptions(getCurrentLine()));
    }

    if (pressedAction(INPUT_ACTIONS.DOWN)) {
      state.selectedOption = wrapIndex(state.selectedOption + 1, optionCount);
      playSelectSE();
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
    if (state.mode === "asset") chooseAssetOption(line, index);
    else runAction(actions[index]);
    clearOptions();
  }

  function chooseAssetOption(line, index) {
    const choice = line && line[4] && line[4].choices ? line[4].choices[index] : null;
    advanceAssetCommand();
    if (choice && Array.isArray(choice.commands) && choice.commands.length > 0) {
      state.commandStack.push({
        sheetId: state.sheetId,
        commands: choice.commands,
        index: 0
      });
    }
    state.selectedOption = 0;
    resetTypewriter();
    refresh();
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
        edge: typeof logic !== "undefined" ? logic : null
      });
    }
  }

  function runDialogueFunction(scriptPath, functionName, command) {
    const safeFunctionName = String(functionName || "").trim();
    if (!safeFunctionName) return true;

    const commandKey = getAssetCommandKey(command || getCurrentAssetFrame());
    if (state.executedCommandKeys[commandKey]) return true;

    const safeScriptPath = normalizeAssetPath(scriptPath || "");
    const target = state.currentTarget || null;
    const context = {
      dialog: api,
      state,
      main: RPG_ROOT.Main || null,
      target,
      context: state.currentContext || null,
      edge: typeof logic !== "undefined" ? logic : null,
      command: command || null
    };

    if (!safeScriptPath) {
      const globalAction = resolveGlobalFunction(safeFunctionName);
      if (typeof globalAction === "function") {
        globalAction(target, context);
        state.executedCommandKeys[commandKey] = true;
      }
      return true;
    }

    const entry = getFunctionScriptEntry(safeScriptPath, target);
    if (!entry || entry.pending) return "pending";

    const callable = entry.script
      && entry.script._scope
      && typeof entry.script._scope[safeFunctionName] === "function"
      ? entry.script._scope[safeFunctionName]
      : null;

    if (!callable) {
      console.warn(`[RPG Dialog] Funcao nao encontrada: ${safeFunctionName} em ${safeScriptPath}`);
      state.executedCommandKeys[commandKey] = true;
      return true;
    }

    try {
      callable.call(target, target, context);
    } catch (error) {
      console.error(`[RPG Dialog] Erro em ${safeScriptPath}.${safeFunctionName}:`, error);
    }

    state.executedCommandKeys[commandKey] = true;
    return true;
  }

  function getFunctionScriptEntry(scriptPath, target) {
    const safePath = normalizeAssetPath(scriptPath);
    const edgeApi = typeof logic !== "undefined" ? logic : null;
    if (!safePath || !edgeApi || !edgeApi.engine) return null;

    const targetId = String((target && (target.uuid || target.name)) || "global");
    const cacheKey = `${safePath}#${targetId}`;
    const cached = functionScriptCache[cacheKey];
    if (cached) return cached;

    const entry = {
      pending: true,
      script: null
    };
    functionScriptCache[cacheKey] = entry;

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
        _dialogueCallable: true
      };

      if (typeof edgeApi.engine._createProjectScriptCall === "function") {
        runtimeScript._callBridge = edgeApi.engine._createProjectScriptCall(target, runtimeScript);
      }

      if (typeof edgeApi.engine.runScriptSource === "function") {
        runtimeScript.instance = edgeApi.engine.runScriptSource(target, runtimeScript, asset.data, {
          call: runtimeScript._callBridge || (() => {})
        });
      }

      entry.script = runtimeScript;
      entry.pending = false;
    }).catch((error) => {
      entry.pending = false;
      console.warn(`[RPG Dialog] Falha ao carregar script de funcao ${safePath}:`, error);
    });

    return entry;
  }

  function getAssetCommandKey(command) {
    const frame = getCurrentAssetFrame();
    const index = frame ? frame.index : state.lineIndex;
    const type = command && command.type ? command.type : "command";
    return `${state.dialoguePath}|${state.sheetId}|${state.commandStack.length}|${index}|${type}`;
  }

  function resolveGlobalFunction(functionName) {
    if (!functionName) return null;
    if (RPG_ROOT.DialogActions && typeof RPG_ROOT.DialogActions[functionName] === "function") {
      return RPG_ROOT.DialogActions[functionName];
    }
    if (typeof globalThis !== "undefined" && typeof globalThis[functionName] === "function") {
      return globalThis[functionName];
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Dados dos diálogos
  // ---------------------------------------------------------------------------

  function getCurrentLine() {
    if (state.mode === "asset") return getCurrentAssetLine();

    const module = getDialogModule();
    if (!module || !module.DIALOGS) return null;

    const dialog = module.DIALOGS[state.dialogNumber];
    if (!Array.isArray(dialog)) return null;

    return dialog[state.lineIndex] || null;
  }

  function getCurrentAssetLine() {
    normalizeAssetStack();
    const frame = getCurrentAssetFrame();
    if (!frame) return null;

    const command = frame.commands[frame.index];
    if (!command) return null;

    if (command.type === "choice") {
      const choices = Array.isArray(command.choices) ? command.choices : [];
      return [
        "question",
        String(command.speaker || ""),
        [String(command.prompt || "")].concat(choices.map((choice, index) => (
          String(choice && choice.label ? choice.label : `Option ${index + 1}`)
        ))),
        [],
        command
      ];
    }

    if (command.type === "function") {
      return ["function", String(command.script || ""), String(command.functionName || ""), command];
    }

    if (command.type === "setSheet") {
      return ["setSheet", String(command.sheet || "")];
    }

    if (command.type === "message") {
      return ["message", String(command.message || command.messageName || ""), String(command.content || ""), command];
    }

    return [
      "text",
      String(command.speaker || ""),
      String(command.text || ""),
      null,
      command
    ];
  }

  function getCurrentAssetFrame() {
    return state.commandStack[state.commandStack.length - 1] || null;
  }

  function normalizeAssetStack() {
    while (state.commandStack.length > 0) {
      const frame = getCurrentAssetFrame();
      const commands = Array.isArray(frame && frame.commands) ? frame.commands : [];
      if (frame.index < commands.length) return;
      state.commandStack.pop();
    }
  }

  function advanceAssetCommand() {
    const frame = getCurrentAssetFrame();
    if (frame) frame.index += 1;
    state.lineIndex += 1;
    normalizeAssetStack();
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
    const dialoguePath = readDialogValue(target, context, [
      "dialoguePath",
      "dialogue_path",
      "dialogueFile",
      "dialogue_file",
      "dialogueAsset",
      "dialogue_asset"
    ], "");

    const sheetId = readDialogValue(target, context, [
      "dialogueSheet",
      "dialogue_sheet",
      "sheetId",
      "sheet_id",
      "initialSheet",
      "initial_sheet"
    ], DEFAULT_DIALOGUE_SHEET);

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
      dialoguePath: String(dialoguePath || ""),
      sheetId: String(sheetId || DEFAULT_DIALOGUE_SHEET),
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
    if (state.mode !== "legacy") return;

    progressByModule[state.moduleName] = {
      dialogNumber: normalizeDialogNumber(state.dialogNumber, DEFAULT_DIALOG_NUMBER),
      lineIndex: Math.max(0, Math.floor(Number(state.lineIndex) || 0))
    };
  }

  function getAssetProgress(dialoguePath, fallbackSheetId) {
    const key = getAssetProgressKey(dialoguePath);
    if (!progressByAsset[key]) {
      progressByAsset[key] = {
        sheetId: String(fallbackSheetId || DEFAULT_DIALOGUE_SHEET)
      };
    }

    return {
      sheetId: String(progressByAsset[key].sheetId || fallbackSheetId || DEFAULT_DIALOGUE_SHEET)
    };
  }

  function saveAssetProgress() {
    if (state.mode !== "asset" || !state.dialoguePath || !state.sheetId) return;

    progressByAsset[getAssetProgressKey(state.dialoguePath)] = {
      sheetId: String(state.sheetId || "")
    };
  }

  function getAssetProgressKey(dialoguePath) {
    const target = state.currentTarget || null;
    const targetId = String((target && (target.uuid || target.name)) || "global");
    return `${normalizeAssetPath(dialoguePath)}#${targetId}`;
  }

  function normalizeAssetPath(path) {
    return String(path || "")
      .replace(/\\/g, "/")
      .replace(/^\.?\//, "")
      .trim();
  }

  function getDialogueAsset(path) {
    return dialogueAssetCache[normalizeAssetPath(path)] || null;
  }

  function loadDialogueAsset(path) {
    const safePath = normalizeAssetPath(path);
    if (!safePath) return Promise.resolve(null);
    if (dialogueAssetCache[safePath]) return Promise.resolve(dialogueAssetCache[safePath]);
    if (dialogueAssetLoads[safePath]) return dialogueAssetLoads[safePath];

    const absolutePath = resolveProjectPath(safePath);
    dialogueAssetLoads[safePath] = fetchTextFile(absolutePath).then((text) => {
      const parsed = JSON.parse(text || "{}");
      const normalized = normalizeDialogueAsset(parsed);
      dialogueAssetCache[safePath] = normalized;
      return normalized;
    }).finally(() => {
      delete dialogueAssetLoads[safePath];
    });

    return dialogueAssetLoads[safePath];
  }

  function normalizeDialogueAsset(raw) {
    const data = raw && typeof raw === "object" ? raw : {};
    const sheets = Array.isArray(data.sheets) ? data.sheets : [];
    const normalizedSheets = sheets.map((sheet, index) => ({
      id: String(sheet && sheet.id ? sheet.id : `sheet_${index + 1}`),
      name: String(sheet && sheet.name ? sheet.name : `Sheet ${index + 1}`),
      commands: normalizeDialogueCommands(sheet && sheet.commands)
    }));

    if (normalizedSheets.length === 0) {
      normalizedSheets.push({ id: "sheet_1", name: "Sheet 1", commands: [] });
    }

    const initialSheet = String(data.initialSheet || normalizedSheets[0].id);
    return {
      version: Number(data.version) || 1,
      format: String(data.format || "EDGE_DIALOGUE"),
      initialSheet,
      sheets: normalizedSheets
    };
  }

  function normalizeDialogueCommands(commands) {
    if (!Array.isArray(commands)) return [];

    return commands.map((command) => {
      if (!command || typeof command !== "object") {
        return { type: "text", speaker: "", text: "" };
      }

      if (command.type === "choice") {
        return {
          type: "choice",
          speaker: String(command.speaker || command.name || ""),
          image: normalizeAssetPath(command.image || command.texture || command.portrait || ""),
          prompt: String(command.prompt || ""),
          choices: Array.isArray(command.choices) ? command.choices.map((choice, index) => ({
            label: String(choice && choice.label ? choice.label : `Option ${index + 1}`),
            commands: normalizeDialogueCommands(choice && choice.commands)
          })) : []
        };
      }

      if (command.type === "function") {
        return {
          type: "function",
          script: normalizeAssetPath(command.script || ""),
          functionName: String(command.functionName || command.function || "")
        };
      }

      if (command.type === "setSheet") {
        return { type: "setSheet", sheet: String(command.sheet || command.sheetId || "") };
      }

      if (command.type === "message") {
        return {
          type: "message",
          message: String(command.message || command.messageName || command.name || ""),
          content: String(command.content || command.value || "")
        };
      }

      return {
        type: "text",
        speaker: String(command.speaker || command.name || ""),
        image: normalizeAssetPath(command.image || command.texture || command.portrait || ""),
        text: String(command.text || "")
      };
    });
  }

  function findSheetId(asset, wantedSheetId) {
    if (!asset || !Array.isArray(asset.sheets)) return "";
    const wanted = String(wantedSheetId || asset.initialSheet || "").trim();
    if (asset.sheets.some((sheet) => sheet.id === wanted)) return wanted;

    const byName = asset.sheets.find((sheet) => (
      String(sheet.name || "").trim().toLowerCase() === wanted.toLowerCase()
    ));
    return byName ? byName.id : (asset.sheets[0] && asset.sheets[0].id) || "";
  }

  function getDialogueSheet(asset, sheetId) {
    if (!asset || !Array.isArray(asset.sheets)) return null;
    const safeSheetId = String(sheetId || asset.initialSheet || "");
    return asset.sheets.find((sheet) => sheet.id === safeSheetId) || asset.sheets[0] || null;
  }

  function resolveProjectPath(path) {
    const normalized = normalizeAssetPath(path);
    if (/^[a-zA-Z]:\//.test(normalized) || normalized.startsWith("//")) return normalized;
    const edgeApi = typeof logic !== "undefined" ? logic : null;
    if (edgeApi && edgeApi.engine && typeof edgeApi.engine.absolutizePath === "function") {
      return edgeApi.engine.absolutizePath(normalized);
    }
    if (typeof window !== "undefined" && window.engineRef && typeof window.engineRef.absolutizePath === "function") {
      return window.engineRef.absolutizePath(normalized);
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

  function playSelectSE() {
    playTemplateSE("selectSE");
  }

  function playTemplateSE(configKey, content = null) {
    const main = RPG_ROOT.Main || null;
    if (main && typeof main.playSE === "function") return main.playSE(configKey, content);
    return false;
  }

  function sendDialogueMessage(messageName, content = "") {
    const safeMessage = String(messageName || "").trim();
    if (!safeMessage) return false;

    const payload = parseDialogueMessageContent(content);
    try {
      if (typeof logic !== "undefined" && logic.System && typeof logic.System.sendMessage === "function") {
        logic.System.sendMessage(safeMessage, undefined, payload);
        return true;
      }

      if (typeof logic !== "undefined" && typeof logic.sendMessage === "function") {
        logic.sendMessage(safeMessage, undefined, payload);
        return true;
      }
    } catch (error) {
      console.warn("[dialogCore] Failed to send dialogue message:", safeMessage, error);
    }

    return false;
  }

  function parseDialogueMessageContent(content) {
    if (content === undefined || content === null) return "";
    if (typeof content !== "string") return content;

    const text = content.trim();
    if (!text) return "";

    const first = text[0];
    const looksLikeJson = first === "{" || first === "[" || first === "\""
      || first === "-" || (first >= "0" && first <= "9")
      || text === "true" || text === "false" || text === "null";

    if (!looksLikeJson) return content;

    try {
      return JSON.parse(text);
    } catch (_error) {
      return content;
    }
  }

  function blockOpenUntilInteractReleased() {
    state.waitInteractRelease = isInteractDown();
    state.waitInteractReleaseStartedAt = state.waitInteractRelease ? nowMs() : 0;
  }

  function updateInteractReleaseLock() {
    if (!state.waitInteractRelease) return;

    const released = !isInteractDown();
    const timedOut = state.waitInteractReleaseStartedAt > 0
      && nowMs() - state.waitInteractReleaseStartedAt > 500;

    if (!released && !timedOut) return;

    state.waitInteractRelease = false;
    state.waitInteractReleaseStartedAt = 0;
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
    const speaker = String(line[1] || "").trim();
    const text = kind === "question"
      ? String((Array.isArray(line[2]) && line[2][0]) || "")
      : String(line[2] || "");

    logic.setWidgetText(UI.name, speaker);
    logic.setWidgetVisible(UI.namePanel, speaker.length > 0);
    const imagePath = getLineImagePath(line);
    refreshSpeakerImage(imagePath);
    logic.setWidgetText(UI.text, typewriter(text, CONFIG.typewriterMsPerChar, TEXT_WRAP_COLS));
    logic.setWidgetText(UI.hint, getHintText());
    refreshDialogTextPosition(imagePath.length === 0);

    if (kind === "question" && typewriterDone()) refreshOptions(getQuestionOptions(line));
    else clearOptions();
  }

  function refreshSpeakerImage(imagePath) {
    if (!widgetExists(UI.speakerImage)) return;

    const hasImage = imagePath.length > 0;

    if (!hasImage) {
      logic.setWidgetVisible(UI.speakerImage, false);
      return;
    }

    if (logic.setSpriteWidgetTexture) {
      logic.setSpriteWidgetTexture(UI.speakerImage, imagePath);
    }
    logic.setWidgetVisible(UI.speakerImage, true);
  }

  function getLineImagePath(line) {
    if (!Array.isArray(line)) return "";

    const meta = line[4];
    const direct = line[5];
    const value = (
      direct
      || (typeof meta === "string" ? meta : "")
      || (meta && (meta.image || meta.texture || meta.portrait))
      || ""
    );

    return normalizeAssetPath(value);
  }

  function refreshDialogTextPosition(shouldApplyMissingImageOffset) {
    if (!widgetExists(UI.text)) return;

    const currentX = getWidgetPositionX(UI.text);
    if (!Number.isFinite(currentX)) return;

    const previousOffset = state.textMissingImageOffsetApplied
      ? Number(state.textMissingImageOffsetX) || 0
      : 0;
    const baseX = currentX - previousOffset;
    const nextOffset = CONFIG.enableSpeakerImage && shouldApplyMissingImageOffset
      ? Number(CONFIG.speakerImageOffsetX) || 0
      : 0;

    setWidgetValue(UI.text, "position x", baseX + nextOffset);
    state.textMissingImageOffsetApplied = nextOffset !== 0;
    state.textMissingImageOffsetX = nextOffset;
  }

  function getWidgetPositionX(ref) {
    if (logic.getWidgetValue) {
      const value = Number(logic.getWidgetValue(ref, "position x"));
      if (Number.isFinite(value)) return value;
    }

    if (logic.getWidget) {
      const widget = logic.getWidget(ref);
      const value = Number(widget && widget.x);
      if (Number.isFinite(value)) return value;
    }

    const rect = logic.getWidgetRect ? logic.getWidgetRect(ref) : null;
    const rectX = Number(rect && rect.x);
    return Number.isFinite(rectX) ? rectX : Number.NaN;
  }

  function widgetExists(ref) {
    if (!ref) return false;
    if (logic.getWidget) return !!logic.getWidget(ref);
    return true;
  }

  function refreshOptions(options) {
    const optionCount = Math.min(options.length, MAX_OPTIONS);
    const gridHeight = OPTION_GRID_PADDING_Y
      + optionCount * OPTION_ROW_HEIGHT
      + Math.max(0, optionCount - 1) * OPTION_GRID_SPACING_Y;

    logic.setWidgetVisible(UI.optionsPanel, true);
    logic.setWidgetVisible(UI.optionsOverlay, true);
    setWidgetValue(UI.optionsPanel, "height", gridHeight);
    setWidgetValue(UI.optionsOverlay, "height", gridHeight);

    for (let i = 0; i < MAX_OPTIONS; i += 1) {
      const optionName = UI.optionPrefix + i;
      const visible = i < optionCount;
      logic.setWidgetVisible(optionName, visible);
      logic.setWidgetEnabled(optionName, visible);
      if (!visible) continue;

      logic.setWidgetText(optionName, wrapText(options[i], OPTION_WRAP_COLS));
      logic.setWidgetColor(optionName, "backgroundColor", "rgba(255,255,255,0)");
      logic.setWidgetColor(optionName, "borderColor", "rgba(255,255,255,0)");
    }

    refreshOptionCursor(optionCount);
  }

  function clearOptions() {
    logic.setWidgetVisible(UI.optionsPanel, false);
    logic.setWidgetVisible(UI.optionsOverlay, false);
    logic.setWidgetVisible(UI.optionCursor, false);

    for (let i = 0; i < MAX_OPTIONS; i += 1) {
      logic.setWidgetVisible(UI.optionPrefix + i, false);
    }
  }

  function refreshOptionCursor(optionCount) {
    const safeCount = Math.min(Math.max(0, Number(optionCount) || 0), MAX_OPTIONS);
    const safeIndex = wrapIndex(state.selectedOption, safeCount);
    const visible = !!(state.active && safeCount > 0 && typewriterDone());

    logic.setWidgetVisible(UI.optionCursor, visible);
    if (!visible || !logic.applyDataToWidget) return;

    const rect = getOptionRect(safeIndex);
    if (!isValidRect(rect)) {
      logic.setWidgetVisible(UI.optionCursor, false);
      return;
    }

    const cursorWidth = Math.max(1, Number(rect.width) || 1);
    const cursorHeight = Math.max(1, Number(rect.height) || 1);
    const parentRect = logic.getWidgetRect ? logic.getWidgetRect(UI.optionsOverlay) : null;
    const parentWidth = Math.max(1, Number(parentRect && parentRect.width) || 1);
    const parentHeight = Math.max(1, Number(parentRect && parentRect.height) || 1);
    const x = Number(rect.x) + cursorWidth / 2 - parentWidth / 2;
    const y = Number(rect.y) + cursorHeight / 2 - parentHeight / 2;

    logic.applyDataToWidget(UI.optionCursor, {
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

  function getOptionRect(index) {
    if (logic.getGridLayoutChildRect) {
      const rect = logic.getGridLayoutChildRect(UI.optionsPanel, index, UI.optionsPanel);
      if (isValidRect(rect)) return rect;
    }

    if (logic.getWidgetChildRect) {
      const rect = logic.getWidgetChildRect(UI.optionsPanel, UI.optionPrefix + index, UI.optionsPanel);
      if (isValidRect(rect)) return rect;
    }

    if (logic.getWidgetRect) {
      const rect = logic.getWidgetRect(UI.optionPrefix + index);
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

  function showInterface() {
    restoreDialogTextPosition();
    if (logic.addInterface) logic.addInterface(INTERFACE);
    logic.setWidgetVisible(UI.window, true);
    logic.setWidgetVisible(UI.namePanel, false);
    if (widgetExists(UI.speakerImage)) logic.setWidgetVisible(UI.speakerImage, false);
  }

  function hideInterface() {
    clearOptions();
    restoreDialogTextPosition();
    if (widgetExists(UI.speakerImage)) logic.setWidgetVisible(UI.speakerImage, false);
    logic.setWidgetVisible(UI.namePanel, false);
    logic.setWidgetVisible(UI.window, false);
    if (logic.removeInterface) logic.removeInterface(INTERFACE);
  }

  function restoreDialogTextPosition() {
    if (!widgetExists(UI.text)) return;
    if (state.textMissingImageOffsetApplied) {
      const currentX = getWidgetPositionX(UI.text);
      const offset = Number(state.textMissingImageOffsetX) || 0;
      if (Number.isFinite(currentX)) setWidgetValue(UI.text, "position x", currentX - offset);
    }
    state.textMissingImageOffsetApplied = false;
    state.textMissingImageOffsetX = 0;
  }

  function setWidgetValue(ref, valueType, value) {
    if (logic.setWidgetValue) {
      logic.setWidgetValue(ref, valueType, value);
    }
  }

  // ---------------------------------------------------------------------------
  // Typewriter e texto
  // ---------------------------------------------------------------------------

  function typewriter(text, msPerChar, cols) {
    const wrapped = wrapText(text, cols);
    const safeMsPerChar = getTypewriterMsPerChar(msPerChar);
    const instant = !CONFIG.enableTypewriter || safeMsPerChar <= 0;
    const key = wrapped + "|" + safeMsPerChar + "|" + cols + "|" + (CONFIG.enableTypewriter ? "type" : "instant");
    const now = nowMs();

    if (state.typewriterKey !== key) {
      state.typewriterKey = key;
      state.typewriterText = wrapped;
      state.typewriterIndex = instant ? wrapped.length : 0;
      state.typewriterNextAt = instant ? now : now + safeMsPerChar;
    }

    if (instant) {
      state.typewriterIndex = state.typewriterText.length;
      return state.typewriterText;
    }

    while (state.typewriterIndex < state.typewriterText.length && now >= state.typewriterNextAt) {
      state.typewriterIndex += 1;
      state.typewriterNextAt += safeMsPerChar;
    }

    return state.typewriterText.slice(0, state.typewriterIndex);
  }

  function typewriterDone() {
    return state.typewriterIndex >= state.typewriterText.length;
  }

  function finishTypewriter() {
    state.typewriterIndex = state.typewriterText.length;
  }

  function trySkipTypewriter() {
    if (!CONFIG.allowSkipTypewriter) return false;
    finishTypewriter();
    refresh();
    return true;
  }

  function getTypewriterMsPerChar(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return 0;
    return Math.max(0, numeric);
  }

  function getHintText() {
    if (typewriterDone()) return String(CONFIG.hintTextWhenReady || "");
    if (CONFIG.allowSkipTypewriter) return String(CONFIG.hintTextWhenTyping || "");
    return String(CONFIG.hintTextWhenTypingLocked || CONFIG.hintTextWhenTyping || "");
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
    return pressedCancelAction();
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

  function installPointerSelectListeners() {
    const eventTarget = typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : null);
    if (!eventTarget || !eventTarget.addEventListener) return;

    const previous = eventTarget.__RPGDialogPointerListeners;
    if (previous) {
      if (previous.down) eventTarget.removeEventListener.call(eventTarget, "pointerdown", previous.down, true);
      if (previous.move) eventTarget.removeEventListener.call(eventTarget, "pointermove", previous.move, true);
      if (previous.mouseMove) eventTarget.removeEventListener.call(eventTarget, "mousemove", previous.mouseMove, true);
      eventTarget.__RPGDialogPointerListeners = null;
    }
    if (eventTarget.__RPGDialogPointerSelectListener) {
      eventTarget.removeEventListener.call(eventTarget, "pointerdown", eventTarget.__RPGDialogPointerSelectListener, true);
      eventTarget.__RPGDialogPointerSelectListener = null;
    }

    const moveHandler = (event) => {
      if (!state.active || !event) return;
      const line = getCurrentLine();
      if (!line || getLineKind(line) !== "question" || !typewriterDone()) return;

      const options = getQuestionOptions(line);
      const point = getPointerClientPoint(event);
      const hoveredOption = getHoveredOptionIndexFromClientPoint(point.x, point.y, options.length);
      if (hoveredOption < 0 || hoveredOption === state.selectedOption) return;

      state.selectedOption = hoveredOption;
      playSelectSE();
      refreshOptions(options);
    };

    const downHandler = (event) => {
      if (!state.active || !event || event.button !== 0) return;

      const point = getPointerClientPoint(event);
      const logicName = getWidgetNameAtClientPoint(point.x, point.y);
      if (!logicName) return;

      const handled = onGUIClick({
        logicName,
        widgetId: logicName,
        action: logicName,
        widget: {
          id: logicName,
          logicName,
          action: logicName
        }
      });
      if (!handled) return;

      event.preventDefault();
      event.stopPropagation();
    };

    eventTarget.__RPGDialogPointerListeners = { down: downHandler, move: moveHandler, mouseMove: moveHandler };
    eventTarget.addEventListener.call(eventTarget, "pointermove", moveHandler, true);
    eventTarget.addEventListener.call(eventTarget, "mousemove", moveHandler, true);
    eventTarget.addEventListener.call(eventTarget, "pointerdown", downHandler, true);
  }

  function getHoveredOptionIndexFromClientPoint(clientX, clientY, optionCount) {
    const logicName = getWidgetNameAtClientPoint(clientX, clientY);
    if (!logicName.startsWith(UI.optionPrefix)) return -1;
    const index = Number(logicName.replace(UI.optionPrefix, ""));
    return Number.isFinite(index) && index >= 0 && index < optionCount ? index : -1;
  }

  function getPointerClientPoint(event) {
    const manager = getGUIManager();
    if (manager && typeof manager.getEventClientPoint === "function") {
      const point = manager.getEventClientPoint(event);
      if (isValidPoint(point)) return point;
    }

    const eventX = Number(event && event.clientX);
    const eventY = Number(event && event.clientY);
    if (Number.isFinite(eventX) && Number.isFinite(eventY)) {
      return { x: eventX, y: eventY };
    }

    return getEngineCursorClientPoint();
  }

  function getEngineCursorClientPoint() {
    const manager = getGUIManager();
    if (manager && typeof manager.getLockedCursorClientPoint === "function") {
      const point = manager.getLockedCursorClientPoint();
      if (isValidPoint(point)) return point;
    }

    const mouse = logic && logic.getMousePosition ? logic.getMousePosition() : null;
    const runtimeRect = manager && typeof manager.getRuntimeContainerRect === "function"
      ? manager.getRuntimeContainerRect()
      : null;
    const x = Number(mouse && mouse.x) + Number((runtimeRect && runtimeRect.left) || 0);
    const y = Number(mouse && mouse.y) + Number((runtimeRect && runtimeRect.top) || 0);
    return {
      x: Number.isFinite(x) ? x : 0,
      y: Number.isFinite(y) ? y : 0
    };
  }

  function getGUIManager() {
    return (logic && logic.engine && logic.engine.guiManager)
      || (globalThis.logic && globalThis.logic.engine && globalThis.logic.engine.guiManager)
      || null;
  }

  function isValidPoint(point) {
    return !!(
      point
      && Number.isFinite(Number(point.x))
      && Number.isFinite(Number(point.y))
    );
  }

  function getWidgetNameAtClientPoint(clientX, clientY) {
    if (typeof document === "undefined") return "";

    const x = Number(clientX);
    const y = Number(clientY);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return "";

    const elements = typeof document.elementsFromPoint === "function"
      ? document.elementsFromPoint(x, y)
      : (typeof document.elementFromPoint === "function" ? [document.elementFromPoint(x, y)] : []);

    const foundWidgetIds = [];
    for (const startElement of elements) {
      let element = startElement;
      while (element) {
        const widgetId = String(
          (element.dataset && element.dataset.widgetId)
          || (element.getAttribute && element.getAttribute("data-widget-id"))
          || ""
        );
        if (isUsablePointerWidget(widgetId) && !foundWidgetIds.includes(widgetId)) {
          foundWidgetIds.push(widgetId);
        }
        element = element.parentElement;
      }
    }

    const optionWidget = foundWidgetIds.find((widgetId) => widgetId.startsWith(UI.optionPrefix));
    if (optionWidget) return optionWidget;

    const directActionWidget = foundWidgetIds.find((widgetId) => (
      widgetId === UI.close
      || widgetId === UI.text
      || widgetId === UI.hint
      || widgetId === UI.window
    ));
    if (directActionWidget) return directActionWidget;

    return foundWidgetIds[0] || "";
  }

  function isUsablePointerWidget(widgetId) {
    if (!widgetId) return false;
    if (widgetId === UI.optionsOverlay) return false;
    if (widgetId === UI.optionCursor) return false;
    return true;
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

  function handleCancel() {
    if (!state.active) return false;
    close();
    return true;
  }

  function markCancelInputHandled() {
    RPG_ROOT.cancelInputHandledAt = nowMs();
  }

  const api = {
    start,
    open,
    openAsset,
    openFromObject,
    update,
    onGUIClick,
    gotoDialog,
    goto_dialog: gotoDialog,
    gotoSheet,
    goto_sheet: gotoSheet,
    advanceSentence,
    advance_sentence: advanceSentence,
    close,
    close_dialog: close,
    handleCancel,
    consumeCloseRequested,
    isActive,
    isSelfUpdating: () => true,
    ensureUI,
    CONFIG,
    state
  };

  return api;
}

RPG_ROOT.DialogCore = createDialogCore();

this.DialogCore = RPG_ROOT.DialogCore;
this.openDialog = openDialog;
this.openNpcDialog = openNpcDialog;
this.closeDialog = closeDialog;
this.update = update;
this.onGUIClick = onGUIClick;
