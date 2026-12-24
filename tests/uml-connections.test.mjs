import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {normalizeCanvasItem,cloneShapes,encodeShapes,decodeShapes} from '../src/features/workshop/shape-clipboard.ts'
import {canUseUmlPort,newUmlConnection,umlAnchorPoint,umlCirclePorts,umlLocalPoint,umlEndpointAt,umlEndpointPoint,umlConnectionRoute,syncUmlConnections,umlSelectionWithConnections,translateUmlItems,upgradeUmlConnections} from '../src/features/workshop/uml-connections.ts'
import {validUmlLibrary} from '../src/features/workshop/uml-library.ts'
import {umlConnectorSymbols,validUmlConnection} from '../src/features/workshop/uml-connection-types.ts'
import {moveUmlLineSegment,umlSegmentAxis} from '../src/features/workshop/uml-line-path.ts'
import {arrangeUmlItems,autoLayoutUml} from '../src/features/workshop/uml-layout.ts'
import {umlElementDetails,withUmlDetails,umlElementCompartments} from '../src/features/workshop/uml-elements.ts'

export const node=(id,x=0,y=0,symbol='class')=>normalizeCanvasItem({id,x,y,width:200,height:160,kind:'rectangle',umlSymbol:symbol,text:id,appearance:'outlined',fillColor:'#a78bfa',outlineColor:'#a78bfa',outlineWidth:2,outlineStyle:'solid',cornerRadius:0})
const attach=(id,side='right',offset=.5)=>({shapeId:id,side,offset})
test('anchors follow shape geometry, rotations, flips, ellipse/diamond boundaries and lifeline timing',()=>{
 const n=node('a',20,30);assert.deepEqual(umlAnchorPoint(n,'right'),{x:220,y:110})
 const rotated={...n,rotation:90};const p=umlAnchorPoint(rotated,'right');assert.ok(Math.abs(p.x-120)<.001);assert.ok(Math.abs(p.y-210)<.001);const local=umlLocalPoint(rotated,p);assert.ok(Math.abs(local.x-200)<.001)
 assert.deepEqual(umlAnchorPoint({...n,flipHorizontal:true},'right'),{x:20,y:110})
 for(const symbol of ['use-case','decision']){const shape={...n,umlSymbol:symbol},point=umlAnchorPoint(shape,'top',.9),nx=(point.x-120)/100,ny=(point.y-110)/80;assert.ok(Math.abs((symbol==='decision'?Math.abs(nx)+Math.abs(ny):Math.hypot(nx,ny))-1)<.001)}
 assert.deepEqual(umlAnchorPoint({...n,umlSymbol:'lifeline',height:480},'right',.75),{x:120,y:390})
 const frame={...node('frame',-100,-100,'boundary'),width:900,height:900};assert.equal(umlEndpointAt([n,frame],{x:210,y:100}).shapeId,'a')
 assert.equal(umlEndpointAt([n],{x:1000,y:1000}),null)
})
test('arrows attach to the drawn rim of resized circular UML symbols', () => {
 for (const symbol of ['flow-final', 'exit-point', 'initial', 'final', 'history', 'deep-history', 'provided-interface', 'entry-point', 'junction']) {
  for (const [width, height] of [[140, 90], [90, 140]]) {
   const shape = {...node('circle', 20, 30, symbol), width, height, outlineWidth: 1}
   const centerX = shape.x + width / 2, centerY = shape.y + height / 2
   const rim = {left: {x: centerX - 44.5, y: centerY}, right: {x: centerX + 44.5, y: centerY},
    top: {x: centerX, y: centerY - 44.5}, bottom: {x: centerX, y: centerY + 44.5}}
   const free = {x: 300, y: 240}
   for (const [side, point] of Object.entries(rim)) {
    const endpoint = attach(shape.id, side)
    assert.deepEqual(umlConnectionRoute([shape], newUmlConnection([shape], endpoint, free)).start, point, `${symbol} ${side} source`)
    assert.deepEqual(umlConnectionRoute([shape], newUmlConnection([shape], free, endpoint)).end, point, `${symbol} ${side} target`)
   }
  }
 }
})
test('off-center drops on a flipped and rotated circle snap to the nearest side midpoint', () => {
 const shape = {...node('circle', 20, 30, 'flow-final'), width: 300, height: 90, rotation: 35, flipHorizontal: true}
 const rim = umlAnchorPoint(shape, 'left')
 const angle = shape.rotation * Math.PI / 180
 const point = {x: rim.x - 8 * Math.cos(angle) - 12 * Math.sin(angle), y: rim.y - 8 * Math.sin(angle) + 12 * Math.cos(angle)}
 const endpoint = umlEndpointAt([shape], point, 0)
 assert.deepEqual(endpoint, attach('circle', 'left'))
 assert.deepEqual(umlEndpointPoint([shape], endpoint), rim)
 assert.deepEqual(umlAnchorPoint(shape, 'left', .75), rim)
 assert.equal(umlEndpointAt([shape], {x: rim.x + 30 * Math.cos(angle), y: rim.y + 30 * Math.sin(angle)}, 0), null)
})
test('automatic routes leave the outward side of the port even when the other endpoint is behind the circle', () => {
 const shape = node('circle', 0, 0, 'flow-final')
 const center = {x: shape.width / 2, y: shape.height / 2}
 const anchor = umlAnchorPoint(shape, 'right')
 for (const routing of ['straight', 'orthogonal']) {
  const link = newUmlConnection([shape], {x: -125, y: center.y}, attach(shape.id, 'right'), 'directed', routing)
  const route = umlConnectionRoute([shape], link)
  assert.deepEqual(route.end, anchor)
  assert.ok(route.points.at(-2).x > anchor.x)
  for (const [index, a] of route.points.slice(0, -1).entries()) {
   const b = route.points[index + 1]
   for (let t = 0; t <= 1; t += .05) {
    const distance = Math.hypot(a.x + (b.x - a.x) * t - center.x, a.y + (b.y - a.y) * t - center.y)
    assert.ok(distance >= anchor.x - center.x - 1e-7)
   }
  }
 }
})
test('elbows between close facing ports stay in the gap and never double back', () => {
 const event = {...node('event', 60, 0, 'time-event'), width: 48, height: 64}
 const history = {...node('history', 48, 84, 'history'), width: 48, height: 48}
 const items = [event, history]
 const source = attach(event.id, 'bottom'), target = attach(history.id, 'top')
 const route = umlConnectionRoute(items, newUmlConnection(items, source, target))
 assert.deepEqual(route.points, [route.start, {x: route.start.x, y: 74.5}, {x: route.end.x, y: 74.5}, route.end])
 assert.deepEqual(umlConnectionRoute(items, newUmlConnection(items, target, source)).points, route.points.toReversed())

 const left = node('left'), right = node('right', 218, 20)
 const across = [left, right]
 const horizontal = umlConnectionRoute(across, newUmlConnection(across, attach(left.id), attach(right.id, 'left')))
 assert.deepEqual(horizontal.points, [horizontal.start, {x: 209, y: 80}, {x: 209, y: 100}, horizontal.end])
})
test('close perpendicular ports can turn immediately without overshooting the bend', () => {
 const left = node('left'), below = node('below', 116, 96)
 const items = [left, below]
 const route = umlConnectionRoute(items, newUmlConnection(items, attach(left.id), attach(below.id, 'top')))
 assert.deepEqual(route.points, [{x: 200, y: 80}, {x: 216, y: 80}, {x: 216, y: 96}])
})
test('circles reserve four ports across incoming and outgoing arrows and preserve extra legacy arrows as free endpoints', () => {
 const circle = node('circle', 0, 0, 'exit-point')
 const endpoints = ['top', 'right', 'bottom', 'left'].map(side => attach(circle.id, side))
 const links = endpoints.map((endpoint, i) => i % 2
   ? newUmlConnection([circle], endpoint, {x: 400, y: 400})
   : newUmlConnection([circle], {x: -100, y: -100}, endpoint))
 const ports = umlCirclePorts([circle, ...links])
 for (const endpoint of endpoints) assert.equal(canUseUmlPort(ports, endpoint), false)
 assert.equal(canUseUmlPort(ports, endpoints[0], undefined, endpoints[0]), true)
 assert.equal(canUseUmlPort(ports, endpoints[0], endpoints[0], endpoints[0]), false)
 assert.equal(canUseUmlPort(umlCirclePorts([circle, ...links.slice(1)]), endpoints[0]), true)

 const extra = newUmlConnection([circle], {x: 10, y: -200}, endpoints[0])
 links[0].connection.end = {...endpoints[0], offset: .2}
 const upgraded = upgradeUmlConnections([circle, ...links, extra])
 assert.deepEqual(upgraded[1].connection.end, endpoints[0])
 assert.equal(upgraded.at(-1).id, extra.id)
 assert.equal('shapeId' in upgraded.at(-1).connection.end, false)
 assert.ok(upgraded.at(-1).connection.end.y < umlAnchorPoint(circle, 'top').y)
 assert.deepEqual(extra.connection.end, endpoints[0])
 assert.equal(upgradeUmlConnections(upgraded), upgraded)
})
test('all UML relationship styles support routing, self transitions, waypoints and free endpoints',()=>{
 const nodes=[node('a'),node('b',450,300)]
 for(const symbol of umlConnectorSymbols)for(const routing of ['straight','orthogonal','curve']){
   const link=newUmlConnection(nodes,attach('a'),attach('b','left'),symbol,routing),route=umlConnectionRoute(nodes,link)
   assert.ok(route.path.startsWith('M'));assert.ok(route.points.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)));assert.deepEqual(route.start,{x:200,y:80});assert.deepEqual(route.end,{x:450,y:380});assert.ok(route.bounds.width>=24)
 }
 const loop=newUmlConnection(nodes,attach('a'),attach('a','top'));assert.ok(umlConnectionRoute(nodes,loop).points.length>4)
 const link=newUmlConnection(nodes,{x:-120,y:30},{x:80,y:30});link.connection.bends=[{x:-40,y:-60}];assert.match(umlConnectionRoute(nodes,link).path,/L-40 -60/)
 const moved=translateUmlItems([link],{x:10,y:20})[0];assert.deepEqual(moved.connection.start,{x:-110,y:50});assert.deepEqual(moved.connection.bends,[{x:-30,y:-40}])
})
test('connections move with nodes, survive resizing, and delete atomically with their endpoint node',()=>{
 const a=node('a'),b=node('b',450),link=newUmlConnection([a,b],attach('a'),attach('b','left')),initial=[a,b,link]
 assert.equal(syncUmlConnections(initial)[2],link,'unchanged connections retain identity')
 const changed=syncUmlConnections([{...a,x:120,width:300,rotation:90},b,link]),route=umlConnectionRoute(changed,changed[2]);assert.deepEqual(route.start,umlAnchorPoint(changed[0],'right'));assert.notEqual(changed[2].x,link.x)
 assert.deepEqual(syncUmlConnections(initial.filter(n=>n.id!=='a')).map(n=>n.id),['b'])
})

