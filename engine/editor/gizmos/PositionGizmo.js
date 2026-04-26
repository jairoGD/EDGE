
import * as THREE from 'three';

export class PositionGizmo extends THREE.Group {
    constructor() {
        super();

        const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 0, 0)]);
        const coneGeo = new THREE.ConeGeometry(0.05, 0.2, 12);
        const centerHitGeo = new THREE.BoxGeometry(0.17, 0.17, 0.17); // Larger grab area for centerials

        // Materials
        const yellowMat = new THREE.MeshBasicMaterial({ color: 0xffff00, depthTest: false, depthWrite: false, transparent: true, opacity: 0.3, side: THREE.DoubleSide });
        const redMat = new THREE.MeshBasicMaterial({ color: 0xff0000, depthTest: false, depthWrite: false });
        const greenMat = new THREE.MeshBasicMaterial({ color: 0x00ff00, depthTest: false, depthWrite: false });
        const blueMat = new THREE.MeshBasicMaterial({ color: 0x0000ff, depthTest: false, depthWrite: false });
        const lineMatRed = new THREE.LineBasicMaterial({ color: 0xff0000, depthTest: false, depthWrite: false });
        const lineMatGreen = new THREE.LineBasicMaterial({ color: 0x00ff00, depthTest: false, depthWrite: false });
        const lineMatBlue = new THREE.LineBasicMaterial({ color: 0x0000ff, depthTest: false, depthWrite: false });

        // HITBOX CONFIG


        // X Axis (Red)
        const lineX = new THREE.Line(lineGeo, lineMatRed);
        lineX.renderOrder = 9999;
        lineX.userData = { axis: 'X', parentGizmo: this };
        this.add(lineX);

        const coneX = new THREE.Mesh(coneGeo, redMat);
        coneX.position.set(1, 0, 0);
        coneX.rotation.z = -Math.PI / 2;
        coneX.renderOrder = 9999;
        coneX.userData = { axis: 'X', parentGizmo: this };
        this.add(coneX);

        // Link for highlighting
        this.arrowX = { line: lineX, cone: coneX };

        // Y Axis (Green)
        const lineY = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0)]),
            lineMatGreen
        );
        lineY.renderOrder = 9999;
        lineY.userData = { axis: 'Y', parentGizmo: this };
        this.add(lineY);

        const coneY = new THREE.Mesh(coneGeo, greenMat);
        coneY.position.set(0, 1, 0);
        // Default points up (Y)
        coneY.renderOrder = 9999;
        coneY.userData = { axis: 'Y', parentGizmo: this };
        this.add(coneY);

        this.arrowY = { line: lineY, cone: coneY };

        // Z Axis (Blue)
        const lineZ = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 1)]),
            lineMatBlue
        );
        lineZ.renderOrder = 9999;
        lineZ.userData = { axis: 'Z', parentGizmo: this };
        this.add(lineZ);

        const coneZ = new THREE.Mesh(coneGeo, blueMat);
        coneZ.position.set(0, 0, 1);
        coneZ.rotation.x = Math.PI / 2;
        coneZ.renderOrder = 9999;
        coneZ.userData = { axis: 'Z', parentGizmo: this };
        this.add(coneZ);

        this.arrowZ = { line: lineZ, cone: coneZ };

        // XZ Plane Handle (Horizontal)
        const planeGeo = new THREE.PlaneGeometry(0.5, 0.5);
        const planeXZ = new THREE.Mesh(planeGeo, yellowMat);
        planeXZ.position.set(0.5, 0, 0.5);
        planeXZ.rotation.x = Math.PI / 2;
        planeXZ.renderOrder = 9999;
        planeXZ.userData = { axis: 'XZ', parentGizmo: this };
        this.add(planeXZ);

        this.planeXZ = planeXZ;

        // --- CENTER PAN HANDLE (XYZ) ---
        const centerGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
        const centerMat = new THREE.MeshBasicMaterial({ color: 0xcccccc, depthTest: false, depthWrite: false });
        this.boxXYZ = new THREE.Mesh(centerGeo, centerMat);
        this.boxXYZ.renderOrder = 9999;
        this.boxXYZ.userData = { axis: 'XYZ', parentGizmo: this };
        this.add(this.boxXYZ);

        const hitXYZMat = new THREE.MeshBasicMaterial({ visible: false, depthTest: false });
        this.hitXYZ = new THREE.Mesh(centerHitGeo, hitXYZMat);
        this.hitXYZ.userData = { axis: 'XYZ', parentGizmo: this };
        this.add(this.hitXYZ);

        // initially hidden until attached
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
            this.target.updateMatrixWorld(true); // Force update to ensure latest position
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
            // console.log("PositionGizmo updateScale"); // Debug
            const INITIAL_SIZE = 0.2;
            const SENSITIVITY = 0.1;
            const gizmoScale = window.GIZMO_SCALE_FACTOR || 1.0;
            const finalGain = INITIAL_SIZE * (1.0 + (gizmoScale - 1.0) * SENSITIVITY);

            const dist = this.position.distanceTo(camera.position);
            const scale = dist * finalGain;
            this.scale.set(scale, scale, scale);
        }
    }
}
