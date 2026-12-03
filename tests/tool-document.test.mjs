import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import {emptyDocuments, validToolDocument} from '../src/features/workshop/tool-documents.ts'
import {normalizeSdlcDocument, switchSdlcModel, startSdlcCycle, startSdlcRelease} from '../src/features/workshop/sdlc-document.ts'
import * as workshopLimits from '../src/features/workshop/workshop-limits.ts'

const source = ts.transpileModule(fs.readFileSync(new URL('../src/features/workshop/use-tool-document.ts', import.meta.url), 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
}).outputText
const document = {model: 'waterfall', currentPhase: 2, completed: false, notes: {implementation: 'saved'}}
function harness({tool = 'sdlc', saved = {revision: 4, document}, draft, cached, canWrite = true, persisted = true, loadError = false, storageError = false} = {}) {
    let index = 0, dirty = false, value, timerId = 0, notify, serverDocument = saved, now = Date.now()
    const slots = [], effects = [], timers = new Map(), storage = new Map(), saves = [], initializations = [], invalidations = [], events = new Map()
    const storageKey = `devhub.tool-document:user:org:project:${tool}`
    if (draft) storage.set(storageKey, JSON.stringify(draft))
    const react = {
        useState(initial) {const i = index++; slots[i] ??= {value: initial}; return [slots[i].value, next => {slots[i].value = typeof next === 'function' ? next(slots[i].value) : next; dirty = true}]},
        useRef(initial) {const i = index++; slots[i] ??= {current: initial}; return slots[i]},
        useLayoutEffect(fn) {const i = index++; if (!slots[i]) {slots[i] = true; effects.push(fn)}},
        useEffectEvent(fn) {const i = index++; slots[i] ??= {}; slots[i].fn = fn; return (...args) => slots[i].fn(...args)},
    }
    function dispatch(action) {
        if (action.type === 'invalidate') {invalidations.push(...action.tags); return}
        return {unwrap: () => action.type === 'get' ? loadError ? Promise.reject(new Error('offline')) : Promise.resolve(serverDocument) :
            new Promise((resolve, reject) => (action.type === 'initialize' ? initializations : saves).push({...action.args, resolve, reject}))}
    }
    const exports = {}
    vm.runInNewContext(source, {exports, require: name => {
        if (name === 'react') return react
        if (name === './workshop-limits') return workshopLimits
        if (name === './workshop-limits-api') return {useGetWorkshopLimitsQuery: () => ({data: undefined})}
        if (name === './use-retry-countdown') return {useRetryCountdown: until => Math.max(0, Math.ceil((until - now) / 1000))}
        if (name === '@/app/hooks') return {useAppDispatch: () => dispatch}
        if (name === '@/lib/create-client-id') return {createClientId: () => '00000000-0000-4000-8000-000000000001'}
        if (name === './use-project-tool-updates') return {useProjectToolUpdates: (_key, _enabled, callback) => {notify = callback}}
        if (name === './sdlc-document') return {normalizeSdlcDocument}
        if (name === './tool-documents') return {emptyDocuments, validToolDocument}
        if (name === './todo-api') return {todoApi: {util: {invalidateTags: tags => ({type: 'invalidate', tags})}}}
        if (name === './tool-documents-api') return {toolDocumentStorageKey: () => storageKey, toolDocumentsApi: {endpoints: {
            getToolDocument: {useQueryState: (_key, {skip}) => ({currentData: skip ? undefined : cached}), initiate: args => ({type: 'get', args})}, saveToolDocument: {initiate: args => ({type: 'save', args})},
            initializeSdlc: {initiate: args => ({type: 'initialize', args})},
        }}}
        throw Error(name)
    }, localStorage: {getItem: key => storage.get(key) ?? null, setItem: (key, text) => {if (storageError) throw Error('blocked'); storage.set(key, text)}},
    window: {addEventListener: (name, fn) => events.set(name, fn), removeEventListener: name => events.delete(name)},
    Date: class extends Date {static now() {return now}}, setTimeout: fn => {timers.set(++timerId, fn); return timerId}, clearTimeout: id => timers.delete(id)})
    function render() {index = 0; dirty = false; value = exports.useToolDocument({organizationId: 'org', projectId: 'project', tool}, 'user', canWrite, persisted)}
    render(); const cleanup = effects[0]()
    return {get value() {if (dirty) render(); return value}, saves, initializations, invalidations, storage, storageKey, events,
        async settle() {for (let i = 0; i < 10; i++) {await Promise.resolve(); if (dirty) render()}},
        remote(saved) {serverDocument = saved; notify(saved.revision)},
        tick(advance = 3000) {now += advance; dirty = true; const callbacks = [...timers.values()]; timers.clear(); callbacks.forEach(fn => fn())}, unmount: cleanup}
}

