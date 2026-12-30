import {type ReactNode, useId} from "react"
import {ArrowUpRight, BookOpen, CalendarDays, CircleAlert, Database, Layers3, ListTodo, Shapes, StickyNote} from "lucide-react"
import {Link} from "react-router-dom"

import {Progress} from "@/components/ui/progress"
import {bugStatuses} from "./bug-reports"
import {useListBugReportsQuery} from "./bug-reports-api"
import {calendarToday} from "./calendar-document"
import {connectionNodeLink} from "./connections/connections-model"
import {projectToolLabels, type ProjectToolId} from "./project-tools"
import {normalizeSdlcDocument} from "./sdlc-document"
import {isSdlcModel, iterativeReleasePhases, sdlcModels} from "./sdlc-models"
import {sdlcCompletion} from "./sdlc-work"
import {defaultTodoColumns, useTodoPagesInfiniteQuery} from "./todo-api"
import {getTodoBoardProgress} from "./todo-board-progress"
import {toolDocumentStorageKey, useGetToolDocumentQuery, type ToolKey} from "./tool-documents-api"
import type {DocumentTool, ToolDocumentMap} from "./tool-documents"
import {workshopQueryPending} from "./workshop-query-pending"
import type {WorkshopTask} from "./workshop-types"

type ProjectScope = Pick<ToolKey, "organizationId" | "projectId">
type PreviewContext = {scope: ProjectScope; userId: string; persisted: boolean}
type PreviewRow = {id: string; label: string; detail?: string}

const previewLimit = 3
const icons = {
    todo: ListTodo, sdlc: Layers3, calendar: CalendarDays, "bug-reports": CircleAlert,
    erd: Database, uml: Shapes, "project-wiki": BookOpen, notes: StickyNote,
}
const shortDate = new Intl.DateTimeFormat(undefined, {month: "short", day: "numeric", timeZone: "UTC"})

export function useProjectPreviewDocument<T extends DocumentTool>(
    {scope, persisted, userId}: PreviewContext, tool: T,
) {
    const key = {...scope, tool}
    const query = useGetToolDocumentQuery(key, {skip: !persisted, refetchOnMountOrArgChange: true})
    if (persisted) {
        return {
            document: (query.currentData?.document ?? null) as ToolDocumentMap[T] | null,
            pending: workshopQueryPending(query),
            failed: !query.currentData && query.isError,
        }
    }

    let document: ToolDocumentMap[T] | null = null
    try {
        const stored = localStorage.getItem(toolDocumentStorageKey(key, userId))
        if (stored) document = JSON.parse(stored)?.document ?? null
    } catch { /* Browser storage may be unavailable in a local preview. */ }
    return {document, pending: false, failed: false}
}

export function ProjectToolPreviews({localTasks, ...context}: PreviewContext & {localTasks: WorkshopTask[]}) {
    return (
        <div className="project-tool-groups">
            <ToolGroup title="Tracking">
                <TodoPreview {...context} localTasks={localTasks}/>
                <RoadmapPreview {...context}/>
                <CalendarPreview {...context}/>
                <IssuesPreview {...context}/>
            </ToolGroup>
            <div className="project-tool-group-pair">
                <ToolGroup title="Design"><ErdPreview {...context}/><UmlPreview {...context}/></ToolGroup>
                <ToolGroup title="Resources"><WikiPreview {...context}/><NotesPreview {...context}/></ToolGroup>
            </div>
        </div>
    )
}

function ToolGroup({title, children}: {title: string; children: ReactNode}) {
    const id = useId()
    return <section className="project-tool-group" aria-labelledby={id}>
        <h2 id={id}>{title}</h2>
        <div className="project-tool-grid">{children}</div>
    </section>
}

