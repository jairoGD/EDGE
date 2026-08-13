from edge import logic, gui, self

heroin = logic.getObjectByTag("heroin")#heroin model
male = logic.getObjectByTag("male")# male model
#                                                 HEROIN DRIVERS
heroinMouthCont = heroin.getBone("mouth") #bone drive da boca
heroinEyesCont = heroin.getBone("eyes")#bone driver dos olhos


#                                                HEROIN MESHES
upperMesh = logic.getObjectByTag("heroin").getMesh("shirt1")
lowerMesh = logic.getObjectByTag("heroin").getMesh("heroin_lower")
pantyMesh = logic.getObjectByTag("heroin").getMesh("panty1")
hairAccessory = logic.getObjectByTag("heroin").getMesh("hairAccessory")
accessory = logic.getObjectByTag("heroin").getMesh("accessory")
#                                                 HEROIN OBJs
mouseLookRoot = logic.getObject("mouseLookRoot")
censur1 = logic.getObjectByTag("censur1")

currentActionSound = ""

# Quantidade de clips heroin_idle1, heroin_idle2... disponíveis.
maxIdleAnimations = 2

# The first outfit set is free. Every additional item costs this amount.
outfitCost = 10



    





def start():
     cameraFocus()
    



def update():
    #                                           ANIMATION
    actionName = logic.getGlobalVariable("currenAction")
    actionStage = logic.getGlobalVariable("currenActionStage")

    if actionName == "idle":
         actionStage = playHeroinIdle(actionStage)
    else:
          heroinAction = "heroin/heroin_"+actionName+str(actionStage)
          maleAction = "male/male_"+actionName+str(actionStage)

          heroinFinished = heroin._lastFinishedActionName == heroinAction
          maleFinished = male._lastFinishedActionName == maleAction

          if actionStage == 3 and heroinFinished and maleFinished:
               setActionStage(4)
               actionStage = 4
               heroinAction = "heroin/heroin_"+actionName+str(actionStage)
               
               maleAction = "male/male_"+actionName+str(actionStage)

          if actionStage == 3:
               if not heroinFinished:
                    heroin.playAction(heroinAction,1,False,"Instant",0)
     
               if not maleFinished:
                    male.playAction(maleAction,1,False,"Instant",0)
          else:
               heroin.playAction(heroinAction,1,True,"Instant",0)
               male.playAction(maleAction,1,True,"Instant",0)

    setActionSound(actionName,actionStage)



    #                                           CENSOR POSITION
    censur1.setPosition(male.getBone("penise").getWorldPosition())
    censur1.lookAt(logic.getObjectByTag("mainCamera"),)#censor bildboard


    #                                           FACE EXRETIONS
    logic.setGlobalVariable("mouthPose",abs(heroinMouthCont.getLocalPosition().x*-300))
    logic.setGlobalVariable("eyePose",int(abs(heroinEyesCont.getLocalPosition().x*-300)))

    cameraFocus()
    

def playHeroinIdle(actionStage):
     idleCount = int(maxIdleAnimations)
     if idleCount < 1:
          idleCount = 1

     idleStage = int(actionStage)
     if idleStage < 1:
          idleStage = idleCount
     elif idleStage > idleCount:
          idleStage = 1

     if idleStage != actionStage:
          logic.setGlobalVariable("currenActionStage",idleStage)

     idleAction = "heroin/heroin_idle"+str(idleStage)
     heroin.playAction(idleAction,1,True,"Instant",0)
     return idleStage




def switchVisibility():#funcao que altera visibilidade das meshes
    target = logic.getObjectByTag("heroin")
    if target.mesh[self.getVariable("mesh")].visible:
         target.setMeshVisible(self.getVariable("mesh"),False)
    else:
         target.setMeshVisible(self.getVariable("mesh"),True)
         
def showAnimationList():
     gui.setWidgetValue("animationList","position x",-20)
     gui.setWidgetValue("outfitList","position x",1200)

def showOutfitList():
     gui.setWidgetValue("animationList","position x",1200)
     gui.setWidgetValue("outfitList","position x",-20)