test('an empty shared roadmap stays uninitialized until setup is saved', async () => {
    const h = harness({saved: {revision: 0, document: null}, draft: {revision: 0, pending: true, document}})
    await h.settle()
    assert.equal(h.value.hasDocument, false)
    assert.equal(h.saves.length, 0)
    const deliverables = {planning: ['Validate the prototype'], analysis: []}
    const setup = h.value.initializeSdlc({model: 'iterative', connectToTodo: true, deliverables})
    assert.equal(h.value.status, 'saving')
    assert.equal(h.value.canEdit, false)
    const {resolve, reject: _reject, ...request} = h.initializations[0]
    assert.deepEqual(JSON.parse(JSON.stringify(request)), {organizationId: 'org', projectId: 'project', revision: 0, model: 'iterative', connectToTodo: true, deliverables})
    resolve({revision: 1, document: {model: 'iterative', currentPhase: 0, completed: false, notes: {},
        roadmapId: '00000000-0000-4000-8000-000000000001', connectToTodo: true}})
    await setup
    await h.settle()
    assert.equal(h.value.hasDocument, true)
    assert.equal(h.value.document.model, 'iterative')
    assert.equal(h.value.canUndo, false)
    assert.equal(h.invalidations[0].id, '/organizations/org/projects/project/todos')
})

test('local roadmap setup saves renamed and empty deliverable lists', async () => {
    const h = harness({persisted: false})
    await h.settle()
    await h.value.initializeSdlc({model: 'waterfall', connectToTodo: false, deliverables: {requirements: ['Approved scope'], design: []}})
    await h.settle()
    const saved = JSON.parse(h.storage.get(h.storageKey)).document
    assert.deepEqual(saved.work, {requirements: {deliverables: ['Approved scope']}, design: {deliverables: []}})
    assert.equal(saved.connectToTodo, false)
    assert.equal(h.initializations.length, 0)
})

test('reinitialization preserves a conflicting remote roadmap and forms a fresh undo baseline on success', async () => {
    const h = harness()
    await h.settle()
    h.value.setDocument({...document, currentPhase: 3})
    await assert.rejects(h.value.initializeSdlc({model: 'agile', connectToTodo: false}))
    h.tick()
    h.saves[0].resolve({revision: 5}); await h.settle()
    const failed = h.value.initializeSdlc({model: 'agile', connectToTodo: false})
    h.remote({revision: 6, document: {...document, currentPhase: 5}})
    h.initializations[0].reject({status: 409})
    await assert.rejects(failed, {status: 409})
    await h.settle()
    assert.equal(h.value.document.currentPhase, 5)
    const reset = h.value.initializeSdlc({model: 'agile', connectToTodo: false})
    assert.equal(h.initializations[1].revision, 6)
    h.initializations[1].resolve({revision: 7, document: {model: 'agile', currentPhase: 0, completed: false, notes: {},
        roadmapId: '00000000-0000-4000-8000-000000000002', connectToTodo: false}})
    await reset
    h.value.undo()
    assert.equal(h.value.document.model, 'agile')
    assert.equal(h.value.canUndo, false)
})
test('a cached tool document stays visible while its shared copy refreshes', async () => {
    const cached = {revision: 4, document}
    const h = harness({cached, saved: {revision: 5, document: {...document, currentPhase: 3}}})
    assert.equal(h.value.initialLoading, false)
    assert.equal(h.value.document.currentPhase, 2)
    await h.settle()
    assert.equal(h.value.document.currentPhase, 3)

    const cold = harness({saved: {revision: 0, document: null}})
    assert.equal(cold.value.initialLoading, true)
    await cold.settle()
    assert.equal(cold.value.initialLoading, false)
    assert.equal(cold.value.hasDocument, false)

    const recovery = harness({cached, saved: {revision: 5, document}, draft: {
        revision: 5, pending: true, document: {...document, currentPhase: 3},
    }})
    await recovery.settle()
    assert.equal(recovery.value.document.currentPhase, 3)
    assert.equal(recovery.saves[0].revision, 5)
})

