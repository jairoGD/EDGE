/* SPDX-FileCopyrightText: 2023 Blender Authors
 * SPDX-License-Identifier: GPL-2.0-or-later
 * Angle-based LSCM equations adapted from Blender p_chart_lscm_solve.
 * Chart construction, pin selection and packing are EDGE integrations.
 * See BLENDER-UV-NOTICE.md.
 */
import {buildUVCharts,packUVGroups,sub,cross,norm} from './UVChartGeometry.js?v=1';
import {triangleAngles,optimizeChartAngles} from './UVAngleOptimization.js?v=1';
import {solveLeastSquares} from './UVSparseSolver.js?v=1';

function chartPins(chart){
    const neighbors=chart.positions.map(()=>new Set());
    for(const t of chart.triangles)for(let i=0;i<3;i++){neighbors[t[i]].add(t[(i+1)%3]);neighbors[t[(i+1)%3]].add(t[i]);}
    const farthest=start=>{const distance=new Int32Array(neighbors.length).fill(-1),queue=[start];distance[start]=0;let best=start;
        for(let i=0;i<queue.length;i++)for(const v of neighbors[queue[i]])if(distance[v]<0){distance[v]=distance[queue[i]]+1;queue.push(v);
            if(chart.boundary.has(v)&&distance[v]>distance[best])best=v;}return best;};
    const a=farthest(chart.boundary.values().next().value),b=farthest(a);
    return a===b?null:new Map([[2*a,0],[2*a+1,0],[2*b,1],[2*b+1,0]]);
}

function solveChart(chart){
    if(chart.boundary.size<2||!chart.triangles.length)return null;
    const pins=chartPins(chart);if(!pins)return null;
    const angles=optimizeChartAngles(chart,triangleAngles(chart)),rows=[];
    chart.triangles.forEach((triangle,f)=>{
        let order=[0,1,2];const s=order.map(c=>Math.sin(angles[f*3+c])),max=s.indexOf(Math.max(...s));
        // As in Blender, rotate to put the largest sine in the denominator.
        if(max!==2)order=max===0?[1,2,0]:[2,0,1];
        const [v1,v2,v3]=order.map(c=>triangle[c]),[a1,a2,a3]=order.map(c=>angles[f*3+c]);
        const ratio=Math.sin(a2)/Math.sin(a3),cos=Math.cos(a1)*ratio,sin=Math.sin(a1)*ratio;
        rows.push([[2*v1,cos-1],[2*v1+1,-sin],[2*v2,-cos],[2*v2+1,sin],[2*v3,1]]);
        rows.push([[2*v1,sin],[2*v1+1,cos-1],[2*v2,-sin],[2*v2+1,-cos],[2*v3+1,1]]);
    });
    const solution=solveLeastSquares(rows,chart.positions.length*2,pins);if(!solution)return null;
    let area3D=0,areaUV=0,negative=0;
    for(const [a,b,c] of chart.triangles){
        area3D+=norm(cross(sub(chart.positions[b],chart.positions[a]),sub(chart.positions[c],chart.positions[a])))/2;
        const area=((solution[2*b]-solution[2*a])*(solution[2*c+1]-solution[2*a+1])-(solution[2*b+1]-solution[2*a+1])*(solution[2*c]-solution[2*a]))/2;
        if(area<0)negative-=area;else areaUV+=area;
    }
    if(Math.max(areaUV,negative)<1e-14)return null;
    const sign=negative>areaUV?-1:1,scale=chart.scale*Math.sqrt(area3D/(areaUV+negative));
    return chart.positions.map((_,v)=>[solution[2*v]*scale,solution[2*v+1]*scale*sign]);
}

export function unwrapAngleBased(data,ids){
    const charts=buildUVCharts(data,ids),results=charts.map(solveChart);
    // A closed surface requires seams. Keep the operation atomic on failure.
    if(results.some(uv=>!uv||uv.some(p=>p.some(v=>!Number.isFinite(v)))))return [];
    charts.forEach((chart,i)=>{for(const id of chart.faces)data.faces[id].uvs=data.faces[id].vertices.map(()=>[0,0]);
        for(const c of chart.corners)data.faces[c.face].uvs[c.corner]=[...results[i][c.node]];});
    packUVGroups(data,charts.map(c=>c.faces));return ids;
}
