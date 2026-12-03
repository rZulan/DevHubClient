import {shapeTextColor} from "./shape-presentation"
import {shapeFontStack} from "../shape-fonts"
import type {CanvasItem, RichTextRun} from "../shape-clipboard"
import {umlElementCompartments, umlStateDividerGap, umlStateLabel} from "../uml-elements"
import {RichTextContent} from "./rich-text-content"
import {runsFor} from "./rich-text"
export function UmlElementContent({item}:{item:CanvasItem}){return <div className={`uml-element-content uml-element-${item.umlSymbol}`} style={{fontSize:item.fontSize,fontFamily:shapeFontStack(item.fontFamily),lineHeight:item.lineHeight,color:item.textColor==="auto"?item.appearance==="fill"?shapeTextColor(item.fillColor):"var(--foreground)":item.textColor,"--uml-border":item.outlineColor,"--uml-stroke":`${item.outlineWidth}px`} as React.CSSProperties}>{umlElementCompartments(item).map((text,i)=><div key={i} className={i?"uml-compartment":"uml-element-name"}>{text}</div>)}</div>}

function sliceRuns(runs: RichTextRun[], start: number, end = Infinity) {
    let offset = 0
    return runs.flatMap(run => {
        const text = run.text.slice(Math.max(start - offset, 0), Math.max(end - offset, 0))
        offset += run.text.length
        return text ? [{...run, text}] : []
    })
}

export function UmlStateText({item, inset}: {item: CanvasItem; inset: number}) {
    const {title, actions, actionStart} = umlStateLabel(item)
    const structured = Boolean(item.umlDetails)
    const runs = structured ? [] : runsFor(item, "text")

    return <>
        <span className="uml-state-title" style={{paddingInline: inset, fontWeight: structured ? 600 : undefined}}>
            {structured ? title : <RichTextContent runs={sliceRuns(runs, 0, title.length)}/>}
        </span>
        {actions && <span className="uml-state-actions" style={{
            paddingInline: inset,
            paddingTop: umlStateDividerGap,
            marginTop: umlStateDividerGap,
            borderTop: `${item.outlineWidth}px ${item.outlineStyle} ${item.outlineColor}`,
        }}>{structured ? actions : <RichTextContent runs={sliceRuns(runs, actionStart)}/>}</span>}
    </>
}
