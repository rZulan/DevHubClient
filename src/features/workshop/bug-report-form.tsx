import {WorkshopToast} from "@/features/workshop/workshop-toast"
import {useEffect, useId, useRef, useState, type FormEvent, type RefObject} from "react"
import {FileUp, LoaderCircle, Paperclip, X} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle} from "@/components/ui/dialog"
import {Input} from "@/components/ui/input"
import {Textarea} from "@/components/ui/textarea"
import {createClientId} from "@/lib/create-client-id"
import {bugError, bugFileAccept, bugFileError, bugFileSize, bugFormData, type BugCategory, type BugFormValues, type BugReceipt} from "./bug-reports"
import {IssueSelect} from "./issue-select"

export function BugReportForm({categories, onSubmit, onSuccess, dialog}: {
    categories: BugCategory[]; onSubmit: (form: FormData) => Promise<BugReceipt>; onSuccess: (receipt: BugReceipt) => void
    dialog: {open: boolean; onOpenChange: (open: boolean) => void; trigger: RefObject<HTMLButtonElement | null>}
}) {
    const formId = useId()
    const [values, setValues] = useState<BugFormValues>({title: "", description: "", categoryId: ""})
    const [files, setFiles] = useState<File[]>([]), [error, setError] = useState(""), [busy, setBusy] = useState(false), [dragging, setDragging] = useState(false)
    const submissionId = useRef(createClientId()), input = useRef<HTMLInputElement>(null), submitting = useRef(false)
    const dirty = !!(values.title || values.description || files.length)
    useEffect(() => {
        const leaving = (event: BeforeUnloadEvent) => {if (dirty) event.preventDefault()}
        window.addEventListener("beforeunload", leaving); return () => window.removeEventListener("beforeunload", leaving)
    }, [dirty])
    const update = (key: keyof BugFormValues, value: string) => setValues(current => ({...current, [key]: value}))
    function addFiles(incoming: File[]) {
        const next = [...files, ...incoming.filter(file => !files.some(item => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified))]
        const failure = bugFileError(next)
        if (failure) {setError(failure); return}
        setFiles(next); setError("")
    }
    async function submit(event: FormEvent) {
        event.preventDefault()
        if (submitting.current) return
        const failure = bugFileError(files)
        if (failure) {setError(failure); return}
        submitting.current = true; setBusy(true); setError("")
        try {onSuccess(await onSubmit(bugFormData(submissionId.current, values, files)))}
        catch (failure) {setError(bugError(failure, "Your report could not be sent. Your writing and files are still here; please try again."))}
        finally {submitting.current = false; setBusy(false)}
    }
    const submitButton = <Button type="submit" form={formId} disabled={busy || !values.title.trim() || !values.description.trim()}>
        {busy && <LoaderCircle className="animate-spin"/>}{busy ? "Submitting…" : "Submit"}
    </Button>
    const form = <form id={formId} className="bug-submit-form" onSubmit={submit}>
        <fieldset disabled={busy}>
            <label htmlFor="bug-title">Title</label><Input id="bug-title" required maxLength={200} placeholder="A short description of the issue" value={values.title} onChange={event => update("title", event.target.value)}/>
            <label htmlFor="bug-category">Category</label>
            <IssueSelect id="bug-category" value={values.categoryId} disabled={busy} onChange={value => update("categoryId", value)}
                options={[{id: "", label: "Uncategorized"}, ...categories.filter(category => !category.archived).map(category => ({id: category.id, label: category.name}))]}/>
            <div id={`${formId}-body-label`} className="bug-form-heading">Body</div>
            <Textarea id="bug-description" aria-labelledby={`${formId}-body-label`}
                required maxLength={20000} placeholder="Describe the issue…"
                value={values.description} onChange={event => update("description", event.target.value)}/>
            <div className="bug-form-heading">Attachments <span>Optional</span></div>
            <input ref={input} type="file" hidden multiple accept={bugFileAccept} onChange={event => {addFiles(Array.from(event.target.files ?? [])); event.target.value = ""}}/>
            <button type="button" className={`bug-dropzone${dragging ? " dragging" : ""}`}
                aria-labelledby={`${formId}-choose-files`} aria-describedby={`${formId}-attachment-limits`}
                onClick={() => input.current?.click()}
                onDragOver={event => {event.preventDefault(); if (!busy) setDragging(true)}}
                onDragLeave={() => setDragging(false)}
                onDrop={event => {event.preventDefault(); setDragging(false); if (!busy) addFiles(Array.from(event.dataTransfer.files))}}>
                <FileUp aria-hidden="true"/>
                <span className="bug-dropzone-prompt">Drop screenshots, recordings, or logs here</span>
                <span id={`${formId}-choose-files`} className="bug-dropzone-cta">Choose files</span>
                <small id={`${formId}-attachment-limits`}>Up to 5 files · 10 MB each · 25 MB total<br/>Images, PDF, ZIP, MP4, WebM, TXT, LOG, CSV, JSON</small>
            </button>
            {!!files.length && <ul className="bug-file-list">{files.map((file, index) => <li key={`${file.name}:${index}`}><Paperclip/><span>{file.name}<small>{bugFileSize(file.size)}</small></span><Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${file.name}`} onClick={() => setFiles(current => current.filter((_, i) => i !== index))}><X/></Button></li>)}</ul>}
        </fieldset>
        {error && <WorkshopToast variant="error" onDismiss={() => setError("")}>{error}</WorkshopToast>}
    </form>
    return <Dialog open={dialog.open} onOpenChange={open => {if (!busy) dialog.onOpenChange(open)}}>
        <DialogContent className="bug-issue-dialog bug-issue-create-dialog ring-0 sm:max-w-xl" aria-describedby={undefined} showCloseButton={!busy}
            onCloseAutoFocus={event => {event.preventDefault(); dialog.trigger.current?.focus({preventScroll: true})}}
            footer={<DialogFooter className="py-3"><Button variant="outline" disabled={busy} onClick={() => dialog.onOpenChange(false)}>Cancel</Button>{submitButton}</DialogFooter>}>
            <DialogHeader><DialogTitle>New issue</DialogTitle></DialogHeader>
            {form}
        </DialogContent>
    </Dialog>
}
