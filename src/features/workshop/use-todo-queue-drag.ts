import {type MouseEvent, type PointerEvent, useEffect, useRef} from "react"
import type {TodoQueueDrop, TodoQueueSection} from "./todo-api"

type Placement = {drop: TodoQueueDrop; sectionIndicator?: HTMLElement; cards?: HTMLElement[]; index?: number}

type Drag = {
    id: string
    source: HTMLElement
    handle: HTMLElement
    pointerId: number
    pointerType: string
    x: number
    y: number
    startX: number
    startY: number
    offsetX: number
    offsetY: number
    scroll: Element | null
    hold?: number
    frame?: number
    preview?: HTMLElement
    sectionIndicator?: HTMLElement
    shifted: Map<HTMLElement, number>
}

export function useTodoQueueDrag(onDrop: (id: string, drop: TodoQueueDrop) => void, enabled: boolean) {
    const ref = useRef<HTMLDivElement>(null)
    const drag = useRef<Drag | null>(null)
    const suppressClick = useRef(false)

    function clear() {
        const current = drag.current
        if (!current) return
        drag.current = null
        window.clearTimeout(current.hold)
        if (current.frame !== undefined) cancelAnimationFrame(current.frame)
        current.preview?.remove()
        current.sectionIndicator?.removeAttribute("data-queue-drop")
        ref.current?.removeAttribute("data-queue-reordering")
        current.source.removeAttribute("data-queue-dragging")
        for (const card of current.shifted.keys()) card.style.removeProperty("--todo-queue-shift")
        if (current.handle.hasPointerCapture(current.pointerId)) current.handle.releasePointerCapture(current.pointerId)
    }

    useEffect(() => {
        function escape(event: KeyboardEvent) {
            if (event.key !== "Escape" || !drag.current) return
            event.preventDefault()
            clear()
        }
        function holdCard(event: TouchEvent) {
            if (drag.current?.pointerType !== "touch") return
            if (event.touches.length !== 1) clear()
            else if (drag.current.preview && event.cancelable) event.preventDefault()
        }
        const layout = ref.current
        window.addEventListener("keydown", escape)
        window.addEventListener("blur", clear)
        if (enabled) layout?.addEventListener("touchmove", holdCard, {passive: false})
        return () => {
            window.removeEventListener("keydown", escape)
            window.removeEventListener("blur", clear)
            layout?.removeEventListener("touchmove", holdCard)
            clear()
        }
    }, [enabled])

    function sectionAt(current: Drag) {
        const area = document.elementFromPoint(current.x, current.y)?.closest<HTMLElement>("[data-queue-section]")
        if (area && ref.current?.contains(area)) return area
    }

    function locate(current: Drag, area = sectionAt(current)): Placement | undefined {
        const rail = area?.querySelector<HTMLElement>("[data-queue-scroll]")
        if (!area || !rail) return
        const section = area.dataset.queueSection as TodoQueueSection
        if (section !== "queued") return {drop: {section}, sectionIndicator: rail}

        const cards = Array.from(rail.querySelectorAll<HTMLElement>("[data-queue-item]"))
            .filter(card => card.dataset.queueItem !== current.id)
        const rtl = getComputedStyle(rail).direction === "rtl"
        const start = rail.querySelector(".todo-queue-items")?.getBoundingClientRect().left ?? 0
        // Offset positions ignore the preview translations, so a shifted card cannot change its own drop slot.
        const index = cards.findIndex(card => {
            const middle = start + card.offsetLeft + card.offsetWidth / 2
            return rtl ? current.x > middle : current.x < middle
        })
        return {
            drop: {section, beforeId: cards[index]?.dataset.queueItem},
            sectionIndicator: cards.length ? undefined : rail,
            cards,
            index: index < 0 ? cards.length : index,
        }
    }

    function update() {
        const current = drag.current
        if (!current?.preview || !current.handle.isConnected) {clear(); return}
        current.frame = undefined
        const {x, y, scroll} = current
        const layoutBounds = ref.current?.getBoundingClientRect()
        const vertical = !!(scroll && layoutBounds && x >= layoutBounds.left && x < layoutBounds.right && scrollAtEdge(scroll, "y", x, y))
        const area = sectionAt(current)
        const rail = area?.querySelector<HTMLElement>("[data-queue-scroll]")
        const horizontal = rail && scrollAtEdge(rail, "x", x, y)
        if (vertical || horizontal) current.frame = requestAnimationFrame(update)

        const placement = locate(current, area)
        const sectionIndicator = placement?.sectionIndicator
        if (current.sectionIndicator !== sectionIndicator) {
            current.sectionIndicator?.removeAttribute("data-queue-drop")
            sectionIndicator?.setAttribute("data-queue-drop", "")
            current.sectionIndicator = sectionIndicator
        }
        shiftCards(current, placement)
        current.preview.style.transform = `translate3d(${x - current.offsetX}px, ${y - current.offsetY}px, 0)`
    }

    function activate(current: Drag) {
        if (!current.handle.isConnected) {clear(); return}
        const bounds = current.source.getBoundingClientRect()
        const preview = current.source.cloneNode(true) as HTMLElement
        preview.classList.add("todo-queue-preview")
        preview.removeAttribute("data-queue-item")
        preview.removeAttribute("data-queue-draggable")
        preview.removeAttribute("id")
        preview.querySelectorAll("[id]").forEach(element => element.removeAttribute("id"))
        preview.setAttribute("aria-hidden", "true")
        preview.inert = true
        preview.style.width = `${bounds.width}px`
        preview.style.height = `${bounds.height}px`
        preview.style.transform = `translate3d(${bounds.left}px, ${bounds.top}px, 0)`
        current.offsetX = current.startX - bounds.left
        current.offsetY = current.startY - bounds.top
        current.preview = preview
        suppressClick.current = true
        const layer = document.fullscreenElement ?? current.source.closest(".workshop-shell") ?? document.body
        layer.append(preview)
        current.source.setAttribute("data-queue-dragging", "")
        ref.current?.setAttribute("data-queue-reordering", "")
        current.frame = requestAnimationFrame(update)
    }

    function start(event: PointerEvent<HTMLElement>, id: string) {
        if (!enabled || drag.current || !event.isPrimary || event.button !== 0) return
        const handle = (event.target as Element).closest<HTMLElement>(".workshop-todo-card")
        if (!handle || handle.parentElement !== event.currentTarget) return
        suppressClick.current = false
        const {clientX: x, clientY: y, pointerId, pointerType} = event
        let parent = ref.current?.parentElement
        while (parent && !(parent.scrollHeight > parent.clientHeight && /^(auto|scroll)$/.test(getComputedStyle(parent).overflowY))) {
            parent = parent.parentElement
        }
        const current: Drag = {id, source: event.currentTarget, handle, pointerId, pointerType, x, y, startX: x, startY: y,
            offsetX: 0, offsetY: 0, scroll: parent ?? document.scrollingElement, shifted: new Map()}
        drag.current = current
        if (pointerType === "touch") {
            current.hold = window.setTimeout(() => {if (drag.current === current) activate(current)}, 300)
        } else handle.setPointerCapture(pointerId)
    }

    function move(event: PointerEvent<HTMLElement>) {
        const current = drag.current
        if (current?.pointerId !== event.pointerId) return
        current.x = event.clientX
        current.y = event.clientY
        if (!current.preview) {
            const touch = current.pointerType === "touch"
            if (Math.hypot(current.x - current.startX, current.y - current.startY) < (touch ? 9 : 5)) return
            if (touch) clear()
            else activate(current)
            return
        }
        current.frame ??= requestAnimationFrame(update)
    }

    function finish(event: PointerEvent<HTMLElement>) {
        const current = drag.current
        if (current?.pointerId !== event.pointerId) return
        current.x = event.clientX
        current.y = event.clientY
        const destination = current.preview ? locate(current) : undefined
        clear()
        if (destination) onDrop(current.id, destination.drop)
    }

    function cardProps(id: string) {
        return {
            onPointerDown: (event: PointerEvent<HTMLElement>) => start(event, id),
            onPointerMove: move,
            onPointerUp: finish,
            onPointerCancel: clear,
            onLostPointerCapture: clear,
            onContextMenu: (event: MouseEvent<HTMLElement>) => {
                if (drag.current?.pointerType === "touch" && drag.current.source === event.currentTarget) event.preventDefault()
            },
            onClickCapture: (event: MouseEvent<HTMLElement>) => {
                if (!suppressClick.current || event.detail === 0 || !(event.target as Element).closest(".workshop-todo-card")) return
                event.preventDefault()
                event.stopPropagation()
                suppressClick.current = false
            },
        }
    }

    return {ref, cardProps}
}

