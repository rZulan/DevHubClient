import {useId} from "react"
import {Ellipsis} from "lucide-react"
import {Button} from "@/components/ui/button"
import {DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger} from "@/components/ui/dropdown-menu"
import {type Todo, type TodoQueue, type TodoQueueDrop, type TodoQueueSection} from "./todo-api"
import {TodoListCard} from "./todo-list-card"
import {changesTodoPlacement, groupTodoQueue} from "./todo-queue-order"
import {useTodoQueueDrag} from "./use-todo-queue-drag"
import "./todo-queue-layout.css"

const sections = [
    {id: "queued", title: "Queue", empty: "The queue is empty."},
    {id: "unqueued", title: "Unqueued", empty: "No unqueued To-Dos."},
    {id: "finished", title: "Finished", empty: "No finished To-Dos."},
] as const satisfies ReadonlyArray<{id: TodoQueueSection; title: string; empty: string}>

export function TodoQueueLayout({todos, queue, canManage, busy, onOpen, onMove}: {
    todos: Todo[]; queue: TodoQueue; canManage: boolean; busy: boolean
    onOpen: (id: string) => void
    onMove: (id: string, drop: TodoQueueDrop) => void
}) {
    const id = useId()
    const groups = groupTodoQueue(todos, queue.order)
    const drag = useTodoQueueDrag(move, canManage && !busy)

    function move(todoId: string, drop: TodoQueueDrop) {
        if (!canManage || busy || groups.completed.has(todoId) || !changesTodoPlacement(groups, todoId, drop)) return
        onMove(todoId, drop)
    }

    return <div className="todo-queue-layout" ref={drag.ref} aria-busy={busy}>
        {sections.map(({id: section, title, empty}) => {
            const items = groups[section]
            return <section className="todo-queue-section" key={section} data-queue-section={section}>
                <header className="todo-queue-section-heading">
                    <h3 id={`${id}-${section}`}>{title}</h3><span>{items.length}</span>
                </header>
                <div className="todo-queue-scroll" data-queue-scroll role="region" aria-labelledby={`${id}-${section}`} tabIndex={items.length ? 0 : undefined}>
                    {items.length === 0 ? <p className="todo-queue-empty">{empty}</p> : <ol className="todo-queue-items" role="list">
                        {items.map((todo, index) => {
                            const movable = canManage && !groups.completed.has(todo.id)
                            return <li key={todo.id} className="workshop-todo-card-node connection-node-anchor todo-queue-item" data-queue-item={todo.id}
                                data-queue-draggable={movable && !busy ? "" : undefined} {...(movable && drag.cardProps(todo.id))}>
                                <TodoListCard todo={todo} position={section === "queued" ? index + 1 : undefined} open={onOpen}/>
                                {movable && <div className="todo-queue-controls">
                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                            <Button variant="ghost" size="icon-sm" aria-label={`Queue actions for ${todo.name}`} disabled={busy}><Ellipsis/></Button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end" className="w-max">
                                            {section === "queued" ? <>
                                                <DropdownMenuItem disabled={index === 0} onSelect={() => move(todo.id, {section, beforeId: items[index - 1]?.id})}>Move up</DropdownMenuItem>
                                                <DropdownMenuItem disabled={index === items.length - 1} onSelect={() => move(todo.id, {section, beforeId: items[index + 2]?.id})}>Move down</DropdownMenuItem>
                                            </> : <DropdownMenuItem onSelect={() => move(todo.id, {section: "queued"})}>Add to queue</DropdownMenuItem>}
                                            {section !== "unqueued" && <DropdownMenuItem onSelect={() => move(todo.id, {section: "unqueued"})}>
                                                {section === "finished" ? "Move to Unqueued" : "Remove from queue"}
                                            </DropdownMenuItem>}
                                            {section !== "finished" && <DropdownMenuItem onSelect={() => move(todo.id, {section: "finished"})}>Mark finished</DropdownMenuItem>}
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                </div>}
                            </li>
                        })}
                    </ol>}
                </div>
            </section>
        })}
    </div>
}
