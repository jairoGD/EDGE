import * as THREE from 'three';
import { listEditableEdges } from '../../core/mesh/EditableMesh.js?v=10';
import { knifeEditableMesh } from '../../core/mesh/EditableMeshKnife.js?v=8';
import { selectionForMeshResult } from './MeshEditResultSelection.js?v=1';
import { createMeshSurfaceQuery } from '../../core/mesh/MeshSurfaceQuery.js?v=3';
import { addSelectionDepthSurface, biasOverlayMaterial } from './MeshEditSelectionOverlay.js?v=3';
const clone = data => JSON.parse(JSON.stringify(data));

export function createMeshEditKnifeTool({ windowRef, getState, getCanvas, applyData, refreshTransformGizmo, syncToolbar, getVisibleFaces=()=>null }) {
    const getViewportCamera = () => windowRef.engineRef.getEditorViewportCamera?.() || windowRef.engineRef.camera;
    let active = null;
    const raycaster = new THREE.Raycaster();
    function pick(point) {
        const object = active.object, camera = getViewportCamera(), rect = getCanvas().getBoundingClientRect();
        camera.updateMatrixWorld(true); object.mesh.updateMatrixWorld(true);
        const ndc = new THREE.Vector2((point.x-rect.left)/rect.width*2-1, 1-(point.y-rect.top)/rect.height*2);
        raycaster.setFromCamera(ndc, camera);
        active.surfaceMatrix.copy(object.mesh.matrixWorld);
        const hit = active.surface.hitAt(ndc);
        const hitFaceIndex = active.surface.faceAt(hit);
        const data = active.before;
        const hitFace = data.faces[hitFaceIndex];
        function project(local) {
            const projected = object.mesh.localToWorld(new THREE.Vector3(...local)).project(camera);
            return { x: rect.left+(projected.x+1)*rect.width/2, y: rect.top+(1-projected.y)*rect.height/2, z: projected.z };
        }
        function visible(local) {
            return active.surface.visibleLocal(new THREE.Vector3(...local));
        }
        let nearest = 10, snapped = null;
        const candidates = [...data.vertices, ...active.strokes.flat()];
        const projectedVertices = data.vertices.map(project);
        for (let index = 0; index < candidates.length; index++) {
            const local = candidates[index];
            if (hitFace && index < data.vertices.length && !hitFace.vertices.includes(index)) continue;
            if (hitFace && index >= data.vertices.length && !active.surface.sameFaceLocal(new THREE.Vector3(...local),hitFaceIndex)) continue;
            const p = index < data.vertices.length ? projectedVertices[index] : project(local);
            const distance = Math.hypot(p.x-point.x,p.y-point.y);
            if (p.z >= -1 && p.z <= 1 && distance < nearest && visible(local)) { nearest = distance; snapped = [...local]; }
        }
        if (snapped) return snapped;
        let edgeDistance = 8;
        for (const { a,b,faces } of active.edges) {
            if (hitFace && !faces.includes(hitFaceIndex)) continue;
            const p = projectedVertices[a], q = projectedVertices[b];
            if (p.z < -1 || p.z > 1 || q.z < -1 || q.z > 1) continue;
            const dx=q.x-p.x,dy=q.y-p.y, t=THREE.MathUtils.clamp(((point.x-p.x)*dx+(point.y-p.y)*dy)/(dx*dx+dy*dy||1),0,1);
            const distance = Math.hypot(p.x+t*dx-point.x,p.y+t*dy-point.y);
            if (distance >= edgeDistance) continue;
            const start = object.mesh.localToWorld(new THREE.Vector3(...data.vertices[a])), end = object.mesh.localToWorld(new THREE.Vector3(...data.vertices[b]));
            const localRay = new THREE.Raycaster();
            localRay.setFromCamera(new THREE.Vector2((p.x+t*dx-rect.left)/rect.width*2-1,1-(p.y+t*dy-rect.top)/rect.height*2),camera);
            const onEdge = new THREE.Vector3(); localRay.ray.distanceSqToSegment(start,end,new THREE.Vector3(),onEdge);
            const local = object.mesh.worldToLocal(onEdge).toArray();
            if (visible(local)) { edgeDistance=distance; snapped=local; }
        }
        if (snapped) return snapped;
        if (hit) return object.mesh.worldToLocal(hit.point.clone()).toArray();
        const center = new THREE.Box3().setFromBufferAttribute(object.mesh.geometry.getAttribute('position')).getCenter(new THREE.Vector3());
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()),object.mesh.localToWorld(center));
        const position = raycaster.ray.intersectPlane(plane,new THREE.Vector3());
        return position ? object.mesh.worldToLocal(position).toArray() : null;
    }
    function redraw() {
        if (!active) return;
        const lines=[], points=[];
        for (const stroke of active.strokes) {
            points.push(...stroke);
            for (let i=1;i<stroke.length;i++) lines.push(stroke[i-1],stroke[i]);
        }
        const stroke = active.strokes.at(-1);
        if (active.hover) { points.push(active.hover); if(stroke.length) lines.push(stroke.at(-1),active.hover); }
        function updateGeometry(node, values) {
            let attribute = node.geometry.getAttribute('position');
            if (!attribute || attribute.count !== values.length) {
                node.geometry.dispose();
                node.geometry = new THREE.BufferGeometry();
                attribute = new THREE.Float32BufferAttribute(new Float32Array(values.length * 3), 3);
                node.geometry.setAttribute('position', attribute);
            }
            values.forEach((point, index) => attribute.setXYZ(index, ...point));
            attribute.needsUpdate = true;
            node.geometry.computeBoundingSphere();
        }
        updateGeometry(active.lines, lines); updateGeometry(active.dots, points);
        active.label && (active.label.textContent = 'Knife · visible surfaces only · Enter confirm · E new stroke · Esc cancel');
    }
    function begin() {
        const state = getState();
        if (!state.object || state.drag || active) return false;
        const group = new THREE.Group(); group.name='__editorMeshKnifePreview';group.userData.isHelper=true;
        const lines = new THREE.LineSegments(new THREE.BufferGeometry(),biasOverlayMaterial(new THREE.LineBasicMaterial({color:0xffd54a,depthTest:true,depthWrite:false})));
        const dots = new THREE.Points(new THREE.BufferGeometry(),biasOverlayMaterial(new THREE.PointsMaterial({color:0x55ffbb,size:8,sizeAttenuation:false,depthTest:true,depthWrite:false})));
        for (const node of [lines,dots]) { node.userData.isHelper=true;node.renderOrder=10005;group.add(node); }
        state.object.mesh.add(group);
        addSelectionDepthSurface(group,state.object.mesh.geometry);
        const canvas=getCanvas(), oldCursor=canvas.style?.cursor;
        if(canvas.style) canvas.style.cursor='crosshair';
        const document=windowRef.document, label=document?.body?document.createElement('div'):null;
        if(label){label.style.cssText='position:fixed;bottom:30px;left:50%;z-index:2147483001;pointer-events:none;padding:6px 10px;background:#20232b;color:white;font:12px sans-serif;';document.body.appendChild(label);}
        active={object:state.object,before:clone(state.object.editableMesh),selection:[...state.selection],mode:state.mode,
            strokes:[[]],edges:listEditableEdges(state.object.editableMesh),hover:null,group,lines,dots,label,oldCursor,press:null};
        state.object.mesh.updateMatrixWorld(true);
        active.surfaceMatrix = state.object.mesh.matrixWorld.clone();
        active.surface = createMeshSurfaceQuery(state.object.mesh.geometry, active.surfaceMatrix, getViewportCamera(), { data: active.before });
        if(windowRef.activeGizmo)windowRef.activeGizmo.visible=false;
        redraw();syncToolbar();return true;
    }
    function updatePointer(point) {
        if (!active) return false;
        const tool = active;
        tool.pendingPointer = { ...point };
        if (tool.framePending) return true;
        const update = () => {
            tool.framePending = false;
            if (active !== tool) return;
            tool.hover = pick(tool.pendingPointer);
            redraw();
        };
        if (windowRef.requestAnimationFrame) {
            tool.framePending = true;
            windowRef.requestAnimationFrame(update);
        } else update();
        return true;
    }
    function click(point) {
        if(!active)return false;
        const picked=pick(point);if(!picked)return false;
        const stroke=active.strokes.at(-1);
        if(!stroke.length || new THREE.Vector3(...stroke.at(-1)).distanceToSquared(new THREE.Vector3(...picked))>1e-14)stroke.push(picked);
        active.hover=picked;active.press={...point};redraw();return true;
    }
    function release(point) {
        if(!active?.press)return;
        if(Math.hypot(point.x-active.press.x,point.y-active.press.y)>4)click(point);
        if(active)active.press=null;
    }
    function newStroke() {
        if (!active) return;
        if (active.strokes.at(-1).length) active.strokes.push([]);
        active.hover = null;
        active.press = null;
        redraw();
    }
    function closeStroke() {
        if (!active) return;
        const stroke = active.strokes.at(-1);
        if (stroke.length < 3) return;
        if (new THREE.Vector3(...stroke[0]).distanceToSquared(new THREE.Vector3(...stroke.at(-1))) > 1e-14) stroke.push([...stroke[0]]);
        newStroke();
    }
    function cleanup() {
        const tool=active;if(!tool)return null;active=null;
        tool.surface.dispose();
        tool.group.parent?.remove(tool.group);tool.group.traverse(node=>{if(!node.userData.sharedGeometry)node.geometry?.dispose();node.material?.dispose();});tool.label?.remove();
        const canvas=getCanvas();if(canvas?.style)canvas.style.cursor=tool.oldCursor||'';
        syncToolbar();refreshTransformGizmo();return tool;
    }
    function cancel(){return !!cleanup();}
    function confirm() {
        if(!active)return false;
        const tool=active,after=clone(tool.before),camera=getViewportCamera();
        tool.object.mesh.updateMatrixWorld(true);
        const result=knifeEditableMesh(after,tool.strokes,tool.object.mesh.matrixWorld,camera,{visibleFaceIndices:getVisibleFaces()});
        cleanup();if(!result.changed)return false;
        const selected = selectionForMeshResult(after, tool.mode, { edgeKeys: result.newEdgeKeys });
        function apply(data,selection){const state=getState();if(state.object===tool.object){state.selection=new Set(state.mode===tool.mode?selection:[]);}applyData(data,tool.object);}
        const command={name:'Knife Mesh',execute:()=>apply(after,selected),undo:()=>apply(tool.before,tool.selection)};
        if(windowRef.historyRef?.execute)windowRef.historyRef.execute(command);else command.execute();return true;
    }
    return {begin,updatePointer,click,release,newStroke,closeStroke,cancel,confirm,isActive:()=>!!active};
}
