// Local projection and quad-rectification algorithms. Follow Active Quads
// reference: Blender scripts/startup/bl_operators/uvcalc_follow_active.py.
// This implementation operates directly on EDGE polygon corners.
import { getEditableSeamKeys, splitFacesAtSeams } from '../../core/mesh/EditableMeshSeams.js?v=1';
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const length=a=>Math.hypot(...a);
const unit=a=>{const n=length(a)||1;return a.map(v=>v/n);};
const key=(a,b)=>a<b?`${a}:${b}`:`${b}:${a}`;
const distance=(data,a,b)=>length(sub(data.vertices[a],data.vertices[b]));

function normal(data,face){
    const n=[0,0,0];
    face.vertices.forEach((id,i)=>{const p=data.vertices[id],q=data.vertices[face.vertices[(i+1)%face.vertices.length]];
        n[0]+=(p[1]-q[1])*(p[2]+q[2]);n[1]+=(p[2]-q[2])*(p[0]+q[0]);n[2]+=(p[0]-q[0])*(p[1]+q[1]);});return n;
}

function packGroups(data,groups){
    const columns=Math.ceil(Math.sqrt(groups.length)),rows=Math.ceil(groups.length/columns),cw=1/columns,ch=1/rows;
    const margin=Math.min(0.02,Math.min(cw,ch)*0.08);
    const bounds=groups.map(group=>{const b={x:Infinity,y:Infinity,maxX:-Infinity,maxY:-Infinity};
        for(const id of group)for(const uv of data.faces[id].uvs){b.x=Math.min(b.x,uv[0]);b.y=Math.min(b.y,uv[1]);b.maxX=Math.max(b.maxX,uv[0]);b.maxY=Math.max(b.maxY,uv[1]);}
        return{...b,w:b.maxX-b.x,h:b.maxY-b.y};});
    let scale=Infinity;
    for(const b of bounds)scale=Math.min(scale,(cw-2*margin)/Math.max(b.w,1e-9),(ch-2*margin)/Math.max(b.h,1e-9));
    groups.forEach((group,i)=>{const b=bounds[i],x=(i%columns)*cw+(cw-b.w*scale)/2,y=Math.floor(i/columns)*ch+(ch-b.h*scale)/2;
        for(const id of group)data.faces[id].uvs=data.faces[id].uvs.map(uv=>[x+(uv[0]-b.x)*scale,y+(uv[1]-b.y)*scale]);});
}

function projectPlanarGroup(data,ids){
    const normals=ids.map(id=>normal(data,data.faces[id]));
    let n=normals.reduce((sum,v)=>sum.map((value,i)=>value+v[i]),[0,0,0]);
    if(length(n)<1e-9)n=normals.reduce((best,v)=>length(v)>length(best)?v:best,[0,0,1]);
    n=unit(n);const u=unit(cross(Math.abs(n[1])<0.9?[0,1,0]:[1,0,0],n)),v=cross(n,u);
    for(const id of ids)data.faces[id].uvs=data.faces[id].vertices.map(vertex=>[dot(data.vertices[vertex],u),dot(data.vertices[vertex],v)]);
}

function planar(data,ids){
    const groups=getEditableSeamKeys(data).size?splitFacesAtSeams(data,ids):[ids];
    groups.forEach(group=>projectPlanarGroup(data,group));packGroups(data,groups);return ids;
}

function box(data,ids){
    const groups=new Map();
    for(const id of ids){const face=data.faces[id],n=normal(data,face),axis=n.map(Math.abs).indexOf(Math.max(...n.map(Math.abs))),sign=n[axis]>=0?1:-1;
        const group=`${axis}:${sign}`;if(!groups.has(group))groups.set(group,[]);groups.get(group).push(id);
        face.uvs=face.vertices.map(vertex=>{const p=data.vertices[vertex];return axis===0?[-sign*p[2],p[1]]:axis===1?[p[0],-sign*p[2]]:[sign*p[0],p[1]];});
    }
    const islands=getEditableSeamKeys(data).size?[...groups.values()].flatMap(group=>splitFacesAtSeams(data,group)):[...groups.values()];
    packGroups(data,islands);return ids;
}

