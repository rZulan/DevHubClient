import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import vm from 'node:vm'
import ts from 'typescript'
import {umlPanelLayout} from '../src/features/workshop/uml-panel-layout.ts'

const both = {library: true, inspector: true}

test('panels keep their current minimums and stop at 480px', () => {
    const minimum = umlPanelLayout({library: 0, inspector: 0}, 1600, both)
    assert.equal(minimum.library, 220)
    assert.equal(minimum.inspector, 248)
    const maximum = umlPanelLayout({library: 900, inspector: 900}, 1600, both)
    assert.equal(maximum.library, 480)
    assert.equal(maximum.inspector, 480)
})

test('a smaller editor preserves 320px of canvas and each panel minimum', () => {
    const widths = umlPanelLayout({library: 480, inspector: 480}, 821, both)
    assert.ok(widths.library >= 220)
    assert.ok(widths.inspector >= 248)
    assert.ok(Math.abs(821 - widths.library - widths.inspector - 320) < .001)
    assert.ok(Math.abs(widths.limits.library - widths.library) < .001)
    assert.ok(Math.abs(widths.limits.inspector - widths.inspector) < .001)
})

test('closing the other panel frees space, and reopening restores bounded widths', () => {
    const requested = {library: 480, inspector: 400}
    assert.equal(umlPanelLayout(requested, 821, {library: true, inspector: false}).library, 480)
    assert.equal(umlPanelLayout(requested, 821, {library: false, inspector: true}).inspector, 400)
    const restored = umlPanelLayout(requested, 1400, both)
    assert.equal(restored.library, 480)
    assert.equal(restored.inspector, 400)
})

const require = createRequire(import.meta.url)
const compiled = ts.transpileModule(readFileSync(new URL('../src/features/workshop/workshop-panel-resizer.tsx', import.meta.url), 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX},
}).outputText

function handle(side) {
    const hooks = [], changes = [], captures = new Set(), exports = {}
    let cursor = 0, width = side === 'left' ? 220 : 248
    const minimum = width
    vm.runInNewContext(compiled, {exports, require: name => name === 'react' ? {
        useRef: value => hooks[cursor++] ??= {current: value},
        useState: value => {const i = cursor++; return [hooks[i] ??= value, next => {hooks[i] = next}]},
    } : name.endsWith('.css') ? {} : require(name)})
    const target = {focus() {}, setPointerCapture: id => captures.add(id), hasPointerCapture: id => captures.has(id), releasePointerCapture: id => captures.delete(id)}
    const event = (clientX, extra = {}) => ({isPrimary: true, button: 0, pointerId: 1, clientX, currentTarget: target, preventDefault() {}, stopPropagation() {}, ...extra})
    function render() {
        cursor = 0
        return exports.WorkshopPanelResizer({side, label: 'Panel', width, minimum, maximum: 480, onResize: next => {width = next; changes.push(next)}}).props
    }
    return {render, event, captures, changes, get width() {return width}}
}

test('both panel edges grow toward the canvas, clamp drags, and stop on cancellation or lost capture', () => {
    for (const side of ['left', 'right']) {
        const h = handle(side), direction = side === 'left' ? 1 : -1
        h.render().onPointerDown(h.event(600))
        assert.equal(h.captures.has(1), true)
        assert.equal(h.render()['data-resizing'], true)
        h.render().onPointerMove(h.event(600 + 100 * direction))
        assert.equal(h.width, (side === 'left' ? 220 : 248) + 100)
        h.render().onPointerMove(h.event(600 + 900 * direction))
        assert.equal(h.width, 480)
        h.render().onPointerMove(h.event(600 - 900 * direction))
        assert.equal(h.width, side === 'left' ? 220 : 248)
        h.render().onPointerCancel(h.event(600))
        assert.equal(h.captures.size, 0)
        assert.equal(h.render()['data-resizing'], false)
        const count = h.changes.length
        h.render().onPointerMove(h.event(900))
        assert.equal(h.changes.length, count)
        h.render().onPointerDown(h.event(600))
        h.render().onLostPointerCapture(h.event(600))
        h.render().onPointerMove(h.event(900))
        assert.equal(h.changes.length, count)
    }
})

test('keyboard resizing follows the edge direction, Home/End set limits, and double-click resets', () => {
    for (const side of ['left', 'right']) {
        const h = handle(side), minimum = h.width
        const key = (key, extra = {}) => h.render().onKeyDown(h.event(0, {key, ...extra}))
        key(side === 'left' ? 'ArrowRight' : 'ArrowLeft')
        assert.equal(h.width, minimum + 16)
        key(side === 'left' ? 'ArrowRight' : 'ArrowLeft', {shiftKey: true})
        assert.equal(h.width, minimum + 64)
        key('End'); assert.equal(h.width, 480)
        key('Home'); assert.equal(h.width, minimum)
        key('End'); h.render().onDoubleClick(); assert.equal(h.width, minimum)
        assert.equal(h.render()['aria-valuenow'], minimum)
    }
})

test('secondary mouse buttons and unrelated pointers cannot resize a panel', () => {
    const h = handle('left')
    h.render().onPointerDown(h.event(100, {button: 2}))
    h.render().onPointerMove(h.event(300))
    assert.equal(h.changes.length, 0)
    h.render().onPointerDown(h.event(100))
    h.render().onPointerMove(h.event(300, {pointerId: 2}))
    h.render().onPointerUp(h.event(300, {pointerId: 2}))
    assert.equal(h.changes.length, 0)
    assert.equal(h.captures.has(1), true)
    h.render().onPointerUp(h.event(100))
    assert.equal(h.captures.size, 0)
})
