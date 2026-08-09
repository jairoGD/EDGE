from edge import state


def state_START():
    if state.entered():
        print("[Python State] START")

    state.change("MENU")


def state_MENU():
    if state.entered():
        print("[Python State] MENU")

    if state.frames >= 120:
        state.change("GAME")


def state_GAME():
    if state.entered():
        print("[Python State] GAME")

    if state.elapsed >= 3.0:
        state.change("MENU")


def start():
    state.start("START")
    print("Estados Python:", state.available())


def update():
    state.run()
