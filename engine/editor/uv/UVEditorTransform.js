import { collectUVEdges } from './UVEditorData.js?v=3';

export function uvSelectionPivot(handles,selected,mode='median',active=-1) {
    const ids=[...selected].filter(id=>handles[id]);
    if(!ids.length)return null;
    if(mode==='active'){
        const activeIds=(Array.isArray(active)?active:[active]).filter(id=>selected.has(id)&&handles[id]);
        if(!activeIds.length)activeIds.push(ids.at(-1));
        return activeIds.reduce((sum,id)=>[sum[0]+handles[id].uv[0]/activeIds.length,sum[1]+handles[id].uv[1]/activeIds.length],[0,0]);
    }
    return ids.reduce((sum,id)=>[sum[0]+handles[id].uv[0]/ids.length,sum[1]+handles[id].uv[1]/ids.length],[0,0]);
}

export function transformUVSelection(data,handles,selected,{tool,pivotMode='median',active=-1,du=0,dv=0,angle=0,sx=1,sy=1,aspect=1}) {
    const median=uvSelectionPivot(handles,selected,pivotMode,active);
    if(!median)return;
    const pivots=new Map();
    if(pivotMode==='individual') {
        const neighbors=handles.map(()=>[]);
        collectUVEdges(data,handles).forEach(({a,b})=>{if(selected.has(a)&&selected.has(b)){neighbors[a].push(b);neighbors[b].push(a);}});
        const pending=new Set(selected);
        while(pending.size){const group=[],queue=[pending.values().next().value];
            while(queue.length){const id=queue.pop();if(!pending.delete(id))continue;group.push(id);queue.push(...neighbors[id]);}
            const center=uvSelectionPivot(handles,new Set(group));group.forEach(id=>pivots.set(id,center));
        }
    }
    for(const id of selected){
        const h=handles[id];if(!h)continue;
        const p=pivots.get(id)||median,x=(h.uv[0]-p[0])*aspect,y=h.uv[1]-p[1];
        const uv=tool==='rotate'?[p[0]+(x*Math.cos(angle)-y*Math.sin(angle))/aspect,p[1]+x*Math.sin(angle)+y*Math.cos(angle)]
            :tool==='scale'?[p[0]+(h.uv[0]-p[0])*sx,p[1]+y*sy]:[h.uv[0]+du,h.uv[1]+dv];
        for(const c of h.corners)data.faces[c.face].uvs[c.corner]=[...uv];
    }
}

export function uvTransformParameters(tool,start,point,pivot,axis=null,snap=false,step=0.05) {
    const round=(value,increment)=>Math.round(value/increment)*increment;
    if(tool==='translate')return {du:axis==='v'?0:snap?round(point.uv[0]-start.uv[0],step):point.uv[0]-start.uv[0],
        dv:axis==='u'?0:snap?round(point.uv[1]-start.uv[1],step):point.uv[1]-start.uv[1]};
    if(tool==='rotate'){
        let angle=-(Math.atan2(point.pixel[1]-pivot[1],point.pixel[0]-pivot[0])-Math.atan2(start.pixel[1]-pivot[1],start.pixel[0]-pivot[0]));
        if(snap)angle=round(angle,Math.PI/12);return{angle};
    }
    const dx=start.pixel[0]-pivot[0],dy=start.pixel[1]-pivot[1],length=Math.hypot(dx,dy);
    const uniform=length>8?((point.pixel[0]-pivot[0])*dx+(point.pixel[1]-pivot[1])*dy)/(length*length)
        :1+(point.pixel[0]-start.pixel[0]-point.pixel[1]+start.pixel[1])/120;
    let sx=axis==='v'?1:axis==='u'&&Math.abs(dx)>8?(point.pixel[0]-pivot[0])/dx:uniform;
    let sy=axis==='u'?1:axis==='v'&&Math.abs(dy)>8?(point.pixel[1]-pivot[1])/dy:uniform;
    if(snap){sx=1+round(sx-1,0.1);sy=1+round(sy-1,0.1);}return{sx,sy};
}
