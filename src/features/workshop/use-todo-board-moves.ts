import {useLayoutEffect, useRef, useState} from "react"
import {placeTodoTask, type Todo, useMoveTodoTaskMutation} from "./todo-api"

type Move = {taskId: string; status: string; position: number}
type MoveBatch = {
    revision: number
    draft: Todo
    moves: Move[]
    settled?: Promise<boolean>
}

export function useTodoBoardMoves(scope: {organizationId: string; projectId: string}, board: Todo | undefined, setError: (message: string) => void) {
    const [saveMove] = useMoveTodoTaskMutation({selectFromResult: () => ({})})
    const batches = useRef(new Map<string, MoveBatch>())
    const [drafts, setDrafts] = useState(() => new Map<string, Todo>())
    const visibleBoard = useRef(board?.id)
    useLayoutEffect(() => {visibleBoard.current = board?.id}, [board?.id])

    function showDraft(todoId: string, draft?: Todo) {
        setDrafts(current => {
            const next = new Map(current)
            if (draft) next.set(todoId, draft)
            else next.delete(todoId)
            return next
        })
    }

    async function saveBatch(todoId: string, batch: MoveBatch) {
        const key = {...scope, todoId}
        try {
            for (const move of batch.moves) {
                await saveMove({...key, ...move, boardRevision: batch.revision}).unwrap()
                // Each accepted positional change advances the server revision by one.
                batch.revision++
            }
            return true
        } catch (error) {
            if (visibleBoard.current === todoId) {
                setError(typeof error === "object" && error && "status" in error && error.status === 409
                    ? "The board changed before the move could be saved. Try again."
                    : "The task could not be moved. Please try again.")
            }
            return false
        } finally {
            batches.current.delete(todoId)
            showDraft(todoId)
        }
    }

    function queueMove(taskId: string, status: string, position?: number, dragRevision?: number) {
        if (!board) return
        const todoId = board.id
        const active = batches.current.get(todoId)
        const current = active?.draft ?? board
        if (dragRevision !== undefined && dragRevision !== current.boardRevision) {
            setError("The board changed while you were dragging. Try again.")
            return
        }
        const task = current.tasks.find(item => item.id === taskId)
        if (!task || !current.columns.some(column => column.id === status)) return
        const destination = current.tasks.filter(item => item.status === status)
        if (task.status === status && (position === undefined || destination.indexOf(task) === position)) return

        const move = {taskId, status, position: position ?? destination.length}
        const draft = placeTodoTask(current, task, status, move.position)
        setError("")
        showDraft(todoId, draft)
        if (active) {
            active.draft = draft
            active.moves.push(move)
        } else {
            const batch: MoveBatch = {revision: current.boardRevision, draft, moves: [move]}
            batches.current.set(todoId, batch)
            batch.settled = saveBatch(todoId, batch)
        }
    }

    const draft = board && drafts.get(board.id)
    return {
        displayedBoard: draft ?? board,
        movesPending: draft !== undefined,
        queueMove,
        waitForMoves: (todoId: string) => batches.current.get(todoId)?.settled,
    }
}
