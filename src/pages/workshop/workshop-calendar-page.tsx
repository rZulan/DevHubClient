import {WorkshopSkeleton} from "@/features/workshop/workshop-skeleton"
import {WorkshopToast} from "@/features/workshop/workshop-toast"
import {WorkshopNoProject} from "@/features/workshop/workshop-empty-state"
import {useCallback, useMemo, useRef, useState, type ReactNode} from "react"
import {useNavigate, useOutletContext, useSearchParams} from "react-router-dom"
import {CalendarDays} from "lucide-react"
import {useAppSelector} from "@/app/hooks"
import {Button} from "@/components/ui/button"
import {hasWorkshopPermission} from "@/features/workshop/workshop-access"
import {useToolDocument} from "@/features/workshop/use-tool-document"
import {downloadFile} from "@/features/workshop/tool-documents"
import {useListDashboardTodosQuery, useListTodosQuery} from "@/features/workshop/todo-api"
import {useProjectToolUpdates} from "@/features/workshop/use-project-tool-updates"
import {ProjectCalendar, useCalendarPosition} from "@/features/workshop/project-calendar"
import {CalendarEventDialog} from "@/features/workshop/calendar-event-dialog"
import {useConnectionNodeLink} from "@/features/workshop/connections/use-connection-node-link"
import {useBuiltInConnectionQuery} from "@/features/workshop/connections/connections-api"
import {calendarItems, type CalendarEvent} from "@/features/workshop/calendar-document"
import {calendarScopeSearch, calendarView} from "@/features/workshop/calendar-view"
import {WorkshopViewSwitch} from "@/features/workshop/workshop-view-navigation-link"
import {createClientId} from "@/lib/create-client-id"
import type {WorkshopOutletContext} from "@/layouts/workshop-layout"