test('loading and failed loads never overwrite saved project content', async () => {
    const h = harness(); h.value.setDocument(emptyDocuments.sdlc); await h.settle()
    assert.equal(h.value.document.currentPhase, 2); assert.equal(h.saves.length, 0)
    const failed = harness({loadError: true}); await failed.settle(); failed.value.setDocument(document)
    assert.equal(failed.value.status, 'load-error'); assert.equal(failed.saves.length, 0)
})

test('a throttled save preserves edits and manual retry cannot bypass the cooldown', async () => {
    const h = harness(); await h.settle(); h.value.setDocument({...document, currentPhase: 3}); h.tick()
    h.saves[0].reject({status: 429, data: {retryAfterSeconds: 60}}); await h.settle()
    assert.match(h.value.error, /Saving resumes in/)
    assert.ok(h.storage.get(h.storageKey))
    h.value.setDocument({...document, currentPhase: 4}); h.value.retry(); h.tick(1000); await h.settle()
    assert.equal(h.saves.length, 1)
    h.tick(60_000); await h.settle()
    assert.equal(h.saves.length, 2); assert.equal(h.saves[1].document.currentPhase, 4)
})
test('read-only members ignore editable local drafts and cannot save', async () => {
    const h = harness({canWrite: false, draft: {revision: 4, pending: true, document: {...document, currentPhase: 5}}})
    await h.settle(); h.value.setDocument(emptyDocuments.sdlc); h.tick()
    assert.equal(h.value.document.currentPhase, 2); assert.equal(h.saves.length, 0)
})
test('autosave serializes requests and includes edits made during an in-flight save', async () => {
    const h = harness(); await h.settle()
    h.value.setDocument({...document, currentPhase: 3}); h.tick()
    h.value.setDocument({...document, currentPhase: 4}); h.tick()
    assert.equal(h.saves.length, 1)
    h.saves[0].resolve({revision: 5}); await h.settle()
    assert.equal(h.saves.length, 2); assert.equal(h.saves[1].revision, 5); assert.equal(h.saves[1].document.currentPhase, 4)
    h.saves[1].resolve({revision: 6}); await h.settle()
    assert.equal(h.value.status, 'saved'); assert.equal(JSON.parse(h.storage.get(h.storageKey)).pending, false)
})
test('conflicts freeze editing and preserve the draft until explicit reload', async () => {
    const h = harness(); await h.settle(); h.value.setDocument({...document, currentPhase: 3}); h.tick()
    h.saves[0].reject({status: 409}); await h.settle()
    h.value.setDocument(emptyDocuments.sdlc); await h.value.save()
    assert.equal(h.value.status, 'conflict'); assert.equal(h.value.document.currentPhase, 3); assert.equal(h.saves.length, 1)
    h.value.reload(); await h.settle(); assert.equal(h.value.document.currentPhase, 2); assert.equal(h.value.status, 'saved')
})
test('recovery retries current drafts and protects stale drafts', async () => {
    const h = harness({draft: {revision: 4, pending: true, document: {...document, currentPhase: 3}}}); await h.settle()
    assert.equal(h.saves.length, 1); assert.equal(h.saves[0].document.currentPhase, 3)
    const stale = harness({draft: {revision: 1, pending: true, document: {...document, currentPhase: 3}}}); await stale.settle()
    assert.equal(stale.value.status, 'conflict'); assert.equal(stale.saves.length, 0)
    const malformed = harness({draft: {revision: 4, pending: true, document: {}}}); await malformed.settle()
    assert.equal(malformed.value.status, 'saved'); assert.equal(malformed.value.document.currentPhase, 2)
})
test('drag transactions produce one undo step with redo', async () => {
    const h = harness(); await h.settle(); h.value.beginTransaction()
    h.value.setDocument({...document, currentPhase: 3}); h.value.setDocument({...document, currentPhase: 4}); h.value.endTransaction()
    h.value.undo(); assert.equal(h.value.document.currentPhase, 2); assert.equal(h.value.canUndo, false)
    h.value.redo(); assert.equal(h.value.document.currentPhase, 4)
})
test('navigation flushes pending saves and Ctrl+S uses the same save queue', async () => {
    const h = harness(); await h.settle(); h.value.setDocument({...document, currentPhase: 3}); h.unmount()
    assert.equal(h.saves.length, 1)
    const shortcut = harness(); await shortcut.settle(); shortcut.value.setDocument({...document, currentPhase: 3})
    let prevented = false; shortcut.events.get('keydown')({ctrlKey: true, key: 's', preventDefault() {prevented = true}})
    assert.equal(prevented, true); assert.equal(shortcut.saves.length, 1)
})
test('local preview documents never call the API and cannot report a save when storage is blocked', async () => {
    const h = harness({persisted: false}); await h.settle(); h.value.setDocument(document); h.tick(); await h.settle()
    assert.equal(h.value.status, 'saved'); assert.equal(h.saves.length, 0)
    const blocked = harness({persisted: false, storageError: true}); await blocked.settle(); blocked.value.setDocument(document); blocked.tick(); await blocked.settle()
    assert.equal(blocked.value.status, 'error'); assert.equal(blocked.saves.length, 0)
})
test('teammate saves update a clean or view-only document without writing it back', async () => {
    for (const canWrite of [true, false]) {
        const h = harness({canWrite}); await h.settle()
        h.remote({revision: 5, document: {...document, currentPhase: 4}}); await h.settle()
        assert.equal(h.value.document.currentPhase, 4); assert.equal(h.value.status, 'saved'); assert.equal(h.saves.length, 0)
        h.remote({revision: 3, document}); await h.settle(); assert.equal(h.value.document.currentPhase, 4)
    }
})
test('teammate saves protect a pending draft and block stale autosave', async () => {
    const h = harness(); await h.settle(); h.value.setDocument({...document, currentPhase: 3})
    h.remote({revision: 5, document: {...document, currentPhase: 4}}); await h.settle(); h.tick()
    assert.equal(h.value.status, 'conflict'); assert.equal(h.value.document.currentPhase, 3); assert.equal(h.saves.length, 0)
    assert.equal(JSON.parse(h.storage.get(h.storageKey)).document.currentPhase, 3)
    h.value.reload(); await h.settle(); assert.equal(h.value.document.currentPhase, 4)
})
test('own save echoes preserve edits made during an in-flight save', async () => {
    const h = harness(); await h.settle(); h.value.setDocument({...document, currentPhase: 3}); h.tick()
    h.remote({revision: 5, document: {...document, currentPhase: 3}}); await h.settle()
    h.value.setDocument({...document, currentPhase: 4})
    h.saves[0].resolve({revision: 5}); await h.settle()
    assert.equal(h.saves.length, 1); h.tick(); await h.settle()
    assert.equal(h.saves.length, 2); assert.equal(h.saves[1].document.currentPhase, 4); assert.equal(h.value.status, 'saving')
})
test('a newer peer revision during saving cannot be overwritten by queued edits', async () => {
    const h = harness(); await h.settle(); h.value.setDocument({...document, currentPhase: 3}); h.tick()
    h.value.setDocument({...document, currentPhase: 4})
    h.remote({revision: 6, document: {...document, currentPhase: 5}}); await h.settle()
    h.saves[0].resolve({revision: 5}); await h.settle()
    assert.equal(h.value.status, 'conflict'); assert.equal(h.value.document.currentPhase, 4); assert.equal(h.saves.length, 1)
})

