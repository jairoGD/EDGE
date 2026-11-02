/* SPDX-FileCopyrightText: 2023 Blender Authors
 * SPDX-License-Identifier: GPL-2.0-or-later
 * Normal selection and assignment ported from Blender's
 * smart_uv_project_calculate_project_normals / smart_project_exec.
 * EDGE supplies polygon-corner UV storage, seam islands and local packing.
 * See BLENDER-UV-NOTICE.md.
 */
import {polygonNormal,projectionBasis,norm,unit,dot,packUVGroups} from './UVChartGeometry.js?v=1';
import {splitFacesAtSeams} from '../../../core/mesh/EditableMeshSeams.js?v=1';

export function smartProjectUVs(data,ids,{angleLimit=66,areaWeight=0}={}){
    const limit=Math.max(1,Math.min(89,angleLimit))*Math.PI/180,halfCos=Math.cos(limit/2),limitCos=Math.cos(limit);
    const faces=ids.map(id=>{const n=polygonNormal(data,id);return{id,normal:unit(n),area:norm(n)/2};})
        .filter(f=>f.area>1e-12).sort((a,b)=>b.area-a.area);
    if(!faces.length)return [];
    const tagged=new Set(),normals=[];let project=faces[0].normal,seed=null;
    while(true){
        const group=seed?[seed]:[];if(seed)tagged.add(seed.id);
        for(let i=faces.length-1;i>=0;i--){const f=faces[i];if(!tagged.has(f.id)&&dot(f.normal,project)>halfCos){group.push(f);tagged.add(f.id);}}
        const average=[0,0,0];for(const f of group){const weight=f.area*areaWeight+1-areaWeight;
            for(let c=0;c<3;c++)average[c]+=f.normal[c]*weight;}
        if(norm(average)>1e-12)normals.push(unit(average));else return [];
        let best=1;seed=null;
        for(let i=faces.length-1;i>=0;i--){const f=faces[i];if(tagged.has(f.id))continue;
            let similarity=-1;for(const n of normals)similarity=Math.max(similarity,dot(n,f.normal));
            if(similarity<best){best=similarity;seed=f;}
        }
        if(!seed||best>=limitCos)break;project=seed.normal;
    }
    const groups=normals.map(()=>[]);
    for(const face of faces){let best=0,similarity=-Infinity;
        normals.forEach((n,i)=>{const d=dot(face.normal,n);if(d>similarity){best=i;similarity=d;}});groups[best].push(face.id);}
    const islands=[];
    groups.forEach((group,i)=>{
        const [u,v]=projectionBasis(normals[i]);
        for(const id of group)data.faces[id].uvs=data.faces[id].vertices.map(vertex=>[dot(data.vertices[vertex],u),dot(data.vertices[vertex],v)]);
        // Disconnected components and marked seams get independent packed islands.
        islands.push(...splitFacesAtSeams(data,group));
    });
    packUVGroups(data,islands);return faces.map(f=>f.id);
}
