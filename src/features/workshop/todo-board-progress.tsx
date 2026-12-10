import type {CSSProperties} from "react"
import type {TodoColumn, TodoTask} from "./todo-api"
import "./todo-board-progress.css"

const formatShare = new Intl.NumberFormat(undefined, {style: "percent", maximumFractionDigits: 1})

function getColumnColor(index: number, columnCount: number) {
    if (index === columnCount - 1) return "var(--primary)"

    const accentStrength = 45 + 55 * index / (columnCount - 1)
    return `color-mix(in oklab, var(--primary) ${accentStrength}%, var(--muted))`
}

export function getTodoBoardProgress(tasks: readonly Pick<TodoTask, "status">[], columns: readonly TodoColumn[]) {
    const total = tasks.length
    const counts = new Map<string, number>()
    for (const {status} of tasks) counts.set(status, (counts.get(status) ?? 0) + 1)

    const segments = columns.map((column, index) => ({...column,
        count: counts.get(column.id) ?? 0,
        color: getColumnColor(index, columns.length),
    }))
    const completed = segments.at(-1)?.count ?? 0
    const percent = total ? Math.round(completed / total * 100) : 0
    return {total, segments, completed, percent}
}

type TodoBoardProgressProps = {progress: ReturnType<typeof getTodoBoardProgress>; busy?: boolean}

export function TodoBoardProgressSummary({progress, busy = false}: TodoBoardProgressProps) {
    const {total, segments, completed, percent} = progress
    return <span className="todo-board-progress-summary" role="progressbar" aria-label="Task board progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}
        aria-busy={busy} aria-valuetext={`${completed} of ${total} tasks complete (${percent}%). ${segments.map(segment => `${segment.name}: ${segment.count}`).join("; ")}`}>
        {completed} of {total} complete <strong>{percent}%</strong>
    </span>
}

export function TodoBoardProgress({progress, busy = false}: TodoBoardProgressProps) {
    const {segments, total} = progress
    let previousCount = 0
    return <div className="todo-board-progress-track" role="group" aria-label="Tasks by status" aria-busy={busy}>
        {segments.filter(segment => segment.count > 0).map(segment => {
            const share = segment.count / total
            const value = formatShare.format(share)
            const center = (previousCount + segment.count / 2) / total * 100
            previousCount += segment.count
            return <span key={segment.id} className="todo-board-progress-segment" role="img" tabIndex={0} aria-label={`${segment.name}: ${value}`}
                style={{width: `${share * 100}%`, "--todo-progress-color": segment.color, "--todo-progress-center": `${center}cqi`} as CSSProperties}>
                <span className="todo-board-progress-label" aria-hidden="true"><span>{segment.name}</span><strong>{value}</strong></span>
            </span>
        })}
    </div>
}
