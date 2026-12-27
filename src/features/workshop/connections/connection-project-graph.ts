import type {ConnectionNode} from "./connections-api"
import {compareGraphNodes, projectVertex, type Edge, type Graph, type Point, type Vertex} from "./connection-graph-layout"
import {graphBounds, graphColumnSpacing, graphRowSpacing} from "./connection-graph-positions"
import {arrangeProjectComponent} from "./connection-map-positions"
import {nodeKey, type ConnectionSummary} from "./connections-model"

type Item = {node: ConnectionNode; connections: Set<string>; neighbors: Set<string>}
type Link = {a: string; b: string; connections: Set<string>}
export type ProjectMapSelection = {connectionId: string} | {nodeId: string}
const clusterGapX = graphColumnSpacing * 1.25
const clusterGapY = graphRowSpacing * 1.75

function projectPositions(items: Map<string, Item>) {
    const compareIds = (left: string, right: string) => compareGraphNodes(items.get(left)!.node, items.get(right)!.node)
    const ordered = Array.from(items).sort(([leftId, left], [rightId, right]) =>
        right.neighbors.size - left.neighbors.size || compareIds(leftId, rightId))
    const adjacency = new Map(ordered.map(([id, item]) => [id, [...item.neighbors].sort((a, b) =>
        items.get(b)!.neighbors.size - items.get(a)!.neighbors.size || compareIds(a, b))]))
    const assigned = new Set<string>()
    const clusters: {points: Map<string, Point>; left: number; top: number; width: number; height: number}[] = []

    for (const [root] of ordered) {
        if (assigned.has(root)) continue
        const points = arrangeProjectComponent(root, id => adjacency.get(id)!, compareIds)
        for (const id of points.keys()) assigned.add(id)
        const {left, right, top, bottom} = graphBounds(points.values())
        clusters.push({points, left, top, width: right - left + clusterGapX, height: bottom - top + clusterGapY})
    }

    const targetWidth = clusters.reduce((widest, cluster) => Math.max(widest, cluster.width),
        Math.sqrt(clusters.reduce((area, cluster) => area + cluster.width * cluster.height, 0)) * 1.5)
    const rows: {clusters: typeof clusters; width: number; height: number}[] = []
    let currentRow = {clusters: [] as typeof clusters, width: 0, height: 0}
    for (const cluster of clusters) {
        if (currentRow.width + cluster.width > targetWidth) {
            rows.push(currentRow)
            currentRow = {clusters: [], width: 0, height: 0}
        }
        currentRow.clusters.push(cluster)
        currentRow.width += cluster.width
        currentRow.height = Math.max(currentRow.height, cluster.height)
    }
    if (currentRow.clusters.length) rows.push(currentRow)

    const positions = new Map<string, Point>()
    let y = 0
    for (const row of rows) {
        let x = -row.width / 2
        for (const {points, left, top, width, height} of row.clusters) {
            for (const [id, point] of points) positions.set(id, {
                x: point.x - left + x + clusterGapX / 2,
                y: point.y - top + y + (row.height - height) / 2,
            })
            x += width
        }
        y += row.height
    }
    return positions
}

export function projectConnectionGraph(connections: ConnectionSummary[], selected: ProjectMapSelection | null,
    select: (selection: ProjectMapSelection) => void, edit: (connectionId: string) => Vertex["edit"]): Graph {
    const items = new Map<string, Item>()
    const links = new Map<string, Link>()

    function addLink(from: string, to: string, connectionId: string) {
        const [a, b] = from <= to ? [from, to] : [to, from]
        const key = JSON.stringify([a, b])
        const link = links.get(key) ?? {a, b, connections: new Set<string>()}
        link.connections.add(connectionId)
        links.set(key, link)
        if (a !== b) {
            items.get(a)!.neighbors.add(b)
            items.get(b)!.neighbors.add(a)
        }
    }

    for (const connection of [...connections].sort((a, b) => a.id.localeCompare(b.id))) {
        const members = new Set<string>()
        for (const node of connection.nodes) {
            const id = nodeKey(node.reference)
            members.add(id)
            const item = items.get(id) ?? {node, connections: new Set<string>(), neighbors: new Set<string>()}
            if (item.node.unavailable && !node.unavailable) item.node = node
            item.connections.add(connection.id)
            items.set(id, item)
        }
        const [first, ...others] = members
        // Membership links keep the group connected even when it has no rules.
        for (const member of others) addLink(first, member, connection.id)
        for (const rule of connection.rules) {
            const from = nodeKey(rule.source)
            if (!members.has(from)) continue
            for (const action of rule.actions) {
                const to = nodeKey(action.target)
                if (!action.targetFromStepId && members.has(to)) addLink(from, to, connection.id)
            }
        }
    }

    const highlighted = selected && ("connectionId" in selected ? new Set([selected.connectionId]) : items.get(selected.nodeId)?.connections)
    function emphasis(matches: Set<string>): Edge["emphasis"] {
        if (!highlighted) return undefined
        return Array.from(matches).some(id => highlighted.has(id)) ? "selected" : "dim"
    }
    const positions = projectPositions(items)
    const byId = new Map(Array.from(items, ([id, {node, connections: matches}]) => {
        const vertex = projectVertex(node, id, positions.get(id)!)
        const [onlyConnection] = matches
        if (matches.size === 1) {
            vertex.open = () => select({connectionId: onlyConnection})
            vertex.edit = edit(onlyConnection)
        } else vertex.highlight = () => select({nodeId: id})
        vertex.emphasis = emphasis(matches)
        return [id, vertex] as const
    }))
    const edges = Array.from(links.values(), ({a, b, connections: matches}): Edge => ({
        from: byId.get(a)!,
        to: byId.get(b)!,
        emphasis: emphasis(matches),
    }))
    return {vertices: [...byId.values()], edges}
}