test('moving elbow segments preserves pinned endpoints and right angles after a shape moves', () => {
 const a=node('a'), b=node('b',450,300), items=[a,b]
 const link=newUmlConnection(items,attach('a'),attach('b','left'))
 const initial=umlConnectionRoute(items,link)
 const bends=moveUmlLineSegment(initial.points,1,{x:60,y:90},false)
 assert.deepEqual(bends,[{x:385,y:80},{x:385,y:380}])
 assert.equal(moveUmlLineSegment(initial.points,1,{x:0,y:90},false),undefined)
 const moved={...link,cornerRadius:300,connection:{...link.connection,bends,orthogonalBends:true}}
 const rounded=umlConnectionRoute(items,moved)
 assert.match(rounded.path,/ Q/)
 assert.ok(rounded.startRun>0 && rounded.endRun>0)
 assert.deepEqual(rounded.start,initial.start)
 assert.deepEqual(rounded.end,initial.end)
 const movedShape={...a,x:a.x+20,y:a.y+50}
 const updated=umlConnectionRoute([movedShape,b],moved)
 assert.deepEqual(updated.start,umlAnchorPoint(movedShape,'right'))
 assert.deepEqual(updated.end,initial.end)
 assert.ok(updated.points.slice(1).every((p,i)=>umlSegmentAxis(updated.points[i],p)))
 assert.ok(updated.points.some(p=>p.x===385 && p.y===380))
})

