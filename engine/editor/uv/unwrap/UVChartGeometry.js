import earcut from '../../../extras/lib/earcut.js';

export const sub=(a,b)=>a.map((v,i)=>v-b[i]);
export const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const norm=a=>Math.hypot(...a);
export const unit=a=>{const d=norm(a)||1;return a.map(v=>v/d);};
export const edgeKey=(a,b)=>a<b?`${a}:${b}`:`${b}:${a}`;

export function polygonNormal(data,id){
    const vertices=data.faces[id].vertices,n=[0,0,0];
    vertices.forEach((v,i)=>{const p=data.vertices[v],q=data.vertices[vertices[(i+1)%vertices.length]];
        n[0]+=(p[1]-q[1])*(p[2]+q[2]);n[1]+=(p[2]-q[2])*(p[0]+q[0]);n[2]+=(p[0]-q[0])*(p[1]+q[1]);});
    return n;
}

export function projectionBasis(n){
    n=unit(n);const u=unit(cross(Math.abs(n[1])<0.9?[0,1,0]:[1,0,0],n));
    return [u,cross(n,u)];
}

function triangulate(data,id){
    const face=data.faces[id],n=polygonNormal(data,id),axis=n.map(Math.abs).indexOf(Math.max(...n.map(Math.abs)));
    const points=face.vertices.flatMap(v=>data.vertices[v].filter((_,i)=>i!==axis));
    const indices=earcut(points),triangles=[];
    for(let i=0;i<indices.length;i+=3){
        const t=indices.slice(i,i+3),p=t.map(c=>data.vertices[face.vertices[c]]);
        const tn=cross(sub(p[1],p[0]),sub(p[2],p[0]));
        if(norm(tn)<=1e-16)continue;
        if(dot(tn,n)<0)[t[1],t[2]]=[t[2],t[1]];
        triangles.push(t);
    }
    return triangles;
}

// Weld *corners*, never mesh vertex IDs. A longitudinal cylinder seam must
// duplicate its endpoints even though all faces still belong to one chart.
export function buildUVCharts(data,ids){
    const parent=[],offsets=new Map(),owners=new Map(),neighbors=new Map(ids.map(id=>[id,[]]));
    const find=x=>{while(parent[x]!==x){parent[x]=parent[parent[x]];x=parent[x];}return x;};
    const join=(a,b)=>{parent[find(a)]=find(b);};
    for(const id of ids){const f=data.faces[id];offsets.set(id,parent.length);
        f.vertices.forEach((a,i)=>{parent.push(parent.length);const b=f.vertices[(i+1)%f.vertices.length],k=edgeKey(a,b);
            if(!owners.has(k))owners.set(k,[]);owners.get(k).push({id,i,a,b});});}
    const seams=new Set(data.seams||[]),boundary=new Set();
    for(const [key,list] of owners){
        if(list.length===2&&!seams.has(key)&&list[0].a===list[1].b&&list[0].b===list[1].a){
            const [a,b]=list,fa=data.faces[a.id],fb=data.faces[b.id],oa=offsets.get(a.id),ob=offsets.get(b.id);
            join(oa+a.i,ob+(b.i+1)%fb.vertices.length);join(oa+(a.i+1)%fa.vertices.length,ob+b.i);
            neighbors.get(a.id).push(b.id);neighbors.get(b.id).push(a.id);
        }else for(const e of list){const o=offsets.get(e.id);boundary.add(o+e.i);boundary.add(o+(e.i+1)%data.faces[e.id].vertices.length);}
    }
    const pending=new Set(ids),charts=[];
    while(pending.size){
        const queue=[pending.values().next().value];pending.delete(queue[0]);
        for(let i=0;i<queue.length;i++)for(const next of neighbors.get(queue[i]))if(pending.delete(next))queue.push(next);
        const roots=new Map(),positions=[],corners=[],triangles=[],boundaryNodes=new Set();
        for(const id of queue){const f=data.faces[id],o=offsets.get(id),nodes=f.vertices.map((v,c)=>{
            const root=find(o+c);if(!roots.has(root)){roots.set(root,positions.length);positions.push([...data.vertices[v]]);}
            const node=roots.get(root);corners.push({face:id,corner:c,node});if(boundary.has(o+c))boundaryNodes.add(node);return node;
        });
            for(const t of triangulate(data,id))triangles.push(t.map(c=>nodes[c]));
        }
        // Normalize local coordinates to keep the solvers stable for tiny/huge meshes.
        const origin=positions[0],relative=positions.map(p=>sub(p,origin));
        let scale=0;for(const p of relative)scale=Math.max(scale,norm(p));scale=scale||1;
        charts.push({faces:queue,positions:relative.map(p=>p.map(v=>v/scale)),scale,corners,triangles,boundary:boundaryNodes});
    }
    return charts;
}

export function packUVGroups(data,groups){
    if(!groups.length)return;
    const columns=Math.ceil(Math.sqrt(groups.length)),rows=Math.ceil(groups.length/columns),cw=1/columns,ch=1/rows;
    const margin=Math.min(0.02,Math.min(cw,ch)*0.08);
    const bounds=groups.map(group=>{let x=Infinity,y=Infinity,maxX=-Infinity,maxY=-Infinity;
        for(const id of group)for(const uv of data.faces[id].uvs){x=Math.min(x,uv[0]);y=Math.min(y,uv[1]);maxX=Math.max(maxX,uv[0]);maxY=Math.max(maxY,uv[1]);}
        return{x,y,w:maxX-x,h:maxY-y};});
    let scale=Infinity;
    for(const b of bounds)scale=Math.min(scale,(cw-2*margin)/Math.max(b.w,1e-12),(ch-2*margin)/Math.max(b.h,1e-12));
    groups.forEach((group,i)=>{const b=bounds[i],x=(i%columns)*cw+(cw-b.w*scale)/2,y=Math.floor(i/columns)*ch+(ch-b.h*scale)/2;
        for(const id of group)data.faces[id].uvs=data.faces[id].uvs.map(uv=>[x+(uv[0]-b.x)*scale,y+(uv[1]-b.y)*scale]);});
}
