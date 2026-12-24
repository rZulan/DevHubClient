import {axisAlignedBounds, type Bounds} from "./canvas-view.ts"
import {umlWaypointLimit, validUmlEndpoint, type UmlPoint} from "./uml-connection-types.ts"

export type UmlSegmentAxis = keyof UmlPoint
const tolerance = .01

export const umlDistance = (a: UmlPoint, b: UmlPoint) => Math.hypot(b.x - a.x, b.y - a.y)
export function umlInterpolate(a: UmlPoint, b: UmlPoint, t: number): UmlPoint {
    return {x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t}
}

export function umlSegmentAxis(a: UmlPoint, b: UmlPoint): UmlSegmentAxis | undefined {
    if (Math.abs(a.y - b.y) <= tolerance && Math.abs(a.x - b.x) > tolerance) return "x"
    if (Math.abs(a.x - b.x) <= tolerance && Math.abs(a.y - b.y) > tolerance) return "y"
}

export function simplifyUmlRoute(points: UmlPoint[]) {
    const result: UmlPoint[] = []
    for (const point of points) {
        const previous = result.at(-1)
        if (previous && umlDistance(previous, point) <= tolerance) continue
        const before = result.at(-2)
        if (before && previous) {
            const ax = previous.x - before.x, ay = previous.y - before.y
            const bx = point.x - previous.x, by = point.y - previous.y
            if (Math.abs(ax * by - ay * bx) < 1e-7 && ax * bx + ay * by > 0) result.pop()
        }
        result.push(point)
    }
    return result
}

/** Move a run across its direction, keeping the ports fixed and leaving short leads at the ends. */
export function moveUmlLineSegment(points: UmlPoint[], index: number, delta: UmlPoint, quarter: boolean) {
    const start = points[index], end = points[index + 1]
    if (!start || !end) return
    const axis = umlSegmentAxis(start, end)
    if (!axis) return
    const across = axis === "x" ? "y" : "x"
    if (Math.abs(delta[across]) <= tolerance) return
    const first = index === 0, last = index + 1 === points.length - 1
    const length = umlDistance(start, end), lead = Math.min(20 / length, 1 / 3)
    const from = umlInterpolate(start, end, quarter ? .25 : first ? lead : 0)
    const to = umlInterpolate(start, end, last ? 1 - lead : 1)
    const moved = [
        ...points.slice(0, index),
        ...(first || quarter ? [start, from] : []),
        {...from, [across]: from[across] + delta[across]},
        {...to, [across]: to[across] + delta[across]},
        ...(last ? [to, end] : []),
        ...points.slice(index + 2),
    ]
    const bends = simplifyUmlRoute(moved).slice(1, -1)
    return bends.length <= umlWaypointLimit && bends.every(validUmlEndpoint) ? bends : undefined
}

/** Rejoin fixed world-space joints after a connected shape moves or rotates. */
export function routeUmlPinnedElbow(start: UmlPoint, end: UmlPoint, bends: UmlPoint[], from: UmlPoint, to: UmlPoint, source?: Bounds, target?: Bounds) {
    function lead(anchor: UmlPoint, joint: UmlPoint, direction: UmlPoint, shape?: Bounds): UmlPoint[] {
        const axis = Math.abs(direction.x) >= Math.abs(direction.y) ? "x" : "y"
        const across = axis === "x" ? "y" : "x"
        if (!shape) return [{...anchor, [axis]: joint[axis]}]
        const forward = (joint[axis] - anchor[axis]) * direction[axis]
        if (Math.abs(direction[across]) < 1e-7 && forward > tolerance) return [{...anchor, [axis]: joint[axis]}]
        const distance = forward > tolerance ? Math.min(20, forward / 2) : 20
        const outside = {x: anchor.x + direction.x * distance, y: anchor.y + direction.y * distance}
        if (forward > tolerance) return [outside, {...outside, [across]: joint[across]}]
        const bounds = axisAlignedBounds(shape)
        const limit = bounds[across] + (across === "x" ? bounds.width : bounds.height)
        const lane = joint[across] < anchor[across] ? Math.min(joint[across], bounds[across] - 12) : Math.max(joint[across], limit + 12)
        return [outside, {...outside, [across]: lane}, {...joint, [across]: lane}]
    }
    const first = bends[0], last = bends[bends.length - 1]
    const points = [start, ...lead(start, first, from, source), first]
    for (let i = 1; i < bends.length; i++) {
        const previous = bends[i - 1], next = bends[i]
        points.push({x: next.x, y: previous.y}, next)
    }
    return [...points, ...lead(end, last, to, target).reverse(), end]
}

