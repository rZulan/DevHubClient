import type {ConnectionCapability, ConnectionNode, ConnectionRule} from "./connections-api"
import {arrangeBranches, graphBounds, graphColumnSpacing, graphRowSpacing} from "./connection-graph-positions"
import {arrangeProjectComponent} from "./connection-map-positions"
import {connectionNodePath} from "./connection-node-path"
import {actionOutputTargets, nodeKey, nodeTool, sameNode, type ConnectionSummary} from "./connections-model"

export type Point = {x: number; y: number}
type NodeTone = "source" | "connection" | "condition" | "action" | "muted"
type Emphasis = "selected" | "dim"
export type Vertex = Point & {id: string; label: string; path?: string[]; detail?: string; tool?: string; tone?: NodeTone; roles?: string[];
    open?: () => void; focus?: () => void; highlight?: () => void; edit?: (trigger: SVGGElement) => void; emphasis?: Emphasis}
export type Edge = {from: Vertex; to: Vertex; tone?: NodeTone; emphasis?: Emphasis}
export type Graph = {vertices: Vertex[]; edges: Edge[]; rootId?: string}
const origin = {x: 0, y: 0}

export function compareGraphNodes(a: ConnectionNode, b: ConnectionNode) {
    return nodeTool(a.reference.kind).localeCompare(nodeTool(b.reference.kind)) || a.label.localeCompare(b.label) ||
        nodeKey(a.reference).localeCompare(nodeKey(b.reference))
}

export function projectVertex(node: ConnectionNode, id: string, position: Point): Vertex {
    return {...position, id, label: node.label, path: connectionNodePath(node.path, node.label), detail: node.unavailable ? "Unavailable" : undefined,
        tool: nodeTool(node.reference.kind), tone: node.unavailable ? "muted" : undefined}
}

function arrangeOverview(root: string, leaves: string[]) {
    const order = new Map(leaves.map((id, index) => [id, index]))
    const parent = [root]
    return arrangeProjectComponent(root, id => id === root ? leaves : parent,
        (a, b) => (order.get(a) ?? -1) - (order.get(b) ?? -1))
}

export function overviewGraph(source: ConnectionNode, connections: ConnectionSummary[], {open, focus}: {
    open?: (id: string) => void; focus?: (node: ConnectionNode, matches: ConnectionSummary[]) => void
}): Graph {
    const root = {...projectVertex(source, nodeKey(source.reference), origin), tone: "source"} satisfies Vertex
    const targets = new Map<string, {node: ConnectionNode; matches: ConnectionSummary[]}>()
    for (const connection of connections) {
        if (!connection.nodes.some(node => sameNode(node.reference, source.reference))) continue
        for (const node of connection.nodes) {
            const id = nodeKey(node.reference)
            if (id === root.id) continue
            const target = targets.get(id)
            if (target) {
                target.matches.push(connection)
                if (target.node.unavailable && !node.unavailable) target.node = node
            }
            else targets.set(id, {node, matches: [connection]})
        }
    }

    const ordered = Array.from(targets).sort(([, a], [, b]) => compareGraphNodes(a.node, b.node))
    const positions = arrangeOverview(root.id, ordered.map(([id]) => id))
    const leaves = ordered.map(([id, {node, matches}]) => {
        const leaf = projectVertex(node, id, positions.get(id)!)
        const [connection] = matches
        const connectionDetail = matches.length === 1 ? connection.title : `${matches.length} connections`
        leaf.detail = [leaf.detail, connectionDetail].filter(Boolean).join(" · ")
        if (matches.length === 1 && open) leaf.open = () => open(connection.id)
        if (focus && !node.unavailable) leaf.focus = () => focus(node, matches)
        return leaf
    })
    return {vertices: [root, ...leaves], edges: leaves.map(to => ({from: root, to, tone: "connection"})), rootId: root.id}
}

