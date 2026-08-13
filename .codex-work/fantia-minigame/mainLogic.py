from edge import Time, gui, logic, self, state


# ============================= CONFIGURAÇÕES DO JOGO =============================

# MAPA DO CICLO DE ANIMAÇÃO
#
# Estágio 0:
#     Pose de espera da animação escolhida. O medidor ainda não começou.
#
# Estágio 1:
#     Usado enquanto o medidor direito vai de 0 até 0.33.
#     Começa quando o jogador aperta o botão startAnim.
#
# Estágio 2:
#     Usado enquanto o medidor vai de 0.33 até 0.66, em velocidade normal.
#     Depois do acerto em 0.66, o mesmo estágio continua sendo usado em velocidade 2x
#     enquanto o medidor vai de 0.66 até 1.0.
#
# Estágio 3:
#     Animação final executada uma única vez depois do último acerto.
#     Quando os dois personagens terminam essa animação, o script muda para o estágio 4.
#
# Estágio 4:
#     Animação de descanso que deveria permanecer em loop até o jogador iniciar outro
#     ciclo, escolher outra animação ou voltar ao menu principal.

fadeTime = 0.5
rightMeterSpeed = 0.08

# Velocidade da agulha do medidor esquerdo em cada etapa da barra direita.
# Aumente ou diminua estes três valores para ajustar manualmente a dificuldade.
leftBarSpeedStage1 = 12.0  # Barra direita entre 0.00 e 0.33.
leftBarSpeedStage2 = 57.0  # Barra direita entre 0.33 e 0.66.
leftBarSpeedStage3 = 103.0  # Barra direita entre 0.66 e 1.00.

leftBarMaximum = 24.0
leftBarCenter = 12.0
perfectDistance = 2.0
goodDistance = 5.0

# Tempo que a barra esquerda permanece visível e congelada depois de cada acerto.
hitResultDisplayTime = 0.5

# Estes valores controlam qual animação é usada no trecho de 0.66 até 1.0.
# Para usar uma nova animação no futuro, troque lastMeterActionStage pelo número dela
# e ajuste lastMeterActionSpeed para a velocidade desejada.
lastMeterActionStage = 2
lastMeterActionSpeed = 2.0

# Animação final, executada uma vez depois do último clique em hitItButton.
finishActionStage = 3

# Animação de descanso, executada em loop depois que finishActionStage terminar.
restActionStage = 4


gameData = {
    # Controla a espera entre o fadeOut e a troca de tela/estado.
    "fade": False,
    "fadeTimer": 0.0,
    "stateName": "GAME",

    # Tempo restante para esconder a imagem de pontuação.
    "scoreTimer": 0.0,

    # Último total mostrado no label points. Permite detectar ganhos e gastos de pontos.
    "displayedTotalScore": None,

    # Mantém o resultado do acerto visível antes de esconder a barra esquerda.
    "hitResultPending": False,
    "hitResultTimer": 0.0,
    "pendingHitStep": 0.0,

    # Posição e direção atuais da agulha do medidor esquerdo.
    "leftBarPercent": 0.0,
    "leftBarDirection": True
}


# ============================= FUNÇÕES GERAIS =============================

def setState(stateName):
    # Impede que duas trocas de tela com fade sejam iniciadas ao mesmo tempo.
    if gameData["fade"]:
        return

    # O estado só será realmente trocado no update(), depois que fadeTime terminar.
    gameData["stateName"] = stateName
    gameData["fade"] = True
    gameData["fadeTimer"] = 0.0
    logic.sendMessage("fadeOut")

def expretionAnimation():
    heroin = logic.getObjectByTag("heroin")
    logic.globalvar["eyePose"] = abs(heroin.getBone("eyes").getLocalPosition().x*-300)
    logic.globalvar["mouthPose"] = abs(heroin.getBone("mouth").getLocalPosition().x*-300)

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
    # Esta variável global define qual arquivo .action será montado em runAnimation().
    logic.globalvar["currenActionStage"] = stage

    # Ao iniciar a animação final, limpamos o último término registrado.
    # Isso evita que um término antigo faça o script pular imediatamente para o estágio 4.
    if stage == finishActionStage:
        heroin = logic.getObjectByTag("heroin")
        male = logic.getObjectByTag("male")
        heroin._lastFinishedActionName = ""
        male._lastFinishedActionName = ""


