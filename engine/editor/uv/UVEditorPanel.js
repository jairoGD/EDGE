import { collectUVHandles, collectUVEdges, uvPointInPolygon, selectUVInRectangle } from './UVEditorData.js?v=3';
import { createUVEditorCanvas } from './UVEditorCanvas.js?v=3';
import { createUVEditorToolbar } from './UVEditorToolbar.js?v=1';
import { uvSelectionPivot, transformUVSelection, uvTransformParameters } from './UVEditorTransform.js?v=2';
import { hitUVGizmo } from './UVEditorGizmo.js?v=1';
import { createUVEditorHeaderTools } from './UVEditorHeaderTools.js?v=3';
import { unwrapEditableUVs, UV_UNWRAP_METHODS } from './UVEditorUnwrap.js?v=3';
import { editUVNumericText, uvNumericParameters } from './UVEditorNumericInput.js?v=1';
import { collectUVVertexChain, collectUVFaceLoop } from './UVEditorSelection.js?v=1';

const clone=data=>JSON.parse(JSON.stringify(data));

export function createUVEditorPanelContent(panel, {windowRef=globalThis.window}={}) {
    const documentRef=windowRef.document;
    const element=(tag,text,css)=>{const e=documentRef.createElement(tag);if(text)e.textContent=text;if(css)e.style.cssText=css;return e;};
    const root=element('div',null,'display:flex;flex-direction:column;height:100%;min-height:0;background:var(--editor-surface-1);color:var(--editor-text);');
    root.className='uv-editor';
    const header=element('div',null,'display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:6px;border-bottom:1px solid var(--editor-border);');
    const target=element('span','No primitive selected','font-size:11px;margin-right:8px;');
    const button=text=>{const b=element('button',text);b.type='button';b.className='gc-btn-small';return b;};
    const texture=button('Texture…'),fit=button('Fit (F)');
    texture.title='Choose a background from project textures';
    let filterSelected=panel.options.uvSelectionFilter===true,visibleFaces=null,visibilityKey='all';
    const headerTools=createUVEditorHeaderTools({documentRef,filterEnabled:filterSelected,onUnwrap:runUnwrap,
        onFilter(enabled){cancelGesture();filterSelected=enabled;panel.options.uvSelectionFilter=enabled;selection.clear();active=-1;sync();renderer.fit();canvas.focus();}});
    header.append(target,texture,headerTools.unwrap,headerTools.filter,fit);
    const host=element('div',null,'position:relative;flex:1;min-height:0;overflow:hidden;');
    const canvas=element('canvas',null,'position:absolute;inset:0;width:100%;height:100%;touch-action:none;outline:none;');
    canvas.tabIndex=0;canvas.setAttribute('aria-label','UV map editor');host.append(canvas);
    const help='Shift: multi-select · Double-click: vertex chain · Alt-click edge: face loop · Dynamic: G/R/S + number';
    const status=element('div',help,'padding:4px 8px;font-size:10px;color:var(--editor-text-muted);');
    root.append(header,host,status);
    let uuid=panel.options?.objectUUID||null,handles=[],selection=new Set(),mode='vertex',image=null,gesture=null,box=null;
    let imageSerial=0,disposed=false,ownApply=false;
    let previewFrame=0,pendingPreview=null;
    let toolbar=null,active=-1,lastPointer=null,chainHint=null;
    const getObject=()=>windowRef.engineRef?.gameObjects?.find(o=>o.uuid===uuid);
    const makeHandles=data=>collectUVHandles(data,visibleFaces);
    const getGizmo=()=>{const pivot=uvSelectionPivot(handles,selection,toolbar?.state.pivot,active);return pivot?{tool:toolbar?.state.tool||'translate',pivot}:null;};
    const renderer=createUVEditorCanvas(canvas,{windowRef,getData:()=>getObject()?.editableMesh,
        getHandles:()=>handles,getSelection:()=>selection,getImage:()=>image,getBox:()=>box,getGizmo,getVisibleFaces:()=>visibleFaces});
    toolbar=createUVEditorToolbar({documentRef,windowRef,options:panel.options,onChange(state){cancelGesture();mode=state.selectionMode;renderer.schedule();canvas.focus();}});
    host.append(toolbar.element);mode=toolbar.state.selectionMode;
    function sync() {
        if(disposed)return;
        const object=getObject();
        const selected3D=windowRef.__meshEditController?.getSelectionSnapshot?.();
        visibleFaces=filterSelected?new Set(selected3D?.uuid===uuid?selected3D.faceIndices:[]):null;
        const nextKey=visibleFaces?[...visibleFaces].sort((a,b)=>a-b).join(','):'all';
        if(nextKey!==visibilityKey){selection.clear();active=-1;chainHint=null;visibilityKey=nextKey;}
        handles=makeHandles(object?.editableMesh);
        selection=new Set([...selection].filter(id=>handles[id]));
        target.textContent=object?.name||'No primitive selected';
        updateTransformStatus();
        canvas.style.cursor=object?'crosshair':'default';renderer.schedule();
    }
    function apply(data,markDirty=false){
        ownApply=true;
        try{return windowRef.__meshEditController?.applyUVData(uuid,data,{markDirty})===true;}
        finally{ownApply=false;}
    }
    function flushPreview(){
        if(previewFrame)windowRef.cancelAnimationFrame(previewFrame);
        previewFrame=0;
        const data=pendingPreview;pendingPreview=null;
        if(data){apply(data);renderer.schedule();}
    }
    function cancelGesture(){
        if(previewFrame)windowRef.cancelAnimationFrame(previewFrame);
        previewFrame=0;pendingPreview=null;
        if(gesture?.kind==='transform')apply(gesture.before);
        gesture=null;box=null;sync();
    }
    function beginTransform(tool,pixel,axis=null,modal=false){
        if(!selection.size||!getObject()?.editableMesh)return false;
        const pivot=uvSelectionPivot(handles,selection,toolbar.state.pivot,active),pivotPixel=renderer.toPixel(pivot);
        const start=[...pixel];
        if(tool!=='translate'&&Math.hypot(start[0]-pivotPixel[0],start[1]-pivotPixel[1])<8)start[0]+=80;
        gesture={kind:'transform',tool,axis,modal,pivotPixel,before:clone(getObject().editableMesh),
            handles:makeHandles(getObject().editableMesh),selected:new Set(selection),active,pivotMode:toolbar.state.pivot,
            start:{uv:renderer.fromPixel(start),pixel:start},moved:false,numericText:'',aspect:image?.naturalWidth/image?.naturalHeight||1};
        updateTransformStatus();
        return true;
    }
    function updateTransformStatus(){
        if(!gesture?.modal){status.textContent=help;return;}
        const name={translate:'Move',rotate:'Rotate',scale:'Scale'}[gesture.tool],axis=gesture.axis?` ${gesture.axis.toUpperCase()}`:'';
        status.textContent=`${name}${axis}: ${gesture.numericText||'type a value'}${gesture.tool==='rotate'&&gesture.numericText?'°':''} · X/Y: axis · Enter: confirm · Esc: cancel`;
    }
    function queueTransform(params){
        const data=clone(gesture.before);transformUVSelection(data,gesture.handles,gesture.selected,{...gesture,...params});
        pendingPreview=data;
        if(!previewFrame)previewFrame=windowRef.requestAnimationFrame(flushPreview);
        gesture.moved=Object.entries(params).some(([key,value])=>Math.abs(value-(key==='sx'||key==='sy'?1:0))>1e-9);handles=makeHandles(data);
        renderer.schedule();updateTransformStatus();
    }
    function refreshTransform(){
        const p=lastPointer||gesture.start.pixel;
        queueTransform(gesture.numericText?uvNumericParameters(gesture.tool,gesture.numericText,gesture.axis)
            :uvTransformParameters(gesture.tool,gesture.start,{pixel:p,uv:renderer.fromPixel(p)},gesture.pivotPixel,
                gesture.axis,toolbar.state.snap||gesture.ctrlKey,toolbar.state.step));
    }
    function runUnwrap(method){
        if(windowRef.engineRef?.isPlaying||!getObject()?.editableMesh)return;
        if(gesture)confirmGesture();
        const objectUUID=uuid,before=clone(getObject().editableMesh),after=clone(before);
        const allowed=new Set(before.faces.flatMap((_,id)=>!visibleFaces||visibleFaces.has(id)?[id]:[]));
        const chosen=new Set([...selection].flatMap(id=>(handles[id]?.corners||[]).map(c=>c.face)));
        const selected3D=windowRef.__meshEditController?.getSelectionSnapshot?.();
        const requested=chosen.size?[...chosen]:selected3D?.uuid===uuid&&selected3D.faceIndices.length?selected3D.faceIndices:[...allowed];
        const ids=requested.filter(id=>allowed.has(id));
        const activeIds=Array.isArray(active)?active:[active];
        const activeFace=handles[activeIds.at(-1)]?.corners.at(-1)?.face??selected3D?.activeFace??ids[0];
        const result=unwrapEditableUVs(after,ids,method,{activeFace});
        if(!result.length){windowRef.showToast?.(method==='rectify'?'Select quad faces to rectify.':method==='angle-based'?
            'Unable to unwrap this selection. Mark seams to open closed surfaces, or use Smart UV Project.':'Select faces to unwrap.');return;}
        const affected=new Set(result);
        const set=data=>{windowRef.__meshEditController?.applyUVData(objectUUID,data);
            if(!disposed&&uuid===objectUUID){sync();selection=new Set(handles.flatMap((h,id)=>h.corners.some(c=>affected.has(c.face))?[id]:[]));renderer.fit();}};
        const command={name:`UV ${UV_UNWRAP_METHODS.find(m=>m.id===method)?.label||'Unwrap'}`,execute:()=>set(after),undo:()=>set(before)};
        if(windowRef.historyRef?.execute)windowRef.historyRef.execute(command);else command.execute();canvas.focus();
    }
    function confirmGesture(){
        if(!gesture)return;
        flushPreview();const current=gesture;gesture=null;box=null;
        if(current.kind==='transform'&&current.moved){
            const objectUUID=uuid,before=current.before,after=clone(getObject().editableMesh);
            const set=data=>windowRef.__meshEditController?.applyUVData(objectUUID,data);
            const command={name:`UV ${current.tool}`,execute:()=>set(after),undo:()=>set(before)};
            if(windowRef.historyRef?.execute)windowRef.historyRef.execute(command);else command.execute();
        }
        sync();
    }
    function point(event){const r=canvas.getBoundingClientRect();return[event.clientX-r.left,event.clientY-r.top];}
    function selectedFaceAt(p){
        const data=getObject()?.editableMesh;
        if(!data)return[];
        for(let i=data.faces.length-1;i>=0;i--){
            if(visibleFaces&&!visibleFaces.has(i))continue;
            const face=data.faces[i];
            if(uvPointInPolygon(p,face.uvs.map(renderer.toPixel)))return handles.flatMap((h,id)=>h.corners.some(c=>c.face===i)?[id]:[]);
        }
        return[];
    }
    function selectedEdgeAt(p){
        let closest=8,hit=[];
        for(const edge of collectUVEdges(getObject()?.editableMesh,handles)){
            const a=renderer.toPixel(handles[edge.a].uv),b=renderer.toPixel(handles[edge.b].uv),dx=b[0]-a[0],dy=b[1]-a[1];
            const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
            const distance=Math.hypot(p[0]-a[0]-dx*t,p[1]-a[1]-dy*t);
            if(distance<closest){closest=distance;hit=[edge.a,edge.b];}
        }return hit;
    }
    function selectedVertexAt(p){
        let distance=9,found=-1;
        handles.forEach((h,id)=>{const q=renderer.toPixel(h.uv),d=Math.hypot(p[0]-q[0],p[1]-q[1]);if(d<distance){distance=d;found=id;}});
        return found;
    }
    canvas.addEventListener('pointerdown',event=>{
        if(windowRef.engineRef?.isPlaying)return;
        canvas.focus();const p=point(event);
        lastPointer=p;
        if(gesture?.modal){event.preventDefault();if(event.button===2)cancelGesture();else if(event.button===0)confirmGesture();return;}
        if(event.button===1||event.button===2){gesture={kind:'pan',start:p,u:renderer.view.u,v:renderer.view.v};}
        else if(event.button===0&&getObject()?.editableMesh){
            if(mode==='face'&&event.altKey){
                const pair=selectedEdgeAt(p),faces=collectUVFaceLoop(getObject().editableMesh,handles,pair),faceSet=new Set(faces);
                if(faces.length){
                    const ids=handles.flatMap((h,id)=>h.corners.some(c=>faceSet.has(c.face))?[id]:[]);
                    selection=new Set(event.shiftKey?[...selection,...ids]:ids);
                    active=handles.flatMap((h,id)=>h.corners.some(c=>c.face===faces.at(-1))?[id]:[]);renderer.schedule();
                }
                event.preventDefault();return;
            }
            const axis=!event.shiftKey?hitUVGizmo(p,getGizmo(),renderer.toPixel):null;
            if(axis){beginTransform(toolbar.state.tool,p,axis==='all'?null:axis);canvas.setPointerCapture(event.pointerId);event.preventDefault();return;}
            let hit=[];
            if(mode==='face')hit=selectedFaceAt(p);
            else if(mode==='edge')hit=selectedEdgeAt(p);
            else{
                const found=selectedVertexAt(p);
                if(found>=0)hit=[found];
            }
            if(hit.length){
                if(event.shiftKey&&hit.every(id=>selection.has(id))){hit.forEach(id=>selection.delete(id));renderer.schedule();return;}
                if(!event.shiftKey&&!hit.every(id=>selection.has(id)))selection.clear();
                hit.forEach(id=>selection.add(id));
                if(mode==='vertex')chainHint={start:hit[0],previous:typeof active==='number'&&active!==hit[0]?active:chainHint?.previous??-1};
                active=hit.length===1?hit[0]:[...hit];
                if(toolbar.state.tool==='translate')beginTransform('translate',p);
            }else{if(!event.shiftKey)selection.clear();gesture={kind:'box',start:p,previous:new Set(selection)};}
        }else return;
        if(gesture)canvas.setPointerCapture(event.pointerId);event.preventDefault();renderer.schedule();
    });
    canvas.addEventListener('dblclick',event=>{
        if(mode!=='vertex'||event.button!==0||windowRef.engineRef?.isPlaying||gesture?.modal)return;
        const p=point(event),start=selectedVertexAt(p);if(start<0)return;
        if(gesture)cancelGesture();
        const uv=renderer.fromPixel(p),direction=uv.map((value,i)=>value-handles[start].uv[i]);
        const chain=collectUVVertexChain(getObject().editableMesh,handles,start,
            {previous:chainHint?.start===start?chainHint.previous:-1,direction});
        selection=new Set(event.shiftKey?[...selection,...chain]:chain);active=start;renderer.schedule();event.preventDefault();
    });
    canvas.addEventListener('pointermove',event=>{
        const p=point(event);
        lastPointer=p;
        if(!gesture)return;
        if(gesture.kind==='pan'){
            const current=renderer.fromPixel(p),start=renderer.fromPixel(gesture.start);
            renderer.view.u=gesture.u-(current[0]-start[0]);renderer.view.v=gesture.v-(current[1]-start[1]);
        }else if(gesture.kind==='transform'){
            if(gesture.numericText)return;
            gesture.ctrlKey=event.ctrlKey;refreshTransform();
        }else{
            box={x:Math.min(p[0],gesture.start[0]),y:Math.min(p[1],gesture.start[1]),w:Math.abs(p[0]-gesture.start[0]),h:Math.abs(p[1]-gesture.start[1])};
            selection=new Set([...gesture.previous,...selectUVInRectangle(getObject().editableMesh,handles,mode,box,renderer.toPixel)]);
        }
        renderer.schedule();
    });
    canvas.addEventListener('pointerup',event=>{
        if(!gesture||gesture.modal)return;
        confirmGesture();
        if(canvas.hasPointerCapture?.(event.pointerId))canvas.releasePointerCapture(event.pointerId);
        sync();
    });
    canvas.addEventListener('pointercancel',cancelGesture);
    canvas.addEventListener('lostpointercapture',()=>{if(gesture)cancelGesture();});
    canvas.addEventListener('contextmenu',event=>event.preventDefault());
    canvas.addEventListener('wheel',event=>{
        event.preventDefault();if(gesture)return;
        const p=point(event),before=renderer.fromPixel(p);
        renderer.view.scale=Math.max(8,Math.min(20000,renderer.view.scale*Math.exp(-event.deltaY*0.001)));
        const after=renderer.fromPixel(p);renderer.view.u+=before[0]-after[0];renderer.view.v+=before[1]-after[1];renderer.schedule();
    },{passive:false});
    root.addEventListener('keydown',event=>{
        if(event.target!==canvas)return;
        if((event.ctrlKey||event.metaKey)&&event.code==='KeyZ')return;
        const numericText=gesture?.modal?editUVNumericText(gesture.numericText,event):null;
        if(event.code==='Escape'){cancelGesture();event.preventDefault();}
        else if(gesture?.modal&&['Enter','NumpadEnter'].includes(event.code)){confirmGesture();event.preventDefault();}
        else if(gesture?.modal&&['KeyX','KeyY','KeyU','KeyV'].includes(event.code)){
            gesture.axis=['KeyX','KeyU'].includes(event.code)?'u':'v';refreshTransform();event.preventDefault();
        }
        else if(numericText!==null){
            gesture.numericText=numericText;
            if(!numericText&&lastPointer)gesture.start={pixel:[...lastPointer],uv:renderer.fromPixel(lastPointer)};
            queueTransform(uvNumericParameters(gesture.tool,numericText,gesture.axis));event.preventDefault();
        }
        else if(!gesture&&!event.repeat&&!event.ctrlKey&&!event.metaKey&&toolbar.state.tool==='dynamic'&&['KeyG','KeyR','KeyS'].includes(event.code)){
            beginTransform({KeyG:'translate',KeyR:'rotate',KeyS:'scale'}[event.code],lastPointer||[renderer.view.width/2+80,renderer.view.height/2],null,true);event.preventDefault();
        }
        else if(!gesture&&!event.repeat&&!event.ctrlKey&&!event.metaKey&&['KeyW','KeyE','KeyR'].includes(event.code)){
            toolbar.setTool({KeyW:'translate',KeyE:'rotate',KeyR:'scale'}[event.code]);event.preventDefault();
        }
        else if(!gesture&&event.code==='KeyA'){selection=selection.size?new Set():new Set(handles.map((_,i)=>i));active=[...selection].at(-1)??-1;renderer.schedule();event.preventDefault();}
        else if(!gesture&&event.code==='KeyF'){renderer.fit();event.preventDefault();}
        event.stopPropagation();
    });
    fit.addEventListener('click',()=>{renderer.fit();canvas.focus();});
    function setTexture(path){
        const serial=++imageSerial;panel.options.uvTexturePath=path||null;image=null;
        texture.textContent=path?.split('/').at(-1)||'Texture…';texture.title=path||'Choose a background texture';
        if(!path){renderer.fit();return;}
        const next=new windowRef.Image();
        next.onload=()=>{if(!disposed&&serial===imageSerial){image=next;renderer.fit();}};
        next.onerror=()=>{if(!disposed&&serial===imageSerial){status.textContent='Could not preview this texture. Choose another image.';renderer.schedule();}};
        next.src=windowRef.uiGetTexturePreviewUrl?.(path)||`/fs/read?path=${encodeURIComponent(windowRef.engineRef?.absolutizePath(path)||path)}`;
        renderer.schedule();
    }
    texture.addEventListener('click',()=>windowRef.uiShowTextureAssetPicker?.(texture,setTexture));
    const onMeshChanged=event=>{if(event.detail?.uuid===uuid&&!ownApply){
        if(previewFrame)windowRef.cancelAnimationFrame(previewFrame);previewFrame=0;pendingPreview=null;
        gesture=null;box=null;chainHint=null;sync();}};
    const onSelectionChanged=()=>{if(!getObject()){selection.clear();sync();}};
    const onMeshSelectionChanged=()=>{if(filterSelected&&!ownApply){
        if(previewFrame)windowRef.cancelAnimationFrame(previewFrame);previewFrame=0;pendingPreview=null;gesture=null;box=null;sync();}};
    windowRef.addEventListener('edge-mesh-data-changed',onMeshChanged);windowRef.addEventListener('edge-object-selection-changed',onSelectionChanged);
    windowRef.addEventListener('edge-mesh-selection-changed',onMeshSelectionChanged);
    const observer=windowRef.ResizeObserver?new windowRef.ResizeObserver(()=>renderer.schedule()):null;observer?.observe(host);
    windowRef.addEventListener('resize',renderer.schedule);
    const api={setObject(next){if(next===uuid){sync();return;}cancelGesture();uuid=next;chainHint=null;panel.options.objectUUID=uuid;selection.clear();sync();renderer.fit();}};
    panel._uvEditor=api;
    root._panelSetVisible=visible=>{if(!visible&&gesture)cancelGesture();if(visible)sync();};
    root._panelCleanup=()=>{cancelGesture();disposed=true;imageSerial++;observer?.disconnect();renderer.dispose();toolbar.dispose();
        windowRef.removeEventListener('edge-mesh-data-changed',onMeshChanged);windowRef.removeEventListener('edge-object-selection-changed',onSelectionChanged);
        windowRef.removeEventListener('edge-mesh-selection-changed',onMeshSelectionChanged);
        windowRef.removeEventListener('resize',renderer.schedule);if(panel._uvEditor===api)delete panel._uvEditor;};
    sync();if(panel.options?.uvTexturePath)setTexture(panel.options.uvTexturePath);
    return root;
}