type Bezier = [UmlPoint, UmlPoint, UmlPoint, UmlPoint]

function bezierPoint([a, b, c, d]: Bezier, t: number) {
    const ab = umlInterpolate(a, b, t), bc = umlInterpolate(b, c, t), cd = umlInterpolate(c, d, t)
    return umlInterpolate(umlInterpolate(ab, bc, t), umlInterpolate(bc, cd, t), t)
}

export function umlJointCurves(points: UmlPoint[], sourceDirection?: UmlPoint, targetDirection?: UmlPoint): Bezier[] {
    function tangent(index: number) {
        const before = points[Math.max(0, index - 1)], after = points[Math.min(points.length - 1, index + 1)]
        const size = umlDistance(before, after) || 1
        return {x: (after.x - before.x) / size, y: (after.y - before.y) / size}
    }
    return points.slice(1).map((end, i) => {
        const start = points[i], a = i === 0 && sourceDirection ? sourceDirection : tangent(i)
        const atTarget = i + 1 === points.length - 1 && targetDirection
        const b = atTarget ? {x: -atTarget.x, y: -atTarget.y} : tangent(i + 1)
        const length = umlDistance(start, end) / 3
        return [start, {x: start.x + a.x * length, y: start.y + a.y * length}, {x: end.x - b.x * length, y: end.y - b.y * length}, end]
    })
}

export function umlLineGeometry(points: UmlPoint[], radius: number, curves?: Bezier[]) {
    const samples = [points[0]]
    const segments: {start: UmlPoint; end: UmlPoint; midpoint: UmlPoint; quarter: UmlPoint; threeQuarter: UmlPoint; length: number}[] = []
    let path = `M${points[0].x} ${points[0].y}`
    const lineTo = (point: UmlPoint) => {path += ` L${point.x} ${point.y}`; samples.push(point)}
    if (curves) {
        for (const curve of curves) {
            const [start, b, c, end] = curve
            path += ` C${b.x} ${b.y} ${c.x} ${c.y} ${end.x} ${end.y}`
            const steps = Array.from({length: 16}, (_, i) => bezierPoint(curve, (i + 1) / 16))
            segments.push({start, end, quarter: steps[3], midpoint: steps[7], threeQuarter: steps[11], length: umlDistance(start, end)})
            samples.push(...steps)
        }
    } else {
        const trims = points.map((point, i) => {
            const previous = points[i - 1], next = points[i + 1]
            if (!radius || !previous || !next) return {before: point, after: point}
            const along = umlSegmentAxis(previous, point), across = umlSegmentAxis(point, next)
            if (!along || !across || along === across) return {before: point, after: point}
            const a = umlDistance(point, previous), b = umlDistance(point, next)
            const trim = Math.min(radius, a * .45, b * .45)
            return {before: umlInterpolate(point, previous, trim / a), after: umlInterpolate(point, next, trim / b)}
        })
        for (let i = 1; i < points.length; i++) {
            const {before, after} = trims[i], start = trims[i - 1].after, corner = points[i]
            lineTo(before)
            segments.push({start, end: before, quarter: umlInterpolate(start, before, .25), midpoint: umlInterpolate(start, before, .5),
                threeQuarter: umlInterpolate(start, before, .75), length: umlDistance(start, before)})
            if (before === after) continue
            path += ` Q${corner.x} ${corner.y} ${after.x} ${after.y}`
            for (let j = 1; j <= 8; j++) {
                const t = j / 8
                samples.push(umlInterpolate(umlInterpolate(before, corner, t), umlInterpolate(corner, after, t), t))
            }
        }
    }
    const lengths = samples.slice(1).map((point, i) => umlDistance(point, samples[i]))
    const total = lengths.reduce((sum, length) => sum + length, 0)
    function pointAt(fraction: number) {
        let remaining = total * fraction
        for (let i = 0; i < lengths.length; i++) {
            const length = lengths[i]
            if (remaining <= length && length > 0) return umlInterpolate(samples[i], samples[i + 1], remaining / length)
            remaining -= length
        }
        return samples.at(-1)!
    }
    return {path, segments, pointAt, startRun: segments[0]?.length ?? 0, endRun: segments.at(-1)?.length ?? 0,
        boundsPoints: curves ? curves.flat() : points}
}
