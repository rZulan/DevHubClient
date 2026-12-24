import {umlConnectionLabel} from "../src/features/workshop/uml-connections.ts"
import {umlElementDetails,withUmlDetails} from "../src/features/workshop/uml-elements.ts"
import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync,existsSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import vm from 'node:vm'
import ts from 'typescript'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
const require=createRequire(import.meta.url),cache=new Map()
function load(path){if(cache.has(path))return cache.get(path);const exports={};cache.set(path,exports);const code=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;vm.runInNewContext(code,{exports,require:name=>{if(name.startsWith('.')){const base=resolve(dirname(path),name);for(const ext of ['.tsx','.ts'])if(existsSync(base+ext))return ext==='.tsx'?load(base+ext):require(base+ext)}return require(name)}},{filename:path});return exports}
const {umlSvg}=load(fileURLToPath(new URL('../src/features/workshop/ideas/uml-export.tsx',import.meta.url)))
const {UmlConnectionsLayer} = load(fileURLToPath(new URL('../src/features/workshop/ideas/uml-connections-layer.tsx', import.meta.url)))
const fixture=()=>JSON.parse(readFileSync(new URL('../../api/tests/DevHub.ProjectToolsSmoke/Fixtures/uml-library.json',import.meta.url),'utf8')).diagrams[0]
test('UML canvas keeps a visible link between offscreen endpoints and skips unrelated offscreen links', () => {
 const template = fixture().items[2]
 const link = (id, y) => ({...template, id, text: id,
    connection: {...template.connection, start: {x: -1000, y}, end: {x: 1000, y}, routing: 'straight', bends: []}})
 const props = {items: [link('crosses-view', 0), link('outside-view', 2000)], viewport: {x: -100, y: -100, width: 200, height: 200},
    selectedIds: [], canEdit: false, zoom: 1}
 const markup = renderToStaticMarkup(createElement(UmlConnectionsLayer, props))
 assert.match(markup, /data-canvas-item-id="crosses-view"/)
 assert.doesNotMatch(markup, /data-canvas-item-id="outside-view"/)
})
test('standalone SVG exports actual sized UML shapes, compartment text, relationships and safe labels',()=>{
 const diagram=fixture();diagram.name='<script>title</script>';diagram.items[0].umlDetails.name='<img src=x onerror=alert(1)>';diagram.items[2].text='owns <children>';diagram.items[2].connection.effect='attach()'
 const svg=umlSvg(diagram);assert.match(svg,/xmlns="http:\/\/www.w3.org\/2000\/svg"/);assert.match(svg,/width="200" height="180"/);assert.match(svg,/0\.\.\*/);assert.match(svg,/attach\(\)/);assert.match(svg,/&lt;img/);assert.equal(svg.includes('<script>'),false);assert.equal(svg.includes('<img'),false);assert.match(svg,/marker-start="url\(#/);assert.match(svg,/- id: UUID/)
})
test('SVG exports the current theme’s shape and connection colors', () => {
    const diagram = fixture()
    diagram.items[0].themeColors = {light: {outlineColor: '#ffff00'}, dark: {outlineColor: '#ffffff'}}
    diagram.items[2].themeColors = {light: {outlineColor: '#008000'}, dark: {outlineColor: '#00ff00'}}
    const light = umlSvg(diagram, 'light'), dark = umlSvg(diagram, 'dark')
    assert.match(light, /stroke="#ffff00"/)
    assert.match(light, /stroke="#008000"/)
    assert.match(light, /fill="#ffffff"/)
    assert.match(dark, /stroke="#ffffff"/)
    assert.match(dark, /stroke="#00ff00"/)
    assert.match(dark, /fill="#151212"/)
    assert.doesNotMatch(dark, /stroke="#ffff00"/)
})

test('SVG exports rounded elbows, custom markers and stroke opacity without editing handles', () => {
    const diagram = fixture(), edge = diagram.items[2]
    Object.assign(edge, {cornerRadius: 25, connection: {...edge.connection, routing: 'orthogonal',
        start: {x: 0, y: 0}, end: {x: 125, y: 100}, bends: [{x: 65, y: 0}, {x: 65, y: 100}],
        orthogonalBends: true, startMarker: 'none', endMarker: 'circle', markerScale: 1.5, opacity: .65}})
    const svg = umlSvg(diagram)
    assert.match(svg, /class="uml-connection-line" d="[^"]* Q/)
    assert.match(svg, /marker-end="url\(#/)
    assert.doesNotMatch(svg, /marker-start="url\(#/)
    assert.match(svg, /markerWidth="21"/)
    assert.match(svg, /opacity="0\.65"/)
    assert.doesNotMatch(svg, /class="uml-segment-handle"/)
})

test('hidden nodes and their incident edges do not leak into an export or break rendering',()=>{
 const diagram=fixture();diagram.items[1].hidden=true;const svg=umlSvg(diagram);assert.equal(svg.includes('Related'),false);assert.equal(svg.includes('owns'),false);assert.equal(svg.includes('marker-start='),false)
 const empty=umlSvg({...diagram,items:[]});assert.match(empty,/<svg/);assert.equal(empty.includes('NaN'),false)
})
test('state dividers fall between the title and action text for both saved label formats',()=>{
 const diagram=fixture()
 const state={...diagram.items[0],umlSymbol:'state',umlDetails:undefined,fontSize:24,lineHeight:1.5,
  text:'«active»\nLoading\nentry / start()\ndo / wait()\nexit / stop()',verticalAlign:'top'}

 for(const item of [state,withUmlDetails(state,umlElementDetails(state))]){
  const svg=umlSvg({...diagram,items:[item]})
  const textY=[...svg.matchAll(/<text [^>]*? y="([\d.]+)"/g)].map(match=>Number(match[1]))
  const dividers=[...svg.matchAll(/<line [^>]*? y1="([\d.]+)"/g)].map(match=>Number(match[1]))
  assert.equal(textY.length,2)
  assert.equal(dividers.length,1)
  assert.ok(textY[0]+state.fontSize*state.lineHeight<dividers[0]&&dividers[0]<textY[1])
  assert.match(svg,/entry \/ start\(\)/)
  assert.match(svg,/do \/ wait\(\)/)
  assert.match(svg,/exit \/ stop\(\)/)
 }
})
test('UML transition labels put guards before effects and preserve include and sequence notation',()=>{
 const link=fixture().items[2];link.text='submit';link.connection.guard='valid';link.connection.effect='save()';assert.equal(umlConnectionLabel(link),'submit [valid] / save()')
 link.umlSymbol='include';link.text='«include» Authenticate';link.connection.guard='';link.connection.effect='';assert.equal(umlConnectionLabel(link),'«include» Authenticate');link.umlSymbol='sync';link.text='request()';link.connection.number=2;assert.equal(umlConnectionLabel(link),'2: request()')
})
