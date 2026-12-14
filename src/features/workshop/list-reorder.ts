export type ListDrop = {targetId: string; direction: -1 | 1}

export function moveListItem<T>(items: readonly T[], source: number, target: number, direction: ListDrop["direction"]) {
    if (source < 0 || target < 0 || source >= items.length || target >= items.length || source === target) return null
    const destination = target + (direction === 1 ? 1 : 0) - (source < target ? 1 : 0)
    if (destination === source) return null
    const reordered = [...items]
    const [item] = reordered.splice(source, 1)
    reordered.splice(destination, 0, item)
    return reordered
}
