const MAIN_MENU_INTERFACE = 'interface_main_menu';
const MAIN_MENU_ACTION = 'MainMenu';
const FIRST_COMMAND_BUTTON = 'main_menu_item';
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

    if (action === 'main_menu.back') {
        closeMainMenu();
        return;
    }

    if (action === 'main_menu.item') setHint('Item menu placeholder.');
    else if (action === 'main_menu.skill') setHint('Skill menu placeholder.');
    else if (action === 'main_menu.equip') setHint('Equipment menu placeholder.');
    else if (action === 'main_menu.status') setHint('Status menu placeholder.');
    else if (action === 'main_menu.formation') setHint('Formation menu placeholder.');
    else if (action === 'main_menu.options') setHint('Options menu placeholder.');
    else if (action === 'main_menu.save') setHint('Save menu placeholder.');
    else if (action === 'main_menu.game_end') setHint('Game End placeholder.');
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
    if (logic.setFocusedWidget) logic.setFocusedWidget(FIRST_COMMAND_BUTTON);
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
