const MAIN_MENU_INTERFACE = 'interface_main_menu';
const MAIN_MENU_ACTION = 'MainMenu';
const NEW_GAME_BUTTON = 'main_menu_new_game';
const LOAD_GAME_BUTTON = 'main_menu_load_game';
const OPTIONS_BUTTON = 'main_menu_options';
const QUIT_BUTTON = 'main_menu_quit';
const HINT_LABEL = 'main_menu_hint';

function start() {
    State.mainMenuOpen = false;
    logic.removeInterface(MAIN_MENU_INTERFACE);
    logic.setCursorVisible(false);
}

function update() {
    const mappedPressed = Input.pressed && Input.pressed(MAIN_MENU_ACTION);
    const rawEnterPressed = Input.keysPressed && Input.keysPressed.has('enter');

    if (mappedPressed || rawEnterPressed) {
        toggleMainMenu();
    }
}

function onGUIClick(guiEvent) {
    if (!guiEvent) return;

    const action = String(guiEvent.action || '').trim();
    const logicName = String(guiEvent.logicName || guiEvent.widgetId || '').trim();

    if (action === 'main_menu.new_game' || logicName === NEW_GAME_BUTTON) {
        closeMainMenu();
        setHint('Game started. Replace this with your new/load scene flow.');
        return;
    }

    if (action === 'main_menu.load_game' || logicName === LOAD_GAME_BUTTON) {
        setHint('Load Game is a placeholder for the save system.');
        return;
    }

    if (action === 'main_menu.options' || logicName === OPTIONS_BUTTON) {
        setHint('Options is a placeholder for audio, video, and controls.');
        return;
    }

    if (action === 'main_menu.quit' || logicName === QUIT_BUTTON) {
        setHint('Quit is a placeholder while running from the editor.');
    }
}

function toggleMainMenu() {
    if (State.mainMenuOpen) closeMainMenu();
    else openMainMenu();
}

function openMainMenu() {
    State.mainMenuOpen = true;
    logic.addInterface(MAIN_MENU_INTERFACE);
    logic.setCursorVisible(true);
    logic.System.setTimeScale(0);
    if (logic.setFocusedWidget) logic.setFocusedWidget(NEW_GAME_BUTTON);
}

function closeMainMenu() {
    State.mainMenuOpen = false;
    logic.removeInterface(MAIN_MENU_INTERFACE);
    logic.setCursorVisible(false);
    logic.System.setTimeScale(1);
}

function setHint(text) {
    logic.setWidgetText(HINT_LABEL, text);
}
