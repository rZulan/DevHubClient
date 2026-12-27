import {todoTaskAssignedTo} from "./todo-assignment.ts"
import type {ConnectionCondition, ConnectionRule} from "./connections/connections-api"

export const calendarEventKinds = ["meeting", "milestone", "event"] as const
export type CalendarEventKind = typeof calendarEventKinds[number]
export type CalendarEvent = {id: string; title: string; description: string; kind: CalendarEventKind; startDate: string; endDate: string; allDay: boolean; startTime: string; endTime: string}
export type CalendarDocument = {timeZone: string; events: CalendarEvent[]}
export type TodoCalendarDateAction = "range" | "start" | "target" | "hidden"
export type TodoCalendarDateTrigger = "start" | "target" | "either"
export type TodoCalendarRules = {boardDates: TodoCalendarDateAction; taskDates: TodoCalendarDateAction; boardTrigger: TodoCalendarDateTrigger; taskTrigger: TodoCalendarDateTrigger}
const defaultTodoCalendarRules: TodoCalendarRules = {boardDates: "range", taskDates: "range", boardTrigger: "target", taskTrigger: "target"}
export type CalendarItem = Omit<CalendarEvent, "kind"> & {kind: CalendarEventKind | "todo" | "task"; projectId?: string; todoId?: string; taskId?: string; parentTitle?: string; completed?: boolean}
export const calendarKindLabels = {meeting: "Meeting", milestone: "Milestone", event: "Event", todo: "TODO", task: "Task"} as const
export function calendarToday(timeZone: string, now = new Date()) {
    const parts = new Intl.DateTimeFormat("en", {timeZone, year: "numeric", month: "2-digit", day: "2-digit"}).formatToParts(now)
    return ["year", "month", "day"].map(key => parts.find(part => part.type === key)!.value).join("-")
}
export function calendarDate(value: Date) {return `${String(value.getFullYear()).padStart(4, "0")}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`}
export function validCalendarDate(value: unknown): value is string {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false
    const date = new Date(`${value}T12:00:00`)
    return Number.isFinite(date.getTime()) && calendarDate(date) === value
}
export function shiftCalendarDate(value: string, days: number) {const date = new Date(`${value}T12:00:00`); date.setDate(date.getDate() + days); return calendarDate(date)}
export function shiftCalendarMonth(value: string, months: number) {
    const date = new Date(`${value}T12:00:00`), day = date.getDate()
    date.setDate(1); date.setMonth(date.getMonth() + months)
    const last = new Date(date.getTime()); last.setMonth(last.getMonth() + 1); last.setDate(0)
    date.setDate(Math.min(day, last.getDate())); return calendarDate(date)
}
export function calendarMonthDays(value: string) {
    const first = `${value.slice(0, 7)}-01`, date = new Date(`${first}T12:00:00`)
    const start = shiftCalendarDate(first, -(date.getDay() + 6) % 7)
    return Array.from({length: 42}, (_, index) => shiftCalendarDate(start, index))
}
export function calendarEventError(event: CalendarEvent) {
    if (!event.title.trim() || event.title.length > 150) return "Enter an event title of up to 150 characters."
    if (!validCalendarDate(event.startDate) || !validCalendarDate(event.endDate) || event.endDate < event.startDate) return "Choose a valid date range. The end date cannot be before the start."
    if (!event.allDay && (!/^([01]\d|2[0-3]):[0-5]\d$/.test(event.startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(event.endTime) || event.startDate === event.endDate && event.endTime <= event.startTime)) return "Choose valid start and end times. The event must end after it starts."
    return ""
}
export function validCalendarDocument(value: unknown): value is CalendarDocument {
    if (!value || typeof value !== "object") return false
    const doc = value as CalendarDocument
    try {if (typeof doc.timeZone !== "string" || doc.timeZone.length > 100 || doc.timeZone !== "UTC" && !doc.timeZone.includes("/")) return false; new Intl.DateTimeFormat("en", {timeZone: doc.timeZone}).format()} catch {return false}
    const ids = new Set<string>()
    return Array.isArray(doc.events) && doc.events.length <= 2000 && doc.events.every(event => {
        if (!event || typeof event !== "object" || typeof event.id !== "string" || !event.id.trim() || event.id.length > 100 || ids.has(event.id)) return false
        ids.add(event.id)
        return typeof event.title === "string" && typeof event.description === "string" && event.description.length <= 5000 && calendarEventKinds.includes(event.kind) && typeof event.allDay === "boolean" && typeof event.startTime === "string" && typeof event.endTime === "string" && (event.allDay ? event.startTime === "" && event.endTime === "" : true) && !calendarEventError(event)
    })
}
type CalendarTodo = {
    id: string; projectId?: string; name: string; description: string; startDate?: string | null; targetDate: string | null
    columns: {id: string}[]
    tasks: {id?: string; title?: string; description?: string; status: string; startDate?: string | null; targetDate?: string | null; assigneeId?: string | null; assigneeIds?: string[]}[]
}

function todoCalendarRange(source: {startDate?: string | null; targetDate?: string | null}, trigger: TodoCalendarDateTrigger, action: TodoCalendarDateAction) {
    if (action === "hidden") return null
    const start = validCalendarDate(source.startDate) ? source.startDate : undefined
    const target = validCalendarDate(source.targetDate) ? source.targetDate : undefined
    if (!(trigger === "start" ? start : trigger === "target" ? target : start || target)) return null
    const rangeStart = start && (!target || start <= target) ? start : target
    const first = action === "start" ? start : action === "target" ? target : rangeStart
    return first ? {startDate: first, endDate: action === "range" ? target ?? first : first, allDay: true, startTime: "", endTime: ""} : null
}

type CalendarWork = {kind: "todo-board" | "todo-task"; title: string; completed: boolean; assigned?: boolean}
function calendarCondition(condition: ConnectionCondition, work: CalendarWork) {
    switch (condition.kind) {
        case "open": return !work.completed
        case "complete": return work.completed
        case "assigned": return work.assigned === true
        case "unassigned": return work.assigned === false
        case "name-contains": return work.title.toLowerCase().includes(condition.arguments.text.trim().toLowerCase())
        default: return false
    }
}

function linkedCalendarDates(source: {startDate?: string | null; targetDate?: string | null}, work: CalendarWork,
    rules: TodoCalendarRules | ConnectionRule[]) {
    if (!Array.isArray(rules)) return work.kind === "todo-board" ? todoCalendarRange(source, rules.boardTrigger, rules.boardDates)
        : todoCalendarRange(source, rules.taskTrigger, rules.taskDates)

    let dates: ReturnType<typeof todoCalendarRange> = null
    for (const rule of rules) {
        if (!rule.enabled || rule.source.kind !== work.kind || !["start", "target", "either"].includes(rule.event) ||
            !todoCalendarRange(source, rule.event as TodoCalendarDateTrigger, "range")) continue
        if (rule.conditions.length && !(rule.matchAny ? rule.conditions.some(condition => calendarCondition(condition, work))
            : rule.conditions.every(condition => calendarCondition(condition, work)))) continue
        for (const action of rule.actions) {
            if (action.kind === "hide-from-calendar") dates = null
            else if (action.kind === "show-on-calendar") dates = todoCalendarRange(source, rule.event as TodoCalendarDateTrigger,
                action.arguments.dates as TodoCalendarDateAction)
        }
    }
    return dates
}

export function calendarItems(document: CalendarDocument, todos: readonly CalendarTodo[], assignedUserId?: string,
    rules: TodoCalendarRules | ConnectionRule[] = defaultTodoCalendarRules): CalendarItem[] {
    const scheduled: CalendarItem[] = []
    for (const todo of todos) {
        const tasks = assignedUserId ? todo.tasks.filter(task => todoTaskAssignedTo(task, assignedUserId)) : todo.tasks
        if (assignedUserId && !tasks.length) continue
        const done = todo.columns?.at(-1)?.id ?? "done"
        const completed = todo.tasks.length > 0 && todo.tasks.every(task => task.status === done)
        const boardDates = linkedCalendarDates(todo, {kind: "todo-board", title: todo.name, completed}, rules)
        if (boardDates) scheduled.push({id: `todo:${todo.id}`, projectId: todo.projectId, todoId: todo.id, title: todo.name, description: todo.description, kind: "todo", ...boardDates, completed})
        for (const task of tasks) {
            const taskDates = task.id && linkedCalendarDates(task, {kind: "todo-task", title: task.title ?? "Task", completed: task.status === done,
                assigned: Boolean(task.assigneeId || task.assigneeIds?.length)}, rules)
            if (taskDates) scheduled.push({id: `task:${task.id}`, projectId: todo.projectId, todoId: todo.id, taskId: task.id, parentTitle: todo.name, title: task.title ?? "Task", description: task.description ?? "", kind: "task", ...taskDates, completed: task.status === done})
        }
    }
    return [...document.events, ...scheduled]
        .sort((a, b) => a.startDate.localeCompare(b.startDate) || Number(b.allDay) - Number(a.allDay) || a.startTime.localeCompare(b.startTime) || a.title.localeCompare(b.title))
}
export function calendarItemsOnDay(items: readonly CalendarItem[], date: string) {return items.filter(item => item.startDate <= date && item.endDate >= date)}

export type CalendarWeekSegment = {item: CalendarItem; first: number; last: number; lane: number; continuesBefore: boolean; continuesAfter: boolean}
export function calendarWeekVisibleLanes(segments: readonly CalendarWeekSegment[], limit: number) {
    // Keep every part of a multi-day range visible, including short clipped ends.
    return segments.reduce((lanes, segment) => segment.item.startDate !== segment.item.endDate ? Math.max(lanes, segment.lane + 1) : lanes, limit)
}
export function calendarWeekSegments(items: readonly CalendarItem[], weekStart: string): CalendarWeekSegment[] {
    const days = Array.from({length: 7}, (_, index) => shiftCalendarDate(weekStart, index)), end = days[6]
    const clipped = items.filter(item => item.startDate <= end && item.endDate >= weekStart).map(item => ({item, first: Math.max(0, days.findIndex(day => day >= item.startDate)), last: item.endDate >= end ? 6 : days.indexOf(item.endDate), continuesBefore: item.startDate < weekStart, continuesAfter: item.endDate > end}))
        .sort((a, b) => a.first - b.first || a.item.startDate.localeCompare(b.item.startDate) || b.last - a.last || a.item.id.localeCompare(b.item.id))
    const occupied: number[] = []
    return clipped.map(segment => {
        let lane = occupied.findIndex(last => last < segment.first)
        if (lane < 0) lane = occupied.length
        occupied[lane] = segment.last
        return {...segment, lane}
    })
}