export function previewGraph(source: ConnectionNode, nodes: ConnectionNode[], catalog: ConnectionCapability[], rule?: ConnectionRule,
    focus?: (node: ConnectionNode) => void): Graph {
    const root = {...projectVertex(source, nodeKey(source.reference), origin), tone: "source"} satisfies Vertex
    const leaves = nodes.filter(node => !sameNode(node.reference, source.reference)).sort(compareGraphNodes)
    const ids = leaves.map(node => nodeKey(node.reference))
    const positions = arrangeOverview(root.id, ids)
    const vertices: Vertex[] = [root, ...leaves.map((node, index) => {
        const vertex = projectVertex(node, ids[index], positions.get(ids[index])!)
        if (focus && !node.unavailable) vertex.focus = () => focus(node)
        return vertex
    })]
    const membershipEdges = vertices.slice(1).map(to => ({from: root, to, tone: rule ? "muted" as const : undefined}))
    if (!rule) return {vertices, edges: membershipEdges, rootId: root.id}

    const byId = new Map(vertices.map(vertex => [vertex.id, vertex]))
    const trigger = byId.get(nodeKey(rule.source))
    const edges: Edge[] = []
    function mark(vertex: Vertex | undefined, role: string, tone: NodeTone) {
        if (!vertex) return
        vertex.roles ??= []
        if (!vertex.roles.includes(role)) vertex.roles.push(role)
        if (vertex.tone !== "source" && vertex.tone !== "muted") vertex.tone = tone
    }
    mark(trigger, "Trigger", "source")
    for (const condition of rule.conditions) {
        const node = byId.get(nodeKey(condition.node))
        mark(node, "Condition", "condition")
        if (trigger && node) edges.push({from: trigger, to: node, tone: "condition"})
    }
    const targets = new Map<string, Vertex>()
    rule.actions.forEach((action, index) => {
        let target = byId.get(nodeKey(action.target))
        if (action.targetFromStepId) {
            const output = actionOutputTargets(rule, index, catalog).find(item => item.stepId === action.targetFromStepId)
            const producer = targets.get(action.targetFromStepId)
            if (output && producer) {
                const id = `output:${output.stepId}`
                target = byId.get(id)
                if (!target) {
                    target = {id, ...origin, label: output.label, tone: "action"}
                    byId.set(id, target)
                    vertices.push(target)
                    edges.push({from: producer, to: target, tone: "action"})
                }
            }
        }
        if (!target) return
        targets.set(action.id, target)
        mark(target, `Action ${index + 1}`, "action")
        if (!action.targetFromStepId && trigger) edges.push({from: trigger, to: target, tone: "action"})
    })
    for (const vertex of vertices) {
        if (vertex !== root && !vertex.roles?.length) vertex.tone = "muted"
    }
    if (trigger) {
        const neighbors = new Map<string, string[]>()
        for (const {from, to} of edges) {
            const targets = neighbors.get(from.id) ?? []
            targets.push(to.id)
            neighbors.set(from.id, targets)
        }
        const flow = arrangeBranches(trigger.id, id => neighbors.get(id) ?? [], true)
        const {left, right, bottom} = graphBounds(flow.values())
        const detached = vertices.filter(vertex => !flow.has(vertex.id))
        const columns = Math.max(2, Math.round((right - left) / graphColumnSpacing) + 1)
        // Keep nodes outside the selected rule below its flow and center each row.
        detached.forEach((vertex, index) => {
            const row = Math.floor(index / columns)
            const count = Math.min(columns, detached.length - row * columns)
            flow.set(vertex.id, {
                x: (left + right) / 2 + (index % columns - (count - 1) / 2) * graphColumnSpacing,
                y: bottom + (row + 1.5) * graphRowSpacing,
            })
        })
        for (const vertex of vertices) Object.assign(vertex, flow.get(vertex.id))
    } else if (vertices.length > positions.size) {
        const children = vertices.slice(1).map(vertex => vertex.id)
        const fallback = arrangeOverview(root.id, children)
        for (const vertex of vertices) Object.assign(vertex, fallback.get(vertex.id))
    }
    return {vertices, edges: [...membershipEdges, ...edges], rootId: root.id}
}