def setActionButtonsEnabled(enabled):
    for buttonName in ["idle", "fellatio", "cowgirl", "missionary"]:
        # Existem botões com estes mesmos nomes nas interfaces "game" e "animation".
        # Buscamos explicitamente na interface do jogo para não deixar os botões visíveis
        # bloqueados enquanto uma cópia oculta recebe a alteração.
        button = gui.getWidgetByName("game", buttonName)
        if button != None:
            button.enabled = enabled
            button.interactive = enabled


def resetActionGame():
    # Restaura todo o minigame para o começo do medidor, mas não troca currenAction.
    # Esta função é usada ao escolher uma animação nova ou iniciar outro ciclo.
    logic.globalvar["righMeterPercent"] = 0.0
    logic.globalvar["animStep"] = 0.33
    logic.globalvar["pauseLeftBar"] = False
    logic.globalvar["animFinish"] = False
    logic.globalvar["hitRequested"] = False
    logic.globalvar["startRequested"] = False
    logic.globalvar["lastHitScore"] = 0
    gameData["leftBarPercent"] = 0.0
    gameData["leftBarDirection"] = True
    gameData["hitResultPending"] = False
    gameData["hitResultTimer"] = 0.0
    gameData["pendingHitStep"] = 0.0

    leftBar = gui.getWidget("leftBar")
    if leftBar != None:
        leftBar["percent"] = 0.0
        leftBar["direction"] = True
        leftBar.visible = False

    hitButton = gui.getWidget("hitItButton")
    if hitButton != None:
        hitButton.visible = False
        hitButton.enabled = True
        hitButton.interactive = True

    scoreWidget = gui.getWidget("score3")
    if scoreWidget != None:
        scoreWidget.visible = False


def runAnimation():
    # Esta função é chamada continuamente pelo estado atual.
    # Ela monta os nomes dos arquivos usando o padrão:
    # heroin/heroin_NOME_ESTÁGIO e male/male_NOME_ESTÁGIO.
    heroin = logic.getObjectByTag("heroin")
    male = logic.getObjectByTag("male")

    if heroin == None or male == None:
        return False

    actionName = logic.globalvar["currenAction"]
    actionStage = logic.globalvar["currenActionStage"]

    if actionName == "idle":
        # Idle do menu principal. O personagem masculino não recebe uma animação aqui.
        heroin.playAction("heroin/heroin_idle0", 1, True, "Instant", 0, 0)
        expretionAnimation()
        return False

    heroinAction = "heroin/heroin_" + actionName + str(actionStage)
    maleAction = "male/male_" + actionName + str(actionStage)

    if actionStage == finishActionStage:
        # O estágio 3 não possui loop. Cada personagem pode terminar em um frame diferente.
        # _lastFinishedActionName informa qual animação terminou por último naquele objeto.
        heroinFinished = heroin._lastFinishedActionName == heroinAction
        maleFinished = male._lastFinishedActionName == maleAction

        if heroinFinished and maleFinished:
            # O estado ACTING recebe True e muda para o estado RESTING.
            # O stage 4 não é iniciado aqui para não misturar o fim da animação 3
            # com o começo da animação de descanso no mesmo fluxo.
            return True

    if actionStage == finishActionStage:
        # Enquanto cada personagem ainda não terminou o estágio 3, continuamos solicitando
        # sua animação sem loop. Depois que terminar, paramos de solicitá-la para não reiniciar.
        if heroin._lastFinishedActionName != heroinAction:
            heroin.playAction(heroinAction, 1, False, "Instant", 0, 0)
            expretionAnimation()

        if male._lastFinishedActionName != maleAction:
            male.playAction(maleAction, 1, False, "Instant", 0, 0)

        return False

    actionSpeed = 1.0

    if actionStage == lastMeterActionStage and logic.globalvar["animStep"] >= 0.99:
        # Trecho do medidor entre 0.66 e 1.0: atualmente repete o estágio 2 em velocidade 2x.
        actionSpeed = lastMeterActionSpeed

    # Os estágios 0, 1 e 2 usados durante a partida são solicitados continuamente em loop.
    heroin.playAction(heroinAction, actionSpeed, True, "Instant", 0, 0)
    expretionAnimation()
    male.playAction(maleAction, actionSpeed, True, "Instant", 0, 0)
    return False


