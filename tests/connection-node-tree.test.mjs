import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import {projectToolLabels} from '../src/features/workshop/project-tools.ts'

function load(module, imports = {}) {
    const exports = {}
    const source = readFileSync(new URL(`../src/features/workshop/connections/${module}.ts`, import.meta.url), 'utf8')
    const compiled = ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}})
    vm.runInNewContext(compiled.outputText, {exports, require: name => {
        assert.ok(Object.hasOwn(imports, name), `Unexpected import ${name}`)
        return imports[name]
    }})
    return exports
}

const model = load('connections-model', {'@/lib/create-client-id': {}, '../project-tools': {projectToolLabels}})
const {buildConnectionNodeTree} = load('connection-node-tree', {'./connections-model': model})
const node = (kind, label, path, id, parentId) => ({reference: {kind, id, parentId}, label, path})

test('tree uses existing nodes as selectable folders and retains folders for filtered results', () => {
    const tool = node('todo', 'TODOs', 'TODOs')
    const board = node('todo-board', 'Work › Product', 'TODOs › Work › Product', 'board')
    const column = node('todo-column', 'Doing › Review', 'TODOs › Work › Product › Status columns › Doing › Review', 'column', 'board')
    const root = buildConnectionNodeTree([column, tool, board]).get('todo')
    assert.equal(root.nodes[0], tool)
    const boardFolder = root.children.get(board.label)
    assert.equal(boardFolder.nodes[0], board)
    assert.equal(boardFolder.children.get('Status columns').children.get(column.label).nodes[0], column)

    const filtered = buildConnectionNodeTree([node('erd-column', 'email', 'ERD › Accounts › email', 'email', 'accounts')]).get('erd')
    assert.equal(filtered.nodes.length, 0)
    assert.equal(filtered.children.get('Accounts').children.get('email').nodes[0].label, 'email')
})

test('tree keeps distinct nodes sharing one breadcrumb and deduplicates overlapping pages', () => {
    const first = node('calendar-entry', 'Review', 'Calendar › Review', 'first')
    const second = node('calendar-entry', 'Review', 'Calendar › Review', 'second')
    const review = buildConnectionNodeTree([first, second, first]).get('calendar').children.get('Review')
    assert.equal(review.nodes.length, 2)
    assert.equal(review.nodes[0], first)
    assert.equal(review.nodes[1], second)
})
