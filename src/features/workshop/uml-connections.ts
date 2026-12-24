import {normalizeCanvasItem, type CanvasItem} from "./shape-clipboard.ts"
import {createClientId} from "../../lib/create-client-id.ts"
import {circularUmlSymbols, umlCircleRadius} from "./uml-catalog.ts"
import {defaultUmlShapeColors} from "./uml-colors.ts"
import {umlConnectorSymbols, umlSides, type UmlConnection, type UmlConnectorSymbol, type UmlEndpoint, type UmlPoint, type UmlSide} from "./uml-connection-types.ts"
import {routeUmlPinnedElbow, simplifyUmlRoute, umlJointCurves, umlLineGeometry} from "./uml-line-path.ts"

export const isUmlConnector = (item: CanvasItem) => !!item.umlSymbol && (umlConnectorSymbols as readonly string[]).includes(item.umlSymbol)
export const canConnectUmlShape = (item: CanvasItem) => !item.connection && !isUmlConnector(item) && !item.hidden
export const isCircularUmlShape = (item: CanvasItem) => !!item.umlSymbol && circularUmlSymbols.has(item.umlSymbol)
export function umlCircleOutlineRadius(item: CanvasItem) {
    return umlCircleRadius(item.width, item.height, item.outlineWidth) + (item.outlineStyle === "none" ? 0 : item.outlineWidth / 2)
}

function umlSideDirection(item: CanvasItem, side: UmlSide): UmlPoint {
    const x = side === "left" ? -1 : side === "right" ? 1 : 0
    const y = side === "top" ? -1 : side === "bottom" ? 1 : 0
    return rotate({x: item.flipHorizontal ? -x : x, y: item.flipVertical ? -y : y}, {x: 0, y: 0}, item.rotation)
}

export function umlPointOutsidePort(item: CanvasItem, side: UmlSide, distance: number): UmlPoint {
    const point = umlAnchorPoint(item, side)
    const direction = umlSideDirection(item, side)
    return {x: point.x + direction.x * distance, y: point.y + direction.y * distance}
}

type UmlShapeEndpoint = Extract<UmlEndpoint, {shapeId: string}>
function sameUmlPort(a: UmlShapeEndpoint, b?: UmlEndpoint) {
    return !!b && "shapeId" in b && a.shapeId === b.shapeId && a.side === b.side
}

export function umlCirclePorts(items: CanvasItem[]) {
    const ports = new Map(items.filter(isCircularUmlShape).map(item => [item.id, new Set<UmlSide>()]))
    for (const {connection} of items) {
        if (!connection) continue
        for (const endpoint of [connection.start, connection.end]) {
            if ("shapeId" in endpoint) ports.get(endpoint.shapeId)?.add(endpoint.side)
        }
    }
    return ports
}

export function canUseUmlPort(ports: ReadonlyMap<string, ReadonlySet<UmlSide>>, endpoint: UmlEndpoint, other?: UmlEndpoint, previous?: UmlEndpoint) {
    if (!("shapeId" in endpoint)) return true
    const used = ports.get(endpoint.shapeId)
    return !used || !sameUmlPort(endpoint, other) && (!used.has(endpoint.side) || sameUmlPort(endpoint, previous))
}

