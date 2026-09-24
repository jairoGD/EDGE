import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createEditorModalController } from '../ui/EditorModalController.js?v=2';
import { createEditorCoreBootstrapController } from './EditorCoreBootstrapController.js?v=4';
import { getEditorCoreBootstrapDependencies } from './EditorCoreBootstrapDependencies.js?v=351';
import { createEditorWorkspaceInspectorOperationsBridgeController } from './EditorWorkspaceInspectorOperationsBridgeController.js?v=7';
import { getEditorWorkspaceInspectorOperationsBridgeDependencies } from './EditorWorkspaceInspectorOperationsBridgeDependencies.js?v=223';
import { wireEditorRuntimeStartup } from './EditorRuntimeWiringController.js?v=104';
import { createAnimationRenderMenuController } from '../animation/AnimationRenderMenuController.js?v=3';

function createStartupProgressReporter(windowRef, documentRef) {
    if (typeof windowRef.__setStartupLoadingProgress === 'function' && typeof windowRef.__finishStartupLoading === 'function') {
        return {
            setProgress: (value) => windowRef.__setStartupLoadingProgress(value),
            finish: () => windowRef.__finishStartupLoading()
        };
    }

    const indicator = documentRef ? documentRef.getElementById('startup-loading-indicator') : null;
    const fill = documentRef ? documentRef.getElementById('startup-loading-fill') : null;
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
        if (hideTimer) windowRef.clearTimeout(hideTimer);
        hideTimer = windowRef.setTimeout(() => {
            indicator.classList.add('hidden');
        }, 420);
    };

    windowRef.__setStartupLoadingProgress = setProgress;
    windowRef.__finishStartupLoading = finish;
    return { setProgress, finish };
}

export function startEditorOrchestrator({ windowRef, documentRef, storage }) {
    const startupProgress = createStartupProgressReporter(windowRef, documentRef);
    startupProgress.setProgress(5);

    windowRef.THREE = THREE;
    windowRef.FBXLoader = FBXLoader;
    startupProgress.setProgress(8);

    createEditorModalController({ windowRef, documentRef });
    startupProgress.setProgress(12);

    const editorCoreBootstrapController = createEditorCoreBootstrapController({
        THREE,
        windowRef,
        documentRef,
        storage,
        onStartupProgress: (value) => startupProgress.setProgress(value),
        ...getEditorCoreBootstrapDependencies()
    });
    startupProgress.setProgress(20);

    const showToast = (...args) => editorCoreBootstrapController.showToast(...args);
    const updateTitle = (...args) => editorCoreBootstrapController.updateTitle(...args);
    const markSceneDirty = (...args) => editorCoreBootstrapController.markSceneDirty(...args);
    const markSceneClean = (...args) => editorCoreBootstrapController.markSceneClean(...args);
    const setProjectName = (...args) => editorCoreBootstrapController.setProjectName(...args);
    const setCurrentSceneName = (...args) => editorCoreBootstrapController.setCurrentSceneName(...args);
    const getCurrentSceneName = (...args) => editorCoreBootstrapController.getCurrentSceneName(...args);

    const editorWorkspaceInspectorOperationsController = createEditorWorkspaceInspectorOperationsBridgeController({
        THREE,
        FBXLoader,
        GLTFLoader,
        windowRef,
        documentRef,
        storage,
        ...getEditorWorkspaceInspectorOperationsBridgeDependencies(),
        applySelectionState: (...args) => windowRef.applySelectionState && windowRef.applySelectionState(...args),
        markSceneDirty: (...args) => markSceneDirty(...args),
        markSceneClean: (...args) => markSceneClean(...args),
        updateTitle: (...args) => updateTitle(...args),
        setProjectName: (...args) => setProjectName(...args),
        setCurrentSceneName: (...args) => setCurrentSceneName(...args),
        getCurrentSceneName: (...args) => getCurrentSceneName(...args),
        showToast: (...args) => showToast(...args)
    });
    startupProgress.setProgress(64);

    wireEditorRuntimeStartup({
        THREE,
        windowRef,
        documentRef,
        editorWorkspaceInspectorOperationsController,
        showToast: (...args) => showToast(...args),
        updateTitle: (...args) => updateTitle(...args)
    });
    createAnimationRenderMenuController({ windowRef, documentRef, THREE });
    startupProgress.setProgress(74);

    const bootstrapPromise = windowRef.__editorBootstrapPromise;
    if (bootstrapPromise && typeof bootstrapPromise.finally === 'function') {
        bootstrapPromise.finally(() => startupProgress.finish());
    } else {
        startupProgress.finish();
    }
}








