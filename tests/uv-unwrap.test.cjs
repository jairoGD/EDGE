const assert=require('node:assert/strict');
const {test}=require('./harness.cjs');
const {loadEsmModuleFromRepo}=require('./helpers/load-esm-module.cjs');

test('UV projections and reset change only requested face UVs and pack box sides separately',async()=>{
    const {unwrapEditableUVs}=await loadEsmModuleFromRepo('engine/editor/uv/UVEditorUnwrap.js');
    const positions=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
    const polygons=[[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[3,7,6,2],[0,1,5,4]];
    const original={vertices:positions,faces:polygons.map((vertices,i)=>({vertices,uvs:[[0,0],[1,0],[1,1],[0,1]],materialIndex:i,cornerAngle:30}))};
    for(const method of ['planar','box','reset']){
        const data=structuredClone(original);
        const selected=method==='box'?[0,1,2,3,4,5]:[1];
        assert.deepEqual(unwrapEditableUVs(data,selected,method),selected);
        assert.deepEqual(data.vertices,original.vertices);
        data.faces.forEach((face,i)=>{
            assert.deepEqual(face.vertices,original.faces[i].vertices);assert.equal(face.materialIndex,i);assert.equal(face.cornerAngle,30);
            if(!selected.includes(i))assert.deepEqual(face,original.faces[i]);
            assert.ok(face.uvs.flat().every(v=>Number.isFinite(v)&&v>=-1e-8&&v<=1+1e-8));
        });
        if(method==='box'){
            const rectangles=data.faces.map(face=>({left:Math.min(...face.uvs.map(p=>p[0])),right:Math.max(...face.uvs.map(p=>p[0])),
                bottom:Math.min(...face.uvs.map(p=>p[1])),top:Math.max(...face.uvs.map(p=>p[1]))}));
            rectangles.forEach((a,i)=>rectangles.slice(i+1).forEach(b=>assert.ok(a.right<=b.left||b.right<=a.left||a.top<=b.bottom||b.top<=a.bottom)));
        }
        if(method==='reset')assert.deepEqual(data.faces[1].uvs,[[0,0],[1,0],[1,1],[0,1]]);
        const serialized=JSON.parse(JSON.stringify(data));assert.deepEqual(serialized,data);
    }
    const tilted={vertices:[[0,0,0],[2,0,2],[2,1,2],[0,1,0]],faces:[{vertices:[0,1,2,3],uvs:[[0,0],[0,0],[0,0],[0,0]]}]};
    unwrapEditableUVs(tilted,[0],'planar');
    const uv=tilted.faces[0].uvs;
    const width=Math.hypot(uv[1][0]-uv[0][0],uv[1][1]-uv[0][1]),height=Math.hypot(uv[2][0]-uv[1][0],uv[2][1]-uv[1][1]);
    assert.ok(Math.abs(width/height-Math.sqrt(8))<1e-8,'Planar projection preserves aspect on inclined surfaces');
});

test('quad rectification makes a continuous rectangular strip and respects existing UV seams',async()=>{
    const {unwrapEditableUVs}=await loadEsmModuleFromRepo('engine/editor/uv/UVEditorUnwrap.js');
    const data={vertices:[[0,0,0],[2,0,0],[4,0,0],[0,1,0],[2,1,0],[4,1,0],[9,9,9]],faces:[
        {vertices:[0,1,4,3],uvs:[[0,0],[0.4,0.1],[0.5,0.6],[0,0.5]],materialIndex:2},
        {vertices:[1,2,5,4],uvs:[[0.4,0.1],[0.9,0.2],[1,0.7],[0.5,0.6]],materialIndex:3},
        {vertices:[0,1,6],uvs:[[0,0],[1,0],[0,1]],materialIndex:4}]};
    const original=structuredClone(data);
    assert.deepEqual(unwrapEditableUVs(data,[0,1,2],'rectify',{activeFace:0}),[0,1]);
    for(const face of data.faces.slice(0,2)){
        const uv=face.uvs;
        assert.ok(Math.abs(uv[0][1]-uv[1][1])<1e-8&&Math.abs(uv[1][0]-uv[2][0])<1e-8);
        assert.ok(Math.abs(uv[2][1]-uv[3][1])<1e-8&&Math.abs(uv[3][0]-uv[0][0])<1e-8);
        assert.ok(Math.abs((uv[1][0]-uv[0][0])/(uv[3][1]-uv[0][1])-2)<1e-8);
    }
    assert.deepEqual(data.faces[0].uvs[1],data.faces[1].uvs[0]);assert.deepEqual(data.faces[0].uvs[2],data.faces[1].uvs[3]);
    assert.deepEqual(data.faces[2],original.faces[2]);assert.deepEqual(data.vertices,original.vertices);
    const seam=structuredClone(original);seam.faces[1].uvs=seam.faces[1].uvs.map(uv=>[uv[0]+3,uv[1]]);
    unwrapEditableUVs(seam,[0,1],'rectify');
    assert.notDeepEqual(seam.faces[0].uvs[1],seam.faces[1].uvs[0],'Separated islands must not be welded by rectification');
});

test('marked seams split projected and rectified islands and Clear Seam allows unwrapping them together again',async()=>{
    const {unwrapEditableUVs}=await loadEsmModuleFromRepo('engine/editor/uv/UVEditorUnwrap.js');
    const {setEditableSeams}=await loadEsmModuleFromRepo('engine/core/mesh/EditableMeshSeams.js');
    const original={vertices:[[0,0,0],[1,0,0],[2,0,0],[0,1,0],[1,1,0],[2,1,0]],faces:[
        {vertices:[0,1,4,3],uvs:[[0,0],[1,0],[1,1],[0,1]]},
        {vertices:[1,2,5,4],uvs:[[1,0],[2,0],[2,1],[1,1]]}]};
    for(const method of ['planar','box','rectify']){
        const data=structuredClone(original);setEditableSeams(data,[{a:1,b:4}],true);
        unwrapEditableUVs(data,[0,1],method);
        assert.notDeepEqual(data.faces[0].uvs[1],data.faces[1].uvs[0],`${method} must cut the marked shared edge`);
        assert.deepEqual(data.seams,['1:4']);
        setEditableSeams(data,[{a:1,b:4}],false);unwrapEditableUVs(data,[0,1],method);
        assert.deepEqual(data.faces[0].uvs[1],data.faces[1].uvs[0],`${method} must respect cleared seam metadata`);
        assert.deepEqual(data.faces[0].uvs[2],data.faces[1].uvs[3]);
        assert.deepEqual(data.vertices,original.vertices);
    }
});
