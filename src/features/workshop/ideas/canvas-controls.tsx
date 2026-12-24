import {type ReactNode} from "react"
import {Focus, Hand, Minus, MousePointer2, Plus} from "lucide-react"

import {Button} from "@/components/ui/button"
import {umlToolbarWidth} from "../uml-panel-layout"

export {ShapeSelector} from "./shape-selector"

type CanvasToolbarProps = {
    children?: ReactNode
    backButton?: ReactNode
    diagramTitle?: ReactNode
    tool: "select" | "hand"
    onSelectTool: () => void
    onHandTool: () => void
}

export function CanvasToolbar({children, backButton, diagramTitle, tool, onSelectTool, onHandTool}: CanvasToolbarProps) {
    return <div className="uml-editor-toolbar" role="group" aria-label="Canvas tools" style={{width: umlToolbarWidth}}>
        <div className="uml-toolbar-group">
            {backButton}
            {diagramTitle}
            <Button aria-label="Select tool" data-tooltip="Select tool" aria-pressed={tool === "select"}
                    onClick={onSelectTool} size="icon-sm" type="button" variant="ghost"><MousePointer2/></Button>
            <Button aria-label="Hand tool" data-tooltip="Hand tool" aria-pressed={tool === "hand"} onClick={onHandTool} size="icon-sm"
                    type="button" variant="ghost"><Hand/></Button>
        </div>
        {children}
    </div>
}

export function ZoomControls({zoom, onZoom, onFit}: {
    zoom: number;
    onZoom: (zoom: number) => void;
    onFit: () => void
}) {
    const percentage = `${Number((zoom * 100).toPrecision(3))}%`
    return <div className="workshop-zoom-control" onPointerDown={(event) => event.stopPropagation()}>
        <Button aria-label="Zoom out" onClick={() => onZoom(zoom / 1.2)} size="icon-sm" type="button"
                variant="ghost"><Minus/></Button>
        <Button className="workshop-zoom-value" aria-label={`${percentage}, reset zoom to 100%`} data-tooltip="Reset to 100%" onClick={() => onZoom(1)} size="sm" type="button"
                variant="ghost">{percentage}</Button>
        <Button aria-label="Zoom in" onClick={() => onZoom(zoom * 1.2)} size="icon-sm" type="button"
                variant="ghost"><Plus/></Button>
        <span/>
        <Button aria-label="Center and fit all shapes" data-tooltip="Center and fit all shapes" onClick={onFit} size="icon-sm"
                type="button" variant="ghost"><Focus/></Button>
    </div>
}
