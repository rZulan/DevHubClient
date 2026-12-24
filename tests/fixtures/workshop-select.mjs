import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import vm from 'node:vm'
import ts from 'typescript'
import {cn} from '../../src/lib/utils.ts'

const require = createRequire(import.meta.url)

function load(file, dependencies) {
    const exports = {}
    const source = ts.transpileModule(readFileSync(new URL(file, import.meta.url), 'utf8'), {
        compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX},
    }).outputText
    vm.runInNewContext(source, {exports, require: name => dependencies[name] ?? require(name)})
    return exports
}

const select = load('../../src/components/ui/select.tsx', {'@/lib/utils': {cn}})
export const {WorkshopSelect} = load('../../src/features/workshop/workshop-select.tsx', {'@/lib/utils': {cn}, '@/components/ui/select': select})
