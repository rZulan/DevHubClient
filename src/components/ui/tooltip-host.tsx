import {useEffect, useId, useLayoutEffect, useRef, useState} from "react"
import {createPortal} from "react-dom"

import {BreadcrumbTrail} from "@/components/ui/breadcrumb-trail"
import {tooltipClassName, tooltipDelay} from "@/components/ui/tooltip"

type TooltipTarget = {anchor: Element; label: string; trail?: string[]}

function findTrigger(target: EventTarget | null) {
    return target && "closest" in target
        ? (target as Element).closest("[data-tooltip]:not([data-tooltip='']), [data-tooltip-breadcrumb]") : null
}

function readTrail(trigger: Element): string[] | undefined {
    const value = trigger.getAttribute("data-tooltip-breadcrumb")
    if (!value) return
    try {
        const segments: unknown = JSON.parse(value)
        if (Array.isArray(segments) && segments.length && segments.every(segment => typeof segment === "string")) return segments
    } catch {
        // Ignore an invalid optional breadcrumb and use the text label.
    }
}

function containsTarget(element: Element | null, target: EventTarget | null) {
    return !!(target && "nodeType" in target && element?.contains(target as Node))
}

/** A single tooltip for text, canvas handles, and other repeated Workshop elements. */
export function TooltipHost({ownerDocument = document}: {ownerDocument?: Document}) {
    const [active, setActive] = useState<TooltipTarget | null>(null)
    const wrapper = useRef<HTMLDivElement>(null)
    const id = useId()

    useEffect(() => {
        const view = ownerDocument.defaultView
        if (!view) return
        const controller = new AbortController()
        const options = {capture: true, signal: controller.signal}
        let anchor: Element | null = null
        let showTimer = 0
        let hideTimer = 0

        function dismiss() {
            view?.clearTimeout(showTimer)
            view?.clearTimeout(hideTimer)
            anchor = null
            setActive(null)
        }

        function show(trigger: Element | null, delay: number) {
            if (!view || !trigger) return
            const trail = readTrail(trigger)
            const label = trigger.getAttribute("data-tooltip")?.trim() ?? ""
            if (!label && !trail) return
            dismiss()
            anchor = trigger
            const open = () => {
                if (trigger.isConnected) setActive({anchor: trigger, label, trail})
            }
            if (delay) showTimer = view.setTimeout(open, delay)
            else open()
        }

        ownerDocument.addEventListener("pointerover", event => {
            if (event.pointerType === "touch") return
            const trigger = findTrigger(event.target)
            if (containsTarget(wrapper.current, event.target) || trigger === anchor) {
                view.clearTimeout(hideTimer)
                return
            }
            show(trigger, tooltipDelay)
        }, options)
        ownerDocument.addEventListener("pointerout", event => {
            if (!anchor || anchor.matches(":focus-visible")) return
            const leftTooltip = containsTarget(anchor, event.target) || containsTarget(wrapper.current, event.target)
            const enteredTooltip = containsTarget(anchor, event.relatedTarget) || containsTarget(wrapper.current, event.relatedTarget)
            if (leftTooltip && !enteredTooltip) {
                if (wrapper.current) hideTimer = view.setTimeout(dismiss, 85)
                else dismiss()
            }
        }, options)
        ownerDocument.addEventListener("focusin", event => {
            const trigger = findTrigger(event.target)
            if (trigger?.matches(":focus-visible")) show(trigger, 0)
        }, options)
        ownerDocument.addEventListener("focusout", event => {
            if (containsTarget(anchor, event.target)) dismiss()
        }, options)
        ownerDocument.addEventListener("keydown", event => {
            if (event.key === "Escape") dismiss()
        }, options)
        for (const event of ["pointerdown", "pointercancel", "dragstart", "scroll"]) {
            ownerDocument.addEventListener(event, dismiss, options)
        }
        view.addEventListener("blur", dismiss, {signal: controller.signal})
        view.addEventListener("resize", dismiss, {signal: controller.signal})

        return () => {
            controller.abort()
            view.clearTimeout(showTimer)
            view.clearTimeout(hideTimer)
        }
    }, [ownerDocument])

    useLayoutEffect(() => {
        const element = wrapper.current
        if (!active || !element) return
        const {anchor} = active
        const trigger = anchor.getBoundingClientRect()
        const width = element.offsetWidth
        const height = (element.firstElementChild as HTMLElement).offsetHeight
        const gutter = 8
        const gap = 7
        const viewport = ownerDocument.documentElement
        const left = Math.max(gutter, Math.min(trigger.left + (trigger.width - width) / 2, viewport.clientWidth - gutter - width))
        const above = trigger.bottom + gap + height > viewport.clientHeight - gutter && trigger.top > viewport.clientHeight - trigger.bottom
        const top = above ? trigger.top - height - gap : trigger.bottom

        Object.assign(element.style, {
            left: `${left}px`,
            top: `${Math.max(gutter, top)}px`,
            paddingTop: above ? "0px" : `${gap}px`,
            paddingBottom: above ? `${gap}px` : "0px",
        })

        const describedBy = anchor.getAttribute("aria-describedby")?.split(/\s+/).filter(Boolean) ?? []
        anchor.setAttribute("aria-describedby", [...describedBy, id].join(" "))
        return () => {
            const descriptions = anchor.getAttribute("aria-describedby")?.split(/\s+/).filter(value => value && value !== id) ?? []
            if (descriptions.length) anchor.setAttribute("aria-describedby", descriptions.join(" "))
            else anchor.removeAttribute("aria-describedby")
        }
    }, [active, id, ownerDocument])

    return active && createPortal(
        <div className={active.trail ? "fixed z-[70]" : "fixed z-[60]"} key={active.label} ref={wrapper}>
            {active.trail ? <div className="tooltip-breadcrumb-content" data-slot="tooltip-content" data-caption={active.label ? "" : undefined} id={id} role="tooltip">
                <BreadcrumbTrail segments={active.trail}/>{active.label && <span>{active.label}</span>}
            </div> : <div className={`${tooltipClassName} wrap-anywhere`} data-slot="tooltip-content" id={id} role="tooltip">{active.label}</div>}
        </div>,
        ownerDocument.body,
    )
}
