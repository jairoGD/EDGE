// Smoke test for 2D/Sprite APIs
// Auto-detects one sprite-animated material from this object.
// UP: play/select animation
// RIGHT: toggle fps (8 / 24)
// LEFT: toggle loop
// DOWN: pause/resume

let materialName = '';
let animationName = '';
let fpsFast = false;
let loopEnabled = true;
let paused = false;

function _findFirstSpriteAnimationTarget(owner) {
    if (!owner || !owner.mesh || typeof owner.mesh.traverse !== 'function') return null;

    let found = null;
    owner.mesh.traverse((node) => {
        if (found || !node || (!node.isMesh && !node.isSkinnedMesh)) return;

        const materials = Array.isArray(node.material) ? node.material : [node.material];
        for (let i = 0; i < materials.length; i++) {
            const mat = materials[i];
            if (!mat || !mat.userData || !Array.isArray(mat.userData.layers)) continue;

            const layers = mat.userData.layers;
            for (let j = 0; j < layers.length; j++) {
                const layer = layers[j];
                if (!layer || layer.isFolder) continue;
                if (!Array.isArray(layer.spriteAnimations) || layer.spriteAnimations.length === 0) continue;

                const firstAnim = layer.spriteAnimations[0];
                const matName = String(mat.name || '').trim();
                const animName = String(firstAnim && firstAnim.name ? firstAnim.name : '').trim();
                if (!matName || !animName) continue;

                found = { materialName: matName, animationName: animName };
                return;
            }
        }
    });

    return found;
}

function start() {
    if (!this || !edge) return;

    const found = _findFirstSpriteAnimationTarget(this);
    if (!found) {
        console.log('[Smoke][Sprite] no sprite animation target found on this object');
        return;
    }

    materialName = found.materialName;
    animationName = found.animationName;

    console.log('[Smoke][Sprite] started', {
        material: materialName,
        animation: animationName
    });
}

function update() {
    if (!this || !edge || !edge.Input) return;
    if (!materialName || !animationName) return;
    const sprite = edge.Sprite || null;
    const nodeApi = edge.engine && edge.engine.EDGE ? edge.engine.EDGE : null;

    if (edge.Input.pressed('up')) {
        if (sprite && typeof sprite.play === 'function') {
            sprite.play(materialName, animationName, { owner: this });
        } else if (typeof edge.set2DAnimation === 'function') {
            edge.set2DAnimation(materialName, animationName, { owner: this });
        } else if (nodeApi && typeof nodeApi.set2DAnimation === 'function') {
            nodeApi.set2DAnimation(materialName, animationName, { owner: this });
        }
        console.log('[Smoke][Sprite] set2DAnimation', { material: materialName, animation: animationName });
    }

    if (edge.Input.pressed('right')) {
        fpsFast = !fpsFast;
        const fps = fpsFast ? 24 : 8;
        if (sprite && typeof sprite.setFps === 'function') {
            sprite.setFps(materialName, animationName, fps, { owner: this });
        } else if (typeof edge.set2DFps === 'function') {
            edge.set2DFps(materialName, animationName, fps, { owner: this });
        } else if (nodeApi && typeof nodeApi.set2DFps === 'function') {
            nodeApi.set2DFps(materialName, animationName, fps, { owner: this });
        }
        console.log('[Smoke][Sprite] set2DFps', { fps: fps });
    }

    if (edge.Input.pressed('left')) {
        loopEnabled = !loopEnabled;
        if (sprite && typeof sprite.setLoop === 'function') {
            sprite.setLoop(materialName, animationName, loopEnabled, { owner: this });
        } else if (typeof edge.set2DLoop === 'function') {
            edge.set2DLoop(materialName, animationName, loopEnabled, { owner: this });
        } else if (nodeApi && typeof nodeApi.set2DLoop === 'function') {
            nodeApi.set2DLoop(materialName, animationName, loopEnabled, { owner: this });
        }
        console.log('[Smoke][Sprite] set2DLoop', { loop: loopEnabled });
    }

    if (edge.Input.pressed('down')) {
        paused = !paused;
        if (sprite && typeof sprite.setPlayback === 'function') {
            sprite.setPlayback(materialName, animationName, !paused, { owner: this });
        } else if (typeof edge.set2DAnimationPlayback === 'function') {
            edge.set2DAnimationPlayback(materialName, animationName, paused ? 'Pause' : 'Resume', { owner: this });
        } else if (nodeApi && typeof nodeApi.set2DAnimationPlayback === 'function') {
            nodeApi.set2DAnimationPlayback(materialName, animationName, paused ? 'Pause' : 'Resume', { owner: this });
        }
        console.log('[Smoke][Sprite] set2DAnimationPlayback', { paused: paused });
    }
}