export function visibleUmlItems(items:CanvasItem[]){const visible=new Set(items.filter(n=>!n.hidden).map(n=>n.id));return items.filter(n=>!n.hidden&&(!n.connection||[n.connection.start,n.connection.end].every(e=>!("shapeId"in e)||visible.has(e.shapeId))))}
function rotate(point: UmlPoint, center: UmlPoint, angle: number): UmlPoint {const r = angle * Math.PI / 180, dx = point.x - center.x, dy = point.y - center.y; return {x: center.x + dx * Math.cos(r) - dy * Math.sin(r), y: center.y + dx * Math.sin(r) + dy * Math.cos(r)}}
export function umlLocalPoint(item: CanvasItem, world: UmlPoint) {const p = rotate(world, {x:item.x+item.width/2,y:item.y+item.height/2}, -item.rotation); return {x: item.flipHorizontal ? item.x+item.width-p.x : p.x-item.x, y: item.flipVertical ? item.y+item.height-p.y : p.y-item.y}}
export function umlAnchorPoint(item: CanvasItem, side: UmlSide, offset = .5): UmlPoint {
    const circular = isCircularUmlShape(item)
    if (circular) offset = .5
    let x = side === "left" ? 0 : side === "right" ? item.width : item.width * offset, y = side === "top" ? 0 : side === "bottom" ? item.height : item.height * offset
    if (circular || item.umlSymbol === "use-case") {
        const halfWidth = item.width / 2, halfHeight = item.height / 2
        const nx = (x - halfWidth) / halfWidth, ny = (y - halfHeight) / halfHeight
        const length = Math.hypot(nx, ny)
        const radius = circular ? umlCircleOutlineRadius(item) : undefined
        x = halfWidth + nx / length * (radius ?? halfWidth)
        y = halfHeight + ny / length * (radius ?? halfHeight)
    }
    if (item.umlSymbol === "decision") {const nx = (x-item.width/2)/(item.width/2), ny = (y-item.height/2)/(item.height/2), length = Math.max(1,Math.abs(nx)+Math.abs(ny)); x=item.width/2+nx/length*item.width/2; y=item.height/2+ny/length*item.height/2}
    if (item.umlSymbol === "lifeline") {x = item.width/2; y = side === "top" ? 0 : side === "bottom" ? item.height : Math.max(64,item.height*offset)}
    if (item.flipHorizontal) x=item.width-x; if (item.flipVertical) y=item.height-y
    return rotate({x:item.x+x,y:item.y+y},{x:item.x+item.width/2,y:item.y+item.height/2},item.rotation)
}
export function umlEndpointPoint(items: CanvasItem[], endpoint: UmlEndpoint): UmlPoint {if (!("shapeId" in endpoint)) return endpoint; const item=items.find(n=>n.id===endpoint.shapeId); return item ? umlAnchorPoint(item,endpoint.side,endpoint.offset) : {x:0,y:0}}
export function umlEndpointAt(items: CanvasItem[], point: UmlPoint, tolerance = 12, preferredId?: string): UmlEndpoint | null {
    const hits = items.filter(canConnectUmlShape).map((item,index) => {const p=umlLocalPoint(item,point); const inside=p.x>=-tolerance&&p.x<=item.width+tolerance&&p.y>=-tolerance&&p.y<=item.height+tolerance
        if (isCircularUmlShape(item)) {
            const dx = p.x - item.width / 2, dy = p.y - item.height / 2
            if (Math.hypot(dx, dy) > umlCircleOutlineRadius(item) + tolerance + 1e-8) return null
            const side: UmlSide = Math.abs(dx) >= Math.abs(dy)
                ? dx < 0 ? "left" : "right"
                : dy < 0 ? "top" : "bottom"
            return {item, index, side, offset: .5}
        }
        if (!inside) return null
        const side = [...umlSides].sort((a,b)=>{const distance=(s:UmlSide)=>s==="left"?Math.abs(p.x):s==="right"?Math.abs(item.width-p.x):s==="top"?Math.abs(p.y):Math.abs(item.height-p.y);return distance(a)-distance(b)})[0]
        return {item,index,side,offset:Math.max(0,Math.min(1,side==="left"||side==="right"?p.y/item.height:p.x/item.width))}}
    ).filter((h):h is NonNullable<typeof h>=>!!h)
    // Prefer a small shape over its enclosing frame, then use paint order.
    const hit=hits.sort((a,b)=>Number(b.item.id===preferredId)-Number(a.item.id===preferredId)||a.item.width*a.item.height-b.item.width*b.item.height||b.index-a.index)[0]
    return hit ? {shapeId:hit.item.id,side:hit.side,offset:hit.offset} : null
}
export function newUmlConnection(items: CanvasItem[], start: UmlEndpoint, end: UmlEndpoint, symbol: UmlConnectorSymbol = "directed", routing: UmlConnection["routing"] = "orthogonal") {
    const item=normalizeCanvasItem({id:createClientId(),kind:"arrow",umlSymbol:symbol,x:0,y:0,width:24,height:24,appearance:"outlined",...defaultUmlShapeColors,outlineWidth:2,outlineStyle:["realization","dependency","include","extend","reply","create-message","note-link"].includes(symbol)?"dashed":"solid",cornerRadius:0,text:symbol==="include"?"«include»":symbol==="extend"?"«extend»":"",fontSize:12,
        connection:{start,end,routing,bends:[],sourceMultiplicity:"",targetMultiplicity:"",sourceRole:"",targetRole:"",guard:"",effect:"",number:null}})
    return syncUmlConnections([...items,item]).find(n=>n.id===item.id)!
}
/** Older canvases stored connector glyphs as shapes. Keep their IDs and appearance while giving them editable endpoints. */
export function upgradeUmlConnections(items:CanvasItem[]):CanvasItem[]{
    if(!items.some(item=>isUmlConnector(item)&&!item.connection)){
        const normalized = normalizeUmlCirclePorts(items)
        return normalized === items ? items : syncUmlConnectionBounds(normalized)
    }
    return syncUmlConnections(items.map(item=>{
        if(!isUmlConnector(item)||item.connection)return item
        const start=umlAnchorPoint(item,"left"),end=umlAnchorPoint(item,"right")
        return {...item,connection:{start:umlEndpointAt(items,start)??start,end:umlEndpointAt(items,end)??end,routing:"straight",bends:[],sourceMultiplicity:"",targetMultiplicity:"",sourceRole:"",targetRole:"",guard:"",effect:"",number:null} as UmlConnection}
    }))
}

