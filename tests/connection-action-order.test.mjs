import assert from "node:assert/strict"
import test from "node:test"
import {moveConnectionAction} from "../src/features/workshop/connections/connection-action-order.ts"

const actions = [
    {id: "create-task"},
    {id: "send-notification"},
    {id: "update-task", targetFromStepId: "create-task"},
    {id: "create-follow-up", targetFromStepId: "update-task"},
]

test("dragging independent actions keeps their IDs and preserves output dependencies", () => {
    const reordered = moveConnectionAction(actions, "send-notification", {targetId: "create-follow-up", direction: 1})
    assert.deepEqual(reordered, [actions[0], actions[2], actions[3], actions[1]])
    assert.equal(reordered[1].targetFromStepId, "create-task")
})

test("a drop spanning several positions cannot put a consumer before its producer", () => {
    assert.equal(moveConnectionAction(actions, "create-task", {targetId: "create-follow-up", direction: 1}), null)
    assert.equal(moveConnectionAction(actions, "create-follow-up", {targetId: "send-notification", direction: -1}), null)
    assert.equal(moveConnectionAction(actions, "update-task", {targetId: "create-follow-up", direction: -1}), null)
})

test("other actions can still move when a draft has a deleted output producer", () => {
    const draft = actions.slice(1)
    assert.deepEqual(moveConnectionAction(draft, "send-notification", {targetId: "create-follow-up", direction: 1}),
        [draft[1], draft[2], draft[0]])
})
