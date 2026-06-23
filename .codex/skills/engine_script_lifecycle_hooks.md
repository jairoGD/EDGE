# Engine JS Script Lifecycle Hooks

<description>
Critical instructions for adding new lifecycle hooks or event listeners to JavaScript logic scripts in the game engine.
</description>

If you are an agent tasked with adding a **new event hook** or **lifecycle method** to the engine (e.g., `onPlayerDeath`, `onCustomEvent`, etc.) that should be callable on custom user JS scripts, **YOU MUST** explicitly export that function name in `Engine.js`.

### The Problem
When the engine executes flat JavaScript scripts (compiled via `runScriptSource`), it uses a proxy to inject scope and then explicitly captures and returns specific lifecycle methods to be stored in `script.instance`.
If a function name is NOT explicitly returned in this object, the Engine will never see it, and checks like `typeof script.instance.myNewEvent === 'function'` will silently fail, causing the event to be ignored.

### How to Fix
Whenever you introduce a new event that scripts should be able to listen to:
1. Open `engine/core/Engine.js`.
2. Locate the `runScriptSource` method.
3. Find the `return` statement at the bottom of the `try` block that looks like this:
```javascript
            // Capture start/update and other lifecycle hooks from the object scope
            return {
                start: typeof script._scope.start === 'function' ? script._scope.start : null,
                update: typeof script._scope.update === 'function' ? script._scope.update : null,
                onMessage: typeof script._scope.onMessage === 'function' ? script._scope.onMessage : null,
                // ... other hooks ...
            };
```
4. **Add your new hook to the returned object**, following the exact same pattern:
```javascript
                myNewHookName: typeof script._scope.myNewHookName === 'function' ? script._scope.myNewHookName : null,
```

If you fail to do this, any user script that implements `myNewHookName()` will silently ignore the engine's attempt to trigger it.
