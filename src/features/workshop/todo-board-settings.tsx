import {WorkshopToast} from "@/features/workshop/workshop-toast"
import {type FormEvent, useRef, useState} from "react"
import {GripVertical, Plus, Trash2} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Dialog, DialogContent, DialogHeader, DialogTitle} from "@/components/ui/dialog"
import {Input} from "@/components/ui/input"
import {moveListItem} from "./list-reorder"
import {type Todo, type TodoColumn, useConfigureTodoColumnsMutation} from "./todo-api"
import {useListReorder} from "./use-list-reorder"

export function TodoBoardSettings({todo, organizationId, movesPending, onClose}: {
    todo: Todo;
    organizationId: string;
    movesPending: boolean;
    onClose: () => void
}) {
    const [columns, setColumns] = useState<TodoColumn[]>(() => todo.columns.map(column => ({...column})))
    const addedColumnId = useRef<string | null>(null)
    const [revision] = useState(todo.boardRevision)
    const [error, setError] = useState("")
    const [reorderStatus, setReorderStatus] = useState("")
    const [save, {isLoading}] = useConfigureTodoColumnsMutation()
    const removedTasks = todo.tasks.filter(task => !columns.some(column => column.id === task.status)).length
    const canReorder = !isLoading && columns.length > 1
    const reorder = useListReorder<HTMLOListElement>((id, {targetId, direction}) => {
        if (!canReorder) return
        const source = columns.findIndex(column => column.id === id)
        const target = columns.findIndex(column => column.id === targetId)
        const next = moveListItem(columns, source, target, direction)
        if (!next) return
        setColumns(next)
        setReorderStatus(`${columns[source].name} moved to column ${next.indexOf(columns[source]) + 1}.`)
    })

    function addColumn() {
        const id = `col_${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`
        addedColumnId.current = id
        setColumns(current => [...current, {id, name: "New column"}])
    }

    async function submit(event: FormEvent) {
        event.preventDefault()
        if (isLoading || movesPending) return
        setError("")
        try {
            await save({
                organizationId,
                projectId: todo.projectId,
                todoId: todo.id,
                columns: columns.map(column => ({...column, name: column.name.trim()})),
                boardRevision: revision
            }).unwrap()
            onClose()
        } catch (failure) {
            setError(typeof failure === "object" && failure !== null && "status" in failure && failure.status === 409
                ? "This TODO changed while you were editing. Close this dialog and reopen it to use the latest board."
                : "The columns could not be saved. Please try again.")
        }
    }

    return <Dialog open onOpenChange={open => {
        if (!open && !isLoading) onClose()
    }}>
        <DialogContent className="workshop-modal sm:max-w-lg">
            <DialogHeader><DialogTitle>Customize board</DialogTitle></DialogHeader>
            <form onSubmit={submit} className="workshop-board-settings">
                <p className="sr-only" role="status">{reorderStatus}</p>
                <ol ref={reorder.list}>
                    {columns.map((column, index) => <li key={column.id} data-reorder-id={column.id} ref={element => {
                        if (element && column.id === addedColumnId.current) {
                            element.scrollIntoView({block: "nearest"})
                            addedColumnId.current = null
                        }
                    }}>
                        <Button type="button" variant="ghost" size="icon" aria-label={`Reorder ${column.name || `column ${index + 1}`}`}
                                data-tooltip="Drag to reorder or use the arrow keys" disabled={!canReorder}
                                {...reorder.handleProps(column.id, canReorder)}><GripVertical aria-hidden="true"/></Button>
                        <span className="workshop-column-position">{index + 1}</span>
                        <div><Input aria-label={`Column ${index + 1} name`} required maxLength={50} value={column.name}
                                    disabled={isLoading}
                                    onChange={event => setColumns(current => current.map(item => item.id === column.id ? {
                                        ...item,
                                        name: event.target.value
                                    } : item))}/>
                            {index === columns.length - 1 && <small>Complete · rightmost column</small>}
                        </div>
                        <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${column.name}`}
                                data-tooltip="Remove column" disabled={isLoading || columns.length === 1}
                                onClick={() => setColumns(current => current.filter(item => item.id !== column.id))}><Trash2/></Button>
                    </li>)}
                </ol>
                <Button type="button" variant="outline" disabled={isLoading} onClick={addColumn}>
                    <Plus/> Add column
                </Button>
                {removedTasks > 0 &&
                    <p className="text-sm text-muted-foreground">{removedTasks} task{removedTasks === 1 ? "" : "s"} in
                        removed columns will move to the nearest remaining column. No tasks will be deleted.</p>}
                {error && <WorkshopToast variant="error" onDismiss={() => setError("")}>{error}</WorkshopToast>}
                <div className="workshop-board-settings-actions"><Button type="button" variant="ghost"
                                                                         disabled={isLoading}
                                                                         onClick={onClose}>Cancel</Button><Button
                    type="submit"
                    disabled={isLoading || movesPending || columns.some(column => !column.name.trim())}>{isLoading ? "Saving…" : "Save columns"}</Button>
                </div>
            </form>
        </DialogContent>
    </Dialog>
}