function routeOutsideCircles(points: UmlPoint[], first: UmlPoint, last: UmlPoint, circles: CanvasItem[]) {
    if (!circles.length) return points
    const rims = circles.map(item => ({x: item.x + item.width / 2, y: item.y + item.height / 2, radius: umlCircleOutlineRadius(item)}))
    function clearsRims(route: UmlPoint[]) {
        return route.slice(1).every((end, index) => {
            const start = route[index]
            const dx = end.x - start.x, dy = end.y - start.y
            const lengthSquared = dx * dx + dy * dy
            return rims.every(({x, y, radius}) => {
                const fraction = lengthSquared ? Math.max(0, Math.min(1, ((x - start.x) * dx + (y - start.y) * dy) / lengthSquared)) : 0
                return Math.hypot(start.x + fraction * dx - x, start.y + fraction * dy - y) >= radius - 1e-7
            })
        })
    }
    if (clearsRims(points)) return points

    const start = points[0], end = points[points.length - 1]
    const left = Math.min(...rims.map(rim => rim.x - rim.radius)) - 16
    const right = Math.max(...rims.map(rim => rim.x + rim.radius)) + 16
    const top = Math.min(...rims.map(rim => rim.y - rim.radius)) - 16
    const bottom = Math.max(...rims.map(rim => rim.y + rim.radius)) + 16
    const detours = [
        [{x: first.x, y: last.y}],
        [{x: last.x, y: first.y}],
        ...[left, right].map(x => [{x, y: first.y}, {x, y: last.y}]),
        ...[top, bottom].map(y => [{x: first.x, y}, {x: last.x, y}]),
    ]
    let best = points, bestLength = Infinity
    for (const detour of detours) {
        const route = [start, first, ...detour, last, end]
        if (!clearsRims(route)) continue
        const length = route.slice(1).reduce((total, point, index) => total + Math.hypot(point.x - route[index].x, point.y - route[index].y), 0)
        if (length < bestLength) {
            best = route
            bestLength = length
        }
    }
    return best
}

function directUmlElbow(start: UmlPoint, end: UmlPoint, a: UmlPoint, b: UmlPoint, lead: number) {
    // Angled ports still need their rotated lead so they leave the shape at its edge.
    const aligned = (vector: UmlPoint) => Math.min(Math.abs(vector.x), Math.abs(vector.y)) < 1e-7
    if (!aligned(a) || !aligned(b)) return
    const axis = Math.abs(a.x) > .7 ? "x" : "y"
    const across = axis === "x" ? "y" : "x"

    if (Math.abs(b[axis]) > .7) {
        const direction = Math.sign(a[axis])
        if (direction === Math.sign(b[axis])) {
            const lane = direction > 0 ? Math.max(start[axis], end[axis]) + lead : Math.min(start[axis], end[axis]) - lead
            return [start, {...start, [axis]: lane}, {...end, [axis]: lane}, end]
        }
        if ((end[axis] - start[axis]) * direction <= 0) return
        // Facing ports share one lane between the anchors, even if there is room for only a short lead.
        const lane = (start[axis] + end[axis]) / 2
        return [start, {...start, [axis]: lane}, {...end, [axis]: lane}, end]
    }

    if ((end[axis] - start[axis]) * a[axis] > .01 && (start[across] - end[across]) * b[across] > .01) {
        return [start, {...start, [axis]: end[axis]}, end]
    }
}

