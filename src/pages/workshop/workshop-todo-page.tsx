import {WorkshopSkeleton} from "@/features/workshop/workshop-skeleton"
import {workshopQueryPending} from "@/features/workshop/workshop-query-pending"
import {WorkshopToast} from "@/features/workshop/workshop-toast"
import {WorkshopNoProject, WorkshopEmptyState} from "@/features/workshop/workshop-empty-state"
import {memo, type ComponentProps, type CSSProperties, type FormEvent, type RefObject, useEffect, useId, useLayoutEffect, useMemo, useRef, useState} from "react"
import {
    ArrowLeft,
    CalendarDays,
    CheckCircle2,
    LoaderCircle,
    Plus,
    Settings2
} from "lucide-react"
import {useOutletContext, useSearchParams} from "react-router-dom"
import {shallowEqual} from "react-redux"
import {useAppDispatch, useAppSelector} from "@/app/hooks"
import {useCompactWorkshop, useWorkshopTouchLandscape} from "@/hooks/use-compact-workshop"
import {useProjectToolUpdates} from "@/features/workshop/use-project-tool-updates"
import {Button} from "@/components/ui/button"
import {Dialog, DialogContent, DialogHeader, DialogTitle} from "@/components/ui/dialog"
import {ConnectionLightning} from "@/features/workshop/connections/connection-lightning"
import {Input} from "@/components/ui/input"
import {Label} from "@/components/ui/label"
import {Textarea} from "@/components/ui/textarea"
import {WorkshopAssignees} from "@/features/workshop/workshop-assignees"
import {WorkshopSelect} from "@/features/workshop/workshop-select"
import {TodoBoardSettings} from "@/features/workshop/todo-board-settings"
import {TodoQueueLayout} from "@/features/workshop/todo-queue-layout"
import {TodoListCard, TodoTargetDate} from "@/features/workshop/todo-list-card"
import {useTodoBoardDrag} from "@/features/workshop/use-todo-board-drag"
import {useTodoBoardMoves} from "@/features/workshop/use-todo-board-moves"
import {getTodoBoardProgress, TodoBoardProgress, TodoBoardProgressSummary} from "@/features/workshop/todo-board-progress"
import {TodoTaskCard} from "@/features/workshop/todo-task-card"
import {TodoTaskEditDialog, TodoTaskDeleteDialog} from "@/features/workshop/todo-task-dialogs"
import {TodoAttachmentsDialog} from "@/features/workshop/todo-attachments-dialog"
import {TodoDatesDialog} from "@/features/workshop/todo-dates-dialog"
import {TodoDateFields} from "@/features/workshop/todo-dates"
import {readTodoDates, todoDateError} from "@/features/workshop/todo-schedule"
import {hasWorkshopPermission} from "@/features/workshop/workshop-access"
import {
    defaultTodoColumns,
    todoApi,
    type Todo,
    type TodoTask,
    type TodoTaskDetails,
    type TodoDates,
    type TodoQueueDrop,
    useUpdateTodoDatesMutation,
    useUpdateTodoTaskMutation,
    useDeleteTodoTaskMutation,
    useAssignTodoTaskMutation,
    useCreateTodoMutation,
    useCreateTodoTaskMutation,
    useGetTodoQuery,
    useGetTodoQueueQuery,
    useListTodosQuery,
    useMoveTodoInQueueMutation,
    useTodoPagesInfiniteQuery
} from "@/features/workshop/todo-api"
import type {WorkshopOutletContext} from "@/layouts/workshop-layout"
import "@/features/workshop/todo-board.css"

type TodoBoardTaskActions = {
    edit: (task: TodoTask) => void
    duplicate: (task: TodoTask) => void
    remove: (task: TodoTask) => void
    move: (task: TodoTask, status: string) => void
    moveWithinColumn: (task: TodoTask, direction: -1 | 1) => void
    assign: (task: TodoTask, memberId: string, remove: boolean) => void
}

