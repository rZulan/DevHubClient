import {type KeyboardEvent, type PointerEvent, useEffect, useRef} from "react"
import type {ListDrop} from "./list-reorder"
import "./workshop-list-reorder.css"

type Row = {element: HTMLElement; id: string; top: number; bottom: number}
type Drag = {
    container: HTMLElement
    handle: HTMLButtonElement
    pointerId: number
    startY: number
    startListY: number
    x: number
    y: number
    rows: Row[]
    source: number
    destination: number
    rowSpan: number
    scrollParent: HTMLElement | null
    frame: number | null
}

export function useListReorder<Element extends HTMLElement>(onMove: (id: string, drop: ListDrop) => void,
    canMove?: (id: string, drop: ListDrop) => boolean) {
    const list = useRef<Element>(null)
    const gesture = useRef<Drag | null>(null)

    useEffect(() => {
        function onEscape(event: globalThis.KeyboardEvent) {
            if (event.key !== "Escape" || !gesture.current) return
            event.preventDefault()
            event.stopPropagation()
            cancel()
        }
        window.addEventListener("keydown", onEscape, true)
        return () => {
            window.removeEventListener("keydown", onEscape, true)
            cancel()
        }
    }, [])

    function cancel() {
        const current = gesture.current
        if (!current) return
        gesture.current = null

        if (current.frame != null) cancelAnimationFrame(current.frame)
        delete current.container.dataset.reordering
        delete current.rows[current.source].element.dataset.dragging
        for (const {element} of current.rows) element.style.removeProperty("--list-reorder-offset")
        if (current.handle.hasPointerCapture(current.pointerId)) current.handle.releasePointerCapture(current.pointerId)
    }

    function permittedDestination(current: Drag, bounds: DOMRect) {
        const destination = destinationAt(current, bounds)
        if (destination === current.source || !canMove) return destination
        const {rows, source} = current
        return canMove(rows[source].id, dropAt(rows[destination].id, source, destination)) ? destination : source
    }

    function update() {
        const current = gesture.current
        if (!current) return
        if (!current.handle.isConnected) {cancel(); return}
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
        const destination = permittedDestination(current, bounds)
        if (destination !== current.destination) {
            rows.forEach(({element}, index) => {
                if (index === source) return
                const shiftUp = index > source && index <= destination
                const shiftDown = index >= destination && index < source
                if (shiftUp || shiftDown) {
                    element.style.setProperty("--list-reorder-offset", `${shiftUp ? -rowSpan : rowSpan}px`)
                } else {
                    element.style.removeProperty("--list-reorder-offset")
                }
            })
            current.destination = destination
        }

        rows[source].element.style.setProperty("--list-reorder-offset", `${current.y - bounds.top + current.container.scrollTop - current.startListY}px`)
        current.frame = requestAnimationFrame(update)
    }

    function start(event: PointerEvent<HTMLButtonElement>, id: string) {
        const container = list.current
        if (!container || !event.isPrimary || event.button !== 0 || gesture.current) return

        const listTop = container.getBoundingClientRect().top - container.scrollTop
        // Measure before applying any transforms so moving cards never affect hit testing.
        const rows = reorderRows(container).map(element => {
            const {top, bottom} = element.getBoundingClientRect()
            return {element, id: element.dataset.reorderId!, top: top - listTop, bottom: bottom - listTop}
        })
        const source = rows.findIndex(row => row.id === id)
        if (source < 0 || rows.length < 2) return

        const gap = Number.parseFloat(getComputedStyle(container).rowGap) || 0
        const handle = event.currentTarget
        handle.setPointerCapture(event.pointerId)
        gesture.current = {
            container, handle, pointerId: event.pointerId, startY: event.clientY, startListY: event.clientY - listTop,
            x: event.clientX, y: event.clientY, rows, source, destination: source,
            rowSpan: rows[source].bottom - rows[source].top + gap,
            scrollParent: scrollContainer(container), frame: null,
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
        const destination = current.frame != null ? permittedDestination(current, container.getBoundingClientRect()) : source
        cancel()
        if (destination !== source) {
            onMove(rows[source].id, dropAt(rows[destination].id, source, destination))
        }
    }

    function keyMove(event: KeyboardEvent<HTMLButtonElement>, id: string) {
        const container = list.current
        if (!container || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return
        event.preventDefault()
        event.stopPropagation()
        cancel()
        const rows = reorderRows(container)
        const source = rows.findIndex(element => element.dataset.reorderId === id)
        const destination = source + (event.key === "ArrowUp" ? -1 : 1)
        const target = rows[destination]?.dataset.reorderId
        if (source === -1 || !target) return
        const drop = dropAt(target, source, destination)
        if (canMove && !canMove(id, drop)) return
        onMove(id, drop)
        const handle = event.currentTarget
        requestAnimationFrame(() => {
            if (handle.isConnected && document.activeElement === document.body) handle.focus({preventScroll: true})
        })
    }

    function handleProps(id: string, enabled = true) {
        return {
            "data-reorder-handle": "",
            "aria-keyshortcuts": enabled ? "ArrowUp ArrowDown" : undefined,
            onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {if (enabled) start(event, id)},
            onPointerMove: move, onPointerUp: finish, onPointerCancel: cancel, onLostPointerCapture: cancel,
            onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {if (enabled) keyMove(event, id)},
        }
    }

    return {list, handleProps}
}

function reorderRows(container: HTMLElement) {
    return Array.from(container.querySelectorAll<HTMLElement>(":scope > [data-reorder-id]"))
}

function scrollContainer(element: HTMLElement) {
    for (let parent: HTMLElement | null = element; parent; parent = parent.parentElement) {
        if (parent.scrollHeight > parent.clientHeight && ["auto", "scroll"].includes(getComputedStyle(parent).overflowY)) return parent
    }
    return null
}

function dropAt(targetId: string, source: number, destination: number): ListDrop {
    return {targetId, direction: destination < source ? -1 : 1}
}

function destinationAt({container, rows, source, x, y}: Drag, bounds: DOMRect) {
    const pointerY = y - bounds.top + container.scrollTop
    if (x < bounds.left || x > bounds.right || pointerY < rows[0].top || pointerY > rows.at(-1)!.bottom) {
        return source
    }

    const next = rows.findIndex(({top, bottom}, index) => index !== source && pointerY < (top + bottom) / 2)
    if (next < 0) return rows.length - 1
    return next > source ? next - 1 : next
}
