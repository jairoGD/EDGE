function update() {
    if (!this || !this.body || !this.mesh) return;

    const horizontal =
        (logic.Input.down('right') ? 1 : 0) -
        (logic.Input.down('left') ? 1 : 0);

    const vertical =
        (logic.Input.down('up') ? 1 : 0) -
        (logic.Input.down('down') ? 1 : 0);

    logic.Character.characterController(this, {
        horizontal: horizontal,
        vertical: vertical,
        moveSpeed: 5.5,
        relativeBy: '@camera',
        forwardAxis: '-Z',
        turnSpeed: 10.0
    });
}
