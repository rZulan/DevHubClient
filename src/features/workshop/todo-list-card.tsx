import {useEffect, useState} from "react"
import {ArrowRight, CalendarDays, CheckCircle2} from "lucide-react"
import {ConnectionLightning} from "./connections/connection-lightning"
import type {Todo} from "./todo-api"
import {completedTodoTasks} from "./todo-queue-order"
import {todoDateLabel} from "./todo-schedule"

const formatDate = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric"
})

export function TodoTargetDate({todo, prefix = ""}: {todo: Todo; prefix?: string}) {
    const [today, setToday] = useState(() => new Date().setHours(0, 0, 0, 0))
    useEffect(() => {
        const now = new Date()
        const nextDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
        const refresh = () => setToday(new Date().setHours(0, 0, 0, 0))
        const timer = window.setTimeout(refresh, nextDay.getTime() - now.getTime())
        window.addEventListener("focus", refresh)
        return () => {
            window.clearTimeout(timer)
            window.removeEventListener("focus", refresh)
        }
    }, [today])
    const past = todo.targetDate && new Date(`${todo.targetDate}T00:00:00`).getTime() < today
    const status = past && todo.tasks.length > 0
        ? completedTodoTasks(todo) === todo.tasks.length ? "completed" : "overdue"
        : undefined
    const description = status === "overdue" ? "Overdue — unfinished tasks" : status === "completed" ? "All tasks completed" : undefined

    return <span className="workshop-todo-date" data-status={status} data-tooltip={description}>
        <CalendarDays aria-hidden="true"/>
        {todo.targetDate ? todo.startDate ? todoDateLabel(todo) : `${prefix}${formatDate(todo.targetDate)}` : "No target date"}
        {description && <span className="sr-only"> — {description}</span>}
    </span>
}

export function TodoListCard({todo, position, open}: {todo: Todo; position?: number; open: (id: string) => void}) {
    const completed = completedTodoTasks(todo)
    return <>
        <button className="workshop-todo-card" type="button" onClick={() => open(todo.id)}>
            <span className="workshop-todo-card-heading">
                {position === undefined ? <CheckCircle2 aria-hidden="true"/> : <span className="todo-queue-number">
                    <span className="sr-only">Queue position </span>{position}
                </span>}
                <strong>{todo.name}</strong><ArrowRight aria-hidden="true"/>
            </span>
            {todo.description && <p>{todo.description}</p>}
            <TodoTargetDate todo={todo}/>
            <progress aria-label={`${todo.name} progress`} max={Math.max(todo.tasks.length, 1)} value={completed}/>
            <span className="workshop-todo-progress">{completed} of {todo.tasks.length} tasks done</span>
        </button>
        <ConnectionLightning className="workshop-todo-card-connections" node={{kind: "todo-board", id: todo.id, label: todo.name}}/>
    </>
}
