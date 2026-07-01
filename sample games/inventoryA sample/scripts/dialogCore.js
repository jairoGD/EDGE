const RPG_ROOT = globalThis.RPGTemplate || (globalThis.RPGTemplate = {});

RPG_ROOT.DialogCore = (function createDialogCore() {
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

  const TYPEWRITER_MS_PER_CHAR = 26;
  const TEXT_WRAP_COLS = 70;
  const OPTION_WRAP_COLS = 28;
  const MAX_OPTIONS = 4;
  const OPTION_ROW_HEIGHT = 38;
  const OPTION_GRID_PADDING_Y = 20;
  const OPTION_GRID_SPACING_Y = 6;

  const INPUT_ACTIONS = {
    CONFIRM: "rpg_interact",
    CANCEL: "rpg_cancel",
    UP: "rpg_dialog_up",
    DOWN: "rpg_dialog_down",
    POINTER_SELECT: "rpg_pointer_select"
  };

  const state = {
    active: false,
    moduleName: "npcTaberneiroDialogs",
    dialogNumber: 1,
    lineIndex: 0,
    selectedOption: 0,
    typewriterKey: "",
    typewriterText: "",
    typewriterIndex: 0,
    typewriterNextAt: 0,
    closeRequested: false
  };

  function start(moduleName, dialogNumber) {
    state.active = true;
    state.moduleName = moduleName || state.moduleName;
    state.dialogNumber = Number(dialogNumber || 1);
    state.lineIndex = 0;
    state.selectedOption = 0;
    state.closeRequested = false;
    resetTypewriter();
    showInterface();
    refresh();
  }

  function update() {
    if (!state.active) return;

    refresh();

    const line = getCurrentLine();
    if (!line) {
      close();
      return;
    }

    if (isBackPressed()) {
      close();
      return;
    }

    if (line[0] === "question") {
      updateQuestion(line);
      return;
    }

    if (isKeyboardConfirmPressed()) {
      if (!typewriterDone()) {
        finishTypewriter();
        refresh();
        return;
      }

      if (line[0] === "textAction") runAction(line[3]);
      if (line[0] === "endDialog") close();
      else advanceSentence();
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
    if (!line || line[0] !== "question") return true;

    if (!typewriterDone()) {
      finishTypewriter();
      refresh();
      return true;
    }

    chooseOption(index);
    return true;
  }

  function gotoDialog(dialogNumber) {
    state.dialogNumber = Number(dialogNumber || 1);
    state.lineIndex = 0;
    state.selectedOption = 0;
    resetTypewriter();
    refresh();
  }

  function advanceSentence() {
    state.lineIndex += 1;
    state.selectedOption = 0;
    resetTypewriter();
    refresh();
  }

  function close() {
    state.active = false;
    state.closeRequested = true;
    resetTypewriter();
    clearOptions();
    hideInterface();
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

  function updateQuestion(line) {
    if (!typewriterDone()) return;

    const options = getQuestionOptions(line);
    if (options.length <= 0) return;
    const hoveredOption = getHoveredOptionIndex(options.length);

    if (hoveredOption >= 0 && hoveredOption !== state.selectedOption) {
      state.selectedOption = hoveredOption;
      refreshOptions(options);
    }

    if (pressedAction(INPUT_ACTIONS.UP)) {
      state.selectedOption = wrapIndex(state.selectedOption - 1, options.length);
      refreshOptions(options);
    }

    if (pressedAction(INPUT_ACTIONS.DOWN)) {
      state.selectedOption = wrapIndex(state.selectedOption + 1, options.length);
      refreshOptions(options);
    }

    if (isKeyboardConfirmPressed()) chooseOption(state.selectedOption);
    if (hoveredOption >= 0 && mousePressed()) chooseOption(hoveredOption);
  }

  function advanceFromPointer() {
    const line = getCurrentLine();
    if (!line || line[0] === "question") return;

    if (!typewriterDone()) {
      finishTypewriter();
      refresh();
      return;
    }

    if (line[0] === "textAction") runAction(line[3]);
    if (line[0] === "endDialog") close();
    else advanceSentence();
  }

  function chooseOption(index) {
    const line = getCurrentLine();
    if (!line || line[0] !== "question") return;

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
        main: RPG_ROOT.Main || null
      });
    }
  }

  function refresh() {
    const line = getCurrentLine();
    if (!line) return;

    const kind = String(line[0] || "");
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

  function getCurrentLine() {
    const module = getDialogModule();
    if (!module || !module.DIALOGS) return null;

    const dialog = module.DIALOGS[state.dialogNumber];
    if (!Array.isArray(dialog)) return null;

    return dialog[state.lineIndex] || null;
  }

  function getDialogModule() {
    const dialogs = RPG_ROOT.Dialogs || {};
    return dialogs[state.moduleName] || null;
  }

  function getQuestionOptions(line) {
    if (!line || !Array.isArray(line[2])) return [];
    return line[2].slice(1).map((value) => String(value || ""));
  }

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

  function isKeyboardConfirmPressed() {
    return pressedAction(INPUT_ACTIONS.CONFIRM);
  }

  function isBackPressed() {
    return pressedAction(INPUT_ACTIONS.CANCEL);
  }

  function pressedAction(actionName) {
    return !!(Input && Input.pressed && Input.pressed(actionName));
  }

  function mousePressed() {
    return pressedAction(INPUT_ACTIONS.POINTER_SELECT);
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
    update,
    onGUIClick,
    gotoDialog,
    advanceSentence,
    close,
    consumeCloseRequested,
    isActive,
    ensureUI,
    state
  };

  return api;
})();
