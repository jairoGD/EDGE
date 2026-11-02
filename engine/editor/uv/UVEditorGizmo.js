export function hitUVGizmo(point,gizmo,toPixel) {
    if(!gizmo||gizmo.tool==='dynamic')return null;
    const p=toPixel(gizmo.pivot),x=point[0]-p[0],y=point[1]-p[1];
    if(gizmo.tool==='rotate')return Math.abs(Math.hypot(x,y)-52)<9?'all':null;
    if(Math.abs(x)<10&&Math.abs(y)<10)return'all';
    if(x>10&&x<78&&Math.abs(y)<9)return'u';
    if(y<-10&&y>-78&&Math.abs(x)<9)return'v';return null;
}

export function drawUVGizmo(ctx,gizmo,toPixel) {
    if(!gizmo||gizmo.tool==='dynamic')return;
    const [x,y]=toPixel(gizmo.pivot);
    ctx.save();ctx.lineWidth=2;
    if(gizmo.tool==='rotate'){
        ctx.beginPath();ctx.arc(x,y,52,0,Math.PI*2);ctx.strokeStyle='#ffd470';ctx.stroke();
    }else{
        for(const [dx,dy,color,label]of [[70,0,'#ff6666','U'],[0,-70,'#72e58a','V']]){
            ctx.strokeStyle=color;ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+dx,y+dy);ctx.stroke();
            if(gizmo.tool==='scale')ctx.fillRect(x+dx-4,y+dy-4,8,8);
            else{ctx.beginPath();ctx.moveTo(x+dx,y+dy);ctx.lineTo(x+dx-(dx?10:5),y+dy+(dy?10:-5));ctx.lineTo(x+dx-(dx?10:-5),y+dy+(dy?10:5));ctx.closePath();ctx.fill();}
            ctx.font='11px sans-serif';ctx.fillText(label,x+dx+6,y+dy-6);
        }
    }
    ctx.fillStyle='#fff0b0';ctx.strokeStyle='#171717';ctx.fillRect(x-4,y-4,8,8);ctx.strokeRect(x-4,y-4,8,8);ctx.restore();
}
