import {type PointerEvent, type ReactNode, useEffect, useRef} from "react"

import {cn} from "@/lib/utils"

export function MeshSurface({
                                children,
                                className,
                                contentClassName,
                            }: {
    children: ReactNode
    className?: string
    contentClassName?: string
}) {
    const glowRef = useRef<HTMLDivElement>(null)
    const pointerRef = useRef<{x: number; y: number} | null>(null)
    const frameRef = useRef<number | null>(null)

    useEffect(() => () => {
        if (frameRef.current !== null) cancelAnimationFrame(frameRef.current)
    }, [])

    function handlePointerMove(event: PointerEvent<HTMLElement>) {
        if (event.pointerType === "touch") return
        pointerRef.current = {x: event.clientX, y: event.clientY}
        if (frameRef.current !== null) return

        const surface = event.currentTarget
        frameRef.current = requestAnimationFrame(() => {
            frameRef.current = null
            const glow = glowRef.current
            const pointer = pointerRef.current
            if (!glow || !pointer) return
            const bounds = surface.getBoundingClientRect()
            const x = pointer.x - bounds.left - bounds.width / 2
            const y = pointer.y - bounds.top - bounds.height / 2
            glow.style.transform = `translate3d(${x}px, ${y}px, 0)`
        })
    }

    function handlePointerLeave() {
        pointerRef.current = null
        glowRef.current?.style.removeProperty("transform")
    }

    return (
        <section
            className={cn("mesh-surface", className)}
            onPointerLeave={handlePointerLeave}
            onPointerMove={handlePointerMove}
        >
            <div aria-hidden="true" className="mesh-visual">
                <div className="mesh-glow" ref={glowRef}/>
                <div className="mesh-orb mesh-orb-one"/>
                <div className="mesh-orb mesh-orb-two"/>
                <div className="mesh-orb mesh-orb-three"/>
                <div className="mesh-waves"/>
            </div>
            <div className={cn("relative z-10", contentClassName)}>{children}</div>
        </section>
    )
}
