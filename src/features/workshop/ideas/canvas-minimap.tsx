import {Maximize2} from "lucide-react"
import {type PointerEvent as ReactPointerEvent, useLayoutEffect, useMemo, useRef, useState} from "react"

import {type Bounds, combinedBounds} from "../canvas-view"
import type {CanvasItem} from "../shape-clipboard"

function mapped(rect: Bounds, scale: number, x: number, y: number) {
    return {x: x + rect.x * scale, y: y + rect.y * scale,
        width: Math.max(.5, rect.width * scale), height: Math.max(.5, rect.height * scale)}
}

export function CanvasMinimap({items, viewport, navigating = false, observeViewport, onNavigate, onNavigateEnd}: {
    items: CanvasItem[];
    viewport: Bounds;
    navigating?: boolean;
    observeViewport?: (onViewport: (viewport: Bounds) => void) => () => void;
    onNavigate: (x: number, y: number) => void
    onNavigateEnd?: () => void
}) {
    const [dragBounds, setDragBounds] = useState<Bounds>()
    const pointer = useRef<number | null>(null)
    const itemBounds = useMemo(() => items.length ? combinedBounds(items) : null, [items])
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
    const shapePreviews = useMemo(() => items.map(item => {
        const {x, y, width, height, cornerRadius} = item
        const centerX = x + width / 2
        const centerY = y + height / 2
        return <rect key={item.id} x={x} y={y} width={width} height={height} rx={cornerRadius}
            transform={`rotate(${item.rotation} ${centerX} ${centerY})`}
            fill={item.appearance === "fill" ? item.fillColor : "none"}
            stroke={item.outlineStyle === "none" ? "none" : item.outlineColor}
            strokeWidth={1} vectorEffect="non-scaling-stroke"/>
    }), [items])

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
                <g transform={`translate(${mapX} ${mapY}) scale(${scale})`} pointerEvents="none">{shapePreviews}</g>
                {observeViewport ? <rect ref={marker} width={1} height={1} fill="#818cf81a" stroke="#818cf8" strokeWidth={1}
                    vectorEffect="non-scaling-stroke" pointerEvents="none"/>
                    : <rect {...mapped(viewport, scale, mapX, mapY)} fill="#818cf81a" stroke="#818cf8" strokeWidth={1}/>}
            </svg>
            <span><Maximize2/> Drag to navigate</span>
        </div>
    )
}
