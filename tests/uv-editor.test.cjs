const assert=require('node:assert/strict');
const {test}=require('./harness.cjs');
const {loadEsmModuleFromRepo}=require('./helpers/load-esm-module.cjs');

test('UV handles preserve seams while moving shared corners and survive scene serialization',async()=>{
    const {collectUVHandles,moveUVHandles,uvBounds}=await loadEsmModuleFromRepo('engine/editor/uv/UVEditorData.js');
    const data={vertices:[[0,0,0],[1,0,0],[1,1,0],[0,1,0]],faces:[
        {vertices:[0,1,2],uvs:[[0,0],[1,0],[1,1]],materialIndex:2},
        {vertices:[0,2,3],uvs:[[0,0],[1,1],[0,1]],materialIndex:1},
        {vertices:[0,1,3],uvs:[[2,2],[3,2],[2,3]],materialIndex:3}]};
    const before=structuredClone(data),handles=collectUVHandles(data);
    const shared=handles.findIndex(h=>h.corners.some(c=>c.face===0&&c.corner===0));
    assert.equal(handles[shared].corners.length,2);
    moveUVHandles(data,handles,new Set([shared]),0.25,-0.1);
    assert.deepEqual(data.faces[0].uvs[0],[0.25,-0.1]);assert.deepEqual(data.faces[1].uvs[0],[0.25,-0.1]);
    assert.deepEqual(data.faces[2].uvs,before.faces[2].uvs,'A separate UV seam must remain unchanged');
    assert.deepEqual(data.vertices,before.vertices);
    assert.deepEqual(data.faces.map(f=>[f.vertices,f.materialIndex]),before.faces.map(f=>[f.vertices,f.materialIndex]));
    const restored=JSON.parse(JSON.stringify(data));
    assert.deepEqual(collectUVHandles(restored),collectUVHandles(data));
    assert.equal(uvBounds(collectUVHandles(restored)).minV,-0.1);
    const filtered=structuredClone(before),visible=collectUVHandles(filtered,new Set([0]));
    moveUVHandles(filtered,visible,new Set([0]),0.5,0.5);
    assert.deepEqual(filtered.faces[0].uvs[0],[0.5,0.5]);assert.deepEqual(filtered.faces[1].uvs,before.faces[1].uvs,
        'A visible handle must not edit hidden corners on the same mesh vertex');
});

test('Edit UV opens or reuses the primitive tab and defaults beside Asset Browser with floating fallback',async()=>{
    const {createUVEditorController}=await loadEsmModuleFromRepo('engine/editor/uv/UVEditorController.js');
    const {LayoutManager,PANEL_DEFAULT_OPEN_PLACEMENTS}=await loadEsmModuleFromRepo('engine/editor/ui/PanelManager.js');
    const object={uuid:'uv-cube',mesh:{isMesh:true,userData:{isPrimitive:true}}};
    let entered=0,editing=false,retargeted=0;
    const opens=[];
    const windowRef={engineRef:{gameObjects:[object]},__meshEditController:{isEditing:()=>editing,enter(){entered++;editing=true;return true;}},
        layoutMgr:{openPanel(type,options){opens.push({type,options});return{_uvEditor:{setObject(uuid){assert.equal(uuid,object.uuid);retargeted++;}}};}}};
    createUVEditorController({windowRef});assert.equal(windowRef.uiEditUV(object.uuid),true);assert.equal(windowRef.uiEditUV(object.uuid),true);
    assert.equal(entered,1);assert.equal(retargeted,2);assert.equal(opens[0].type,'uveditor');assert.equal(opens[0].options.objectUUID,object.uuid);
    assert.deepEqual(PANEL_DEFAULT_OPEN_PLACEMENTS.uveditor,{tabTarget:'files'});
    const target={type:'files',parent:null},panel={isFloating:true};let docked=false;
    const manager=Object.assign(Object.create(LayoutManager.prototype),{getPanelByType:()=>target,
        dockPanel(source,destination,direction,zone){assert.equal(source,panel);assert.equal(destination,target);assert.equal(zone,'tab');docked=true;}});
    assert.equal(manager.placePanelByDefault(panel,'uveditor'),true);assert.equal(docked,true);
    manager.getPanelByType=()=>null;assert.equal(manager.placePanelByDefault(panel,'uveditor'),false);
    assert.equal(panel.isFloating,true,'Without Asset Browser the normal floating window must remain floating');
});

