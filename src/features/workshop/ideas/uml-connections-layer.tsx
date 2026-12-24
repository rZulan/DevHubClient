import {memo, useId, useMemo, type PointerEvent} from "react"
import {combinedBounds, type Bounds} from "../canvas-view"
import {intersectsViewport} from "../canvas-visibility"
import type {CanvasItem} from "../shape-clipboard"
import {umlConnectionLabel, umlConnectionRoute, visibleUmlItems} from "../uml-connections"
import {umlWaypointLimit} from "../uml-connection-types"
import {umlSegmentAxis} from "../uml-line-path"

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
    let labelBounds: Bounds | undefined
    if (label) {
        const width = lines.reduce((max, line) => Math.max(max, line.length), 0) * item.fontSize * .66 + 12
        const height = lines.length * lineHeight + 8
        labelBounds = {x: route.label.x - width / 2, y: route.label.y - height / 2, width, height}
        bounds.push(labelBounds)
    }
    if (sourceText) bounds.push({x: route.start.x + 12, y: route.start.y, width: sourceText.length * 12, height: 24})
    if (targetText) bounds.push({x: route.end.x - 12 - targetText.length * 12, y: route.end.y, width: targetText.length * 12, height: 24})
    const union = combinedBounds(bounds)
    const padding = item.outlineWidth / 2 + 8
    return {item, route, label, labelBounds, lines, lineHeight, sourceText, targetText,
        bounds: {x: union.x - padding, y: union.y - padding, width: union.width + 2 * padding, height: union.height + 2 * padding}}
}

type RoutedConnection = ReturnType<typeof routeConnection>

