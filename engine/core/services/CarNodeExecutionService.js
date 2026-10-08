export class CarNodeExecutionService {
    constructor(engine) {
        this.engine = engine;
    }

    handleNode(node, runtime = {}) {
        if (node?.type !== 'EDGE-car') return { handled: false, stop: false };
        const resolve = (id) => runtime.resolveData(node, id);
        const target = (id, fallback = false) => runtime.resolveTargetFromInput(node, id, resolve(id), fallback);
        const chassis = target('chassis', true);
        if (chassis && this.engine?.logic?.Car) {
            this.engine.logic.Car.drive(chassis, {
                frontLeft: target('frontLeft'),
                frontRight: target('frontRight'),
                rearLeft: target('rearLeft'),
                rearRight: target('rearRight'),
                horizontal: resolve('horizontal'),
                vertical: resolve('vertical'),
                handbrake: resolve('handbrake'),
                shiftUp: resolve('shiftUp'),
                shiftDown: resolve('shiftDown'),
                automatic: resolve('automatic'),
                forwardAxis: resolve('forwardAxis'),
                wheelRadius: resolve('wheelRadius'),
                suspensionLength: resolve('suspensionLength'),
                suspensionStiffness: resolve('suspensionStiffness'),
                suspensionDamping: resolve('suspensionDamping'),
                rollStrength: resolve('rollStrength'),
                grip: resolve('grip'),
                maxSpeed: resolve('maxSpeed'),
                acceleration: resolve('acceleration'),
                brakeForce: resolve('brakeForce'),
                handbrakeForce: resolve('handbrakeForce'),
                maxSteering: resolve('maxSteering'),
                steerSpeed: resolve('steerSpeed')
            }, node.data || (node.data = {}));
        }
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }
}
