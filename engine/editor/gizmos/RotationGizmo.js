
import * as THREE from 'three';

export class RotationGizmo extends THREE.Group {
    constructor() {
        super();

        const radius = 1;
        const tube = 0.02; // Thinner visual lines
        const hitTube = 0.067; // Thicker invisible grab area
        const tubularSegments = 64; // Smoother circle
        const radialSegments = 8; // rounder tube

        // 1. Central Sphere (Context)
        const sphereGeo = new THREE.SphereGeometry(radius * 0.95, 32, 32);
        // Keep it raycastable even when visually subtle; do not use visible:false here.
        const sphereMat = new THREE.MeshBasicMaterial({
            color: 0x66d9ff,
            transparent: true,
            opacity: 0.05,
            depthTest: false,
            depthWrite: false,
            side: THREE.DoubleSide
        });
        this.sphereXYZ = new THREE.Mesh(sphereGeo, sphereMat);
        this.sphereXYZ.renderOrder = 9998; // Behind lines
        this.sphereXYZ.userData = { axis: 'XYZ', parentGizmo: this }; // Allow clicking center? maybe for trackball later
        this.add(this.sphereXYZ);

        // Geometries
        const torusGeo = new THREE.TorusGeometry(radius, tube, radialSegments, tubularSegments);
        const hitGeo = new THREE.TorusGeometry(radius, hitTube, radialSegments, tubularSegments);

        // Helper for Gradient Material
        const createGradientMaterial = (color) => {
            const mat = new THREE.MeshBasicMaterial({
                color: color,
                transparent: true,
                opacity: 0.8,
                depthTest: true,
                depthWrite: true
            });

            mat.userData.uniforms = {
                uCameraPosition: { value: new THREE.Vector3() },
                uGizmoCenter: { value: new THREE.Vector3() }
            };

            mat.onBeforeCompile = (shader) => {
                shader.uniforms.uCameraPosition = mat.userData.uniforms.uCameraPosition;
                shader.uniforms.uGizmoCenter = mat.userData.uniforms.uGizmoCenter;

                shader.vertexShader = `
                    varying vec3 vWorldPosition;
                    ${shader.vertexShader}
                `.replace(
                    `#include <worldpos_vertex>`,
                    `#include <worldpos_vertex>
                     vWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;`
                );

                shader.fragmentShader = `
                    uniform vec3 uCameraPosition;
                    uniform vec3 uGizmoCenter;
                    varying vec3 vWorldPosition;
                    ${shader.fragmentShader}
                `.replace(
                    `#include <dithering_fragment>`,
                    `#include <dithering_fragment>
                     
                     vec3 viewDir = normalize(uCameraPosition - uGizmoCenter);
                     vec3 toVertex = normalize(vWorldPosition - uGizmoCenter);
                     float dotProduct = dot(viewDir, toVertex);
                     
                     // Hard cutoff at the halfway point: front half fully visible, back half invisible
                     float visibility = step(0.0, dotProduct);
                     
                     gl_FragColor.a *= visibility;
                    `
                );
            };
            return mat;
        };

        // --- X AXIS (RED) ---
        this.gizmoX = new THREE.Mesh(torusGeo, createGradientMaterial(0xff0000));
        this.gizmoX.rotation.y = Math.PI / 2;
        this.gizmoX.renderOrder = 9999;
        this.gizmoX.userData = { axis: 'X', parentGizmo: this };
        this.add(this.gizmoX);

        this.pickerX = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ visible: false }));
        this.pickerX.rotation.y = Math.PI / 2;
        this.pickerX.userData = { axis: 'X', parentGizmo: this };
        this.add(this.pickerX);

        // --- Y AXIS (GREEN) ---
        this.gizmoY = new THREE.Mesh(torusGeo, createGradientMaterial(0x00ff00));
        this.gizmoY.rotation.x = Math.PI / 2;
        this.gizmoY.renderOrder = 9999;
        this.gizmoY.userData = { axis: 'Y', parentGizmo: this };
        this.add(this.gizmoY);

        this.pickerY = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ visible: false }));
        this.pickerY.rotation.x = Math.PI / 2;
        this.pickerY.userData = { axis: 'Y', parentGizmo: this };
        this.add(this.pickerY);

        // --- Z AXIS (BLUE) ---
        this.gizmoZ = new THREE.Mesh(torusGeo, createGradientMaterial(0x0000ff));
        this.gizmoZ.renderOrder = 9999;
        this.gizmoZ.userData = { axis: 'Z', parentGizmo: this };
        this.add(this.gizmoZ);

        this.pickerZ = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ visible: false }));
        this.pickerZ.userData = { axis: 'Z', parentGizmo: this };
        this.add(this.pickerZ);

        // --- SCREEN AXIS (GREY - Camera Billboard) ---
        const screenRadius = radius * 1.25;
        const screenTorusGeo = new THREE.TorusGeometry(screenRadius, tube, radialSegments, tubularSegments);
        const screenHitGeo = new THREE.TorusGeometry(screenRadius, hitTube, radialSegments, tubularSegments);

        this.gizmoScreen = new THREE.Mesh(screenTorusGeo, new THREE.MeshBasicMaterial({ color: 0xcccccc, transparent: true, opacity: 0.8 }));
        this.gizmoScreen.renderOrder = 9999;
        this.gizmoScreen.userData = { axis: 'SCREEN', parentGizmo: this };
        this.add(this.gizmoScreen);

        this.pickerScreen = new THREE.Mesh(screenHitGeo, new THREE.MeshBasicMaterial({ visible: false }));
        this.pickerScreen.userData = { axis: 'SCREEN', parentGizmo: this };
        this.add(this.pickerScreen);

        this.target = null;
        this.visible = false;

        // Assign to Gizmo Layer (1)
        this.traverse(node => {
            node.layers.set(1);
        });
    }

    attach(object) {
        this.target = object;
        this.visible = true;
        this.updatePosition();
    }

    detach() {
        this.target = null;
        this.visible = false;
    }

    updatePosition(isLocal) {
        if (this.target) {
            this.target.updateMatrixWorld(true);
            this.target.getWorldPosition(this.position);
            if (isLocal) {
                this.target.getWorldQuaternion(this.quaternion);
            } else {
                this.quaternion.set(0, 0, 0, 1);
            }
        }
    }

    updateScale(camera) {
        if (this.visible && camera) {
            const dist = this.position.distanceTo(camera.position);

            const INITIAL_SIZE = 0.17;
            const SENSITIVITY = 0.1;
            const gizmoScale = window.GIZMO_SCALE_FACTOR || 1.0;
            const finalGain = INITIAL_SIZE * (1.0 + (gizmoScale - 1.0) * SENSITIVITY);

            const scale = dist * finalGain;
            this.scale.set(scale, scale, scale);

            // Update Shader Uniforms
            const worldPos = this.getWorldPosition(new THREE.Vector3());
            [this.gizmoX, this.gizmoY, this.gizmoZ].forEach(mesh => {
                if (mesh && mesh.material && mesh.material.userData.uniforms) {
                    mesh.material.userData.uniforms.uCameraPosition.value.copy(camera.position);
                    mesh.material.userData.uniforms.uGizmoCenter.value.copy(worldPos);
                }
            });

            // Update screen axis to face camera (billboard)
            if (this.gizmoScreen && this.pickerScreen) {
                const worldInverse = this.getWorldQuaternion(new THREE.Quaternion()).invert();
                this.gizmoScreen.quaternion.copy(worldInverse).multiply(camera.quaternion);
                this.pickerScreen.quaternion.copy(worldInverse).multiply(camera.quaternion);
            }
        }
    }
}
