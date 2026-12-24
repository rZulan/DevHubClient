import {Crosshair} from "lucide-react"
import {type PointerEvent as ReactPointerEvent, useLayoutEffect, useMemo, useRef, useState} from "react"

import {type Bounds, combinedBounds} from "../canvas-view"
import type {CanvasItem} from "../shape-clipboard"
import {ShapeGeometry} from "./shape-geometry"

const nonShapeKinds = new Set<CanvasItem["kind"]>(["line", "arrow", "double-arrow", "elbow-arrow", "text"])

function mapped(rect: Bounds, scale: number, x: number, y: number) {
    return {x: x + rect.x * scale, y: y + rect.y * scale,
        width: Math.max(.5, rect.width * scale), height: Math.max(.5, rect.height * scale)}
}

export function CanvasMinimap({items, viewport, navigating = false, observeViewport, onNavigate, onNavigateEnd, onFit}: {
    items: CanvasItem[];
    viewport: Bounds;
    navigating?: boolean;
    observeViewport?: (onViewport: (viewport: Bounds) => void) => () => void;
    onNavigate: (x: number, y: number) => void
    onNavigateEnd?: () => void
    onFit: () => void
}) {
    const [dragBounds, setDragBounds] = useState<Bounds>()
    const pointer = useRef<number | null>(null)
    const shapes = useMemo(() => items.filter(item => !item.hidden && !item.connection && item.umlSymbol !== "constraint" && !nonShapeKinds.has(item.kind)), [items])
    const itemBounds = useMemo(() => shapes.length ? combinedBounds(shapes) : null, [shapes])
    const currentBounds = itemBounds ? combinedBounds([itemBounds, viewport]) : viewport
    const restingBounds = useRef(currentBounds)
    const bounds = dragBounds ?? (navigating ? restingBounds.current : currentBounds)
    useLayoutEffect(() => {
        if (!navigating && !dragBounds) restingBounds.current = currentBounds
    }, [currentBounds, dragBounds, navigating])
    const scale = Math.min(144 / Math.max(bounds.width, 1), 74 / Math.max(bounds.height, 1))
    const offsetX = (160 - bounds.width * scale) / 2
    const offsetY = (90 - bounds.height * scale) / 2
    const mapX = offsetX - bounds.x * scale
    const mapY = offsetY - bounds.y * scale
    const marker = useRef<SVGRectElement>(null)
    useLayoutEffect(() => {
        const rect = marker.current
        if (!observeViewport || !rect) return
        return observeViewport(view => {
            const {x, y, width, height} = mapped(view, scale, mapX, mapY)
            rect.setAttribute("transform", `translate(${x} ${y}) scale(${width} ${height})`)
        })
    }, [observeViewport, scale, mapX, mapY])
    const shapePreviews = useMemo(() => shapes.map(item => {
        const {x, y, width, height, rotation, flipHorizontal, flipVertical} = item
        const transform = `translate(${x + width / 2} ${y + height / 2}) rotate(${rotation}) scale(${flipHorizontal ? -1 : 1} ${flipVertical ? -1 : 1})`
        return <g key={item.id} transform={transform}>
            <svg x={-width / 2} y={-height / 2} width={width} height={height} overflow="visible"><ShapeGeometry item={item}/></svg>
        </g>
    }), [shapes])

    function navigate(event: ReactPointerEvent<SVGSVGElement>) {
        const rect = event.currentTarget.getBoundingClientRect()
        onNavigate(bounds.x + ((event.clientX - rect.left) * 160 / rect.width - offsetX) / scale, bounds.y + ((event.clientY - rect.top) * 90 / rect.height - offsetY) / scale)
    }

    function stop(event: ReactPointerEvent<SVGSVGElement>) {
        if (pointer.current !== event.pointerId) return
        pointer.current = null
        setDragBounds(undefined)
        onNavigateEnd?.()
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    }

    return (
        <div className="workshop-canvas-minimap" onPointerDown={(event) => event.stopPropagation()}
             onWheel={(event) => event.stopPropagation()}>
            <svg className="workshop-minimap-map" viewBox="0 0 160 90" role="img"
                 aria-label="Canvas overview. Click or drag to navigate; highlighted rectangle shows the visible area."
                 onPointerDown={(event) => {
                     if (event.button !== 0 || !event.isPrimary) return
                     event.preventDefault()
                     pointer.current = event.pointerId
                     setDragBounds(bounds)
                     event.currentTarget.setPointerCapture(event.pointerId)
                     navigate(event)
                 }} onPointerMove={(event) => {
                if (pointer.current === event.pointerId) navigate(event)
            }} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}>
                <g className="uml-minimap-shapes" transform={`translate(${mapX} ${mapY}) scale(${scale})`} pointerEvents="none">{shapePreviews}</g>
                {observeViewport ? <rect className="uml-minimap-viewport" ref={marker} width={1} height={1}/>
                    : <rect className="uml-minimap-viewport" {...mapped(viewport, scale, mapX, mapY)}/>}
            </svg>
            <button type="button" className="workshop-minimap-center" aria-label="Fit diagram to view" data-tooltip="Fit diagram to view" onClick={onFit}>
                <Crosshair aria-hidden="true"/>
            </button>
        </div>
    )
}
