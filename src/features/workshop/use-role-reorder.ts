import {type PointerEvent, useEffect, useRef} from "react"

type RoleDrop = {targetRoleId: string; direction: -1 | 1}
type RoleRow = {element: HTMLElement; id: string; top: number; bottom: number}
type RoleDrag = {
    container: HTMLDivElement
    handle: HTMLButtonElement
    pointerId: number
    startY: number
    startListY: number
    x: number
    y: number
    rows: RoleRow[]
    source: number
    destination: number
    rowSpan: number
    scrollParent: HTMLElement | null
    frame: number | null
}

export function useRoleReorder(onMove: (roleId: string, drop: RoleDrop) => void) {
    const list = useRef<HTMLDivElement>(null)
    const gesture = useRef<RoleDrag | null>(null)

    useEffect(() => () => {
        const frame = gesture.current?.frame
        if (frame != null) cancelAnimationFrame(frame)
    }, [])

    function cancel() {
        const current = gesture.current
        if (!current) return
        gesture.current = null

        if (current.frame != null) cancelAnimationFrame(current.frame)
        delete current.container.dataset.reordering
        delete current.rows[current.source].element.dataset.dragging
        for (const {element} of current.rows) element.style.removeProperty("--role-reorder-offset")
        if (current.handle.hasPointerCapture(current.pointerId)) current.handle.releasePointerCapture(current.pointerId)
    }

    function update() {
        const current = gesture.current
        if (!current) return
        let bounds = current.container.getBoundingClientRect()
        const viewport = current.scrollParent?.getBoundingClientRect()
        const top = Math.max(0, viewport?.top ?? 0)
        const bottom = Math.min(window.innerHeight, viewport?.bottom ?? window.innerHeight)
        if (current.x >= bounds.left && current.x <= bounds.right && current.y >= top && current.y <= bottom) {
            const edge = Math.min(48, (bottom - top) / 3)
            const distance = current.y - top < edge ? -12 : bottom - current.y < edge ? 12 : 0
            const scroller = current.scrollParent ?? document.scrollingElement
            if (scroller && distance) {
                const scrollTop = scroller.scrollTop
                scroller.scrollTop += distance
                if (scroller.scrollTop !== scrollTop) bounds = current.container.getBoundingClientRect()
            }
        }

        const {rows, source, rowSpan} = current
        const destination = destinationAt(current, bounds)
        if (destination !== current.destination) {
            rows.forEach(({element}, index) => {
                if (index === source) return
                const shiftUp = index > source && index <= destination
                const shiftDown = index >= destination && index < source
                if (shiftUp || shiftDown) {
                    element.style.setProperty("--role-reorder-offset", `${shiftUp ? -rowSpan : rowSpan}px`)
                } else {
                    element.style.removeProperty("--role-reorder-offset")
                }
            })
            current.destination = destination
        }

        rows[source].element.style.setProperty("--role-reorder-offset", `${current.y - bounds.top - current.startListY}px`)
        current.frame = requestAnimationFrame(update)
    }

    function start(event: PointerEvent<HTMLButtonElement>, roleId: string) {
        const container = list.current
        if (!container || !event.isPrimary || event.button !== 0 || gesture.current) return

        const listTop = container.getBoundingClientRect().top
        // Measure before applying any transforms so moving cards never affect hit testing.
        const rows = Array.from(container.querySelectorAll<HTMLElement>("[data-movable-role]"), element => {
            const {top, bottom} = element.getBoundingClientRect()
            return {element, id: element.dataset.movableRole!, top: top - listTop, bottom: bottom - listTop}
        })
        const source = rows.findIndex(row => row.id === roleId)
        if (source < 0 || rows.length < 2) return

        const gap = Number.parseFloat(getComputedStyle(container).rowGap) || 0
        const handle = event.currentTarget
        handle.setPointerCapture(event.pointerId)
        gesture.current = {
            container, handle, pointerId: event.pointerId, startY: event.clientY, startListY: event.clientY - listTop,
            x: event.clientX, y: event.clientY, rows, source, destination: source,
            rowSpan: rows[source].bottom - rows[source].top + gap,
            scrollParent: container.closest<HTMLElement>(".workshop-content"), frame: null,
        }
    }

    function move(event: PointerEvent<HTMLButtonElement>) {
        const current = gesture.current
        if (!current || current.pointerId !== event.pointerId) return
        current.x = event.clientX
        current.y = event.clientY
        if (current.frame != null || Math.abs(current.y - current.startY) < 5) return
        current.container.dataset.reordering = ""
        current.rows[current.source].element.dataset.dragging = ""
        current.frame = requestAnimationFrame(update)
    }

    function finish(event: PointerEvent<HTMLButtonElement>) {
        const current = gesture.current
        if (!current || current.pointerId !== event.pointerId) return
        current.x = event.clientX
        current.y = event.clientY
        const {rows, source, container} = current
        const destination = current.frame != null ? destinationAt(current, container.getBoundingClientRect()) : source
        cancel()
        if (destination !== source) {
            onMove(rows[source].id, {targetRoleId: rows[destination].id, direction: destination < source ? -1 : 1})
        }
    }

    return {list, start, move, finish, cancel}
}

function destinationAt({rows, source, x, y}: RoleDrag, bounds: DOMRect) {
    const pointerY = y - bounds.top
    if (x < bounds.left || x > bounds.right || pointerY < rows[0].top || pointerY > rows.at(-1)!.bottom) {
        return source
    }

    const next = rows.findIndex(({top, bottom}, index) => index !== source && pointerY < (top + bottom) / 2)
    if (next < 0) return rows.length - 1
    return next > source ? next - 1 : next
}