const ConnectionArtwork = memo(function ConnectionArtwork({entry: {item, route}, prefix}: {entry: RoutedConnection; prefix: string}) {
    const id = `${prefix}-${item.id.replaceAll(/[^a-zA-Z0-9_-]/g, "")}`
    const symbol = item.umlSymbol ?? ""
    const connection = item.connection!
    const start = connection.startMarker ?? (symbol === "aggregation" ? "diamond" : symbol === "composition" ? "filled-diamond" : "none")
    const end = connection.endMarker ?? (["association", "aggregation", "composition", "note-link", "containment"].includes(symbol) ? "none"
        : ["sync", "extension"].includes(symbol) ? "filled-arrow" : ["generalization", "realization"].includes(symbol) ? "triangle" : "arrow")
    const color = item.outlineColor
    const fill = "var(--background)"
    const markerPaths = {arrow: "M2 2L14 8L2 14", "filled-arrow": "M2 2L14 8L2 14Z", triangle: "M2 2L14 8L2 14Z",
        diamond: "M1 8L7.5 2L14 8L7.5 14Z", "filled-diamond": "M1 8L7.5 2L14 8L7.5 14Z", circle: "M14 8a6 6 0 1 0 -12 0a6 6 0 1 0 12 0Z"}
    function marker(which: "start" | "end", style: typeof start, run: number) {
        if (style === "none" || run <= 0) return null
        // Leave room for the arrowhead before the first bend.
        const size = Math.min(14 * (connection.markerScale ?? 1), run * 1.18)
        return <marker markerUnits="userSpaceOnUse" id={`${id}-${which}`} viewBox="0 0 16 16" refX="14" refY="8" markerWidth={size} markerHeight={size} orient="auto-start-reverse" overflow="visible">
            <path d={markerPaths[style]} fill={style === "arrow" ? "none" : style.startsWith("filled-") ? color : fill} stroke={color} strokeWidth="1.5"/>
        </marker>
    }
    return <g opacity={connection.opacity ?? 1} pointerEvents="none">
        {(start !== "none" || end !== "none") && <defs>{marker("start", start, route.startRun)}{marker("end", end, route.endRun)}</defs>}
        <path className="uml-connection-line" d={route.path} stroke={color} strokeWidth={item.outlineWidth}
            strokeDasharray={item.outlineStyle === "dashed" ? "8 5" : item.outlineStyle === "dotted" ? "2 4" : undefined}
            markerStart={start !== "none" && route.startRun > 0 ? `url(#${id}-start)` : undefined} markerEnd={end !== "none" && route.endRun > 0 ? `url(#${id}-end)` : undefined}/>
        {symbol === "destroy-message" && connection.endMarker === undefined && <path d={`M${route.end.x - 8} ${route.end.y - 8}l16 16m0-16l-16 16`} stroke={color} strokeWidth={2}/>}
        {symbol === "containment" && connection.startMarker === undefined && <g stroke={color} fill={fill}><circle cx={route.start.x} cy={route.start.y} r={8}/><path d={`M${route.start.x - 5} ${route.start.y}h10m-5-5v10`}/></g>}
    </g>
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

export function UmlConnectionsLayer({items,selectedIds,canEdit,zoom,viewport,draft,editingLabelId,canInteract=true,simplifyText=false,onSelect,onEditLabel,onEndpoint,onBend,onSegment}: {
    items: CanvasItem[]; selectedIds: string[]; canEdit: boolean; zoom: number; viewport?: Bounds; draft?: CanvasItem; editingLabelId?: string; canInteract?: boolean; simplifyText?: boolean
    onSelect: (id: string, additive: boolean) => void; onEditLabel: (id: string) => void
    onEndpoint: (event: PointerEvent, id: string, end: "start" | "end") => void
    onBend: (event: PointerEvent, id: string, index: number, insert?: boolean) => void
    onSegment?: (event: PointerEvent, id: string, index: number, quarter: boolean, points: RoutedConnection["route"]["points"]) => void
}) {
    const prefix=`uml-link-${useId().replaceAll(":","")}`
    const itemsById = useMemo(() => new Map(items.map(item => [item.id, item])), [items])
    const routes = useMemo(() => visibleUmlItems(items).filter(item => item.connection)
        .map(item => routeConnection(items, item, itemsById)), [items, itemsById])
    const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds])
    const draw = (entry: RoutedConnection, preview = false) => {
        const {item, route: r, labelBounds, sourceText, targetText} = entry
        const c=item.connection!,selected=selectedIdSet.has(item.id)&&!preview
        const overlapsLabel = ({x,y}: {x:number;y:number}) => !!labelBounds && x >= labelBounds.x - 9 / zoom
            && x <= labelBounds.x + labelBounds.width + 9 / zoom && y >= labelBounds.y - 6 / zoom && y <= labelBounds.y + labelBounds.height + 6 / zoom
        return <g key={item.id} data-canvas-item-id={preview?undefined:item.id} className={`uml-live-connection ${selected?"selected":""} ${preview?"preview":""}`} role={preview?undefined:"button"} tabIndex={preview?undefined:0} aria-label={preview?undefined:`${item.umlSymbol} connection${item.text?`: ${item.text}`:""}`} onPointerDown={event=>{if(!canInteract)return;event.stopPropagation();if(!preview)onSelect(item.id,event.shiftKey||event.ctrlKey||event.metaKey)}} onDoubleClick={event=>{event.stopPropagation();if(!preview&&canInteract&&canEdit&&!item.locked)onEditLabel(item.id)}} onKeyDown={event=>{if(event.key==="Enter"&&!preview&&canInteract&&canEdit&&!item.locked){event.preventDefault();event.stopPropagation();onEditLabel(item.id)}}}>
            {!preview&&<path className="uml-connection-hit" d={r.path} style={{strokeWidth:Math.max(14/zoom,item.outlineWidth+8)}}/>}
            <ConnectionArtwork entry={entry} prefix={prefix}/>
            {editingLabelId !== item.id && <ConnectionLabel entry={entry} skeleton={simplifyText}/>}
            <EndpointLabel x={r.start.x+12} y={r.start.y+20} text={sourceText} simplifyText={simplifyText}/>
            <EndpointLabel x={r.end.x-12} y={r.end.y+20} text={targetText} simplifyText={simplifyText} end/>
            {selected && canEdit && canInteract && !simplifyText && !item.locked && editingLabelId !== item.id && <>
                {r.segments.map((segment, index) => {
                    const {start, end, midpoint, quarter, threeQuarter, length} = segment
                    if (length * zoom < 22 || c.bends.length >= umlWaypointLimit && c.routing !== "orthogonal") return null
                    const axis = c.routing === "orthogonal" && umlSegmentAxis(start, end)
                    if (c.routing === "orthogonal" && !axis) return null
                    const handle = [midpoint, quarter, threeQuarter].find(point => !overlapsLabel(point))
                    if (!handle) return null
                    if (!axis) return <circle key={index} className="uml-joint-insert" cx={handle.x} cy={handle.y} r={4 / zoom} aria-label="Drag to add joint"
                        onPointerDown={event => onBend(event, item.id, index, true)}/>
                    const horizontal = axis === "x"
                    return <g key={index} className="uml-segment-controls" data-axis={axis}>
                        <line className="uml-segment-track" x1={start.x} y1={start.y} x2={end.x} y2={end.y} strokeWidth={12 / zoom}/>
                        <rect className="uml-segment-handle" x={handle.x - (horizontal ? 9 : 4) / zoom} y={handle.y - (horizontal ? 4 : 9) / zoom}
                            width={(horizontal ? 18 : 8) / zoom} height={(horizontal ? 8 : 18) / zoom} rx={3 / zoom} aria-label={`Move ${horizontal ? "horizontal" : "vertical"} segment`}
                            data-tooltip={c.bends.length ? "Drag to move segment · Hold to reset line" : "Drag to move segment"}
                            onPointerDown={event => onSegment?.(event, item.id, index, false, r.points)}/>
                        {length * zoom >= 68 && handle !== quarter && !overlapsLabel(quarter) && <circle className="uml-segment-quarter" cx={quarter.x} cy={quarter.y} r={4 / zoom}
                            aria-label="Drag to add a bend to this segment" onPointerDown={event => onSegment?.(event, item.id, index, true, r.points)}/>}
                    </g>
                })}
                {c.bends.map((p, index) => <circle key={index} className="uml-bend-handle" cx={p.x} cy={p.y} r={(c.orthogonalBends && c.routing === "orthogonal" ? 3 : 5) / zoom}
                    data-uml-joint={index} aria-label={`Move joint ${index + 1}`} data-tooltip="Drag to move joint · Right-click for actions" onPointerDown={event => onBend(event, item.id, index)}/>)}
                <circle className="uml-reconnect-handle" cx={r.start.x} cy={r.start.y} r={6 / zoom} aria-label="Reconnect source" onPointerDown={event => onEndpoint(event, item.id, "start")}/>
                <circle className="uml-reconnect-handle" cx={r.end.x} cy={r.end.y} r={6 / zoom} aria-label="Reconnect target" onPointerDown={event => onEndpoint(event, item.id, "end")}/>
            </>}
        </g>
    }
    return <svg width="1" height="1" overflow="visible" className="uml-live-connections" style={{zIndex:items.length+3}} aria-label="UML connections">
        {routes.map(entry => entry.item.id !== draft?.id && (selectedIdSet.has(entry.item.id) || intersectsViewport(entry.bounds, viewport)) ? draw(entry) : null)}
        {draft && draw(routeConnection(items, draft, itemsById), true)}
    </svg>
}
