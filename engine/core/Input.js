export class Input {
    constructor(targetElement) {
        this.keys = {};
        this.mouse = { x: 0, y: 0, left: false, right: false, middle: false };
        this.target = targetElement || window;

        this._onKeyDown = this._onKeyDown.bind(this);
        this._onKeyUp = this._onKeyUp.bind(this);
        this._onMouseDown = this._onMouseDown.bind(this);
        this._onMouseUp = this._onMouseUp.bind(this);
        this._onMouseMove = this._onMouseMove.bind(this);

        this.init();
    }

    init() {
        window.addEventListener('keydown', this._onKeyDown);
        window.addEventListener('keyup', this._onKeyUp);
        this.target.addEventListener('mousedown', this._onMouseDown);
        this.target.addEventListener('mouseup', this._onMouseUp);
        this.target.addEventListener('mousemove', this._onMouseMove);
    }

    cleanup() {
        window.removeEventListener('keydown', this._onKeyDown);
        window.removeEventListener('keyup', this._onKeyUp);
        this.target.removeEventListener('mousedown', this._onMouseDown);
        this.target.removeEventListener('mouseup', this._onMouseUp);
        this.target.removeEventListener('mousemove', this._onMouseMove);
    }

    isKeyDown(key) {
        return !!this.keys[key.toLowerCase()];
    }

    isMouseButtonDown(button) { // 0=left, 1=middle, 2=right
        if (button === 0) return this.mouse.left;
        if (button === 1) return this.mouse.middle;
        if (button === 2) return this.mouse.right;
        return false;
    }

    _onKeyDown(e) {
        this.keys[e.key.toLowerCase()] = true;
    }

    _onKeyUp(e) {
        this.keys[e.key.toLowerCase()] = false;
    }

    _onMouseDown(e) {
        if (e.button === 0) this.mouse.left = true;
        if (e.button === 1) this.mouse.middle = true;
        if (e.button === 2) this.mouse.right = true;
    }

    _onMouseUp(e) {
        if (e.button === 0) this.mouse.left = false;
        if (e.button === 1) this.mouse.middle = false;
        if (e.button === 2) this.mouse.right = false;
    }

    _onMouseMove(e) {
        const rect = this.target.getBoundingClientRect ? this.target.getBoundingClientRect() : { left: 0, top: 0 };
        this.mouse.x = e.clientX - rect.left;
        this.mouse.y = e.clientY - rect.top;
    }
}