function ToolPreview({scope, tool, children, pending = false, failed = false}: {
    scope: ProjectScope; tool: ProjectToolId; children: ReactNode; pending?: boolean; failed?: boolean
}) {
    const TitleIcon = icons[tool]
    const title = projectToolLabels[tool]
    const headingId = useId()
    const kind = tool === "project-wiki" ? "wiki" : tool
    return <Link className="project-tool-card" to={connectionNodeLink(scope, {kind})} aria-labelledby={headingId}>
        <div className="project-tool-heading">
            <span className="project-tool-icon"><TitleIcon aria-hidden="true"/></span>
            <h3 id={headingId}>{title}</h3>
            <ArrowUpRight className="project-tool-arrow" aria-hidden="true"/>
        </div>
        <div className="project-tool-body" aria-busy={pending}>
            {pending ? <p className="project-tool-empty">Loading preview…</p>
                : failed ? <p className="project-tool-empty">Preview unavailable</p>
                    : children}
        </div>
    </Link>
}

function PreviewRows({rows, empty}: {rows: PreviewRow[]; empty?: string}) {
    if (!rows.length) return empty ? <p className="project-tool-empty">{empty}</p> : null
    return <ul className="project-tool-rows">{rows.slice(0, previewLimit).map(({id, label, detail}) => (
        <li key={id}><span>{label}</span>{detail && <small>{detail}</small>}</li>
    ))}</ul>
}

function countLabel(count: number, singular: string, plural = `${singular}s`) {
    return `${count.toLocaleString()} ${count === 1 ? singular : plural}`
}

function recent<T extends {updatedAt: string}>(items: T[]) {
    return [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, previewLimit)
}

function TodoPreview({scope, persisted, localTasks}: PreviewContext & {localTasks: WorkshopTask[]}) {
    const query = useTodoPagesInfiniteQuery({...scope, pageSize: previewLimit}, {skip: !persisted, refetchOnMountOrArgChange: true})
    const page = query.currentData?.pages[0]
    const boards = page?.items ?? []
    const progress = getTodoBoardProgress(localTasks, defaultTodoColumns)
    return <ToolPreview scope={scope} tool="todo" pending={workshopQueryPending(query)} failed={!page && query.isError}>
        {persisted ? <>
            {boards.length > 0 && <strong>{page?.hasMore ? "Recent boards" : countLabel(boards.length, "board")}</strong>}
            <PreviewRows empty="No To-Do boards yet" rows={boards.map(board => {
                const {completed, total} = getTodoBoardProgress(board.tasks, board.columns?.length ? board.columns : defaultTodoColumns)
                return {id: board.id, label: board.name, detail: `${completed}/${total} done`}
            })}/>
        </> : localTasks.length > 0 ? <>
            <strong>{`${progress.completed} of ${progress.total} tasks done`}</strong>
            <Progress value={progress.percent} aria-label="Task completion"/>
            <PreviewRows rows={localTasks.slice(0, previewLimit).map(task => ({id: task.id, label: task.title}))}/>
        </> : <p className="project-tool-empty">No To-Do boards yet</p>}
    </ToolPreview>
}

function RoadmapPreview(context: PreviewContext) {
    const {document, ...state} = useProjectPreviewDocument(context, "sdlc")
    const roadmap = document && isSdlcModel(document.model) ? normalizeSdlcDocument(document) : null
    const model = roadmap && sdlcModels[roadmap.model]
    const active = roadmap && (roadmap.release ?? roadmap)
    const phases = roadmap?.release ? iterativeReleasePhases : model?.phases
    const phase = active && phases?.[active.currentPhase]
    const progress = roadmap && active && sdlcCompletion(roadmap.model, active, Boolean(roadmap.release))
    return <ToolPreview scope={context.scope} tool="sdlc" {...state}>
        {model && active && progress ? <>
            <strong>{active.completed ? "Complete" : phase?.title ?? model.title}</strong>
            <p className="project-tool-detail">{model.title}{roadmap.release ? " · Release" : model.cycle ? ` · ${model.cycle} ${roadmap.cycle ?? 1}` : ""}</p>
            <Progress value={progress.percent} aria-label="Roadmap completion"/>
            <p className="project-tool-detail">{progress.done} of {progress.total} required phases complete</p>
        </> : <p className="project-tool-empty">Roadmap not initialized</p>}
    </ToolPreview>
}

