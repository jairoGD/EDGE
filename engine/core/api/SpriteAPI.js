import { installPythonKeywordArgumentSupport } from '../PythonKeywordArguments.js?v=2';

export class SpriteAPI {
    constructor(engine) {
        this.engine = engine;
    }

    _sprite(reference) {
        const target = typeof reference === 'string'
            ? (this.engine?.getGameObjectByUUID?.(reference) || this.engine?.getGameObjectByName?.(reference))
            : reference;
        return target?.type === 'SpriteObj' ? target : null;
    }

    _animation(sprite, name = '') {
        const selected = String(name || sprite?.spriteActiveAnimation || '').trim();
        return sprite?.spriteAnimations?.find(item => item.name === selected) || null;
    }

    play(reference, name, restart = false) {
        return this._sprite(reference)?.play(String(name || '').trim(), !!restart) || false;
    }

    setDirection(reference, index) {
        return this._sprite(reference)?.setDirection(index) || false;
    }

    setSpeed(reference, name, speed) {
        const sprite = this._sprite(reference);
        const animation = this._animation(sprite, name);
        return animation ? sprite.setAnimationSpeed(animation.name, speed) : false;
    }

    setLoop(reference, name, loop) {
        const sprite = this._sprite(reference);
        const animation = this._animation(sprite, name);
        return animation ? sprite.setSpriteLoop(animation.name, loop) : false;
    }

    setFrame(reference, frame) {
        return this._sprite(reference)?.setSpriteFrame(frame) || false;
    }

    setLayerVisible(reference, animationName, layer, visible) {
        const sprite = this._sprite(reference);
        const animation = this._animation(sprite, animationName);
        return animation ? sprite.setLayerVisible(animation.name, layer, visible) : false;
    }

    getLayerVisible(reference, animationName, layer) {
        const sprite = this._sprite(reference);
        const animation = this._animation(sprite, animationName);
        if (!animation) return false;
        const entry = typeof layer === 'number' || /^\d+$/.test(String(layer))
            ? animation.layers?.[Number(layer)]
            : animation.layers?.find(item => item.name === layer);
        return entry?.visible === true;
    }

    getState(reference, animationName = '') {
        const sprite = this._sprite(reference);
        const animation = this._animation(sprite, animationName);
        return {
            animation: sprite?.spriteActiveAnimation || '',
            visible: !!animation && animation.name === sprite.spriteActiveAnimation,
            direction: sprite?.spriteDirection ?? 0,
            frame: sprite?.spriteFrame ?? 0,
            speed: animation?.speed ?? 0,
            loop: animation?.loop ?? false
        };
    }

    getCompletion(reference) {
        const sprite = this._sprite(reference);
        const completion = sprite?.getSpriteCompletion?.();
        return {
            animation: sprite?.spriteActiveAnimation || '',
            finished: completion?.finished === true,
            atLastFrame: completion?.atLastFrame === true
        };
    }
}

installPythonKeywordArgumentSupport(SpriteAPI.prototype);
