import {type PointerEvent, useCallback, useEffect, useRef} from "react"
import type {Todo} from "./todo-api"
import {useTodoBoardPan} from "./use-todo-board-pan"

type Column = {element: HTMLElement; list: HTMLElement; id: string; cards: HTMLElement[]}
type Placement = {column: Column; position: number}
type Preview = {
    card: HTMLElement
    slot: HTMLElement
    columns: Map<Element, Column>
    origin: Placement
    placement: Placement
    highlighted: Column | null
    frame: number | undefined
    lastScrollTime: number | undefined
    offsetX: number
    offsetY: number
    lastTiltX: number
    schedule: () => void
    removeListeners: () => void
}
type Gesture = {
    board: HTMLDivElement
    source: HTMLElement
    taskId: string
    todoId: string
    revision: number
    pointerId: number
    startX: number
    startY: number
    x: number
    y: number
    preview?: Preview
}

export function useTodoBoardDrag(
    todo: Pick<Todo, "id" | "boardRevision"> | undefined,
    enabled: boolean,
    onDrop: (taskId: string, todoId: string, columnId: string, position: number, revision: number) => void,
) {
    const drag = useRef<Gesture | null>(null)
    const pan = useTodoBoardPan()

    const cancel = useCallback(() => {
        const gesture = drag.current
        drag.current = null
        const preview = gesture?.preview
        if (!gesture || !preview) return

        if (preview.frame !== undefined) cancelAnimationFrame(preview.frame)
        preview.removeListeners()
        preview.highlighted?.element.classList.remove("workshop-board-column-drop")
        preview.slot.remove()
        preview.card.remove()
        gesture.source.classList.remove("workshop-task-dragging")
        delete gesture.board.dataset.dragging
        if (gesture.source.hasPointerCapture(gesture.pointerId)) gesture.source.releasePointerCapture(gesture.pointerId)
    }, [])
    useEffect(() => cancel, [todo?.id, cancel])

    function activate(gesture: Gesture) {
        const {board, source} = gesture
        const columns = new Map<Element, Column>()
        for (const element of board.querySelectorAll<HTMLElement>("[data-todo-column-id]")) {
            const list = element.querySelector<HTMLElement>(".workshop-task-list")
            if (!list) continue
            const cards = Array.from(list.querySelectorAll<HTMLElement>(":scope > [data-todo-task-id]"))
            columns.set(element, {element, list, id: element.dataset.todoColumnId!, cards})
        }

        const originElement = source.closest("[data-todo-column-id]")
        const originColumn = originElement ? columns.get(originElement) : undefined
        const originPosition = originColumn?.cards.indexOf(source) ?? -1
        if (!originColumn || originPosition < 0) return
        originColumn.cards.splice(originPosition, 1)

        const bounds = source.getBoundingClientRect()
        const card = source.cloneNode(true) as HTMLElement
        card.classList.add("workshop-task-drag-preview")
        card.inert = true
        card.setAttribute("aria-hidden", "true")
        card.removeAttribute("id")
        card.removeAttribute("data-todo-task-id")
        card.querySelectorAll("[id]").forEach(element => element.removeAttribute("id"))
        card.style.width = `${bounds.width}px`
        card.style.height = `${bounds.height}px`

        const slot = document.createElement("div")
        slot.className = "workshop-task-drop-slot"
        slot.setAttribute("aria-hidden", "true")
        slot.style.height = `${bounds.height}px`
        const origin = {column: originColumn, position: originPosition}

        const preview: Preview = {
            card, slot, columns, origin, placement: origin, highlighted: null,
            frame: undefined, lastScrollTime: undefined,
            offsetX: gesture.startX - bounds.left, offsetY: gesture.startY - bounds.top,
            lastTiltX: gesture.startX,
            schedule,
            removeListeners: () => {
                board.removeEventListener("scroll", schedule, true)
                window.removeEventListener("keydown", onEscape)
                window.removeEventListener("blur", cancel)
            },
        }
        gesture.preview = preview

        function schedule() {
            preview.frame ??= requestAnimationFrame(update)
        }

        function update(time: number) {
            preview.frame = undefined
            if (!board.isConnected || !source.isConnected) {cancel(); return}

            const {x, y} = gesture
            const elapsed = preview.lastScrollTime === undefined ? 16 : Math.min(time - preview.lastScrollTime, 32)
            const scrolledAcross = scrollAtEdge(board, "x", x, y, elapsed)
            const column = columnAt(preview, x, y)
            const scrolledDown = column && scrollAtEdge(column.list, "y", x, y, elapsed)
            showPlacement(preview, column ? {column, position: positionAt(column, y)} : null)
            movePreview(gesture, preview)
            preview.lastScrollTime = scrolledAcross || scrolledDown ? time : undefined
            if (preview.lastScrollTime !== undefined) schedule()
        }

        function onEscape(event: KeyboardEvent) {
            if (event.key !== "Escape") return
            event.preventDefault()
            cancel()
        }

        source.setPointerCapture(gesture.pointerId)
        movePreview(gesture, preview)
        document.body.append(card)
        source.before(slot)
        source.classList.add("workshop-task-dragging")
        board.dataset.dragging = ""
        board.addEventListener("scroll", schedule, {capture: true, passive: true})
        window.addEventListener("keydown", onEscape)
        window.addEventListener("blur", cancel)
        return preview
    }

    function onPointerDown(event: PointerEvent<HTMLDivElement>) {
        if (drag.current?.preview) return
        const target = event.target
        if (enabled && todo && event.isPrimary && event.button === 0 && target instanceof Element &&
            !target.closest("button, input, textarea, select, a, [contenteditable]") &&
            (event.pointerType === "mouse" || target.closest(".workshop-task-drag-handle"))) {
            const source = target.closest<HTMLElement>("[data-todo-task-id]")
            if (source && event.currentTarget.contains(source)) {
                drag.current = {
                    board: event.currentTarget, source, taskId: source.dataset.todoTaskId!,
                    todoId: todo.id, revision: todo.boardRevision, pointerId: event.pointerId,
                    startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY,
                }
                return
            }
        }
        pan.onPointerDown(event)
    }

    function onPointerMove(event: PointerEvent<HTMLDivElement>) {
        const gesture = drag.current
        if (!gesture || gesture.pointerId !== event.pointerId) {pan.onPointerMove(event); return}
        if (!(event.buttons & 1)) {cancel(); return}

        gesture.x = event.clientX
        gesture.y = event.clientY
        if (!gesture.preview && Math.hypot(gesture.x - gesture.startX, gesture.y - gesture.startY) < 5) return
        const preview = gesture.preview ?? activate(gesture)
        if (!preview) return
        event.preventDefault()
        preview.schedule()
    }

    function onPointerUp(event: PointerEvent<HTMLDivElement>) {
        const gesture = drag.current
        if (!gesture || gesture.pointerId !== event.pointerId) {pan.onPointerUp(event); return}

        const column = gesture.preview && columnAt(gesture.preview, event.clientX, event.clientY)
        const position = column ? positionAt(column, event.clientY) : 0
        cancel()
        if (column) onDrop(gesture.taskId, gesture.todoId, column.id, position, gesture.revision)
    }

    function onPointerCancel(event: PointerEvent<HTMLDivElement>) {
        if (drag.current?.pointerId === event.pointerId) cancel()
        else pan.onPointerCancel(event)
    }

    function onLostPointerCapture(event: PointerEvent<HTMLDivElement>) {
        const gesture = drag.current
        if (gesture?.pointerId !== event.pointerId) {pan.onLostPointerCapture(event); return}
        // Touch starts with implicit capture on the grip before capture moves to the card.
        if (event.target === gesture.source) cancel()
    }

    return {
        onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onLostPointerCapture,
        onPointerLeave: () => {if (!drag.current?.preview) cancel()},
    }
}

