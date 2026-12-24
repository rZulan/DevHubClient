import {WorkshopSkeleton} from "@/features/workshop/workshop-skeleton"
import {workshopQueryPending} from "@/features/workshop/workshop-query-pending"
import {WorkshopToast} from "@/features/workshop/workshop-toast"
import {WorkshopSelect} from "@/features/workshop/workshop-select"
import {useState, type FormEvent} from "react"
import {Archive, ArchiveRestore, Download, LoaderCircle, Mail, Paperclip, RefreshCw, X} from "lucide-react"
import {useAppSelector} from "@/app/hooks"
import {Button} from "@/components/ui/button"
import {Textarea} from "@/components/ui/textarea"
import {NoteMarkdown} from "./note-markdown"
import {markdownChecklistKey} from "./markdown-checklists"
import {bugApiBase, bugError, bugFileSize, bugPriorities, type BugAttachment, type BugCategory, type BugDetail, type BugStatus} from "./bug-reports"
import {bugReportsPath, useArchiveBugReportMutation, useGetBugReportQuery, useTriageBugReportMutation, type BugScope} from "./bug-reports-api"
import {ConnectionLightning} from "./connections/connection-lightning"

export function BugReportDetail({scope, reportId, categories, statuses, canManage, onClose}: {
    scope: BugScope; reportId: string; categories: BugCategory[]; statuses: BugStatus[]; canManage: boolean; onClose: () => void
}) {
    const query = useGetBugReportQuery({...scope, reportId}, {refetchOnMountOrArgChange: true})
    if (workshopQueryPending(query)) return <section className="bug-detail"><WorkshopSkeleton label="Loading report…"/></section>
    if (query.error || !query.currentData) return <section className="bug-detail"><WorkshopToast variant="error">{bugError(query.error, "Could not load this report.")}</WorkshopToast><Button variant="outline" onClick={() => void query.refetch()}><RefreshCw/>Retry</Button><Button variant="ghost" onClick={onClose}>Close</Button></section>
    return <DetailEditor key={`${query.currentData.id}:${query.currentData.revision}`} scope={scope} report={query.currentData}
        categories={categories} statuses={statuses} canManage={canManage} onClose={onClose} onReload={() => void query.refetch()}/>
}
function DetailEditor({scope, report, categories, statuses, canManage, onClose, onReload}: {
    scope: BugScope; report: BugDetail; categories: BugCategory[]; statuses: BugStatus[]; canManage: boolean; onClose: () => void; onReload: () => void
}) {
    const token = useAppSelector(state => state.auth.accessToken)
    const userId = useAppSelector(state => state.auth.user?.id)
    const [status, setStatus] = useState(report.status), [priority, setPriority] = useState(report.priority), [categoryId, setCategoryId] = useState(report.categoryId ?? ""), [notes, setNotes] = useState(report.internalNotes)
    const [save, mutation] = useTriageBugReportMutation(), [error, setError] = useState(""), [conflict, setConflict] = useState(false), [downloading, setDownloading] = useState<string | null>(null)
    const [archive, archiveMutation] = useArchiveBugReportMutation()
    const dirty = status !== report.status || priority !== report.priority || categoryId !== (report.categoryId ?? "") || notes !== report.internalNotes
    async function submit(event: FormEvent) {
        event.preventDefault(); setError("")
        try {await save({...scope, reportId: report.id, revision: report.revision, status, priority, categoryId: categoryId || null, internalNotes: notes}).unwrap(); setConflict(false)}
        catch (failure) {setError(bugError(failure)); setConflict((failure as {status?: number}).status === 409)}
    }
    async function toggleArchive() {
        setError("")
        try {await archive({...scope, reportId: report.id, revision: report.revision, archived: !report.archived}).unwrap(); onClose()}
        catch (failure) {setError(bugError(failure)); setConflict((failure as {status?: number}).status === 409)}
    }
    async function download(attachment: BugAttachment) {
        setDownloading(attachment.id); setError("")
        try {
            const response = await fetch(`${bugApiBase}${bugReportsPath(scope)}/${report.id}/attachments/${attachment.id}`, {credentials: "include", headers: token ? {Authorization: `Bearer ${token}`} : {}})
            if (!response.ok) throw {status: response.status, data: await response.json().catch(() => null)}
            const blob = await response.blob(), url = URL.createObjectURL(blob), link = document.createElement("a")
            link.href = url; link.download = attachment.fileName; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
        } catch (failure) {setError(bugError(failure, "The attachment could not be downloaded. Refresh your session and try again."))}
        finally {setDownloading(null)}
    }
    return <section className="bug-detail connection-node-anchor" aria-label="Issue report details">
        <header><span className="bug-reference">{report.reference}{report.archived && " · Archived"}</span><div className="bug-detail-actions">
            {canManage && <Button size="sm" variant="outline" className="bug-archive-action" disabled={dirty || conflict || mutation.isLoading || archiveMutation.isLoading} onClick={() => void toggleArchive()}>
                {report.archived ? <ArchiveRestore/> : <Archive/>}{report.archived ? "Restore" : "Archive"}
            </Button>}
            <Button size="icon-sm" variant="ghost" aria-label="Close report details" onClick={onClose}><X/></Button>
        </div></header>
        <div className="connection-node-heading"><h3 className="connection-node-title">{report.title}</h3><ConnectionLightning node={{kind: "bug-report", id: report.id, label: report.title?.trim() || report.reference}}/></div>
        <div className="bug-detail-sender"><Mail/><a href={`mailto:${report.email}`}>{report.email}</a>{report.source === "public" && <span>Email supplied by reporter · unverified</span>}</div><p className="bug-detail-date">{new Date(report.createdAtUtc).toLocaleString()} · {report.source === "public" ? "Public submission" : "Team report"}</p>
        <div className="bug-description"><h4>Description</h4><NoteMarkdown body={report.description} checklistKey={markdownChecklistKey(userId, "bug-report", scope.organizationId, scope.projectId, report.id)}/>{report.steps && <><h4>Steps to reproduce</h4><p className="bug-preformatted">{report.steps}</p></>}{report.environment && <><h4>Environment</h4><p className="bug-preformatted">{report.environment}</p></>}</div>
        <div className="bug-attachments"><h4><Paperclip/>Attachments <span>{report.attachments.length}</span></h4>{report.attachments.length ? report.attachments.map(attachment => <button type="button" key={attachment.id} disabled={!!downloading} onClick={() => void download(attachment)}><Paperclip/><span>{attachment.fileName}<small>{bugFileSize(attachment.size)}</small></span>{downloading === attachment.id ? <LoaderCircle className="animate-spin"/> : <Download/>}</button>) : <p>No attachments.</p>}</div>
        <form className="bug-triage" onSubmit={submit}><h4>Issue details</h4><fieldset disabled={!canManage || mutation.isLoading || archiveMutation.isLoading || conflict}>
            <div className="bug-form-columns"><div><label htmlFor="triage-status">Status</label><WorkshopSelect id="triage-status" value={status} onValueChange={selectedValue => setStatus(selectedValue)}>
                {!statuses.some(item => item.id === status) && <option value={status}>{status}</option>}
                {statuses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</WorkshopSelect></div><div><label htmlFor="triage-priority">Priority</label><WorkshopSelect id="triage-priority" value={priority} onValueChange={selectedValue => setPriority(selectedValue)}>{bugPriorities.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</WorkshopSelect></div></div>
            <label htmlFor="triage-category">Category</label><WorkshopSelect id="triage-category" value={categoryId} onValueChange={selectedValue => setCategoryId(selectedValue)}><option value="">Uncategorized</option>{categories.filter(item => !item.archived || item.id === report.categoryId).map(item => <option key={item.id} value={item.id}>{item.name}{item.archived ? " (archived)" : ""}</option>)}</WorkshopSelect>
            <label htmlFor="triage-notes">Internal notes</label><Textarea id="triage-notes" maxLength={10000} value={notes} placeholder="Investigation notes, workarounds, or resolution details…" onChange={event => setNotes(event.target.value)}/>
        </fieldset><p className="bug-field-help">Internal notes are visible only inside the project.</p>{error && <WorkshopToast variant="error" onDismiss={() => setError("")}>{error}</WorkshopToast>}{conflict && <><p className="bug-field-help">Copy any unsaved notes before loading the latest report.</p><Button variant="outline" type="button" onClick={onReload}>Discard triage draft & reload</Button></>}{canManage ? <Button type="submit" disabled={!dirty || mutation.isLoading || conflict}>{mutation.isLoading && <LoaderCircle className="animate-spin"/>}Save changes</Button> : <p className="bug-field-help">View only. Ask an owner for permission to triage issues.</p>}</form>
    </section>
}