def cameraFocus():
    target = heroin.getBone(logic.getGlobalVariable("cameraFocusBone")).getWorldPosition()
    if mouseLookRoot.getDistance(target) > 0.1:
     mouseLookRoot.setPosition(lerp(mouseLookRoot.position, target, 0.1))

def setActionSound(actionName,actionStage):
     global currentActionSound
     soundPath = "" if actionName == "idle" else "voice/"+actionName+str(actionStage)+".mp3"
     if soundPath == currentActionSound:
          return
     if currentActionSound:
          logic.Audio.stop({"path": currentActionSound})
     currentActionSound = soundPath
     if currentActionSound:
          logic.playSound(currentActionSound,None,{"spatial":False,"loop":True,"ignoreMissing":True})

def setActionStage(stage):
     logic.setGlobalVariable("currenActionStage",stage)
     if stage == 3:
          heroin._lastFinishedActionName = ""
          male._lastFinishedActionName = ""

def setAction():
     logic.setGlobalVariable("currenActionStage",1)
     logic.setGlobalVariable("currenAction",self.getVariable("action"))
     if self.hasVariable("hidePanty"):
          logic.setGlobalVariable("cameraFocusBone","pussy_front")
          target = logic.getObjectByTag("heroin")
          if target.mesh["panty1"].visible:
               target.setMeshVisible("panty1",False)
     else:
          logic.setGlobalVariable("cameraFocusBone","head")
               





          
     if logic.getGlobalVariable("currenAction") == "idle":
          logic.getObjectByTag("male").position.x = 200
     else:
          logic.getObjectByTag("male").position.x = 0
     setActionStage(logic.getGlobalVariable("currenActionStage"))
     
def addActionStage():
     maxStage = int(maxIdleAnimations) if logic.getGlobalVariable("currenAction") == "idle" else 4
     if maxStage < 1:
          maxStage = 1
     stage = logic.getGlobalVariable("currenActionStage")+1
     setActionStage(1 if stage > maxStage else stage)

def subActionStage():
     maxStage = int(maxIdleAnimations) if logic.getGlobalVariable("currenAction") == "idle" else 4
     if maxStage < 1:
          maxStage = 1
     stage = logic.getGlobalVariable("currenActionStage")-1
     setActionStage(maxStage if stage < 1 else stage)
def setOutfitMesh():
     part = self.getVariable("part")
     mesh = self.getVariable("mesh")
     outfitId = int(self.getVariable("ID"))
     unlockedOutfits = logic.globalvar["unlockedOutfits"]
     outfitKey = str(outfitId)

     if outfitId >= 6 and unlockedOutfits.get(outfitKey, False) == False:
          if logic.globalvar["totalScore"] < outfitCost:
               print("This outfit costs " + str(outfitCost) + " points. Current score: " + str(logic.globalvar["totalScore"]))
               return

          logic.globalvar["totalScore"] -= outfitCost
          unlockedOutfits[outfitKey] = True
          logic.globalvar["unlockedOutfits"] = unlockedOutfits
          print("Outfit unlocked. Remaining score: " + str(logic.globalvar["totalScore"]))

     if part == "accessory":
          heroin.replaceMesh("models/heroinOutfits/heroinOutfits", mesh, "accessory1")
     if part == "hair":
          heroin.replaceMesh("models/heroinOutfits/heroinOutfits", mesh, "hair1")
     if part == "upper":
          heroin.replaceMesh("models/heroinOutfits/heroinOutfits", mesh, "upper1")
     if part == "lower":
          heroin.replaceMesh("models/heroinOutfits/heroinOutfits", mesh, "lower1")
     if part == "panty":
          heroin.replaceMesh("models/heroinOutfits/heroinOutfits", mesh, "panty1")
     if part == "foot":
          heroin.replaceMesh("models/heroinOutfits/heroinOutfits", mesh, "foot1")

def setInterface():
     gui.removeInterface("animation")
     gui.removeInterface("outfit")

     if self.getVariable("interface") == "anim":
          gui.addInterface("animation")
     if self.getVariable("interface") == "outfit":
          gui.addInterface("outfit")


def buttonSFX():
     if gui.widgetClicked(self,"over"):
          if doOnce():
               logic.playSound("GUI/over.wav",None,False)