def playRestAnimation():
    # O estado RESTING chama esta função em todo frame.
    # Ela não depende do medidor, de animFinish ou do fluxo do estado ACTING.
    heroin = logic.getObjectByTag("heroin")
    male = logic.getObjectByTag("male")

    if heroin == None or male == None:
        return

    actionName = logic.globalvar["currenAction"]
    if actionName == "idle":
        return

    heroinAction = "heroin/heroin_" + actionName + str(restActionStage)
    maleAction = "male/male_" + actionName + str(restActionStage)

    # Estas duas chamadas são executadas continuamente enquanto RESTING estiver ativo.
    # Mesmo que outra parte da engine pare a ação, o próximo frame solicita o loop novamente.
    heroin.playAction(heroinAction, 1, True, "Instant", 0, 0)
    expretionAnimation()
    male.playAction(maleAction, 1, True, "Instant", 0, 0)


def updateLeftBar():
    # Move a agulha usando Time.deltaTime para manter a mesma velocidade em qualquer FPS.
    leftBar = gui.getWidget("leftBar")
    if leftBar == None:
        return

    currentStep = logic.globalvar["animStep"]

    if currentStep >= 0.99:
        currentSpeed = leftBarSpeedStage3
    elif currentStep >= 0.66:
        currentSpeed = leftBarSpeedStage2
    else:
        currentSpeed = leftBarSpeedStage1

    movement = currentSpeed * Time.deltaTime

    if gameData["leftBarDirection"]:
        gameData["leftBarPercent"] += movement

        if gameData["leftBarPercent"] >= leftBarMaximum:
            gameData["leftBarPercent"] = leftBarMaximum
            gameData["leftBarDirection"] = False
    else:
        gameData["leftBarPercent"] -= movement

        if gameData["leftBarPercent"] <= 0:
            gameData["leftBarPercent"] = 0.0
            gameData["leftBarDirection"] = True

    leftBarTexture = leftBar.getTextureLayer("spriteLayers", 0)
    if leftBarTexture != None:
        leftBarTexture.spriteFrame = int(gameData["leftBarPercent"])


def showHitChallenge():
    # Pausa o preenchimento do medidor direito e libera a tentativa no medidor esquerdo.
    logic.globalvar["pauseLeftBar"] = True

    leftBar = gui.getWidget("leftBar")
    hitButton = gui.getWidget("hitItButton")

    if leftBar != None:
        leftBar.visible = True

    if hitButton != None:
        hitButton.visible = True

        if not hitButton.enabled:
            hitButton.enabled = True

        if not hitButton.interactive:
            hitButton.interactive = True


def scoreHit():
    # Calcula a distância entre a agulha e o centro e converte em 10, 5 ou 2 pontos.
    leftBar = gui.getWidget("leftBar")
    if leftBar == None:
        return 0

    leftBar["percent"] = gameData["leftBarPercent"]
    leftBar["direction"] = gameData["leftBarDirection"]
    distance = abs(gameData["leftBarPercent"] - leftBarCenter)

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

    # Atualiza e anima o placar imediatamente no mesmo pulso em que os pontos mudam.
    currentTotalScore = logic.globalvar["totalScore"]
    pointsLabel = gui.getWidgetByName("game", "points")
    pointsRoot = gui.getWidgetByName("game", "pointRoot")

    if pointsLabel != None:
        pointsLabel.text = str(currentTotalScore)

    if pointsRoot != None:
        pointsRoot.playAction("pointsAction", 1, False, "Instant", 0, 0)

    gameData["displayedTotalScore"] = currentTotalScore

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


# Called directly by the Hit it! button in the GUI Editor.
def registerHit():
    # O botão só registra uma tentativa quando o desafio da agulha está ativo.
    if logic.globalvar["pauseLeftBar"]:
        logic.globalvar["hitRequested"] = True


# Called directly by the Start button in the GUI Editor.
def registerStart():
    # Solicita o início de um ciclo. O estado GAME ou o estágio 4 consome este pulso.
    if logic.globalvar["currenAction"] != "idle":
        logic.globalvar["startRequested"] = True


