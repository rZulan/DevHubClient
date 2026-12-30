import {WorkshopSkeleton} from "@/features/workshop/workshop-skeleton"
import {WorkshopToast} from "@/features/workshop/workshop-toast"
import {WorkshopNoProject, WorkshopEmptyState} from "@/features/workshop/workshop-empty-state"
import {useEffect, useRef, useState, type FormEvent} from "react"
import {useBlocker, useOutletContext} from "react-router-dom"
import {Check, Download, Eye, LoaderCircle, Pencil, Plus, StickyNote as StickyNoteIcon, Trash2} from "lucide-react"
import {useAppSelector} from "@/app/hooks"
import {Button} from "@/components/ui/button"
import {Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle} from "@/components/ui/dialog"
import {ConnectionLightning} from "@/features/workshop/connections/connection-lightning"
import {useConnectionNodeLink} from "@/features/workshop/connections/use-connection-node-link"
import {Input} from "@/components/ui/input"
import {createClientId} from "@/lib/create-client-id"
import {hasWorkshopPermission} from "@/features/workshop/workshop-access"
import {useToolDocument} from "@/features/workshop/use-tool-document"
import {downloadFile, type StickyNote} from "@/features/workshop/tool-documents"
import {noteColors, noteStyle} from "@/features/workshop/sticky-notes"
import {NoteMarkdown} from "@/features/workshop/note-markdown"
import {markdownChecklistKey} from "@/features/workshop/markdown-checklists"
import {NoteBodyEditor} from "@/features/workshop/note-body-editor"
import {noteEmoji} from "@/features/workshop/note-emojis"
import {NoteEmojiPicker} from "@/features/workshop/note-emoji-picker"
import {NotePreview} from "@/features/workshop/note-preview"
import {useWorkshopNotePins} from "@/features/workshop/workshop-note-pins-context"
import {beginNoteHover, endNoteHover, claimNoteHover, clearNoteHovers, type NotePeel} from "@/features/workshop/note-preview-peel"
import type {WorkshopOutletContext} from "@/layouts/workshop-layout"

export function WorkshopNotesPage() {
    const {organization, project} = useOutletContext<WorkshopOutletContext>()
    const userId = useAppSelector(state => state.auth.user?.id) ?? "current"
    if (!project) return <WorkshopNoProject icon={StickyNoteIcon}/>
    return <NotesBoard key={`${userId}:${organization.id}:${project.id}`}/>
}

