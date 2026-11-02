import { uvBounds, collectUVEdges } from './UVEditorData.js?v=3';
import { drawUVGizmo } from './UVEditorGizmo.js?v=1';

export function createUVEditorCanvas(canvas, {windowRef, getData, getHandles, getSelection, getImage, getBox, getGizmo=()=>null, getVisibleFaces=()=>null}) {
    const ctx=canvas.getContext('2d');
    const view={u:0.5,v:0.5,scale:200,width:1,height:1};
    let frame=0, needsFit=true;
    const aspect=()=>getImage()?.naturalWidth/getImage()?.naturalHeight || 1;
    const toPixel=uv=>[view.width/2+(uv[0]-view.u)*view.scale*aspect(),view.height/2-(uv[1]-view.v)*view.scale];
    const fromPixel=p=>[view.u+(p[0]-view.width/2)/(view.scale*aspect()),view.v-(p[1]-view.height/2)/view.scale];
    function fitNow() {
        const b=uvBounds(getHandles());
        const minU=Math.min(0,b.minU),maxU=Math.max(1,b.maxU),minV=Math.min(0,b.minV),maxV=Math.max(1,b.maxV);
        view.u=(minU+maxU)/2;view.v=(minV+maxV)/2;
        view.scale=Math.max(1,Math.min((view.width-60)/((maxU-minU)*aspect()),(view.height-60)/(maxV-minV)));
        needsFit=false;
    }
    function draw() {
        frame=0;
        if (!ctx) return;
        const rect=canvas.getBoundingClientRect();
        if (rect.width<1 || rect.height<1) return;
        view.width=rect.width;view.height=rect.height;
        const dpr=Math.min(2,windowRef.devicePixelRatio||1);
        const width=Math.round(rect.width*dpr),height=Math.round(rect.height*dpr);
        if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
        ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,rect.width,rect.height);
        ctx.fillStyle='#191c22';ctx.fillRect(0,0,rect.width,rect.height);
        if(needsFit)fitNow();
        const lower=toPixel([0,0]),upper=toPixel([1,1]),tileWidth=upper[0]-lower[0],tileHeight=lower[1]-upper[1];
        for(let y=0;y<8;y++)for(let x=0;x<8;x++){
            ctx.fillStyle=(x+y)%2?'#373c45':'#2b3038';
            ctx.fillRect(lower[0]+x*tileWidth/8,upper[1]+y*tileHeight/8,tileWidth/8,tileHeight/8);
        }
        const image=getImage();if(image)ctx.drawImage(image,lower[0],upper[1],tileWidth,tileHeight);
        const a=fromPixel([0,view.height]),b=fromPixel([view.width,0]);
        const step=view.scale<80?1:0.25;
        ctx.beginPath();ctx.strokeStyle='#ffffff18';ctx.lineWidth=1;
        for(let u=Math.floor(a[0]/step)*step,n=0;u<=b[0]&&n<200;u+=step,n++){
            const x=toPixel([u,0])[0];ctx.moveTo(x,0);ctx.lineTo(x,view.height);
        }
        for(let v=Math.floor(a[1]/step)*step,n=0;v<=b[1]&&n<200;v+=step,n++){
            const y=toPixel([0,v])[1];ctx.moveTo(0,y);ctx.lineTo(view.width,y);
        }
        ctx.stroke();ctx.strokeStyle='#aab4c4';ctx.strokeRect(lower[0],upper[1],tileWidth,tileHeight);
        const handles=getHandles(),selected=getSelection(),selectedCorners=new Set();
        for(const id of selected)for(const c of handles[id]?.corners||[])selectedCorners.add(`${c.face}:${c.corner}`);
        const faces=getData()?.faces||[],visibleFaces=getVisibleFaces();
        faces.forEach((face,index)=>{
            if(visibleFaces&&!visibleFaces.has(index))return;
            if(!face.vertices.every((_,corner)=>selectedCorners.has(`${index}:${corner}`)))return;
            ctx.beginPath();face.uvs.forEach((uv,i)=>{const p=toPixel(uv);i?ctx.lineTo(...p):ctx.moveTo(...p);});
            ctx.closePath();ctx.fillStyle='#ffad3333';ctx.fill();
        });
        ctx.beginPath();
        for(const [index,face] of faces.entries()){
            if(visibleFaces&&!visibleFaces.has(index))continue;
            face.uvs.forEach((uv,i)=>{const p=toPixel(uv);i?ctx.lineTo(...p):ctx.moveTo(...p);});ctx.closePath();
        }
        ctx.strokeStyle='#b5cce4';ctx.lineWidth=1.2;ctx.stroke();
        ctx.beginPath();
        for(const edge of collectUVEdges(getData(),handles))if(selected.has(edge.a)&&selected.has(edge.b)){
            ctx.moveTo(...toPixel(handles[edge.a].uv));ctx.lineTo(...toPixel(handles[edge.b].uv));
        }
        ctx.strokeStyle='#ffb947';ctx.lineWidth=2.5;ctx.stroke();
        // Small black backing makes UV points readable on any background texture.
        handles.forEach((handle,id)=>{
            const p=toPixel(handle.uv),size=selected.has(id)?4:2.5;
            ctx.fillStyle='#111';ctx.fillRect(p[0]-size-1,p[1]-size-1,size*2+2,size*2+2);
            ctx.fillStyle=selected.has(id)?'#ffb947':'#e1edf9';ctx.fillRect(p[0]-size,p[1]-size,size*2,size*2);
        });
        drawUVGizmo(ctx,getGizmo(),toPixel);
        const box=getBox();if(box){ctx.strokeStyle='#ffb947';ctx.setLineDash([4,3]);ctx.strokeRect(box.x,box.y,box.w,box.h);ctx.setLineDash([]);}
        ctx.fillStyle='#b7c0cd';ctx.font='11px sans-serif';ctx.fillText('0, 0',lower[0]+4,lower[1]-5);ctx.fillText('1, 1',upper[0]+4,upper[1]+12);
    }
    function schedule(){if(!frame)frame=windowRef.requestAnimationFrame(draw);}
    return {view,toPixel,fromPixel,draw,schedule,fit(){needsFit=true;schedule();},
        dispose(){if(frame)windowRef.cancelAnimationFrame(frame);frame=0;}};
}