# Called directly by the animation buttons in the GUI Editor.
def setAction():
    # Esta função é executada pelos botões idle, fellatio, cowgirl e missionary.
    # Escolher outra animação sempre volta ao estágio 0 e reinicia os medidores.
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


# ============================= ESTADOS PRINCIPAIS =============================

def state_MAINMENU():
    # Estado do menu principal: mostra a interface mainMenu e mantém a heroína no idle.
    if state.entered():
        gui.setInterface("mainMenu")
        gui.addInterface("fadeIn/Out")
        logic.sendMessage("fadeIn")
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
    # Estado de preparação: a animação escolhida permanece no estágio 0.
    # O ciclo só começa quando startAnim solicita a mudança para ACTING.
    if state.entered():
        gui.setInterface("game")
        gui.addInterface("fadeIn/Out")
        logic.sendMessage("fadeIn")
        setActionButtonsEnabled(True)
        resetActionGame()

        startButton = gui.getWidget("startAnim")
        if startButton != None:
            startButton.visible = True
            startButton.enabled = logic.globalvar["currenAction"] != "idle"
            startButton.text = "Start"

    runAnimation()
    mouseLook()

    startRequested = logic.globalvar["startRequested"] or gui.widgetClicked("startAnim", "click")

    if startRequested and logic.globalvar["currenAction"] != "idle":
        # Clique em startAnim: sai da pose de espera e entra no estágio 1.
        logic.globalvar["startRequested"] = False
        state.change("ACTING")

    if gui.widgetClicked("backToMainMenu", "click"):
        setState("MAINMENU")


def state_ACTING():
    # Estado que controla os medidores e as animações 1, 2 e 3.
    if state.entered():
        # Início de uma partida: limpa os medidores, inicia o estágio 1 e bloqueia
        # a escolha de outra animação enquanto o ciclo ainda não terminou.
        resetActionGame()
        setActionStage(1)
        setActionButtonsEnabled(False)

        startButton = gui.getWidget("startAnim")
        if startButton != None:
            startButton.visible = False
            startButton.enabled = False

    cycleFinished = runAnimation()
    mouseLook()

    # A animação 3 terminou nos dois personagens.
    # A partir daqui, o estado RESTING assume sozinho a reprodução do estágio 4.
    if cycleFinished:
        state.change("RESTING")
        return

    actionStage = logic.globalvar["currenActionStage"]

    if actionStage == 0:
        # setAction() selecionou outra animação. Voltamos ao estado GAME para esperar Start.
        state.change("GAME")
        return

    if actionStage == restActionStage:
        state.change("RESTING")
        return

    # Mantém a agulha parada e visível por alguns instantes depois do acerto.
    if gameData["hitResultPending"]:
        gameData["hitResultTimer"] -= Time.deltaTime

        if gameData["hitResultTimer"] > 0:
            if gui.widgetClicked("backToMainMenu", "click"):
                setState("MAINMENU")
            return

        gameData["hitResultPending"] = False
        gameData["hitResultTimer"] = 0.0
        currentStep = gameData["pendingHitStep"]
        gameData["pendingHitStep"] = 0.0

        leftBar = gui.getWidget("leftBar")
        if leftBar != None:
            leftBar.visible = False

        if currentStep >= 0.99:
            logic.globalvar["righMeterPercent"] = 1.0
            logic.globalvar["animFinish"] = True
            setActionStage(finishActionStage)
        elif currentStep < 0.5:
            setActionStage(2)
            logic.globalvar["animStep"] = 0.66
        else:
            setActionStage(lastMeterActionStage)
            logic.globalvar["animStep"] = 1.0

        return

    if logic.globalvar["pauseLeftBar"]:
        # O medidor direito chegou a 0.33, 0.66 ou 1.0.
        # Enquanto nenhum acerto for feito, a agulha continua se movimentando.
        showHitChallenge()
        hitRequested = logic.globalvar["hitRequested"] or gui.widgetClicked("hitItButton", "click")

        if hitRequested:
            # Calcula a pontuação e congela a agulha no ponto atingido.
            logic.globalvar["hitRequested"] = False
            scoreHit()

            hitButton = gui.getWidget("hitItButton")

            if hitButton != None:
                hitButton.visible = False
                hitButton.enabled = False
                hitButton.interactive = False

            currentStep = logic.globalvar["animStep"]
            logic.globalvar["pauseLeftBar"] = False
            gameData["pendingHitStep"] = currentStep
            gameData["hitResultTimer"] = hitResultDisplayTime
            gameData["hitResultPending"] = True

        else:
            updateLeftBar()
    elif not logic.globalvar["animFinish"]:
        # Nenhum desafio está aberto: continua preenchendo o medidor direito até animStep.
        meterValue = logic.globalvar["righMeterPercent"]
        nextStep = logic.globalvar["animStep"]
        meterValue += rightMeterSpeed * Time.deltaTime

        if meterValue >= nextStep:
            meterValue = nextStep
            showHitChallenge()

        logic.globalvar["righMeterPercent"] = meterValue

    if gui.widgetClicked("backToMainMenu", "click"):
        setState("MAINMENU")


