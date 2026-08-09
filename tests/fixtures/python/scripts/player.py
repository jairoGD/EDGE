from edge import logic, input, Time, State, self


def start():
    print("Python gameplay script started", self.name)


def playAction(action_name="player_idle", loop=True):
    return self.playAction(action_name, 1.0, loop)


def applyMovement(x, y, z, speed=1.0):
    self.applyMovement(x * speed, y * speed, z * speed, True)


def setVelocity(x, y, z, is_global=True):
    self.setVelocity(x, y, z, is_global)


def update():
    horizontal = input.axis("Horizontal")
    vertical = input.axis("Vertical")
    applyMovement(horizontal, 0, -vertical, 4.0)
