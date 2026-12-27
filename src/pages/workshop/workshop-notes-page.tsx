import {WorkshopSkeleton} from "@/features/workshop/workshop-skeleton"
import {WorkshopToast} from "@/features/workshop/workshop-toast"
import {WorkshopNoProject, WorkshopEmptyState} from "@/features/workshop/workshop-empty-state"
import {useEffect, useRef, useState, type FormEvent} from "react"
import {useOutletContext} from "react-router-dom"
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
import {useNoteDrafts} from "@/features/workshop/use-note-drafts"
import {noteDraftKey, type NoteDraft} from "@/features/workshop/note-drafts"
import {noteEmoji} from "@/features/workshop/note-emojis"
import {NoteEmojiPicker} from "@/features/workshop/note-emoji-picker"
import {NotePreview} from "@/features/workshop/note-preview"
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
    const recovery = useNoteDrafts(noteDraftKey(userId, organization.id, project!.id), document.notes, status === "saved")
    const [draft, setDraft] = useState<StickyNote | null>(() => canWrite ? recovery.drafts[0]?.note ?? null : null)
    const [deleting, setDeleting] = useState<StickyNote | null>(null)
    const [creating, setCreating] = useState(() => canWrite && (recovery.drafts[0]?.creating ?? false))
    const [mode, setMode] = useState<"write" | "preview" | "read">(() => canWrite && recovery.drafts.length ? "write" : "read")
    const previewSource = useRef<HTMLElement | null>(null)
    const previewPeel = useRef<NotePeel | null>(null)
    const [animatePreview, setAnimatePreview] = useState(false)
    const resumableDrafts = recovery.drafts.filter(saved => saved.note.id !== draft?.id)
    useEffect(() => () => {clearNoteHovers(); previewPeel.current?.remove(); if (previewSource.current) delete previewSource.current.dataset.noteHoverActive}, [])
    const atLimit = document.notes.length >= 1000
    const statusText = status === "loading" ? "Loading notes…" : status === "load-error" ? "Could not load notes" : !canWrite ? "View only" : status === "saved" ? isPersistedOrganization ? "All changes saved" : "Saved in this browser" : status === "saving" ? "Saving…" : status === "unsaved" ? "Unsaved changes" : status === "conflict" ? "Save conflict" : "Save failed"

    function createNote() {
        clearNoteHovers()
        setAnimatePreview(false)
        previewSource.current = null
        setCreating(true)
        setMode("write")
        setDraft({id: createClientId(), title: "", body: "", color: null, updatedAt: new Date().toISOString()})
    }
    function updateDraft(note: StickyNote) {
        setDraft(note)
        recovery.keep(note, creating)
    }
    function resumeDraft(saved: NoteDraft) {
        clearNoteHovers()
        setAnimatePreview(false)
        previewSource.current = null
        setDraft({...saved.note})
        setCreating(saved.creating && !document.notes.some(note => note.id === saved.note.id))
        setMode("write")
    }
    function openNote(note: StickyNote, source: HTMLElement | null) {
        const saved = recovery.drafts.find(item => item.note.id === note.id)
        if (canWrite && saved) {clearNoteHovers(); resumeDraft(saved); return}
        previewSource.current = source
        previewPeel.current = source ? claimNoteHover(source) ?? null : null
        setAnimatePreview(true)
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
        setDraft(note)
        setCreating(false)
        setMode("read")
    }
    function deleteNote() {
        if (!canEdit || !deleting) return
        setDocument(current => ({notes: current.notes.filter(note => note.id !== deleting.id)}))
        recovery.discard(deleting.id)
        setDeleting(null)
        setDraft(null)
    }

    return <div className="workshop-page workshop-notes-page">
        <section className="workshop-page-heading compact">
            <div><h2>Notes</h2>{!editor.initialLoading && <p className="notes-board-status"><span>{document.notes.length} {document.notes.length === 1 ? "note" : "notes"}</span><span aria-hidden="true">·</span><span role="status">{status === "saving" && <LoaderCircle className="animate-spin"/>}{statusText}</span></p>}</div>
            {canWrite && <Button disabled={!canEdit || atLimit} onClick={createNote}><Plus/>Create note</Button>}
        </section>
        {canWrite && resumableDrafts.length > 0 && <section className="notes-drafts" aria-label="Note drafts">
            <p>Drafts saved in this browser</p>
            {resumableDrafts.map(saved => <div className="notes-draft-row" key={saved.note.id}>
                <span><strong>{saved.note.title.trim() || "Untitled note"}</strong><small>{saved.creating ? "New note draft" : "Unsaved edits"}</small></span>
                <Button size="sm" variant="outline" onClick={() => resumeDraft(saved)}>Resume draft</Button>
                <Button size="sm" variant="ghost" onClick={() => recovery.discard(saved.note.id)}>Discard draft</Button>
            </div>)}
        </section>}
        {canWrite && recovery.storageError && <WorkshopToast variant="error">Draft recovery could not save to this browser. Keep this page open and save your note, or copy your writing before leaving.</WorkshopToast>}
        {error && <WorkshopToast variant="error"><p>{error}</p><div>
            {(status === "conflict" || status === "error") && <Button size="sm" variant="outline" onClick={() => downloadFile(JSON.stringify(document, null, 2), "notes-draft.json", "application/json")}><Download/>Download draft</Button>}
            {status === "conflict" ? <Button size="sm" variant="outline" onClick={editor.reload}>Discard draft & reload</Button> : <Button size="sm" variant="outline" onClick={editor.retry}>Retry</Button>}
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

        {draft && mode === "read" && <NotePreview note={draft} checklistKey={checklistKey(draft.id)} source={previewSource.current} initialPeel={previewPeel.current} canEdit={canEdit} animateOpening={animatePreview} onEdit={canWrite ? () => setMode("write") : undefined} onClose={() => setDraft(null)}/>}
        <Dialog open={!!draft && mode !== "read"} onOpenChange={open => {if (!open) setDraft(null)}}>
            <DialogContent className="notes-editor-dialog w-[calc(100%-2rem)] sm:max-w-xl lg:max-w-5xl" overlayClassName="notes-modal-overlay" aria-describedby={undefined}>
                <DialogHeader><DialogTitle>{creating ? "Create note" : "Edit note"}</DialogTitle></DialogHeader>
                {draft && mode !== "read" && <form onSubmit={saveNote}>
                    <div className="notes-editor-mode" role="group" aria-label="Note editor mode">
                        <Button type="button" size="sm" variant={mode === "write" ? "secondary" : "ghost"} aria-pressed={mode === "write"} onClick={() => setMode("write")}><Pencil/>Write</Button>
                        <Button type="button" size="sm" variant={mode === "preview" ? "secondary" : "ghost"} aria-pressed={mode === "preview"} onClick={() => setMode("preview")}><Eye/>Preview</Button>
                    </div>
                    {recovery.storageError && <WorkshopToast variant="error">Draft recovery unavailable. Save your note to protect your writing.</WorkshopToast>}
                    <div className="notes-editor-paper" style={noteStyle(draft.color)}>
                        {mode === "write" ? <>
                            <div className="notes-editor-title">
                                <NoteEmojiPicker value={noteEmoji(draft)} disabled={!canEdit} onChange={emoji => updateDraft({...draft, emoji})}/>
                                <label htmlFor="sticky-note-title" className="sr-only">Note title</label><Input id="sticky-note-title" autoFocus required readOnly={!canEdit} maxLength={150} placeholder="Give your note a title" value={draft.title} onChange={event => updateDraft({...draft, title: event.target.value})}/>
                            </div>
                            <NoteBodyEditor body={draft.body} readOnly={!canEdit} onChange={body => updateDraft({...draft, body})}/>
                        </> : <div className="notes-editor-preview" role="region" aria-label="Markdown preview"><h3>{noteEmoji(draft) && <span className="note-emoji" aria-hidden="true">{noteEmoji(draft)}</span>}{draft.title || "Untitled note"}</h3>{draft.body ? <NoteMarkdown body={draft.body} checklistKey={checklistKey(draft.id)} preserveLineBreaks/> : <p className="notes-reader-empty">Your formatted note will appear here.</p>}</div>}
                    </div>
                    {canWrite && <fieldset className="note-color-picker" disabled={!canEdit}><legend>Note color</legend><div>
                        <button type="button" className="note-no-color" aria-label="No color" aria-pressed={draft.color === null}
                            onClick={() => updateDraft({...draft, color: null})}>
                            {draft.color === null && <Check aria-hidden="true"/>}
                        </button>
                        {noteColors.map(({name, color}) => {
                            const selected = draft.color?.toLowerCase() === color
                            return <button type="button" key={color} style={noteStyle(color)} aria-label={`${name} note color`} aria-pressed={selected} data-tooltip={name} onClick={() => updateDraft({...draft, color})}>{selected && <Check/>}</button>
                        })}
                        <label className="note-custom-color"><span className="note-custom-color-swatch" style={noteStyle(draft.color ?? noteColors[0].color)}><input type="color" aria-label="Custom note color" value={draft.color ?? noteColors[0].color} onInput={event => updateDraft({...draft, color: event.currentTarget.value})}/></span><span>Custom</span></label>
                    </div></fieldset>}
                    {canWrite && !canEdit && <p className="notes-editor-blocked">{status === "conflict" ? "Resolve the save conflict before editing this note. Your draft is still here." : "Editing is temporarily unavailable."}</p>}
                    <DialogFooter className="notes-editor-footer">
                        {!creating && canWrite && <Button type="button" variant="ghost" className="notes-delete-button" disabled={!canEdit} onClick={() => setDeleting(draft)}><Trash2/>Delete</Button>}
                        <Button type="button" variant="outline" onClick={() => setDraft(null)}>{canWrite ? "Keep draft & close" : "Close"}</Button>
                        {canWrite && <Button type="submit" disabled={!canEdit || !draft.title.trim() || atLimit && !document.notes.some(note => note.id === draft.id)}>{creating ? "Create note" : "Save note"}</Button>}
                    </DialogFooter>
                </form>}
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
                <DialogFooter className="flex-row flex-wrap justify-end py-3">
                    <Button className="cursor-pointer" type="button" variant="outline" onClick={() => setDeleting(null)}>Keep note</Button>
                    <Button className="cursor-pointer" type="button" variant="destructive" disabled={!canEdit} onClick={deleteNote}>Delete note</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    </div>
}
