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
            const car = this.engine.logic.Car;
            if (car.drive(
                chassis,
                target('frontLeft'), target('frontRight'), target('rearLeft'), target('rearRight'),
                resolve('horizontal'), resolve('vertical'), resolve('handbrake'), resolve('automatic'),
                resolve('shiftUp'), resolve('shiftDown'), resolve('forwardAxis'),
                resolve('wheelRadius'), resolve('suspensionLength'),
                resolve('suspensionStiffness'), resolve('suspensionDamping'),
                resolve('rollStrength'), resolve('grip'), resolve('maxSpeed'),
                resolve('acceleration'), resolve('brakeForce'), resolve('handbrakeForce'),
                resolve('maxSteering'), resolve('steerSpeed')
            )) car.bindTelemetry(chassis, node.data || (node.data = {}));
        }
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }
}
