import {lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode} from "react"
import {ChevronDown, Minus, MoveDiagonal2, Pin, PinOff} from "lucide-react"
import {Button} from "@/components/ui/button"
import {DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger} from "@/components/ui/dropdown-menu"
import {markdownChecklistKey} from "./markdown-checklists"
import {noteEmoji} from "./note-emojis"
import {noteStyle} from "./sticky-notes"
import {validToolDocument, type NotesDocument, type StickyNote} from "./tool-documents"
import {toolDocumentStorageKey, useGetToolDocumentQuery} from "./tool-documents-api"
import {useProjectToolUpdates} from "./use-project-tool-updates"
import {NotePinsContext} from "./workshop-note-pins-context"
import "./workshop-note-pins.css"

type Size = {width: number; height: number}
type PinPreferences = {ids: string[]; minimized: boolean; size: Size}
const NoteMarkdown = lazy(() => import("./note-markdown").then(module => ({default: module.NoteMarkdown})))
const defaultSize = {width: 360, height: 320}
const minimumSize = {width: 240, height: 160}
const emptyPreferences: PinPreferences = {ids: [], minimized: false, size: defaultSize}
const emptyNotes: readonly StickyNote[] = []

function readPreferences(key: string): PinPreferences {
    try {
        const value = JSON.parse(localStorage.getItem(key) ?? "null") as Partial<PinPreferences> | null
        if (!Array.isArray(value?.ids)) return emptyPreferences
        const ids = [...new Set(value.ids.filter(id => typeof id === "string" && id.length > 0 && id.length <= 100))]
        const size = value.size
        return {
            ids,
            minimized: value.minimized === true,
            size: size && Number.isFinite(size.width) && Number.isFinite(size.height)
                ? {width: Math.max(minimumSize.width, size.width), height: Math.max(minimumSize.height, size.height)} : defaultSize,
        }
    } catch {
        return emptyPreferences
    }
}

export function WorkshopNotePins({accountId, organizationId, projectId, persisted, aboveChat, children}: {
    accountId?: string; organizationId: string; projectId?: string; persisted: boolean; aboveChat: boolean; children: ReactNode
}) {
    const key = JSON.stringify([accountId ?? "current", organizationId, projectId])
    const storageKey = `devhub.pinned-notes:${key}`
    const [session, setSession] = useState(() => ({key, preferences: readPreferences(storageKey)}))
    const [board, setBoard] = useState<{key: string; notes: readonly StickyNote[] | null}>()
    if (session.key !== key) setSession({key, preferences: readPreferences(storageKey)})
    const preferences = session.key === key ? session.preferences : emptyPreferences
    const boardNotes = board?.key === key ? board.notes : null

    useEffect(() => {
        if (!projectId || session.key !== key) return
        try {localStorage.setItem(storageKey, JSON.stringify(session.preferences))} catch { /* Pins remain available in this session. */ }
    }, [key, projectId, session, storageKey])

    function change(update: (previous: PinPreferences) => PinPreferences) {
        setSession(previous => previous.key === key ? {...previous, preferences: update(previous.preferences)} : previous)
    }
    function select(id: string) {
        change(previous => ({...previous, ids: [id, ...previous.ids.filter(candidate => candidate !== id)], minimized: false}))
    }
    function unpin(id: string) {
        change(previous => previous.ids.includes(id) ? {...previous, ids: previous.ids.filter(candidate => candidate !== id)} : previous)
    }
    const publishNotes = useCallback((notes: readonly StickyNote[] | null) => {
        setBoard({key, notes})
    }, [key])

    return <NotePinsContext value={{ids: preferences.ids, pin: select, unpin, publishNotes}}>
        {children}
        {projectId && preferences.ids.length > 0 && <PinnedNotesPanel key={key} accountId={accountId} organizationId={organizationId}
            projectId={projectId} persisted={persisted} aboveChat={aboveChat} boardNotes={boardNotes ?? null}
            preferences={preferences} onSelect={select} onUnpin={unpin}
            onMinimize={minimized => change(previous => ({...previous, minimized}))}
            onResize={size => change(previous => ({...previous, size}))}/>}
    </NotePinsContext>
}

