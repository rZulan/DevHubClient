import {useId, useLayoutEffect, useRef, type CSSProperties} from "react"

const starShapes = [
    {horizontal: 11, vertical: 17, angle: -12, center: 2, accents: [[42, 14], [-45, 12]]},
    {horizontal: 17, vertical: 19, angle: 0, center: 2.5, accents: [[30, 13], [59, 15], [-46, 14]]},
    {horizontal: 12, vertical: 13, angle: 31, center: 1.8, accents: [[46, 11], [-41, 13]]},
    {horizontal: 18, vertical: 10, angle: -6, center: 2.1, accents: [[33, 13], [63, 11], [-43, 15]]},
    {horizontal: 9, vertical: 15, angle: 16, center: 1.7, accents: [[39, 12], [-48, 13]]},
    {horizontal: 15, vertical: 12, angle: -23, center: 2.2, accents: [[44, 12], [-33, 14], [-63, 11]]},
] as const

export function SdlcStarGlyph({phaseIndex}: {phaseIndex: number}) {
    const flareId = useId()
    const flareFill = `url(#${flareId})`
    const {horizontal, vertical, angle, center, accents} = starShapes[phaseIndex % starShapes.length]
    return <g transform={`rotate(${angle})`}>
        <defs><radialGradient id={flareId}>
            <stop offset="0" stopColor="var(--sdlc-hot-core)"/>
            <stop offset=".3" stopColor="var(--sdlc-hot-core)" stopOpacity=".56"/>
            <stop offset="1" stopColor="var(--sdlc-hot-core)" stopOpacity="0"/>
        </radialGradient></defs>
        <circle className="sdlc-star-bloom" r={center * 2.8}/>
        <ellipse rx={horizontal} ry="1.8" fill={flareFill}/>
        <ellipse rx="1.8" ry={vertical} fill={flareFill}/>
        {accents.map(([rotation, radius]) => <ellipse key={rotation} rx={radius} ry="1.3" opacity=".87"
            transform={`rotate(${rotation})`} fill={flareFill}/>)}
        <circle className="sdlc-star-center" r={center}/>
    </g>
}

type Point = {x: number; y: number}
const energyFlowSpeed = .078125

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
                const center = straight ? 0 : width * (.92 * sway + .42 * ember)
                // Smaller pulses carry the glow through the gaps between the larger plumes.
                const outer = .16 * widthScale + width * (.86 + .62 * ember + 3.4 * plume * (.42 + .58 * ember))
                const hot = .08 * widthScale + width * (.42 + .48 * ember + 1.8 * plume * (.56 + .44 * ember))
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
