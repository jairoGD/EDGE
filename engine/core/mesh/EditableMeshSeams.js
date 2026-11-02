export const editableSeamKey=(a,b)=>a<b?`${a}:${b}`:`${b}:${a}`;

export function getEditableSeamKeys(data){return new Set(data.seams||[]);}

export function pruneEditableSeams(data){
    if(!Array.isArray(data.seams))return;
    const existing=new Set();
    for(const face of data.faces)face.vertices.forEach((a,i)=>existing.add(editableSeamKey(a,face.vertices[(i+1)%face.vertices.length])));
    data.seams=[...new Set(data.seams)].filter(key=>existing.has(key));
}

export function setEditableSeams(data,edges,marked){
    const seams=getEditableSeamKeys(data);let changed=false;
    for(const {a,b} of edges){const key=editableSeamKey(a,b);
        if(marked&&!seams.has(key)){seams.add(key);changed=true;}
        else if(!marked&&seams.delete(key))changed=true;
    }
    if(changed){data.seams=[...seams];pruneEditableSeams(data);}return changed;
}

export function splitEditableSeams(data,chains){
    if(!data.seams)return;
    data.seams=data.seams.flatMap(key=>{
        const chain=chains.get(key);return chain?chain.slice(1).map((id,i)=>editableSeamKey(chain[i],id)):[key];
    });pruneEditableSeams(data);
}

export function remapEditableSeams(data,mapping){
    if(!data.seams)return;
    data.seams=data.seams.flatMap(key=>{const [a,b]=key.split(':').map(Number),na=mapping.get(a),nb=mapping.get(b);
        return na===undefined||nb===undefined||na===nb?[]:[editableSeamKey(na,nb)];});
    pruneEditableSeams(data);
}

export function copyEditableSeams(data,mapping,source=data.seams){
    if(!source)return;
    const copies=[...source].flatMap(key=>{const [a,b]=key.split(':').map(Number);
        return mapping.has(a)&&mapping.has(b)?[editableSeamKey(mapping.get(a),mapping.get(b))]:[];});
    data.seams=[...(data.seams||[]),...copies];pruneEditableSeams(data);
}

// Face islands connected through unmarked manifold edges only.
export function splitFacesAtSeams(data,ids){
    const seams=getEditableSeamKeys(data),owners=new Map(),neighbors=new Map(ids.map(id=>[id,[]]));
    for(const id of ids){const face=data.faces[id];face.vertices.forEach((a,i)=>{
        const key=editableSeamKey(a,face.vertices[(i+1)%face.vertices.length]);
        if(!owners.has(key))owners.set(key,[]);owners.get(key).push(id);
    });}
    for(const [key,faces]of owners)if(faces.length===2&&!seams.has(key)){
        neighbors.get(faces[0]).push(faces[1]);neighbors.get(faces[1]).push(faces[0]);
    }
    const pending=new Set(ids),groups=[];
    while(pending.size){const group=[],queue=[pending.values().next().value];
        while(queue.length){const id=queue.pop();if(!pending.delete(id))continue;group.push(id);queue.push(...neighbors.get(id));}
        groups.push(group);
    }return groups;
}
