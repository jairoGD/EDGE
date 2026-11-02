const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('context menu checkboxes reflect checked state and execute one toggle per click', async () => {
    const { createContextMenuController } = await loadEsmModuleFromRepo('engine/editor/ui/ContextMenuController.js');
    const makeElement = tag => ({ tagName: tag, style: {}, children: [], attributes: {},
        appendChild(child) { this.children.push(child); },
        setAttribute(name,value) { this.attributes[name]=value; },
        getBoundingClientRect: () => ({ right:100,bottom:100,width:100,height:100 }) });
    const menu=makeElement('div');
    const documentRef={createElement:makeElement,getElementById:()=>menu};
    const windowRef={innerWidth:500,innerHeight:500,addEventListener(){}};
    const controller=createContextMenuController({windowRef,documentRef});let toggles=0;
    controller.showContextMenu({clientX:10,clientY:10,preventDefault(){},stopPropagation(){}},
        [{label:'Show Occluded Edges / Vertices',checked:true,action:()=>toggles++}]);
    const item=menu.children[0];
    assert.equal(item.attributes.role,'menuitemcheckbox');assert.equal(item.attributes['aria-checked'],'true');
    assert.equal(item.children[0].type,'checkbox');assert.equal(item.children[0].checked,true);
    item.onclick({stopPropagation(){}});assert.equal(toggles,1);assert.equal(menu.style.display,'none');
});
