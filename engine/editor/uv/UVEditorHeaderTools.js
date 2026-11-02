import { UV_UNWRAP_METHODS } from './UVEditorUnwrap.js?v=3';

export function createUVEditorHeaderTools({documentRef,filterEnabled,onUnwrap,onFilter}){
    const unwrap=documentRef.createElement('select');unwrap.className='gc-btn-small';
    unwrap.setAttribute('aria-label','Unwrap');unwrap.title='Automatically map selected faces; uses all visible faces when nothing is selected';
    unwrap.style.cssText='padding:4px 7px;background:var(--editor-surface-2);color:var(--editor-text);border:1px solid var(--editor-border);border-radius:3px;';
    const placeholder=documentRef.createElement('option');placeholder.value='';placeholder.textContent='Unwrap';placeholder.disabled=true;placeholder.hidden=true;unwrap.append(placeholder);
    for(const method of UV_UNWRAP_METHODS){const option=documentRef.createElement('option');option.value=method.id;option.textContent=method.label;unwrap.append(option);}
    unwrap.value='';unwrap.addEventListener('change',()=>{const method=unwrap.value;unwrap.value='';onUnwrap(method);});
    const filter=documentRef.createElement('button');filter.type='button';filter.className='tool-btn gc-btn-small toolbar-gizmo-btn';
    filter.title='Only show UVs for faces selected in the 3D View';filter.setAttribute('aria-label',filter.title);
    filter.style.cssText="width:28px;min-width:28px;height:26px;padding:3px;--toolbar-gizmo-icon:url('engine/editor/ui/icons/uv-selection-filter.svg');";
    const icon=documentRef.createElement('span');icon.className='toolbar-gizmo-icon';filter.append(icon);
    const refresh=()=>{filter.setAttribute('aria-pressed',String(filterEnabled));filter.classList.toggle('active',filterEnabled);};
    filter.addEventListener('click',()=>{filterEnabled=!filterEnabled;refresh();onFilter(filterEnabled);});refresh();
    return{unwrap,filter};
}
