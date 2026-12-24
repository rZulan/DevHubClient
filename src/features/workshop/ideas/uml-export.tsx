import {downloadUmlFile} from "./uml-download"
import {umlDefaultColor, withUmlThemeColors, type UmlColorMode} from "../uml-colors"
import {shapeTextColor} from "./shape-presentation"
import {upgradeUmlConnections, visibleUmlItems} from "../uml-connections"
import {renderToStaticMarkup} from "react-dom/server"
import {combinedBounds} from "../canvas-view"
import type {UmlDiagram} from "../uml-library"
import {umlElementCompartments, umlStateDividerGap, umlStateLabel} from "../uml-elements"
import type {CanvasItem} from "../shape-clipboard"
import {UmlShapeGeometry} from "./uml-shape-geometry"
import {UmlConnectionsLayer} from "./uml-connections-layer"
import type {ExportTaskContext} from "@/features/exports/export-manager"

function renderUmlStateText(item: CanvasItem, foreground: string) {
    const {title, actions} = umlStateLabel(item)
    const automaticTextColor = item.appearance === "fill" ? shapeTextColor(item.fillColor) : foreground
    const titleRows = title ? title.split(/\r?\n/) : []
    const actionRows = actions ? actions.split(/\r?\n/) : []
    const stroke = item.outlineStyle === "none" ? 0 : item.outlineWidth
    const inset = Math.max(8, stroke + 4)
    const lineHeight = item.fontSize * Math.max(1, item.lineHeight)
    const separation = actions ? 2 * umlStateDividerGap + stroke : 0
    const textHeight = (titleRows.length + actionRows.length) * lineHeight + separation
    const alignedTop = item.verticalAlign === "bottom" ? item.height - textHeight - inset
        : item.verticalAlign === "center" ? (item.height - textHeight) / 2 : inset
    const titleTop = Math.max(inset, alignedTop)
    const titleBottom = titleTop + titleRows.length * lineHeight
    const dividerY = titleBottom + umlStateDividerGap + stroke / 2
    const textAnchor = item.textAlign === "right" ? "end" : item.textAlign === "center" ? "middle" : "start"
    const x = textAnchor === "start" ? inset : textAnchor === "end" ? item.width - inset : item.width / 2
    const decoration = [item.underline ? "underline" : "", item.strikethrough ? "line-through" : ""].filter(Boolean).join(" ")
    const dash = item.outlineStyle === "dashed" ? `${stroke * 4} ${stroke * 3}` : item.outlineStyle === "dotted" ? `${stroke} ${stroke * 2}` : undefined

    function renderRows(rows: string[], top: number, weight: number) {
        if (!rows.length) return null
        return <text x={x} y={top + lineHeight / 2} textAnchor={textAnchor} dominantBaseline="central" xmlSpace="preserve"
            fill={item.textColor === "auto" ? automaticTextColor : item.textColor} fontSize={item.fontSize} fontFamily={item.fontFamily}
            fontWeight={weight} fontStyle={item.italic ? "italic" : undefined} letterSpacing={item.letterSpacing} textDecoration={decoration || undefined}>
            {rows.map((row, index) => <tspan key={index} x={x} dy={index ? lineHeight : 0}>{row}</tspan>)}
        </text>
    }

    return <>
        {renderRows(titleRows, titleTop, item.umlDetails ? 600 : item.bold ? 700 : 400)}
        {actions && stroke > 0 && <line x1={stroke / 2} x2={item.width - stroke / 2} y1={dividerY} y2={dividerY}
            stroke={item.outlineColor} strokeWidth={stroke} strokeDasharray={dash}/>}
        {renderRows(actionRows, titleBottom + separation, item.bold ? 700 : 400)}
    </>
}

