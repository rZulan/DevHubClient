import {useRef, useState, type PointerEvent} from "react"
import "./workshop-panel-resizer.css"

export function WorkshopPanelResizer({side, label, width, minimum, maximum, onResize}: {
    side: "left" | "right"; label: string; width: number; minimum: number; maximum: number; onResize: (width: number) => void
}) {
    const drag = useRef<{pointer: number; x: number; width: number} | null>(null)
    const [resizing, setResizing] = useState(false)
    const direction = side === "left" ? 1 : -1
    const resize = (next: number) => onResize(Math.max(minimum, Math.min(maximum, next)))
    function finish(event: PointerEvent<HTMLDivElement>) {
        if (drag.current?.pointer !== event.pointerId) return
        drag.current = null
        setResizing(false)
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    }
    return <div className="workshop-panel-resizer" data-side={side} data-resizing={resizing}
        role="separator" tabIndex={0} aria-label={`Resize ${label}`} aria-orientation="vertical"
        aria-valuemin={minimum} aria-valuemax={Math.round(maximum)} aria-valuenow={Math.round(width)}
        title="Drag to resize. Double-click to reset."
        onPointerDown={event => {
            if (!event.isPrimary || event.button !== 0 || drag.current) return
            event.preventDefault()
            event.currentTarget.focus({preventScroll: true})
            drag.current = {pointer: event.pointerId, x: event.clientX, width}
            event.currentTarget.setPointerCapture(event.pointerId)
            setResizing(true)
        }}
        onPointerMove={event => {
            if (drag.current?.pointer === event.pointerId) resize(drag.current.width + direction * (event.clientX - drag.current.x))
        }}
        onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}
        onDoubleClick={() => resize(minimum)}
        onKeyDown={event => {
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return
            event.preventDefault()
            event.stopPropagation()
            resize(event.key === "Home" ? minimum : event.key === "End" ? maximum
                : width + (event.key === "ArrowRight" ? 1 : -1) * direction * (event.shiftKey ? 48 : 16))
        }}/>
}
