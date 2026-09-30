import { installPythonKeywordArgumentSupport } from '../PythonKeywordArguments.js?v=2';

export const GUI_API_METHODS = Object.freeze([
    'getInterface', 'getInterfaceList', 'getInterfaceCount', 'isInterfaceVisible', 'setInterfaceVisible',
    'getWidget', 'getWidgetList', 'getWidgetCount', 'getWidgetByIndex', 'getWidgetByName', 'getWidgetsByType', 'getWidgetType', 'isWidgetType',
    'getWidgetValue', 'setWidgetValue',
    'getWidgetParent', 'getWidgetChildCount', 'getWidgetChildByIndex', 'getWidgetChildByName', 'getWidgetChildList',
    'getWidgetVariable', 'setWidgetVariable', 'hasWidgetVariable', 'getWidgetVariableNames',
    'getWidgetRect', 'getWidgetScreenRect', 'getWidgetChildRect', 'getWidgetChildRects', 'getPanelChildRect', 'getGridLayoutChildRect',
    'selectionIndicator',
    'getTabsPageRect', 'getDropdownOptionRect', 'guiScreenToLocalPoint', 'guiLocalToScreenPoint',
    'scrollWidgetToChild', 'scrollWidgetBy', 'getWidgetScroll', 'setWidgetScroll', 'getVisibleChildRange',
    'createWidget', 'createWidgetFromPrefab', 'cloneWidget', 'destroyWidget', 'clearWidgetChildren', 'setWidgetParent',
    'getWidgetSiblingIndex', 'setWidgetSiblingIndex', 'setGridLayoutSettings', 'refreshWidgetLayout',
    'setWidgetData', 'getWidgetData', 'clearWidgetData', 'bindWidgetField', 'applyDataToWidget',
    'getWidgetAppearance', 'setWidgetAppearance', 'getWidgetTextureLayers', 'setWidgetTextureLayers',
    'getWidgetTextureLayerProperty', 'setWidgetTextureLayerProperty', 'addWidgetTextureLayer', 'removeWidgetTextureLayer',
    'setWidgetStyleState', 'setWidgetColor', 'setSpriteWidgetTint', 'setWidgetClass', 'animateWidget',
    'setFocusedWidget', 'getFocusedWidget', 'clearGuiFocus', 'setDefaultFocus', 'setFocusNavigation', 'setFocusScope',
    'getFocusScope', 'isWidgetFocused', 'getFocusNeighbor', 'moveGuiFocus', 'activateFocusedWidget',
    'setInputContext', 'getInputContext', 'pushUiContext', 'popUiContext', 'getActiveUiContext', 'lockWidgetGroup',
    'widgetEvent', 'widgetClicked', 'widgetReleased', 'widgetHeld', 'isWidgetPressed', 'isWidgetHovered', 'getLastWidgetEvent',
    'focusTextInput', 'blurTextInput', 'clearTextInput', 'isTextInputFocused',
    'getSliderWidgetPercent', 'setSliderWidgetPercent',
    'getDirectionalPadState', 'getDirectionalPadX', 'getDirectionalPadY',
    'getGesturePadState', 'getGesturePadDragX', 'getGesturePadDragY', 'getGesturePadPanX', 'getGesturePadPanY', 'getGesturePadZoom', 'getGesturePadRotation',
    'getGridLayoutWidgetChildCount', 'getGridLayoutWidgetChildByIndex', 'getGridLayoutWidgetChildByName',
    'set3DViewerWidgetModel', 'set3DViewerWidgetSceneObject', 'set3DViewerWidgetAnimation',
    'set3DViewerWidgetAnimationSpeed', 'set3DViewerWidgetLoop', 'set3DViewerWidgetPlayback',
    'setSpriteWidgetAnimation', 'setSpriteWidgetTexture', 'setSpriteWidgetSimpleTexture', 'setSpriteWidgetFrameRange', 'setSpriteWidgetAnimationFps',
    'setSpriteWidgetLoop', 'setSpriteWidgetFlip', 'getSpriteWidgetCurrentFrame', 'setSpriteWidgetFrame', 'stopSpriteWidgetAnimation',
    'setSpriteWidgetPlayback', 'getProgressBarWidgetPercent', 'setProgressBarWidgetPercent', 'getProgressBarWidgetFillEnd',
    'setProgressBarWidgetMin', 'setProgressBarWidgetMax',
    'setInterface', 'addInterface', 'removeInterface', 'setCursorVisible', 'setCursor', 'setMousePosition', 'getMousePosition'
]);

export class GuiAPI {
    constructor(logic) {
        this._logic = logic;
        GUI_API_METHODS.forEach((methodName) => {
            const handler = this._logic[methodName];
            this[methodName] = (...args) => handler.call(this._logic, ...args);
        });
    }

    sendWidgetMessage(widget, messageName, content = undefined, options = {}) {
        const system = this._logic && this._logic.System;
        return system && typeof system._sendWidgetMessage === 'function'
            ? system._sendWidgetMessage(widget, messageName, content, options)
            : { success: false, count: 0, payloads: [] };
    }
}

if (typeof installPythonKeywordArgumentSupport === 'function') {
    installPythonKeywordArgumentSupport(GuiAPI.prototype);
}