function NotesBoard() {
    const {organization, project, isPersistedOrganization} = useOutletContext<WorkshopOutletContext>()
    const accountId = useAppSelector(state => state.auth.user?.id)
    const userId = accountId ?? "current"
    const checklistKey = (noteId: string) => markdownChecklistKey(accountId, "note", organization.id, project!.id, noteId)
    const canWrite = hasWorkshopPermission(organization, userId, "Manage notes")
    const editor = useToolDocument({organizationId: organization.id, projectId: project!.id, tool: "notes"}, userId, canWrite, isPersistedOrganization)
    const {document, setDocument, canEdit, status, error} = editor
    const pins = useWorkshopNotePins()
    const publishNotes = pins?.publishNotes
    const [draft, setDraft] = useState<StickyNote | null>(null)
    const [deleting, setDeleting] = useState<StickyNote | null>(null)
    const [creating, setCreating] = useState(false)
    const [mode, setMode] = useState<"write" | "preview" | "read">("read")
    const [confirmClose, setConfirmClose] = useState(false)
    const originalNote = useRef<StickyNote | null>(null)
    const editorFocus = useRef<HTMLElement | null>(null)
    const previewSource = useRef<HTMLElement | null>(null)
    const previewPeel = useRef<NotePeel | null>(null)
    const [animatePreview, setAnimatePreview] = useState(false)
    const original = originalNote.current
    const hasUnsavedEdits = mode !== "read" && !!draft && !!original && (draft.title !== original.title ||
        draft.body !== original.body || draft.color !== original.color || noteEmoji(draft) !== noteEmoji(original))
    const blocker = useBlocker(hasUnsavedEdits)
    useEffect(() => {
        publishNotes?.(status === "loading" || status === "load-error" ? null : document.notes)
    }, [document.notes, publishNotes, status])
    useEffect(() => () => publishNotes?.(null), [publishNotes])
    useEffect(() => () => {clearNoteHovers(); previewPeel.current?.remove(); if (previewSource.current) delete previewSource.current.dataset.noteHoverActive}, [])
    useEffect(() => {
        if (!hasUnsavedEdits) return
        const leaving = (event: BeforeUnloadEvent) => event.preventDefault()
        window.addEventListener("beforeunload", leaving)
        return () => window.removeEventListener("beforeunload", leaving)
    }, [hasUnsavedEdits])
    const atLimit = document.notes.length >= 1000
    const statusText = status === "loading" ? "Loading notes…" : status === "load-error" ? "Could not load notes" : !canWrite ? "View only" : status === "saved" ? isPersistedOrganization ? "All changes saved" : "Saved in this browser" : status === "saving" ? "Saving…" : status === "unsaved" ? "Unsaved changes" : status === "conflict" ? "Save conflict" : "Save failed"

    function createNote() {
        clearNoteHovers()
        setAnimatePreview(false)
        previewSource.current = null
        setCreating(true)
        setMode("write")
        const note = {id: createClientId(), title: "", body: "", color: null, updatedAt: new Date().toISOString()}
        originalNote.current = note
        setDraft(note)
    }

    function closeEditor() {
        if (hasUnsavedEdits) setConfirmClose(true)
        else setDraft(null)
    }

    function keepEditing() {
        setConfirmClose(false)
        if (blocker.state === "blocked") blocker.reset()
    }

    function discardChanges() {
        setConfirmClose(false)
        setDraft(null)
        if (blocker.state === "blocked") blocker.proceed()
    }

    function openNote(note: StickyNote, source: HTMLElement | null) {
        previewSource.current = source
        previewPeel.current = source ? claimNoteHover(source) ?? null : null
        setAnimatePreview(true)
        originalNote.current = note
        setCreating(false); setMode("read"); setDraft({...note})
    }
    useConnectionNodeLink(project!.id, ({kind, id}) => {
        if (kind !== "sticky-note") return false
        const note = document.notes.find(candidate => candidate.id === id)
        if (!note) return false
        openNote(note, null)
        return true
    })
    function saveNote(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (!canEdit || !draft || !draft.title.trim()) return
        const note = {...draft, title: draft.title.trim(), updatedAt: new Date().toISOString()}
        const exists = document.notes.some(item => item.id === note.id)
        if (!exists && atLimit) return
        setAnimatePreview(false)
        setDocument(current => ({notes: exists ? current.notes.map(item => item.id === note.id ? note : item) : [...current.notes, note]}))
        originalNote.current = note
        setDraft(note)
        setCreating(false)
        setMode("read")
    }
    function deleteNote() {
        if (!canEdit || !deleting) return
        setDocument(current => ({notes: current.notes.filter(note => note.id !== deleting.id)}))
        pins?.unpin(deleting.id)
        setDeleting(null)
        setDraft(null)
    }

    function togglePin(id: string) {
        if (!pins) return
        if (pins.ids.includes(id)) pins.unpin(id)
        else {
            pins.pin(id)
            setDraft(null)
        }
    }

    return <div className="workshop-page workshop-standard-page workshop-notes-page">
        <section className="workshop-page-heading compact">
            <div><h2>Notes</h2>{!editor.initialLoading && <p className="notes-board-status"><span>{document.notes.length} {document.notes.length === 1 ? "note" : "notes"}</span><span aria-hidden="true">·</span><span role="status">{status === "saving" && <LoaderCircle className="animate-spin"/>}{statusText}</span></p>}</div>
            {canWrite && <Button disabled={!canEdit || atLimit} onClick={createNote}><Plus/>Create note</Button>}
        </section>
        {error && <WorkshopToast variant="error"><p>{error}</p><div>
            {(status === "conflict" || status === "error") && <Button size="sm" variant="outline" onClick={() => downloadFile(JSON.stringify(document, null, 2), "notes-backup.json", "application/json")}><Download/>Download notes backup</Button>}
            {status === "conflict" ? <Button size="sm" variant="outline" onClick={editor.reload}>Discard changes and reload</Button> : <Button size="sm" variant="outline" onClick={editor.retry}>Retry</Button>}
        </div></WorkshopToast>}
        {atLimit && <p className="notes-board-limit">This board has reached 1,000 notes. Delete a note to make room for a new one.</p>}
        {editor.initialLoading ? <WorkshopSkeleton layout="cards" label="Loading notes…"/>
            : status !== "load-error" && (document.notes.length ? <div className="workshop-notes-grid">
                {[...document.notes].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)).map(note => <article key={note.id} className="workshop-sticky-note connection-node-anchor" style={noteStyle(note.color)}
                    onPointerEnter={event => {if (event.pointerType === "mouse") beginNoteHover(event.currentTarget)}} onPointerLeave={event => endNoteHover(event.currentTarget)}>
                    <button type="button" className="sticky-note-open" onClick={event => openNote(note, event.currentTarget.closest("article"))} aria-label={`Open note: ${note.title}`}/>
                    <span className="sticky-note-heading">
                        {noteEmoji(note) && <span className="note-emoji" aria-hidden="true">{noteEmoji(note)}</span>}
                        <strong>{note.title}</strong>
                        <ConnectionLightning className="pointer-events-auto relative z-10" node={{kind: "sticky-note", id: note.id, label: note.title}}/>
                        {canWrite && <button type="button" className="sticky-note-delete" disabled={!canEdit} aria-label={`Delete note: ${note.title}`} data-tooltip="Delete note" onClick={event => {event.stopPropagation(); setDeleting(note)}}>
                            <Trash2 aria-hidden="true"/>
                        </button>}
                    </span>
                    <div className={`sticky-note-body ${note.body ? "" : "empty"}`}>{note.body ? <NoteMarkdown body={note.body} checklistKey={checklistKey(note.id)} compact preserveLineBreaks/> : "No details yet."}</div>
                    <span className="sticky-note-footer"><time dateTime={note.updatedAt}>{new Date(note.updatedAt).toLocaleDateString(undefined, {month: "short", day: "numeric", year: "numeric"})}</time></span>
                </article>)}
            </div> : <WorkshopEmptyState icon={StickyNoteIcon} title="No notes yet" description={canWrite ? "Create a note to capture ideas, reminders, and meeting takeaways." : "Notes shared by your team will appear here."} action={canWrite && <Button disabled={!canEdit} onClick={createNote}><Plus/>Create note</Button>}/>)}

        {draft && mode === "read" && <NotePreview note={draft} checklistKey={checklistKey(draft.id)} source={previewSource.current}
            initialPeel={previewPeel.current} canEdit={canEdit} animateOpening={animatePreview} onEdit={canWrite ? () => setMode("write") : undefined}
            onClose={() => setDraft(null)} pinned={pins?.ids.includes(draft.id)} onTogglePin={pins ? () => togglePin(draft.id) : undefined}/>}
        <Dialog open={!!draft && mode !== "read"} onOpenChange={open => {if (!open) closeEditor()}}>
            <DialogContent className="notes-editor-dialog w-[calc(100%-2rem)] sm:max-w-xl lg:max-w-5xl" overlayClassName="notes-modal-overlay" aria-describedby={undefined}>
                <DialogHeader><DialogTitle>{creating ? "Create note" : "Edit note"}</DialogTitle></DialogHeader>
                {draft && mode !== "read" && <form onSubmit={saveNote}>
                    <div className="notes-editor-mode" role="group" aria-label="Note editor mode">
                        <Button type="button" size="sm" variant={mode === "write" ? "secondary" : "ghost"} aria-pressed={mode === "write"} onClick={() => setMode("write")}><Pencil/>Write</Button>
                        <Button type="button" size="sm" variant={mode === "preview" ? "secondary" : "ghost"} aria-pressed={mode === "preview"} onClick={() => setMode("preview")}><Eye/>Preview</Button>
                    </div>
                    <div className="notes-editor-paper" style={noteStyle(draft.color)}>
                        {mode === "write" ? <>
                            <div className="notes-editor-title">
                                <NoteEmojiPicker value={noteEmoji(draft)} disabled={!canEdit} onChange={emoji => setDraft({...draft, emoji})}/>
                                <label htmlFor="sticky-note-title" className="sr-only">Note title</label><Input id="sticky-note-title" autoFocus required readOnly={!canEdit} maxLength={150} placeholder="Give your note a title" value={draft.title} onChange={event => setDraft({...draft, title: event.target.value})}/>
                            </div>
                            <NoteBodyEditor body={draft.body} readOnly={!canEdit} onChange={body => setDraft({...draft, body})}/>
                        </> : <div className="notes-editor-preview" role="region" aria-label="Markdown preview"><h3>{noteEmoji(draft) && <span className="note-emoji" aria-hidden="true">{noteEmoji(draft)}</span>}{draft.title || "Untitled note"}</h3>{draft.body ? <NoteMarkdown body={draft.body} checklistKey={checklistKey(draft.id)} preserveLineBreaks/> : <p className="notes-reader-empty">Your formatted note will appear here.</p>}</div>}
                    </div>
                    {canWrite && <fieldset className="note-color-picker" disabled={!canEdit}><legend>Note color</legend><div>
                        <button type="button" className="note-no-color" aria-label="No color" aria-pressed={draft.color === null}
                            onClick={() => setDraft({...draft, color: null})}>
                            {draft.color === null && <Check aria-hidden="true"/>}
                        </button>
                        {noteColors.map(({name, color}) => {
                            const selected = draft.color?.toLowerCase() === color
                            return <button type="button" key={color} style={noteStyle(color)} aria-label={`${name} note color`} aria-pressed={selected} data-tooltip={name} onClick={() => setDraft({...draft, color})}>{selected && <Check/>}</button>
                        })}
                        <label className="note-custom-color"><span className="note-custom-color-swatch" style={noteStyle(draft.color ?? noteColors[0].color)}><input type="color" aria-label="Custom note color" value={draft.color ?? noteColors[0].color} onInput={event => setDraft({...draft, color: event.currentTarget.value})}/></span><span>Custom</span></label>
                    </div></fieldset>}
                    {canWrite && !canEdit && <p className="notes-editor-blocked">{status === "conflict" ? "Resolve the save conflict before editing this note. Your edits are still in the editor." : "Editing is temporarily unavailable."}</p>}
                    <DialogFooter className="notes-editor-footer">
                        {!creating && canWrite && <Button type="button" variant="ghost" className="notes-delete-button" disabled={!canEdit} onClick={() => setDeleting(draft)}><Trash2/>Delete</Button>}
                        <Button type="button" variant="outline" onClick={closeEditor}>{canWrite ? "Cancel" : "Close"}</Button>
                        {canWrite && <Button type="submit" disabled={!canEdit || !draft.title.trim() || atLimit && !document.notes.some(note => note.id === draft.id)}>{creating ? "Create note" : "Save note"}</Button>}
                    </DialogFooter>
                </form>}
            </DialogContent>
        </Dialog>
        <Dialog open={confirmClose || blocker.state === "blocked"} onOpenChange={open => {if (!open) keepEditing()}}>
            <DialogContent role="alertdialog" showCloseButton={false} onOpenAutoFocus={() => {
                editorFocus.current = window.document.activeElement instanceof HTMLElement ? window.document.activeElement : null
            }} onCloseAutoFocus={() => {
                if (editorFocus.current?.isConnected) editorFocus.current.focus()
            }}>
                <DialogHeader>
                    <DialogTitle>Discard unsaved changes?</DialogTitle>
                    <DialogDescription>Your edits will be lost if you leave the note editor.</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                    <Button type="button" variant="outline" onClick={keepEditing}>Keep editing</Button>
                    <Button type="button" variant="destructive" onClick={discardChanges}>Discard changes</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
        <Dialog open={!!deleting} onOpenChange={open => {if (!open) setDeleting(null)}}>
            <DialogContent className="gap-5 [--dialog-inset:1.25rem]">
                <div className="flex items-start gap-3 pe-6">
                    <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-lg bg-destructive/10 text-destructive">
                        <Trash2 className="size-4"/>
                    </span>
                    <DialogHeader className="min-w-0 gap-1.5">
                        <DialogTitle className="leading-snug font-semibold">Delete this note?</DialogTitle>
                        <DialogDescription className="leading-relaxed wrap-anywhere">“{deleting?.title}” will be removed from this project.</DialogDescription>
                    </DialogHeader>
                </div>
                <DialogFooter className="flex-row flex-wrap justify-end">
                    <Button className="cursor-pointer" type="button" variant="outline" onClick={() => setDeleting(null)}>Keep note</Button>
                    <Button className="cursor-pointer" type="button" variant="destructive" disabled={!canEdit} onClick={deleteNote}>Delete note</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    </div>
}