export function WorkshopCalendarPage() {
    const context = useOutletContext<WorkshopOutletContext>(), userId = useAppSelector(state => state.auth.user?.id) ?? "current"
    const [params, setParams] = useSearchParams()
    const position = useCalendarPosition()
    const personal = calendarView(params.get("view")) === "personal"
    const restoreScopeFocus = useRef(false)
    const focusScopeSwitch = useCallback((button: HTMLButtonElement | null) => {
        if (!button || !restoreScopeFocus.current) return
        restoreScopeFocus.current = false
        button.focus({preventScroll: true})
    }, [])
    const scopeSwitch = context.pageFullscreen && <WorkshopViewSwitch page="calendar" personal={personal}
        buttonRef={focusScopeSwitch} onToggle={() => {
            restoreScopeFocus.current = true
            setParams(calendarScopeSearch(params, userId, context.organization.id, personal ? "organization" : "personal"), {preventScrollReset: true})
        }}/>
    if (!personal && !context.project) return <WorkshopNoProject icon={CalendarDays}>{scopeSwitch}</WorkshopNoProject>
    return <CalendarContent key={`${userId}:${context.organization.id}:${personal ? "personal" : context.project?.id}`}
        personal={personal} position={position} scopeSwitch={scopeSwitch}/>
}
function CalendarContent({personal, position, scopeSwitch}: {
    personal: boolean; position: ReturnType<typeof useCalendarPosition>; scopeSwitch?: ReactNode
}) {
    const {organization, project, isPersistedOrganization} = useOutletContext<WorkshopOutletContext>(), navigate = useNavigate()
    const signedInUserId = useAppSelector(state => state.auth.user?.id)
    const userId = signedInUserId ?? "current"
    const scope = {organizationId: organization.id, projectId: project?.id ?? ""}
    const canWrite = personal ? !isPersistedOrganization || Boolean(signedInUserId) : hasWorkshopPermission(organization, userId, "Manage calendar")
    const documentKey = personal ? {organizationId: organization.id, projectId: "", personalCalendarUserId: userId} : scope
    const editor = useToolDocument({...documentKey, tool: "calendar"}, userId, canWrite, isPersistedOrganization)
    const showTodos = !personal && isPersistedOrganization && !!project && project.todoCalendarEnabled !== false
    const calendarRules = useBuiltInConnectionQuery({...scope, id: "todo-calendar"}, {skip: !showTodos, refetchOnFocus: true}).currentData?.rules
    const todos = useListTodosQuery(scope, {skip: !showTodos, refetchOnMountOrArgChange: true, refetchOnFocus: true, refetchOnReconnect: true})
    const projectIds = useMemo(() => organization.projects.map(candidate => candidate.id).sort(), [organization.projects])
    const showPersonalTodos = personal && isPersistedOrganization && Boolean(signedInUserId) && projectIds.length > 0
    const personalTodos = useListDashboardTodosQuery({organizationId: organization.id, projectIds}, {
        skip: !showPersonalTodos, refetchOnMountOrArgChange: true, refetchOnFocus: true, refetchOnReconnect: true,
    })
    const deadlines = personal ? personalTodos : todos
    const scheduledTodos = (personal ? showPersonalTodos : showTodos) ? deadlines.currentData : undefined
    const items = useMemo(() => calendarItems(editor.document, scheduledTodos ?? [], personal ? userId : undefined, calendarRules),
        [editor.document, scheduledTodos, personal, userId, calendarRules])
    useProjectToolUpdates({...scope, tool: "todo"}, showTodos || showPersonalTodos && !!project, () => {
        if (!deadlines.isUninitialized) void deadlines.refetch()
    })
    const [editing, setEditing] = useState<{event: CalendarEvent; existing: boolean} | null>(null)
    const [linkedDate, setLinkedDate] = useState<{date: string}>()
    useConnectionNodeLink(scope.projectId, ({kind, id}) => {
        if (personal || kind !== "calendar-entry") return false
        const event = editor.document.events.find(item => item.id === id)
        if (!event) return false
        setLinkedDate({date: event.startDate})
        setEditing({event, existing: true})
        return true
    })
    function newEvent(date: string) {
        if (!editor.canEdit || editor.document.events.length >= 2000) return
        setEditing({existing: false, event: {id: createClientId(), title: "", description: "", kind: "meeting", startDate: date, endDate: date, allDay: false, startTime: "09:00", endTime: "10:00"}})
    }
    function failure() {
        if (!editor.canEdit || !editing) return "Editing is unavailable. Close this dialog and try again."
        const current = editor.document.events.find(event => event.id === editing.event.id)
        if (editing.existing && JSON.stringify(current) !== JSON.stringify(editing.event)) return "This event changed in another session. Reopen it to edit the latest version."
        if (!editing.existing && (current || editor.document.events.length >= 2000)) return "This event could not be added. Close this dialog and try again."
        return ""
    }
    return <div className="calendar-workspace">
        {editor.error && <WorkshopToast variant="error"><span>{editor.error}</span>
            <Button size="sm" variant="outline" onClick={() => downloadFile(JSON.stringify(editor.document, null, 2), personal ? "personal-calendar-draft.json" : "calendar-draft.json", "application/json")}>Download draft</Button>
            {editor.status === "conflict" ? <Button size="sm" variant="outline" onClick={editor.reload}>Discard draft & reload</Button> : <Button size="sm" variant="outline" onClick={editor.retry}>Retry</Button>}
        </WorkshopToast>}
        {(showTodos || showPersonalTodos) && deadlines.isError && <WorkshopToast variant="error">To-do and task dates could not be loaded.<Button size="sm" variant="ghost" onClick={() => void deadlines.refetch()}>Retry</Button></WorkshopToast>}
        {editor.document.events.length >= 2000 && <WorkshopToast variant="warning">This calendar has reached its 2,000-event limit.</WorkshopToast>}
        {editor.initialLoading ? <WorkshopSkeleton layout="calendar" className="workspace-skeleton" label="Loading calendar…"/> : <ProjectCalendar key={editor.document.timeZone} personal={personal} items={items} timeZone={editor.document.timeZone} linkedDate={linkedDate} position={position} scopeSwitch={scopeSwitch} canEdit={editor.canEdit && editor.document.events.length < 2000} onAdd={newEvent} onOpen={item => {
            const itemProjectId = item.projectId ?? project?.id
            if (item.todoId && itemProjectId) {navigate({pathname: `/workshop/${organization.id}/todo`, search: new URLSearchParams({project: itemProjectId, todoProject: itemProjectId, todo: item.todoId, ...(item.taskId ? {task: item.taskId} : {})}).toString()}); return}
            const event = editor.document.events.find(event => event.id === item.id)
            if (event) setEditing({event, existing: true})
        }}/>}
        {editing && <CalendarEventDialog key={editing.event.id} {...editing} personal={personal} canEdit={editor.canEdit} timeZone={editor.document.timeZone} onClose={() => setEditing(null)} onSave={event => {
            const error = failure(); if (error) return error
            editor.setDocument(current => ({...current, events: editing.existing ? current.events.map(item => item.id === event.id ? event : item) : [...current.events, event]})); return ""
        }} onDelete={() => {const error = failure(); if (error) return error; editor.setDocument(current => ({...current, events: current.events.filter(event => event.id !== editing.event.id)})); return ""}}/>}
    </div>
}
