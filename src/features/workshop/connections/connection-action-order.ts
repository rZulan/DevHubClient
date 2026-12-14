import type {ConnectionAction} from "./connections-api"
import {moveListItem, type ListDrop} from "../list-reorder.ts"

export function moveConnectionAction(actions: readonly ConnectionAction[], id: string, {targetId, direction}: ListDrop) {
    const source = actions.findIndex(action => action.id === id)
    const target = actions.findIndex(action => action.id === targetId)
    const reordered = moveListItem(actions, source, target, direction)
    if (!reordered) return null

    const positions = new Map(reordered.map((action, index) => [action.id, index]))
    const crossesDependency = reordered.some((action, index) => {
        const producer = positions.get(action.targetFromStepId ?? "")
        return producer !== undefined && producer >= index
    })
    return crossesDependency ? null : reordered
}
