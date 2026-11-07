export default {
  base: '/Documentation/site/docs/.vitepress/dist/',
  title: 'EDGE Docs',
  description: 'Official documentation for EDGE (Easy Design Game Engine)',
  lastUpdated: true,
  cleanUrls: true,
  themeConfig: {
    nav: [],
    sidebar: [
      {
        text: 'Getting Started',
        items: [
          { text: 'Project Structure', link: '/getting-started/project-structure' },
          { text: 'First Scene', link: '/getting-started/first-scene' }
        ]
      },
      {
        text: 'Editor',
        items: [
          { text: 'Overview and Workflow', link: '/editor/overview' },
          { text: 'Database Editor', link: '/editor/database-editor' },
          { text: 'Android APK Export', link: '/editor/android-build' },
          { text: '3D View Navigation and UI', link: '/editor/3d-view-navigation' },
          { text: 'Logic Editor Concepts', link: '/editor/logic-editor' },
          { text: 'Action Editor', link: '/editor/action-editor' },
          { text: 'GUI Editor Overview', link: '/editor/gui-editor-overview' },
          { text: 'GUI Editor Workflow', link: '/editor/gui-editor-workflow' },
          { text: '3D Viewer Widget', link: '/editor/3d-viewer' },
          { text: 'Directional Pad', link: '/editor/directional-pad' },
          { text: 'Gesture Pad', link: '/editor/gesture-pad' },
          { text: 'UI Selector', link: '/editor/ui-selector' },
          { text: 'GUI Components and States', link: '/editor/gui-components-and-states' },
          { text: 'GUI Runtime Integration', link: '/editor/gui-runtime-integration' }
        ]
      },
      {
        text: 'Engine',
        items: [
          { text: 'Architecture', link: '/engine/architecture' },
          { text: 'GameObjects', link: '/engine/game-objects' },
          { text: 'Scene Settings', link: '/engine/scene-settings' },
          { text: 'Lights', link: '/engine/lights' },
          { text: 'Materials', link: '/engine/materials' },
          { text: 'Textures', link: '/engine/textures' },
          { text: 'Animation', link: '/engine/animation' },
          { text: 'Physics', link: '/engine/physics' },
          { text: 'Prefabs', link: '/engine/prefabs' }
        ]
      },
      {
        text: 'Shader Nodes',
        items: [
          { text: 'Overview', link: '/shader-nodes/index' },
          { text: 'Flipbook', link: '/shader-nodes/flipbook' },
          { text: 'Map Range', link: '/shader-nodes/map-range' },
          { text: 'Water Ripple', link: '/shader-nodes/water-ripple' }
        ]
      },
      {
        text: 'Nodes',
        items: [
          { text: 'Overview', link: '/nodes/index' },
          { text: 'Flow and State Nodes', link: '/nodes/flow' },
          { text: 'Transform and Movement Nodes', link: '/nodes/transform' },
          { text: 'Animation Nodes', link: '/nodes/animation' },
          { text: 'Sprite object Nodes', link: '/nodes/sprite-object' },
          { text: 'Physics and Collision Nodes', link: '/nodes/physics' },
          { text: 'Vehicle Node', link: '/nodes/vehicle' },
          { text: 'Sensing and Conditions Nodes', link: '/nodes/sensing-conditions' },
          { text: 'Audio, VFX, and Spawn Nodes', link: '/nodes/audio-vfx' }
        ]
      },
      {
        text: 'JavaScript',
        items: [
          { text: 'JavaScript Overview', link: '/scripting/logic-api' },
          { text: 'Script Attachments and Functions', link: '/scripting/script-attachments' },
          { text: 'Native Script State Machine', link: '/scripting/state-machine' },
          { text: 'GameObject API Reference', link: '/scripting/api-gameobject' },
          { text: 'Animation API Reference', link: '/scripting/api-animation' },
          { text: 'Audio API Reference', link: '/scripting/api-audio' },
          { text: 'Camera API Reference', link: '/scripting/api-camera' },
          { text: 'Character API Reference', link: '/scripting/api-character' },
          { text: 'System API Reference', link: '/scripting/api-system' },
          { text: 'Input, Time and Script Context', link: '/scripting/api-input-time-context' },
          { text: 'GUI API Reference', link: '/scripting/api-gui' },
          { text: 'Dynamic GUI Widgets', link: '/scripting/api-gui-dynamic-widgets' },
          { text: 'Practical Recipes', link: '/scripting/practical-recipes' },
          { text: 'Lifecycle and Events', link: '/scripting/events-lifecycle' }
        ]
      },
      {
        text: 'Python',
        items: [
          { text: 'Overview and Setup', link: '/python/index' },
          { text: 'Context, Lifecycle and Functions', link: '/python/context-lifecycle' },
          { text: 'Native Script State Machine', link: '/scripting/state-machine' },
          { text: 'Gameplay API Examples', link: '/python/gameplay-api' },
          { text: 'Sprite object API', link: '/python/sprite-object' },
          { text: 'GUI and Widgets', link: '/python/gui' },
          { text: 'Widget Property Reference', link: '/python/widget-properties' }
        ]
      },
      {
        text: 'Assets',
        items: [
          { text: 'Import Pipeline', link: '/assets/import-pipeline' },
          { text: 'Prefab Spawn and Pooling', link: '/assets/prefab-spawn-pooling' },
          { text: 'Hot Reload (Editor Only)', link: '/assets/hot-reload' }
        ]
      },
      {
        text: 'Troubleshooting',
        items: [
          { text: 'Performance Guidelines', link: '/troubleshooting/performance' }
        ]
      },
      
    ],
    socialLinks: [],
    search: {
      provider: 'local'
    }
  }
};
