const assert=require('node:assert/strict');
const {test}=require('./harness.cjs');
const {loadEsmModuleFromRepo}=require('./helpers/load-esm-module.cjs');
const close=(a,b,eps=1e-5)=>assert.ok(Math.abs(a-b)<eps,`${a} != ${b}`);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function cylinder(n=12){
    const vertices=[];
    for(const z of [0,3])for(let i=0;i<n;i++)vertices.push([Math.cos(i*2*Math.PI/n),Math.sin(i*2*Math.PI/n),z]);
    return{vertices,seams:[`0:${n}`],faces:Array.from({length:n},(_,i)=>({vertices:[i,(i+1)%n,n+(i+1)%n,n+i],uvs:Array.from({length:4},()=>[0,0]),materialIndex:i%2}))};
}
const all=data=>data.faces.map((_,i)=>i);
function assertValid(data){
    for(const face of data.faces){assert.ok(face.uvs.flat().every(v=>Number.isFinite(v)&&v>=-1e-8&&v<=1+1e-8));
        let area=0;face.uvs.forEach((p,i)=>{const q=face.uvs[(i+1)%face.uvs.length];area+=p[0]*q[1]-p[1]*q[0];});assert.ok(area>1e-10,'UV face has positive area');}
}

test('Angle Based opens a longitudinal seam without disconnecting the cylinder face graph',async()=>{
    const {unwrapEditableUVs}=await loadEsmModuleFromRepo('engine/editor/uv/UVEditorUnwrap.js');
    const data=cylinder(),before=structuredClone(data),n=data.faces.length;
    assert.deepEqual(unwrapEditableUVs(data,all(data),'angle-based'),all(data));assertValid(data);
    assert.ok(distance(data.faces[0].uvs[0],data.faces[n-1].uvs[1])>0.1,'Bottom seam corner must split');
    assert.ok(distance(data.faces[0].uvs[3],data.faces[n-1].uvs[2])>0.1,'Top seam corner must split');
    for(let i=0;i<n-1;i++){
        assert.deepEqual(data.faces[i].uvs[1],data.faces[i+1].uvs[0]);assert.deepEqual(data.faces[i].uvs[2],data.faces[i+1].uvs[3]);
    }
    for(const face of data.faces){
        const uv=face.uvs,a=uv[1].map((v,i)=>v-uv[0][i]),b=uv[3].map((v,i)=>v-uv[0][i]);
        close(a[0]*b[0]+a[1]*b[1],0);
        close(distance(uv[0],uv[1])/distance(uv[0],uv[3]),2*Math.sin(Math.PI/n)/3);
    }
    assert.deepEqual(data.vertices,before.vertices);assert.deepEqual(data.seams,before.seams);
    data.faces.forEach((f,i)=>{assert.deepEqual(f.vertices,before.faces[i].vertices);assert.equal(f.materialIndex,before.faces[i].materialIndex);});
    assert.deepEqual(JSON.parse(JSON.stringify(data)),data);
});

test('ABF optimizes a curved interior vertex rather than using a planar projection or geometric angles',async()=>{
    const {buildUVCharts}=await loadEsmModuleFromRepo('engine/editor/uv/unwrap/UVChartGeometry.js');
    const {triangleAngles,optimizeChartAngles}=await loadEsmModuleFromRepo('engine/editor/uv/unwrap/UVAngleOptimization.js');
    const {unwrapEditableUVs}=await loadEsmModuleFromRepo('engine/editor/uv/UVEditorUnwrap.js');
    const data={vertices:[[0,0,1.8]],faces:[],seams:[]},n=10;
    for(let i=0;i<n;i++)data.vertices.push([Math.cos(i*2*Math.PI/n),Math.sin(i*2*Math.PI/n),0]);
    for(let i=0;i<n;i++)data.faces.push({vertices:[0,i+1,(i+1)%n+1],uvs:[[0,0],[0,0],[0,0]]});
    const chart=buildUVCharts(data,all(data))[0],original=triangleAngles(chart),angles=optimizeChartAngles(chart,original);
    assert.ok(angles.some((a,i)=>Math.abs(a-original[i])>0.01),'ABF must change the curved apex angles');
    for(let i=0;i<angles.length;i+=3)close(angles[i]+angles[i+1]+angles[i+2],Math.PI,1e-4);
    const apex=chart.corners.find(c=>c.corner===0).node;let sum=0;
    chart.triangles.forEach((t,i)=>{sum+=angles[3*i+t.indexOf(apex)];});close(sum,2*Math.PI,1e-4);
    assert.equal(unwrapEditableUVs(data,all(data),'angle-based').length,n);assertValid(data);
});

test('Angle Based preserves unselected faces and opens explicit islands; closed surfaces fail atomically',async()=>{
    const {unwrapEditableUVs}=await loadEsmModuleFromRepo('engine/editor/uv/UVEditorUnwrap.js');
    const data=cylinder(8),untouched=structuredClone(data.faces[7]);
    data.seams.push('4:12');assert.equal(unwrapEditableUVs(data,[0,1,2,3,4,5,6],'angle-based').length,7);
    assert.deepEqual(data.faces[7],untouched);
    const tetra={vertices:[[1,1,1],[-1,-1,1],[-1,1,-1],[1,-1,-1]],faces:[[0,2,1],[0,1,3],[1,2,3],[2,0,3]].map(vertices=>({vertices,uvs:[[0,0],[1,0],[0,1]]}))};
    const before=structuredClone(tetra);assert.deepEqual(unwrapEditableUVs(tetra,all(tetra),'angle-based'),[]);assert.deepEqual(tetra,before);
});

