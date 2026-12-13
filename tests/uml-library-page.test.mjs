import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import * as library from '../src/features/workshop/uml-library.ts'
import * as catalog from '../src/features/workshop/uml-catalog.ts'
const require=createRequire(import.meta.url),code=ts.transpileModule(readFileSync(new URL('../src/pages/workshop/workshop-uml-library-page.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText
function all(n,out=[]){if(Array.isArray(n))n.forEach(c=>all(c,out));else if(n?.props){out.push(n);all(n.props.children,out)}return out}
const text=n=>typeof n==='string'?n:Array.isArray(n)?n.map(text).join(''):n?.props?text(n.props.children):''
function harness(canEdit=true,initial={version:1,diagrams:[]},{sessionStorage, projectId='project', loading=false}={}){
 let cursor=0,doc=initial;const slots=[],writes=[],exports={},components=new Proxy({},{get:(_,k)=>String(k)})
 const react={useState(v){const i=cursor++;if(!(i in slots))slots[i]=typeof v==='function'?v():v;return[slots[i],next=>slots[i]=typeof next==='function'?next(slots[i]):next]},useRef(v){return slots[cursor++]??={current:v}}}
 vm.runInNewContext(code,{exports,sessionStorage,require:name=>name==='react'?react:name==='react-router-dom'?{useOutletContext:()=>({organization:{id:'org'},project:{id:projectId,name:'Project'},isPersistedOrganization:true})}:name==='@/app/hooks'?{useAppSelector:f=>f({auth:{user:{id:'user'}}})}:name.endsWith('/workshop-access')?{hasWorkshopPermission:()=>canEdit}:name.endsWith('/use-tool-document')?{useToolDocument:()=>({document:doc,canEdit,status:loading?'loading':'saved',initialLoading:loading,error:'',setDocument(next){doc=typeof next==='function'?next(doc):next;writes.push(doc)}})}:
  name.endsWith('/use-connection-node-link')?{useConnectionNodeLink(){}}:name.endsWith('/canvas-view-storage')?require('../src/features/workshop/canvas-view-storage.ts'):name.endsWith('/uml-library')?library:name.endsWith('/uml-catalog')?catalog:name.endsWith('.css')?{}:name.startsWith('@')||name.startsWith('.')?components:require(name)})
 function render(){cursor=0;return exports.WorkshopUmlLibraryPage().type()}
 function find(fn){return all(render()).find(fn)}
 function button(label){const n=find(n=>['button','Button'].includes(n.type)&&text(n)===label);assert.ok(n,label);return n}
 function inputName(name){find(n=>n.type==='input'&&n.props.maxLength===150).props.onChange({target:{value:name}})}
 return{find,button,inputName,writes,hydrate(document){doc=document;loading=false},get doc(){return doc}}
}
test('the directory opens first, names are required, and a preferred type is optional',()=>{
 const h=harness();assert.equal(h.find(n=>n.type==='PlaygroundCanvas'),undefined)
 h.button('Create UML').props.onClick();h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});assert.equal(h.writes.length,0)
 h.inputName('Checkout');h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}})
 assert.equal(h.doc.diagrams[0].name,'Checkout');assert.equal(h.doc.diagrams[0].type,null)
 let canvas=h.find(n=>n.type==='PlaygroundCanvas');assert.ok(canvas);canvas.props.onBack()
 assert.equal(h.find(n=>n.type==='PlaygroundCanvas'),undefined)
 h.find(n=>n.props.className==='uml-directory-open').props.onClick();assert.ok(h.find(n=>n.type==='PlaygroundCanvas'))
})

test('returning to UML reopens the same project diagram until the canvas back button is used', () => {
 const first = library.newUmlDiagram('First', null)
 const second = library.newUmlDiagram('Second', null)
 const document = {version: 1, diagrams: [first, second]}
 const values = new Map()
 const sessionStorage = {getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key)}
 const options = {sessionStorage}
 const canvas = page => page.find(node => node.type === 'PlaygroundCanvas')
 const opened = harness(true, document, options)
 opened.find(node => node.props.className === 'uml-directory-open' && text(node).includes('Second')).props.onClick()
 assert.equal(canvas(opened).props.diagram.id, second.id)

 const returning = harness(true, undefined, {...options, loading: true})
 assert.ok(returning.find(node => node.props.label === 'Opening UML diagram…'))
 assert.equal(returning.find(node => node.props.className === 'uml-directory'), undefined)
 returning.hydrate(document)
 assert.equal(canvas(returning).props.diagram.id, second.id)
 assert.equal(canvas(harness(true, document, {...options, projectId: 'another-project'})), undefined)
 assert.equal(canvas(harness(true, {version: 1, diagrams: [first]}, options)), undefined, 'deleted diagrams fall back to the selector')
 canvas(returning).props.onBack()
 assert.equal(canvas(harness(true, document, options)), undefined)
})
test('directory settings change category priority, and the open diagram can be renamed without a document header',()=>{
 const d=library.newUmlDiagram('Model','class'),h=harness(true,{version:1,diagrams:[d]})
 h.find(n=>n.props['aria-label']==='Edit Model').props.onClick()
 h.find(n=>n.type==='WorkshopSelect').props.onValueChange('activity');h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}})
 h.find(n=>n.props.className==='uml-directory-open').props.onClick()
 assert.equal(h.find(n=>n.type==='ToolDocumentHeader'),undefined)
 h.find(n=>n.type==='PlaygroundCanvas').props.adapter.setName('Workflow')
 const diagram=h.find(n=>n.type==='PlaygroundCanvas').props.diagram
 assert.equal(diagram.type,'activity');assert.equal(diagram.name,'Workflow');assert.equal(diagram.items,d.items)
 const viewer=harness(false,{version:1,diagrams:[d]});viewer.find(n=>n.props.className==='uml-directory-open').props.onClick();const view=viewer.find(n=>n.type==='PlaygroundCanvas');assert.equal(view.props.adapter.canEdit,false);view.props.adapter.setItems([]);view.props.adapter.setName('Blocked');assert.equal(viewer.writes.length,0)
})
