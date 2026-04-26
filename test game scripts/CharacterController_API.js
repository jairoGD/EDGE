function update() {
    if (!this || !this.body || !this.mesh) return;

    const horizontal =
        (edge.Input.down('right') ? 1 : 0) -
        (edge.Input.down('left') ? 1 : 0);

    const vertical =
        (edge.Input.down('up') ? 1 : 0) -
        (edge.Input.down('down') ? 1 : 0);

    edge.Character.characterController(this, {
        horizontal: horizontal,
        vertical: vertical,
        moveSpeed: 5.5,
        relativeBy: '@camera',
        forwardAxis: '-Z',
        turnSpeed: 10.0
    });
}