test('multi-model progress and cycle history use the same save, recovery, undo and permission boundaries', async () => {
    let mixed=switchSdlcModel(document,'agile')
    mixed=startSdlcCycle({...mixed,currentPhase:6,completed:true,notes:{review:'Keep this feedback'}})
    mixed={...mixed,notes:{backlog:'Next increment'}}
    const h=harness(); await h.settle(); h.value.setDocument(mixed); h.tick()
    assert.deepEqual(h.saves[0].document,mixed)
    h.saves[0].resolve({revision:5}); await h.settle()
    const draft=JSON.parse(h.storage.get(h.storageKey))
    const recovered=harness({persisted:false,draft}); await recovered.settle()
    assert.deepEqual(JSON.parse(JSON.stringify(recovered.value.document)),mixed)
    h.value.setDocument(value=>switchSdlcModel(value,'v-model'))
    h.value.undo(); assert.deepEqual(h.value.document,mixed)
    h.value.redo(); assert.equal(h.value.document.model,'v-model')
    const viewer=harness({canWrite:false,saved:{revision:5,document:mixed}}); await viewer.settle()
    viewer.value.setDocument(value=>switchSdlcModel(value,'waterfall')); viewer.tick()
    assert.deepEqual(viewer.value.document,mixed)
    assert.equal(viewer.saves.length,0)
})