test('UV transforms support axis constraints, snapping, active and individual island pivots',async()=>{
    const {collectUVHandles,selectUVInRectangle}=await loadEsmModuleFromRepo('engine/editor/uv/UVEditorData.js');
    const {uvSelectionPivot,transformUVSelection,uvTransformParameters}=await loadEsmModuleFromRepo('engine/editor/uv/UVEditorTransform.js');
    const original={vertices:[[0,0,0],[1,0,0],[1,1,0],[0,1,0]],faces:[
        {vertices:[0,1,2,3],uvs:[[0,0],[1,0],[1,1],[0,1]]},
        {vertices:[0,1,2,3],uvs:[[3,0],[4,0],[4,1],[3,1]]}]};
    const handles=collectUVHandles(original),selected=new Set(handles.map((_,i)=>i));
    assert.deepEqual(uvSelectionPivot(handles,selected),[2,0.5]);
    assert.deepEqual(uvSelectionPivot(handles,selected,'active',0),[0,0]);
    assert.deepEqual(uvSelectionPivot(handles,selected,'active',[0,1]),[0.5,0]);
    const active=structuredClone(original);transformUVSelection(active,handles,selected,{tool:'rotate',pivotMode:'active',active:0,angle:Math.PI/2});
    assert.ok(Math.abs(active.faces[0].uvs[1][0])<1e-8);assert.ok(Math.abs(active.faces[0].uvs[1][1]-1)<1e-8);
    const individual=structuredClone(original);transformUVSelection(individual,handles,selected,{tool:'scale',pivotMode:'individual',sx:2,sy:2});
    assert.deepEqual(individual.faces[0].uvs[0],[-0.5,-0.5]);assert.deepEqual(individual.faces[1].uvs[0],[2.5,-0.5]);
    const snapped=uvTransformParameters('translate',{uv:[0,0],pixel:[0,0]},{uv:[0.074,0.12],pixel:[7,12]},[0,0],'u',true,0.05);
    assert.deepEqual(snapped,{du:0.05,dv:0});
    const rotation=uvTransformParameters('rotate',{pixel:[50,0]},{pixel:[48,-12]},[0,0],null,true);
    assert.ok(Math.abs(rotation.angle-Math.PI/12)<1e-8);
    const scale=uvTransformParameters('scale',{pixel:[70,0]},{pixel:[140,0]},[0,0],'u');assert.deepEqual(scale,{sx:2,sy:1});
    const rectangle={x:0.4,y:-0.1,w:0.2,h:0.2};
    assert.equal(selectUVInRectangle(original,handles,'vertex',rectangle,p=>p).length,0);
    assert.equal(selectUVInRectangle(original,handles,'edge',rectangle,p=>p).length,2);
    assert.equal(selectUVInRectangle(original,handles,'face',rectangle,p=>p).length,4);
});

