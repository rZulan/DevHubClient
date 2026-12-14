import assert from "node:assert/strict"
import test from "node:test"
import {arrangeBranches, graphColumnSpacing, graphRowSpacing} from "../src/features/workshop/connections/connection-graph-positions.ts"
import {arrangeProjectComponent} from "../src/features/workshop/connections/connection-map-positions.ts"

test("a dense hub splits its neighbors between two evenly spaced columns", () => {
    const leaves = Array.from({length: 18}, (_, index) => `node-${index}`)
    const positions = arrangeBranches("source", id => id === "source" ? leaves : ["source"])

    assert.deepEqual(positions.get("source"), {x: 0, y: 0})
    for (const side of [-1, 1]) {
        const column = [...positions.values()].filter(point => point.x === side * graphColumnSpacing)
        assert.equal(column.length, 9)
        assert.equal(column[0].y, -column.at(-1).y)
        assert.ok(column.slice(1).every((point, index) => point.y - column[index].y === graphRowSpacing))
    }
})

test("nested branches stay together and cycles place shared nodes once", () => {
    const neighbors = {
        source: ["left", "right"], left: ["shared", "child"], right: ["shared"],
        shared: ["source", "right"], child: ["source"],
    }
    const positions = arrangeBranches("source", id => neighbors[id])

    assert.equal(positions.size, 5)
    assert.equal(new Set([...positions.values()].map(({x, y}) => `${x},${y}`)).size, 5)
    assert.ok(positions.get("left").x * positions.get("right").x < 0)
    assert.equal(positions.get("shared").x, positions.get("left").x * 2)
    assert.equal(positions.get("child").x, positions.get("shared").x)
})

test("a forward rule keeps conditions and actions in order and puts produced nodes in later columns", () => {
    const neighbors = {trigger: ["condition", "action"], action: ["first-output"], "first-output": ["second-output"]}
    const positions = arrangeBranches("trigger", id => neighbors[id] ?? [], true)

    assert.equal(positions.get("condition").x, positions.get("action").x)
    assert.ok(positions.get("condition").y < positions.get("action").y)
    const chain = ["trigger", "action", "first-output", "second-output"]
    assert.deepEqual(chain.map(id => positions.get(id).x), [0, graphColumnSpacing, graphColumnSpacing * 2, graphColumnSpacing * 3])
})

test("the project map uses the numbered eight-way branch order", () => {
    const leaves = Array.from({length: 8}, (_, index) => `branch-${index + 1}`)
    const positions = arrangeProjectComponent("root", id => id === "root" ? leaves : ["root"], (a, b) => a.localeCompare(b))
    const directions = leaves.map(id => {
        const {x, y} = positions.get(id)
        return [x / graphColumnSpacing, y / graphColumnSpacing]
    })
    assert.deepEqual(directions, [[-1, 1], [1, 1], [1, -1], [-1, -1], [-1, 0], [0, 1], [1, 0], [0, -1]])
})

test("the project map bends paths and keeps the reference branches on 45-degree increments without crossing", () => {
    const links = [
        ["field", "column"], ["column", "tasks"], ["tasks", "calendar"], ["calendar", "editor"], ["editor", "wiki"],
        ["editor", "screen"], ["calendar", "reminder"], ["tasks", "meeting"], ["meeting", "calendar"],
        ["calendar", "roadmap"], ["tasks", "roadmap"], ["roadmap", "release"], ["calendar", "release"],
    ]
    const adjacency = new Map()
    for (const [a, b] of links) {
        adjacency.set(a, [...adjacency.get(a) ?? [], b])
        adjacency.set(b, [...adjacency.get(b) ?? [], a])
    }
    const compare = (a, b) => a.localeCompare(b)
    const neighbors = id => adjacency.get(id).toSorted((a, b) => adjacency.get(b).length - adjacency.get(a).length || compare(a, b))
    const points = arrangeProjectComponent("calendar", neighbors, compare)
    const chain = ["field", "column", "tasks", "calendar", "editor"].map(id => points.get(id))
    assert.equal(points.size, adjacency.size)
    assert.equal(new Set([...points.values()].map(({x, y}) => `${x},${y}`)).size, points.size)

    const side = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
    assert.notEqual(side(...chain.slice(0, 3)), 0, "a two-link branch should bend")
    for (const [index, [from, to]] of links.entries()) {
        const [start, end] = [from, to].map(id => points.get(id))
        const dx = Math.abs(start.x - end.x), dy = Math.abs(start.y - end.y)
        assert.ok(!dx || !dy || dx === dy, `${from}–${to} leaves at an octilinear angle`)
        for (const [otherFrom, otherTo] of links.slice(index + 1)) {
            if (new Set([from, to, otherFrom, otherTo]).size < 4) continue
            const [a, b, c, d] = [from, to, otherFrom, otherTo].map(id => points.get(id))
            assert.ok(side(a, b, c) * side(a, b, d) >= 0 || side(c, d, a) * side(c, d, b) >= 0,
                `${from}–${to} crosses ${otherFrom}–${otherTo}`)
        }
    }
    assert.deepEqual(arrangeProjectComponent("calendar", neighbors, compare), points)
})
