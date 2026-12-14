import type {Point} from "./connection-graph-layout"

export const graphColumnSpacing = 192
export const graphRowSpacing = 68

export function graphBounds(points: Iterable<Point>) {
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
    for (const {x, y} of points) {
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
    }
    return {left, right, top, bottom}
}

export function arrangeBranches(root: string, neighbors: (id: string) => Iterable<string>, forward = false) {
    // Use shortest paths from the hub for placement so extra links don't duplicate nodes in a cycle.
    const children = new Map<string, string[]>([[root, []]])
    const order = [root]
    for (const id of order) {
        for (const neighbor of neighbors(id)) {
            if (children.has(neighbor)) continue
            children.get(id)!.push(neighbor)
            children.set(neighbor, [])
            order.push(neighbor)
        }
    }

    const spans = new Map<string, number>()
    for (let index = order.length - 1; index >= 0; index--) {
        const id = order[index]
        spans.set(id, Math.max(1, children.get(id)!.reduce((rows, child) => rows + spans.get(child)!, 0)))
    }

    const right = {direction: 1, rows: 0, branches: [] as string[]}
    const left = {direction: -1, rows: 0, branches: [] as string[]}
    const branches = children.get(root)!
    if (!forward) branches.sort((a, b) => spans.get(b)! - spans.get(a)!)
    for (const id of branches) {
        const side = !forward && left.rows < right.rows ? left : right
        side.branches.push(id)
        side.rows += spans.get(id)!
    }

    const positions = new Map<string, Point>([[root, {x: 0, y: 0}]])
    for (const {direction, rows, branches} of [right, left]) {
        let start = -rows / 2
        const queue = branches.map(id => {
            const branch = {id, depth: 1, start}
            start += spans.get(id)!
            return branch
        })
        for (const {id, depth, start} of queue) {
            positions.set(id, {x: direction * depth * graphColumnSpacing, y: (start + spans.get(id)! / 2) * graphRowSpacing})
            let childStart = start
            for (const child of children.get(id)!) {
                queue.push({id: child, depth: depth + 1, start: childStart})
                childStart += spans.get(child)!
            }
        }
    }
    return positions
}