function PinnedNotesPanel({accountId, organizationId, projectId, persisted, boardNotes, preferences, aboveChat, onSelect, onUnpin, onMinimize, onResize}: {
    accountId?: string; organizationId: string; projectId: string; persisted: boolean; boardNotes: readonly StickyNote[] | null
    preferences: PinPreferences; aboveChat: boolean; onSelect: (id: string) => void; onUnpin: (id: string) => void
    onMinimize: (minimized: boolean) => void; onResize: (size: Size) => void
}) {
    const key = {organizationId, projectId, tool: "notes" as const}
    const query = useGetToolDocumentQuery(key, {skip: !persisted, refetchOnMountOrArgChange: true, refetchOnReconnect: true})
    useProjectToolUpdates(key, persisted && !boardNotes, revision => {
        if (revision === undefined || revision > (query.currentData?.revision ?? -1)) void query.refetch()
    })
    const localKey = toolDocumentStorageKey(key, accountId ?? "current")
    const localNotes = useMemo(() => {
        if (persisted || boardNotes) return []
        try {
            const document: unknown = JSON.parse(localStorage.getItem(localKey) ?? "null")?.document
            return validToolDocument("notes", document) ? (document as NotesDocument).notes : []
        } catch {
            return []
        }
    }, [boardNotes, localKey, persisted])
    const savedNotes = (query.currentData?.document as NotesDocument | null)?.notes
    const notes = boardNotes ?? (query.isError ? emptyNotes : savedNotes ?? localNotes)
    const notesById = useMemo(() => new Map(notes.map(note => [note.id, note])), [notes])
    const [activeId] = preferences.ids
    const note = notesById.get(activeId)
    const loading = persisted && !boardNotes && query.isLoading
    const title = note?.title ?? (loading ? "Loading note…" : "Note unavailable")
    const emoji = note && noteEmoji(note)
    const panel = useRef<HTMLElement>(null)
    const [dragSize, setDragSize] = useState<Size>()
    const drag = useRef<{pointerId: number; x: number; y: number; start: Size; next?: Size} | null>(null)
    const size = dragSize ?? preferences.size

    function resizeSize(start: Size, dx: number, dy: number) {
        const container = panel.current?.parentElement
        const maxHeight = Math.min(window.innerHeight * .7, (container?.clientHeight ?? window.innerHeight) - (aboveChat ? 104 : 36))
        return {
            width: Math.round(Math.min((container?.clientWidth ?? window.innerWidth) - 24, Math.max(minimumSize.width, start.width + dx))),
            height: Math.round(Math.min(maxHeight, Math.max(minimumSize.height, start.height + dy))),
        }
    }

    if (preferences.minimized) return <Button type="button" variant="outline" className="workshop-pinned-notes-minimized"
        data-above-chat={aboveChat || undefined} onClick={() => onMinimize(false)} aria-expanded={false}>
        <Pin aria-hidden="true"/>Pinned notes{preferences.ids.length > 1 && ` (${preferences.ids.length})`}
    </Button>

    return <aside ref={panel} className="workshop-pinned-notes" aria-label="Pinned notes" data-above-chat={aboveChat || undefined}
        style={{...noteStyle(note?.color ?? null), "--pinned-note-width": `${size.width}px`, "--pinned-note-height": `${size.height}px`} as CSSProperties}>
        <header className="workshop-pinned-note-header">
            <button type="button" className="workshop-pinned-note-resize" aria-label="Resize pinned note"
                aria-description="Drag the corner or use the arrow keys to resize"
                data-tooltip="Resize pinned note"
                onPointerDown={event => {
                    if (!event.isPrimary || event.button !== 0 || drag.current || !panel.current) return
                    const {width, height} = panel.current.getBoundingClientRect()
                    drag.current = {pointerId: event.pointerId, x: event.clientX, y: event.clientY, start: {width, height}}
                    event.currentTarget.setPointerCapture(event.pointerId)
                }}
                onPointerMove={event => {
                    const session = drag.current
                    if (session?.pointerId !== event.pointerId) return
                    session.next = resizeSize(session.start, session.x - event.clientX, session.y - event.clientY)
                    setDragSize(session.next)
                }}
                onLostPointerCapture={event => {
                    const session = drag.current
                    if (session?.pointerId !== event.pointerId) return
                    drag.current = null
                    if (session.next) onResize(session.next)
                    setDragSize(undefined)
                }}
                onKeyDown={event => {
                    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key) || !panel.current) return
                    event.preventDefault()
                    event.stopPropagation()
                    const {width, height} = panel.current.getBoundingClientRect()
                    const step = event.shiftKey ? 48 : 16
                    onResize(resizeSize({width, height}, event.key === "ArrowLeft" ? step : event.key === "ArrowRight" ? -step : 0,
                        event.key === "ArrowUp" ? step : event.key === "ArrowDown" ? -step : 0))
                }}><MoveDiagonal2 aria-hidden="true"/></button>
            {preferences.ids.length > 1 ? <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button type="button" variant="ghost" size="sm" className="workshop-pinned-note-title" aria-label={`Switch pinned note, current: ${title}`}>
                        <span>{emoji} {title}</span><ChevronDown aria-hidden="true"/>
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent side="top" className="w-auto max-w-72">
                    <DropdownMenuRadioGroup value={activeId} onValueChange={onSelect}>
                        {preferences.ids.map(id => <DropdownMenuRadioItem key={id} value={id}>
                            <span className="truncate">{notesById.get(id)?.title ?? "Note unavailable"}</span>
                        </DropdownMenuRadioItem>)}
                    </DropdownMenuRadioGroup>
                </DropdownMenuContent>
            </DropdownMenu> : <h2 className="workshop-pinned-note-title" title={title}>{emoji} {title}</h2>}
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Minimize pinned notes" data-tooltip="Minimize pinned notes"
                onClick={() => onMinimize(true)}><Minus aria-hidden="true"/></Button>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Unpin note" data-tooltip="Unpin note"
                onClick={() => onUnpin(activeId)}><PinOff aria-hidden="true"/></Button>
        </header>
        <div className="workshop-pinned-note-body" tabIndex={0} role="region" aria-label={title}>
            {note?.body ? <Suspense fallback={<p>Loading note…</p>}>
                <NoteMarkdown key={activeId} body={note.body} preserveLineBreaks
                    checklistKey={markdownChecklistKey(accountId, "note", organizationId, projectId, activeId)}/>
            </Suspense>
                : <p>{note ? "No details yet." : loading ? "Loading note…" : "This note couldn’t be loaded."}</p>}
            {!boardNotes && query.isError && <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>Retry</Button>}
        </div>
    </aside>
}
