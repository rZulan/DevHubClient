import {memo, useId, useMemo, type PointerEvent} from "react"
import {combinedBounds, type Bounds} from "../canvas-view"
import {intersectsViewport} from "../canvas-visibility"
import type {CanvasItem} from "../shape-clipboard"
import {umlConnectionLabel, umlConnectionRoute, visibleUmlItems} from "../uml-connections"

const EndpointLabel = memo(function EndpointLabel({x, y, text, end = false, simplifyText}: {
    x: number; y: number; text: string; end?: boolean; simplifyText: boolean
}) {
    if (!text) return null
    if (simplifyText) {
        const width = Math.min(120, Math.max(10, text.length * 6))
        return <rect className="uml-connection-text-skeleton" aria-hidden="true" x={end ? x - width : x} y={y - 6} width={width} height={5} rx={2}/>
    }
    return <text className="uml-end-label" x={x} y={y} textAnchor={end ? "end" : undefined}>{text}</text>
})

function routeConnection(items: CanvasItem[], item: CanvasItem, index: ReadonlyMap<string, CanvasItem>) {
    const route = umlConnectionRoute(items, item, index)
    const connection = item.connection!
    const label = umlConnectionLabel(item)
    const lines = label.split("\n")
    const lineHeight = item.fontSize * item.lineHeight
    const sourceText = [connection.sourceRole, connection.sourceMultiplicity].filter(Boolean).join(" ")
    const targetText = [connection.targetRole, connection.targetMultiplicity].filter(Boolean).join(" ")
    const bounds = [route.bounds]
    if (label) {
        const width = lines.reduce((max, line) => Math.max(max, line.length), 0) * item.fontSize * .66 + 12
        const height = lines.length * lineHeight + 8
        bounds.push({x: route.label.x - width / 2, y: route.label.y - height / 2, width, height})
    }
    if (sourceText) bounds.push({x: route.start.x + 12, y: route.start.y, width: sourceText.length * 12, height: 24})
    if (targetText) bounds.push({x: route.end.x - 12 - targetText.length * 12, y: route.end.y, width: targetText.length * 12, height: 24})
    const union = combinedBounds(bounds)
    const padding = item.outlineWidth / 2 + 8
    return {item, route, label, lines, lineHeight, sourceText, targetText,
        bounds: {x: union.x - padding, y: union.y - padding, width: union.width + 2 * padding, height: union.height + 2 * padding}}
}

type RoutedConnection = ReturnType<typeof routeConnection>

const ConnectionArtwork = memo(function ConnectionArtwork({entry: {item, route}, prefix}: {entry: RoutedConnection; prefix: string}) {
    const id = `${prefix}-${item.id.replaceAll(/[^a-zA-Z0-9_-]/g, "")}`
    const symbol = item.umlSymbol ?? ""
    const triangle = ["generalization", "realization", "sync", "extension"].includes(symbol)
    const diamond = ["aggregation", "composition"].includes(symbol)
    const arrow = !["association", "aggregation", "composition", "note-link", "containment"].includes(symbol)
    const color = item.outlineColor
    const fill = "var(--background)"
    return <>
        {(diamond || arrow) && <defs>
            {arrow && <marker markerUnits="userSpaceOnUse" id={`${id}-end`} viewBox="0 0 14 14" refX="12" refY="7" markerWidth={12} markerHeight={12} orient="auto">
                <path d={triangle ? "M1 1L12 7L1 13Z" : "M1 1L12 7L1 13"}
                    fill={["sync", "extension"].includes(symbol) ? color : triangle ? fill : "none"} stroke={color} strokeWidth="1.5"/>
            </marker>}
            {diamond && <marker markerUnits="userSpaceOnUse" id={`${id}-start`} viewBox="0 0 16 14" refX="14" refY="7" markerWidth={14} markerHeight={12} orient="auto-start-reverse">
                <path d="M1 7L7 1L14 7L7 13Z" fill={symbol === "composition" ? color : fill} stroke={color} strokeWidth="1.5"/>
            </marker>}
        </defs>}
        <path className="uml-connection-line" d={route.path} stroke={color} strokeWidth={item.outlineWidth}
            strokeDasharray={item.outlineStyle === "dashed" ? "8 5" : item.outlineStyle === "dotted" ? "2 4" : undefined}
            markerStart={diamond ? `url(#${id}-start)` : undefined} markerEnd={arrow ? `url(#${id}-end)` : undefined}/>
        {symbol === "destroy-message" && <path d={`M${route.end.x - 8} ${route.end.y - 8}l16 16m0-16l-16 16`} stroke={color} strokeWidth={2}/>}
        {symbol === "containment" && <g stroke={color} fill={fill}><circle cx={route.start.x} cy={route.start.y} r={8}/><path d={`M${route.start.x - 5} ${route.start.y}h10m-5-5v10`}/></g>}
    </>
})

