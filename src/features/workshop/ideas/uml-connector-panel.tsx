import {ArrowLeftRight, LockKeyhole, RotateCcw, Trash2, UnlockKeyhole} from "lucide-react"
import {Button} from "@/components/ui/button"
import {WorkshopSelect} from "../workshop-select"
import type {CanvasItem} from "../shape-clipboard"
import {umlPresets} from "../uml-catalog"
import {canConnectUmlShape, canUseUmlPort, umlCirclePorts, umlConnectionRoute, umlEndpointPoint} from "../uml-connections"
import {umlConnectorSymbols, umlLineMarkers, umlSides, umlWaypointLimit, type UmlConnection, type UmlConnectorSymbol, type UmlEndpoint, type UmlLineMarker} from "../uml-connection-types"
import {updateUmlShapeStyle, withUmlThemeColors, type UmlColorMode} from "../uml-colors"

const markerLabels: Record<UmlLineMarker, string> = {none: "None", arrow: "Open arrow", "filled-arrow": "Filled arrow",
    triangle: "Open triangle", diamond: "Open diamond", "filled-diamond": "Filled diamond", circle: "Circle"}

export function UmlConnectorPanel({item,theme,items,onChange,onDelete}: {item:CanvasItem;theme:UmlColorMode;items:CanvasItem[];onChange:(item:CanvasItem)=>void;onDelete:()=>void}) {
    const c=item.connection!
    const circlePorts = umlCirclePorts(items)

    const patch=(changes:Partial<CanvasItem>)=>onChange(updateUmlShapeStyle(item, theme, changes)),connection=(changes:Partial<UmlConnection>)=>patch({connection:{...c,...changes}})
    function numeric(value: number, min: number, max: number, apply: (value: number) => void) {
        if (Number.isFinite(value)) apply(Math.max(min, Math.min(max, value)))
    }
    function addJoint() {
        const route = umlConnectionRoute(items, item)
        const longest = route.segments.reduce((best, segment, index) => segment.length > (route.segments[best]?.length ?? 0) ? index : best, 0)
        const midpoint = route.segments[longest]?.midpoint
        if (!midpoint) return
        const elbow = c.routing === "orthogonal"
        const points = elbow ? route.points.slice(1, -1) : c.bends
        if (points.length >= umlWaypointLimit) return
        connection({bends: points.toSpliced(longest, 0, midpoint), orthogonalBends: elbow || undefined})
    }
    function marker(which: "startMarker" | "endMarker") {
        const label = which === "startMarker" ? "Start marker" : "End marker"
        return <label>{label}<WorkshopSelect aria-label={label} value={c[which] ?? "auto"} onValueChange={value => connection({[which]: value === "auto" ? undefined : value as UmlLineMarker})}>
            <option value="auto">By relationship</option>
            {umlLineMarkers.map(style => <option key={style} value={style}>{markerLabels[style]}</option>)}
        </WorkshopSelect></label>
    }
    function endpoint(which: "start" | "end") {
        const e = c[which], source = which === "start", other = c[source ? "end" : "start"]
        const shapeId = "shapeId" in e ? e.shapeId : ""
        const preferred = source ? "right" : "left"
        const canUse = (candidate: UmlEndpoint) => canUseUmlPort(circlePorts, candidate, other, e)
        const availableSide = (id: string) => ([preferred, ...umlSides] as const).find(side =>
            canUse({shapeId: id, side, offset: .5})
        )
        function changeShape(id: string) {
            if (!id) {
                connection({[which]: umlEndpointPoint(items, e)})
                return
            }
            const side = availableSide(id)
            if (side) connection({[which]: {shapeId: id, side, offset: .5}})
        }
        return <details open>
            <summary>{source ? "Source" : "Target"}</summary>
            <label>Shape<WorkshopSelect value={shapeId} onValueChange={changeShape}>
                <option value="">Free endpoint</option>
                {items.filter(canConnectUmlShape).map(node => <option key={node.id} value={node.id} disabled={!availableSide(node.id)}>
                    {node.umlDetails?.name || node.text.split("\n")[0] || node.umlSymbol}
                </option>)}
            </WorkshopSelect></label>
            {"shapeId" in e ? <>
                <label>Side<WorkshopSelect value={e.side} onValueChange={value => {
                    const side = umlSides.find(side => side === value)
                    if (!side) return
                    const candidate = {...e, side}
                    if (canUse(candidate)) connection({[which]: candidate})
                }}>
                    {umlSides.map(side => <option key={side} value={side} disabled={!canUse({...e, side})}>{side}</option>)}
                </WorkshopSelect></label>
                {!circlePorts.has(shapeId) && <label>Position on edge (%)<input type="number" min={0} max={100}
                    value={Math.round(e.offset * 100)} onChange={event => {
                        const value = event.target.valueAsNumber
                        if (Number.isFinite(value)) connection({[which]: {...e, offset: Math.max(0, Math.min(1, value / 100))}})
                    }}/></label>}
            </> : <div className="uml-property-pair">
                {(["x", "y"] as const).map(axis => <label key={axis}>{axis}<input type="number" value={e[axis]} onChange={event => {
                    const value = event.target.valueAsNumber
                    if (Number.isFinite(value)) connection({[which]: {...e, [axis]: value}})
                }}/></label>)}
            </div>}
            <label>Role<input maxLength={100} value={source ? c.sourceRole : c.targetRole}
                onChange={event => connection(source ? {sourceRole: event.target.value} : {targetRole: event.target.value})}/></label>
            <label>Multiplicity<input maxLength={100} value={source ? c.sourceMultiplicity : c.targetMultiplicity} placeholder="1 · 0..1 · 0..*"
                onChange={event => connection(source ? {sourceMultiplicity: event.target.value} : {targetMultiplicity: event.target.value})}/></label>
        </details>
    }
    return <div className="workshop-shape-properties uml-connector-panel" data-shape-properties onPointerDown={event=>event.stopPropagation()} onWheel={event=>event.stopPropagation()}>
        <Button size="sm" variant="ghost" onClick={()=>patch({locked:!item.locked})}>{item.locked?<UnlockKeyhole/>:<LockKeyhole/>}{item.locked?"Unlock":"Lock"}</Button>
        <fieldset disabled={item.locked}><label>UML relationship<WorkshopSelect value={item.umlSymbol!} onValueChange={value=>patch({umlSymbol:value as UmlConnectorSymbol,outlineStyle:["realization","dependency","include","extend","reply","create-message","note-link"].includes(value)?"dashed":"solid"})}>{umlConnectorSymbols.map(symbol=><option key={symbol} value={symbol}>{umlPresets.find(p=>p.changes?.umlSymbol===symbol)?.label||symbol}</option>)}</WorkshopSelect></label>
        <details open>
            <summary>Line</summary>
            <label>Routing<WorkshopSelect aria-label="Routing" value={c.routing} onValueChange={routing=>connection({routing:routing as UmlConnection["routing"],bends:[],orthogonalBends:undefined})}><option value="straight">Straight</option><option value="orthogonal">Elbow</option><option value="curve">Curve</option></WorkshopSelect></label>
            <div className="uml-property-pair">
                <label>Line color<input type="color" value={withUmlThemeColors(item, theme).outlineColor} onChange={event=>patch({outlineColor:event.target.value})}/></label>
                <label>Line width<input type="number" min={1} max={20} value={item.outlineWidth} onChange={event=>numeric(event.target.valueAsNumber,1,20,outlineWidth=>patch({outlineWidth}))}/></label>
            </div>
            <label>Line style<WorkshopSelect aria-label="Line style" value={item.outlineStyle} onValueChange={outlineStyle=>patch({outlineStyle:outlineStyle as CanvasItem["outlineStyle"]})}><option value="solid">Solid</option><option value="dashed">Dashed</option><option value="dotted">Dotted</option></WorkshopSelect></label>
            <div className="uml-property-pair">
                {c.routing === "orthogonal" && <label>Corner radius (px)<input type="number" min={0} max={300} value={item.cornerRadius} onChange={event=>numeric(event.target.valueAsNumber,0,300,cornerRadius=>patch({cornerRadius}))}/></label>}
                <label>Opacity (%)<input type="number" min={0} max={100} value={Math.round((c.opacity ?? 1) * 100)} onChange={event=>numeric(event.target.valueAsNumber,0,100,value=>connection({opacity:value / 100}))}/></label>
            </div>
            <div className="uml-property-pair">{marker("startMarker")}{marker("endMarker")}</div>
            <label>Endpoint size (%)<input type="number" min={50} max={300} value={Math.round((c.markerScale ?? 1) * 100)} onChange={event=>numeric(event.target.valueAsNumber,50,300,value=>connection({markerScale:value / 100}))}/></label>
            <Button size="sm" variant="outline" onClick={()=>connection({start:c.end,end:c.start,startMarker:c.endMarker,endMarker:c.startMarker,sourceMultiplicity:c.targetMultiplicity,targetMultiplicity:c.sourceMultiplicity,sourceRole:c.targetRole,targetRole:c.sourceRole,bends:[...c.bends].reverse()})}><ArrowLeftRight/>Reverse direction</Button>
            <div className="uml-property-pair">
                <Button size="sm" variant="outline" disabled={c.bends.length >= umlWaypointLimit} onClick={addJoint}>Add joint</Button>
                <Button size="sm" variant="outline" disabled={!c.bends.length} onClick={()=>connection({bends:[],orthogonalBends:undefined})}><RotateCcw/>Reset line</Button>
            </div>
        </details>
        <details>
        <summary>Label and message</summary>
        <label>Label / event<textarea maxLength={100000} value={item.text} rows={3} onChange={event=>patch({text:event.target.value})}/></label><label>Guard condition<input maxLength={500} value={c.guard} placeholder="condition · else" onChange={event=>connection({guard:event.target.value})}/></label>
        <label>Effect / action<input maxLength={2000} value={c.effect??""} placeholder="action()" onChange={event=>connection({effect:event.target.value})}/></label>
        <label>Message number (optional)<input type="number" min={1} max={10000} value={c.number??""} onChange={event=>connection({number:event.target.value?Math.max(1,Math.min(10000,Math.round(event.target.valueAsNumber)||1)):null})}/></label>
        <label>Label size<input type="number" min={1} max={1000} value={item.fontSize} onChange={event=>{const size=event.target.valueAsNumber;if(Number.isFinite(size))patch({fontSize:Math.max(1,Math.min(1000,size))})}}/></label>
        </details>
        {endpoint("start")}{endpoint("end")}<Button size="sm" variant="outline" onClick={onDelete}><Trash2/>Delete connection</Button></fieldset>
    </div>
}
