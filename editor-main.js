function createStartupLoadingBridge() {
    const indicator = document.getElementById('startup-loading-indicator');
    const fill = document.getElementById('startup-loading-fill');
    let current = 0;
    let hideTimer = null;

    const setProgress = (value) => {
        const numeric = Number(value);
        if (!Number.isFinite(numeric)) return current;
        const clamped = Math.max(0, Math.min(100, Math.round(numeric)));
        current = Math.max(current, clamped);

        if (indicator) {
            indicator.style.display = 'flex';
            indicator.classList.remove('hidden');
        }
        if (fill) fill.style.width = `${current}%`;
        if (indicator) indicator.setAttribute('aria-valuenow', String(current));
        return current;
    };

    const finish = () => {
        setProgress(100);
        if (!indicator) return;
        if (hideTimer) window.clearTimeout(hideTimer);
        hideTimer = window.setTimeout(() => {
            indicator.classList.add('hidden');
        }, 420);
    };

    window.__setStartupLoadingProgress = setProgress;
    window.__finishStartupLoading = finish;
    return { setProgress, finish };
}

if (typeof window.uiBuildForWeb !== 'function') {
    window.uiBuildForWeb = () => {
        const workflow = window.__projectWorkflowBootstrapController;
        if (workflow && typeof workflow.uiBuildForWeb === 'function') {
            return workflow.uiBuildForWeb();
        }
        const message = 'Build for Web is not ready yet. Reload the editor (Ctrl+F5).';
        if (typeof window.showToast === 'function') {
            window.showToast(message, 'error');
            return;
        }
        if (typeof window.alert === 'function') window.alert(message);
    };
}

if (typeof window.uiBuildForWindows !== 'function') {
    window.uiBuildForWindows = () => {
        const workflow = window.__projectWorkflowBootstrapController;
        if (workflow && typeof workflow.uiBuildForWindows === 'function') {
            return workflow.uiBuildForWindows();
        }
        const message = 'Build for Windows is not ready yet. Reload the editor (Ctrl+F5).';
        if (typeof window.showToast === 'function') {
            window.showToast(message, 'error');
            return;
        }
        if (typeof window.alert === 'function') window.alert(message);
    };
}

if (typeof window.uiBuildForAndroid !== 'function') {
    window.uiBuildForAndroid = () => {
        const workflow = window.__projectWorkflowBootstrapController;
        if (workflow && typeof workflow.uiBuildForAndroid === 'function') {
            return workflow.uiBuildForAndroid();
        }
        const message = 'Build for Android is not ready yet. Reload the editor (Ctrl+F5).';
        if (typeof window.showToast === 'function') {
            window.showToast(message, 'error');
            return;
        }
        if (typeof window.alert === 'function') window.alert(message);
    };
}

(async () => {
    const startupLoading = createStartupLoadingBridge();
    startupLoading.setProgress(2);

    let pseudoProgress = 2;
    const pseudoTicker = window.setInterval(() => {
        pseudoProgress = Math.min(32, pseudoProgress + 1);
        startupLoading.setProgress(pseudoProgress);
    }, 120);

    try {
        const orchestratorImportUrl = `./engine/editor/app/EditorOrchestratorController.js?v=101&t=${Date.now()}`;
        const { startEditorOrchestrator } = await import(orchestratorImportUrl);
        window.clearInterval(pseudoTicker);
        startupLoading.setProgress(36);

        startEditorOrchestrator({
            windowRef: window,
            documentRef: document,
            storage: localStorage
        });
    } catch (error) {
        window.clearInterval(pseudoTicker);
        console.error('[editor-main] Failed to start orchestrator:', error);
        startupLoading.finish();
    }
})();