const ConnectionLabel = memo(function ConnectionLabel({entry: {item, route, label, lines, lineHeight}, skeleton}: {
    entry: RoutedConnection; skeleton: boolean
}) {
    if (!label) return null
    const fontSize = item.fontSize
    const visibleLines = skeleton ? lines.slice(0, 3) : lines
    const lineWidth = (line: string) => (skeleton ? Math.min(line.length, 24) : line.length) * fontSize * .66
    const lineY = (index: number) => route.label.y + (index - (visibleLines.length - 1) / 2) * lineHeight
    const width = visibleLines.reduce((max, line) => Math.max(max, lineWidth(line)), 0) + 12
    const height = visibleLines.length * lineHeight + 8
    const barHeight = fontSize * .4
    return <>
        <rect className="uml-connection-label-background" fill="var(--background)"
            x={route.label.x - width / 2} y={route.label.y - height / 2} width={width} height={height} rx={3}/>
        {skeleton ? <path className="uml-connection-text-skeleton" aria-hidden="true" d={visibleLines.map((line, index) => {
            const width = lineWidth(line)
            return width > 0 ? `M${route.label.x - width / 2} ${lineY(index) - barHeight / 2}h${width}v${barHeight}h${-width}Z` : ""
        }).join(" ")}/> :
            <text textAnchor="middle" dominantBaseline="central" fontSize={fontSize} fill={item.textColor === "auto" ? "var(--foreground)" : item.textColor}>
                {visibleLines.map((line, index) => <tspan key={index} x={route.label.x} y={lineY(index)}>{line}</tspan>)}
            </text>}
    </>
})

export function UmlConnectionsLayer({items,selectedIds,canEdit,zoom,viewport,draft,editingLabelId,canInteract=true,simplifyText=false,onSelect,onEditLabel,onEndpoint,onBend}: {items:CanvasItem[];selectedIds:string[];canEdit:boolean;zoom:number;viewport?:Bounds;draft?:CanvasItem;editingLabelId?:string;canInteract?:boolean;simplifyText?:boolean;onSelect:(id:string,additive:boolean)=>void;onEditLabel:(id:string)=>void;onEndpoint:(event:PointerEvent,id:string,end:"start"|"end")=>void;onBend:(event:PointerEvent,id:string,index:number)=>void}) {
    const prefix=`uml-link-${useId().replaceAll(":","")}`
    const itemsById = useMemo(() => new Map(items.map(item => [item.id, item])), [items])
    const routes = useMemo(() => visibleUmlItems(items).filter(item => item.connection)
        .map(item => routeConnection(items, item, itemsById)), [items, itemsById])
    const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds])
    const draw = (entry: RoutedConnection, preview = false) => {
        const {item, route: r, sourceText, targetText} = entry
        const c=item.connection!,selected=selectedIdSet.has(item.id)&&!preview
        return <g key={item.id} data-canvas-item-id={preview?undefined:item.id} className={`uml-live-connection ${selected?"selected":""} ${preview?"preview":""}`} role={preview?undefined:"button"} tabIndex={preview?undefined:0} aria-label={preview?undefined:`${item.umlSymbol} connection${item.text?`: ${item.text}`:""}`} onPointerDown={event=>{if(!canInteract)return;event.stopPropagation();if(!preview)onSelect(item.id,event.shiftKey||event.ctrlKey||event.metaKey)}} onDoubleClick={event=>{event.stopPropagation();if(!preview&&canInteract&&canEdit&&!item.locked)onEditLabel(item.id)}} onKeyDown={event=>{if(event.key==="Enter"&&!preview&&canInteract&&canEdit&&!item.locked){event.preventDefault();event.stopPropagation();onEditLabel(item.id)}}}>
            {!preview&&<path className="uml-connection-hit" d={r.path} style={{strokeWidth:Math.max(14/zoom,item.outlineWidth+8)}}/>}
            <ConnectionArtwork entry={entry} prefix={prefix}/>
            {editingLabelId !== item.id && <ConnectionLabel entry={entry} skeleton={simplifyText}/>}
            <EndpointLabel x={r.start.x+12} y={r.start.y+20} text={sourceText} simplifyText={simplifyText}/>
            <EndpointLabel x={r.end.x-12} y={r.end.y+20} text={targetText} simplifyText={simplifyText} end/>
            {selected&&canEdit&&!item.locked&&editingLabelId!==item.id&&<><circle className="uml-reconnect-handle" cx={r.start.x} cy={r.start.y} r={6/zoom} aria-label="Reconnect source" onPointerDown={event=>onEndpoint(event,item.id,"start")}/><circle className="uml-reconnect-handle" cx={r.end.x} cy={r.end.y} r={6/zoom} aria-label="Reconnect target" onPointerDown={event=>onEndpoint(event,item.id,"end")}/>{c.bends.length?c.bends.map((p,index)=><circle key={index} className="uml-bend-handle" cx={p.x} cy={p.y} r={5/zoom} aria-label={`Move waypoint ${index+1}`} onPointerDown={event=>onBend(event,item.id,index)}/>):<circle className="uml-bend-handle" cx={r.waypoint.x} cy={r.waypoint.y} r={5/zoom} aria-label="Drag to add waypoint" onPointerDown={event=>onBend(event,item.id,0)}/>}</>}
        </g>
    }
    return <svg width="1" height="1" overflow="visible" className="uml-live-connections" style={{zIndex:items.length+3}} aria-label="UML connections">
        {routes.map(entry => entry.item.id !== draft?.id && (selectedIdSet.has(entry.item.id) || intersectsViewport(entry.bounds, viewport)) ? draw(entry) : null)}
        {draft && draw(routeConnection(items, draft, itemsById), true)}
    </svg>
}
