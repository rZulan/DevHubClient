import type {Todo, TodoQueue, TodoQueueDrop, TodoQueueSection} from "./todo-api"

export function completedTodoTasks(todo: Todo) {
    const finishedColumn = todo.columns?.at(-1)?.id ?? "done"
    return todo.tasks.filter(task => task.status === finishedColumn).length
}

export function groupTodoQueue(todos: Todo[], order: TodoQueue["order"]) {
    const byId = new Map(todos.map(todo => [todo.id, todo]))
    const completed = new Set(todos.filter(todo => todo.tasks.length > 0 && completedTodoTasks(todo) === todo.tasks.length)
        .map(todo => todo.id))
    const finishedIds = new Set([...order.finishedIds, ...completed])
    const queuedIds = new Set(order.queuedIds)
    const resolve = (ids: Iterable<string>) => Array.from(ids, id => byId.get(id)).filter(todo => todo !== undefined)
    return {
        completed,
        queued: resolve(order.queuedIds.filter(id => !finishedIds.has(id))),
        unqueued: [...byId.values()].filter(todo => !queuedIds.has(todo.id) && !finishedIds.has(todo.id)),
        finished: resolve(finishedIds),
    }
}

export function changesTodoPlacement(todos: Record<TodoQueueSection, Todo[]>, id: string, drop: TodoQueueDrop) {
    const destination = todos[drop.section]
    const current = destination.findIndex(todo => todo.id === id)
    if (current < 0) return true
    return drop.section === "queued" && drop.beforeId !== id && destination[current + 1]?.id !== drop.beforeId
}
