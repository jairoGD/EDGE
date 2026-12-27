const LOGIC_VARIABLE_TYPES = Object.freeze([
    'String', 'Text', 'Int', 'Float', 'Boolean',
    'Texture', 'Sound', 'Prefab', 'Model', 'Material', 'Scene', 'Logic', 'Action',
    'Func', 'Script', 'Color', 'URL', 'Date', 'Time', 'DateTime',
    'Vector2', 'Vector3', 'Database', 'Font', 'Video', 'File',
    'Array', 'Object', 'JSON', 'Any', 'Dictionary'
]);

const SELF_FALLBACK_INPUTS = Object.freeze({
    'EDGE-near': ['source'],
    'EDGE-on-action-finished': ['targetName'],
    'EDGE-on-variable-changed': ['target'],
    'EDGE-apply-movement': ['targetName'],
    'EDGE-move-to': ['target'],
    'EDGE-rotate': ['targetName'],
    'EDGE-is-ground': ['target'],
    'EDGE-jump': ['target'],
    'EDGE-set-angular-velocity': ['targetName'],
    'EDGE-apply-impulse': ['targetName'],
    'EDGE-add-force': ['targetName'],
    'EDGE-play-action': ['targetName'],
    'EDGE-stop-action': ['targetName'],
    'EDGE-set-action-speed': ['targetName'],
    'EDGE-get-animator-state': ['targetName'],
    'EDGE-set-animator-speed': ['targetName'],
    'EDGE-set-action-loop': ['targetName'],
    'EDGE-set-action-playback': ['targetName'],
    'EDGE-get-current-action': ['targetName'],
    'EDGE-sprite-set-animation': ['target'],
    'EDGE-sprite-set-direction': ['target'],
    'EDGE-sprite-set-speed': ['target'],
    'EDGE-sprite-set-loop': ['target'],
    'EDGE-sprite-set-frame': ['target'],
    'EDGE-sprite-set-layer-visible': ['target'],
    'EDGE-sprite-get-state': ['target'],
    'EDGE-sprite-get-layer-visible': ['target'],
    'EDGE-sprite-check-end': ['target'],
    'EDGE-play-sound': ['origin'],
    'EDGE-character-controller': ['target'],
    'EDGE-car': ['chassis'],
    'EDGE-3rd-person-camera': ['target', 'player'],
    'EDGE-get-parent': ['child'],
    'EDGE-get-axis-vector': ['target'],
    'EDGE-set-visibility': ['target'],
    'EDGE-set-active': ['target'],
    'EDGE-destroy-object': ['target'],
    'EDGE-set-dynamics': ['target'],
    'EDGE-set-collision-mask': ['target'],
    'EDGE-set-collision-group': ['target'],
    'EDGE-set-value': ['target'],
    'EDGE-set-parent': ['target'],
    'EDGE-clear-parent': ['target'],
    'EDGE-look-at': ['target'],
    'EDGE-face-target': ['target'],
    'EDGE-get-value': ['target'],
    'EDGE-set-material': ['target'],
    'EDGE-set-color': ['target'],
    'EDGE-get-color': ['target'],
    'EDGE-3d-text': ['target'],
    'EDGE-get-bone': ['target'],
    'EDGE-check-tag': ['target'],
    'EDGE-get-name': ['target'],
    'EDGE-get-visibility': ['target'],
    'EDGE-get-child': ['target'],
    'EDGE-get-child-at': ['target'],
    'EDGE-get-child-count': ['target'],
    'EDGE-get-child-list': ['target'],
    'EDGE-get-distance': ['a', 'b'],
    'EDGE-get-angle-by': ['reference', 'target'],
    'EDGE-replace-mesh': ['target'],
    'EDGE-is-moving': ['target'],
    'EDGE-raycast': ['target'],
    'EDGE-motion-sensor': ['target'],
    'EDGE-mouse-look': ['target'],
    'EDGE-get-screen-position': ['target'],
    'EDGE-get-normalized-screen-position': ['target'],
    'EDGE-set-normalized-screen-position': ['target'],
    'EDGE-on-screen': ['target'],
    'EDGE-new-var': ['target'],
    'EDGE-get-var': ['target'],
    'EDGE-set-var': ['target'],
    'EDGE-get-object-var': ['target'],
    'EDGE-set-object-var': ['target'],
    'EDGE-run-logic': ['target'],
    'EDGE-run-script': ['target'],
    'EDGE-get-widget-var': ['widget'],
    'EDGE-set-widget-var': ['widget'],
    'EDGE-get-widget-parent': ['widget'],
    'EDGE-get-widget-children': ['widget'],
    'EDGE-get-widget-child-list': ['widget'],
    'EDGE-clone-widget': ['widget'],
    'EDGE-destroy-widget': ['widget'],
    'EDGE-clear-widget-children': ['widget'],
    'EDGE-set-widget-parent': ['widget'],
    'EDGE-get-widget-sibling-index': ['widget'],
    'EDGE-set-widget-sibling-index': ['widget'],
    'EDGE-set-grid-layout-settings': ['widget'],
    'EDGE-set-widget-data': ['widget'],
    'EDGE-get-widget-data': ['widget'],
    'EDGE-clear-widget-data': ['widget'],
    'EDGE-get-widget-rect': ['widget'],
    'EDGE-get-widget-screen-rect': ['widget'],
    'EDGE-scroll-widget-to-child': ['widget'],
    'EDGE-scroll-widget-by': ['widget'],
    'EDGE-get-widget-scroll': ['widget'],
    'EDGE-set-widget-scroll': ['widget'],
    'EDGE-get-visible-child-range': ['widget'],
    'EDGE-bind-widget-field': ['widget'],
    'EDGE-apply-data-to-widget': ['widget'],
    'EDGE-set-widget-style-state': ['widget'],
    'EDGE-set-widget-color': ['widget'],
    'EDGE-set-widget-opacity': ['widget'],
    'EDGE-set-widget-sprite-tint': ['widget'],
    'EDGE-set-widget-class': ['widget'],
    'EDGE-animate-widget': ['widget'],
    'EDGE-set-focused-widget': ['widget'],
    'EDGE-set-default-focus': ['widget'],
    'EDGE-set-focus-navigation': ['widget'],
    'EDGE-is-widget-focused': ['widget'],
    'EDGE-get-widget-value': ['widget'],
    'EDGE-get-widget-text': ['widget'],
    'EDGE-set-widget-text': ['widget'],
    'EDGE-set-widget-value': ['widget'],
    'EDGE-set-widget-visible': ['widget'],
    'EDGE-set-widget-enabled': ['widget'],
    'EDGE-gui-sprite': ['widget'],
    'EDGE-gui-progress-bar': ['widget'],
    'EDGE-gui-switch': ['widget'],
    'EDGE-gui-slider': ['widget'],
    'EDGE-gui-grid-layout': ['widget'],
    'EDGE-gui-world-position': ['widget']
});