test('UV canvas edits with one undo command, previews textures and releases its resources',async()=>{
    const {createUVEditorPanelContent}=await loadEsmModuleFromRepo('engine/editor/uv/UVEditorPanel.js');
    const frames=new Map(),listeners=new Map(),images=[];let serial=0,disconnected=false;
    const ctx=new Proxy({drawImage(...args){images.push(args);}},{get(target,key){return target[key]||(()=>{});}});
    const element=tag=>({tagName:tag,children:[],style:{setProperty(k,v){this[k]=v;}},listeners:{},attributes:{},
        classList:{toggle(){}},remove(){},contains(target){return this===target||this.children.some(child=>child.contains(target));},append(...children){this.children.push(...children);},
        addEventListener(type,callback){this.listeners[type]=callback;},setAttribute(k,v){this.attributes[k]=v;},focus(){},
        getBoundingClientRect:()=>({left:0,top:0,width:400,height:300}),getContext:()=>ctx,
        setPointerCapture(){this.captured=true;},hasPointerCapture(){return this.captured;},releasePointerCapture(){this.captured=false;}});
    const original={vertices:[[0,0,0],[1,0,0],[1,1,0],[0,1,0]],faces:[{vertices:[0,1,2,3],uvs:[[0,0],[1,0],[1,1],[0,1]],materialIndex:1}]};
    const object={uuid:'uv-cube',name:'Cube',editableMesh:structuredClone(original)};const commands=[],applies=[];let selected3D=[];
    const windowRef={document:{createElement:element},engineRef:{gameObjects:[object]},
        requestAnimationFrame(callback){const id=++serial;frames.set(id,callback);return id;},cancelAnimationFrame(id){frames.delete(id);},
        addEventListener(type,callback){listeners.set(type,callback);},removeEventListener(type){listeners.delete(type);},
        ResizeObserver:class{observe(){}disconnect(){disconnected=true;}},
        Image:class{naturalWidth=256;naturalHeight=128;set src(value){this.url=value;this.onload();}},
        uiGetTexturePreviewUrl:path=>`/local/${path}`,uiShowTextureAssetPicker:(_button,select)=>select('textures/grid.png'),
        __meshEditController:{getSelectionSnapshot:()=>({uuid:object.uuid,mode:'face',faceIndices:[...selected3D],activeFace:selected3D.at(-1)??-1}),applyUVData(uuid,data,options={markDirty:true}){
            assert.equal(uuid,object.uuid);object.editableMesh=structuredClone(data);applies.push(options);
            listeners.get('edge-mesh-data-changed')?.({detail:{uuid}});return true;}},
        historyRef:{execute(command){commands.push(command);command.execute();}}};
    const flush=()=>{for(let guard=0;frames.size&&guard<20;guard++){const tasks=[...frames.values()];frames.clear();tasks.forEach(cb=>cb());}assert.equal(frames.size,0);};
    const panel={options:{objectUUID:object.uuid}},root=createUVEditorPanelContent(panel,{windowRef});flush();
    const header=root.children[0],canvas=root.children[1].children[0];
    const event=(x,y)=>({clientX:x,clientY:y,button:0,pointerId:1,preventDefault(){}});
    const key=code=>root.listeners.keydown({code,target:canvas,preventDefault(){},stopPropagation(){}});
    canvas.listeners.pointerdown(event(80,270));canvas.listeners.pointermove(event(104,246));
    assert.equal(applies.length,0,'Pointer events queue one preview per animation frame');flush();
    assert.ok(Math.abs(object.editableMesh.faces[0].uvs[0][0]-0.1)<1e-8);
    assert.ok(Math.abs(object.editableMesh.faces[0].uvs[0][1]-0.1)<1e-8);
    assert.equal(applies[0].markDirty,false);assert.equal(commands.length,0);
    canvas.listeners.pointerup(event(104,246));flush();assert.equal(commands.length,1);
    const after=structuredClone(object.editableMesh);commands[0].undo();flush();assert.deepEqual(object.editableMesh,original);
    commands[0].execute();flush();assert.deepEqual(object.editableMesh,after);
    assert.equal(header.children.length,5,'Header includes the Unwrap menu and selection filter');
    const tools=root.children[1].children[1],toolButtons=tools.children.filter(b=>b.attributes['data-uv-tool']);
    assert.equal(toolButtons.length,9);assert.ok(tools.style.cssText.includes('grid-auto-flow:column'));
    assert.ok(tools.style.cssText.includes('repeat(5,34px)'));
    const tool=id=>toolButtons.find(b=>b.attributes['data-uv-tool']===id);
    tool('dynamic').listeners.click();key('KeyA');key('KeyA');flush();
    key('KeyR');key('Numpad9');key('Digit0');flush();
    assert.ok(Math.abs(object.editableMesh.faces[0].uvs[0][0]-0.95)<1e-8);
    assert.ok(root.children[2].textContent.includes('90°'));
    const locked=structuredClone(object.editableMesh);canvas.listeners.pointermove(event(350,100));flush();
    assert.deepEqual(object.editableMesh,locked,'Mouse movement must not replace a typed rotation');key('Escape');flush();
    key('KeyS');key('Digit2');key('KeyX');flush();
    assert.ok(Math.abs(object.editableMesh.faces[0].uvs[0][0]+0.325)<1e-8);
    assert.ok(Math.abs(object.editableMesh.faces[0].uvs[0][1]-0.1)<1e-8);
    key('Backspace');key('NumpadDecimal');key('Numpad5');key('NumpadSubtract');flush();
    assert.ok(Math.abs(object.editableMesh.faces[0].uvs[0][0]-0.7375)<1e-8);
    key('NumpadEnter');flush();const numericCommand=commands.at(-1);numericCommand.undo();flush();assert.deepEqual(object.editableMesh,after);
    tool('vertex').listeners.click();canvas.listeners.dblclick(event(105,246));flush();
    key('KeyG');key('Digit2');flush();
    assert.ok(Math.abs(object.editableMesh.faces[0].uvs[0][0]-2.1)<1e-8);
    assert.ok(Math.abs(object.editableMesh.faces[0].uvs[1][0]-3)<1e-8);
    assert.deepEqual(object.editableMesh.faces[0].uvs[2],after.faces[0].uvs[2]);key('Escape');flush();
    tool('translate').listeners.click();
    tool('edge').listeners.click();flush();
    canvas.listeners.pointerdown(event(212,258));canvas.listeners.pointerup(event(212,258));flush();
    canvas.listeners.pointerdown(event(282,258));canvas.listeners.pointermove(event(306,234));canvas.listeners.pointerup(event(306,234));flush();
    assert.ok(Math.abs(object.editableMesh.faces[0].uvs[0][0]-0.2)<1e-8);
    assert.ok(Math.abs(object.editableMesh.faces[0].uvs[0][1]-0.1)<1e-8,'U gizmo must constrain movement to U');
    assert.ok(Math.abs(object.editableMesh.faces[0].uvs[1][0]-1.1)<1e-8,'Edge picking must transform both UV endpoints');
    tool('snap').listeners.click();flush();assert.equal(panel.options.uvSnap,true);
    canvas.listeners.pointerdown(event(236,258));canvas.listeners.pointermove(event(243,258));flush();
    assert.ok(Math.abs(object.editableMesh.faces[0].uvs[0][0]-0.25)<1e-8);
    key('Escape');flush();assert.ok(Math.abs(object.editableMesh.faces[0].uvs[0][0]-0.2)<1e-8);
    tool('dynamic').listeners.click();flush();key('KeyA');key('KeyA');flush();
    const beforeDynamic=structuredClone(object.editableMesh);
    canvas.listeners.pointermove(event(300,150));key('KeyG');canvas.listeners.pointermove(event(324,126));flush();key('Enter');flush();
    object.editableMesh.faces[0].uvs.forEach((uv,i)=>assert.ok(Math.abs(uv[0]-beforeDynamic.faces[0].uvs[i][0]-0.1)<1e-8));
    tool('rotate').listeners.click();flush();
    canvas.listeners.pointerdown(event(294,120));canvas.listeners.pointermove(event(242,68));canvas.listeners.pointerup(event(242,68));flush();
    assert.ok(Math.abs(object.editableMesh.faces[0].uvs[0][0]-1.1)<1e-8,'Rotation gizmo should rotate UVs by 90 degrees');
    assert.ok(Math.abs(object.editableMesh.faces[0].uvs[0][1]-0.25)<1e-8);
    tool('scale').listeners.click();flush();
    canvas.listeners.pointerdown(event(312,120));canvas.listeners.pointermove(event(382,120));canvas.listeners.pointerup(event(382,120));flush();
    assert.ok(Math.abs(object.editableMesh.faces[0].uvs[0][0]-1.525)<1e-8,'Scale gizmo must scale about the selection pivot');
    assert.ok(Math.abs(object.editableMesh.faces[0].uvs[0][1]-0.25)<1e-8);
    assert.deepEqual(object.editableMesh.vertices,original.vertices);
    tool('face').listeners.click();flush();assert.equal(panel.options.uvSelectionMode,'face');
    tool('pivot').listeners.click();tools.children.at(-1).children[2].listeners.click();flush();
    assert.equal(panel.options.uvPivot,'individual');
    tool('snap').listeners.contextmenu({preventDefault(){}});
    const input=tools.children.at(-1).children[0].children[0];input.value='0.1';input.listeners.change();flush();
    assert.equal(panel.options.uvSnapStep,0.1);
    const beforeUnwrap=structuredClone(object.editableMesh),unwrap=header.children[2];
    unwrap.value='reset';unwrap.listeners.change();flush();
    assert.deepEqual(object.editableMesh.faces[0].uvs,[[0,0],[1,0],[1,1],[0,1]]);
    commands.at(-1).undo();flush();assert.deepEqual(object.editableMesh,beforeUnwrap);commands.at(-1).execute();flush();
    for(const method of ['angle-based','smart-project']){
        assert.ok(unwrap.children.some(option=>option.value===method),'New algorithms are available in the header');
        const before=structuredClone(object.editableMesh),count=commands.length;
        unwrap.value=method;unwrap.listeners.change();flush();assert.equal(commands.length,count+1);
        const after=structuredClone(object.editableMesh);assert.deepEqual(after.vertices,before.vertices);
        assert.ok(after.faces[0].uvs.flat().every(Number.isFinite));
        commands.at(-1).undo();flush();assert.deepEqual(object.editableMesh,before);
        commands.at(-1).execute();flush();assert.deepEqual(object.editableMesh,after);
    }
    const filter=header.children[3];filter.listeners.click();flush();assert.equal(filter.attributes['aria-pressed'],'true');
    assert.equal(panel.options.uvSelectionFilter,true);
    const historyCount=commands.length;
    tool('dynamic').listeners.click();key('KeyA');canvas.listeners.pointermove(event(300,150));key('KeyG');
    canvas.listeners.pointermove(event(324,126));key('Enter');flush();
    assert.equal(commands.length,historyCount,'No 3D-selected face means no visible or editable UVs');
    selected3D=[0];listeners.get('edge-mesh-selection-changed')({detail:{uuid:object.uuid}});flush();
    key('KeyA');canvas.listeners.pointermove(event(300,150));key('KeyG');canvas.listeners.pointermove(event(324,126));key('Enter');flush();
    assert.equal(commands.length,historyCount+1,'Changing the face selection must immediately reveal and enable its UVs');
    filter.listeners.click();flush();assert.equal(filter.attributes['aria-pressed'],'false');
    header.children[1].listeners.click();flush();assert.equal(panel.options.uvTexturePath,'textures/grid.png');
    assert.ok(images.length>0);assert.ok(Math.abs(images.at(-1)[3]/images.at(-1)[4]-2)<1e-8,'The texture tile must preserve image aspect');
    const strip={vertices:[],faces:[]};
    for(let y=0;y<=2;y++)for(let x=0;x<=4;x++)strip.vertices.push([x,y,0]);
    for(let y=0;y<2;y++)for(let x=0;x<4;x++){const a=y*5+x,vertices=[a,a+1,a+6,a+5];strip.faces.push({vertices,uvs:vertices.map(id=>strip.vertices[id].slice(0,2))});}
    object.editableMesh=structuredClone(strip);listeners.get('edge-mesh-data-changed')({detail:{uuid:object.uuid}});header.children[4].listeners.click();flush();
    tool('face').listeners.click();tool('dynamic').listeners.click();flush();
    canvas.listeners.pointerdown({...event(115,171.25),altKey:true});key('KeyG');
    for(const code of ['Digit0','Period','Numpad2','Digit5'])key(code);key('Enter');flush();
    object.editableMesh.faces.slice(0,4).forEach((face,i)=>face.uvs.forEach((uv,j)=>assert.ok(Math.abs(uv[0]-strip.faces[i].uvs[j][0]-0.25)<1e-8)));
    assert.deepEqual(object.editableMesh.faces[4].uvs[2],strip.faces[4].uvs[2],'Alt-click must select one face strip only');
    commands.at(-1).undo();flush();
    tool('vertex').listeners.click();canvas.listeners.dblclick(event(201,150));key('KeyG');key('KeyY');
    for(const code of ['NumpadSubtract','NumpadDecimal','Numpad5'])key(code);key('NumpadEnter');flush();
    object.editableMesh.faces.forEach((face,i)=>face.uvs.forEach((uv,j)=>{
        const selected=strip.vertices[face.vertices[j]][1]===1;
        assert.ok(Math.abs(uv[1]-strip.faces[i].uvs[j][1]-(selected?-0.5:0))<1e-8,'Double-click selects exactly the vertex row');
    }));
    root._panelSetVisible(false);root._panelSetVisible(true);flush();
    root._panelCleanup();assert.equal(disconnected,true);assert.equal(frames.size,0);assert.equal(listeners.size,0);assert.equal(panel._uvEditor,undefined);
});