test('the Iterative release decision saves, recovers and undoes with the rest of the roadmap', async () => {
    const evaluated={model:'iterative',currentPhase:5,completed:true,notes:{evaluate:'Ready to release'}}
    const released=startSdlcRelease(evaluated)
    const h=harness({saved:{revision:4,document:evaluated}}); await h.settle()
    h.value.setDocument(startSdlcRelease); h.tick()
    assert.deepEqual(h.saves[0].document,released)
    h.saves[0].resolve({revision:5}); await h.settle()
    const recovered=harness({persisted:false,draft:JSON.parse(h.storage.get(h.storageKey))}); await recovered.settle()
    assert.deepEqual(JSON.parse(JSON.stringify(recovered.value.document)),released)
    h.value.undo(); assert.deepEqual(h.value.document,evaluated)
    h.value.redo(); assert.deepEqual(h.value.document,released)
    const viewer=harness({canWrite:false,saved:{revision:5,document:evaluated}}); await viewer.settle()
    viewer.value.setDocument(startSdlcRelease); viewer.tick()
    assert.equal(viewer.value.document.release,undefined)
    assert.equal(viewer.saves.length,0)
})

test('legacy Scrum documents normalize on load and peer updates without writing back automatically', async () => {
    const legacy={model:'agile',currentPhase:6,completed:true,notes:{review:'Combined review and retrospective'}}
    const h=harness({saved:{revision:4,document:legacy}}); await h.settle()
    assert.equal(h.value.document.currentPhase,7)
    assert.equal(h.value.document.released,true)
    assert.deepEqual(h.value.document.notes,legacy.notes)
    h.tick(); assert.equal(h.saves.length,0)
    h.remote({revision:5,document:{...legacy,notes:{review:'Peer feedback'}}}); await h.settle()
    assert.equal(h.value.document.currentPhase,7)
    assert.equal(h.value.document.notes.review,'Peer feedback')
    assert.equal(h.saves.length,0)
    const preview=harness({persisted:false,draft:{revision:0,pending:false,document:legacy}}); await preview.settle()
    assert.equal(preview.value.document.currentPhase,7)
    assert.equal(preview.value.document.notes.review,legacy.notes.review)
})