export class NodeRegistry {
    constructor(logicSystem) {
        this.logicSystem = logicSystem;
        const DEFAULT_EVENT_NODE_COLOR = '#ff9600';
        const DEFAULT_LOGIC_NODE_BLUE = '#1f5f8b';
        const DEFAULT_LOGIC_NODE_GREEN = '#1f7a3f';
        this.configs = {
            'EDGE-start': {
                type: 'EDGE-start',
                title: 'START',
                category: 'Events',
                color: DEFAULT_LOGIC_NODE_GREEN,
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-update': {
                type: 'EDGE-update',
                title: 'UPDATE',
                category: 'Events',
                color: '#e74c3c',
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-on-timer': {
                type: 'EDGE-on-timer',
                title: 'ON TIMER',
                category: 'Events',
                color: '#ff9600',
                inputs: [
                    { id: 'time', label: 'Time (ms)', type: 'float', inline: true, defaultValue: 1000.0, min: 0, description: 'Delay between timer pulses in milliseconds.' },
                    { id: 'repeat', label: 'Repeat', type: 'toggle', inline: true, defaultValue: true, description: 'If true, keeps pulsing every interval. If false, fires once per state entry.' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-near': {
                type: 'EDGE-near',
                title: 'NEAR',
                category: 'Events',
                color: DEFAULT_EVENT_NODE_COLOR,
                description: 'Finds tagged objects near Source. Always runs while in range; Enter/Exit pulse only when objects cross the range boundary.',
                inputs: [
                    { id: 'source', label: 'Source', type: 'object', description: 'Object used as the center of the range. Leave empty to use the owner.' },
                    { id: 'distance', label: 'Distance', type: 'float', inline: true, defaultValue: 2.0, min: 0, description: 'Maximum world distance from Source.' },
                    {
                        id: 'mode',
                        label: 'Mode',
                        type: 'select',
                        inline: true,
                        options: ['Always', 'Enter', 'Exit'],
                        defaultValue: 'Always',
                        description: 'Always pulses while objects are inside range. Enter/Exit pulse only when objects cross the range boundary.'
                    },
                    { id: 'tag', label: 'Tag', type: 'string', inline: true, tagPicker: true, defaultValue: '', placeholder: 'Any tag', description: 'Optional object tag filter.' }
                ],
                outputs: [
                    { id: 'execOut', label: 'Out', type: 'exec' },
                    { id: 'nearest', label: 'Nearest', type: 'object' },
                    { id: 'objects', label: 'Objects', type: 'array' }
                ]
            },
            'EDGE-on-action-finished': {
                type: 'EDGE-on-action-finished',
                title: 'ON ACTION FINISHED',
                category: 'Events',
                color: '#ff9600',
                inputs: [
                    { id: 'targetName', label: 'Object', type: 'object' },
                    { id: 'actionName', label: 'Action', type: 'string', inline: true, placeholder: 'Leave empty for any' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'finishedAction', label: 'Action', type: 'string' }
                ]
            },
            'EDGE-apply-movement': {
                type: 'EDGE-apply-movement',
                title: 'APPLY MOVEMENT',
                category: 'Transform',
                color: DEFAULT_LOGIC_NODE_BLUE,
                warning: 'For physics movement, use Apply Velocity.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'targetName', label: 'Target', type: 'object' },
                    { id: 'vec3', label: 'Movement', type: 'vec3', inline: true },
                    { id: 'isGlobal', label: 'Local', type: 'toggle', inline: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-move-to': {
                type: 'EDGE-move-to',
                title: 'MOVE TO',
                category: 'Transform',
                color: DEFAULT_LOGIC_NODE_BLUE,
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Object', type: 'object', description: 'Object that should move to the target location' },
                    { id: 'location', label: 'Target Location', type: 'vec3', inline: true, defaultValue: { x: 0, y: 0, z: 0 } },
                    { id: 'moveAsDynamic', label: 'Move as Dynamic', type: 'toggle', inline: true, defaultValue: false, description: 'Use linear velocity if the object has a rigid body' },
                    { id: 'speed', label: 'Speed', type: 'float', inline: true, defaultValue: 1.0, min: 0.001 },
                    { id: 'stopDistance', label: 'Stop At Dist.', type: 'float', inline: true, defaultValue: 0.5, min: 0 }
                ],
                outputs: [
                    { id: 'execOut', label: 'Out', type: 'exec' }
                ]
            },
            'EDGE-rotate': {
                type: 'EDGE-rotate',
                title: 'APPLY ROTATION',
                category: 'Transform',
                color: '#9b59b6',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'targetName', label: 'Object', type: 'object', description: 'The object to rotate' },
                    { id: 'vec3', label: 'Rotation', type: 'vec3', inline: true, description: 'Rotation vector to apply' },
                    { id: 'isGlobal', label: 'Local', type: 'toggle', inline: true, defaultValue: true, description: 'If true, rotation is relative to the object rotation' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-animation-curve': {
                type: 'EDGE-animation-curve',
                title: 'ANIMATION CURVE',
                category: 'Transform',
                color: DEFAULT_LOGIC_NODE_BLUE,
                width: 250,
                description: 'Outputs a looping or one-shot animated float sampled from an editable normalized curve and remapped from Start to End. Built-in presets can be loaded and edited.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    {
                        id: 'curveData',
                        label: '',
                        type: 'curve',
                        fieldType: 'animationCurve',
                        inline: true,
                        hideSocket: true,
                        hideLabel: true,
                        defaultValue: {
                            keys: [
                                { time: 0, value: 0 },
                                { time: 1, value: 1 }
                            ],
                            selectedKeyIndex: 0
                        }
                    },
                    {
                        id: 'start',
                        label: 'Start',
                        type: 'float',
                        inline: true,
                        defaultValue: 0,
                        description: 'Output value when the normalized curve evaluates to 0.'
                    },
                    {
                        id: 'end',
                        label: 'End',
                        type: 'float',
                        inline: true,
                        defaultValue: 1,
                        description: 'Output value when the normalized curve evaluates to 1.'
                    },
                    {
                        id: 'duration',
                        label: 'Time (s)',
                        type: 'float',
                        inline: true,
                        defaultValue: 2,
                        min: 0.01,
                        step: 0.1,
                        description: 'Animation duration in seconds.'
                    },
                    {
                        id: 'playMode',
                        label: 'Mode',
                        type: 'select',
                        inline: true,
                        options: ['Play', 'Play Stop', 'Play End', 'Loop', 'Loop End'],
                        defaultValue: 'Play Stop',
                        optionDescriptions: {
                            'Play': 'Runs only while this node keeps receiving/evaluating. If the signal stops, the animation stops there and starts over on the next signal.',
                            'Play Stop': 'A single pulse starts the animation and it keeps going to the end. Another pulse while playing restarts it from the beginning.',
                            'Play End': 'A pulse starts the animation and it keeps going to the end. Extra pulses while playing are ignored.',
                            'Loop': 'A single pulse starts an infinite loop. It keeps looping until the state is reset.',
                            'Loop End': 'Loops while pulses keep arriving. When pulses stop, it finishes the current loop and then stops.'
                        },
                        description: 'Controls how the curve starts, restarts, stops, or loops.'
                    }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec', description: 'Emits a positive pulse every frame while the curve animation is running.' },
                    { id: 'output', label: 'Value', type: 'float', description: 'Normalized curve sample remapped from Start to End.' },
                    { id: 'finished', label: 'Finished', type: 'boolean', description: 'True when a one-shot curve reaches the end. In Loop mode, true for one frame when a cycle wraps.' }
                ]
            },
            'EDGE-apply-impulse': {
                type: 'EDGE-apply-impulse',
                title: 'APPLY IMPULSE',
                category: 'Transform',
                color: '#e74c3c',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'targetName', label: 'Object', type: 'object', description: 'The physics object to push' },
                    { id: 'impulse', label: 'Impulse', type: 'vec3', inline: true, description: 'Instant force vector' },
                    { id: 'isLocal', label: 'Local', type: 'toggle', inline: true, description: 'If true, impulse direction is relative to object rotation' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-play-action': {
                type: 'EDGE-play-action',
                title: 'PLAY ACTION',
                category: 'Animation',
                color: '#d35400',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'targetName', label: 'Object', type: 'object', description: 'Game Object or GUI Widget that receives the action.' },
                    { id: 'actionName', label: 'Action', type: 'string', inline: true, placeholder: 'player/run' },
                    { id: 'speed', label: 'Speed', type: 'float', inline: true, defaultValue: 1.0, min: -10, max: 10, step: 0.1 },
                    { id: 'loop', label: 'Loop', type: 'toggle', inline: true, defaultValue: true },
                    { id: 'blendIn', label: 'Blend In', type: 'float', inline: true, defaultValue: 0.2, min: 0, max: 10, step: 0.05 },
                    { id: 'blendOut', label: 'Blend Out', type: 'float', inline: true, defaultValue: 0.2, min: 0, max: 10, step: 0.05 },
                    { id: 'mode', label: 'Mode', type: 'select', inline: true, options: ['Replace', 'Overlay', 'Additive'], defaultValue: 'Replace' },
                    { id: 'interruptMode', label: 'Instant Interrupt', type: 'toggle', inline: true, defaultValue: false, description: 'When enabled, the previous replace action is cut immediately. The new action still respects its Blend In.' },
                    { id: 'influence', label: 'Influence', type: 'float', inline: true, defaultValue: 1.0, min: 0, max: 1, step: 0.01 }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'currentFrame', label: 'Frame', type: 'int', description: 'Current action frame' },
                    { id: 'finished', label: 'Finished', type: 'boolean' }
                ]
            },
            'EDGE-stop-action': {
                type: 'EDGE-stop-action',
                title: 'STOP ACTION',
                category: 'Animation',
                color: '#d35400',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'targetName', label: 'Object', type: 'object' },
                    { id: 'actionName', label: 'Action', type: 'string', inline: true, placeholder: 'Leave empty for active/all' },
                    { id: 'fadeTime', label: 'Fade (s)', type: 'float', inline: true, defaultValue: 0.0, min: 0, max: 10, step: 0.05 }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-add-force': {
                type: 'EDGE-add-force',
                title: 'APPLY FORCE',
                category: 'Transform',
                color: '#e74c3c',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'targetName', label: 'Object', type: 'object', description: 'The physics object to push continuously.' },
                    { id: 'force', label: 'Force', type: 'vec3', inline: true, description: 'Continuous force vector' },
                    { id: 'isLocal', label: 'Local', type: 'toggle', inline: true, description: 'If true, force direction is relative to object rotation' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-sprite-set-animation': {
                type: 'EDGE-sprite-set-animation', title: 'SET ANIMATION', category: 'Sprite object', color: '#8e44ad',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Sprite', type: 'object', description: 'Sprite object; uses Self when empty.' },
                    { id: 'animationName', label: 'Animation', type: 'string', inline: true, placeholder: 'walk' }
                ],
                outputs: [{ id: 'execOut', label: '', type: 'exec' }, { id: 'success', label: 'Found', type: 'boolean' }]
            },
            'EDGE-sprite-set-direction': {
                type: 'EDGE-sprite-set-direction', title: 'SET SPRITE DIRECTION', category: 'Sprite object', color: '#8e44ad',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Sprite', type: 'object' },
                    { id: 'direction', label: 'Direction', type: 'int', inline: true, defaultValue: 0, min: 0, max: 7, step: 1,
                        description: 'Zero-based Frame ranges row; 0 is the first direction.' }
                ],
                outputs: [{ id: 'execOut', label: '', type: 'exec' }, { id: 'success', label: 'Found', type: 'boolean' }]
            },
            'EDGE-sprite-set-speed': {
                type: 'EDGE-sprite-set-speed', title: 'SET SPRITE SPEED', category: 'Sprite object', color: '#8e44ad',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Sprite', type: 'object' },
                    { id: 'animationName', label: 'Animation', type: 'string', inline: true, placeholder: 'Active if empty' },
                    { id: 'speed', label: 'Speed', type: 'float', inline: true, defaultValue: 1, step: 0.1,
                        description: 'Negative plays backward; 0 pauses.' }
                ],
                outputs: [{ id: 'execOut', label: '', type: 'exec' }, { id: 'success', label: 'Found', type: 'boolean' }]
            },
            'EDGE-sprite-set-loop': {
                type: 'EDGE-sprite-set-loop', title: 'SET SPRITE LOOP', category: 'Sprite object', color: '#8e44ad',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Sprite', type: 'object' },
                    { id: 'animationName', label: 'Animation', type: 'string', inline: true, placeholder: 'Active if empty' },
                    { id: 'loop', label: 'Loop', type: 'toggle', inline: true, defaultValue: true }
                ],
                outputs: [{ id: 'execOut', label: '', type: 'exec' }, { id: 'success', label: 'Found', type: 'boolean' }]
            },
            'EDGE-sprite-set-frame': {
                type: 'EDGE-sprite-set-frame', title: 'SET SPRITE FRAME', category: 'Sprite object', color: '#8e44ad',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Sprite', type: 'object' },
                    { id: 'frame', label: 'Frame', type: 'int', inline: true, defaultValue: 1, min: 1, step: 1,
                        description: 'One-based sheet frame; clamped to the active direction range.' }
                ],
                outputs: [{ id: 'execOut', label: '', type: 'exec' }, { id: 'success', label: 'Found', type: 'boolean' }]
            },
            'EDGE-sprite-set-layer-visible': {
                type: 'EDGE-sprite-set-layer-visible', title: 'SHOW / HIDE SPRITE LAYER', category: 'Sprite object', color: '#8e44ad',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Sprite', type: 'object' },
                    { id: 'animationName', label: 'Animation', type: 'string', inline: true, placeholder: 'Active if empty' },
                    { id: 'layer', label: 'Layer', type: 'string', inline: true, placeholder: 'Sword or 0',
                        description: 'Case-sensitive layer name or zero-based index.' },
                    { id: 'visible', label: 'Visible', type: 'toggle', inline: true, defaultValue: true }
                ],
                outputs: [{ id: 'execOut', label: '', type: 'exec' }, { id: 'success', label: 'Found', type: 'boolean' }]
            },
            'EDGE-sprite-get-state': {
                type: 'EDGE-sprite-get-state', title: 'GET SPRITE STATE', category: 'Sprite object', color: '#8e44ad',
                inputs: [
                    { id: 'target', label: 'Sprite', type: 'object' },
                    { id: 'animationName', label: 'Animation', type: 'string', inline: true, placeholder: 'Active if empty' }
                ],
                outputs: [
                    { id: 'animation', label: 'Active', type: 'string' },
                    { id: 'visible', label: 'Selected', type: 'boolean' },
                    { id: 'direction', label: 'Direction', type: 'int' },
                    { id: 'frame', label: 'Frame', type: 'int' },
                    { id: 'speed', label: 'Speed', type: 'float' },
                    { id: 'loop', label: 'Loop', type: 'boolean' }
                ]
            },
            'EDGE-sprite-get-layer-visible': {
                type: 'EDGE-sprite-get-layer-visible', title: 'GET SPRITE LAYER', category: 'Sprite object', color: '#8e44ad',
                inputs: [
                    { id: 'target', label: 'Sprite', type: 'object' },
                    { id: 'animationName', label: 'Animation', type: 'string', inline: true, placeholder: 'Active if empty' },
                    { id: 'layer', label: 'Layer', type: 'string', inline: true, placeholder: 'Sword or 0' }
                ],
                outputs: [{ id: 'visible', label: 'Visible', type: 'boolean' }]
            },
            'EDGE-sprite-check-end': {
                type: 'EDGE-sprite-check-end', title: 'CHECK ANIMATION END', category: 'Sprite object', color: '#8e44ad',
                inputs: [
                    { id: 'target', label: 'Sprite', type: 'object', description: 'Checks the currently active animation; uses Self when empty.' }
                ],
                outputs: [
                    { id: 'animation', label: 'Animation', type: 'string' },
                    { id: 'finished', label: 'Finished', type: 'boolean',
                        description: 'True after a non-looping animation reaches its playback end. Reverse playback ends at the first frame.' },
                    { id: 'atLastFrame', label: 'At Last Frame', type: 'boolean',
                        description: 'True while the highest-numbered frame of the active direction is displayed, including looping playback.' }
                ]
            },
            'EDGE-set-action-speed': {
                type: 'EDGE-set-action-speed',
                title: 'SET ACTION SPEED',
                category: 'Animation',
                color: '#d35400',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'targetName', label: 'Object', type: 'object' },
                    { id: 'actionName', label: 'Action', type: 'string', inline: true, placeholder: 'Leave empty for active' },
                    { id: 'speed', label: 'Speed', type: 'float', inline: true, defaultValue: 1.0, min: -10, max: 10, step: 0.1 }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-get-animator-state': {
                type: 'EDGE-get-animator-state', title: 'GET ANIMATOR STATE',
                category: 'Animation', color: '#d35400',
                inputs: [
                    { id: 'targetName', label: 'Object', type: 'object' },
                    { id: 'stateName', label: 'Filter State', type: 'string', inline: true, placeholder: 'Optional', description: 'Leave empty for events from any state. Enter a state name to filter Started, Finished, and Looped. State always shows the current state.' }
                ],
                outputs: [
                    { id: 'state', label: 'State', type: 'string' },
                    { id: 'fromState', label: 'From State', type: 'string' },
                    { id: 'normalizedTime', label: 'Progress', type: 'float' },
                    { id: 'speed', label: 'Speed', type: 'float' },
                    { id: 'isBlending', label: 'Blending', type: 'boolean' },
                    { id: 'justStarted', label: 'Started', type: 'boolean' },
                    { id: 'justFinished', label: 'Finished', type: 'boolean' },
                    { id: 'justLooped', label: 'Looped', type: 'boolean' },
                    { id: 'blendFinished', label: 'Blend Finished', type: 'boolean' }
                ]
            },
            'EDGE-set-animator-speed': {
                type: 'EDGE-set-animator-speed', title: 'SET ANIMATOR SPEED',
                category: 'Animation', color: '#d35400',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'targetName', label: 'Object', type: 'object' },
                    { id: 'stateName', label: 'State', type: 'string', inline: true, placeholder: 'Current if empty' },
                    { id: 'speed', label: 'Speed', type: 'float', inline: true, defaultValue: 1, min: 0, max: 10, step: 0.1 }
                ],
                outputs: [{ id: 'execOut', label: '', type: 'exec' }]
            },
            'EDGE-set-action-loop': {
                type: 'EDGE-set-action-loop',
                title: 'SET ACTION LOOP',
                category: 'Animation',
                color: '#d35400',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'targetName', label: 'Object', type: 'object' },
                    { id: 'actionName', label: 'Action', type: 'string', inline: true, placeholder: 'Leave empty for active' },
                    { id: 'loop', label: 'Loop', type: 'toggle', inline: true, defaultValue: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-set-action-playback': {
                type: 'EDGE-set-action-playback',
                title: 'PAUSE / RESUME ACTION',
                category: 'Animation',
                color: '#d35400',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'targetName', label: 'Object', type: 'object' },
                    { id: 'actionName', label: 'Action', type: 'string', inline: true, placeholder: 'Leave empty for active' },
                    { id: 'mode', label: 'Mode', type: 'select', inline: true, options: ['Pause', 'Resume'], defaultValue: 'Pause' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-get-current-action': {
                type: 'EDGE-get-current-action',
                title: 'GET CURRENT ACTION',
                category: 'Animation',
                color: '#d35400',
                inputs: [
                    { id: 'targetName', label: 'Object', type: 'object' }
                ],
                outputs: [
                    { id: 'actionName', label: 'Action', type: 'string' }
                ]
            },
            'EDGE-play-sound': {
                type: 'EDGE-play-sound',
                title: 'PLAY SOUND',
                category: 'Audio',
                color: '#8e44ad',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'soundPath', label: 'Sound', type: 'sound', inline: true, placeholder: 'sounds/hit.wav', description: 'Audio path. Relative paths default to /sounds.' },
                    { id: 'origin', label: 'Origin', type: 'object', description: 'Optional sound source object. If empty, logic owner is used.' },
                    { id: 'spatial', label: 'Spatial', type: 'toggle', inline: true, defaultValue: true },
                    { id: 'volume', label: 'Volume', type: 'float', inline: true, defaultValue: 1.0, min: 0, max: 2, step: 0.05 },
                    { id: 'mode', label: 'Mode', type: 'select', inline: true, options: ['Play', 'Loop', 'Loop End'], defaultValue: 'Play', description: 'Play: one shot. Loop: restart on each pulse. Loop End: keep the current loop running across continuous pulses.' },
                    { id: 'playbackRate', label: 'Pitch', type: 'float', inline: true, defaultValue: 1.0, min: 0.1, max: 4, step: 0.05 },
                    { id: 'refDistance', label: 'Ref Dist', type: 'float', inline: true, defaultValue: 2.0, min: 0.01, step: 0.01 },
                    { id: 'maxDistance', label: 'Max Dist', type: 'float', inline: true, defaultValue: 30.0, min: 0.01, step: 0.1 },
                    { id: 'rolloffFactor', label: 'Rolloff', type: 'float', inline: true, defaultValue: 1.0, min: 0.01, max: 10, step: 0.05, description: 'How fast volume falls with distance. 0 disables attenuation.' },
                    { id: 'coneInner', label: 'Cone In', type: 'float', inline: true, defaultValue: 360.0, min: 0, max: 360, step: 1 },
                    { id: 'coneOuter', label: 'Cone Out', type: 'float', inline: true, defaultValue: 0.0, min: 0, max: 360, step: 1 },
                    { id: 'coneOuterGain', label: 'Cone Gain', type: 'float', inline: true, defaultValue: 0.0, min: 0, max: 1, step: 0.01 },
                    { id: 'offset', label: 'Offset', type: 'vec3', inline: true, defaultValue: { x: 0, y: 0, z: 0 } }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-stop-sound': {
                type: 'EDGE-stop-sound',
                title: 'STOP SOUND',
                category: 'Audio',
                color: '#8e44ad',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'soundPath', label: 'Sound', type: 'sound', inline: true, placeholder: 'sounds/hit.wav', description: 'Optional sound path filter. Leave empty to stop all matching sounds.' },
                    { id: 'origin', label: 'Origin', type: 'object', description: 'Optional sound source object. Leave empty to stop sounds globally.' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-wait': {
                type: 'EDGE-wait',
                title: 'WAIT',
                category: 'Flow',
                color: '#27ae60',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'time', label: 'Time (ms)', type: 'float', inline: true, defaultValue: 1000.0, description: 'Duration to wait in milliseconds' },
                    { id: 'repeat', label: 'Interval', type: 'toggle', inline: true, defaultValue: false, description: 'Fires immediately, then allows another pulse after the interval has passed, even if no input arrives meanwhile.' },
                    { id: 'holdTrigger', label: 'Hold Trigger', type: 'toggle', inline: true, defaultValue: false, description: 'Starts from one input pulse; with Interval enabled, keeps pulsing automatically.' },
                    { id: 'once', label: 'Once', type: 'toggle', inline: true, defaultValue: false, description: 'If true, only fires once until the state is reset' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'output', label: 'Out', type: 'boolean' }
                ]
            },
            'EDGE-get-object': {
                type: 'EDGE-get-object',
                title: 'GET OBJECT',
                category: 'Scene',
                color: '#f1c40f',
                inputs: [
                    { id: 'objName', label: 'Name', type: 'string', inline: true, placeholder: 'Player' }
                ],
                outputs: [
                    { id: 'output', label: 'Object', type: 'object' }
                ]
            },
            'EDGE-get-object-by-tag': {
                type: 'EDGE-get-object-by-tag',
                title: 'GET FIRST OBJECT BY TAG',
                category: 'Scene',
                color: '#f1c40f',
                inputs: [
                    { id: 'tag', label: 'Tag', type: 'string', inline: true, placeholder: 'Enemy' }
                ],
                outputs: [
                    { id: 'output', label: 'Object', type: 'object' }
                ]
            },
            'EDGE-get-objects-by-tag': {
                type: 'EDGE-get-objects-by-tag',
                title: 'GET OBJECTS BY TAG',
                category: 'Scene',
                color: '#f1c40f',
                inputs: [
                    { id: 'tag', label: 'Tag', type: 'string', inline: true, placeholder: 'Enemy' }
                ],
                outputs: [
                    { id: 'output', label: 'Objects', type: 'object' }
                ]
            },
            'EDGE-get-objects': {
                type: 'EDGE-get-objects',
                title: 'GET OBJECTS',
                category: 'Scene',
                color: '#f1c40f',
                outputs: [
                    { id: 'output', label: 'Objects', type: 'object' }
                ]
            },
            'EDGE-get-parent': {
                type: 'EDGE-get-parent',
                title: 'GET PARENT',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'child', label: 'Object', type: 'object', description: 'Object used to resolve its parent in the scene hierarchy' }
                ],
                outputs: [
                    { id: 'output', label: 'Parent Object', type: 'object' }
                ]
            },
            'EDGE-get-axis-vector': {
                type: 'EDGE-get-axis-vector',
                title: 'GET AXIS VECTOR',
                category: 'Scene',
                color: '#f1c40f',
                inputs: [
                    { id: 'axis', label: 'Axis', type: 'select', inline: true, options: ['+X Axis', '-X Axis', '+Y Axis', '-Y Axis', '+Z Axis', '-Z Axis'], defaultValue: '+X Axis' },
                    { id: 'target', label: 'Object', type: 'object', description: 'Optional object. When set, returns the axis in world space for that object.' }
                ],
                outputs: [
                    { id: 'vector', label: 'Vector', type: 'vec3' }
                ]
            },
            'EDGE-set-scene': {
                type: 'EDGE-set-scene',
                title: 'SET SCENE',
                category: 'Scene',
                color: '#f1c40f',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'scenePath', label: 'Scene', type: 'scene', inline: true, placeholder: 'scenes/mainScene.scene', description: 'Scene asset inside the project scenes folder.' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-set-background': {
                type: 'EDGE-set-background',
                title: 'SET BACKGROUND',
                category: 'Scene',
                color: '#f1c40f',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'mode', label: 'Mode', type: 'select', inline: true, hideSocket: true, rerenderOnChange: true,
                        options: ['Solid Color', 'Gradient', 'Panoramic Texture', 'Texture', 'Clear Textures'], defaultValue: 'Solid Color' },
                    { id: 'solidColor', label: 'Color', type: 'vec3', fieldType: 'color', inline: true, defaultValue: '#363645',
                        visibleFor: { field: 'mode', values: ['Solid Color'] } },
                    { id: 'gradientTopColor', label: 'Color A (Top)', type: 'vec3', fieldType: 'color', inline: true, defaultValue: '#7d8bb0',
                        visibleFor: { field: 'mode', values: ['Gradient'] } },
                    { id: 'gradientBottomColor', label: 'Color B (Bottom)', type: 'vec3', fieldType: 'color', inline: true, defaultValue: '#2b2b40',
                        visibleFor: { field: 'mode', values: ['Gradient'] } },
                    { id: 'gradientMode', label: 'Gradient Space', type: 'select', inline: true, options: ['Dynamic', 'Fixed'], defaultValue: 'Dynamic',
                        visibleFor: { field: 'mode', values: ['Gradient'] }, description: 'Dynamic is screen-space. Fixed is world-space.' },
                    { id: 'gradientSharpness', label: 'Transition Hardness', type: 'float', inline: true, defaultValue: 0.35, min: 0, max: 1, step: 0.01,
                        visibleFor: { field: 'mode', values: ['Gradient'] } },
                    { id: 'texturePath', label: 'Texture / Video', type: 'string', fieldType: 'backgroundMedia', inline: true,
                        defaultValue: '', placeholder: 'textures/background.png', visibleFor: { field: 'mode', values: ['Panoramic Texture', 'Texture'] },
                        description: 'Select a project image or video. Panoramic media should be equirectangular. Leave empty to clear the media for this mode.' },
                    { id: 'textureLayout', label: 'Layout', type: 'select', inline: true, options: ['Expand', 'Repeat'], defaultValue: 'Expand',
                        visibleFor: { field: 'mode', values: ['Texture'] } }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-reload-scene': {
                type: 'EDGE-reload-scene',
                title: 'RELOAD SCENE',
                category: 'Scene',
                color: '#f1c40f',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-get-current-scene': {
                type: 'EDGE-get-current-scene',
                title: 'GET CURRENT SCENE',
                category: 'Scene',
                color: '#f1c40f',
                outputs: [
                    { id: 'scenePath', label: 'Scene', type: 'scene' }
                ]
            },
            'EDGE-set-fullscreen': {
                type: 'EDGE-set-fullscreen',
                title: 'SET FULLSCREEN',
                category: 'Game',
                color: '#9b59b6',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'mode', label: 'Mode', type: 'select', inline: true, options: ['Windowed', 'Borderless', 'Fullscreen'], defaultValue: 'Windowed', description: 'Changes the current game window display mode.' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-set-viewport-framing': {
                type: 'EDGE-set-viewport-framing',
                title: 'SET VIEWPORT FRAMING',
                category: 'Game',
                color: '#9b59b6',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'mode', label: 'Mode', type: 'select', inline: true, hideSocket: true, rerenderOnChange: true,
                        options: ['Zoom and Center', 'Zoom', 'Center', 'Follow Object', 'Zoom and Follow'],
                        defaultValue: 'Zoom and Center' },
                    { id: 'zoom', label: 'Zoom', type: 'float', inline: true, defaultValue: 1, min: 0.01, max: 100, step: 0.01,
                        visibleFor: { field: 'mode', values: ['Zoom and Center', 'Zoom', 'Zoom and Follow'] },
                        description: '1 is the original frame.' },
                    { id: 'center', label: 'Center', type: 'vec2', inline: true, defaultValue: { x: 0.5, y: 0.5 },
                        visibleFor: { field: 'mode', values: ['Zoom and Center', 'Center'] },
                        description: 'Normalized point in the original frame. The view stops at the frame edges.' },
                    { id: 'target', label: 'Object', type: 'object', inline: true, sceneObjectPicker: true,
                        visibleFor: { field: 'mode', values: ['Follow Object', 'Zoom and Follow'] },
                        description: 'Object to follow in the gameplay viewport.' },
                    { id: 'smoothing', label: 'Pan Smoothing', type: 'float', inline: true, fieldType: 'slider',
                        defaultValue: 0.25, min: 0, max: 1, step: 0.01,
                        visibleFor: { field: 'mode', values: ['Follow Object', 'Zoom and Follow'] },
                        description: '0 follows immediately. Higher values ease the pan more slowly.' }
                ],
                outputs: [{ id: 'execOut', label: '', type: 'exec' }]
            },
            'EDGE-get-delta-time': {
                type: 'EDGE-get-delta-time',
                title: 'GET DELTA TIME',
                category: 'Game',
                color: '#9b59b6',
                outputs: [
                    { id: 'output', label: 'Delta Time', type: 'float' }
                ]
            },
            'EDGE-set-time-scale': {
                type: 'EDGE-set-time-scale',
                title: 'SET TIME SCALE',
                category: 'Game',
                color: '#9b59b6',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'scale', label: 'Scale', type: 'float', inline: true, defaultValue: 1.0, min: 0, step: 0.01 }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-get-time-scale': {
                type: 'EDGE-get-time-scale',
                title: 'GET TIME SCALE',
                category: 'Game',
                color: '#9b59b6',
                outputs: [
                    { id: 'output', label: 'Time Scale', type: 'float' }
                ]
            },
            'EDGE-save-game': {
                type: 'EDGE-save-game',
                title: 'SAVE GAME',
                category: 'Game',
                color: '#9b59b6',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'fileName', label: 'File', type: 'string', inline: true, defaultValue: 'savegame' },
                    { id: 'slot', label: 'Slot', type: 'int', inline: true, defaultValue: 0, min: 0, step: 1 },
                    { id: 'location', label: 'Location', type: 'select', inline: true, options: ['Auto', 'User', 'Executable', 'Project', 'Browser', 'Custom'], defaultValue: 'Auto' },
                    { id: 'directory', label: 'Directory', type: 'string', inline: true, defaultValue: '', description: 'Used only when Location is Custom.' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-load-game': {
                type: 'EDGE-load-game',
                title: 'LOAD GAME',
                category: 'Game',
                color: '#9b59b6',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'fileName', label: 'File', type: 'string', inline: true, defaultValue: 'savegame' },
                    { id: 'slot', label: 'Slot', type: 'int', inline: true, defaultValue: 0, min: 0, step: 1 },
                    { id: 'location', label: 'Location', type: 'select', inline: true, options: ['Auto', 'User', 'Executable', 'Project', 'Browser', 'Custom'], defaultValue: 'Auto' },
                    { id: 'directory', label: 'Directory', type: 'string', inline: true, defaultValue: '', description: 'Used only when Location is Custom.' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-add-objects': {
                type: 'EDGE-add-objects',
                title: 'SPAWN PREFAB',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'prefabPath', label: 'Prefab', type: 'prefab', inline: true, placeholder: 'Select .prefab...', description: 'Prefab asset to spawn from the project prefabs folder' },
                    { id: 'atObject', label: 'At Object', type: 'object', inline: true, description: 'Optional object or object name. If set, the prefab spawns at this object position' },
                    { id: 'local', label: 'Local', type: 'boolean', inline: true, defaultValue: false, description: 'When enabled, the spawned prefab inherits the world rotation of At Object' },
                    { id: 'offsetAdjust', label: 'Offset Adjust', type: 'vec3', inline: true, defaultValue: { x: 0, y: 0, z: 0 }, description: 'Offset added after the spawn base position is resolved' },
                    { id: 'position', label: 'Position', type: 'vec3', inline: true, defaultValue: { x: 0, y: 0, z: 0 }, description: 'Fallback world position used when At Object is empty' },
                    { id: 'lifeTime', label: 'Life Time (ms)', type: 'float', inline: true, defaultValue: 0, min: 0, step: 1, description: 'If above 0, the spawned prefab is removed after this many milliseconds' }
                ],
                outputs: [
                    { id: 'execOut', label: 'Out', type: 'exec' },
                    { id: 'addedObject', label: 'Spawned Object', type: 'object', description: 'Primary root object created from the prefab' }
                ]
            },
            'EDGE-set-visibility': {
                type: 'EDGE-set-visibility',
                title: 'SET VISIBILITY',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Object', type: 'object' },
                    { id: 'visible', label: 'Visible', type: 'toggle', inline: true, defaultValue: true },
                    { id: 'includeChildren', label: 'Include Children', type: 'toggle', inline: true, defaultValue: false }
                ],
                outputs: [
                    { id: 'execOut', label: 'Out', type: 'exec' }
                ]
            },
            'EDGE-set-active': {
                type: 'EDGE-set-active',
                title: 'SET ACTIVE',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Object', type: 'object' },
                    { id: 'active', label: 'Active', type: 'toggle', inline: true, defaultValue: true },
                    { id: 'includeChildren', label: 'Include Children', type: 'toggle', inline: true, defaultValue: false }
                ],
                outputs: [
                    { id: 'execOut', label: 'Out', type: 'exec' }
                ]
            },
            'EDGE-destroy-object': {
                type: 'EDGE-destroy-object',
                title: 'DESTROY OBJECT',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Object', type: 'object' },
                    { id: 'includeChildren', label: 'Include Children', type: 'toggle', inline: true, defaultValue: true }
                ],
                outputs: [
                    { id: 'execOut', label: 'Out', type: 'exec' }
                ]
            },
            'EDGE-set-dynamics': {
                type: 'EDGE-set-dynamics',
                title: 'SET DYNAMICS (PHYSICS)',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Object', type: 'object' },
                    { id: 'suspend', label: 'Suspend', type: 'toggle', inline: true, defaultValue: false },
                    { id: 'ghost', label: 'Ghost', type: 'toggle', inline: true, defaultValue: false }
                ],
                outputs: [
                    { id: 'execOut', label: 'Out', type: 'exec' }
                ]
            },
            'EDGE-set-collision-mask': {
                type: 'EDGE-set-collision-mask',
                title: 'SET COLLISION MASK',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Object', type: 'object' },
                    { id: 'layer', label: 'Layer', type: 'int', inline: true, defaultValue: 0, min: 0, max: 15, step: 1 },
                    { id: 'enabled', label: 'Enabled', type: 'toggle', inline: true, defaultValue: true }
                ],
                outputs: [{ id: 'execOut', label: 'Out', type: 'exec' }]
            },
            'EDGE-set-collision-group': {
                type: 'EDGE-set-collision-group',
                title: 'SET COLLISION GROUP',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Object', type: 'object' },
                    { id: 'layer', label: 'Layer', type: 'int', inline: true, defaultValue: 0, min: 0, max: 15, step: 1 },
                    { id: 'enabled', label: 'Enabled', type: 'toggle', inline: true, defaultValue: true }
                ],
                outputs: [{ id: 'execOut', label: 'Out', type: 'exec' }]
            },
            'EDGE-set-value': {
                type: 'EDGE-set-value',
                title: 'SET VECTOR 3 VALUE',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    {
                        id: 'valueType',
                        label: 'Value Type',
                        type: 'select',
                        inline: true,
                        options: ['Color', 'World Torque', 'World Velocity', 'Local Torque', 'Local Velocity', 'Scale', 'Local Transform', 'Local Orientation', 'Local Angle', 'Local Position', 'World Transform', 'World Orientation', 'Global Angle', 'World Position'],
                        defaultValue: 'World Position'
                    },
                    { id: 'target', label: 'Object', type: 'object' },
                    { id: 'axisMode', label: 'Axis', type: 'select', inline: true, rerenderOnChange: true, options: ['XYZ', 'X', 'Y', 'Z'], defaultValue: 'XYZ' },
                    { id: 'value', label: 'Value', type: 'vec3', inline: true, defaultValue: { x: 0, y: 0, z: 0 }, visibleFor: { field: 'axisMode', values: ['XYZ'] } },
                    { id: 'singleValue', label: 'Value', type: 'float', inline: true, defaultValue: 0, visibleFor: { field: 'axisMode', values: ['X', 'Y', 'Z'] } },
                    { id: 'influence', label: 'Influence', type: 'float', inline: true, defaultValue: 1, min: 0, max: 1, step: 0.01, description: 'Blend between current value (0) and target value (1).' }
                ],
                outputs: [
                    { id: 'execOut', label: 'Out', type: 'exec' }
                ]
            },
            'EDGE-set-parent': {
                type: 'EDGE-set-parent',
                title: 'SET PARENT',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Object', type: 'object' },
                    { id: 'parent', label: 'Parent', type: 'object' },
                    { id: 'keepWorld', label: 'Keep World', type: 'toggle', inline: true, defaultValue: true }
                ],
                outputs: [
                    { id: 'execOut', label: 'Out', type: 'exec' }
                ]
            },
            'EDGE-clear-parent': {
                type: 'EDGE-clear-parent',
                title: 'CLEAR PARENT',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Object', type: 'object' },
                    { id: 'keepWorld', label: 'Keep World', type: 'toggle', inline: true, defaultValue: true }
                ],
                outputs: [
                    { id: 'execOut', label: 'Out', type: 'exec' }
                ]
            },
            'EDGE-look-at': {
                type: 'EDGE-look-at',
                title: 'LOOK AT',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Object', type: 'object' },
                    { id: 'atObject', label: 'At Object', type: 'object' },
                    { id: 'position', label: 'Position', type: 'vec3', inline: true, defaultValue: { x: 0, y: 0, z: 0 } },
                    { id: 'weight', label: 'Influence', type: 'float', inline: true, defaultValue: 1, min: 0, max: 1, step: 0.01, description: 'Blend between current/base pose (0) and full look-at (1).' },
                    { id: 'turnSpeed', label: 'Turn Speed', type: 'float', inline: true, defaultValue: 0, min: 0, step: 1, description: 'Degrees per second. 0 turns instantly.' },
                    { id: 'rotAxis', label: 'Rot Axis', type: 'select', inline: true, options: ['All Axis', 'X Axis', 'Y Axis', 'Z Axis'], defaultValue: 'All Axis' },
                    { id: 'front', label: 'Front', type: 'select', inline: true, options: ['+X Axis', '-X Axis', '+Y Axis', '-Y Axis', '+Z Axis', '-Z Axis'], defaultValue: '-Z Axis' }
                ],
                outputs: [
                    { id: 'execOut', label: 'Out', type: 'exec' }
                ]
            },
            'EDGE-face-target': {
                type: 'EDGE-face-target',
                title: '2D LOOK AT',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Object', type: 'object', description: 'Object that should face the target on the horizontal plane.' },
                    { id: 'atObject', label: 'At Object', type: 'object', description: 'Optional target object. Uses Position when empty.' },
                    { id: 'position', label: 'Position', type: 'vec3', inline: true, defaultValue: { x: 0, y: 0, z: 0 } },
                    { id: 'influence', label: 'Influence', type: 'float', inline: true, defaultValue: 1, min: 0, max: 1, step: 0.01 },
                    { id: 'turnSpeed', label: 'Turn Speed', type: 'float', inline: true, defaultValue: 0, min: 0, step: 1, description: 'Degrees per second. 0 turns instantly.' },
                    { id: 'front', label: 'Front', type: 'select', inline: true, options: ['+X Axis', '-X Axis', '+Z Axis', '-Z Axis'], defaultValue: '-Z Axis' }
                ],
                outputs: [
                    { id: 'execOut', label: 'Out', type: 'exec' }
                ]
            },
            'EDGE-get-value': {
                type: 'EDGE-get-value',
                title: 'GET VECTOR 3 VALUE',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    {
                        id: 'valueType',
                        label: 'Value Type',
                        type: 'select',
                        inline: true,
                        options: ['Color', 'World Torque', 'World Velocity', 'Local Torque', 'Local Velocity', 'Scale', 'Local Transform', 'Local Orientation', 'Local Angle', 'Local Position', 'World Transform', 'World Orientation', 'Global Angle', 'World Position', 'Get Dimensions'],
                        defaultValue: 'World Position'
                    },
                    { id: 'target', label: 'Object', type: 'object' },
                    { id: 'axisMode', label: 'Axis', type: 'select', inline: true, rerenderOnChange: true, options: ['XYZ', 'X', 'Y', 'Z'], defaultValue: 'XYZ' }
                ],
                outputs: [
                    { id: 'value', label: 'Value', type: 'vec3', visibleFor: { field: 'axisMode', values: ['XYZ'] } },
                    { id: 'singleValue', label: 'Value', type: 'float', visibleFor: { field: 'axisMode', values: ['X', 'Y', 'Z'] } }
                ]
            },
            'EDGE-set-material': {
                type: 'EDGE-set-material',
                title: 'SET MATERIAL',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Object', type: 'object', description: 'Object that owns the material slot.' },
                    { id: 'slotIndex', label: 'Slot', type: 'int', inline: true, defaultValue: 0, min: 0, step: 1, description: 'Material slot index to replace.' },
                    { id: 'materialPath', label: 'Material', type: 'material', inline: true, placeholder: 'materials/MyMaterial.mat' }
                ],
                outputs: [
                    { id: 'execOut', label: 'Out', type: 'exec' }
                ]
            },
            'EDGE-set-color': {
                type: 'EDGE-set-color',
                title: 'SET COLOR',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Object', type: 'object', description: 'Object whose material slot base color will be updated.' },
                    { id: 'slotIndex', label: 'Slot', type: 'int', inline: true, defaultValue: 0, min: 0, step: 1 },
                    { id: 'color', label: 'Color', type: 'vec3', fieldType: 'color', inline: true, defaultValue: { x: 1, y: 1, z: 1 }, description: 'Pick the material color to apply.' },
                    { id: 'influence', label: 'Influence', type: 'float', inline: true, defaultValue: 1, min: 0, max: 1, step: 0.01 }
                ],
                outputs: [
                    { id: 'execOut', label: 'Out', type: 'exec' }
                ]
            },
            'EDGE-get-color': {
                type: 'EDGE-get-color',
                title: 'GET COLOR',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'target', label: 'Object', type: 'object', description: 'Object whose material slot base color will be read.' },
                    { id: 'slotIndex', label: 'Slot', type: 'int', inline: true, defaultValue: 0, min: 0, step: 1 }
                ],
                outputs: [
                    { id: 'color', label: 'Color', type: 'vec3' }
                ]
            },
            'EDGE-3d-text': {
                type: 'EDGE-3d-text',
                title: '3D TEXT',
                category: 'Object',
                color: '#e67e22',
                description: 'Set the color and text of the 3D object.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Target', type: 'object', description: '3D Text object to update. Uses Self when empty.' },
                    { id: 'text', label: 'Text', type: 'string', inline: true, defaultValue: '', description: 'New text displayed by the 3D Text object.' },
                    { id: 'setColor', label: 'Set Color', type: 'toggle', inline: true, defaultValue: false, rerenderOnChange: true, description: 'Enable to also change the 3D text color.' },
                    { id: 'color', label: 'Color', type: 'vec3', fieldType: 'color', inline: true, defaultValue: { x: 1, y: 1, z: 1 }, visibleFor: { field: 'setColor', values: [true, 'true'] }, description: 'Pick the new text color when Set Color is enabled.' }
                ],
                outputs: [
                    { id: 'execOut', label: 'Out', type: 'exec' },
                    { id: 'text', label: 'Text', type: 'string' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-get-owner': {
                type: 'EDGE-get-owner',
                title: 'GET OWNER',
                category: 'Object',
                color: '#e67e22',
                outputs: [
                    { id: 'owner', label: 'Owner', type: 'object' }
                ]
            },
            'EDGE-get-bone': {
                type: 'EDGE-get-bone',
                title: 'GET BONE',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'target', label: 'Object', type: 'object', description: 'Object that owns the skeleton. Uses the logic owner when empty.' },
                    { id: 'boneName', label: 'Bone', type: 'string', inline: true, placeholder: 'Head' }
                ],
                outputs: [
                    { id: 'output', label: 'Bone', type: 'object' }
                ]
            },
            'EDGE-is-valid': {
                type: 'EDGE-is-valid',
                title: 'IS VALID',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'target', label: 'Object', type: 'object', description: 'Returns true when the object still exists in the current runtime scene.' }
                ],
                outputs: [
                    { id: 'output', label: 'Valid', type: 'boolean' }
                ]
            },
            'EDGE-check-tag': {
                type: 'EDGE-check-tag',
                title: 'CHECK TAG',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'target', label: 'Object', type: 'object', description: 'Object to test. Uses the logic owner when empty.' },
                    { id: 'tag', label: 'Tag', type: 'string', inline: true, placeholder: 'Enemy' }
                ],
                outputs: [
                    { id: 'output', label: 'Has Tag', type: 'boolean' },
                    { id: 'object', label: 'Object', type: 'object' }
                ]
            },
            'EDGE-get-name': {
                type: 'EDGE-get-name',
                title: 'GET NAME',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'target', label: 'Object', type: 'object', description: 'Object whose name will be returned. Uses the logic owner when empty.' }
                ],
                outputs: [
                    { id: 'output', label: 'Name', type: 'string' }
                ]
            },
            'EDGE-get-visibility': {
                type: 'EDGE-get-visibility',
                title: 'GET VISIBILITY',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'target', label: 'Object', type: 'object', description: 'Object whose visibility will be returned. Uses the logic owner when empty.' }
                ],
                outputs: [
                    { id: 'output', label: 'Visible', type: 'boolean' }
                ]
            },
            'EDGE-get-child': {
                type: 'EDGE-get-child',
                title: 'GET CHILD',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'target', label: 'Object', type: 'object', description: 'Object whose first child will be returned. Uses the logic owner when empty.' }
                ],
                outputs: [
                    { id: 'output', label: 'Child', type: 'object' }
                ]
            },
            'EDGE-get-child-at': {
                type: 'EDGE-get-child-at',
                title: 'GET CHILD BY INDEX',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'target', label: 'Object', type: 'object', description: 'Object whose child at the given index will be returned. Uses the logic owner when empty.' },
                    { id: 'index', label: 'Index', type: 'int', inline: true, defaultValue: 0, min: 0, step: 1 }
                ],
                outputs: [
                    { id: 'output', label: 'Child', type: 'object' }
                ]
            },
            'EDGE-get-child-count': {
                type: 'EDGE-get-child-count',
                title: 'GET CHILD COUNT',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'target', label: 'Object', type: 'object', description: 'Object whose direct children will be counted. Uses the logic owner when empty.' }
                ],
                outputs: [
                    { id: 'output', label: 'Count', type: 'int' }
                ]
            },
            'EDGE-get-child-list': {
                type: 'EDGE-get-child-list',
                title: 'GET CHILD LIST',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'target', label: 'Object', type: 'object', description: 'Object whose children will be returned. Uses the logic owner when empty.' }
                ],
                outputs: [
                    { id: 'output', label: 'Children', type: 'object' }
                ]
            },
            'EDGE-get-distance': {
                type: 'EDGE-get-distance',
                title: 'GET DISTANCE',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'a', label: 'A', type: 'object', description: 'First object. Uses the logic owner when empty.' },
                    { id: 'b', label: 'B', type: 'object', description: 'Second object. Uses the logic owner when empty.' },
                    { id: 'is2D', label: '2D', type: 'toggle', inline: true, defaultValue: false, description: 'Ignore height and measure only the horizontal distance between the objects.' }
                ],
                outputs: [
                    { id: 'output', label: 'Distance', type: 'float' }
                ]
            },
            'EDGE-get-angle-by': {
                type: 'EDGE-get-angle-by',
                title: 'GET ANGLE BY',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'reference', label: 'Reference', type: 'object', description: 'Reference object that defines the forward/right basis, like Relative By in Character Controller.' },
                    { id: 'target', label: 'Compare', type: 'object', description: 'Object whose angle will be measured relative to the reference.' },
                    { id: 'front', label: 'Front', type: 'select', inline: true, options: ['+X Axis', '-X Axis', '+Y Axis', '-Y Axis', '+Z Axis', '-Z Axis'], defaultValue: '-Z Axis' },
                    { id: 'up', label: 'Up', type: 'select', inline: true, options: ['+X Axis', '-X Axis', '+Y Axis', '-Y Axis', '+Z Axis', '-Z Axis'], defaultValue: '+Y Axis' }
                ],
                outputs: [
                    { id: 'output', label: 'Angle', type: 'float', description: 'Relative horizontal angle in degrees from 0 to 360.' }
                ]
            },
            'EDGE-replace-mesh': {
                type: 'EDGE-replace-mesh',
                title: 'REPLACE MESH',
                category: 'Object',
                color: '#e67e22',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Object', type: 'object', description: 'Scene object that receives the replacement (target .model is read from object meshPath)' },
                    { id: 'targetMesh', label: 'Mesh', type: 'string', inline: true, placeholder: 'TargetMeshName' },
                    { id: 'srcModel', label: 'Src .model', type: 'model', inline: true, placeholder: 'Select .model...' },
                    { id: 'srcMesh', label: 'Src Mesh', type: 'string', inline: true, placeholder: 'SourceMeshName' }
                ],
                outputs: [
                    { id: 'execOut', label: 'Out', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' },
                    { id: 'output', label: 'Mesh', type: 'object' }
                ]
            },
            'EDGE-is-ground': {
                type: 'EDGE-is-ground',
                title: 'IS GROUND',
                category: 'Character',
                color: DEFAULT_LOGIC_NODE_BLUE,
                inputs: [
                    { id: 'target', label: 'Object', type: 'object', description: 'The object to check if grounded' },
                    { id: 'distance', label: 'Distance', type: 'float', inline: true, defaultValue: 0.1, min: 0, step: 0.01, description: 'Extra downward check distance from collider base' }
                ],
                outputs: [
                    { id: 'output', label: 'Grounded', type: 'boolean' }
                ]
            },
            'EDGE-is-moving': {
                type: 'EDGE-is-moving',
                title: 'IS MOVING',
                category: 'Character',
                color: DEFAULT_LOGIC_NODE_BLUE,
                inputs: [
                    { id: 'target', label: 'Object', type: 'object', description: 'Object to check movement state.' }
                ],
                outputs: [
                    { id: 'output', label: 'Moving', type: 'boolean' }
                ]
            },
            'EDGE-raycast': {
                type: 'EDGE-raycast',
                title: 'RAYCAST',
                category: 'Scene',
                color: '#e67e22',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Origin', type: 'object', description: 'The object where the search starts' },
                    { id: 'direction', label: 'Direction', type: 'vec3', inline: true, defaultValue: { x: 0, y: 0, z: 1 }, description: 'The local direction of the search' },
                    { id: 'distance', label: 'Distance', type: 'float', inline: true, defaultValue: 10.0, description: 'How far the search reaches' },
                    { id: 'tag', label: 'Filter Tag', type: 'string', inline: true, description: 'Only hit objects with this tag' },
                    { id: 'shape', label: 'Shape', type: 'select', inline: true, options: ['Line', 'Cone', 'Disk'], defaultValue: 'Line', description: 'Volume type: Ray, 3D Cone, or 2D Radar' },
                    { id: 'angle', label: 'Angle', type: 'float', inline: true, defaultValue: 45.0, min: 0, max: 180, description: 'Half-angle for Cone/Disk search (0-180)' },
                    { id: 'showDebug', label: 'Show Debug', type: 'toggle', inline: true, defaultValue: false, description: 'Visualize the search area in the viewport' },
                    { id: 'xRay', label: 'X Ray', type: 'toggle', inline: true, defaultValue: false, description: 'Continue search after first hit (returns all)' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'hit', label: 'Hit', type: 'boolean', description: 'True if something was detected' },
                    { id: 'hitObject', label: 'Hit Object', type: 'object', description: 'The first object detected' },
                    { id: 'hitPoint', label: 'Hit Point', type: 'vec3', description: 'World position of the detection' }
                ]
            },
            'EDGE-motion-sensor': {
                type: 'EDGE-motion-sensor',
                title: 'MOTION SENSOR',
                category: 'Scene',
                color: DEFAULT_LOGIC_NODE_BLUE,
                warning: 'Returns true if it is moving in one or more directions.',
                inputs: [
                    { id: 'target', label: 'Object', type: 'object' },
                    { id: 'dirAny', label: 'Any', type: 'toggle', inline: true, defaultValue: true },
                    { id: 'dirPosX', label: '+X', type: 'toggle', inline: true, defaultValue: false },
                    { id: 'dirNegX', label: '-X', type: 'toggle', inline: true, defaultValue: false },
                    { id: 'dirPosY', label: '+Y', type: 'toggle', inline: true, defaultValue: false },
                    { id: 'dirNegY', label: '-Y', type: 'toggle', inline: true, defaultValue: false },
                    { id: 'dirPosZ', label: '+Z', type: 'toggle', inline: true, defaultValue: false },
                    { id: 'dirNegZ', label: '-Z', type: 'toggle', inline: true, defaultValue: false },
                    { id: 'threshold', label: 'Threshold', type: 'float', inline: true, defaultValue: 0.1, min: 0 }
                ],
                outputs: [
                    { id: 'moving', label: 'Moving', type: 'boolean' }
                ]
            },
            'EDGE-print': {
                type: 'EDGE-print',
                title: 'PRINT',
                category: 'Utils',
                color: '#95a5a6',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'value', label: 'Message', type: 'any', inline: true, defaultValue: '', description: 'The data to log to the debug console' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'output', label: 'Value', type: 'object' }
                ]
            },
            'EDGE-type': {
                type: 'EDGE-type',
                title: 'TYPE',
                category: 'Utils',
                color: '#95a5a6',
                inputs: [
                    { id: 'value', label: 'Value', type: 'any', inline: true, description: 'Value to inspect' }
                ],
                outputs: [
                    { id: 'output', label: 'Type', type: 'string' }
                ]
            },
            'EDGE-to-float': {
                type: 'EDGE-to-float',
                title: 'TO FLOAT',
                category: 'Utils',
                color: '#95a5a6',
                inputs: [
                    { id: 'value', label: 'Value', type: 'any', inline: true, defaultValue: 0 }
                ],
                outputs: [
                    { id: 'output', label: 'Value', type: 'float' }
                ]
            },
            'EDGE-to-int': {
                type: 'EDGE-to-int',
                title: 'TO INT',
                category: 'Utils',
                color: '#95a5a6',
                inputs: [
                    { id: 'value', label: 'Value', type: 'any', inline: true, defaultValue: 0 }
                ],
                outputs: [
                    { id: 'output', label: 'Value', type: 'int' }
                ]
            },
            'EDGE-to-string': {
                type: 'EDGE-to-string',
                title: 'TO STRING',
                category: 'Utils',
                color: '#95a5a6',
                inputs: [
                    { id: 'value', label: 'Value', type: 'any', inline: true, defaultValue: '' }
                ],
                outputs: [
                    { id: 'output', label: 'Value', type: 'string' }
                ]
            },
            'EDGE-concat-text': {
                type: 'EDGE-concat-text',
                title: 'CONCAT TEXT',
                category: 'Utils',
                color: '#95a5a6',
                dynamic: true,
                dynamicPort: { side: 'input', type: 'any', label: '', inline: true, defaultValue: '' },
                description: 'Combines all connected inputs into one text value, in order. Useful for labels like "HP: " + current + "/" + max, item counts, widget IDs, and any UI text built from multiple values.',
                outputs: [
                    { id: 'output', label: 'Text', type: 'string' }
                ]
            },
            'EDGE-const-float': {
                type: 'EDGE-const-float',
                title: 'FLOAT',
                category: 'Utils',
                color: '#95a5a6',
                inputs: [
                    { id: 'value', label: 'Value', type: 'float', inline: true, defaultValue: 0 }
                ],
                outputs: [
                    { id: 'output', label: 'Value', type: 'float' }
                ]
            },
            'EDGE-const-int': {
                type: 'EDGE-const-int',
                title: 'INT',
                category: 'Utils',
                color: '#95a5a6',
                inputs: [
                    { id: 'value', label: 'Value', type: 'int', inline: true, defaultValue: 0 }
                ],
                outputs: [
                    { id: 'output', label: 'Value', type: 'int' }
                ]
            },
            'EDGE-const-string': {
                type: 'EDGE-const-string',
                title: 'STRING',
                category: 'Utils',
                color: '#95a5a6',
                inputs: [
                    { id: 'value', label: 'Value', type: 'string', inline: true, defaultValue: '' }
                ],
                outputs: [
                    { id: 'output', label: 'Value', type: 'string' }
                ]
            },
            'EDGE-const-boolean': {
                type: 'EDGE-const-boolean',
                title: 'BOOLEAN',
                category: 'Utils',
                color: '#95a5a6',
                inputs: [
                    { id: 'value', label: 'Value', type: 'boolean', inline: true, defaultValue: false }
                ],
                outputs: [
                    { id: 'output', label: 'Value', type: 'boolean' }
                ]
            },
            'EDGE-const-vector3': {
                type: 'EDGE-const-vector3',
                title: 'VECTOR3',
                category: 'Utils',
                color: '#95a5a6',
                inputs: [
                    { id: 'value', label: 'Value', type: 'vec3', inline: true, defaultValue: { x: 0, y: 0, z: 0 } }
                ],
                outputs: [
                    { id: 'output', label: 'Value', type: 'vec3' }
                ]
            },
            'EDGE-const-vector2': {
                type: 'EDGE-const-vector2',
                title: 'VECTOR2',
                category: 'Utils',
                color: '#95a5a6',
                inputs: [
                    { id: 'value', label: 'Value', type: 'vec2', inline: true, defaultValue: { x: 0, y: 0 } }
                ],
                outputs: [
                    { id: 'output', label: 'Value', type: 'vec2' }
                ]
            },
            'EDGE-frame': {
                type: 'EDGE-frame',
                title: 'CONTAINER',
                category: 'Utils',
                color: '#95a5a6',
                description: 'Visual container used to organize logic nodes. Drag nodes into it or press Ctrl+G with nodes selected.',
                inputs: [],
                outputs: []
            },
            'EDGE-reroute': {
                type: 'EDGE-reroute',
                title: 'REROUTE',
                category: 'Utils',
                color: '#95a5a6',
                inputs: [
                    { id: 'in', label: '', type: 'any' }
                ],
                outputs: [
                    { id: 'out', label: '', type: 'any' }
                ]
            },
            'EDGE-key': {
                type: 'EDGE-key',
                title: 'GET INPUT',
                category: 'Input',
                color: '#e67e22',
                inputs: [
                    { id: 'state', label: 'State', type: 'select', inline: true, options: ['pressed', 'hold', 'released', 'Axis', 'Axis2'] },
                    { id: 'keyName', label: 'Mapping', type: 'string', inline: true },
                    {
                        id: 'any',
                        label: 'Any',
                        type: 'toggle',
                        inline: true,
                        defaultValue: false,
                        rerenderOnChange: true,
                        visibleFor: { field: 'state', values: ['pressed', 'hold', 'released'] },
                        description: 'If true, reacts to any input.'
                    },
                    { id: 'level', label: 'Level', type: 'toggle', inline: true, defaultValue: false, description: 'Level detector, trigger of new states(only applicable upon logic state transition).' }
                ],
                outputs: [
                    { id: 'output', label: 'Value', type: 'object' }
                ]
            },
            'EDGE-on-input': {
                type: 'EDGE-on-input',
                title: 'ON INPUT',
                category: 'Events',
                color: '#e67e22',
                inputs: [
                    { id: 'state', label: 'State', type: 'select', inline: true, options: ['pressed', 'hold', 'released', 'Axis'] },
                    { id: 'keyName', label: 'Mapping', type: 'string', inline: true },
                    {
                        id: 'any',
                        label: 'Any',
                        type: 'toggle',
                        inline: true,
                        defaultValue: false,
                        rerenderOnChange: true,
                        visibleFor: { field: 'state', values: ['pressed', 'hold', 'released'] },
                        description: 'If true, reacts to any input.'
                    },
                    { id: 'level', label: 'Level', type: 'toggle', inline: true, defaultValue: false, description: 'Level detector, trigger of new states(only applicable upon logic state transition).' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'output', label: 'Value', type: 'object' }
                ]
            },
            'EDGE-mouse': {
                type: 'EDGE-mouse',
                title: 'MOUSE',
                category: 'Events',
                color: '#e67e22',
                inputs: [
                    {
                        id: 'sensor',
                        label: 'Sensor',
                        type: 'select',
                        inline: true,
                        rerenderOnChange: true,
                        options: ['Left Click', 'Right Click', 'Middle Button Click', 'Wheel Up', 'Wheel Down', 'Mouse Movement'],
                        defaultValue: 'Left Click'
                    },
                    {
                        id: 'buttonState',
                        label: 'State',
                        type: 'select',
                        inline: true,
                        options: ['Pressed', 'Hold', 'Released'],
                        defaultValue: 'Pressed',
                        visibleFor: {
                            field: 'sensor',
                            values: ['Left Click', 'Right Click', 'Middle Button Click']
                        },
                        description: 'Pressed and Released fire once. Hold fires every frame while the button remains down.'
                    },
                    {
                        id: 'filterType',
                        label: 'Filter',
                        type: 'select',
                        inline: true,
                        rerenderOnChange: true,
                        options: ['Any', 'Name', 'Tag'],
                        defaultValue: 'Any',
                        visibleFor: {
                            field: 'sensor',
                            values: ['Left Click', 'Right Click', 'Middle Button Click']
                        }
                    },
                    {
                        id: 'filterValue',
                        label: 'Value',
                        type: 'string',
                        inline: true,
                        visibleFor: {
                            field: 'filterType',
                            values: ['Name', 'Tag']
                        }
                    }
                ],
                outputs: [
                    {
                        id: 'execOut',
                        label: '',
                        type: 'exec',
                        visibleFor: {
                            field: 'sensor',
                            values: ['Left Click', 'Right Click', 'Middle Button Click', 'Wheel Up', 'Wheel Down', 'Mouse Movement']
                        }
                    },
                    {
                        id: 'object',
                        label: 'Object',
                        type: 'object',
                        visibleFor: {
                            field: 'sensor',
                            values: ['Left Click', 'Right Click', 'Middle Button Click']
                        }
                    },
                    {
                        id: 'point',
                        label: 'Point',
                        type: 'vec3',
                        visibleFor: {
                            field: 'sensor',
                            values: ['Left Click', 'Right Click', 'Middle Button Click']
                        }
                    },
                    {
                        id: 'normal',
                        label: 'Normal',
                        type: 'vec3',
                        visibleFor: {
                            field: 'sensor',
                            values: ['Left Click', 'Right Click', 'Middle Button Click']
                        }
                    },
                    {
                        id: 'distance',
                        label: 'Distance',
                        type: 'float',
                        visibleFor: {
                            field: 'sensor',
                            values: ['Left Click', 'Right Click', 'Middle Button Click']
                        }
                    },
                    {
                        id: 'value',
                        label: 'Value',
                        type: 'float',
                        visibleFor: {
                            field: 'sensor',
                            values: ['Wheel Up', 'Wheel Down']
                        }
                    },
                    {
                        id: 'x',
                        label: 'X',
                        type: 'float',
                        visibleFor: {
                            field: 'sensor',
                            values: ['Mouse Movement']
                        }
                    },
                    {
                        id: 'y',
                        label: 'Y',
                        type: 'float',
                        visibleFor: {
                            field: 'sensor',
                            values: ['Mouse Movement']
                        }
                    },
                    {
                        id: 'any',
                        label: 'Any',
                        type: 'boolean',
                        visibleFor: {
                            field: 'sensor',
                            values: ['Mouse Movement']
                        }
                    }
                ]
            },
            'EDGE-mouse-look': {
                type: 'EDGE-mouse-look',
                title: 'MOUSE LOOK',
                category: 'Input',
                color: '#e67e22',
                warning: 'Pivot only: yaw + pitch on Pivot. Pivot + Camera: yaw on Pivot, pitch on Camera.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Pivot', type: 'object', description: 'Object that receives yaw. If no Camera is connected, it also receives pitch.' },
                    { id: 'camera', label: 'Camera', type: 'object', description: 'Optional camera that receives pitch. Leave empty to rotate only the Pivot.' },
                    { id: 'axisX', label: 'Axis X', type: 'object', inline: true, inputMappingPicker: true, inputMappingKind: 'Axis', description: 'Input axis name or float link for horizontal look.' },
                    { id: 'axisY', label: 'Axis Y', type: 'object', inline: true, inputMappingPicker: true, inputMappingKind: 'Axis', description: 'Input axis name or float link for vertical look.' },
                    { id: 'mouseEnabled', label: 'Mouse', type: 'toggle', inline: true, defaultValue: true, description: 'Adds raw mouse movement to the look input.' },
                    { id: 'requireLock', label: 'Require Lock', type: 'toggle', inline: true, defaultValue: true, description: 'Only reads mouse movement while the pointer is locked to the game canvas.' },
                    { id: 'stickEnabled', label: 'Stick', type: 'toggle', inline: true, defaultValue: true, description: 'Uses Look X/Y as analog/controller input.' },
                    { id: 'mouseSensitivity', label: 'Mouse Sens', type: 'float', inline: true, defaultValue: 0.002, description: 'Radians added per pixel of mouse movement.' },
                    { id: 'stickSensitivity', label: 'Stick Sens', type: 'float', inline: true, defaultValue: 3.0, description: 'Radians per second added from Look X/Y.' },
                    { id: 'deadzone', label: 'Deadzone', type: 'float', inline: true, defaultValue: 0.05, description: 'Analog deadzone for Look X/Y, remapped smoothly after the threshold.' },
                    { id: 'invertX', label: 'Invert X', type: 'toggle', inline: true, defaultValue: false, description: 'Flips horizontal look direction.' },
                    { id: 'invertY', label: 'Invert Y', type: 'toggle', inline: true, defaultValue: false, description: 'Flips vertical look direction.' },
                    { id: 'minPitch', label: 'Min Pitch', type: 'float', inline: true, defaultValue: -1.2, description: 'Minimum vertical angle in radians.' },
                    { id: 'maxPitch', label: 'Max Pitch', type: 'float', inline: true, defaultValue: 1.2, description: 'Maximum vertical angle in radians.' },
                    { id: 'reset', label: 'Reset', type: 'boolean', inline: true, defaultValue: false, description: 'Reinitializes yaw and pitch from the current target/camera rotation.' },
                    { id: 'colTag', label: 'Col. Tag', type: 'string', inline: true, tagPicker: true, defaultValue: '', description: 'Collision tag for camera anti-clipping, usually walls or level geometry.' },
                    { id: 'collisionDistance', label: 'Col. Distance', type: 'float', inline: true, defaultValue: 0.3, description: 'Clearance kept between the camera and collision geometry. Smaller values allow the camera closer to surfaces.' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'yaw', label: 'Yaw', type: 'float' },
                    { id: 'pitch', label: 'Pitch', type: 'float' },
                    { id: 'deltaX', label: 'Delta X', type: 'float' },
                    { id: 'deltaY', label: 'Delta Y', type: 'float' },
                    { id: 'active', label: 'Active', type: 'boolean' }
                ]
            },
            'EDGE-mouse-over': {
                type: 'EDGE-mouse-over',
                title: 'MOUSE OVER',
                category: 'Input',
                color: '#e67e22',
                inputs: [
                    {
                        id: 'filterType',
                        label: 'Filter',
                        type: 'select',
                        inline: true,
                        rerenderOnChange: true,
                        options: ['Any', 'Name', 'Tag'],
                        defaultValue: 'Any'
                    },
                    {
                        id: 'filterValue',
                        label: 'Value',
                        type: 'string',
                        inline: true,
                        visibleFor: {
                            field: 'filterType',
                            values: ['Name', 'Tag']
                        }
                    }
                ],
                outputs: [
                    { id: 'output', label: 'Output', type: 'boolean' },
                    { id: 'object', label: 'Object', type: 'object' },
                    { id: 'point', label: 'Point', type: 'vec3' },
                    { id: 'normal', label: 'Normal', type: 'vec3' },
                    { id: 'distance', label: 'Distance', type: 'float' }
                ]
            },
            'EDGE-get-screen-position': {
                type: 'EDGE-get-screen-position',
                title: 'GET SCREEN POSITION',
                category: 'Scene',
                color: '#16a085',
                inputs: [
                    { id: 'target', label: 'Object', type: 'object' }
                ],
                outputs: [
                    { id: 'x', label: 'X', type: 'float' },
                    { id: 'y', label: 'Y', type: 'float' }
                ]
            },
            'EDGE-get-normalized-screen-position': {
                type: 'EDGE-get-normalized-screen-position',
                title: 'GET NORMALIZED SCREEN POSITION',
                category: 'Scene',
                color: '#16a085',
                width: 260,
                inputs: [
                    { id: 'target', label: 'Object', type: 'object' }
                ],
                outputs: [
                    { id: 'x', label: 'X', type: 'float' },
                    { id: 'y', label: 'Y', type: 'float' }
                ]
            },
            'EDGE-set-normalized-screen-position': {
                type: 'EDGE-set-normalized-screen-position',
                title: 'SET NORMALIZED SCREEN POSITION',
                category: 'Scene',
                color: '#16a085',
                width: 260,
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Object', type: 'object' },
                    { id: 'x', label: 'X', type: 'float', inline: true, defaultValue: 0.5 },
                    { id: 'y', label: 'Y', type: 'float', inline: true, defaultValue: 0.5 }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-send-message': {
                type: 'EDGE-send-message',
                title: 'SEND MESSAGE',
                category: 'Game',
                color: '#9b59b6',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    {
                        id: 'targetMode',
                        label: 'Target',
                        type: 'select',
                        inline: true,
                        options: ['Specific Object', 'All Objects'],
                        defaultValue: 'Specific Object',
                        rerenderOnChange: true
                    },
                    {
                        id: 'target',
                        label: 'Object',
                        type: 'object',
                        visibleFor: { field: 'targetMode', values: ['Specific Object'] }
                    },
                    { id: 'messageName', label: 'Message', type: 'string', inline: true, defaultValue: '' },
                    { id: 'content', label: 'Content', type: 'any', inline: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-send-widget-message': {
                type: 'EDGE-send-widget-message',
                title: 'SEND WIDGET MESSAGE',
                category: 'GUI',
                color: '#d97706',
                description: 'Sends a message directly to widget logic by widget ID, name, or logic name.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widgetId', label: 'Widget ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'messageName', label: 'Message', type: 'string', inline: true, defaultValue: '' },
                    { id: 'content', label: 'Content', type: 'any', inline: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' },
                    { id: 'count', label: 'Count', type: 'int' }
                ]
            },
            'EDGE-receive-message': {
                type: 'EDGE-receive-message',
                title: 'RECEIVE MESSAGE',
                category: 'Events',
                color: '#9b59b6',
                description: 'Receives a named message. The filter accepts any data type and converts it to text automatically; leave it empty to receive every message.',
                inputs: [
                    {
                        id: 'messageFilter',
                        label: 'Message',
                        type: 'any',
                        inline: true,
                        placeholder: 'Leave empty for any',
                        description: 'Message filter. Accepts any value and converts it to text automatically.'
                    }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'content', label: 'Content', type: 'any' },
                    { id: 'sender', label: 'Sender', type: 'object' },
                    { id: 'messageName', label: 'Message', type: 'string', description: 'Name of the received message, converted to text.' }
                ]
            },
            'EDGE-on-variable-changed': {
                type: 'EDGE-on-variable-changed',
                title: 'ON VARIABLE CHANGED',
                category: 'Events',
                color: '#e74c3c',
                description: 'Runs when the selected object or global variable changes. Also detects array and dictionary edits made through logic nodes.',
                inputs: [
                    {
                        id: 'scope',
                        label: 'Scope',
                        type: 'select',
                        inline: true,
                        options: ['Object', 'Global'],
                        defaultValue: 'Object',
                        rerenderOnChange: true,
                        description: 'Choose Object for a variable on this object or a connected target, or Global for project variables.'
                    },
                    {
                        id: 'target',
                        label: 'Object',
                        type: 'object',
                        visibleFor: { field: 'scope', values: ['Object'] },
                        description: 'Object that owns the watched variable. Leave empty to watch Self.'
                    },
                    {
                        id: 'varName',
                        label: 'Name',
                        type: 'string',
                        inline: true,
                        description: 'Variable to watch. The picker follows the selected scope.'
                    }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'value', label: 'Value', type: 'object' },
                    { id: 'previousValue', label: 'Previous', type: 'object' },
                    { id: 'variableName', label: 'Name', type: 'string' },
                    { id: 'target', label: 'Target', type: 'object' },
                    { id: 'changeType', label: 'Type', type: 'string' },
                    { id: 'index', label: 'Index', type: 'int' },
                    { id: 'key', label: 'Key', type: 'string' },
                    { id: 'path', label: 'Path', type: 'object' }
                ]
            },
            'EDGE-on-screen': {
                type: 'EDGE-on-screen',
                title: 'ON SCREEN',
                category: 'Scene',
                color: '#16a085',
                inputs: [
                    { id: 'target', label: 'Object', type: 'object' },
                    {
                        id: 'checkType',
                        label: 'Check',
                        type: 'select',
                        inline: true,
                        options: ['Point/Axis', 'Mesh'],
                        defaultValue: 'Point/Axis'
                    },
                    {
                        id: 'mode',
                        label: 'Mode',
                        type: 'select',
                        inline: true,
                        options: ['X-ray', 'Visible Only'],
                        defaultValue: 'Visible Only'
                    }
                ],
                outputs: [
                    { id: 'output', label: 'Visible', type: 'boolean' }
                ]
            },
            'EDGE-branch': {
                type: 'EDGE-branch',
                title: 'BRANCH',
                description: 'Routes execution to True or False based on a boolean condition.',
                category: 'Flow',
                color: '#444',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'condition', label: 'Condition', type: 'boolean' }
                ],
                outputs: [
                    { id: 'true', label: 'True', type: 'exec' },
                    { id: 'false', label: 'False', type: 'exec' }
                ]
            },
            'EDGE-do-once': {
                type: 'EDGE-do-once',
                title: 'DO ONCE',
                description: 'Lets one pulse pass per continuous pulse sequence, then rearms after the input stops.',
                category: 'Flow',
                color: '#27ae60',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'reset', label: 'Reset', type: 'exec' },
                    { id: 'startClosed', label: 'Start Closed', type: 'toggle', inline: true, defaultValue: false }
                ],
                outputs: [
                    { id: 'execOut', label: 'Out', type: 'exec' }
                ]
            },
            'EDGE-gate': {
                type: 'EDGE-gate',
                title: 'GATE',
                description: 'Opens, closes, or toggles a flow gate; Enter only passes while open.',
                category: 'Flow',
                color: '#27ae60',
                inputs: [
                    { id: 'enter', label: 'Enter', type: 'exec' },
                    { id: 'open', label: 'Open', type: 'exec' },
                    { id: 'close', label: 'Close', type: 'exec' },
                    { id: 'toggle', label: 'Toggle', type: 'exec' },
                    { id: 'startClosed', label: 'Start Closed', type: 'toggle', inline: true, defaultValue: false }
                ],
                outputs: [
                    { id: 'exit', label: 'Exit', type: 'exec' }
                ]
            },
            'EDGE-time-gate': {
                type: 'EDGE-time-gate',
                title: 'TIME GATE',
                category: 'Flow',
                color: '#27ae60',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'start', label: 'Start (ms)', type: 'float', inline: true, defaultValue: 0.0, min: 0, step: 1, description: 'Time window start in milliseconds.' },
                    { id: 'end', label: 'End (ms)', type: 'float', inline: true, defaultValue: 1000.0, min: 0, step: 1, description: 'Time window end in milliseconds.' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'output', label: 'Out', type: 'boolean' }
                ]
            },
            'EDGE-new-var': {
                type: 'EDGE-new-var',
                title: 'NEW VAR',
                category: 'Variables',
                color: '#27ae60',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Object', type: 'object', description: 'Target object. Leave empty to use the logic owner.' },
                    { id: 'varName', label: 'Name', type: 'string', inline: true, defaultValue: 'newVar' },
                    {
                        id: 'varType',
                        label: 'Type',
                        type: 'select',
                        inline: true,
                        options: [...LOGIC_VARIABLE_TYPES],
                        defaultValue: 'Float',
                        rerenderOnChange: true
                    },
                    { id: 'value', label: 'Value', type: 'any', inline: true, defaultValue: 0, description: 'Initial value used when creating the variable.' },
                    { id: 'saveEnabled', label: 'Save/Load', type: 'toggle', inline: true, defaultValue: false, description: 'Include this variable in Save Game / Load Game.' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'created', label: 'Created', type: 'boolean' },
                    { id: 'result', label: 'Value', type: 'object' }
                ]
            },
            'EDGE-flip-flop': {
                type: 'EDGE-flip-flop',
                title: 'FLIP FLOP',
                description: 'Alternates each pulse between A and B outputs.',
                category: 'Flow',
                color: '#27ae60',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'reset', label: 'Reset', type: 'exec' },
                    { id: 'startWithB', label: 'Start With B', type: 'toggle', inline: true, defaultValue: false }
                ],
                outputs: [
                    { id: 'a', label: 'A', type: 'exec' },
                    { id: 'b', label: 'B', type: 'exec' },
                    { id: 'isA', label: 'Is A', type: 'boolean' }
                ]
            },
            'EDGE-for-each': {
                type: 'EDGE-for-each',
                title: 'FOR EACH',
                category: 'Array',
                description: 'Iterates through each array item and exposes the current item/index.',
                color: '#444',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'list', label: 'List', type: 'object' },
                    { id: 'useRange', label: 'Use Range', type: 'toggle', inline: true, defaultValue: false },
                    { id: 'start', label: 'Start', type: 'int', inline: true, defaultValue: 0 },
                    { id: 'end', label: 'End', type: 'int', inline: true, defaultValue: 0 },
                    { id: 'step', label: 'Step', type: 'int', inline: true, defaultValue: 1 }
                ],
                outputs: [
                    { id: 'loop', label: 'Loop', type: 'exec' },
                    { id: 'execOut', label: 'Out', type: 'exec' },
                    { id: 'item', label: 'Item', type: 'object' },
                    { id: 'index', label: 'Index', type: 'int' }
                ]
            },
            'EDGE-array-length': {
                type: 'EDGE-array-length',
                title: 'ARRAY LENGTH',
                category: 'Array',
                description: 'Returns the total number of items in an array.',
                color: '#16a085',
                inputs: [
                    { id: 'array', label: 'Array', type: 'object' }
                ],
                outputs: [
                    { id: 'output', label: 'Length', type: 'int' }
                ]
            },
            'EDGE-array-get': {
                type: 'EDGE-array-get',
                title: 'GET ARRAY ITEM',
                category: 'Array',
                description: 'Reads an item from the array by index.',
                color: '#16a085',
                inputs: [
                    { id: 'array', label: 'Array', type: 'object' },
                    { id: 'index', label: 'Index', type: 'int', inline: true, defaultValue: 0, step: 1 }
                ],
                outputs: [
                    { id: 'output', label: 'Item', type: 'object' }
                ]
            },
            'EDGE-array-get-safe': {
                type: 'EDGE-array-get-safe',
                title: 'GET ARRAY ITEM IF EXISTS',
                category: 'Array',
                description: 'Reads an array item and tells if the index exists.',
                color: '#16a085',
                inputs: [
                    { id: 'array', label: 'Array', type: 'object' },
                    { id: 'index', label: 'Index', type: 'int', inline: true, defaultValue: 0, step: 1 }
                ],
                outputs: [
                    { id: 'output', label: 'Item', type: 'object' },
                    { id: 'item', label: 'Item', type: 'object' },
                    { id: 'index', label: 'Index', type: 'int' },
                    { id: 'found', label: 'Found', type: 'boolean' }
                ]
            },
            'EDGE-array-set': {
                type: 'EDGE-array-set',
                title: 'ARRAY SET',
                category: 'Array',
                description: 'Writes a value to a specific index in the array.',
                color: '#16a085',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'array', label: 'Array', type: 'object' },
                    { id: 'index', label: 'Index', type: 'int', inline: true, defaultValue: 0, step: 1 },
                    { id: 'value', label: 'Value', type: 'object', inline: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'arrayOut', label: 'Array', type: 'object' }
                ]
            },
            'EDGE-array-push': {
                type: 'EDGE-array-push',
                title: 'ARRAY PUSH',
                category: 'Array',
                description: 'Adds a value to the end of the array.',
                color: '#16a085',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'array', label: 'Array', type: 'object' },
                    { id: 'value', label: 'Value', type: 'object', inline: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'arrayOut', label: 'Array', type: 'object' },
                    { id: 'length', label: 'Length', type: 'int' }
                ]
            },
            'EDGE-array-pop': {
                type: 'EDGE-array-pop',
                title: 'ARRAY POP',
                category: 'Array',
                description: 'Removes and returns the last item of the array.',
                color: '#16a085',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'array', label: 'Array', type: 'object' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'arrayOut', label: 'Array', type: 'object' },
                    { id: 'item', label: 'Item', type: 'object' },
                    { id: 'length', label: 'Length', type: 'int' }
                ]
            },
            'EDGE-array-insert': {
                type: 'EDGE-array-insert',
                title: 'ARRAY INSERT',
                category: 'Array',
                description: 'Inserts a value at the given index.',
                color: '#16a085',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'array', label: 'Array', type: 'object' },
                    { id: 'index', label: 'Index', type: 'int', inline: true, defaultValue: 0, step: 1 },
                    { id: 'value', label: 'Value', type: 'object', inline: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'arrayOut', label: 'Array', type: 'object' },
                    { id: 'length', label: 'Length', type: 'int' }
                ]
            },
            'EDGE-array-upsert-by-key': {
                type: 'EDGE-array-upsert-by-key',
                title: 'ADD OR UPDATE ARRAY ITEM',
                category: 'Array',
                description: 'Finds an item by field; updates it or adds a new item.',
                color: '#16a085',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'array', label: 'Array', type: 'object' },
                    { id: 'key', label: 'Match Field', type: 'string', inline: true, defaultValue: 'id' },
                    { id: 'value', label: 'Match Value', type: 'object', inline: true },
                    { id: 'item', label: 'Item Data', type: 'object', inline: true },
                    { id: 'merge', label: 'Merge Fields', type: 'toggle', inline: true, defaultValue: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'arrayOut', label: 'Array', type: 'object' },
                    { id: 'item', label: 'Item', type: 'object' },
                    { id: 'index', label: 'Index', type: 'int' },
                    { id: 'found', label: 'Updated', type: 'boolean' },
                    { id: 'created', label: 'Created', type: 'boolean' },
                    { id: 'length', label: 'Length', type: 'int' }
                ]
            },
            'EDGE-array-remove-at': {
                type: 'EDGE-array-remove-at',
                title: 'ARRAY REMOVE AT',
                category: 'Array',
                description: 'Removes and returns the item at a specific index.',
                color: '#16a085',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'array', label: 'Array', type: 'object' },
                    { id: 'index', label: 'Index', type: 'int', inline: true, defaultValue: 0, step: 1 }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'arrayOut', label: 'Array', type: 'object' },
                    { id: 'item', label: 'Item', type: 'object' },
                    { id: 'length', label: 'Length', type: 'int' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-array-clear': {
                type: 'EDGE-array-clear',
                title: 'ARRAY CLEAR',
                category: 'Array',
                description: 'Removes all items from the array.',
                color: '#16a085',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'array', label: 'Array', type: 'object' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'arrayOut', label: 'Array', type: 'object' }
                ]
            },
            'EDGE-array-contains': {
                type: 'EDGE-array-contains',
                title: 'ARRAY CONTAINS',
                category: 'Array',
                description: 'Checks whether the array contains a given value.',
                color: '#16a085',
                inputs: [
                    { id: 'array', label: 'Array', type: 'object' },
                    { id: 'value', label: 'Value', type: 'object', inline: true }
                ],
                outputs: [
                    { id: 'output', label: 'Result', type: 'boolean' }
                ]
            },
            'EDGE-array-index-of': {
                type: 'EDGE-array-index-of',
                title: 'ARRAY INDEX OF',
                category: 'Array',
                description: 'Returns the index of the value, or -1 when not found.',
                color: '#16a085',
                inputs: [
                    { id: 'array', label: 'Array', type: 'object' },
                    { id: 'value', label: 'Value', type: 'object', inline: true }
                ],
                outputs: [
                    { id: 'output', label: 'Index', type: 'int' }
                ]
            },
            'EDGE-array-find-by-key': {
                type: 'EDGE-array-find-by-key',
                title: 'ARRAY FIND BY KEY',
                category: 'Array',
                description: 'Finds a dictionary item in an array where Key equals Value.',
                color: '#16a085',
                inputs: [
                    { id: 'array', label: 'Array', type: 'object' },
                    { id: 'key', label: 'Key', type: 'string', inline: true, defaultValue: 'id' },
                    { id: 'value', label: 'Value', type: 'object', inline: true }
                ],
                outputs: [
                    { id: 'output', label: 'Item', type: 'object' },
                    { id: 'item', label: 'Item', type: 'object' },
                    { id: 'index', label: 'Index', type: 'int' },
                    { id: 'found', label: 'Found', type: 'boolean' }
                ]
            },
            'EDGE-array-slice': {
                type: 'EDGE-array-slice',
                title: 'ARRAY SLICE',
                category: 'Array',
                description: 'Creates a sub-array from start to end index.',
                color: '#16a085',
                inputs: [
                    { id: 'array', label: 'Array', type: 'object' },
                    { id: 'start', label: 'Start', type: 'int', inline: true, defaultValue: 0, step: 1 },
                    { id: 'end', label: 'End', type: 'int', inline: true, defaultValue: 0, step: 1 }
                ],
                outputs: [
                    { id: 'output', label: 'Array', type: 'object' }
                ]
            },
            'EDGE-array-concat': {
                type: 'EDGE-array-concat',
                title: 'ARRAY CONCAT',
                category: 'Array',
                description: 'Merges two arrays into a new array.',
                color: '#16a085',
                inputs: [
                    { id: 'a', label: 'A', type: 'object' },
                    { id: 'b', label: 'B', type: 'object' }
                ],
                outputs: [
                    { id: 'output', label: 'Array', type: 'object' }
                ]
            },
            'EDGE-array-filter': {
                type: 'EDGE-array-filter',
                title: 'ARRAY FILTER',
                category: 'Array',
                description: 'Returns a new array containing only matching items.',
                color: '#16a085',
                inputs: [
                    { id: 'array', label: 'Array', type: 'object' },
                    { id: 'mode', label: 'Mode', type: 'select', inline: true, options: ['==', '!=', '>', '<', '>=', '<=', 'Contains'], defaultValue: '==' },
                    { id: 'value', label: 'Value', type: 'object', inline: true }
                ],
                outputs: [
                    { id: 'output', label: 'Array', type: 'object' }
                ]
            },
            'EDGE-array-map': {
                type: 'EDGE-array-map',
                title: 'ARRAY MAP',
                category: 'Array',
                description: 'Transforms items and returns a new mapped array.',
                color: '#16a085',
                inputs: [
                    { id: 'array', label: 'Array', type: 'object' },
                    { id: 'mode', label: 'Mode', type: 'select', inline: true, options: ['Identity', 'To String', 'To Int', 'To Float', 'Uppercase', 'Lowercase', 'Negate Number', 'Not Boolean', 'Add', 'Subtract', 'Multiply', 'Divide'], defaultValue: 'Identity' },
                    { id: 'value', label: 'Value', type: 'object', inline: true }
                ],
                outputs: [
                    { id: 'output', label: 'Array', type: 'object' }
                ]
            },
            'EDGE-array-sort': {
                type: 'EDGE-array-sort',
                title: 'ARRAY SORT',
                category: 'Array',
                description: 'Returns a sorted copy of the array.',
                color: '#16a085',
                inputs: [
                    { id: 'array', label: 'Array', type: 'object' },
                    { id: 'mode', label: 'Order', type: 'select', inline: true, options: ['Asc', 'Desc'], defaultValue: 'Asc' },
                    { id: 'valueType', label: 'Type', type: 'select', inline: true, options: ['Auto', 'Number', 'String'], defaultValue: 'Auto' }
                ],
                outputs: [
                    { id: 'output', label: 'Array', type: 'object' }
                ]
            },
            'EDGE-array-shuffle': {
                type: 'EDGE-array-shuffle',
                title: 'ARRAY SHUFFLE',
                category: 'Array',
                description: 'Returns a shuffled copy of the array.',
                color: '#16a085',
                inputs: [
                    { id: 'array', label: 'Array', type: 'object' }
                ],
                outputs: [
                    { id: 'output', label: 'Array', type: 'object' }
                ]
            },
            'EDGE-array-reverse': {
                type: 'EDGE-array-reverse',
                title: 'ARRAY REVERSE',
                category: 'Array',
                description: 'Returns a reversed copy of the array.',
                color: '#16a085',
                inputs: [
                    { id: 'array', label: 'Array', type: 'object' }
                ],
                outputs: [
                    { id: 'output', label: 'Array', type: 'object' }
                ]
            },
            'EDGE-array-unique': {
                type: 'EDGE-array-unique',
                title: 'ARRAY UNIQUE',
                category: 'Array',
                description: 'Returns a new array without duplicate values.',
                color: '#16a085',
                inputs: [
                    { id: 'array', label: 'Array', type: 'object' }
                ],
                outputs: [
                    { id: 'output', label: 'Array', type: 'object' }
                ]
            },
            'EDGE-get-database': {
                type: 'EDGE-get-database',
                title: 'GET DATABASE',
                category: 'Array',
                description: 'Loads an array from a .db file in the project.',
                color: '#16a085',
                inputs: [
                    { id: 'path', label: 'Path', type: 'database', inline: true, placeholder: 'others/data.db', description: 'Database path relative to project root.' }
                ],
                outputs: [
                    { id: 'output', label: 'Array', type: 'object' }
                ]
            },
            'EDGE-dict-get': {
                type: 'EDGE-dict-get',
                title: 'DICT FIND BY KEY',
                category: 'Dictionary',
                description: 'Reads one value from a dictionary/object using the key name. Example: key "qty" returns the item quantity. If the key is missing, Default is returned.',
                color: '#16a085',
                inputs: [
                    { id: 'dict', label: 'Dict', type: 'object' },
                    { id: 'key', label: 'Key', type: 'string', inline: true, defaultValue: '', placeholder: 'id, name, qty...', dictKeyPicker: true, dictInputId: 'dict', description: 'Dictionary field name to read. When possible, connected dictionary keys are suggested.' },
                    { id: 'defaultValue', label: 'Default', type: 'object', inline: true, description: 'Value returned when the key does not exist.' }
                ],
                outputs: [
                    { id: 'output', label: 'Value', type: 'object' }
                ]
            },
            'EDGE-dict-set': {
                type: 'EDGE-dict-set',
                title: 'DICT SET BY KEY',
                category: 'Dictionary',
                description: 'Creates or updates one field in a dictionary/object using the key name. Example: key "qty" with value 3 stores qty = 3 and outputs the updated dictionary.',
                color: '#16a085',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'dict', label: 'Dict', type: 'object' },
                    { id: 'key', label: 'Key', type: 'string', inline: true, defaultValue: '', placeholder: 'id, name, qty...', dictKeyPicker: true, dictInputId: 'dict', description: 'Dictionary field name to create or update. When possible, connected dictionary keys are suggested.' },
                    { id: 'value', label: 'Value', type: 'object', inline: true, description: 'Value to store in the selected key.' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'dictOut', label: 'Dict', type: 'object' },
                    { id: 'valueOut', label: 'Value', type: 'object' }
                ]
            },
            'EDGE-dict-increment': {
                type: 'EDGE-dict-increment',
                title: 'DICT INCREMENT',
                category: 'Dictionary',
                description: 'Adds Amount to a numeric dictionary key.',
                color: '#16a085',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'dict', label: 'Dict', type: 'object' },
                    { id: 'key', label: 'Key', type: 'string', inline: true, defaultValue: 'qty' },
                    { id: 'amount', label: 'Amount', type: 'float', inline: true, defaultValue: 1 }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'dictOut', label: 'Dict', type: 'object' },
                    { id: 'value', label: 'Value', type: 'float' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-dict-has-key': {
                type: 'EDGE-dict-has-key',
                title: 'DICT HAS KEY',
                category: 'Dictionary',
                description: 'Checks whether the dictionary contains a key.',
                color: '#16a085',
                inputs: [
                    { id: 'dict', label: 'Dict', type: 'object' },
                    { id: 'key', label: 'Key', type: 'string', inline: true, defaultValue: '' }
                ],
                outputs: [
                    { id: 'output', label: 'Result', type: 'boolean' }
                ]
            },
            'EDGE-dict-remove': {
                type: 'EDGE-dict-remove',
                title: 'DICT REMOVE',
                category: 'Dictionary',
                description: 'Removes a key from the dictionary.',
                color: '#16a085',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'dict', label: 'Dict', type: 'object' },
                    { id: 'key', label: 'Key', type: 'string', inline: true, defaultValue: '' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'dictOut', label: 'Dict', type: 'object' },
                    { id: 'value', label: 'Value', type: 'object' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-dict-keys': {
                type: 'EDGE-dict-keys',
                title: 'DICT KEYS',
                category: 'Dictionary',
                description: 'Returns an array with all dictionary keys.',
                color: '#16a085',
                inputs: [
                    { id: 'dict', label: 'Dict', type: 'object' }
                ],
                outputs: [
                    { id: 'output', label: 'Keys', type: 'object' }
                ]
            },
            'EDGE-dict-values': {
                type: 'EDGE-dict-values',
                title: 'DICT VALUES',
                category: 'Dictionary',
                description: 'Returns an array with all dictionary values.',
                color: '#16a085',
                inputs: [
                    { id: 'dict', label: 'Dict', type: 'object' }
                ],
                outputs: [
                    { id: 'output', label: 'Values', type: 'object' }
                ]
            },
            'EDGE-dict-length': {
                type: 'EDGE-dict-length',
                title: 'DICT LENGTH',
                category: 'Dictionary',
                description: 'Returns the number of keys in the dictionary.',
                color: '#16a085',
                inputs: [
                    { id: 'dict', label: 'Dict', type: 'object' }
                ],
                outputs: [
                    { id: 'output', label: 'Length', type: 'int' }
                ]
            },
            'EDGE-dict-clear': {
                type: 'EDGE-dict-clear',
                title: 'DICT CLEAR',
                category: 'Dictionary',
                description: 'Removes all keys from the dictionary.',
                color: '#16a085',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'dict', label: 'Dict', type: 'object' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'dictOut', label: 'Dict', type: 'object' }
                ]
            },
            'EDGE-compare': {
                type: 'EDGE-compare',
                title: 'COMPARE',
                category: 'Math',
                color: '#444',
                inputs: [
                    { id: 'a', label: 'Value', type: 'object', inline: true, defaultValue: 0 },
                    { id: 'op', label: 'Op', type: 'select', options: ['==', '!=', '>', '<', '>=', '<=', 'interval'], inline: true, defaultValue: '==', rerenderOnChange: true },
                    { id: 'b', label: 'B', type: 'object', inline: true, defaultValue: 0, visibleFor: { field: 'op', values: ['==', '!=', '>', '<', '>=', '<='] } },
                    { id: 'minValue', label: 'Min', type: 'float', inline: true, defaultValue: 0, visibleFor: { field: 'op', values: ['interval'] } },
                    { id: 'maxValue', label: 'Max', type: 'float', inline: true, defaultValue: 0, visibleFor: { field: 'op', values: ['interval'] } }
                ],
                outputs: [
                    { id: 'output', label: 'Result', type: 'boolean' }
                ]
            },
            'EDGE-add': {
                type: 'EDGE-add',
                title: 'ADD',
                category: 'Math',
                color: '#444',
                dynamic: true,
                dynamicPort: { side: 'input', type: 'float', label: '', inline: true, defaultValue: 0 },
                outputs: [
                    { id: 'output', label: 'Result', type: 'float' }
                ]
            },
            'EDGE-sub': {
                type: 'EDGE-sub',
                title: 'SUBTRACT',
                category: 'Math',
                color: '#444',
                inputs: [
                    { id: 'a', label: 'A', type: 'float', inline: true, defaultValue: 0 },
                    { id: 'b', label: 'B', type: 'float', inline: true, defaultValue: 0 }
                ],
                outputs: [
                    { id: 'output', label: 'Result', type: 'float' }
                ]
            },
            'EDGE-mul': {
                type: 'EDGE-mul',
                title: 'MULTIPLY',
                category: 'Math',
                color: '#444',
                dynamic: true,
                dynamicPort: { side: 'input', type: 'float', label: '', inline: true, defaultValue: 0 },
                outputs: [
                    { id: 'output', label: 'Result', type: 'float' }
                ]
            },
            'EDGE-div': {
                type: 'EDGE-div',
                title: 'DIVIDE',
                category: 'Math',
                color: '#444',
                inputs: [
                    { id: 'a', label: 'A', type: 'float', inline: true, defaultValue: 0 },
                    { id: 'b', label: 'B', type: 'float', inline: true, defaultValue: 1 }
                ],
                outputs: [
                    { id: 'output', label: 'Result', type: 'float' }
                ]
            },
            'EDGE-mod': {
                type: 'EDGE-mod',
                title: 'MODULO',
                category: 'Math',
                color: '#444',
                inputs: [
                    { id: 'a', label: 'A', type: 'float', inline: true, defaultValue: 0 },
                    { id: 'b', label: 'B', type: 'float', inline: true, defaultValue: 1 }
                ],
                outputs: [
                    { id: 'output', label: 'Result', type: 'float' }
                ]
            },
            'EDGE-pow': {
                type: 'EDGE-pow',
                title: 'POWER',
                category: 'Math',
                color: '#444',
                inputs: [
                    { id: 'a', label: 'Base', type: 'float', inline: true, defaultValue: 1 },
                    { id: 'b', label: 'Exp', type: 'float', inline: true, defaultValue: 1 }
                ],
                outputs: [
                    { id: 'output', label: 'Result', type: 'float' }
                ]
            },
            'EDGE-abs': {
                type: 'EDGE-abs',
                title: 'ABS',
                category: 'Math',
                color: '#444',
                inputs: [
                    { id: 'input', label: 'Value', type: 'float', inline: true, defaultValue: 0 }
                ],
                outputs: [
                    { id: 'output', label: 'Result', type: 'float' }
                ]
            },
            'EDGE-clamp': {
                type: 'EDGE-clamp',
                title: 'CLAMP',
                category: 'Math',
                color: '#444',
                inputs: [
                    { id: 'input', label: 'Value', type: 'float', inline: true, defaultValue: 0 },
                    { id: 'min', label: 'Min', type: 'float', inline: true, defaultValue: 0 },
                    { id: 'max', label: 'Max', type: 'float', inline: true, defaultValue: 1 }
                ],
                outputs: [
                    { id: 'output', label: 'Result', type: 'float' }
                ]
            },
            'EDGE-sin': {
                type: 'EDGE-sin',
                title: 'SINE',
                category: 'Math',
                color: '#444',
                inputs: [{ id: 'input', label: 'Rad', type: 'float', inline: true, defaultValue: 0 }],
                outputs: [{ id: 'output', label: 'Result', type: 'float' }]
            },
            'EDGE-cos': {
                type: 'EDGE-cos',
                title: 'COSINE',
                category: 'Math',
                color: '#444',
                inputs: [{ id: 'input', label: 'Rad', type: 'float', inline: true, defaultValue: 0 }],
                outputs: [{ id: 'output', label: 'Result', type: 'float' }]
            },
            'EDGE-tan': {
                type: 'EDGE-tan',
                title: 'TANGENT',
                category: 'Math',
                color: '#444',
                inputs: [{ id: 'input', label: 'Rad', type: 'float', inline: true, defaultValue: 0 }],
                outputs: [{ id: 'output', label: 'Result', type: 'float' }]
            },
            'EDGE-separate-xyz': {
                type: 'EDGE-separate-xyz',
                title: 'SEPARATE XYZ',
                category: 'Math',
                color: '#444',
                inputs: [
                    { id: 'vector', label: 'Vector', type: 'vec3', inline: true, defaultValue: { x: 0, y: 0, z: 0 } }
                ],
                outputs: [
                    { id: 'x', label: 'X', type: 'float' },
                    { id: 'y', label: 'Y', type: 'float' },
                    { id: 'z', label: 'Z', type: 'float' }
                ]
            },
            'EDGE-combine-xyz': {
                type: 'EDGE-combine-xyz',
                title: 'COMBINE XYZ',
                category: 'Math',
                color: '#444',
                inputs: [
                    { id: 'x', label: 'X', type: 'float', inline: true, defaultValue: 0 },
                    { id: 'y', label: 'Y', type: 'float', inline: true, defaultValue: 0 },
                    { id: 'z', label: 'Z', type: 'float', inline: true, defaultValue: 0 }
                ],
                outputs: [
                    { id: 'vector', label: 'Vector', type: 'vec3' }
                ]
            },
            'EDGE-lerp-float': {
                type: 'EDGE-lerp-float',
                title: 'LERP FLOAT',
                category: 'Math',
                color: '#444',
                inputs: [
                    { id: 'a', label: 'A', type: 'float', inline: true, defaultValue: 0 },
                    { id: 'b', label: 'B', type: 'float', inline: true, defaultValue: 1 },
                    { id: 'factor', label: 'Factor', type: 'float', inline: true, defaultValue: 0.5, min: 0, max: 1, step: 0.01 }
                ],
                outputs: [
                    { id: 'output', label: 'Result', type: 'float' }
                ]
            },
            'EDGE-lerp-vector': {
                type: 'EDGE-lerp-vector',
                title: 'LERP VECTOR',
                category: 'Math',
                color: '#444',
                inputs: [
                    { id: 'a', label: 'A', type: 'vec3', inline: true, defaultValue: { x: 0, y: 0, z: 0 } },
                    { id: 'b', label: 'B', type: 'vec3', inline: true, defaultValue: { x: 1, y: 1, z: 1 } },
                    { id: 'factor', label: 'Factor', type: 'float', inline: true, defaultValue: 0.5, min: 0, max: 1, step: 0.01 }
                ],
                outputs: [
                    { id: 'output', label: 'Result', type: 'vec3' }
                ]
            },
            'EDGE-random-int': {
                type: 'EDGE-random-int',
                title: 'RANDOM INT',
                category: 'Math',
                color: '#444',
                inputs: [
                    { id: 'min', label: 'Min', type: 'int', inline: true, defaultValue: 0, step: 1 },
                    { id: 'max', label: 'Max', type: 'int', inline: true, defaultValue: 10, step: 1 }
                ],
                outputs: [
                    { id: 'output', label: 'Result', type: 'int' }
                ]
            },
            'EDGE-random-float': {
                type: 'EDGE-random-float',
                title: 'RANDOM FLOAT',
                category: 'Math',
                color: '#444',
                inputs: [
                    { id: 'min', label: 'Min', type: 'float', inline: true, defaultValue: 0 },
                    { id: 'max', label: 'Max', type: 'float', inline: true, defaultValue: 1 }
                ],
                outputs: [
                    { id: 'output', label: 'Result', type: 'float' }
                ]
            },
            'EDGE-normalize-vector': {
                type: 'EDGE-normalize-vector',
                title: 'NORMALIZE VECTOR',
                category: 'Math',
                color: '#444',
                inputs: [
                    { id: 'vector', label: 'Vector', type: 'vec3', inline: true, defaultValue: { x: 0, y: 0, z: 0 } }
                ],
                outputs: [
                    { id: 'output', label: 'Vector', type: 'vec3' }
                ]
            },
            'EDGE-vector-length': {
                type: 'EDGE-vector-length',
                title: 'VECTOR LENGTH',
                category: 'Math',
                color: '#444',
                inputs: [
                    { id: 'vector', label: 'Vector', type: 'vec3', inline: true, defaultValue: { x: 0, y: 0, z: 0 } }
                ],
                outputs: [
                    { id: 'output', label: 'Length', type: 'float' }
                ]
            },
            'EDGE-dot-product': {
                type: 'EDGE-dot-product',
                title: 'DOT PRODUCT',
                category: 'Math',
                color: '#444',
                inputs: [
                    { id: 'a', label: 'A', type: 'vec3', inline: true, defaultValue: { x: 0, y: 0, z: 0 } },
                    { id: 'b', label: 'B', type: 'vec3', inline: true, defaultValue: { x: 0, y: 0, z: 0 } }
                ],
                outputs: [
                    { id: 'output', label: 'Result', type: 'float' }
                ]
            },
            'EDGE-get-active-camera': {
                type: 'EDGE-get-active-camera',
                title: 'GET ACTIVE CAMERA',
                category: 'Scene',
                color: '#f1c40f',
                outputs: [
                    { id: 'output', label: 'Camera', type: 'object' }
                ]
            },
            'EDGE-local-var': {
                type: 'EDGE-local-var',
                title: 'LOCAL VAR',
                category: 'Variables',
                color: '#27ae60',
                description: 'Stores a value in this instance of the .logic, across its states.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec', visibleFor: { field: 'mode', values: ['New', 'Set'] } },
                    { id: 'mode', label: 'Mode', type: 'select', inline: true, hideSocket: true,
                        options: ['New', 'Set', 'Get'], defaultValue: 'New', rerenderOnChange: true },
                    { id: 'varName', label: 'Name', type: 'string', inline: true, hideSocket: true,
                        defaultValue: '', placeholder: 'myVariable', visibleFor: { field: 'mode', values: ['New'] } },
                    { id: 'localName', label: 'Variable', type: 'select', inline: true, hideSocket: true,
                        localVariablePicker: true, defaultValue: '', rerenderOnChange: true,
                        visibleFor: { field: 'mode', values: ['Set', 'Get'] } },
                    { id: 'varType', label: 'Type', type: 'select', inline: true, hideSocket: true,
                        options: ['Boolean', 'Int', 'Float', 'String', 'Vector2', 'Vector3', 'Array', 'Dictionary', 'Object'],
                        defaultValue: 'Float', rerenderOnChange: true, visibleFor: { field: 'mode', values: ['New'] } },
                    { id: 'value', label: 'Value', type: 'any', inline: true,
                        visibleFor: { field: 'mode', values: ['New', 'Set'] } }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec', visibleFor: { field: 'mode', values: ['New', 'Set'] } },
                    { id: 'output', label: 'Value', type: 'any', visibleFor: { field: 'mode', values: ['Get'] } }
                ]
            },
            'EDGE-get-var': {
                type: 'EDGE-get-var',
                title: 'GET VAR',
                category: 'Variables',
                color: '#27ae60',
                inputs: [
                    { id: 'target', label: 'Object', type: 'object' },
                    { id: 'varName', label: 'Name', type: 'string', inline: true }
                ],
                outputs: [
                    { id: 'value', label: 'Value', type: 'object' }
                ]
            },
            'EDGE-set-var': {
                type: 'EDGE-set-var',
                title: 'SET VAR',
                category: 'Variables',
                color: '#27ae60',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Object', type: 'object' },
                    { id: 'varName', label: 'Name', type: 'string', inline: true },
                    {
                        id: 'operation',
                        label: 'Mode',
                        type: 'select',
                        inline: true,
                        options: ['Assign', 'Add', 'Subtract', 'Multiply', 'Toggle'],
                        defaultValue: 'Assign'
                    },
                    { id: 'value', label: 'Value', type: 'object', inline: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-get-global-var': {
                type: 'EDGE-get-global-var',
                title: 'GET GLOBAL VAR',
                category: 'Variables',
                color: '#27ae60',
                inputs: [
                    { id: 'varName', label: 'Name', type: 'string', inline: true }
                ],
                outputs: [
                    { id: 'value', label: 'Value', type: 'object' }
                ]
            },
            'EDGE-set-global-var': {
                type: 'EDGE-set-global-var',
                title: 'SET GLOBAL VAR',
                category: 'Variables',
                color: '#27ae60',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'varName', label: 'Name', type: 'string', inline: true },
                    {
                        id: 'operation',
                        label: 'Mode',
                        type: 'select',
                        inline: true,
                        options: ['Assign', 'Add', 'Subtract', 'Multiply', 'Toggle'],
                        defaultValue: 'Assign'
                    },
                    { id: 'value', label: 'Value', type: 'object', inline: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-get-object-var': {
                type: 'EDGE-get-object-var',
                title: 'GET OBJECT VAR (LEGACY)',
                category: 'Variables',
                color: '#27ae60',
                hiddenFromMenu: true,
                inputs: [
                    { id: 'target', label: 'Object', type: 'object' },
                    { id: 'varName', label: 'Name', type: 'string', inline: true }
                ],
                outputs: [
                    { id: 'value', label: 'Value', type: 'object' }
                ]
            },
            'EDGE-set-object-var': {
                type: 'EDGE-set-object-var',
                title: 'SET OBJECT VAR (LEGACY)',
                category: 'Variables',
                color: '#27ae60',
                hiddenFromMenu: true,
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Object', type: 'object' },
                    { id: 'varName', label: 'Name', type: 'string', inline: true },
                    { id: 'value', label: 'Value', type: 'object', inline: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-on-collision': {
                type: 'EDGE-on-collision',
                title: 'COLLISION',
                category: 'Events',
                color: '#e74c3c',
                outputs: [
                    { id: 'execOut', label: 'When Colliding', type: 'exec' },
                    { id: 'other', label: 'Object', type: 'object' },
                    { id: 'point', label: 'Point', type: 'vec3' },
                    { id: 'normal', label: 'Normal', type: 'vec3' },
                    { id: 'objectSet', label: '(Obj,Pt,Norm) Set', type: 'object' }
                ]
            },
            'EDGE-on-collision-enter': {
                type: 'EDGE-on-collision-enter',
                title: 'COLLISION ENTER',
                category: 'Events',
                color: '#e74c3c',
                outputs: [
                    { id: 'execOut', label: 'On Enter', type: 'exec' },
                    { id: 'other', label: 'Object', type: 'object' },
                    { id: 'point', label: 'Point', type: 'vec3' },
                    { id: 'normal', label: 'Normal', type: 'vec3' },
                    { id: 'objectSet', label: '(Obj,Pt,Norm) Set', type: 'object' }
                ]
            },
            'EDGE-on-collision-exit': {
                type: 'EDGE-on-collision-exit',
                title: 'COLLISION EXIT',
                category: 'Events',
                color: '#e74c3c',
                outputs: [
                    { id: 'execOut', label: 'On Exit', type: 'exec' },
                    { id: 'other', label: 'Object', type: 'object' },
                    { id: 'point', label: 'Point', type: 'vec3' },
                    { id: 'normal', label: 'Normal', type: 'vec3' },
                    { id: 'objectSet', label: '(Obj,Pt,Norm) Set', type: 'object' }
                ]
            },
            'EDGE-on-trigger': {
                type: 'EDGE-on-trigger',
                title: 'ON TRIGGER STAY',
                category: 'Events',
                color: '#e74c3c',
                outputs: [
                    { id: 'execOut', label: 'While Overlapping', type: 'exec' },
                    { id: 'other', label: 'Object', type: 'object' },
                    { id: 'objectSet', label: 'Object Set', type: 'object' }
                ]
            },
            'EDGE-on-trigger-enter': {
                type: 'EDGE-on-trigger-enter',
                title: 'ON TRIGGER ENTER',
                category: 'Events',
                color: '#e74c3c',
                outputs: [
                    { id: 'execOut', label: 'On Enter', type: 'exec' },
                    { id: 'other', label: 'Object', type: 'object' },
                    { id: 'objectSet', label: 'Object Set', type: 'object' }
                ]
            },
            'EDGE-on-trigger-exit': {
                type: 'EDGE-on-trigger-exit',
                title: 'ON TRIGGER EXIT',
                category: 'Events',
                color: '#e74c3c',
                outputs: [
                    { id: 'execOut', label: 'On Exit', type: 'exec' },
                    { id: 'other', label: 'Object', type: 'object' },
                    { id: 'objectSet', label: 'Object Set', type: 'object' }
                ]
            },
            'EDGE-on-gui-click': {
                type: 'EDGE-on-gui-click',
                title: 'ON GUI CLICK',
                category: 'GUI',
                color: '#d97706',
                inputs: [
                    { id: 'state', label: 'State', type: 'select', inline: true, options: ['click', 'hold', 'released', 'focus', 'blur', 'input', 'change', 'submit'] },
                    { id: 'logicName', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'action', label: 'Action', type: 'string' }
                ]
            },
            'EDGE-get-gui-widget': {
                type: 'EDGE-get-gui-widget',
                title: 'GET GUI WIDGET',
                category: 'GUI',
                color: '#d97706',
                inputs: [
                    { id: 'logicName', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'output', label: 'Widget', type: 'object' }
                ]
            },
            'EDGE-get-current-widget': {
                type: 'EDGE-get-current-widget',
                title: 'GET CURRENT WIDGET',
                category: 'GUI',
                color: '#d97706',
                description: 'Returns the widget currently running this widget logic or handling the current GUI event.',
                outputs: [
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'id', label: 'ID', type: 'string' },
                    { id: 'name', label: 'Name', type: 'string' },
                    { id: 'logicName', label: 'Logic Name', type: 'string' },
                    { id: 'type', label: 'Type', type: 'string' }
                ]
            },
            'EDGE-get-widget-var': {
                type: 'EDGE-get-widget-var',
                title: 'GET WIDGET VAR',
                category: 'GUI',
                color: '#d97706',
                description: 'Reads a variable stored on a GUI widget. Uses the current widget automatically when no Widget or ID is provided.',
                inputs: [
                    { id: 'widget', label: 'Widget', type: 'object', description: 'Widget reference. Leave empty inside widget logic to use the current widget.' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true, description: 'Optional widget ID/logic name when no Widget reference is connected.' },
                    { id: 'varName', label: 'Name', type: 'string', inline: true, widgetVariablePicker: true, description: 'Widget variable name. Picker lists variables from the connected or selected widget.' },
                    { id: 'defaultValue', label: 'Default', type: 'any', inline: true, description: 'Value returned when the widget or variable is not found.' }
                ],
                outputs: [
                    { id: 'value', label: 'Value', type: 'any' },
                    { id: 'found', label: 'Found', type: 'boolean' },
                    { id: 'type', label: 'Type', type: 'string' }
                ]
            },
            'EDGE-set-widget-var': {
                type: 'EDGE-set-widget-var',
                title: 'SET WIDGET VAR',
                category: 'GUI',
                color: '#d97706',
                description: 'Changes a variable stored on a GUI widget. Supports assign, numeric operations, string append, and boolean toggle.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object', description: 'Widget reference. Leave empty inside widget logic to use the current widget.' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true, description: 'Optional widget ID/logic name when no Widget reference is connected.' },
                    { id: 'varName', label: 'Name', type: 'string', inline: true, widgetVariablePicker: true, description: 'Widget variable name. Picker lists variables from the connected or selected widget.' },
                    {
                        id: 'operation',
                        label: 'Mode',
                        type: 'select',
                        inline: true,
                        options: ['Assign', 'Add', 'Subtract', 'Multiply', 'Toggle'],
                        defaultValue: 'Assign',
                        description: 'How the input value should change the existing variable.'
                    },
                    { id: 'value', label: 'Value', type: 'any', inline: true, description: 'New value, amount, appended text, or toggle input depending on Mode and variable type.' },
                    { id: 'createMissing', label: 'Create Missing', type: 'toggle', inline: true, defaultValue: false, description: 'Create the variable if it does not exist on the widget.' },
                    {
                        id: 'varType',
                        label: 'Type',
                        type: 'select',
                        inline: true,
                        options: ['Float', 'Int', 'String', 'Boolean', 'Array', 'Dictionary', 'Object', 'Vector2', 'Vector3', 'Prefab'],
                        defaultValue: 'Float',
                        visibleFor: { field: 'createMissing', values: [true, 'true'] },
                        description: 'Type used only when Create Missing is enabled.'
                    }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' },
                    { id: 'found', label: 'Found', type: 'boolean' },
                    { id: 'created', label: 'Created', type: 'boolean' },
                    { id: 'result', label: 'Value', type: 'any' },
                    { id: 'type', label: 'Type', type: 'string' }
                ]
            },
            'EDGE-get-widget-parent': {
                type: 'EDGE-get-widget-parent',
                title: 'GET WIDGET PARENT',
                category: 'GUI',
                color: '#d97706',
                description: 'Returns the direct parent of a GUI widget.',
                inputs: [
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'parent', label: 'Parent', type: 'object' }
                ]
            },
            'EDGE-get-widget-children': {
                type: 'EDGE-get-widget-children',
                title: 'GET WIDGET CHILD',
                category: 'GUI',
                color: '#d97706',
                description: 'Returns one direct child widget by index or name.',
                inputs: [
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    {
                        id: 'mode',
                        label: 'Mode',
                        type: 'select',
                        inline: true,
                        rerenderOnChange: true,
                        options: ['By Index', 'By Name'],
                        defaultValue: 'By Index'
                    },
                    {
                        id: 'index',
                        label: 'Index',
                        type: 'int',
                        inline: true,
                        defaultValue: 0,
                        visibleFor: { field: 'mode', values: ['By Index'] }
                    },
                    {
                        id: 'name',
                        label: 'Name',
                        type: 'string',
                        inline: true,
                        visibleFor: { field: 'mode', values: ['By Name'] }
                    }
                ],
                outputs: [
                    { id: 'child', label: 'Child', type: 'object' }
                ]
            },
            'EDGE-get-widget-child-list': {
                type: 'EDGE-get-widget-child-list',
                title: 'GET WIDGET CHILD LIST',
                category: 'GUI',
                color: '#d97706',
                description: 'Returns all direct children of a GUI widget.',
                inputs: [
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'children', label: 'Children', type: 'array' },
                    { id: 'count', label: 'Count', type: 'int' }
                ]
            },
            'EDGE-create-widget': {
                type: 'EDGE-create-widget',
                title: 'CREATE WIDGET',
                category: 'GUI',
                color: '#d97706',
                description: 'Creates a new runtime GUI widget under an optional parent.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    {
                        id: 'widgetType',
                        label: 'Type',
                        type: 'select',
                        inline: true,
                        options: ['panel', 'button', 'label', 'sprite', 'mask', 'grid-layout', 'slider', 'progress-bar', 'switch', 'tabs', 'text-input', 'popover', 'dropdown'],
                        defaultValue: 'panel'
                    },
                    { id: 'parent', label: 'Parent', type: 'object' },
                    { id: 'parentId', label: 'Parent ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'name', label: 'Name', type: 'string', inline: true },
                    { id: 'idPrefix', label: 'ID Prefix', type: 'string', inline: true, defaultValue: 'runtime-widget' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' }
                ]
            },
            'EDGE-create-widget-from-prefab': {
                type: 'EDGE-create-widget-from-prefab',
                title: 'CREATE WIDGET FROM PREFAB',
                category: 'GUI',
                color: '#d97706',
                description: 'Instantiates a saved Widget Prefab, including its complete child hierarchy.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'prefab', label: 'Prefab', type: 'string', inline: true },
                    { id: 'parent', label: 'Parent', type: 'object' },
                    { id: 'parentId', label: 'Parent ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'idPrefix', label: 'ID Prefix', type: 'string', inline: true, defaultValue: 'runtime-prefab' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'widget', label: 'Root', type: 'object' },
                    { id: 'widgets', label: 'Widgets', type: 'array' }
                ]
            },
            'EDGE-clone-widget': {
                type: 'EDGE-clone-widget',
                title: 'CLONE WIDGET',
                category: 'GUI',
                color: '#d97706',
                description: 'Duplicates an existing widget and its child hierarchy at runtime.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Source', type: 'object' },
                    { id: 'widgetId', label: 'Source ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'parent', label: 'Parent', type: 'object' },
                    { id: 'parentId', label: 'Parent ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'offsetX', label: 'Offset X', type: 'number', inline: true, defaultValue: 24 },
                    { id: 'offsetY', label: 'Offset Y', type: 'number', inline: true, defaultValue: 24 },
                    { id: 'idPrefix', label: 'ID Prefix', type: 'string', inline: true, defaultValue: 'runtime-clone' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' },
                    { id: 'clone', label: 'Clone', type: 'object' },
                    { id: 'widgets', label: 'Widgets', type: 'array' }
                ]
            },
            'EDGE-destroy-widget': {
                type: 'EDGE-destroy-widget',
                title: 'DESTROY WIDGET',
                category: 'GUI',
                color: '#d97706',
                description: 'Removes a runtime widget and all of its children.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-clear-widget-children': {
                type: 'EDGE-clear-widget-children',
                title: 'CLEAR WIDGET CHILDREN',
                category: 'GUI',
                color: '#d97706',
                description: 'Removes child widgets from a container, useful before rebuilding a dynamic list.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'onlyRuntime', label: 'Only Runtime', type: 'toggle', inline: true, defaultValue: true },
                    { id: 'includeHidden', label: 'Include Hidden', type: 'toggle', inline: true, defaultValue: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'count', label: 'Removed', type: 'int' }
                ]
            },
            'EDGE-set-widget-parent': {
                type: 'EDGE-set-widget-parent',
                title: 'SET WIDGET PARENT',
                category: 'GUI',
                color: '#d97706',
                description: 'Moves a widget under another GUI widget as its new parent.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'parent', label: 'Parent', type: 'object' },
                    { id: 'parentId', label: 'Parent ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-get-widget-sibling-index': {
                type: 'EDGE-get-widget-sibling-index',
                title: 'GET WIDGET SIBLING INDEX',
                category: 'GUI',
                color: '#d97706',
                description: 'Returns the widget position among children with the same parent.',
                inputs: [
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'index', label: 'Index', type: 'int' }
                ]
            },
            'EDGE-set-widget-sibling-index': {
                type: 'EDGE-set-widget-sibling-index',
                title: 'SET WIDGET SIBLING INDEX',
                category: 'GUI',
                color: '#d97706',
                description: 'Moves a widget to a new position among siblings with the same parent.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'index', label: 'Index', type: 'int', inline: true, defaultValue: 0 }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-set-grid-layout-settings': {
                type: 'EDGE-set-grid-layout-settings',
                title: 'SET GRID LAYOUT SETTINGS',
                category: 'GUI',
                color: '#d97706',
                description: 'Updates Grid Layout columns, spacing, padding and sizing at runtime.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Grid', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'constraint', label: 'Constraint', type: 'select', inline: true, options: ['fixed-columns', 'fixed-rows', 'flexible'], defaultValue: 'fixed-columns' },
                    { id: 'constraintCount', label: 'Count', type: 'int', inline: true, defaultValue: 4, min: 1 },
                    { id: 'startAxis', label: 'Axis', type: 'select', inline: true, options: ['horizontal', 'vertical'], defaultValue: 'horizontal' },
                    { id: 'startCorner', label: 'Corner', type: 'select', inline: true, options: ['top-left', 'top-right', 'bottom-left', 'bottom-right'], defaultValue: 'top-left' },
                    { id: 'childSizing', label: 'Sizing', type: 'select', inline: true, options: ['stretch', 'contain', 'none'], defaultValue: 'contain' },
                    { id: 'spacingX', label: 'Gap X', type: 'float', inline: true, defaultValue: 8 },
                    { id: 'spacingY', label: 'Gap Y', type: 'float', inline: true, defaultValue: 8 },
                    { id: 'paddingLeft', label: 'Pad L', type: 'float', inline: true, defaultValue: 8 },
                    { id: 'paddingTop', label: 'Pad T', type: 'float', inline: true, defaultValue: 8 },
                    { id: 'paddingRight', label: 'Pad R', type: 'float', inline: true, defaultValue: 8 },
                    { id: 'paddingBottom', label: 'Pad B', type: 'float', inline: true, defaultValue: 8 },
                    { id: 'containWidth', label: 'Cell W', type: 'float', inline: true, defaultValue: 100 },
                    { id: 'containHeight', label: 'Cell H', type: 'float', inline: true, defaultValue: 100 },
                    { id: 'scrollbarSide', label: 'Scroll', type: 'select', inline: true, options: ['none', 'right', 'left', 'up', 'down'], defaultValue: 'right' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-refresh-widget-layout': {
                type: 'EDGE-refresh-widget-layout',
                title: 'REFRESH WIDGET LAYOUT',
                category: 'GUI',
                color: '#d97706',
                description: 'Forces the GUI layout to rebuild after runtime changes.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-set-widget-data': {
                type: 'EDGE-set-widget-data',
                title: 'SET WIDGET DATA',
                category: 'GUI',
                color: '#d97706',
                description: 'Stores custom runtime data on a widget, such as slot index or item ID.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'key', label: 'Key', type: 'string', inline: true },
                    { id: 'value', label: 'Value', type: 'any', inline: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-get-widget-data': {
                type: 'EDGE-get-widget-data',
                title: 'GET WIDGET DATA',
                category: 'GUI',
                color: '#d97706',
                description: 'Reads custom runtime data stored on a widget.',
                inputs: [
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'key', label: 'Key', type: 'string', inline: true },
                    { id: 'defaultValue', label: 'Default', type: 'any', inline: true }
                ],
                outputs: [
                    { id: 'value', label: 'Value', type: 'any' }
                ]
            },
            'EDGE-clear-widget-data': {
                type: 'EDGE-clear-widget-data',
                title: 'CLEAR WIDGET DATA',
                category: 'GUI',
                color: '#d97706',
                description: 'Clears one custom data key, or all custom data when Key is empty.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'key', label: 'Key', type: 'string', inline: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-get-widget-rect': {
                type: 'EDGE-get-widget-rect',
                title: 'GET WIDGET RECT',
                category: 'GUI',
                color: '#d97706',
                description: 'Returns a widget local rect in GUI space.',
                inputs: [
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'rect', label: 'Rect', type: 'object' },
                    { id: 'position', label: 'Position', type: 'vec2' },
                    { id: 'size', label: 'Size', type: 'vec2' },
                    { id: 'x', label: 'X', type: 'float' },
                    { id: 'y', label: 'Y', type: 'float' },
                    { id: 'width', label: 'Width', type: 'float' },
                    { id: 'height', label: 'Height', type: 'float' }
                ]
            },
            'EDGE-get-widget-screen-rect': {
                type: 'EDGE-get-widget-screen-rect',
                title: 'GET WIDGET SCREEN RECT',
                category: 'GUI',
                color: '#d97706',
                description: 'Returns a widget rect after runtime layout and scrolling.',
                inputs: [
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'rect', label: 'Rect', type: 'object' },
                    { id: 'position', label: 'Position', type: 'vec2' },
                    { id: 'size', label: 'Size', type: 'vec2' },
                    { id: 'x', label: 'X', type: 'float' },
                    { id: 'y', label: 'Y', type: 'float' },
                    { id: 'width', label: 'Width', type: 'float' },
                    { id: 'height', label: 'Height', type: 'float' }
                ]
            },
            'EDGE-scroll-widget-to-child': {
                type: 'EDGE-scroll-widget-to-child',
                title: 'SCROLL WIDGET TO CHILD',
                category: 'GUI',
                color: '#d97706',
                description: 'Scrolls a container until a child widget is visible.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Container', type: 'object' },
                    { id: 'widgetId', label: 'Container ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'child', label: 'Child', type: 'object' },
                    { id: 'childId', label: 'Child ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'align', label: 'Align', type: 'select', inline: true, options: ['nearest', 'center'], defaultValue: 'nearest' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-scroll-widget-by': {
                type: 'EDGE-scroll-widget-by',
                title: 'SCROLL WIDGET BY',
                category: 'GUI',
                color: '#d97706',
                description: 'Moves a scrollable widget by pixels or pages.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'x', label: 'X', type: 'float', inline: true, defaultValue: 0 },
                    { id: 'y', label: 'Y', type: 'float', inline: true, defaultValue: 0 },
                    { id: 'mode', label: 'Mode', type: 'select', inline: true, options: ['pixels', 'page'], defaultValue: 'pixels' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-get-widget-scroll': {
                type: 'EDGE-get-widget-scroll',
                title: 'GET WIDGET SCROLL',
                category: 'GUI',
                color: '#d97706',
                description: 'Returns scroll position, maximum scroll and percentages.',
                inputs: [
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'scroll', label: 'Scroll', type: 'object' },
                    { id: 'position', label: 'Position', type: 'vec2' },
                    { id: 'max', label: 'Max', type: 'vec2' },
                    { id: 'percent', label: 'Percent', type: 'vec2' }
                ]
            },
            'EDGE-set-widget-scroll': {
                type: 'EDGE-set-widget-scroll',
                title: 'SET WIDGET SCROLL',
                category: 'GUI',
                color: '#d97706',
                description: 'Sets a scrollable widget position in pixels or percent.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'x', label: 'X', type: 'float', inline: true, defaultValue: 0 },
                    { id: 'y', label: 'Y', type: 'float', inline: true, defaultValue: 0 },
                    { id: 'mode', label: 'Mode', type: 'select', inline: true, options: ['pixels', 'percent'], defaultValue: 'pixels' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-get-visible-child-range': {
                type: 'EDGE-get-visible-child-range',
                title: 'GET VISIBLE CHILD RANGE',
                category: 'GUI',
                color: '#d97706',
                description: 'Returns which direct children are visible inside a scroll viewport.',
                inputs: [
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'start', label: 'Start', type: 'int' },
                    { id: 'end', label: 'End', type: 'int' },
                    { id: 'count', label: 'Count', type: 'int' },
                    { id: 'visible', label: 'Visible', type: 'array' }
                ]
            },
            'EDGE-bind-widget-field': {
                type: 'EDGE-bind-widget-field',
                title: 'BIND WIDGET FIELD',
                category: 'GUI',
                color: '#d97706',
                description: 'Maps a data key to a widget field for later Apply Data.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'sourceKey', label: 'Source', type: 'string', inline: true },
                    { id: 'targetField', label: 'Field', type: 'string', inline: true, defaultValue: 'text' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-apply-data-to-widget': {
                type: 'EDGE-apply-data-to-widget',
                title: 'APPLY DATA TO WIDGET',
                category: 'GUI',
                color: '#d97706',
                description: 'Applies dictionary data to widget fields or saved bindings.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'data', label: 'Data', type: 'object' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-set-widget-style-state': {
                type: 'EDGE-set-widget-style-state',
                title: 'SET WIDGET STYLE STATE',
                category: 'GUI',
                color: '#d97706',
                description: 'Stores a style state name on a widget for CSS or logic.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'state', label: 'State', type: 'string', inline: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-set-widget-color': {
                type: 'EDGE-set-widget-color',
                title: 'SET WIDGET COLOR',
                category: 'GUI',
                color: '#d97706',
                description: 'Changes a widget color field at runtime.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'field', label: 'Field', type: 'select', inline: true, options: ['backgroundColor', 'color', 'borderColor', 'fillColor', 'checkedColor', 'uncheckedColor'], defaultValue: 'backgroundColor' },
                    { id: 'color', label: 'Color', type: 'string', inline: true, defaultValue: '#ffffff' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-set-widget-opacity': {
                type: 'EDGE-set-widget-opacity',
                title: 'SET WIDGET OPACITY',
                category: 'GUI',
                color: '#d97706',
                description: 'Changes a widget opacity from 0 to 1.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'opacity', label: 'Opacity', type: 'float', inline: true, defaultValue: 1 }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-set-widget-sprite-tint': {
                type: 'EDGE-set-widget-sprite-tint',
                title: 'SET WIDGET SPRITE TINT',
                category: 'GUI',
                color: '#d97706',
                description: 'Stores and applies a runtime tint color for sprite widgets.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Sprite', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'color', label: 'Color', type: 'string', inline: true, defaultValue: '#ffffff' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-set-widget-class': {
                type: 'EDGE-set-widget-class',
                title: 'SET WIDGET CLASS',
                category: 'GUI',
                color: '#d97706',
                description: 'Assigns custom CSS classes to a widget element.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'className', label: 'Class', type: 'string', inline: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-animate-widget': {
                type: 'EDGE-animate-widget',
                title: 'ANIMATE WIDGET',
                category: 'GUI',
                color: '#d97706',
                description: 'Animates widget position, scale or opacity over time.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'x', label: 'X', type: 'float', inline: true },
                    { id: 'y', label: 'Y', type: 'float', inline: true },
                    { id: 'opacity', label: 'Opacity', type: 'float', inline: true },
                    { id: 'scaleX', label: 'Scale X', type: 'float', inline: true },
                    { id: 'scaleY', label: 'Scale Y', type: 'float', inline: true },
                    { id: 'duration', label: 'Duration', type: 'float', inline: true, defaultValue: 0.25 },
                    { id: 'easing', label: 'Easing', type: 'select', inline: true, options: ['linear', 'smooth'], defaultValue: 'smooth' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-set-focused-widget': {
                type: 'EDGE-set-focused-widget',
                title: 'SET FOCUSED WIDGET',
                category: 'GUI',
                color: '#d97706',
                description: 'Sets the current GUI keyboard/gamepad focus.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-get-focused-widget': {
                type: 'EDGE-get-focused-widget',
                title: 'GET FOCUSED WIDGET',
                category: 'GUI',
                color: '#d97706',
                description: 'Returns the widget currently selected by GUI focus.',
                outputs: [
                    { id: 'widget', label: 'Widget', type: 'object' }
                ]
            },
            'EDGE-move-gui-focus': {
                type: 'EDGE-move-gui-focus',
                title: 'MOVE GUI FOCUS',
                category: 'GUI',
                color: '#d97706',
                description: 'Moves GUI focus in a direction for keyboard/gamepad navigation.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'direction', label: 'Direction', type: 'select', inline: true, options: ['left', 'right', 'up', 'down'], defaultValue: 'right' },
                    { id: 'wrap', label: 'Wrap', type: 'toggle', inline: true, defaultValue: true },
                    { id: 'scope', label: 'Scope', type: 'object' },
                    { id: 'scopeId', label: 'Scope ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' }
                ]
            },
            'EDGE-set-default-focus': {
                type: 'EDGE-set-default-focus',
                title: 'SET DEFAULT FOCUS',
                category: 'GUI',
                color: '#d97706',
                description: 'Stores the widget that should receive focus first.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-clear-gui-focus': {
                type: 'EDGE-clear-gui-focus',
                title: 'CLEAR GUI FOCUS',
                category: 'GUI',
                color: '#d97706',
                description: 'Clears the current GUI keyboard/gamepad focus.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-is-widget-focused': {
                type: 'EDGE-is-widget-focused',
                title: 'IS WIDGET FOCUSED',
                category: 'GUI',
                color: '#d97706',
                description: 'Checks whether a widget is the current GUI focus.',
                inputs: [
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'focused', label: 'Focused', type: 'boolean' }
                ]
            },
            'EDGE-get-focus-neighbor': {
                type: 'EDGE-get-focus-neighbor',
                title: 'GET FOCUS NEIGHBOR',
                category: 'GUI',
                color: '#d97706',
                description: 'Finds the next focusable widget in a direction without moving focus.',
                inputs: [
                    { id: 'direction', label: 'Direction', type: 'select', inline: true, options: ['left', 'right', 'up', 'down'], defaultValue: 'right' },
                    { id: 'wrap', label: 'Wrap', type: 'toggle', inline: true, defaultValue: true },
                    { id: 'scope', label: 'Scope', type: 'object' },
                    { id: 'scopeId', label: 'Scope ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'widget', label: 'Widget', type: 'object' }
                ]
            },
            'EDGE-activate-focused-widget': {
                type: 'EDGE-activate-focused-widget',
                title: 'ACTIVATE FOCUSED WIDGET',
                category: 'GUI',
                color: '#d97706',
                description: 'Submits or activates the currently focused widget.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'state', label: 'State', type: 'select', inline: true, options: ['submit', 'click', 'cancel'], defaultValue: 'submit' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-on-gui-submit': {
                type: 'EDGE-on-gui-submit',
                title: 'ON GUI SUBMIT',
                category: 'GUI',
                color: '#d97706',
                description: 'Fires when a focused widget is submitted by keyboard/gamepad logic.',
                inputs: [
                    { id: 'logicName', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'action', label: 'Action', type: 'string' }
                ]
            },
            'EDGE-on-gui-cancel': {
                type: 'EDGE-on-gui-cancel',
                title: 'ON GUI CANCEL',
                category: 'GUI',
                color: '#d97706',
                description: 'Fires when GUI logic sends a cancel action.',
                inputs: [
                    { id: 'logicName', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'action', label: 'Action', type: 'string' }
                ]
            },
            'EDGE-on-gui-focus-changed': {
                type: 'EDGE-on-gui-focus-changed',
                title: 'ON GUI FOCUS CHANGED',
                category: 'GUI',
                color: '#d97706',
                description: 'Fires when GUI focus changes to another widget.',
                inputs: [
                    { id: 'logicName', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'previousWidget', label: 'Previous', type: 'object' },
                    { id: 'action', label: 'Action', type: 'string' }
                ]
            },
            'EDGE-set-focus-navigation': {
                type: 'EDGE-set-focus-navigation',
                title: 'SET FOCUS NAVIGATION',
                category: 'GUI',
                color: '#d97706',
                description: 'Sets explicit focus neighbors for keyboard/gamepad navigation.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'left', label: 'Left', type: 'object' },
                    { id: 'leftId', label: 'Left ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'right', label: 'Right', type: 'object' },
                    { id: 'rightId', label: 'Right ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'up', label: 'Up', type: 'object' },
                    { id: 'upId', label: 'Up ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'down', label: 'Down', type: 'object' },
                    { id: 'downId', label: 'Down ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-set-focus-scope': {
                type: 'EDGE-set-focus-scope',
                title: 'SET FOCUS SCOPE',
                category: 'GUI',
                color: '#d97706',
                description: 'Limits GUI focus movement to one widget hierarchy.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'scope', label: 'Scope', type: 'object' },
                    { id: 'scopeId', label: 'Scope ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-get-focus-scope': {
                type: 'EDGE-get-focus-scope',
                title: 'GET FOCUS SCOPE',
                category: 'GUI',
                color: '#d97706',
                description: 'Returns the current GUI focus scope widget.',
                outputs: [
                    { id: 'scope', label: 'Scope', type: 'object' }
                ]
            },
            'EDGE-on-gui-navigate': {
                type: 'EDGE-on-gui-navigate',
                title: 'ON GUI NAVIGATE',
                category: 'GUI',
                color: '#d97706',
                description: 'Fires when GUI focus moves by navigation logic.',
                inputs: [
                    { id: 'logicName', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'previousWidget', label: 'Previous', type: 'object' },
                    { id: 'action', label: 'Direction', type: 'string' }
                ]
            },
            'EDGE-on-widget-created': {
                type: 'EDGE-on-widget-created',
                title: 'ON WIDGET CREATED',
                category: 'GUI',
                color: '#d97706',
                description: 'Fires after a runtime widget is created.',
                inputs: [
                    { id: 'logicName', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'action', label: 'Action', type: 'string' }
                ]
            },
            'EDGE-on-widget-destroyed': {
                type: 'EDGE-on-widget-destroyed',
                title: 'ON WIDGET DESTROYED',
                category: 'GUI',
                color: '#d97706',
                description: 'Fires before a runtime widget is removed.',
                inputs: [
                    { id: 'logicName', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'action', label: 'Action', type: 'string' }
                ]
            },
            'EDGE-input-axis-2d': {
                type: 'EDGE-input-axis-2d',
                title: 'INPUT AXIS 2D',
                category: 'GUI',
                color: '#d97706',
                description: 'Reads a 2D input axis for menu navigation.',
                inputs: [
                    { id: 'axis', label: 'Axis', type: 'string', inline: true },
                    { id: 'left', label: 'Left', type: 'string', inline: true, defaultValue: 'left' },
                    { id: 'right', label: 'Right', type: 'string', inline: true, defaultValue: 'right' },
                    { id: 'up', label: 'Up', type: 'string', inline: true, defaultValue: 'up' },
                    { id: 'down', label: 'Down', type: 'string', inline: true, defaultValue: 'down' }
                ],
                outputs: [
                    { id: 'axisValue', label: 'Axis', type: 'vec2' },
                    { id: 'x', label: 'X', type: 'float' },
                    { id: 'y', label: 'Y', type: 'float' }
                ]
            },
            'EDGE-repeat-input': {
                type: 'EDGE-repeat-input',
                title: 'REPEAT INPUT',
                category: 'GUI',
                color: '#d97706',
                description: 'Creates repeat pulses while an input action is held.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'action', label: 'Action', type: 'string', inline: true, defaultValue: 'down' },
                    { id: 'initialDelay', label: 'Delay ms', type: 'float', inline: true, defaultValue: 350 },
                    { id: 'interval', label: 'Interval ms', type: 'float', inline: true, defaultValue: 80 }
                ],
                outputs: [
                    { id: 'execOut', label: 'Pulse', type: 'exec' },
                    { id: 'active', label: 'Active', type: 'boolean' },
                    { id: 'pulse', label: 'Pulse', type: 'boolean' }
                ]
            },
            'EDGE-set-input-context': {
                type: 'EDGE-set-input-context',
                title: 'SET INPUT CONTEXT',
                category: 'GUI',
                color: '#d97706',
                description: 'Sets the current UI input context name.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'context', label: 'Context', type: 'string', inline: true, defaultValue: 'default' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-get-input-context': {
                type: 'EDGE-get-input-context',
                title: 'GET INPUT CONTEXT',
                category: 'GUI',
                color: '#d97706',
                description: 'Returns the current UI input context name.',
                outputs: [
                    { id: 'context', label: 'Context', type: 'string' }
                ]
            },
            'EDGE-push-ui-context': {
                type: 'EDGE-push-ui-context',
                title: 'PUSH UI CONTEXT',
                category: 'GUI',
                color: '#d97706',
                description: 'Pushes a UI context on the active context stack.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'context', label: 'Context', type: 'string', inline: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-pop-ui-context': {
                type: 'EDGE-pop-ui-context',
                title: 'POP UI CONTEXT',
                category: 'GUI',
                color: '#d97706',
                description: 'Pops the active UI context, optionally matching a name.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'context', label: 'Expected', type: 'string', inline: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'poppedContext', label: 'Context', type: 'string' }
                ]
            },
            'EDGE-get-active-ui-context': {
                type: 'EDGE-get-active-ui-context',
                title: 'GET ACTIVE UI CONTEXT',
                category: 'GUI',
                color: '#d97706',
                description: 'Returns the top UI context on the stack.',
                outputs: [
                    { id: 'context', label: 'Context', type: 'string' }
                ]
            },
            'EDGE-lock-widget-group': {
                type: 'EDGE-lock-widget-group',
                title: 'LOCK WIDGET GROUP',
                category: 'GUI',
                color: '#d97706',
                description: 'Locks focus navigation to one widget group.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'scope', label: 'Group', type: 'object' },
                    { id: 'scopeId', label: 'Group ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'success', label: 'Success', type: 'boolean' }
                ]
            },
            'EDGE-gui-world-position': {
                type: 'EDGE-gui-world-position',
                title: 'GUI WORLD POSITION',
                category: 'GUI',
                color: '#d97706',
                inputs: [
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    {
                        id: 'usePerspective',
                        label: 'Perspective',
                        type: 'toggle',
                        inline: true,
                        description:"Parallax adjust for perspective mode.",
                        rerenderOnChange: true,
                        defaultValue: false
                    },
                    {
                        id: 'perspectiveDistance',
                        label: 'Depth',
                        type: 'float',
                        inline: true,
                        defaultValue: 10,
                        min: 0.001,
                        description:"Distance from the camera",
                        visibleFor: { field: 'usePerspective', values: [true] }
                    }
                ],
                outputs: [
                    { id: 'position', label: 'Position', type: 'vec2' },
                    { id: 'mouse', label: 'Mouse', type: 'vec2' }
                ]
            },
            'EDGE-set-widget-text': {
                type: 'EDGE-set-widget-text',
                title: 'SET WIDGET TEXT',
                category: 'GUI',
                color: '#d97706',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'text', label: 'Text', type: 'string', inline: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-get-widget-text': {
                type: 'EDGE-get-widget-text',
                title: 'GET WIDGET TEXT',
                category: 'GUI',
                color: '#d97706',
                inputs: [
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true }
                ],
                outputs: [
                    { id: 'text', label: 'Text', type: 'string' }
                ]
            },
            'EDGE-get-widget-value': {
                type: 'EDGE-get-widget-value',
                title: 'GET WIDGET VALUE',
                category: 'GUI',
                color: '#d97706',
                inputs: [
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    {
                        id: 'valueType',
                        label: 'Value',
                        type: 'select',
                        inline: true,
                        options: ['Position X', 'Position Y', 'Width', 'Height', 'Rotation', 'Scale X', 'Scale Y', 'Opacity', 'Pivot X', 'Pivot Y', 'Text', 'Value', 'Checked', 'Active Tab', 'Active Option'],
                        defaultValue: 'Position X'
                    }
                ],
                outputs: [
                    { id: 'value', label: 'Value', type: 'any' }
                ]
            },
            'EDGE-set-widget-value': {
                type: 'EDGE-set-widget-value',
                title: 'SET WIDGET VALUE',
                category: 'GUI',
                color: '#d97706',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    {
                        id: 'valueType',
                        label: 'Value',
                        type: 'select',
                        inline: true,
                        options: ['Position X', 'Position Y', 'Width', 'Height', 'Rotation', 'Scale X', 'Scale Y', 'Opacity', 'Pivot X', 'Pivot Y', 'Text', 'Value', 'Checked', 'Active Tab', 'Active Option'],
                        defaultValue: 'Position X'
                    },
                    { id: 'value', label: 'Value', type: 'any', inline: true, defaultValue: 0 }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-set-widget-visible': {
                type: 'EDGE-set-widget-visible',
                title: 'SET WIDGET VISIBLE',
                category: 'GUI',
                color: '#d97706',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'visible', label: 'Visible', type: 'toggle', inline: true, defaultValue: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-set-widget-enabled': {
                type: 'EDGE-set-widget-enabled',
                title: 'SET WIDGET ENABLED',
                category: 'GUI',
                color: '#d97706',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    { id: 'enabled', label: 'Enabled', type: 'toggle', inline: true, defaultValue: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-gui-sprite': {
                type: 'EDGE-gui-sprite',
                title: 'SPRITE',
                category: 'GUI',
                color: '#d97706',
                inputs: [
                    {
                        id: 'execIn',
                        label: '',
                        type: 'exec',
                        visibleFor: {
                            field: 'action',
                            values: ['SET ANIMATION', 'SET SPRITE', 'FRAME RANGE', 'ANIMATION FPS', 'SET LOOP', 'SPRITE FLIP', 'SET FRAME', 'STOP ANIMATION', 'PAUSE / RESUME']
                        }
                    },
                    {
                        id: 'action',
                        label: 'Action',
                        type: 'select',
                        inline: true,
                        rerenderOnChange: true,
                        options: ['SET ANIMATION', 'SET SPRITE', 'FRAME RANGE', 'ANIMATION FPS', 'SET LOOP', 'SPRITE FLIP', 'GET CURRENT FRAME', 'SET FRAME', 'STOP ANIMATION', 'PAUSE / RESUME'],
                        defaultValue: 'SET ANIMATION'
                    },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    {
                        id: 'spritePath',
                        label: 'Sprite',
                        type: 'string',
                        inline: true,
                        placeholder: 'textures/ui/sprite.png',
                        guiTexturePicker: true,
                        visibleFor: { field: 'action', values: ['SET SPRITE'] }
                    },
                    {
                        id: 'animationName',
                        label: 'Animation',
                        type: 'string',
                        inline: true,
                        placeholder: 'idle',
                        visibleFor: {
                            field: 'action',
                            values: ['SET ANIMATION', 'FRAME RANGE', 'ANIMATION FPS', 'SET LOOP', 'GET CURRENT FRAME', 'SET FRAME', 'STOP ANIMATION', 'PAUSE / RESUME']
                        }
                    },
                    {
                        id: 'startFrame',
                        label: 'Start',
                        type: 'int',
                        inline: true,
                        defaultValue: 1,
                        min: 1,
                        step: 1,
                        visibleFor: { field: 'action', values: ['FRAME RANGE'] }
                    },
                    {
                        id: 'endFrame',
                        label: 'End',
                        type: 'int',
                        inline: true,
                        defaultValue: 1,
                        min: 1,
                        step: 1,
                        visibleFor: { field: 'action', values: ['FRAME RANGE'] }
                    },
                    {
                        id: 'fps',
                        label: 'FPS',
                        type: 'float',
                        inline: true,
                        defaultValue: 8,
                        min: 0.1,
                        step: 0.1,
                        visibleFor: { field: 'action', values: ['ANIMATION FPS'] }
                    },
                    {
                        id: 'loop',
                        label: 'Loop',
                        type: 'toggle',
                        inline: true,
                        defaultValue: true,
                        visibleFor: { field: 'action', values: ['SET LOOP'] }
                    },
                    {
                        id: 'flipX',
                        label: 'Flip X',
                        type: 'toggle',
                        inline: true,
                        defaultValue: false,
                        visibleFor: { field: 'action', values: ['SPRITE FLIP'] }
                    },
                    {
                        id: 'flipY',
                        label: 'Flip Y',
                        type: 'toggle',
                        inline: true,
                        defaultValue: false,
                        visibleFor: { field: 'action', values: ['SPRITE FLIP'] }
                    },
                    {
                        id: 'frame',
                        label: 'Frame',
                        type: 'int',
                        inline: true,
                        defaultValue: 1,
                        min: 1,
                        step: 1,
                        visibleFor: { field: 'action', values: ['SET FRAME'] }
                    },
                    {
                        id: 'mode',
                        label: 'Mode',
                        type: 'select',
                        inline: true,
                        options: ['Pause', 'Resume'],
                        defaultValue: 'Pause',
                        visibleFor: { field: 'action', values: ['PAUSE / RESUME'] }
                    }
                ],
                outputs: [
                    {
                        id: 'execOut',
                        label: '',
                        type: 'exec',
                        visibleFor: {
                            field: 'action',
                            values: ['SET ANIMATION', 'SET SPRITE', 'FRAME RANGE', 'ANIMATION FPS', 'SET LOOP', 'SPRITE FLIP', 'SET FRAME', 'STOP ANIMATION', 'PAUSE / RESUME']
                        }
                    },
                    { id: 'resultStartFrame', label: 'Start', type: 'int', visibleFor: { field: 'action', values: ['FRAME RANGE'] } },
                    { id: 'resultEndFrame', label: 'End', type: 'int', visibleFor: { field: 'action', values: ['FRAME RANGE'] } },
                    { id: 'resultFps', label: 'FPS', type: 'float', visibleFor: { field: 'action', values: ['ANIMATION FPS'] } },
                    { id: 'resultFrame', label: 'Frame', type: 'int', visibleFor: { field: 'action', values: ['GET CURRENT FRAME', 'SET FRAME'] } }
                ]
            },
            'EDGE-gui-progress-bar': {
                type: 'EDGE-gui-progress-bar',
                title: 'PROGRESS BAR',
                category: 'GUI',
                color: '#d97706',
                inputs: [
                    {
                        id: 'execIn',
                        label: '',
                        type: 'exec',
                        visibleFor: {
                            field: 'action',
                            values: ['SET PERCENT', 'SET MIN', 'SET MAX']
                        }
                    },
                    {
                        id: 'action',
                        label: 'Action',
                        type: 'select',
                        inline: true,
                        rerenderOnChange: true,
                        options: ['GET PERCENT', 'SET PERCENT', 'GET FILL END', 'SET MIN', 'SET MAX'],
                        optionDescriptions: {
                            'GET FILL END': 'Returns a Vector2 with the X/Y position at the end of the progress bar fill.',
                            'GET PERCENT': 'Get the percentage from the progress bar.'
                        },
                        defaultValue: 'GET PERCENT'
                    },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    {
                        id: 'percent',
                        label: 'Percent',
                        type: 'float',
                        inline: true,
                        defaultValue: 1,
                        min: 0,
                        max: 1,
                        step: 0.01,
                        description: 'Normalized fill amount from 0 to 1.',
                        visibleFor: { field: 'action', values: ['SET PERCENT'] }
                    },
                    {
                        id: 'minValue',
                        label: 'Min',
                        type: 'float',
                        inline: true,
                        defaultValue: 0,
                        visibleFor: { field: 'action', values: ['SET MIN'] }
                    },
                    {
                        id: 'maxValue',
                        label: 'Max',
                        type: 'float',
                        inline: true,
                        defaultValue: 1,
                        visibleFor: { field: 'action', values: ['SET MAX'] }
                    }
                ],
                outputs: [
                    {
                        id: 'execOut',
                        label: '',
                        type: 'exec',
                        visibleFor: {
                            field: 'action',
                            values: ['SET PERCENT', 'SET MIN', 'SET MAX']
                        }
                    },
                    {
                        id: 'resultPercent',
                        label: 'Percent',
                        type: 'float',
                        visibleFor: { field: 'action', values: ['GET PERCENT'] }
                    },
                    {
                        id: 'fillEnd',
                        label: 'Fill End',
                        type: 'vec2',
                        visibleFor: { field: 'action', values: ['GET FILL END'] }
                    }
                ]
            },
            'EDGE-gui-switch': {
                type: 'EDGE-gui-switch',
                title: 'SWITCH',
                category: 'GUI',
                color: '#d97706',
                inputs: [
                    {
                        id: 'execIn',
                        label: '',
                        type: 'exec',
                        visibleFor: { field: 'action', values: ['SET VALUE'] }
                    },
                    {
                        id: 'action',
                        label: 'Action',
                        type: 'select',
                        inline: true,
                        rerenderOnChange: true,
                        options: ['GET VALUE', 'SET VALUE'],
                        defaultValue: 'GET VALUE'
                    },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    {
                        id: 'value',
                        label: 'Value',
                        type: 'toggle',
                        inline: true,
                        defaultValue: true,
                        visibleFor: { field: 'action', values: ['SET VALUE'] }
                    }
                ],
                outputs: [
                    {
                        id: 'execOut',
                        label: '',
                        type: 'exec',
                        visibleFor: { field: 'action', values: ['SET VALUE'] }
                    },
                    {
                        id: 'resultValue',
                        label: 'Value',
                        type: 'boolean',
                        visibleFor: { field: 'action', values: ['GET VALUE'] }
                    }
                ]
            },
            'EDGE-gui-slider': {
                type: 'EDGE-gui-slider',
                title: 'SLIDER',
                category: 'GUI',
                color: '#d97706',
                inputs: [
                    {
                        id: 'execIn',
                        label: '',
                        type: 'exec',
                        visibleFor: { field: 'action', values: ['SET PERCENT'] }
                    },
                    {
                        id: 'action',
                        label: 'Action',
                        type: 'select',
                        inline: true,
                        rerenderOnChange: true,
                        options: ['GET PERCENT', 'SET PERCENT'],
                        defaultValue: 'GET PERCENT'
                    },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    {
                        id: 'percent',
                        label: 'Percent',
                        type: 'float',
                        inline: true,
                        defaultValue: 1,
                        min: 0,
                        max: 1,
                        step: 0.01,
                        description: 'Normalized slider value from 0 to 1.',
                        visibleFor: { field: 'action', values: ['SET PERCENT'] }
                    }
                ],
                outputs: [
                    {
                        id: 'execOut',
                        label: '',
                        type: 'exec',
                        visibleFor: { field: 'action', values: ['SET PERCENT'] }
                    },
                    {
                        id: 'resultPercent',
                        label: 'Percent',
                        type: 'float',
                        visibleFor: { field: 'action', values: ['GET PERCENT'] }
                    }
                ]
            },
            'EDGE-gui-grid-layout': {
                type: 'EDGE-gui-grid-layout',
                title: 'GRID LAYOUT',
                category: 'GUI',
                color: '#d97706',
                inputs: [
                    {
                        id: 'action',
                        label: 'Action',
                        type: 'select',
                        inline: true,
                        rerenderOnChange: true,
                        options: ['GET CHILD COUNT', 'GET CHILD BY INDEX', 'GET CHILD BY NAME'],
                        optionDescriptions: {
                            'GET CHILD COUNT': 'Returns how many visible direct children the Grid Layout currently has.',
                            'GET CHILD BY INDEX': 'Returns a direct child widget by its zero-based order inside the Grid Layout.',
                            'GET CHILD BY NAME': 'Returns a direct child widget by name, logic name, or ID.'
                        },
                        defaultValue: 'GET CHILD COUNT'
                    },
                    { id: 'widget', label: 'Widget', type: 'object' },
                    { id: 'widgetId', label: 'ID', type: 'string', inline: true, guiWidgetIdPicker: true },
                    {
                        id: 'index',
                        label: 'Index',
                        type: 'int',
                        inline: true,
                        defaultValue: 0,
                        visibleFor: { field: 'action', values: ['GET CHILD BY INDEX'] }
                    },
                    {
                        id: 'name',
                        label: 'Name',
                        type: 'string',
                        inline: true,
                        visibleFor: { field: 'action', values: ['GET CHILD BY NAME'] }
                    }
                ],
                outputs: [
                    {
                        id: 'count',
                        label: 'Count',
                        type: 'int',
                        visibleFor: { field: 'action', values: ['GET CHILD COUNT'] }
                    },
                    {
                        id: 'child',
                        label: 'Child',
                        type: 'object',
                        visibleFor: { field: 'action', values: ['GET CHILD BY INDEX', 'GET CHILD BY NAME'] }
                    }
                ]
            },
            'EDGE-manage-interface': {
                type: 'EDGE-manage-interface',
                title: 'MANAGE INTERFACE',
                category: 'GUI',
                color: '#d97706',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'action', label: 'Action', type: 'select', inline: true, options: ['set', 'add', 'remove'], defaultValue: 'set' },
                    { id: 'interfaceName', label: 'Interface', type: 'string', inline: true, guiInterfacePicker: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-set-cursor-visible': {
                type: 'EDGE-set-cursor-visible',
                title: 'HIDE/SHOW CURSOR',
                category: 'GUI',
                color: '#d97706',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'visible', label: 'Visible', type: 'toggle', inline: true, defaultValue: true }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-group-inputs': {
                type: 'EDGE-group-inputs',
                title: 'INPUTS',
                category: 'Groups',
                color: '#16a085',
                outputs: [],
                hiddenFromMenu: true,
                notice: {
                    type: 'info',
                    title: 'Group Boundary',
                    text: 'Connect outputs to internal inputs.'
                }
            },
            'EDGE-group-outputs': {
                type: 'EDGE-group-outputs',
                title: 'OUTPUTS',
                category: 'Groups',
                color: '#16a085',
                inputs: [],
                hiddenFromMenu: true,
                notice: {
                    type: 'info',
                    title: 'Group Boundary',
                    text: 'Connect internal outputs to inputs.'
                }
            },
            'EDGE-set-cursor': {
                type: 'EDGE-set-cursor',
                title: 'SET CURSOR',
                category: 'GUI',
                color: '#d97706',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'texture', label: 'Texture', type: 'string', inline: true, placeholder: 'textures/cursor.png' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-set-mouse-position': {
                type: 'EDGE-set-mouse-position',
                title: 'SET CURSOR POSITION',
                category: 'GUI',
                color: '#d97706',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'x', label: 'X', type: 'float', inline: true, defaultValue: 0 },
                    { id: 'y', label: 'Y', type: 'float', inline: true, defaultValue: 0 }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-get-mouse-position': {
                type: 'EDGE-get-mouse-position',
                title: 'GET CURSOR POSITION',
                category: 'GUI',
                color: '#d97706',
                outputs: [
                    { id: 'x', label: 'X', type: 'float' },
                    { id: 'y', label: 'Y', type: 'float' }
                ]
            },
            'EDGE-set-state': {
                type: 'EDGE-set-state',
                title: 'SET STATE',
                category: 'Flow',
                color: '#8e44ad',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    {
                        id: 'target',
                        label: 'Object',
                        type: 'object',
                        description: 'Optional target object. When connected, switches state on that object logic.'
                    },
                    {
                        id: 'logicPath',
                        label: 'Logic',
                        type: 'string',
                        inline: true,
                        setStateLogicPicker: true,
                        placeholder: 'player.logic',
                        visibleWhenLinked: { port: 'target' },
                        description: 'Optional .logic name/path from the target object. If empty, uses the first attached logic.'
                    },
                    {
                        id: 'state',
                        label: 'State Name',
                        type: 'string',
                        inline: true,
                        setStateStatePicker: true
                    }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-set-global-state': {
                type: 'EDGE-set-global-state',
                title: 'SET GLOBAL STATE',
                description: 'Changes the active global logic state by name.',
                category: 'Flow',
                color: '#8e44ad',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    {
                        id: 'state',
                        label: 'State Name',
                        type: 'string',
                        inline: true,
                        setStateStatePicker: true
                    }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-get-state': {
                type: 'EDGE-get-state',
                title: 'GET STATE',
                category: 'Flow',
                color: '#8e44ad',
                inputs: [
                    {
                        id: 'target',
                        label: 'Object',
                        type: 'object',
                        description: 'Optional target object. When connected, reads state from that object logic.'
                    },
                    {
                        id: 'logicPath',
                        label: 'Logic',
                        type: 'string',
                        inline: true,
                        setStateLogicPicker: true,
                        placeholder: 'player.logic',
                        visibleWhenLinked: { port: 'target' },
                        description: 'Optional .logic name/path from the target object. If empty, uses the first attached logic.'
                    }
                ],
                outputs: [
                    { id: 'state', label: 'State', type: 'string' }
                ]
            },
            'EDGE-get-global-state': {
                type: 'EDGE-get-global-state',
                title: 'GET GLOBAL STATE',
                description: 'Outputs the current global logic state name.',
                category: 'Flow',
                color: '#8e44ad',
                outputs: [
                    { id: 'state', label: 'State', type: 'string' }
                ]
            },
            'EDGE-character-controller': {
                type: 'EDGE-character-controller',
                title: 'CHARACTER CONTROLLER',
                category: 'Character',
                color: '#e67e22',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Player', type: 'object', description: 'The Player Character to move' },
                    { id: 'horizontal', label: 'Horiz. Axis', type: 'object', inline: true, inputMappingPicker: true, inputMappingKind: 'Axis', description: 'Raw String Input (e.g Horizontal) or Float Link' },
                    { id: 'vertical', label: 'Vert. Axis', type: 'object', inline: true, inputMappingPicker: true, inputMappingKind: 'Axis', description: 'Raw String Input (e.g Vertical) or Float Link' },
                    { id: 'moveSpeed', label: 'Move Speed', type: 'float', inline: true, defaultValue: 5.0, description: 'Movement Velocity' },
                    { id: 'relativeBy', label: 'Relative By', type: 'object', description: 'Optional: Object to make movement relative to (e.g Camera). Use \"@camera\" for active camera.' },
                    { id: 'rootMotionBone', label: 'Root Motion Bone', type: 'string', inline: true, defaultValue: '', placeholder: 'Root', description: 'Optional bone whose animated movement along the world ground plane moves the character through collisions.' },
                    { id: 'forwardAxis', label: 'Forward Axis', type: 'select', inline: true, options: ['+Z', '-Z', '+X', '-X', '+Y', '-Y'], description: 'Mesh default facing direction' },
                    { id: 'turnSpeed', label: 'Turn Speed', type: 'float', inline: true, defaultValue: 10.0, description: 'How fast the character turns to face movement' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-car': {
                type: 'EDGE-car',
                title: 'CAR',
                description: 'Drive a four-wheel car. Chassis becomes Dynamic; wheel objects mark wheel centers and act as visual wheels. Connect once from Start or every frame from Update.',
                category: 'Vehicle',
                color: '#d9822b',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'chassis', label: 'Chassis', type: 'object', description: 'Car body/lataria. The node creates a Dynamic rigid body if needed.' },
                    { id: 'frontLeft', label: 'Front Left', type: 'object', description: 'Visual wheel object at the front-left wheel center. Optional: position is estimated from chassis.' },
                    { id: 'frontRight', label: 'Front Right', type: 'object', description: 'Visual wheel object at the front-right wheel center.' },
                    { id: 'rearLeft', label: 'Rear Left', type: 'object', description: 'Visual wheel object at the rear-left wheel center.' },
                    { id: 'rearRight', label: 'Rear Right', type: 'object', description: 'Visual wheel object at the rear-right wheel center.' },
                    { id: 'horizontal', label: 'Horizontal', type: 'object', inline: true, inputMappingPicker: true, inputMappingKind: 'Axis', defaultValue: 'horizontal', description: 'Steering axis, -1 to 1. Defaults to the project horizontal mapping.' },
                    { id: 'vertical', label: 'Vertical', type: 'object', inline: true, inputMappingPicker: true, inputMappingKind: 'Axis', defaultValue: 'vertical', description: 'Throttle/reverse axis, -1 to 1. Defaults to the project vertical mapping.' },
                    { id: 'handbrake', label: 'Handbrake', type: 'object', inline: true, inputMappingPicker: true, inputMappingKind: 'Action', defaultValue: '', description: 'Action or Boolean. When empty, Space is used.' },
                    { id: 'automatic', label: 'Automatic', type: 'toggle', inline: true, defaultValue: true },
                    { id: 'shiftUp', label: 'Shift Up', type: 'object', inline: true, inputMappingPicker: true, inputMappingKind: 'Action', defaultValue: '', description: 'Manual shift up. When empty, E is used.' },
                    { id: 'shiftDown', label: 'Shift Down', type: 'object', inline: true, inputMappingPicker: true, inputMappingKind: 'Action', defaultValue: '', description: 'Manual shift down. When empty, Q is used.' },
                    { id: 'forwardAxis', label: 'Forward', type: 'select', inline: true, options: ['-Z', '+Z'], defaultValue: '-Z', description: 'Chassis local forward direction. Front wheels should be on this side.' },
                    { id: 'wheelRadius', label: 'Wheel Radius', type: 'float', inline: true, defaultValue: 0.4, min: 0.01 },
                    { id: 'suspensionLength', label: 'Suspension', type: 'float', inline: true, defaultValue: 0.3, min: 0.01 },
                    { id: 'suspensionStiffness', label: 'Spring', type: 'float', inline: true, defaultValue: 80, min: 0 },
                    { id: 'suspensionDamping', label: 'Damping', type: 'float', inline: true, defaultValue: 8, min: 0 },
                    { id: 'rollStrength', label: 'Body Roll', type: 'float', inline: true, defaultValue: 3, min: 0, description: 'How much the chassis leans sideways in a turn. Zero disables the extra roll moment.' },
                    { id: 'grip', label: 'Wheel Grip', type: 'float', inline: true, defaultValue: 10, min: 0, description: 'Traction of all four wheels against the ground. Higher values grip more; lower values allow more sliding.' },
                    { id: 'maxSpeed', label: 'Max Speed', type: 'float', inline: true, defaultValue: 30, min: 0.1, description: 'Maximum forward/reverse speed in meters per second.' },
                    { id: 'acceleration', label: 'Acceleration', type: 'float', inline: true, defaultValue: 8, min: 0, description: 'Approximate acceleration in meters per second squared.' },
                    { id: 'brakeForce', label: 'Brake Force', type: 'float', inline: true, defaultValue: 1200, min: 0 },
                    { id: 'handbrakeForce', label: 'Handbrake Force', type: 'float', inline: true, defaultValue: 2500, min: 0 },
                    { id: 'maxSteering', label: 'Steer Angle', type: 'float', inline: true, defaultValue: 0.55, min: 0, description: 'Maximum front-wheel steering angle in radians.' },
                    { id: 'steerSpeed', label: 'Steer Speed', type: 'float', inline: true, defaultValue: 4, min: 0, description: 'How quickly steering reaches the target angle.' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' },
                    { id: 'speed', label: 'Speed (m/s)', type: 'float', description: 'Horizontal chassis speed in meters per second.' },
                    { id: 'speedKmh', label: 'Speed (km/h)', type: 'float', description: 'Horizontal chassis speed in kilometers per hour.' },
                    { id: 'actualAcceleration', label: 'Actual Acceleration', type: 'float', description: 'Measured signed forward acceleration in meters per second squared.' },
                    { id: 'throttle', label: 'Throttle', type: 'float', description: 'Current accelerator/reverse input, from -1 to 1.' },
                    { id: 'engineRPM', label: 'Engine RPM', type: 'float', description: 'Estimated engine revolutions per minute, including gear changes and throttle.' },
                    { id: 'gear', label: 'Gear', type: 'int', description: 'Current forward gear, or -1 while reversing.' },
                    { id: 'slipAngle', label: 'Slip Angle', type: 'float', description: 'Signed sideways motion angle in degrees, from -90 to 90. Near zero for straight forward or reverse movement.' },
                    { id: 'grounded', label: 'Grounded', type: 'boolean', description: 'True when at least one wheel touches the ground.' },
                    { id: 'wheelContacts', label: 'Wheel Contacts', type: 'int', description: 'Number of wheels touching the ground, from 0 to 4.' }
                ]
            },
            'EDGE-set-angular-velocity': {
                type: 'EDGE-set-angular-velocity',
                title: 'SET ANGULAR VELOCITY',
                category: 'Transform',
                color: DEFAULT_LOGIC_NODE_BLUE,
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'targetName', label: 'Object', type: 'object', description: 'The physics object to rotate' },
                    { id: 'velocity', label: 'Velocity', type: 'vec3', inline: true, description: 'Target angular velocity (radians/s)' },
                    { id: 'isLocal', label: 'Local', type: 'toggle', inline: true, description: 'If true, rotation axis is relative to object rotation' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-jump': {
                type: 'EDGE-jump',
                title: 'JUMP',
                category: 'Character',
                color: DEFAULT_LOGIC_NODE_BLUE,
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Object', type: 'object', description: 'The physics object to jump' },
                    { id: 'jumpForce', label: 'Jump Force', type: 'float', inline: true, defaultValue: 5.0 },
                    { id: 'maxJumps', label: 'Max Jumps', type: 'int', inline: true, defaultValue: 1 }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-3rd-person-camera': {
                type: 'EDGE-3rd-person-camera',
                title: 'GAME CAMERA',
                category: 'Character',
                color: '#16a085',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Camera', type: 'object', description: 'The Scene Camera Object to control' },
                    { id: 'player', label: 'Player', type: 'object', description: 'The Player Character/Target to orbit around' },
                    { id: 'mode', label: 'Mode', type: 'select', inline: true, options: ['Dynamic', 'Fixed Angle'], defaultValue: 'Dynamic', rerenderOnChange: true,
                        description: 'Dynamic orbits with look input; Fixed Angle follows from a constant angle.' },
                    { id: 'axisX', label: 'Axis X', type: 'object', inline: true, inputMappingPicker: true, inputMappingKind: 'Axis', visibleFor: { field: 'mode', values: ['Dynamic'] }, description: 'Raw String Input Name (e.g mouseX) or Float Logic Link' },
                    { id: 'axisY', label: 'Axis Y', type: 'object', inline: true, inputMappingPicker: true, inputMappingKind: 'Axis', visibleFor: { field: 'mode', values: ['Dynamic'] }, description: 'Raw String Input Name (e.g mouseY) or Float Logic Link' },
                    { id: 'baseDist', label: 'Base Distance', type: 'float', inline: true, defaultValue: 5.0, description: 'Distance from the player in either camera mode.' },
                    { id: 'smooth', label: 'Smooth', type: 'float', inline: true, defaultValue: 0, min: 0, step: 0.05,
                        description: 'Player follow lag in seconds. 0 follows immediately; orbit rotation stays responsive.' },
                    { id: 'sensX', label: 'Sens. X', type: 'float', inline: true, defaultValue: 1.0, visibleFor: { field: 'mode', values: ['Dynamic'] }, description: 'Horizontal Mouse Sensitivity' },
                    { id: 'sensY', label: 'Sens. Y', type: 'float', inline: true, defaultValue: 1.0, visibleFor: { field: 'mode', values: ['Dynamic'] }, description: 'Vertical Mouse Sensitivity' },
                    { id: 'yOffset', label: 'Height Adjust', type: 'float', inline: true, defaultValue: 1.0, description: 'Vertical offset applied to player focus point' },
                    { id: 'camOffset', label: 'Cam offset adjust', type: 'vec2', inline: true, defaultValue: { x: 0, y: 0 }, axisLabels: { x: 'H', y: 'V' }, visibleFor: { field: 'lookAtPlayer', values: [true] }, description: 'Framing offset relative to camera axes (H = horizontal, V = vertical)' },
                    { id: 'pitchLimits', label: 'X Angle (°)', type: 'vec2', inline: true, defaultValue: { x: -90, y: 90 },
                        min: -180, max: 180, axisLabels: { x: 'Min', y: 'Max' }, visibleFor: { field: 'mode', values: ['Dynamic'] },
                        description: 'Vertical tilt limits relative to the horizon. Negative looks from below; positive looks from above.' },
                    { id: 'yawLimits', label: 'Z Angle (°)', type: 'vec2', inline: true, defaultValue: { x: -180, y: 180 },
                        min: -180, max: 180, axisLabels: { x: 'Min', y: 'Max' }, visibleFor: { field: 'mode', values: ['Dynamic'] },
                        description: 'Horizontal orbit limits relative to the starting heading. -180 to 180 allows continuous rotation.' },
                    { id: 'invX', label: 'Invert X', type: 'toggle', inline: true, defaultValue: false, visibleFor: { field: 'mode', values: ['Dynamic'] }, description: 'Invert Horizontal Look Direction' },
                    { id: 'invY', label: 'Invert Y', type: 'toggle', inline: true, defaultValue: false, visibleFor: { field: 'mode', values: ['Dynamic'] }, description: 'Invert Vertical Look Direction' },
                    { id: 'lookAtPlayer', label: 'Look at Player', type: 'toggle', inline: true, defaultValue: true, rerenderOnChange: true,
                        description: 'Face the player while following. When off, keep the camera direction from the start of play.' },
                    { id: 'colTag', label: 'Col. Tag', type: 'string', inline: true, tagPicker: true, defaultValue: '', description: 'Collision Tag for raycast Anti-Clipping (e.g Use \"static\" to collide against all map terrain)' },
                    { id: 'collisionDistance', label: 'Col. Distance', type: 'float', inline: true, defaultValue: 0.3, description: 'Clearance kept between the camera and collision geometry. Smaller values allow the camera closer to surfaces.' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-set-camera': {
                type: 'EDGE-set-camera',
                title: 'SET CAMERA',
                category: 'Scene',
                color: '#16a085',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Camera', type: 'object', description: 'Camera object that becomes the active game view camera.' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },

            // ?????? Logic gates ?????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????
            'EDGE-and': {
                type: 'EDGE-and',
                title: 'AND',
                category: 'Logic',
                color: '#2980b9',
                dynamic: true,
                dynamicPort: { side: 'input', type: 'object', label: 'In' },
                outputs: [
                    { id: 'output', label: 'Result', type: 'boolean' }
                ]
            },
            'EDGE-or': {
                type: 'EDGE-or',
                title: 'OR',
                category: 'Logic',
                color: '#8e44ad',
                dynamic: true,
                dynamicPort: { side: 'input', type: 'object', label: 'In' },
                outputs: [
                    { id: 'output', label: 'Result', type: 'boolean' }
                ]
            },
            'EDGE-not': {
                type: 'EDGE-not',
                title: 'NOT',
                category: 'Logic',
                color: '#c0392b',
                inputs: [
                    { id: 'input', label: 'In', type: 'object' }
                ],
                outputs: [
                    { id: 'output', label: 'Result', type: 'boolean' }
                ]
            },
            'EDGE-run-logic': {
                type: 'EDGE-run-logic',
                title: 'RUN LOGIC',
                category: 'Logic',
                color: '#2c7be5',
                description: 'Runs another .logic asset once on this object or an optional target object. The logic asset is cached per node and target.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Target', type: 'object', description: 'Optional object that should run the logic. Empty uses this object.' },
                    { id: 'logicPath', label: 'Logic', type: 'logic', inline: true, placeholder: 'logics/action.logic', description: 'Project .logic file to execute.' }
                ],
                outputs: [
                    { id: 'success', label: 'Success', type: 'boolean' },
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-run-script': {
                type: 'EDGE-run-script',
                title: 'RUN SCRIPT',
                category: 'Logic',
                color: '#2c7be5',
                description: 'Runs a function from a project JavaScript or compiled Python script once on this object or an optional target object.',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' },
                    { id: 'target', label: 'Target', type: 'object', description: 'Optional object used as the script host. Empty uses this object.' },
                    { id: 'scriptPath', label: 'Script', type: 'script', inline: true, placeholder: 'scripts/action.js', description: 'Project .js or .py file to execute.' },
                    { id: 'methodName', label: 'Function', type: 'string', inline: true, defaultValue: 'start', placeholder: 'start', scriptFunctionPicker: true, description: 'Function to call from the selected script.' }
                ],
                outputs: [
                    { id: 'success', label: 'Success', type: 'boolean' },
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-and-flow': {
                type: 'EDGE-and-flow',
                title: 'AND',
                category: 'Flow',
                color: '#2980b9',
                description: 'Pulses Out when A and B both receive event pulses in the same update window.',
                inputs: [
                    { id: 'execA', label: 'A', type: 'exec' },
                    { id: 'execB', label: 'B', type: 'exec' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-or-flow': {
                type: 'EDGE-or-flow',
                title: 'OR',
                description: 'Continues execution when at least one input condition is true.',
                category: 'Flow',
                color: '#8e44ad',
                inputs: [
                    { id: 'execA', label: 'A', type: 'exec' },
                    { id: 'execB', label: 'B', type: 'exec' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-not-flow': {
                type: 'EDGE-not-flow',
                title: 'NOT',
                description: 'Inverts a boolean condition before continuing execution.',
                category: 'Flow',
                color: '#c0392b',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' }
                ],
                outputs: [
                    { id: 'execOut', label: '', type: 'exec' }
                ]
            },
            'EDGE-sequence': {
                type: 'EDGE-sequence',
                title: 'SEQUENCE',
                description: 'Runs multiple exec outputs in order from one input pulse.',
                category: 'Flow',
                color: '#1abc9c',
                inputs: [
                    { id: 'execIn', label: '', type: 'exec' }
                ],
                dynamic: true,
                dynamicMinPorts: 1,
                dynamicPort: { side: 'output', type: 'exec', label: '' }
            },
            'EDGE-case': {
                type: 'EDGE-case',
                title: 'CASE',
                description: 'Compares an input value against cases and fires the matching output.',
                category: 'Flow',
                color: '#16a085',
                inputs: [
                    { id: 'value', label: 'Value', type: 'any' }
                ],
                outputs: [
                    { id: 'default', label: 'Default', type: 'boolean' }
                ],
                dynamic: true,
                dynamicMinPorts: 1,
                dynamicPort: { side: 'output', type: 'boolean', label: 'Case' }
            }
        };
        this.customConfigs = {};
        Object.values(this.configs).forEach((config) => {
            if (config && config.category === 'Events') {
                config.color = DEFAULT_EVENT_NODE_COLOR;
            }
        });
        this._applySelfFallbackMetadata(this.configs);
        this._normalizeExecLabelMap(this.configs);
    }

    _applySelfFallbackMetadata(configMap) {
        if (!configMap || typeof configMap !== 'object') return;
        Object.entries(SELF_FALLBACK_INPUTS).forEach(([nodeType, portIds]) => {
            const config = configMap[nodeType];
            if (!config || !Array.isArray(config.inputs)) return;
            const fallbackPorts = new Set(portIds);
            config.inputs.forEach((port) => {
                if (port && fallbackPorts.has(port.id)) port.selfFallback = true;
            });
        });
    }

    _normalizeExecPortLabels(config) {
        if (!config || typeof config !== 'object') return;

        const normalizePorts = (ports) => {
            if (!Array.isArray(ports)) return;
            ports.forEach((port) => {
                if (!port || typeof port !== 'object' || port.type !== 'exec') return;
                const id = String(port.id || '').toLowerCase();
                const hasLabel = port.label !== undefined && String(port.label).trim() !== '';
                if (hasLabel) return;
                if (id === 'execin') port.label = 'In';
                else if (id === 'execout') port.label = 'Out';
            });
        };

        normalizePorts(config.inputs);
        normalizePorts(config.outputs);
    }

    _normalizeExecLabelMap(configMap) {
        if (!configMap || typeof configMap !== 'object') return;
        Object.values(configMap).forEach((config) => this._normalizeExecPortLabels(config));
    }

    setCustomConfigs(configs = {}) {
        this.customConfigs = (configs && typeof configs === 'object') ? { ...configs } : {};
        this._applySelfFallbackMetadata(this.customConfigs);
        this._normalizeExecLabelMap(this.customConfigs);
    }

    getConfig(type) {
        const config = this.customConfigs[type] || this.configs[type];
        this._normalizeExecPortLabels(config);
        return config;
    }

    getAllConfigs() {
        this._normalizeExecLabelMap(this.configs);
        this._normalizeExecLabelMap(this.customConfigs);
        return [...Object.values(this.configs), ...Object.values(this.customConfigs)];
    }
}
