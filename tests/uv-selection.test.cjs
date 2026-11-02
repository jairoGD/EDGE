const assert=require('node:assert/strict');
const {test}=require('./harness.cjs');
const {loadEsmModuleFromRepo}=require('./helpers/load-esm-module.cjs');

function grid(){
    const data={vertices:[],faces:[]};
    for(let y=0;y<=3;y++)for(let x=0;x<=4;x++)data.vertices.push([x,y,0]);
    for(let y=0;y<3;y++)for(let x=0;x<4;x++){
        const a=y*5+x,vertices=[a,a+1,a+6,a+5];data.faces.push({vertices,uvs:vertices.map(id=>data.vertices[id].slice(0,2))});
    }return data;
}

test('UV double-click chains follow one row and stop at seams and hidden faces',async()=>{
    const {collectUVHandles}=await loadEsmModuleFromRepo('engine/editor/uv/UVEditorData.js');
    const {collectUVVertexChain}=await loadEsmModuleFromRepo('engine/editor/uv/UVEditorSelection.js');
    const data=grid(),handles=collectUVHandles(data);
    const vertex=(hs,id)=>hs.findIndex(h=>h.corners.some(c=>data.faces[c.face].vertices[c.corner]===id));
    const physical=(hs,id)=>{const c=hs[id].corners[0];return data.faces[c.face].vertices[c.corner];};
    const start=vertex(handles,7),previous=vertex(handles,6);
    const chain=collectUVVertexChain(data,handles,start,{previous});
    assert.deepEqual(chain.map(id=>physical(handles,id)).sort((a,b)=>a-b),[5,6,7,8,9]);
    const vertical=collectUVVertexChain(data,handles,start,{direction:[0,1]});
    assert.deepEqual(vertical.map(id=>physical(handles,id)).sort((a,b)=>a-b),[2,7,12,17]);
    const visible=collectUVHandles(data,new Set([0,1]));
    const limited=collectUVVertexChain(data,visible,vertex(visible,6),{previous:vertex(visible,5)});
    assert.deepEqual(limited.map(id=>physical(visible,id)).sort((a,b)=>a-b),[5,6,7]);
    const seam=grid();for(const id of [2,6,10])seam.faces[id].uvs=seam.faces[id].uvs.map(uv=>[uv[0]+10,uv[1]]);
    const sh=collectUVHandles(seam);
    const seed=sh.findIndex(h=>h.uv[0]===1&&h.uv[1]===1);
    const stopped=collectUVVertexChain(seam,sh,seed,{direction:[1,0]});
    assert.ok(stopped.every(id=>sh[id].uv[0]<=2),'The chain must never jump across the shifted UV seam');
});

test('Alt edge selection follows a quad face strip without crossing UV seams or the visibility filter',async()=>{
    const {collectUVHandles}=await loadEsmModuleFromRepo('engine/editor/uv/UVEditorData.js');
    const {collectUVFaceLoop}=await loadEsmModuleFromRepo('engine/editor/uv/UVEditorSelection.js');
    const data=grid();
    const edge=(handles,a,b)=>[a,b].map(v=>handles.findIndex(h=>h.corners.some(c=>data.faces[c.face].vertices[c.corner]===v)));
    const handles=collectUVHandles(data);
    assert.deepEqual(collectUVFaceLoop(data,handles,edge(handles,1,6)).sort((a,b)=>a-b),[0,1,2,3]);
    const visible=collectUVHandles(data,new Set([1,2]));
    assert.deepEqual(collectUVFaceLoop(data,visible,edge(visible,2,7)).sort((a,b)=>a-b),[1,2]);
    data.faces[2].uvs=data.faces[2].uvs.map(uv=>[uv[0]+10,uv[1]]);
    const seam=collectUVHandles(data);
    assert.deepEqual(collectUVFaceLoop(data,seam,edge(seam,1,6)).sort((a,b)=>a-b),[0,1]);
});

test('UV numeric input accepts both keyboards, decimals, signs and deletion with exact values',async()=>{
    const {editUVNumericText,uvNumericParameters}=await loadEsmModuleFromRepo('engine/editor/uv/UVEditorNumericInput.js');
    let text='';
    for(const code of ['NumpadSubtract','NumpadDecimal','Digit2','Numpad5'])text=editUVNumericText(text,{code});
    assert.equal(text,'-.25');assert.deepEqual(uvNumericParameters('translate',text,'v'),{du:0,dv:-0.25});
    text=editUVNumericText(text,{code:'Backspace'});assert.equal(text,'-.2');
    text=editUVNumericText(text,{code:'NumpadSubtract'});assert.equal(text,'.2');
    assert.deepEqual(uvNumericParameters('scale','-2','u'),{sx:-2,sy:1});
    assert.ok(Math.abs(uvNumericParameters('rotate','90').angle-Math.PI/2)<1e-9);
    assert.deepEqual(uvNumericParameters('translate','0.03'),{du:0.03,dv:0});
    assert.equal(editUVNumericText(text,{code:'Comma'}),text,'Only one decimal separator is allowed');
    assert.equal(editUVNumericText(text,{code:'Delete'}),'');
    assert.deepEqual(uvNumericParameters('scale','-'),{sx:1,sy:1});
    assert.equal(editUVNumericText(text,{code:'KeyX'}),null);
});
