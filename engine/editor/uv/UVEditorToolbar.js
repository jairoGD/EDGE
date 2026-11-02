export function createUVEditorToolbar({documentRef,windowRef,options,onChange}) {
    const root=documentRef.createElement('div');root.className='uv-editor-tools editor-no-select';
    root.setAttribute('aria-label','UV editing tools');
    root.style.cssText='position:absolute;left:10px;top:10px;z-index:2;display:grid;grid-template-rows:repeat(5,34px);grid-auto-flow:column;grid-auto-columns:34px;gap:4px;';
    const state={tool:options.uvTool||'translate',selectionMode:options.uvSelectionMode||'vertex',
        snap:options.uvSnap===true,pivot:options.uvPivot||'median',step:options.uvSnapStep||0.05};
    const buttons=new Map();let popup=null;
    const definitions=[['translate','move','Move (W)'],['rotate','rotate','Rotate (E)'],['scale','scale','Scale (R)'],
        ['dynamic','dynamic','Dynamic (G: Move, R: Rotate, S: Scale)'],['snap','snap','Snap (hold Ctrl; right-click for step)'],
        ['pivot','pivot-median','Pivot Point'],['vertex','mesh-vertex','Select vertices'],['edge','mesh-edge','Select edges'],['face','mesh-face','Select faces']];
    function refresh(){
        for(const [id,b]of buttons){const active=id===state.tool||id===state.selectionMode||(id==='snap'&&state.snap);
            b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));
            b.style.background=active?'var(--editor-accent, #2563eb)':'var(--editor-surface-3, #292929)';
            if(id==='pivot')b.style.setProperty('--toolbar-gizmo-icon',`url('engine/editor/ui/icons/pivot-${state.pivot}.svg')`);
        }
    }
    function close(){popup?.remove();popup=null;}
    function change(key,value){close();state[key]=value;
        Object.assign(options,{uvTool:state.tool,uvSelectionMode:state.selectionMode,uvSnap:state.snap,uvPivot:state.pivot,uvSnapStep:state.step});
        refresh();onChange(state);
    }
    function makePopup(){close();popup=documentRef.createElement('div');
        popup.style.cssText='position:absolute;left:78px;top:0;width:160px;padding:7px;background:var(--editor-surface-2,#252525);border:1px solid var(--editor-border,#555);border-radius:4px;box-shadow:0 3px 12px #0006;';root.append(popup);return popup;}
    function showPivot(){const menu=makePopup();
        for(const [id,label]of [['active','Active Element'],['median','Median Point'],['individual','Individual Origins']]){
            const b=documentRef.createElement('button');b.type='button';b.textContent=label;b.className='gc-btn-small';
            b.style.cssText='display:block;width:100%;padding:7px;text-align:left;';b.setAttribute('aria-checked',String(state.pivot===id));
            b.addEventListener('click',()=>change('pivot',id));menu.append(b);
        }
    }
    for(const [id,icon,title]of definitions){const b=documentRef.createElement('button');b.type='button';b.title=title;
        b.className='tool-btn toolbar-gizmo-btn';b.setAttribute('aria-label',title);b.setAttribute('data-uv-tool',id);
        b.style.cssText=`width:34px;min-width:34px;height:34px;box-sizing:border-box;margin:0;padding:0;border:1px solid var(--editor-border,#444);border-radius:3px;--toolbar-gizmo-icon:url('engine/editor/ui/icons/${icon}.svg');`;
        const span=documentRef.createElement('span');span.className='toolbar-gizmo-icon';b.append(span);root.append(b);buttons.set(id,b);
        b.addEventListener('click',()=>id==='pivot'?showPivot():change(['vertex','edge','face'].includes(id)?'selectionMode':id==='snap'?'snap':'tool',id==='snap'?!state.snap:id));
        if(id==='snap')b.addEventListener('contextmenu',event=>{event.preventDefault();const menu=makePopup(),label=documentRef.createElement('label'),input=documentRef.createElement('input');
            label.textContent='UV step ';input.type='number';input.min='0.001';input.step='0.01';input.value=String(state.step);input.style.width='75px';
            input.addEventListener('change',()=>{const value=Number(input.value);if(Number.isFinite(value)&&value>0)change('step',value);});
            label.append(input);menu.append(label);input.focus();});
    }
    const outside=event=>{if(!root.contains(event.target))close();};windowRef.addEventListener('pointerdown',outside,true);refresh();
    return{element:root,state,setTool:tool=>change('tool',tool),dispose(){close();windowRef.removeEventListener('pointerdown',outside,true);}};
}