export function umlConnectionRoute(items: CanvasItem[], item: CanvasItem, index?: ReadonlyMap<string, CanvasItem>) {
    const c = item.connection!
    const attachedShape = (endpoint: UmlEndpoint) => "shapeId" in endpoint
        ? index ? index.get(endpoint.shapeId) : items.find(node => node.id === endpoint.shapeId)
        : undefined
    const source = attachedShape(c.start)
    const target = attachedShape(c.end)
    const point = (endpoint: UmlEndpoint, shape?: CanvasItem) => "shapeId" in endpoint
        ? shape ? umlAnchorPoint(shape, endpoint.side, endpoint.offset) : {x: 0, y: 0}
        : endpoint
    const start = point(c.start, source)
    const end = point(c.end, target)
    const sideVector=(e:UmlEndpoint,shape:CanvasItem|undefined,from:UmlPoint,to:UmlPoint):UmlPoint=>{
        if(shape && "shapeId"in e) return umlSideDirection(shape, e.side)
        const dx=to.x-from.x,dy=to.y-from.y;return Math.abs(dx)>=Math.abs(dy)?{x:dx>=0?1:-1,y:0}:{x:0,y:dy>=0?1:-1}
    }
    const a=sideVector(c.start,source,start,end), b=sideVector(c.end,target,end,start), stub=30, first={x:start.x+a.x*stub,y:start.y+a.y*stub},last={x:end.x+b.x*stub,y:end.y+b.y*stub}
    const directElbow = c.routing === "orthogonal" && !c.bends.length ? directUmlElbow(start, end, a, b, stub) : undefined
    const selfLoop = source && "shapeId" in c.end && c.end.shapeId === source.id
    let points: UmlPoint[]
    if(c.bends.length) points=c.routing === "orthogonal" && c.orthogonalBends ? routeUmlPinnedElbow(start, end, c.bends, a, b, source, target) : [start,...c.bends,end]
    else if(selfLoop){const right=source.x+source.width+60,top=source.y-50;points=[start,first,{x:right,y:first.y},{x:right,y:top},{x:last.x,y:top},last,end]}
    else if(c.routing==="straight")points=[start,end]
    else if (directElbow) points = directElbow
    else if(Math.abs(a.x)>.7&&Math.abs(b.x)>.7){const mid=(first.x+last.x)/2;points=[start,first,{x:mid,y:first.y},{x:mid,y:last.y},last,end]}
    else if(Math.abs(a.y)>.7&&Math.abs(b.y)>.7){const mid=(first.y+last.y)/2;points=[start,first,{x:first.x,y:mid},{x:last.x,y:mid},last,end]}
    else points=[start,first,{x:Math.abs(a.x)>.7?last.x:first.x,y:Math.abs(a.x)>.7?first.y:last.y},last,end]
    if (!c.bends.length && c.routing !== "curve") {
        const sourceCircle = source && isCircularUmlShape(source) ? source : undefined
        const targetCircle = target && isCircularUmlShape(target) ? target : undefined
        const circles = [sourceCircle, targetCircle].filter(circle => circle !== undefined)
        points = routeOutsideCircles(points, sourceCircle ? first : start, targetCircle ? last : end, circles)
    }
    let curves: ReturnType<typeof umlJointCurves> | undefined
    if (c.routing === "curve" && !selfLoop && !c.bends.length) {
        const length = Math.max(60, Math.hypot(end.x - start.x, end.y - start.y) / 2)
        const p = {x: start.x + a.x * length, y: start.y + a.y * length}, q = {x: end.x + b.x * length, y: end.y + b.y * length}
        points = [start, end]
        curves = [[start, p, q, end]]
    } else if (c.routing === "curve") curves = umlJointCurves(points, source ? a : undefined, target ? b : undefined)
    if (!c.bends.length || c.orthogonalBends && c.routing === "orthogonal") points = simplifyUmlRoute(points)
    const {path, segments, startRun, endRun, pointAt, boundsPoints} = umlLineGeometry(points, c.routing === "orthogonal" ? item.cornerRadius : 0, curves)
    const left=Math.min(...boundsPoints.map(p=>p.x)),top=Math.min(...boundsPoints.map(p=>p.y)),right=Math.max(...boundsPoints.map(p=>p.x)),bottom=Math.max(...boundsPoints.map(p=>p.y))
    return {path, points, start, end, segments, startRun, endRun, label: pointAt(.5),
        bounds: {x:left-16,y:top-24,width:Math.max(24,right-left+32),height:Math.max(24,bottom-top+48)}}
}
export function validUmlConnections(items: CanvasItem[]) {
    const index=new Map(items.map(n=>[n.id,n]));return items.every(item=>!item.connection||isUmlConnector(item)&&[item.connection.start,item.connection.end].every(e=>!("shapeId"in e)||!!index.get(e.shapeId)&&e.shapeId!==item.id&&canConnectUmlShape({...index.get(e.shapeId)!,hidden:false})))
}
function normalizeUmlCirclePorts(items: CanvasItem[]) {
    const circles = new Map(items.filter(isCircularUmlShape).map(item => [item.id, {item, occupied: new Set<UmlSide>()}]))
    if (!circles.size) return items

    function normalizeEndpoint(endpoint: UmlEndpoint): UmlEndpoint {
        if (!("shapeId" in endpoint)) return endpoint
        const circle = circles.get(endpoint.shapeId)
        if (!circle) return endpoint
        // Preserve the connector when an old diagram has several arrows on one port.
        if (circle.occupied.has(endpoint.side)) return umlPointOutsidePort(circle.item, endpoint.side, 18)
        circle.occupied.add(endpoint.side)
        return endpoint.offset === .5 ? endpoint : {...endpoint, offset: .5}
    }

    let changed = false
    const normalized = items.map(item => {
        const {connection} = item
        if (!connection) return item
        const start = normalizeEndpoint(connection.start), end = normalizeEndpoint(connection.end)
        if (start === connection.start && end === connection.end) return item
        changed = true
        return {...item, connection: {...connection, start, end}}
    })
    return changed ? normalized : items
}