function CalendarPreview(context: PreviewContext) {
    const {document, ...state} = useProjectPreviewDocument(context, "calendar")
    const today = calendarToday(document?.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone)
    const events = (document?.events ?? []).filter(event => event.endDate >= today)
        .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.startTime.localeCompare(b.startTime))
    return <ToolPreview scope={context.scope} tool="calendar" {...state}>
        {events.length > 0 && <strong>{countLabel(events.length, "upcoming event")}</strong>}
        <PreviewRows empty="No upcoming calendar events" rows={events.slice(0, previewLimit).map(event => (
            {id: event.id, label: event.title, detail: shortDate.format(new Date(`${event.startDate}T00:00:00Z`))}
        ))}/>
    </ToolPreview>
}

function IssuesPreview({scope, persisted}: PreviewContext) {
    const query = useListBugReportsQuery({...scope, page: 0, status: "", categoryId: "", search: "", archived: false, sort: "newest"},
        {skip: !persisted, refetchOnMountOrArgChange: true})
    const inbox = query.currentData
    const statuses = inbox?.workflow?.statuses ?? bugStatuses
    const issues = inbox?.items ?? []
    return <ToolPreview scope={scope} tool="bug-reports" pending={workshopQueryPending(query)} failed={!inbox && query.isError}>
        {inbox && inbox.total > 0 && <strong>{countLabel(inbox.openCount, "unresolved issue")}</strong>}
        <PreviewRows empty="No active issues" rows={issues.slice(0, previewLimit).map(issue => (
            {id: issue.id, label: issue.title.trim() || issue.reference, detail: statuses.find(status => status.id === issue.status)?.name}
        ))}/>
    </ToolPreview>
}

function ErdPreview(context: PreviewContext) {
    const {document, ...state} = useProjectPreviewDocument(context, "erd")
    const tables = document?.tables ?? []
    return <ToolPreview scope={context.scope} tool="erd" {...state}>
        {tables.length > 0 && <><strong>{countLabel(tables.length, "table")}</strong>
            <p className="project-tool-detail">{countLabel(document?.relationships?.length ?? 0, "relationship")}</p></>}
        <PreviewRows empty="No tables yet" rows={tables.slice(0, previewLimit).map(table => ({id: table.id, label: table.name}))}/>
    </ToolPreview>
}

function UmlPreview(context: PreviewContext) {
    const {document, ...state} = useProjectPreviewDocument(context, "uml")
    const diagrams = document?.diagrams ?? []
    return <ToolPreview scope={context.scope} tool="uml" {...state}>
        {diagrams.length > 0 && <strong>{countLabel(diagrams.length, "diagram")}</strong>}
        <PreviewRows empty="No diagrams yet" rows={recent(diagrams).map(diagram => ({id: diagram.id, label: diagram.name}))}/>
    </ToolPreview>
}

function WikiPreview(context: PreviewContext) {
    const {document, ...state} = useProjectPreviewDocument(context, "wiki")
    const pages = document?.pages ?? []
    return <ToolPreview scope={context.scope} tool="project-wiki" {...state}>
        {pages.length > 0 && <strong>{countLabel(pages.length, "page")}</strong>}
        <PreviewRows empty="No wiki pages yet" rows={recent(pages).map(page => ({id: page.id, label: page.title}))}/>
    </ToolPreview>
}

function NotesPreview(context: PreviewContext) {
    const {document, ...state} = useProjectPreviewDocument(context, "notes")
    const notes = document?.notes ?? []
    return <ToolPreview scope={context.scope} tool="notes" {...state}>
        {notes.length > 0 && <strong>{countLabel(notes.length, "note")}</strong>}
        <PreviewRows empty="No notes yet" rows={recent(notes).map(note => ({id: note.id, label: note.title}))}/>
    </ToolPreview>
}
