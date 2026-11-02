// Session-only visibility: never remove polygons from the saved editable mesh.
export function createMeshEditVisibility(buildGeometry,listEdges){
    const hidden=new Set();let owner=null,full=null,preview=null;
    function keys(data){const occurrences=new Map();return data.faces.map(face=>{
        const shape=face.vertices.map(id=>data.vertices[id].join(',')).sort().join('|'),n=occurrences.get(shape)||0;
        occurrences.set(shape,n+1);return`${shape}#${n}`;
    });}
    let cachedData=null,cachedFaces=null,revision=0,cachedRevision=-1;
    function visibleFaces(data){
        if(cachedData===data&&cachedRevision===revision)return cachedFaces;
        cachedData=data;cachedRevision=revision;
        return cachedFaces=new Set(hidden.size?keys(data).flatMap((key,id)=>hidden.has(key)?[]:[id]):data.faces.map((_,id)=>id));
    }
    function visibleElements(data,mode){
        const faces=visibleFaces(data);if(mode==='face')return faces;
        if(mode==='vertex'&&!hidden.size)return new Set(data.vertices.map((_,id)=>id));
        if(mode==='edge')return new Set(listEdges(data).flatMap((edge,id)=>edge.faces.some(face=>faces.has(face))?[id]:[]));
        return new Set([...faces].flatMap(id=>data.faces[id].vertices));
    }
    function restore(object=owner){if(!owner||object!==owner)return;owner.mesh.geometry=full;preview.dispose();owner=null;full=null;preview=null;}
    function apply(object){
        restore(object);if(!hidden.size||!object?.editableMesh)return;
        const data=object.editableMesh,ids=[...visibleFaces(data)];full=object.mesh.geometry;
        preview=buildGeometry({...data,faces:ids.map(id=>data.faces[id])});
        preview.userData.triangleFaceIndices=preview.userData.triangleFaceIndices.map(index=>ids[index]);
        owner=object;object.mesh.geometry=preview;
    }
    function hide(object,mode,selection){
        const data=object.editableMesh,selected=new Set(selection),faceKeys=keys(data),edges=listEdges(data);
        const edgeFaces=new Set(edges.filter((_,id)=>selected.has(id)).flatMap(edge=>edge.faces));
        const faces=mode==='face'?[...selected]:data.faces.flatMap((face,id)=>
            (mode==='edge'?edgeFaces.has(id):face.vertices.some(v=>selected.has(v)))?[id]:[]);
        let changed=false;for(const id of faces)if(faceKeys[id]&&!hidden.has(faceKeys[id])){hidden.add(faceKeys[id]);changed=true;}
        if(changed){revision++;apply(object);}return changed;
    }
    return{visibleFaces,visibleElements,restore,apply,hide,isHidden:()=>hidden.size>0,
        reveal(object){const changed=hidden.size>0;restore(object);hidden.clear();revision++;return changed;}};
}
