import {type PointerEvent, useRef} from "react"

type BoardPan = {
    pointerId: number
    list: HTMLElement | null
    canScrollAcross: boolean
    axis: "horizontal" | "vertical" | null
    x: number
    y: number
}

export function useTodoBoardPan() {
    const gesture = useRef<BoardPan | null>(null)

    function onPointerDown(event: PointerEvent<HTMLDivElement>) {
        const board = event.currentTarget
        const target = event.target
        if (event.pointerType !== "mouse" || event.button !== 0 || board.hasAttribute("data-dragging") ||
            !(target instanceof HTMLElement)) return

        const list = target.closest<HTMLElement>(".workshop-task-list")
        if (target !== board && target !== list && !target.matches(".workshop-todo-empty-column")) return

        const canScrollAcross = board.scrollWidth > board.clientWidth
        const scrollableList = list && list.scrollHeight > list.clientHeight ? list : null
        if (!canScrollAcross && !scrollableList) return

        // Scrolling can bring a draggable task under the original press point.
        event.preventDefault()
        list?.focus({preventScroll: true})
        gesture.current = {pointerId: event.pointerId, list: scrollableList, canScrollAcross, axis: null, x: event.clientX, y: event.clientY}
        board.setPointerCapture(event.pointerId)
    }

    function finishPan(event: PointerEvent<HTMLDivElement>) {
        if (gesture.current?.pointerId !== event.pointerId) return
        gesture.current = null
        const board = event.currentTarget
        delete board.dataset.panning
        if (board.hasPointerCapture(event.pointerId)) board.releasePointerCapture(event.pointerId)
    }

    function onPointerMove(event: PointerEvent<HTMLDivElement>) {
        const pan = gesture.current
        if (!pan || pan.pointerId !== event.pointerId) return
        if (!(event.buttons & 1)) {
            finishPan(event)
            return
        }

        const dx = event.clientX - pan.x
        const dy = event.clientY - pan.y
        const board = event.currentTarget
        if (!pan.axis) {
            const horizontalDistance = pan.canScrollAcross ? Math.abs(dx) : 0
            const verticalDistance = pan.list ? Math.abs(dy) : 0
            if (Math.max(horizontalDistance, verticalDistance) < 5) return
            pan.axis = horizontalDistance >= verticalDistance ? "horizontal" : "vertical"
            board.dataset.panning = ""
        }

        if (pan.axis === "horizontal") board.scrollLeft -= dx
        else if (pan.list) pan.list.scrollTop -= dy
        pan.x = event.clientX
        pan.y = event.clientY
    }

    return {
        onPointerDown,
        onPointerMove,
        onPointerUp: finishPan,
        onPointerCancel: finishPan,
        onLostPointerCapture: finishPan,
    }
}
