from edge import Time, gui, logic, self, state


# ============================= GAME SETTINGS =============================

fadeTime = 0.5
rightMeterSpeed = 0.08
leftBarSpeed = 12.0
leftBarMaximum = 24.0
leftBarCenter = 12.0
perfectDistance = 2.0
goodDistance = 5.0


gameData = {
    "fade": False,
    "fadeTimer": 0.0,
    "stateName": "GAME",
    "scoreTimer": 0.0
}


# ============================= GENERAL FUNCTIONS =============================

def setState(stateName):
    if gameData["fade"]:
        return

    gameData["stateName"] = stateName
    gameData["fade"] = True
    gameData["fadeTimer"] = 0.0
    logic.sendMessage("fadeOut")


def mouseLook():
    camera = logic.getActiveCamera()
    target = logic.getObject("mouseLookRoot")
    heroin = logic.getObjectByTag("heroin")

    if camera == None or target == None or heroin == None:
        return

    head = heroin.getBone("head")
    if head != None:
        target.setPosition(head.getWorldPosition())

    if logic.input.mouse.wheelUp and logic.getDistance(camera, target) > 0.5:
        camera.applyMovement(0, 0, 5)

    if logic.input.mouse.wheelDown and logic.getDistance(camera, target) < 2:
        camera.applyMovement(0, 0, -5)

    if logic.input.down("mouseRight"):
        logic.mouseLook(target, {
            "invertX": True,
            "invertY": True,
            "mouseSensitivity": 0.004,
            "colTag": "Obstacle",
            "startAngle": (0, 0, 0)
        })


def setActionStage(stage):
    logic.globalvar["currenActionStage"] = stage

    if stage == 3:
        heroin = logic.getObjectByTag("heroin")
        male = logic.getObjectByTag("male")
        heroin._lastFinishedActionName = ""
        male._lastFinishedActionName = ""


def setActionButtonsEnabled(enabled):
    for buttonName in ["idle", "fellatio", "cowgirl", "missionary"]:
        button = gui.getWidget(buttonName)
        if button != None:
            button.enabled = enabled


def resetActionGame():
    logic.globalvar["righMeterPercent"] = 0.0
    logic.globalvar["animStep"] = 0.33
    logic.globalvar["pauseLeftBar"] = False
    logic.globalvar["animFinish"] = False
    logic.globalvar["lastHitScore"] = 0

    leftBar = gui.getWidget("leftBar")
    if leftBar != None:
        leftBar["percent"] = 0.0
        leftBar["direction"] = True
        leftBar.visible = False

    hitButton = gui.getWidget("hitItButton")
    if hitButton != None:
        hitButton.visible = False
        hitButton.enabled = False

    scoreWidget = gui.getWidget("score3")
    if scoreWidget != None:
        scoreWidget.visible = False


def runAnimation():
    heroin = logic.getObjectByTag("heroin")
    male = logic.getObjectByTag("male")

    if heroin == None or male == None:
        return

    actionName = logic.globalvar["currenAction"]
    actionStage = logic.globalvar["currenActionStage"]

    if actionName == "idle":
        heroin.playAction("heroin/heroin_idle0", 1, True, "Instant", 0, 0)
        return

    heroinAction = "heroin/heroin_" + actionName + str(actionStage)
    maleAction = "male/male_" + actionName + str(actionStage)

    if actionStage == 3:
        heroinFinished = heroin._lastFinishedActionName == heroinAction
        maleFinished = male._lastFinishedActionName == maleAction

        if heroinFinished and maleFinished:
            setActionStage(4)
            actionStage = 4
            heroinAction = "heroin/heroin_" + actionName + "4"
            maleAction = "male/male_" + actionName + "4"

    loopAnimation = actionStage != 3
    heroin.playAction(heroinAction, 1, loopAnimation, "Instant", 0, 0)
    male.playAction(maleAction, 1, loopAnimation, "Instant", 0, 0)


def updateLeftBar():
    leftBar = gui.getWidget("leftBar")
    if leftBar == None:
        return

    movement = leftBarSpeed * Time.deltaTime

    if leftBar["direction"]:
        leftBar["percent"] += movement

        if leftBar["percent"] >= leftBarMaximum:
            leftBar["percent"] = leftBarMaximum
            leftBar["direction"] = False
    else:
        leftBar["percent"] -= movement

        if leftBar["percent"] <= 0:
            leftBar["percent"] = 0.0
            leftBar["direction"] = True


def showHitChallenge():
    logic.globalvar["pauseLeftBar"] = True

    leftBar = gui.getWidget("leftBar")
    hitButton = gui.getWidget("hitItButton")

    if leftBar != None:
        leftBar.visible = True

    if hitButton != None:
        hitButton.visible = True
        hitButton.enabled = True


def scoreHit():
    leftBar = gui.getWidget("leftBar")
    if leftBar == None:
        return 0

    distance = abs(leftBar["percent"] - leftBarCenter)

    if distance <= perfectDistance:
        points = 10
        texturePath = "textures/GUI/ohYeah.png"
    elif distance <= goodDistance:
        points = 5
        texturePath = "textures/GUI/good.png"
    else:
        points = 2
        texturePath = "textures/GUI/niceTry.png"

    logic.globalvar["lastHitScore"] = points
    logic.globalvar["totalScore"] += points

    scoreWidget = gui.getWidget("score3")
    if scoreWidget != None:
        scoreTexture = scoreWidget.getTextureLayer("spriteLayers", 0)

        if scoreTexture != None:
            scoreTexture.texturePath = texturePath

        scoreWidget.visible = True
        scoreWidget.playAction("scoreAction", 1, False, "Instant", 0, 0)
        gameData["scoreTimer"] = 2.9

    print("Hit score: " + str(points) + " | Total score: " + str(logic.globalvar["totalScore"]))
    return points