test('quarter handles add a dogleg and curved lines pass through their ordered joints', () => {
 const start={x:0,y:0}, end={x:200,y:0}
 const bends=moveUmlLineSegment([start,end],0,{x:0,y:50},true)
 assert.deepEqual(bends,[{x:50,y:0},{x:50,y:50},{x:180,y:50},{x:180,y:0}])
 const link=newUmlConnection([],start,end,'directed','curve')
 link.connection.bends=[{x:70,y:80},{x:130,y:90}]
 const route=umlConnectionRoute([],link)
 assert.equal(route.path.match(/ C/g).length,3)
 assert.deepEqual(route.segments.map(segment=>segment.end),[...link.connection.bends,end])
 assert.ok(validUmlConnection({...link.connection,startMarker:'none',endMarker:'circle',markerScale:1.5,opacity:.6,orthogonalBends:false}))
 for (const invalid of [{startMarker:'custom'},{markerScale:4},{opacity:-1},{orthogonalBends:'true'}])
  assert.equal(validUmlConnection({...link.connection,...invalid}),false)
})
test('existing arrow glyphs become editable connections without losing their identity or style',()=>{
 const a=node('a'),b=node('b',450),old={...node('old',200,56,'generalization'),kind:'arrow',width:250,height:48,text:'inherits'},items=[a,b,old],upgraded=upgradeUmlConnections(items)
 assert.equal(upgraded[2].id,'old');assert.equal(upgraded[2].umlSymbol,'generalization');assert.equal(upgraded[2].text,'inherits');assert.equal(upgraded[2].connection.start.shapeId,'a');assert.equal(upgraded[2].connection.end.shapeId,'b');assert.equal(items[2].connection,undefined);assert.equal(upgradeUmlConnections(upgraded),upgraded)
})
test('copying nodes carries their links, remaps endpoints and groups, while copying one link detaches it safely',()=>{
 const a=node('a'),b=node('b',450),link=newUmlConnection([a,b],attach('a'),attach('b','left')),items=[a,b,link];let id=0
 const source=umlSelectionWithConnections(items,['a','b']),copies=cloneShapes(source,30,()=>`copy-${++id}`);assert.equal(copies.length,3);assert.equal(copies[2].connection.start.shapeId,copies[0].id);assert.equal(copies[2].connection.end.shapeId,copies[1].id);assert.equal(copies[0].x,30)
 const edgeOnly=umlSelectionWithConnections(items,[link.id]);assert.deepEqual(edgeOnly[0].connection.start,{x:200,y:80});assert.deepEqual(edgeOnly[0].connection.end,{x:450,y:80});assert.equal(decodeShapes(encodeShapes(edgeOnly)).length,1)
 const partial=umlSelectionWithConnections(items,['a',link.id]);assert.equal(partial[1].connection.start.shapeId,'a');assert.deepEqual(partial[1].connection.end,{x:450,y:80})
})
test('client validation matches the database fixture and rejects invalid links and UML fields',()=>{
 const good=JSON.parse(readFileSync(new URL('../../api/tests/DevHub.ProjectToolsSmoke/Fixtures/uml-library.json',import.meta.url),'utf8'));assert.ok(validUmlLibrary(good))
 for(const mutate of [d=>d.diagrams[0].items[2].connection.start.offset=2,d=>d.diagrams[0].items[2].connection.end.shapeId='missing',d=>d.diagrams[0].items[2].connection.end.shapeId='relationship-one',d=>d.diagrams[0].items[2].connection.bends=[{shapeId:'shape-one',side:'right',offset:.5}],d=>d.diagrams[0].items[2].connection.number=1.5,d=>d.diagrams[0].items[0].locked='false',d=>d.diagrams[0].items[0].umlDetails.name='x'.repeat(151),d=>d.diagrams[0].items[0].connection=d.diagrams[0].items[2].connection,d=>d.diagrams[1].items.push(d.diagrams[0].items.splice(1,1)[0])]){const bad=structuredClone(good);mutate(bad);assert.equal(validUmlLibrary(bad),false)}
})
test('aligning and arranging nodes preserves attachments and respects locked and hidden layers',()=>{
 const a=node('a'),b=node('b',450,300),c={...node('locked',900,200),locked:true},link=newUmlConnection([a,b],attach('a'),attach('b','left')),items=[a,b,c,link]
 const arranged=arrangeUmlItems(items,['a','b','locked'],'left');assert.equal(arranged[1].x,0);assert.equal(arranged[2],c);assert.equal(arranged[3].connection.end.shapeId,'b')
 const flow=autoLayoutUml(items);assert.ok(flow[1].y>flow[0].y);assert.equal(flow[2],c);assert.deepEqual(umlEndpointPoint(flow,flow[3].connection.end),umlAnchorPoint(flow[1],'left'))
 const sequence=autoLayoutUml(items,true);assert.equal(sequence[0].y,sequence[1].y);assert.ok(sequence[1].x>sequence[0].x+sequence[0].width)
})
test('structured UML fields preserve visibility signatures, state behavior and interaction operands',()=>{
 const a={...node('a'),text:'«interface»\nService\n- id: UUID\n+ save(): void'},d=umlElementDetails(a);assert.equal(d.stereotype,'interface');assert.equal(d.attributes,'- id: UUID');assert.equal(d.operations,'+ save(): void')
 const updated=withUmlDetails(a,{...d,name:'Repository'});assert.deepEqual(umlElementCompartments(updated),['«interface»\nRepository','- id: UUID','+ save(): void']);assert.ok(updated.text.includes('Repository'))
 const state=withUmlDetails(node('s',0,0,'state'),{...d,name:'Active',entry:'setup()',activity:'work()',exit:'close()'});assert.match(state.text,/entry \/ setup\(\)/);assert.match(state.text,/exit \/ close\(\)/)
 const fragment=withUmlDetails(node('f',0,0,'fragment'),{...d,name:'Checkout',operator:'alt',operands:'[valid]\n---\n[else]'});assert.deepEqual(umlElementCompartments(fragment),['alt Checkout','[valid]','[else]'])
})
