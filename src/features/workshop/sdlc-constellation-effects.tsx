import {useId, useLayoutEffect, useRef, type CSSProperties} from "react"

export function SdlcStarGlyph() {
    return <>
        <path className="sdlc-star-flare" d="M-48 0L-6-1.4L0-3L6-1.4L48 0L6 1.4L0 3L-6 1.4ZM0-34L1.4-6L3 0L1.4 6L0 34L-1.4 6L-3 0L-1.4-6Z"/>
        <path className="sdlc-star-rays" d="M0-28L3-8L13-13L8-3L28 0L8 3L13 13L3 8L0 28L-3 8L-13 13L-8 3L-28 0L-8-3L-13-13L-3-8Z"/>
        <path className="sdlc-star-light" d="M0-20L3-4L20 0L3 4L0 20L-3 4L-20 0L-3-4Z"/>
        <circle className="sdlc-star-center" r="3.2"/>
    </>
}

type Point = {x: number; y: number}
const energyFlowSpeed = .0625

function sampleEnergyRoute(guide: SVGPathElement, optional: boolean) {
    const length = guide.getTotalLength()
    const segments = Math.min(220, Math.max(10, Math.ceil(length / 6)))
    const points = Array.from({length: segments + 1}, (_, index) => guide.getPointAtLength(length * (index / segments)))
    // Let SVG clamp past the end so curve-length rounding cannot move the anchor inward.
    points[segments] = guide.getPointAtLength(length + 1)
    return points.map((point, index) => {
        const before = points[Math.max(0, index - 1)], after = points[Math.min(segments, index + 1)]
        const dx = after.x - before.x, dy = after.y - before.y, magnitude = Math.hypot(dx, dy) || 1
        const distance = length * (index / segments)
        return {x: point.x, y: point.y, normalX: -dy / magnitude, normalY: dx / magnitude, distance,
            taper: Math.min(1, distance / 16, (length - distance) / 16),
            attenuation: optional ? .26 + .74 * (1 + Math.cos(distance / 5)) / 2 : 1}
    })
}

function flamePulse(travel: number) {
    const phase = travel - Math.floor(travel)
    // A long, soft tail follows a shorter leading edge.
    const ramp = phase < .72 ? phase / .72 : (1 - phase) / .28
    return ramp * ramp * (3 - 2 * ramp)
}

function ribbon(left: Point[], right: Point[]) {
    const coordinates = ({x, y}: Point) => `${x.toFixed(2)} ${y.toFixed(2)}`
    function edge(points: Point[]) {
        let curve = ""
        for (let index = 1; index < points.length - 1; index++) {
            const point = points[index], next = points[index + 1]
            curve += `Q${coordinates(point)} ${coordinates({x: (point.x + next.x) / 2, y: (point.y + next.y) / 2})}`
        }
        return `${curve}L${coordinates(points[points.length - 1])}`
    }
    right.reverse()
    return `M${coordinates(left[0])}${edge(left)}L${coordinates(right[0])}${edge(right)}Z`
}

export function SdlcEnergyStream({path, optional = false, completed, upcoming, straight = false, widthScale = 1, style}: {
    path: string; optional?: boolean; completed?: boolean; upcoming?: boolean; straight?: boolean; widthScale?: number; style?: CSSProperties
}) {
    const bodyId = useId()
    const guide = useRef<SVGPathElement>(null), body = useRef<SVGPathElement>(null), core = useRef<SVGPathElement>(null)
    useLayoutEffect(() => {
        if (!guide.current || !body.current || !core.current) return
        const bodyPath = body.current, corePath = core.current
        const samples = sampleEnergyRoute(guide.current, optional)
        const phase = samples[0].x * .006 + samples[0].y * .003
        const motion = window.matchMedia("(prefers-reduced-motion: reduce)")
        let frame = 0, lastPaint = 0
        function paint(timestamp: number) {
            const time = timestamp / 1000 * energyFlowSpeed
            const outerLeft: Point[] = [], outerRight: Point[] = [], hotLeft: Point[] = [], hotRight: Point[] = []
            for (const {x, y, normalX, normalY, distance, taper, attenuation} of samples) {
                const plume = flamePulse(distance / 115 - time * .82 + phase)
                const ember = flamePulse(distance / 49 - time * 1.62 + phase * 1.4)
                const sway = straight ? 0 : Math.sin(distance * .046 - time * 3.8 + phase)
                const width = widthScale * taper * attenuation
                const center = straight ? 0 : width * (.57 * sway + .28 * ember)
                const outer = .16 * widthScale + width * (.28 + 3.7 * plume * (.42 + .58 * ember))
                const hot = .08 * widthScale + width * (.12 + 1.55 * plume * (.56 + .44 * ember))
                const bias = .29 * sway * plume
                const offset = (amount: number) => ({x: x + normalX * amount, y: y + normalY * amount})
                outerLeft.push(offset(center + outer * (1 + bias)))
                outerRight.push(offset(center - outer * (1 - bias)))
                hotLeft.push(offset(center + hot))
                hotRight.push(offset(center - hot))
            }
            bodyPath.setAttribute("d", ribbon(outerLeft, outerRight))
            corePath.setAttribute("d", ribbon(hotLeft, hotRight))
        }
        function tick(now: number) {
            if (now - lastPaint >= 30) {
                paint(now)
                lastPaint = now
            }
            frame = requestAnimationFrame(tick)
        }
        function syncMotion() {
            cancelAnimationFrame(frame)
            lastPaint = performance.now()
            paint(motion.matches ? 0 : lastPaint)
            if (!motion.matches) frame = requestAnimationFrame(tick)
        }
        syncMotion()
        motion.addEventListener("change", syncMotion)
        return () => {
            cancelAnimationFrame(frame)
            motion.removeEventListener("change", syncMotion)
        }
    }, [path, optional, straight, widthScale])

    return <g className={`sdlc-energy-stream ${optional ? "optional" : ""} ${completed ? "completed" : ""} ${upcoming ? "upcoming" : ""}`} style={style} aria-hidden="true">
        <path ref={guide} d={path} fill="none" stroke="none"/>
        <defs><path id={bodyId} ref={body}/></defs>
        <use className="sdlc-energy-halo" href={`#${bodyId}`}/>
        <use className="sdlc-energy-body" href={`#${bodyId}`}/>
        <path className="sdlc-energy-core" ref={core}/>
    </g>
}
