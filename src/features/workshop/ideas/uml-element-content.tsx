import type {CSSProperties} from "react"
import {shapeTextColor} from "./shape-presentation"
import {shapeFontStack} from "../shape-fonts"
import type {CanvasItem, RichTextRun} from "../shape-clipboard"
import {umlElementCompartments, umlStateDividerGap, umlStateLabel} from "../uml-elements"
import {RichTextContent} from "./rich-text-content"
import {runsFor} from "./rich-text"

function UmlTextSkeleton({text}: {text: string}) {
    if (!text.trim()) return null
    const lines = text.split("\n", 3)
    const longest = Math.max(...lines.map(line => line.length))
    return <span className="uml-text-skeleton" aria-hidden="true" style={{
        inlineSize: `${Math.min(18, Math.max(1.5, longest * .5))}em`,
        "--uml-skeleton-lines": lines.length,
    } as CSSProperties}/>
}

export function UmlShapeTextPreview({item}: {item: CanvasItem}) {
    const note = item.kind === "note"
    const text = note ? [item.noteHeader, item.noteBody].filter(Boolean).join("\n")
        : item.umlDetails ? umlElementCompartments(item).filter(Boolean).join("\n") : item.text
    if (!text.trim()) return null
    const verticalAlign = note || item.umlDetails ? "top" : item.verticalAlign
    return <div className="workshop-shape-text" aria-hidden="true" style={{
        color: item.textColor !== "auto" ? item.textColor : item.appearance === "fill" ? shapeTextColor(item.fillColor) : "var(--foreground)",
        fontSize: item.fontSize,
        lineHeight: Math.max(1, item.lineHeight),
        textAlign: note ? "left" : item.umlDetails && item.umlSymbol !== "state" ? "center" : item.textAlign,
        justifyContent: verticalAlign === "top" ? "flex-start" : verticalAlign === "bottom" ? "flex-end" : "center",
        padding: Math.max(8, item.outlineStyle === "none" ? 0 : item.outlineWidth + 4),
    }}><div><UmlTextSkeleton text={text}/></div></div>
}

export function UmlElementContent({item}: {item: CanvasItem}) {
    return <div className={`uml-element-content uml-element-${item.umlSymbol}`} style={{
        fontSize: item.fontSize, fontFamily: shapeFontStack(item.fontFamily), lineHeight: item.lineHeight,
        color: item.textColor === "auto" ? item.appearance === "fill" ? shapeTextColor(item.fillColor) : "var(--foreground)" : item.textColor,
        "--uml-border": item.outlineColor, "--uml-stroke": `${item.outlineWidth}px`,
    } as CSSProperties}>{umlElementCompartments(item).map((text, index) =>
        <div key={index} className={index ? "uml-compartment" : "uml-element-name"}>{text}</div>
    )}</div>
}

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