# Called directly by the animation buttons in the GUI Editor.
def setAction():
    actionName = self["action"]
    heroin = logic.getObjectByTag("heroin")
    male = logic.getObjectByTag("male")

    logic.globalvar["currenAction"] = actionName
    setActionStage(0)
    resetActionGame()

    if actionName == "idle":
        male.position.x = 200
    else:
        male.position.x = 0

    if self.hasVariable("hidePanty"):
        logic.globalvar["cameraFocusBone"] = "pussy_front"

        if heroin.mesh["panty1"].visible:
            heroin.setMeshVisible("panty1", False)
    else:
        logic.globalvar["cameraFocusBone"] = "head"

    startButton = gui.getWidget("startAnim")
    if startButton != None:
        startButton.visible = True
        startButton.enabled = actionName != "idle"
        startButton.text = "Start"


# ============================= STATES =============================

def state_MAINMENU():
    if state.entered():
        gui.setInterface("mainMenu")
        gui.addInterface("fadeIn/Out")
        logic.globalvar["currenAction"] = "idle"
        setActionStage(0)
        resetActionGame()

        male = logic.getObjectByTag("male")
        if male != None:
            male.position.x = 200

    runAnimation()
    mouseLook()

    if gui.widgetClicked("playButton", "click"):
        setState("GAME")


def state_GAME():
    if state.entered():
        gui.setInterface("game")
        setActionButtonsEnabled(True)
        resetActionGame()

        startButton = gui.getWidget("startAnim")
        if startButton != None:
            startButton.visible = True
            startButton.enabled = logic.globalvar["currenAction"] != "idle"
            startButton.text = "Start"

    runAnimation()
    mouseLook()

    if gui.widgetClicked("startAnim", "click") and logic.globalvar["currenAction"] != "idle":
        state.change("ACTING")

    if gui.widgetClicked("backToMainMenu", "click"):
        setState("MAINMENU")


def state_ACTING():
    if state.entered():
        resetActionGame()
        setActionStage(1)
        setActionButtonsEnabled(False)

        startButton = gui.getWidget("startAnim")
        if startButton != None:
            startButton.visible = False
            startButton.enabled = False

    runAnimation()
    mouseLook()

    actionStage = logic.globalvar["currenActionStage"]

    if actionStage == 0:
        state.change("GAME")
        return

    if actionStage == 4:
        setActionButtonsEnabled(True)

        startButton = gui.getWidget("startAnim")
        if startButton != None:
            startButton.visible = True
            startButton.enabled = True
            startButton.text = "Restart"

        if gui.widgetClicked("startAnim", "click"):
            resetActionGame()
            setActionStage(1)
            setActionButtonsEnabled(False)
            startButton.visible = False
            startButton.enabled = False

    elif logic.globalvar["pauseLeftBar"]:
        updateLeftBar()

        if gui.widgetClicked("hitItButton", "click"):
            scoreHit()

            leftBar = gui.getWidget("leftBar")
            hitButton = gui.getWidget("hitItButton")

            if leftBar != None:
                leftBar.visible = False

            if hitButton != None:
                hitButton.visible = False
                hitButton.enabled = False

            currentStep = logic.globalvar["animStep"]
            logic.globalvar["pauseLeftBar"] = False

            if currentStep >= 0.99:
                logic.globalvar["righMeterPercent"] = 1.0
                logic.globalvar["animFinish"] = True
                setActionStage(3)
            else:
                setActionStage(2)

                if currentStep < 0.5:
                    logic.globalvar["animStep"] = 0.66
                else:
                    logic.globalvar["animStep"] = 1.0
    elif actionStage < 3:
        meterValue = logic.globalvar["righMeterPercent"]
        nextStep = logic.globalvar["animStep"]
        meterValue += rightMeterSpeed * Time.deltaTime

        if meterValue >= nextStep:
            meterValue = nextStep
            showHitChallenge()

        logic.globalvar["righMeterPercent"] = meterValue

    if gui.widgetClicked("backToMainMenu", "click"):
        setState("MAINMENU")


# ============================= SCRIPT EVENTS =============================

def start():
    state.start("MAINMENU")
    gui.addInterface("fadeIn/Out")
    logic.sendMessage("fadeIn")


def update():
    state.run()

    if gameData["fade"]:
        gameData["fadeTimer"] += Time.deltaTime

        if gameData["fadeTimer"] >= fadeTime:
            state.change(gameData["stateName"])
            logic.sendMessage("fadeIn")
            gameData["fade"] = False
            gameData["fadeTimer"] = 0.0

    if gameData["scoreTimer"] > 0:
        gameData["scoreTimer"] -= Time.deltaTime

        if gameData["scoreTimer"] <= 0:
            scoreWidget = gui.getWidget("score3")

            if scoreWidget != None:
                scoreWidget.visible = False