type TodoBoardTaskCardProps = Pick<ComponentProps<typeof TodoTaskCard>,
    "task" | "columns" | "members" | "userId" | "canManage" | "disabled" | "onError"> & {
    actions: RefObject<TodoBoardTaskActions | null>
    openAttachments: (task: TodoTask) => void
    canMoveUp: boolean
    canMoveDown: boolean
}

const TodoBoardTaskCard = memo(function TodoBoardTaskCard({task, actions, openAttachments, canMoveUp, canMoveDown, ...props}: TodoBoardTaskCardProps) {
    function openTaskDialog(action: "edit" | "remove") {
        const current = actions.current
        if (!current) return false
        current[action](task)
    }

    return <TodoTaskCard {...props} task={task}
        onEdit={() => openTaskDialog("edit")}
        onDelete={() => openTaskDialog("remove")}
        onDuplicate={() => actions.current?.duplicate(task)}
        onAttachments={() => openAttachments(task)}
        onMove={status => actions.current?.move(task, status)}
        onMoveUp={canMoveUp ? () => actions.current?.moveWithinColumn(task, -1) : undefined}
        onMoveDown={canMoveDown ? () => actions.current?.moveWithinColumn(task, 1) : undefined}
        onAssign={(memberId, remove) => actions.current?.assign(task, memberId, remove)}/>
}, ({task: previousTask, ...previous}, {task: nextTask, ...next}) => {
    if (!shallowEqual(previous, next)) return false
    if (previousTask === nextTask) return true

    // The optimistic cache update can recreate task objects without changing their data.
    const {assigneeIds: previousAssignees, ...previousFields} = previousTask
    const {assigneeIds: nextAssignees, ...nextFields} = nextTask
    const sameAssignees = previousAssignees === nextAssignees ||
        (previousAssignees != null && nextAssignees != null && previousAssignees.length === nextAssignees.length &&
            previousAssignees.every((id, index) => id === nextAssignees[index]))
    return sameAssignees && shallowEqual(previousFields, nextFields)
})

function TodoLoading({label = "Loading To-Dos…"}: { label?: string }) {
    return <div className="workshop-todo-loading" role="status">
        <span className="sr-only">{label}</span>
        <span className="workshop-todo-loading-dot" aria-hidden="true"/>
        <span className="workshop-todo-loading-dot" aria-hidden="true"/>
        <span className="workshop-todo-loading-dot" aria-hidden="true"/>
    </div>
}

export function WorkshopTodoPage() {
    const context = useOutletContext<WorkshopOutletContext>()
    if (!context.project) return <WorkshopNoProject icon={CheckCircle2}/>
    return <TodoPageContent key={`${context.organization.id}/${context.project.id}`} {...context}
                            project={context.project}/>
}

