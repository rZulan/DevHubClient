import type {Point} from "./connection-graph-layout"
import {graphColumnSpacing} from "./connection-graph-positions.ts"

type Neighbors = (id: string) => readonly string[]
type Link = readonly [string, string]
type Segment = readonly [Point, Point]
type Anchor = {point: Point; other?: Point}

// Southwest, southeast, northeast, northwest, west, south, east, north.
const branchDirections = [[-1, 1], [1, 1], [1, -1], [-1, -1], [-1, 0], [0, 1], [1, 0], [0, -1]] as const
const cellKey = ({x, y}: Point) => `${x},${y}`

function directionRank(from: Point, to: Point) {
    const dx = to.x - from.x, dy = to.y - from.y
    if (dx && dy && Math.abs(dx) !== Math.abs(dy)) return -1
    return branchDirections.findIndex(([x, y]) => x === Math.sign(dx) && y === Math.sign(dy))
}

function side(a: Point, b: Point, c: Point) {
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
}

function onSegment(a: Point, b: Point, p: Point) {
    return p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) &&
        p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y)
}

function intersects([a, b]: Segment, [c, d]: Segment) {
    const abC = side(a, b, c), abD = side(a, b, d), cdA = side(c, d, a), cdB = side(c, d, b)
    if (!abC && !abD && !cdA && !cdB) {
        // Shared endpoints are fine. Two links on top of each other are not.
        const axis = a.x === b.x ? "y" : "x"
        return Math.max(Math.min(a[axis], b[axis]), Math.min(c[axis], d[axis])) <
            Math.min(Math.max(a[axis], b[axis]), Math.max(c[axis], d[axis]))
    }
    if (a === c || a === d || b === c || b === d) return false
    return (abC * abD < 0 && cdA * cdB < 0) ||
        (!abC && onSegment(a, b, c)) || (!abD && onSegment(a, b, d)) ||
        (!cdA && onSegment(c, d, a)) || (!cdB && onSegment(c, d, b))
}

function crossesLabel([a, b]: Segment, node: Point) {
    if (node === a || node === b) return false
    // Approximate the label above the dot by scaling to a wide, short ellipse.
    const dx = (b.x - a.x) / 78, dy = (b.y - a.y) / 12
    const x = (node.x - a.x) / 78, y = (node.y - 23 - a.y) / 12
    const t = Math.max(0, Math.min(1, (dx * x + dy * y) / (dx ** 2 + dy ** 2)))
    return (x - dx * t) ** 2 + (y - dy * t) ** 2 < 1
}

export function arrangeProjectComponent(root: string, neighbors: Neighbors, compareIds: (a: string, b: string) => number) {
    const nodes = new Set([root])
    for (const id of nodes) for (const next of neighbors(id)) nodes.add(next)
    const inspectLinks = nodes.size <= 48 && [...nodes].reduce((count, id) => count + neighbors(id).length, 0) <= 192
    const links: Link[] = inspectLinks ? [...nodes].flatMap(id => neighbors(id)
        .filter(next => compareIds(id, next) < 0).map(next => [id, next] as const)) : []
    const positions = new Map<string, Point>([[root, {x: 0, y: 0}]])
    const occupied = new Set(["0,0"])

    function place(id: string) {
        const previous = positions.get(id)
        if (previous) occupied.delete(cellKey(previous))
        const anchors: Anchor[] = []
        for (const next of neighbors(id)) {
            const point = positions.get(next)
            if (!point) continue
            const attached = neighbors(next)
            const other = attached.length === 2 ? attached.find(neighbor => neighbor !== id) : undefined
            anchors.push({point, other: other === undefined ? undefined : positions.get(other)})
            if (!inspectLinks && anchors.length === 8) break
        }
        // Large components use the same directions with a bounded local search.
        const nearbyNodes = inspectLinks ? [...positions.values()].filter(point => point !== previous) : []
        const existing = links.flatMap(([from, to]): Segment[] => {
            const a = positions.get(from), b = positions.get(to)
            return from !== id && to !== id && a && b ? [[a, b]] : []
        })
        const visited = new Set<string>()
        let best: Point | undefined
        let bestIntersections = Infinity
        let bestScore = Infinity

        function consider(point: Point) {
            const key = cellKey(point)
            if (occupied.has(key) || visited.has(key)) return
            visited.add(key)
            const rank = directionRank(anchors[0].point, point)
            let score = rank < 0 ? 0 : rank / 16
            let intersections = 0
            const incident: Segment[] = []
            for (const {point: anchor, other} of anchors) {
                const edge: Segment = [point, anchor]
                score += Math.max(Math.abs(point.x - anchor.x), Math.abs(point.y - anchor.y)) / graphColumnSpacing
                if (directionRank(anchor, point) < 0) score += 18
                if (other && !side(point, anchor, other)) score += 3
                for (const other of existing) if (intersects(edge, other)) intersections++
                for (const other of incident) if (intersects(edge, other)) intersections++
                if (intersections > bestIntersections) return
                incident.push(edge)
                for (const other of nearbyNodes) if (crossesLabel(edge, other)) score += 3
            }
            if (neighbors(id).length === 2 && anchors.length === 2 && !side(anchors[0].point, point, anchors[1].point)) score += 3
            for (const edge of existing) if (crossesLabel(edge, point)) score += 3
            if (intersections < bestIntersections || score < bestScore - 1e-6) {
                best = point
                bestIntersections = intersections
                bestScore = score
            }
        }

        function considerRing(anchor: Point, radius: number) {
            const step = radius * graphColumnSpacing
            for (const [dx, dy] of branchDirections) consider({x: anchor.x + dx * step, y: anchor.y + dy * step})
        }

        if (previous) consider(previous)
        for (const {point} of anchors) {
            for (let radius = 1; radius <= 3; radius++) considerRing(point, radius)
        }
        for (let radius = 4; !best; radius++) considerRing(anchors[0].point, radius)
        positions.set(id, best!)
        occupied.add(cellKey(best!))
    }

    const branches = [...nodes].slice(1)
    if (!inspectLinks) {
        for (const id of branches) place(id)
        return positions
    }

    const placedCount = (id: string) => neighbors(id).filter(next => positions.has(next)).length
    const pending = [...branches]
    const order: string[] = []
    while (pending.length) {
        // Place groups that share existing anchors before their unconnected neighbors.
        pending.sort((a, b) => placedCount(b) - placedCount(a) || neighbors(b).length - neighbors(a).length || compareIds(a, b))
        const id = pending.shift()!
        place(id)
        order.push(id)
    }
    for (const id of order) place(id)
    return positions
}
