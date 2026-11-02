// UVs belong to polygon corners. Merge handles only when both the mesh vertex
// and UV coordinate match, so dragging never welds an existing UV seam.
export function collectUVHandles(data, faceIndices = null) {
    const handles = [], byKey = new Map();
    data?.faces?.forEach((face, faceIndex) => { if(faceIndices&&!faceIndices.has(faceIndex))return;
        face.vertices.forEach((vertex, corner) => {
        const uv = face.uvs?.[corner] || [0, 0];
        const key = `${vertex}:${uv[0]}:${uv[1]}`;
        if (!byKey.has(key)) { byKey.set(key, handles.length); handles.push({ uv: [...uv], corners: [] }); }
        handles[byKey.get(key)].corners.push({ face: faceIndex, corner });
    });});
    return handles;
}

export function moveUVHandles(data, handles, selected, du, dv) {
    for (const id of selected) {
        const handle = handles[id];
        if (!handle) continue;
        for (const {face, corner} of handle.corners) {
            data.faces[face].uvs[corner] = [handle.uv[0]+du, handle.uv[1]+dv];
        }
    }
}

export function collectUVEdges(data,handles) {
    const corners=new Map(),seen=new Set(),edges=[];
    handles.forEach((h,id)=>h.corners.forEach(c=>corners.set(`${c.face}:${c.corner}`,id)));
    data?.faces?.forEach((face,index)=>face.vertices.forEach((_,corner)=>{
        const a=corners.get(`${index}:${corner}`),b=corners.get(`${index}:${(corner+1)%face.vertices.length}`);
        const key=a<b?`${a}:${b}`:`${b}:${a}`;
        if(a!==undefined&&b!==undefined&&!seen.has(key)){seen.add(key);edges.push({a,b});}
    }));return edges;
}

export function uvBounds(handles) {
    if(!handles.length)return{minU:0,maxU:1,minV:0,maxV:1};
    const bounds={minU:Infinity,maxU:-Infinity,minV:Infinity,maxV:-Infinity};
    for(const {uv} of handles){bounds.minU=Math.min(bounds.minU,uv[0]);bounds.maxU=Math.max(bounds.maxU,uv[0]);
        bounds.minV=Math.min(bounds.minV,uv[1]);bounds.maxV=Math.max(bounds.maxV,uv[1]);}
    return bounds;
}

export function uvPointInPolygon(point, polygon) {
    let inside = false;
    for (let i=0,j=polygon.length-1;i<polygon.length;j=i++) {
        const a=polygon[i],b=polygon[j];
        if ((a[1]>point[1]) !== (b[1]>point[1]) && point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0]) inside=!inside;
    }
    return inside;
}

export function selectUVInRectangle(data,handles,mode,box,toPixel) {
    const points=handles.map(h=>toPixel(h.uv)),inside=p=>p[0]>=box.x&&p[0]<=box.x+box.w&&p[1]>=box.y&&p[1]<=box.y+box.h;
    const crosses=(a,b)=>{
        let low=0,high=1;
        for(let axis=0;axis<2;axis++){
            const min=axis?box.y:box.x,max=min+(axis?box.h:box.w),delta=b[axis]-a[axis];
            if(Math.abs(delta)<1e-12){if(a[axis]<min||a[axis]>max)return false;continue;}
            let t0=(min-a[axis])/delta,t1=(max-a[axis])/delta;if(t0>t1)[t0,t1]=[t1,t0];
            low=Math.max(low,t0);high=Math.min(high,t1);if(low>high)return false;
        }return true;
    };
    if(mode==='vertex')return points.flatMap((p,id)=>inside(p)?[id]:[]);
    const selected=new Set();
    if(mode==='edge')collectUVEdges(data,handles).forEach(({a,b})=>{if(crosses(points[a],points[b])){selected.add(a);selected.add(b);}});
    else{
        const corners=new Map();handles.forEach((h,id)=>h.corners.forEach(c=>corners.set(`${c.face}:${c.corner}`,id)));
        data.faces.forEach((face,index)=>{
            const ids=face.vertices.map((_,i)=>corners.get(`${index}:${i}`)),polygon=ids.map(id=>points[id]);
            if(ids.some(id=>id===undefined))return;
            if(polygon.some(inside)||uvPointInPolygon([box.x,box.y],polygon)||polygon.some((p,i)=>crosses(p,polygon[(i+1)%polygon.length])))ids.forEach(id=>selected.add(id));
        });
    }
    return [...selected];
}