function columnAt(preview: Preview, x: number, y: number) {
    const column = document.elementFromPoint(x, y)?.closest("[data-todo-column-id]")
    return column ? preview.columns.get(column) ?? null : null
}

function positionAt({list, cards}: Column, y: number) {
    const pointerY = y - list.getBoundingClientRect().top + list.scrollTop - list.clientTop
    let start = 0, end = cards.length
    // The scrolling list is the offset parent. Compare only the cards needed to find the slot.
    while (start < end) {
        const middle = (start + end) >>> 1
        const card = cards[middle]
        if (pointerY < card.offsetTop + card.offsetHeight / 2) end = middle
        else start = middle + 1
    }
    return start
}

function showPlacement(preview: Preview, target: Placement | null) {
    const column = target?.column ?? null
    if (column !== preview.highlighted) {
        preview.highlighted?.element.classList.remove("workshop-board-column-drop")
        column?.element.classList.add("workshop-board-column-drop")
        preview.highlighted = column
    }
    const placement = target ?? preview.origin
    if (placement.column !== preview.placement.column || placement.position !== preview.placement.position) {
        const nextCard = placement.column.cards[placement.position]
        if (nextCard && nextCard.parentElement !== placement.column.list) return
        placement.column.list.insertBefore(preview.slot, nextCard ?? null)
        preview.placement = placement
    }
}

function movePreview({x, y}: Gesture, preview: Preview) {
    preview.card.style.translate = `${x - preview.offsetX}px ${y - preview.offsetY}px`
    const deltaX = x - preview.lastTiltX
    if (Math.abs(deltaX) < 2) return
    preview.card.style.setProperty("--drag-tilt", deltaX > 0 ? "2deg" : "-2deg")
    preview.lastTiltX = x
}

function scrollAtEdge(scroller: HTMLElement, axis: "x" | "y", x: number, y: number, elapsed: number) {
    const horizontal = axis === "x"
    const length = horizontal ? scroller.clientWidth : scroller.clientHeight
    if ((horizontal ? scroller.scrollWidth : scroller.scrollHeight) <= length) return false

    const {left, right, top, bottom} = scroller.getBoundingClientRect()
    if (x < left || x >= right || y < top || y >= bottom) return false
    const point = horizontal ? x - left : y - top
    const distance = Math.min(point, length - point)
    const edge = Math.min(horizontal ? 72 : 48, length / 4)
    if (distance < 0 || distance >= edge) return false

    const direction = point < length / 2 ? -1 : 1
    const speed = 100 + (horizontal ? 800 : 600) * (1 - distance / edge)
    const offset = direction * Math.max(1, speed * elapsed / 1000)
    if (horizontal) {
        const previous = scroller.scrollLeft
        scroller.scrollLeft += offset
        return previous !== scroller.scrollLeft
    }
    const previous = scroller.scrollTop
    scroller.scrollTop += offset
    return previous !== scroller.scrollTop
}
