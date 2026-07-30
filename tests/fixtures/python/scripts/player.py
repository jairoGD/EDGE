from edge import logic, Input, Time, State, self


def start():
    print("Python gameplay script started", self.name)


def playAction(action_name="player_idle", loop=True):
    return self.playAction(action_name, 1.0, loop)


def applyMovement(x, y, z, speed=1.0):
    self.move(x * speed, y * speed, z * speed, True)


def setVelocity(x, y, z, is_global=True):
    self.setVelocity(x, y, z, is_global)


def update():
    horizontal = Input.axis("Horizontal")
    vertical = Input.axis("Vertical")
    applyMovement(horizontal, 0, -vertical, 4.0)
