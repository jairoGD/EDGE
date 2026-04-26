import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createEditorModalController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || (windowRef ? windowRef.document : globalThis.document);

    if (!windowRef || !documentRef) return null;
    if (windowRef.__editorModalController) return windowRef.__editorModalController;

    const modal = {
        _overlay: null,
        _btnPrimary: null,
        _btnSecondary: null,
        _input: null,
        _message: null,
        _title: null,
        _activeResolve: null,

        init() {
            this._overlay = documentRef.getElementById('dialog-overlay');
            this._btnPrimary = documentRef.getElementById('dialog-btn-primary');
            this._btnSecondary = documentRef.getElementById('dialog-btn-secondary');
            this._input = documentRef.getElementById('dialog-input');
            this._message = documentRef.getElementById('dialog-message');
            this._title = documentRef.getElementById('dialog-header');

            if (!this._overlay) return;

            this._btnPrimary.onclick = () => this.submit();
            this._btnSecondary.onclick = () => this.cancel();
            this._overlay.onclick = (event) => { if (event.target === this._overlay) this.cancel(); };
            this._input.onkeydown = (event) => {
                if (event.key === 'Enter') this.submit();
                if (event.key === 'Escape') this.cancel();
            };
        },

        prompt(title, defaultValue = '') {
            return new Promise((resolve) => {
                this.setup(title, '', true, defaultValue, resolve);
            });
        },

        alert(title, message) {
            return new Promise((resolve) => {
                this.setup(title, message, false, '', () => resolve(true), false, true);
            });
        },

        confirm(title, message, isDanger = false) {
            return new Promise((resolve) => {
                this.setup(title, message, false, '', resolve, isDanger);
            });
        },

        setup(title, message, isPrompt, defaultValue, resolve, isDanger = false, hideSecondary = false) {
            if (!this._overlay) this.init();
            this._activeResolve = resolve;
            this._title.innerText = title || '';
            this._message.innerText = message || '';
            this._input.style.display = isPrompt ? 'block' : 'none';
            this._btnSecondary.style.display = hideSecondary ? 'none' : '';
            if (isPrompt) {
                this._input.value = defaultValue || '';
            }

            this._btnPrimary.className = isDanger ? 'dialog-btn dialog-btn-danger' : 'dialog-btn dialog-btn-primary';
            this._overlay.style.display = 'flex';

            if (isPrompt) {
                setTimeout(() => {
                    this._input.focus();
                    this._input.select();
                }, 50);
            } else {
                this._btnPrimary.focus();
            }
        },

        submit() {
            const value = this._input.style.display !== 'none' ? this._input.value : true;
            this.close(value);
        },

        cancel() {
            this.close(null);
        },

        close(value) {
            this._overlay.style.display = 'none';
            if (this._activeResolve) {
                this._activeResolve(value);
                this._activeResolve = null;
            }
        }
    };

    const controller = {
        modal,
        installGlobals() {
            windowRef.EditorModal = modal;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__editorModalController = controller;
    setEditorContextValue('editorModalController', controller);
    return controller;
}
