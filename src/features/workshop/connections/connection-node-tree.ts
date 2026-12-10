import type {ConnectionNode} from "./connections-api"
import {nodeKey, nodeTool, toolLabels} from "./connections-model"

export type ConnectionTreeItem = {
    label: string
    nodes: ConnectionNode[]
    children: Map<string, ConnectionTreeItem>
}

const separator = " › "

function branch(items: Map<string, ConnectionTreeItem>, key: string, label: string) {
    const existing = items.get(key)
    if (existing) return existing
    const item: ConnectionTreeItem = {label, nodes: [], children: new Map()}
    items.set(key, item)
    return item
}

export function buildConnectionNodeTree(nodes: ConnectionNode[]) {
    const labels = new Map(nodes.map(node => [node.path, node.label]))
    const roots = new Map<string, ConnectionTreeItem>()
    const seen = new Set<string>()

    for (const node of nodes) {
        const key = nodeKey(node.reference)
        if (seen.has(key)) continue
        seen.add(key)
        const tool = nodeTool(node.reference.kind)
        let item = branch(roots, tool, toolLabels[tool] ?? tool)
        if (node.reference.kind !== tool || node.reference.id != null) {
            const parents: string[] = []
            const suffix = `${separator}${node.label}`
            let path = node.path.endsWith(suffix) ? node.path.slice(0, -suffix.length) : ""
            // Visible ancestors provide the exact label even when it contains a breadcrumb separator.
            while (path.includes(separator)) {
                const ancestor = labels.get(path)
                const boundary = ancestor && path.endsWith(`${separator}${ancestor}`)
                    ? path.length - ancestor.length - separator.length : path.lastIndexOf(separator)
                parents.unshift(path.slice(boundary + separator.length))
                path = path.slice(0, boundary)
            }
            for (const label of [...parents, node.label]) item = branch(item.children, label, label)
        }
        item.nodes.push(node)
    }
    return roots
}
