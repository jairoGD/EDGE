
import * as THREE from 'three';

export class ScaleGizmo extends THREE.Group {
    constructor() {
        super();

        // Materials
        const redMat = new THREE.MeshBasicMaterial({ color: 0xff0000, depthTest: false, depthWrite: false });
        const greenMat = new THREE.MeshBasicMaterial({ color: 0x00ff00, depthTest: false, depthWrite: false });
        const blueMat = new THREE.MeshBasicMaterial({ color: 0x0000ff, depthTest: false, depthWrite: false });
        const lineMatRed = new THREE.LineBasicMaterial({ color: 0xff0000, depthTest: false, depthWrite: false });
        const lineMatGreen = new THREE.LineBasicMaterial({ color: 0x00ff00, depthTest: false, depthWrite: false });
        const lineMatBlue = new THREE.LineBasicMaterial({ color: 0x0000ff, depthTest: false, depthWrite: false });

        const boxGeo = new THREE.BoxGeometry(0.1, 0.1, 0.1);

        // HITBOX CONFIG
        const HITBOX_SIZE = 0.13; // <--- CHANGE THIS VALUE to increase handle grab area
        const hitGeo = new THREE.BoxGeometry(HITBOX_SIZE, HITBOX_SIZE, HITBOX_SIZE);
        const hitMat = new THREE.MeshBasicMaterial({ visible: false, depthTest: false }); // Invisible but raycastable

        // X Axis
        const lineGeoX = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 0, 0)]);
        this.lineX = new THREE.Line(lineGeoX, lineMatRed);
        this.lineX.renderOrder = 9999;
        this.lineX.userData = { axis: 'X', parentGizmo: this };
        this.add(this.lineX);

        this.boxX = new THREE.Mesh(boxGeo, redMat);
        this.boxX.renderOrder = 9999;
        this.boxX.position.set(1, 0, 0);
        this.boxX.userData = { axis: 'X', parentGizmo: this };
        this.add(this.boxX);

        // X Axis Hitbox
        const hitX = new THREE.Mesh(hitGeo, hitMat);
        hitX.position.set(1, 0, 0);
        hitX.userData = { axis: 'X', parentGizmo: this };
        this.add(hitX);

        // Y Axis
        const lineGeoY = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0)]);
        this.lineY = new THREE.Line(lineGeoY, lineMatGreen);
        this.lineY.renderOrder = 9999;
        this.lineY.userData = { axis: 'Y', parentGizmo: this };
        this.add(this.lineY);

        this.boxY = new THREE.Mesh(boxGeo, greenMat);
        this.boxY.renderOrder = 9999;
        this.boxY.position.set(0, 1, 0);
        this.boxY.userData = { axis: 'Y', parentGizmo: this };
        this.add(this.boxY);

        // Y Axis Hitbox
        const hitY = new THREE.Mesh(hitGeo, hitMat);
        hitY.position.set(0, 1, 0);
        hitY.userData = { axis: 'Y', parentGizmo: this };
        this.add(hitY);

        // Z Axis
        const lineGeoZ = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 1)]);
        this.lineZ = new THREE.Line(lineGeoZ, lineMatBlue);
        this.lineZ.renderOrder = 9999;
        this.lineZ.userData = { axis: 'Z', parentGizmo: this };
        this.add(this.lineZ);

        this.boxZ = new THREE.Mesh(boxGeo, blueMat);
        this.boxZ.renderOrder = 9999;
        this.boxZ.position.set(0, 0, 1);
        this.boxZ.userData = { axis: 'Z', parentGizmo: this };
        this.add(this.boxZ);

        // Z Axis Hitbox
        const hitZ = new THREE.Mesh(hitGeo, hitMat);
        hitZ.position.set(0, 0, 1);
        hitZ.userData = { axis: 'Z', parentGizmo: this };
        this.add(hitZ);

        // --- UNIFORM SCALE (Center Handle) ---
        const centerGeo = new THREE.BoxGeometry(0.25, 0.25, 0.25);
        const centerMat = new THREE.MeshBasicMaterial({ color: 0xcccccc, depthTest: false, depthWrite: false }); // Light Gray
        this.boxXYZ = new THREE.Mesh(centerGeo, centerMat);
        this.boxXYZ.renderOrder = 9999;
        this.boxXYZ.userData = { axis: 'XYZ', parentGizmo: this };
        this.add(this.boxXYZ);

        const centerHitGeo = new THREE.BoxGeometry(0.17, 0.17, 0.17); // Larger grab area for center
        this.hitXYZ = new THREE.Mesh(centerHitGeo, hitMat);
        this.hitXYZ.userData = { axis: 'XYZ', parentGizmo: this };
        this.add(this.hitXYZ);

        // --- XZ PLANE SCALE ---
        const yellowMat = new THREE.MeshBasicMaterial({ color: 0xffff00, transparent: true, opacity: 0.3, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
        const planeGeo = new THREE.PlaneGeometry(0.5, 0.5);
        this.planeXZ = new THREE.Mesh(planeGeo, yellowMat);
        this.planeXZ.position.set(0.5, 0, 0.5);
        this.planeXZ.rotation.x = Math.PI / 2; // Horizontal
        this.planeXZ.renderOrder = 9999;
        this.planeXZ.userData = { axis: 'XZ', parentGizmo: this };
        this.add(this.planeXZ);

        const hitXZ = new THREE.Mesh(planeGeo, hitMat);
        hitXZ.position.set(0.5, 0, 0.5);
        hitXZ.rotation.x = Math.PI / 2;
        hitXZ.userData = { axis: 'XZ', parentGizmo: this };
        this.add(hitXZ);

        // Initially hidden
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

            const INITIAL_SIZE = 0.2;
            const SENSITIVITY = 0.1;
            const gizmoScale = window.GIZMO_SCALE_FACTOR || 1.0;
            const finalGain = INITIAL_SIZE * (1.0 + (gizmoScale - 1.0) * SENSITIVITY);

            const scale = dist * finalGain;
            this.scale.set(scale, scale, scale);
        }
    }
}