function rectify(data,ids,activeFace){
    const pending=new Set(ids.filter(id=>data.faces[id].vertices.length===4)),owners=new Map(),original=new Map();
    for(const id of pending){const face=data.faces[id];original.set(id,face.uvs.map(uv=>[...uv]));
        face.vertices.forEach((a,i)=>{const k=key(a,face.vertices[(i+1)%4]);if(!owners.has(k))owners.set(k,[]);owners.get(k).push(id);});}
    const continuous=(a,b,v)=>{const p=original.get(a)[data.faces[a].vertices.indexOf(v)],q=original.get(b)[data.faces[b].vertices.indexOf(v)];return Math.hypot(p[0]-q[0],p[1]-q[1])<1e-6;};
    const groups=[],seams=getEditableSeamKeys(data);
    while(pending.size){const seed=pending.has(activeFace)?activeFace:pending.values().next().value,face=data.faces[seed],v=face.vertices;
        const width=Math.max(1e-9,(distance(data,v[0],v[1])+distance(data,v[3],v[2]))/2),height=Math.max(1e-9,(distance(data,v[1],v[2])+distance(data,v[0],v[3]))/2);
        face.uvs=[[0,0],[width,0],[width,height],[0,height]];
        const queue=[seed],group=[seed];pending.delete(seed);
        for(let cursor=0;cursor<queue.length;cursor++){
            const current=queue[cursor],f=data.faces[current];
            f.vertices.forEach((a,side)=>{const b=f.vertices[(side+1)%4],adjacent=owners.get(key(a,b));
                if(seams.has(key(a,b)))return;
                if(adjacent.length!==2)return;
                const next=adjacent.find(id=>id!==current);
                if(!pending.has(next)||(!Array.isArray(data.seams)&&(!continuous(current,next,a)||!continuous(current,next,b))))return;
                const nf=data.faces[next],na=nf.vertices.indexOf(a),nb=nf.vertices.indexOf(b);
                const oa=[(na+1)%4,(na+3)%4].find(i=>i!==nb),ob=[(nb+1)%4,(nb+3)%4].find(i=>i!==na);
                const p=f.uvs[side],q=f.uvs[(side+1)%4],dx=q[0]-p[0],dy=q[1]-p[1],uvLength=Math.hypot(dx,dy)||1;
                let direction=[-dy/uvLength,dx/uvLength];
                const center=f.uvs.reduce((sum,uv)=>[sum[0]+uv[0]/4,sum[1]+uv[1]/4],[0,0]);
                if(direction[0]*(center[0]-(p[0]+q[0])/2)+direction[1]*(center[1]-(p[1]+q[1])/2)>0)direction=direction.map(v=>-v);
                const height=(distance(data,a,nf.vertices[oa])+distance(data,b,nf.vertices[ob]))/2*uvLength/Math.max(distance(data,a,b),1e-9);
                nf.uvs[na]=[...p];nf.uvs[nb]=[...q];nf.uvs[oa]=p.map((value,i)=>value+direction[i]*height);nf.uvs[ob]=q.map((value,i)=>value+direction[i]*height);
                pending.delete(next);queue.push(next);group.push(next);
            });
        }groups.push(group);
    }
    if(groups.length)packGroups(data,groups);return groups.flat();
}

export const UV_UNWRAP_METHODS=[
    {id:'planar',label:'Planar Projection'},
    {id:'box',label:'Box Projection'},
    {id:'rectify',label:'Rectify Quads (Follow Active)'},
    {id:'reset',label:'Reset Faces (0–1)'}
];

export function unwrapEditableUVs(data,faceIndices,method,{activeFace=-1}={}){
    const ids=[...new Set(faceIndices)].filter(id=>data.faces[id]?.vertices.length>=3);
    if(!ids.length)return[];
    if(method==='planar')return planar(data,ids);
    if(method==='box')return box(data,ids);
    if(method==='rectify')return rectify(data,ids,activeFace);
    if(method!=='reset')return[];
    for(const id of ids){const face=data.faces[id],n=face.vertices.length;
        face.uvs=n===4?[[0,0],[1,0],[1,1],[0,1]]:n===3?[[0,0],[1,0],[0,1]]
            :Array.from({length:n},(_,i)=>[0.5+0.5*Math.cos(2*Math.PI*i/n),0.5+0.5*Math.sin(2*Math.PI*i/n)]);
    }return ids;
}
