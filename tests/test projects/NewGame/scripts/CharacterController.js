const [idle,run] = [0,1];
var  State = idle;

function update() {
    


    

    const horizontal =
        (edge.Input.down('left'))- (edge.Input.down('right'));

    const vertical =
         (edge.Input.down('down')) -(edge.Input.down('up'));

    


    switch (State) {
    case idle:
        edge.playAction(this,"hero_hero_idle");
        

        if(horizontal != 0 || vertical != 0)State = run;
        break;

    case run:
        edge.playAction(this,"hero_hero_run",2.5);
        edge.Character.characterController(this, {
        horizontal: horizontal,
        vertical: vertical,
        moveSpeed: 6.5,
        relativeBy: '@camera',
        forwardAxis: 'Z',
        turnSpeed: 10.0,
    });

         if(horizontal == 0 && vertical == 0)State = idle;
        break;
        
    default:
        console.log("desconhecido");
    }






    
    
}