def state_RESTING():
    # Estado exclusivo do estágio 4.
    # Enquanto este estado estiver ativo, playRestAnimation() é chamado em todo frame.
    if state.entered():
        setActionStage(restActionStage)
        logic.globalvar["pauseLeftBar"] = False
        logic.globalvar["hitRequested"] = False
        logic.globalvar["startRequested"] = False

        leftBar = gui.getWidget("leftBar")
        hitButton = gui.getWidget("hitItButton")
        startButton = gui.getWidget("startAnim")

        if leftBar != None:
            leftBar.visible = False

        if hitButton != None:
            hitButton.visible = False

        if startButton != None:
            startButton.visible = True
            startButton.enabled = True
            startButton.text = "Start"

        setActionButtonsEnabled(True)

    # Selecionar outra animação executa setAction(), que volta currenActionStage para 0.
    # Nesse caso voltamos ao estado GAME para mostrar a pose idle da nova animação.
    if logic.globalvar["currenActionStage"] == 0:
        state.change("GAME")
        return

    # Mantemos estes controles ativos durante todo o descanso. Isso também protege
    # contra qualquer atualização tardia do estado anterior que tente desabilitá-los.
    setActionButtonsEnabled(True)

    startButton = gui.getWidget("startAnim")
    if startButton != None:
        startButton.visible = True
        startButton.enabled = True
        startButton.interactive = True

    playRestAnimation()
    mouseLook()

    startRequested = logic.globalvar["startRequested"] or gui.widgetClicked("startAnim", "click")

    if startRequested:
        # Um novo ciclo da mesma animação será preparado por state_ACTING().
        logic.globalvar["startRequested"] = False
        state.change("ACTING")
        return

    if gui.widgetClicked("backToMainMenu", "click"):
        setState("MAINMENU")


# ============================= EVENTOS DO SCRIPT =============================

def start():
    # Executado uma vez quando o jogo inicia.
    state.start("MAINMENU")
    gui.addInterface("fadeIn/Out")


def update():
    # Executado continuamente. state.run() chama a função do estado atual.
    state.run()

    # Detecta mudanças feitas por outros scripts, como a compra de outfits.
    pointsLabel = gui.getWidgetByName("game", "points")
    pointsRoot = gui.getWidgetByName("game", "pointRoot")
    currentTotalScore = logic.globalvar["totalScore"]

    if gameData["displayedTotalScore"] != currentTotalScore:
        if pointsLabel != None:
            pointsLabel.text = str(currentTotalScore)

        if gameData["displayedTotalScore"] != None and pointsRoot != None:
            pointsRoot.playAction("pointsAction", 1, False, "Instant", 0, 0)

        gameData["displayedTotalScore"] = currentTotalScore

    if gameData["fade"]:
        # Completa a troca de estado somente depois do tempo configurado para o fade.
        gameData["fadeTimer"] += Time.deltaTime

        if gameData["fadeTimer"] >= fadeTime:
            state.change(gameData["stateName"])
            gameData["fade"] = False
            gameData["fadeTimer"] = 0.0

    if gameData["scoreTimer"] > 0:
        # Esconde o aviso visual de pontuação depois de alguns segundos.
        gameData["scoreTimer"] -= Time.deltaTime

        if gameData["scoreTimer"] <= 0:
            scoreWidget = gui.getWidget("score3")

            if scoreWidget != None:
                scoreWidget.visible = False