function syncUmlConnectionBounds(items: CanvasItem[]): CanvasItem[] {
    const index = new Map(items.map(item => [item.id, item]))
    return items.map(item => {
        if (!item.connection) return item
        const {bounds} = umlConnectionRoute(items, item, index)
        return item.x === bounds.x && item.y === bounds.y && item.width === bounds.width && item.height === bounds.height && item.rotation === 0
            ? item : {...item, ...bounds, rotation: 0, flipHorizontal: false, flipVertical: false}
    })
}
export function syncUmlConnections(items: CanvasItem[]): CanvasItem[] {
    // Remove links with deleted targets before they can reserve a port.
    const index = new Map(items.map(item => [item.id, item]))
    const remaining = items.filter(item => !item.connection || [item.connection.start, item.connection.end].every(endpoint =>
        !("shapeId" in endpoint) || index.has(endpoint.shapeId) && endpoint.shapeId !== item.id && !index.get(endpoint.shapeId)?.connection
    ))
    return syncUmlConnectionBounds(normalizeUmlCirclePorts(remaining))
}
export function umlSelectionWithConnections(items:CanvasItem[],ids:string[]){const selected=new Set(ids);return items.filter(item=>selected.has(item.id)||!!item.connection&&[item.connection.start,item.connection.end].every(e=>"shapeId"in e&&selected.has(e.shapeId))).map(item=>!item.connection?item:{...item,connection:{...item.connection,start:"shapeId"in item.connection.start&&!selected.has(item.connection.start.shapeId)?umlEndpointPoint(items,item.connection.start):item.connection.start,end:"shapeId"in item.connection.end&&!selected.has(item.connection.end.shapeId)?umlEndpointPoint(items,item.connection.end):item.connection.end}})}
export function translateUmlItems(items:CanvasItem[],offset:UmlPoint):CanvasItem[]{const point=(p:UmlPoint)=>({x:p.x+offset.x,y:p.y+offset.y});const endpoint=(e:UmlEndpoint)=>"shapeId"in e?e:point(e);return items.map(item=>({...item,x:item.x+offset.x,y:item.y+offset.y,...(item.connection?{connection:{...item.connection,start:endpoint(item.connection.start),end:endpoint(item.connection.end),bends:item.connection.bends.map(point)}}:{})}))}

export function umlConnectionLabel(item:CanvasItem){const c=item.connection!,prefix=item.umlSymbol==="include"?"«include» ":item.umlSymbol==="extend"?"«extend» ":"";return `${c.number===null?"":`${c.number}: `}${prefix}${item.text.replace(/^«(?:include|extend)»\s*/,"")}${c.guard?` [${c.guard}]`:""}${c.effect?` / ${c.effect}`:""}`.trim()}