function TodoPageContent({organization, project, isPersistedOrganization}: WorkshopOutletContext & {
    project: NonNullable<WorkshopOutletContext["project"]>
}) {
    const userId = useAppSelector((state) => state.auth.user?.id)
    const [params, setParams] = useSearchParams()
    const scope = {organizationId: organization.id, projectId: project.id}
    const dispatch = useAppDispatch()
    useProjectToolUpdates({...scope, tool: "todo"}, isPersistedOrganization, () => {
        dispatch(todoApi.util.invalidateTags([{type: "Todos", id: `/organizations/${organization.id}/projects/${project.id}/todos`}]))
    })
    const headingRef = useRef<HTMLElement>(null)
    const [columnCount, setColumnCount] = useState<number | null>(null)
    useLayoutEffect(() => {
        const heading = headingRef.current
        if (!heading) return
        const measure = () => setColumnCount(Math.max(1, Math.floor((heading.clientWidth + 18) / (300 + 18))))
        measure()
        const observer = new ResizeObserver(measure)
        observer.observe(heading)
        return () => observer.disconnect()
    }, [])
    const selectedId = params.get("todoProject") === project.id ? params.get("todo") : null
    const compactViewport = useCompactWorkshop(640)
    const touchLandscape = useWorkshopTouchLandscape()
    const compactBoardHeader = !!selectedId && (compactViewport || touchLandscape)
    const queueLayout = !selectedId && params.get("todoView") === "queue"
    const list = useTodoPagesInfiniteQuery({
        ...scope,
        pageSize: Math.min(100, (columnCount ?? 1) * 4)
    }, {skip: !!selectedId || queueLayout || columnCount === null})
    const queue = useGetTodoQueueQuery(scope, {skip: !queueLayout})
    const queueTodos = useListTodosQuery(scope, {skip: !queueLayout})
    const [moveTodo, {isLoading: movingTodo}] = useMoveTodoInQueueMutation()
    const queueSaving = useRef(false)
    const detail = useGetTodoQuery({...scope, todoId: selectedId ?? ""}, {skip: !selectedId})
    const todos = [...new Map(list.currentData?.pages.flatMap(page => page.items).map(todo => [todo.id, todo])).values()]
    const [error, setError] = useState("")
    const {displayedBoard: selected, movesPending, queueMove, waitForMoves} = useTodoBoardMoves(scope, detail.currentData, setError)
    const linkedTask = params.get("task")
    const linkedColumn = params.get("column")
    const linkedTaskExists = selected?.tasks.some(task => task.id === linkedTask) ?? false
    const linkedColumnExists = selected?.columns.some(column => column.id === linkedColumn) ?? false
    useEffect(() => {
        const id = linkedTaskExists ? `todo-task-${linkedTask}` : linkedColumnExists ? `todo-column-${linkedColumn}` : null
        if (!id) return
        const target = document.getElementById(id)
        target?.scrollIntoView({block: "center", inline: "center"})
        target?.focus({preventScroll: true})
    }, [linkedTask, linkedTaskExists, linkedColumn, linkedColumnExists])
    const columns = selected?.columns ?? defaultTodoColumns
    const selectedTasks = selected?.tasks
    const tasksByColumn = useMemo(() => {
        const grouped = new Map<string, TodoTask[]>()
        for (const task of selectedTasks ?? []) {
            const tasks = grouped.get(task.status)
            if (tasks) tasks.push(task)
            else grouped.set(task.status, [task])
        }
        return grouped
    }, [selectedTasks])
    const {isFetching, isError, refetch} = selectedId ? detail : list
    const boardProgress = useMemo(() =>
        selectedTasks ? getTodoBoardProgress(selectedTasks, columns) : null, [selectedTasks, columns])
    const initialLoading = selectedId ? workshopQueryPending(detail) : columnCount !== null && workshopQueryPending(list)
    const loadMoreRef = useRef<HTMLDivElement>(null)
    const {fetchNextPage, hasNextPage, isFetchingNextPage} = list

    useEffect(() => {
        const target = loadMoreRef.current
        if (!target || selectedId || queueLayout || !hasNextPage || isFetching || isError || !("IntersectionObserver" in window)) return
        const observer = new IntersectionObserver(entries => {
            if (entries.some(entry => entry.isIntersecting)) {
                observer.disconnect()
                void fetchNextPage()
            }
        }, {rootMargin: "0px 0px 240px 0px"})
        observer.observe(target)
        return () => observer.disconnect()
    }, [selectedId, queueLayout, hasNextPage, isFetching, isError, fetchNextPage, todos.length])
    const [createTodo, {isLoading: creatingTodo}] = useCreateTodoMutation()
    const [createTask, {isLoading: creatingTask}] = useCreateTodoTaskMutation()
    const [assignTask, {isLoading: assigningTask}] = useAssignTodoTaskMutation()
    const [updateTask, {isLoading: updatingTask}] = useUpdateTodoTaskMutation()
    const [deleteTask, {isLoading: deletingTask}] = useDeleteTodoTaskMutation()
    const [updateDates, {isLoading: updatingDates}] = useUpdateTodoDatesMutation()
    const [dating, setDating] = useState<Todo | null>(null)
    const [editing, setEditing] = useState<{task: TodoTask; boardRevision: number} | null>(null)
    const [deleting, setDeleting] = useState<{task: TodoTask; boardRevision: number} | null>(null)
    const members = useMemo(() => [...organization.members].sort((a, b) => a.name.localeCompare(b.name)), [organization.members])
    const [creating, setCreating] = useState(false)
    const creationFormId = useId()
    const [customizing, setCustomizing] = useState(false)
    const [draftAssignees, setDraftAssignees] = useState<string[]>([])
    const [addingTo, setAddingTo] = useState<{columnId: string; chooseColumn?: boolean} | null>(null)
    const [attachmentTask, setAttachmentTask] = useState<TodoTask | null>(null)
    const saving = useRef(false)
    const canManage = hasWorkshopPermission(organization, userId ?? "current", "Manage tasks")
    const busy = creatingTodo || creatingTask || assigningTask || updatingTask || deletingTask || updatingDates
    const boardWriteBusy = busy || movesPending

    const taskActions = useRef<TodoBoardTaskActions | null>(null)
    useLayoutEffect(() => {
        // Keep handlers stable for unchanged cards while applying the current board revision and save lock.
        if (!selected || !canManage || busy) {
            taskActions.current = null
            return
        }

        taskActions.current = {
            edit: task => setEditing({task, boardRevision: selected.boardRevision}),
            remove: task => setDeleting({task, boardRevision: selected.boardRevision}),
            duplicate: task => void duplicateTask(task),
            move: (task, status) => {if (!saving.current) queueMove(task.id, status)},
            moveWithinColumn: (task, direction) => {
                const column = tasksByColumn.get(task.status)
                const index = column?.findIndex(candidate => candidate.id === task.id) ?? -1
                const position = index + direction
                if (column && index >= 0 && position >= 0 && position < column.length) {
                    if (!saving.current) queueMove(task.id, task.status, position)
                }
            },
            assign: (task, id, remove) => void changeAssignee(task.id, id, remove),
        }
    })

    const boardDrag = useTodoBoardDrag(selected, canManage && !busy, (taskId, todoId, columnId, position, revision) => {
        if (selected?.id === todoId && canManage && !saving.current) queueMove(taskId, columnId, position, revision)
    })

    function closeCreationDialog() {
        if (busy) return
        setCreating(false)
        setAddingTo(null)
        setError("")
    }

    function openTodo(id: string | null) {
        setError("")
        setParams(current => {
            const next = new URLSearchParams(current)
            if (id) {
                next.set("todo", id);
                next.set("todoProject", project.id)
            } else {
                next.delete("todo");
                next.delete("todoProject")
            }
            next.delete("task")
            next.delete("column")
            return next
        })
    }

    function switchLayout(view: "cards" | "queue") {
        setError("")
        setParams(current => {
            const next = new URLSearchParams(current)
            if (view === "queue") next.set("todoView", view)
            else next.delete("todoView")
            return next
        }, {preventScrollReset: true})
    }

    async function moveQueuedTodo(todoId: string, drop: TodoQueueDrop) {
        if (!canManage || !queue.currentData || queueSaving.current) return
        queueSaving.current = true
        setError("")
        try {
            await moveTodo({...scope, ...drop, todoId, revision: queue.currentData.revision}).unwrap()
        } catch (cause) {
            const changed = cause && typeof cause === "object" && "status" in cause && cause.status === 409
            if (changed) dispatch(todoApi.util.invalidateTags([{type: "Todos", id: `/organizations/${organization.id}/projects/${project.id}/todos`}]))
            setError(changed ? "The queue or To-Do changed. Try moving it again." : "The To-Do could not be moved. Please try again.")
        } finally {
            queueSaving.current = false
        }
    }

    async function submitTodo(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (!canManage || saving.current) return
        const form = new FormData(event.currentTarget)
        const name = String(form.get("name") ?? "").trim()
        const dates = readTodoDates(form), invalid = todoDateError(dates.startDate, dates.targetDate)
        if (invalid) {setError(invalid); return}
        if (!name) {
            setError("Enter a To-Do name.");
            return
        }
        saving.current = true
        setError("")
        try {
            const todo = await createTodo({
                ...scope,
                name,
                description: String(form.get("description") ?? "").trim(),
                ...dates
            }).unwrap()
            setCreating(false)
            openTodo(todo.id)
        } catch {
            setError("The To-Do could not be saved. Please try again.")
        } finally {
            saving.current = false
        }
    }

    async function submitTask(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (!selected || !addingTo || !canManage || boardWriteBusy || saving.current) return
        const form = new FormData(event.currentTarget)
        const title = String(form.get("title") ?? "").trim()
        const dates = readTodoDates(form), invalid = todoDateError(dates.startDate, dates.targetDate)
        if (invalid) {setError(invalid); return}
        if (!title) {
            setError("Enter a task title.");
            return
        }
        saving.current = true
        setError("")
        try {
            await createTask({
                ...scope,
                todoId: selected.id,
                title,
                description: String(form.get("description") ?? "").trim(),
                status: addingTo.chooseColumn ? String(form.get("column") ?? addingTo.columnId) : addingTo.columnId,
                assigneeIds: draftAssignees,
                ...dates
            }).unwrap()
            setAddingTo(null)
        } catch {
            setError("The task could not be saved. Please try again.")
        } finally {
            saving.current = false
        }
    }

    async function changeAssignee(taskId: string, userId: string, remove: boolean) {
        if (!selected || !canManage || saving.current) return
        saving.current = true
        setError("")
        try {
            if (await waitForMoves(selected.id) === false) return
            await assignTask({...scope, todoId: selected.id, taskId, userId, remove}).unwrap()
        } catch {
            setError("The assignee could not be saved. Please try again.")
        } finally {
            saving.current = false
        }
    }

    async function saveTask(details: TodoTaskDetails) {
        if (!editing || !canManage || boardWriteBusy || saving.current) throw new Error("Task unavailable")
        saving.current = true
        try {await updateTask({...scope, todoId: editing.task.todoId, taskId: editing.task.id, boardRevision: editing.boardRevision, ...details}).unwrap()}
        finally {saving.current = false}
    }

    async function saveDates(dates: TodoDates) {
        if (!dating || !canManage || boardWriteBusy || saving.current) throw new Error("To-Do unavailable")
        saving.current = true
        try {await updateDates({...scope, todoId: dating.id, boardRevision: dating.boardRevision, ...dates}).unwrap()}
        finally {saving.current = false}
    }

    async function removeTask() {
        if (!deleting || !canManage || boardWriteBusy || saving.current) throw new Error("Task unavailable")
        saving.current = true
        try {await deleteTask({...scope, todoId: deleting.task.todoId, taskId: deleting.task.id, boardRevision: deleting.boardRevision}).unwrap()}
        finally {saving.current = false}
    }

    async function duplicateTask(task: TodoTask) {
        if (!selected || !canManage || saving.current) return
        saving.current = true; setError("")
        try {
            if (await waitForMoves(selected.id) === false) return
            await createTask({...scope, todoId: selected.id, title: `${task.title.slice(0, 145)} copy`, description: task.description, status: task.status,
                assigneeIds: (task.assigneeIds ?? []).filter(id => members.some(member => member.id === id)), startDate: task.startDate ?? null, targetDate: task.targetDate ?? null}).unwrap()
        }
        catch {setError("The task could not be duplicated. Please try again.")}
        finally {saving.current = false}
    }

    const boardTitle = selected?.name ?? (selectedId ? "To-Do board" : "To-Do")
    const canEditBoard = canManage && !isError && !!selected
    const backToTodos = selectedId && <Button type="button" variant="ghost" size="icon" aria-label="Back to To-Do" data-tooltip="Back to To-Do"
        onClick={() => openTodo(null)}><ArrowLeft aria-hidden="true"/></Button>
    const boardConnection = selected && <ConnectionLightning node={{kind: "todo-board", id: selected.id, label: selected.name}}/>

    return (
        <div className={`workshop-page workshop-board-page${selectedId ? "" : " workshop-standard-page"}`} data-board-open={!!selectedId || undefined}
             style={{"--todo-column-count": columns.length} as CSSProperties}>
            <section className="workshop-page-heading workshop-todo-heading compact connection-node-anchor" ref={headingRef}
                data-compact-board-header={compactBoardHeader || undefined}>
                {compactBoardHeader ? <h2 className="sr-only">{boardTitle}</h2> : <div className="workshop-todo-heading-main">
                    {backToTodos}
                    <div className="workshop-todo-heading-details">
                        <div className="workshop-todo-title-row">
                            <h2 className="flex items-center gap-1.5">
                                <span className="connection-node-title">{boardTitle}</span>
                                {boardConnection}
                                {!selectedId && <ConnectionLightning node={{kind: "todo", label: "To-Do"}}/>}
                            </h2>
                            {selected?.targetDate && <TodoTargetDate todo={selected} prefix="Target: "/>}
                        </div>
                        {(boardProgress || selected?.description) && <div className="workshop-todo-heading-meta">
                            {boardProgress && <TodoBoardProgressSummary progress={boardProgress} busy={boardWriteBusy || isFetching}/>}
                            {selected?.description && <p>{selected.description}</p>}
                        </div>}
                    </div>
                </div>}
                {(!selectedId || compactBoardHeader || canEditBoard) &&
                    <div className="workshop-todo-actions">
                        {compactBoardHeader && backToTodos}
                        {!selectedId && <div className="workshop-todo-layout-switch" role="group" aria-label="To-Do layout">
                            <button type="button" aria-pressed={!queueLayout} onClick={() => switchLayout("cards")}>Cards</button>
                            <button type="button" aria-pressed={queueLayout} onClick={() => switchLayout("queue")}>Queue</button>
                        </div>}
                        {canEditBoard && selected && <Button variant="outline" disabled={busy} aria-label="Edit dates" data-tooltip="Edit dates"
                            onClick={() => setDating(selected)}><CalendarDays/><span className="workshop-todo-action-label">Edit dates</span></Button>}
                        {canEditBoard && <Button variant="outline" size={compactBoardHeader ? "icon" : "default"} disabled={busy}
                            aria-label="Customize board" data-tooltip="Customize board" onClick={() => setCustomizing(true)}>
                            <Settings2/>{!compactBoardHeader && <span className="workshop-todo-action-label">Customize board</span>}
                        </Button>}
                        {(selectedId ? canEditBoard : canManage && (queueLayout || !isError)) && <Button className="workshop-page-action" disabled={busy}
                            aria-label={selected ? "Add task" : "Create To-Do"} onClick={() => {
                            setError("")
                            if (selected) {
                                setDraftAssignees([])
                                setAddingTo({columnId: columns[0].id, chooseColumn: true})
                            } else setCreating(true)
                            }}><Plus/><span>{selected ? "Add task" : "Create To-Do"}</span></Button>}
                        {compactBoardHeader && boardConnection}
                    </div>}
            </section>
            {boardProgress && <TodoBoardProgress progress={boardProgress} busy={boardWriteBusy || isFetching}/>}
            {error && !creating && !addingTo && <WorkshopToast variant="error" onDismiss={() => setError("")}>{error}</WorkshopToast>}
            {queueLayout ? (
                queue.currentData && queueTodos.currentData ? <TodoQueueLayout todos={queueTodos.currentData} queue={queue.currentData}
                    canManage={canManage} busy={movingTodo} onOpen={openTodo} onMove={moveQueuedTodo}/>
                    : queue.isError || queueTodos.isError ? <WorkshopEmptyState icon={CheckCircle2} title="Could not load the queue"
                        description="Please try again to retrieve your saved work."
                        action={<Button onClick={() => {void queue.refetch(); void queueTodos.refetch()}}>Retry</Button>}/>
                        : <WorkshopSkeleton layout="cards" label="Loading To-Do queue…"/>
            ) : isError && (selectedId ? !selected : !todos.length) ?
                <WorkshopEmptyState icon={CheckCircle2} title="Could not load To-Dos" description="Please try again to retrieve your saved work." action={<Button onClick={() => void refetch()}>Retry</Button>}/>
                : initialLoading ? <WorkshopSkeleton layout={selectedId ? "board" : "cards"} label={selectedId ? "Loading task board…" : "Loading To-Dos…"}/>
                    : !selectedId && columnCount === null ? null
                    : selectedId && !selected ? <WorkshopEmptyState icon={CheckCircle2}
                            title="To-Do not found"
                            description="This To-Do is no longer available in this project."/>
                        : selected ? (
                            <div className="workshop-board workshop-todo-board"
                                 {...boardDrag}
                                 onDragStart={event => event.preventDefault()}
                                 aria-busy={boardWriteBusy || isFetching}>
                                {columns.map(({id, name}, columnIndex) => {
                                    const isComplete = columnIndex === columns.length - 1
                                    const tasks = tasksByColumn.get(id) ?? []
                                    return <section className="workshop-board-column" data-todo-column-id={id} key={id}>
                                        <header id={`todo-column-${id}`} tabIndex={-1} className="connection-node-anchor">
                                            <span><strong>{name}</strong><b>{tasks.length}</b></span>{isComplete &&
                                            <small className="workshop-column-complete"
                                                   data-tooltip="Tasks in this column count as complete">Complete</small>}
                                            <ConnectionLightning node={{kind: "todo-column", id: id, parentId: selected.id, label: name}}/>
                                        </header>
                                        <div className="workshop-task-list" role="region" aria-label={`${name} tasks`} tabIndex={0}>
                                            {tasks.map((task, index) =>
                                                <TodoBoardTaskCard key={task.id} task={task} columns={columns} members={members} userId={userId}
                                                    canManage={canManage} disabled={busy}
                                                    canMoveUp={index > 0} canMoveDown={index < tasks.length - 1}
                                                    actions={taskActions} openAttachments={setAttachmentTask} onError={setError}/>)}
                                            {!tasks.length && <p className="workshop-todo-empty-column">No tasks yet</p>}
                                        </div>
                                        {canManage &&
                                            <Button className="workshop-add-task" disabled={busy} variant="ghost" aria-label={`Add a task to ${name}`}
                                                    data-tooltip="Add a task"
                                                    onClick={() => {
                                                        setError("");
                                                        setDraftAssignees([]);
                                                        setAddingTo({columnId: id})
                                                    }}><Plus/><span>Add a task</span></Button>}
                                    </section>
                                })}
                            </div>
                        ) : todos.length ? (
                            <div className="workshop-todo-grid" aria-busy={isFetching}>
                                {todos.map(todo => <div className="workshop-todo-card-node connection-node-anchor" key={todo.id}>
                                    <TodoListCard todo={todo} open={openTodo}/>
                                </div>)}
                            </div>
                        ) : <WorkshopEmptyState icon={CheckCircle2} title="No To-Dos yet"
                            description={canManage ? "Create a To-Do, then add tasks to its board." : "To-Dos created by your team will appear here."}/>}

            {!selectedId && !queueLayout && todos.length > 0 && (isError || hasNextPage) &&
                <div className="workshop-todo-pagination" ref={loadMoreRef}>
                    {isFetchingNextPage ? <TodoLoading label="Loading more To-Dos…"/>
                        : isError ? <WorkshopToast variant="error">Could not load To-Dos. Your loaded items are still available.
                                <Button variant="outline" onClick={() => void refetch()}>Retry</Button></WorkshopToast>
                            : hasNextPage ?
                                <Button variant="ghost" disabled={isFetching} onClick={() => void fetchNextPage()}>Load more To-Dos</Button>
                                : null}
                </div>}

            {customizing && selected &&
                <TodoBoardSettings key={selected.id} todo={selected} organizationId={organization.id} movesPending={movesPending}
                                   onClose={() => setCustomizing(false)}/>}

            {editing && <TodoTaskEditDialog key={editing.task.id} task={editing.task} columns={columns} members={members} disabled={!canManage || boardWriteBusy}
                onClose={() => setEditing(null)} onSave={saveTask}/>}
            {deleting && <TodoTaskDeleteDialog key={deleting.task.id} task={deleting.task} disabled={!canManage || boardWriteBusy}
                onClose={() => setDeleting(null)} onDelete={removeTask}/>}
            {attachmentTask && <TodoAttachmentsDialog key={attachmentTask.id} scope={{...scope, todoId: attachmentTask.todoId, taskId: attachmentTask.id}}
                title={attachmentTask.title} canManage={canManage} onClose={() => setAttachmentTask(null)}/>}

            {dating && <TodoDatesDialog key={dating.id} todo={dating} disabled={!canManage || boardWriteBusy} onSave={saveDates} onClose={() => setDating(null)}/>}
            <Dialog open={creating || addingTo !== null} onOpenChange={open => {if (!open) closeCreationDialog()}}>
                <DialogContent className="workshop-task-edit-dialog workshop-task-create-dialog" showCloseButton={!busy} aria-describedby={undefined}>
                    <DialogHeader className="task-edit-header">
                        <DialogTitle>{creating ? "Create a To-Do" : "Add a task"}</DialogTitle>
                    </DialogHeader>
                    <form className="task-edit-form" onSubmit={creating ? submitTodo : submitTask}>
                        <fieldset className="task-edit-fields" disabled={busy}>
                            <div className="task-edit-field">
                                <Label htmlFor={`${creationFormId}-title`}>{creating ? "To-Do name" : "Task title"}</Label>
                                <Input id={`${creationFormId}-title`} key={creating ? "todo" : "task"} autoFocus required maxLength={150}
                                       name={creating ? "name" : "title"}
                                       placeholder={creating ? "e.g. Launch the new website" : "What needs to happen?"}/>
                            </div>
                            <div className="task-edit-field">
                                <div className="task-edit-label">
                                    <Label htmlFor={`${creationFormId}-description`}>Description</Label><span>Optional</span>
                                </div>
                                <Textarea id={`${creationFormId}-description`} name="description" maxLength={2000}
                                          placeholder="Add useful context for the team" rows={3}/>
                            </div>
                            <TodoDateFields key={creating ? "todo-dates" : "task-dates"}/>
                            {!creating && <div className={addingTo?.chooseColumn ? "task-edit-metadata" : undefined}>
                                {addingTo?.chooseColumn && <div className="task-edit-field">
                                    <Label htmlFor={`${creationFormId}-column`}>Column</Label>
                                    <WorkshopSelect id={`${creationFormId}-column`} name="column" defaultValue={addingTo.columnId}>
                                        {columns.map(column => <option key={column.id} value={column.id}>{column.name}</option>)}
                                    </WorkshopSelect>
                                </div>}
                                <div className="task-edit-field">
                                    <div className="task-edit-label"><span className="task-create-assignees-label">Assignees</span><span>Optional</span></div>
                                    <WorkshopAssignees ids={draftAssignees} members={members} editable disabled={busy} subject="new task"
                                                       addLabel="Add assignee"
                                                       onAdd={id => setDraftAssignees(current => [...new Set([...current, id])])}
                                                       onRemove={id => setDraftAssignees(current => current.filter(value => value !== id))}/>
                                </div>
                            </div>}
                            {error && <WorkshopToast variant="error" onDismiss={() => setError("")}>{error}</WorkshopToast>}
                        </fieldset>
                        <footer className="task-edit-footer">
                            <Button variant="outline" type="button" disabled={busy} onClick={closeCreationDialog}>Cancel</Button>
                            <Button type="submit" disabled={boardWriteBusy}>
                                {busy && <LoaderCircle className="animate-spin"/>}
                                {busy ? "Saving…" : creating ? "Create To-Do & open board" : "Add task"}
                            </Button>
                        </footer>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    )
}
