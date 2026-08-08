const GUI_LOGIC_METHODS = Object.freeze([
    'getInterface', 'getInterfaceList', 'getInterfaceCount', 'isInterfaceVisible', 'setInterfaceVisible',
    'getWidget', 'getWidgetList', 'getWidgetCount', 'getWidgetByIndex', 'getWidgetByName', 'getWidgetsByType', 'getWidgetType', 'isWidgetType', 'playAction',
    'getWidgetParent', 'getWidgetChildCount', 'getWidgetChildByIndex', 'getWidgetChildByName', 'getWidgetChildList',
    'getWidgetVariable', 'setWidgetVariable', 'hasWidgetVariable', 'getWidgetVariableNames',
    'getWidgetRect', 'getWidgetScreenRect', 'getWidgetChildRect', 'getWidgetChildRects', 'getPanelChildRect', 'getGridLayoutChildRect',
    'getTabsPageRect', 'getDropdownOptionRect', 'guiScreenToLocalPoint', 'guiLocalToScreenPoint',
    'scrollWidgetToChild', 'scrollWidgetBy', 'getWidgetScroll', 'setWidgetScroll', 'getVisibleChildRange',
    'createWidget', 'createWidgetFromTemplate', 'cloneWidget', 'destroyWidget', 'clearWidgetChildren', 'setWidgetParent',
    'getWidgetSiblingIndex', 'setWidgetSiblingIndex', 'setGridLayoutSettings',
    'setVirtualGridItemCount', 'setVirtualGridStartIndex', 'setVirtualGridInteractive', 'scrollVirtualGrid',
    'getVirtualGridVisibleRange', 'getVirtualGridSlotRect', 'getVirtualGridItemRect', 'refreshWidgetLayout',
    'setWidgetData', 'getWidgetData', 'clearWidgetData', 'bindWidgetField', 'applyDataToWidget',
    'getWidgetAppearance', 'setWidgetAppearance', 'getWidgetTextureLayers', 'setWidgetTextureLayers',
    'getWidgetTextureLayerProperty', 'setWidgetTextureLayerProperty', 'addWidgetTextureLayer', 'removeWidgetTextureLayer',
    'setWidgetStyleState', 'setWidgetColor', 'setWidgetOpacity', 'setSpriteWidgetTint', 'setWidgetClass', 'animateWidget',
    'setFocusedWidget', 'getFocusedWidget', 'clearGuiFocus', 'setDefaultFocus', 'setFocusNavigation', 'setFocusScope',
    'getFocusScope', 'isWidgetFocused', 'getFocusNeighbor', 'moveGuiFocus', 'activateFocusedWidget',
    'setInputContext', 'getInputContext', 'pushUiContext', 'popUiContext', 'getActiveUiContext', 'lockWidgetGroup',
    'widgetEvent', 'widgetClicked', 'widgetReleased', 'widgetHeld', 'isWidgetPressed', 'isWidgetHovered', 'getLastWidgetEvent',
    'setWidgetText', 'getWidgetText', 'getWidgetValue', 'setWidgetValue', 'setWidgetVisible', 'setWidgetEnabled', 'setWidgetInteractive',
    'getSwitchWidgetValue', 'setSwitchWidgetValue', 'getSliderWidgetPercent', 'setSliderWidgetPercent',
    'getGridLayoutWidgetChildCount', 'getGridLayoutWidgetChildByIndex', 'getGridLayoutWidgetChildByName',
    'setSpriteWidgetAnimation', 'setSpriteWidgetTexture', 'setSpriteWidgetFrameRange', 'setSpriteWidgetAnimationFps',
    'setSpriteWidgetLoop', 'setSpriteWidgetFlip', 'getSpriteWidgetCurrentFrame', 'setSpriteWidgetFrame', 'stopSpriteWidgetAnimation',
    'setSpriteWidgetPlayback', 'getProgressBarWidgetPercent', 'setProgressBarWidgetPercent', 'getProgressBarWidgetFillEnd',
    'setProgressBarWidgetMin', 'setProgressBarWidgetMax',
    'setInterface', 'addInterface', 'removeInterface', 'setCursorVisible', 'setCursor', 'setMousePosition', 'getMousePosition'
]);

export class GuiAPI {
    constructor(logic) {
        this._logic = logic;
        GUI_LOGIC_METHODS.forEach((methodName) => {
            this[methodName] = (...args) => this._logic[methodName](...args);
        });
    }

    sendWidgetMessage(widget, messageName, content = undefined, options = {}) {
        const system = this._logic && this._logic.System;
        return system && typeof system.sendWidgetMessage === 'function'
            ? system.sendWidgetMessage(widget, messageName, content, options)
            : { success: false, count: 0, payloads: [] };
    }
}