export function umlSvg(diagram: UmlDiagram, theme: UmlColorMode = "dark") {
    const background = theme === "dark" ? "#151212" : "#ffffff"
    const foreground = umlDefaultColor[theme]
    const items=visibleUmlItems(upgradeUmlConnections(diagram.items)).map(item => withUmlThemeColors(item, theme)),bounds=items.length?combinedBounds(items):{x:0,y:0,width:640,height:400},padding=50,w=bounds.width+padding*2,h=bounds.height+padding*2
    const markup=renderToStaticMarkup(<svg xmlns="http://www.w3.org/2000/svg" width={Math.ceil(w)} height={Math.ceil(h)} viewBox={`${bounds.x-padding} ${bounds.y-padding} ${w} ${h}`}><title>{diagram.name}</title><style>{`.workshop-shape-geometry{overflow:visible}.uml-live-connections{overflow:visible}.uml-connection-hit,.uml-reconnect-handle,.uml-bend-handle{display:none}.uml-connection-line{fill:none}.uml-live-connection text{paint-order:stroke;stroke:${background};stroke-width:4px}.uml-end-label{font-size:12px;fill:${foreground}}`}</style><rect x={bounds.x-padding} y={bounds.y-padding} width={w} height={h} fill={background}/>{items.filter(n=>!n.connection).map(item=>{
        const transform = `translate(${item.x} ${item.y}) rotate(${item.rotation} ${item.width/2} ${item.height/2}) translate(${item.flipHorizontal?item.width:0} ${item.flipVertical?item.height:0}) scale(${item.flipHorizontal?-1:1} ${item.flipVertical?-1:1})`
        if (item.umlSymbol === "state") return <g key={item.id} transform={transform}>
            <UmlShapeGeometry item={item}/>{renderUmlStateText(item, foreground)}
        </g>
        const lines=item.umlDetails?umlElementCompartments(item):[item.text],lineHeight=item.fontSize*item.lineHeight
        const automaticTextColor = item.appearance === "fill" ? shapeTextColor(item.fillColor) : foreground
        let top=10
        return <g key={item.id} transform={transform}><UmlShapeGeometry item={item}/>{lines.map((section, i) => {
            const rows = section.split("\n")
            const sectionY = item.umlDetails ? top : item.verticalAlign === "bottom" ? item.height - rows.length * lineHeight - 8
                : item.verticalAlign === "center" ? (item.height - rows.length * lineHeight) / 2 : top
            top += item.umlDetails && i > 0 ? Math.max(28, (item.height - (lines[0].split("\n").length * lineHeight + 16)) / (lines.length - 1))
                : Math.max(28, rows.length * lineHeight + 16)
            const alignment = item.umlDetails && i > 0 ? "left" : item.textAlign
            const textAnchor = alignment === "right" ? "end" : alignment === "center" ? "middle" : "start"
            const x = textAnchor === "start" ? 10 : textAnchor === "end" ? item.width - 10 : item.width / 2
            return <g key={i}>
                {i > 0 && <line x1={0} x2={item.width} y1={sectionY - 8} y2={sectionY - 8} stroke={item.outlineColor} strokeWidth={item.outlineWidth}/>}
                <text x={x} y={sectionY + item.fontSize} textAnchor={textAnchor} fill={item.textColor === "auto" ? automaticTextColor : item.textColor}
                    fontSize={item.fontSize} fontFamily={item.fontFamily} fontWeight={item.bold || item.umlDetails && i === 0 ? 700 : 400}
                    fontStyle={item.italic ? "italic" : undefined} textDecoration={item.underline ? "underline" : undefined}>
                    {rows.map((line, j) => <tspan key={j} x={x} dy={j ? lineHeight : 0}>{line}</tspan>)}
                </text>
            </g>
        })}</g>
    })}<UmlConnectionsLayer items={items} selectedIds={[]} canEdit={false} zoom={1} onSelect={()=>{}} onEditLabel={()=>{}} onEndpoint={()=>{}} onBend={()=>{}}/></svg>)
    return markup.replaceAll("var(--background)", background).replaceAll("var(--foreground)", foreground)
}

export async function exportUmlPng(svg:string,name:string,context?:ExportTaskContext){
    context?.signal.throwIfAborted();context?.onProgress(10)
    const url=URL.createObjectURL(new Blob([svg],{type:"image/svg+xml;charset=utf-8"}))
    try {
        const img=new Image()
        await new Promise<void>((resolve,reject)=>{img.onload=()=>resolve();img.onerror=()=>reject(new Error("Could not render diagram image"));img.src=url})
        context?.signal.throwIfAborted();context?.onProgress(35)
        const scale=Math.min(2,8192/img.width,8192/img.height,Math.sqrt(16_000_000/(img.width*img.height))),canvas=document.createElement("canvas")
        canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale))
        const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Image export unavailable")
        ctx.drawImage(img,0,0,canvas.width,canvas.height);context?.onProgress(70)
        const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("Image export failed")),"image/png"))
        context?.signal.throwIfAborted();context?.onProgress(95)
        downloadUmlFile(name,blob)
    }finally{URL.revokeObjectURL(url)}
}
