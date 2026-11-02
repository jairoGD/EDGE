const keyOf=(a,b)=>a<b?`${a}:${b}`:`${b}:${a}`;

// Use UV corner identities, not just mesh vertex IDs: neither chain nor loop
// selection is allowed to cross a UV seam or a face hidden by the 3D filter.
function topology(data,handles){
    const corners=new Map(),edges=[],byKey=new Map(),incident=handles.map(()=>[]),faces=new Map();
    handles.forEach((handle,id)=>handle.corners.forEach(c=>corners.set(`${c.face}:${c.corner}`,id)));
    data.faces.forEach((face,index)=>{
        const ids=face.vertices.map((_,corner)=>corners.get(`${index}:${corner}`));
        if(ids.some(id=>id===undefined))return;
        faces.set(index,ids);
        ids.forEach((a,side)=>{const b=ids[(side+1)%ids.length],key=keyOf(a,b);
            if(!byKey.has(key)){byKey.set(key,edges.length);incident[a].push(edges.length);incident[b].push(edges.length);edges.push({a,b,faces:[]});}
            edges[byKey.get(key)].faces.push(index);
        });
    });return{edges,byKey,incident,faces};
}

export function collectUVVertexChain(data,handles,start,{previous=-1,direction=null}={}){
    if(!handles[start])return[];
    const t=topology(data,handles),neighbors=t.incident[start].map(index=>{
        const edge=t.edges[index],id=edge.a===start?edge.b:edge.a;
        const v=handles[id].uv.map((value,i)=>value-handles[start].uv[i]),length=Math.hypot(...v);
        return{id,index,v:v.map(value=>value/(length||1))};
    });
    if(!neighbors.length)return[start];
    const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
    let first=neighbors.find(n=>n.id===previous),second=null;
    if(!first&&direction&&Math.hypot(...direction)>1e-8){const length=Math.hypot(...direction),d=direction.map(v=>v/length);
        first=neighbors.reduce((best,n)=>dot(n.v,d)>dot(best.v,d)?n:best,neighbors[0]);}
    if(!first){let best=-Infinity;
        for(let i=0;i<neighbors.length;i++)for(let j=i+1;j<neighbors.length;j++){
            const alignment=-dot(neighbors[i].v,neighbors[j].v);
            if(alignment>best){best=alignment;first=neighbors[i];second=neighbors[j];}
        }
        if(best<0.8)second=null;
    }
    first ||= neighbors[0];
    if(!second)second=neighbors.filter(n=>n!==first).sort((a,b)=>dot(first.v,a.v)-dot(first.v,b.v))[0];
    if(second&&dot(first.v,second.v)>-0.8)second=null;
    const selected=new Set([start]);
    for(const seed of [first,second].filter(Boolean)){
        let from=start,current=seed.id,edgeIndex=seed.index;
        while(!selected.has(current)){
            selected.add(current);
            const incoming=handles[current].uv.map((v,i)=>v-handles[from].uv[i]),length=Math.hypot(...incoming)||1;
            const candidates=t.incident[current].filter(index=>index!==edgeIndex).map(index=>{
                const edge=t.edges[index],id=edge.a===current?edge.b:edge.a,v=handles[id].uv.map((value,i)=>value-handles[current].uv[i]);
                const straight=dot(v,incoming)/((Math.hypot(...v)||1)*length);
                const opposite=!edge.faces.some(face=>t.edges[edgeIndex].faces.includes(face));
                return{id,index,straight,opposite};
            }).filter(c=>c.straight>=0.8||c.opposite&&t.incident[current].length===4)
                .sort((a,b)=>Number(b.opposite)-Number(a.opposite)||b.straight-a.straight);
            const next=candidates[0];if(!next)break;
            from=current;current=next.id;edgeIndex=next.index;
        }
    }return[...selected];
}

export function collectUVFaceLoop(data,handles,startPair){
    if(startPair.length!==2)return[];
    const t=topology(data,handles),startIndex=t.byKey.get(keyOf(...startPair));
    if(startIndex===undefined)return[];
    const selected=new Set();
    for(const firstFace of t.edges[startIndex].faces){
        let faceIndex=firstFace,entry=startIndex;
        while(!selected.has(faceIndex)){
            selected.add(faceIndex);const ids=t.faces.get(faceIndex);if(ids.length!==4)break;
            const side=ids.findIndex((a,i)=>t.byKey.get(keyOf(a,ids[(i+1)%4]))===entry);
            if(side<0)break;
            const opposite=t.byKey.get(keyOf(ids[(side+2)%4],ids[(side+3)%4]));
            const edge=t.edges[opposite];if(edge.faces.length!==2)break;
            faceIndex=edge.faces.find(index=>index!==faceIndex);entry=opposite;
        }
    }return[...selected];
}
