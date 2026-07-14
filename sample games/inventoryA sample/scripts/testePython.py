from edge import logic, Input, Time, State
player = logic.getObjectByTag("Player")

def start():
    
    print(player.getBone("root").getWorldPosition())
    

    
     




def update():
    player.getBone("head").setWorldPosition(0,0,0)
