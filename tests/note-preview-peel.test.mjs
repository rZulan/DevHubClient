import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import * as motion from '../src/features/workshop/note-preview-motion.ts'

const code = ts.transpileModule(readFileSync(new URL('../src/features/workshop/note-preview-peel.ts', import.meta.url), 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
}).outputText

function harness({hover = true, reducedMotion = false} = {}) {
    const listeners = new Map(), scenes = new Set(), frames = new Set()
    let frameId = 0
    class Element {
        style = {setProperty(name, value) {this[name] = value}}
        dataset = {}
        classList = {add() {}}
        rect = {left: 16, top: 80, width: 450, height: 242}
        getBoundingClientRect() {return this.rect}
        setAttribute() {}
        removeAttribute() {}
        querySelectorAll() {return []}
        cloneNode() {return new Element()}
        append() {}
        remove() {scenes.delete(this)}
        animate() {
            const {promise, reject} = Promise.withResolvers()
            return {currentTime: 0, playState: 'running', finished: promise, cancel() {reject(new Error('cancelled'))}}
        }
    }
    const window = {
        matchMedia(query) {return {matches: query.includes('reduced-motion') ? reducedMotion : hover}},
        getComputedStyle() {return {backgroundColor: '#bbb080', color: '#111', fontFamily: 'sans-serif', borderBottomRightRadius: '5px', getPropertyValue() {return ''}}},
        addEventListener(type, callback, capture) {listeners.set(type, {callback, capture})},
        removeEventListener(type, callback) {if (listeners.get(type)?.callback === callback) listeners.delete(type)},
    }
    const exports = {}
    vm.runInNewContext(code, {exports, require: () => motion, window,
        document: {createElement: () => new Element(), createElementNS: () => new Element(), body: {append: element => scenes.add(element)}},
        requestAnimationFrame() {frames.add(++frameId); return frameId}, cancelAnimationFrame(id) {frames.delete(id)},
    })
    return {...exports, source: new Element(), scenes, frames, listeners, emit(type) {listeners.get(type)?.callback()}}
}

test('scrolling a nested workspace immediately removes the fixed hover copy and restores the note', () => {
    const h = harness()
    h.beginNoteHover(h.source)
    assert.equal(h.scenes.size, 1)
    assert.equal(h.source.dataset.noteHoverActive, 'true')
    assert.equal(h.listeners.get('scroll')?.capture, true, 'capture non-bubbling scrolls from nested containers')
    h.emit('scroll')
    assert.equal(h.scenes.size, 0)
    assert.equal(h.source.dataset.noteHoverActive, undefined)
    assert.equal(h.frames.size, 0)
    assert.equal(h.listeners.size, 0)
})

test('resizing dismisses the hover copy and the next hover uses the new note bounds', () => {
    const h = harness()
    h.beginNoteHover(h.source)
    h.emit('resize')
    assert.equal(h.scenes.size, 0)
    assert.equal(h.source.dataset.noteHoverActive, undefined)
    h.source.rect = {left: 12, top: 24, width: 280, height: 242}
    h.beginNoteHover(h.source)
    const [copy] = h.scenes
    assert.equal(copy.style.top, '24px')
    assert.equal(copy.style.width, '280px')
    h.clearNoteHovers()
})

test('touch-only pointers and reduced motion keep the original note visible', () => {
    for (const options of [{hover: false}, {reducedMotion: true}]) {
        const h = harness(options)
        h.beginNoteHover(h.source)
        assert.equal(h.scenes.size, 0)
        assert.equal(h.source.dataset.noteHoverActive, undefined)
        assert.equal(h.listeners.size, 0)
    }
})

test('opening a preview transfers ownership of the hover copy without viewport cleanup cancelling it', () => {
    const h = harness()
    h.beginNoteHover(h.source)
    const [copy] = h.scenes
    assert.equal(copy.dataset.noteHoverActive, 'true')
    h.endNoteHover(h.source)
    assert.equal(copy.dataset.noteHoverActive, undefined)
    h.beginNoteHover(h.source)
    assert.equal(copy.dataset.noteHoverActive, 'true')
    const peel = h.claimNoteHover(h.source)
    assert.ok(peel)
    assert.equal(peel.element.dataset.noteHoverActive, undefined)
    h.emit('scroll')
    h.emit('resize')
    assert.equal(h.scenes.size, 1)
    assert.equal(h.listeners.size, 0)
    peel.remove()
    assert.equal(h.frames.size, 0)
})