function shiftCards(current: Drag, placement: Placement | undefined) {
    const next = new Map<HTMLElement, number>()
    const {cards, index} = placement ?? {}
    const list = cards?.[0]?.parentElement
    if (list && cards && index !== undefined) {
        const origin = Array.from(list.children).indexOf(current.source)
        const styles = getComputedStyle(list)
        const direction = styles.direction === "rtl" ? -1 : 1
        const stride = (cards[0].offsetWidth + (parseFloat(styles.columnGap) || 0)) * direction
        cards.forEach((card, slot) => {
            const previous = slot + Number(origin >= 0 && slot >= origin)
            const destination = slot + Number(slot >= index)
            if (destination !== previous) next.set(card, (destination - previous) * stride)
        })
    }
    for (const card of current.shifted.keys()) {
        if (!next.has(card)) card.style.removeProperty("--todo-queue-shift")
    }
    for (const [card, shift] of next) {
        if (current.shifted.get(card) !== shift) card.style.setProperty("--todo-queue-shift", `${shift}px`)
    }
    current.shifted = next
}

function scrollAtEdge(element: Element, axis: "x" | "y", x: number, y: number) {
    const bounds = element === document.scrollingElement ? null : element.getBoundingClientRect()
    const left = Math.max(0, bounds?.left ?? 0)
    const right = Math.min(window.innerWidth, bounds?.right ?? window.innerWidth)
    const top = Math.max(0, bounds?.top ?? 0)
    const bottom = Math.min(window.innerHeight, bounds?.bottom ?? window.innerHeight)
    if (x < left || x >= right || y < top || y >= bottom) return false

    const [start, end, position, key] = axis === "x" ? [left, right, x, "scrollLeft"] as const : [top, bottom, y, "scrollTop"] as const
    const edge = Math.min(44, (end - start) / 3)
    const distance = position - start < edge ? -12 : end - position < edge ? 12 : 0
    if (distance === 0) return false
    const previous = element[key]
    element[key] += distance
    return element[key] !== previous
}