test('Smart UV Project creates packed angular islands on a closed cube without seams',async()=>{
    const {unwrapEditableUVs,UV_UNWRAP_METHODS}=await loadEsmModuleFromRepo('engine/editor/uv/UVEditorUnwrap.js');
    assert.ok(UV_UNWRAP_METHODS.some(m=>m.id==='angle-based'));assert.ok(UV_UNWRAP_METHODS.some(m=>m.id==='smart-project'));
    const data={vertices:[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]],
        faces:[[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[3,7,6,2],[0,1,5,4]].map(vertices=>({vertices,uvs:vertices.map(()=>[0,0])}))};
    const before=structuredClone(data);assert.equal(unwrapEditableUVs(data,all(data),'smart-project').length,6);assertValid(data);
    const bounds=data.faces.map(f=>({x:Math.min(...f.uvs.map(p=>p[0])),y:Math.min(...f.uvs.map(p=>p[1])),maxX:Math.max(...f.uvs.map(p=>p[0])),maxY:Math.max(...f.uvs.map(p=>p[1]))}));
    bounds.forEach((a,i)=>bounds.slice(i+1).forEach(b=>assert.ok(a.maxX<b.x||b.maxX<a.x||a.maxY<b.y||b.maxY<a.y)));
    assert.deepEqual(data.vertices,before.vertices);
});

test('Angle Based supports concave ngons and handles a larger cut cylinder with finite continuous UVs',async()=>{
    const {unwrapEditableUVs}=await loadEsmModuleFromRepo('engine/editor/uv/UVEditorUnwrap.js');
    const data={vertices:[[0,0,0],[2,0,0],[2,1,0],[1,1,0],[1,2,0],[0,2,0]],faces:[{vertices:[0,1,2,3,4,5],uvs:[]}]};
    assert.deepEqual(unwrapEditableUVs(data,[0],'angle-based'),[0]);assertValid(data);
    const large=cylinder(128);assert.equal(unwrapEditableUVs(large,all(large),'angle-based').length,128);assertValid(large);
});

test('ABF satisfies coupled angle and sine-product constraints on an irregular curved patch',async()=>{
    const {buildUVCharts}=await loadEsmModuleFromRepo('engine/editor/uv/unwrap/UVChartGeometry.js');
    const {triangleAngles,optimizeChartAngles}=await loadEsmModuleFromRepo('engine/editor/uv/unwrap/UVAngleOptimization.js');
    const {unwrapEditableUVs}=await loadEsmModuleFromRepo('engine/editor/uv/UVEditorUnwrap.js');
    const data={vertices:[],faces:[]},n=6;
    for(let y=0;y<n;y++)for(let x=0;x<n;x++)data.vertices.push([x,y,0.12*x*x+0.07*y*y+0.08*Math.sin(x*y)]);
    for(let y=0;y<n-1;y++)for(let x=0;x<n-1;x++){const a=y*n+x;data.faces.push({vertices:[a,a+1,a+n+1,a+n],uvs:[]});}
    const chart=buildUVCharts(data,all(data))[0],original=triangleAngles(chart),angles=optimizeChartAngles(chart,original);
    assert.ok(angles.some((a,i)=>Math.abs(a-original[i])>1e-4),'Coupled ABF must converge instead of falling back');
    for(let i=0;i<angles.length;i+=3)close(angles[i]+angles[i+1]+angles[i+2],Math.PI,1e-4);
    chart.positions.forEach((_,v)=>{if(chart.boundary.has(v))return;let sum=0,plus=1,minus=1;
        chart.triangles.forEach((t,f)=>{const c=t.indexOf(v);if(c<0)return;sum+=angles[f*3+c];plus*=Math.sin(angles[f*3+(c+1)%3]);minus*=Math.sin(angles[f*3+(c+2)%3]);});
        close(sum,2*Math.PI,1e-4);close(plus,minus,1e-4);
    });
    assert.equal(unwrapEditableUVs(data,all(data),'angle-based').length,data.faces.length);assertValid(data);
});

test('Angle Based retains UV positions for collinear polygon corners',async()=>{
    const {unwrapEditableUVs}=await loadEsmModuleFromRepo('engine/editor/uv/UVEditorUnwrap.js');
    const data={vertices:[[0,0,0],[1,0,0],[2,0,0],[2,1,0],[1,1,0],[0,1,0]],faces:[{vertices:[0,1,2,3,4,5],uvs:[]}]};
    assert.deepEqual(unwrapEditableUVs(data,[0],'angle-based'),[0]);assertValid(data);
    const uv=data.faces[0].uvs;
    close(distance(uv[0],uv[1]),distance(uv[1],uv[2]));close(distance(uv[3],uv[4]),distance(uv[4],uv[5]));
    close(distance(uv[0],uv[2]),distance(uv[0],uv[1])+distance(uv[1],uv[2]));
});
