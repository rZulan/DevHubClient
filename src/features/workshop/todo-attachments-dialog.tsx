import {useEffect, useRef, useState} from "react"
import {Download, Eye, Paperclip, Trash2, Upload, X} from "lucide-react"
import {useAppSelector} from "@/app/hooks"
import {Button} from "@/components/ui/button"
import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle} from "@/components/ui/dialog"
import {apiBaseUrl} from "@/features/auth/oauth-providers"
import {WorkshopToast} from "./workshop-toast"
import {bugError, bugFileSize} from "./bug-reports"
import {todoAttachmentsPath, useListTodoAttachmentsQuery, useRemoveTodoAttachmentMutation, useUploadTodoAttachmentMutation,
    type TodoAttachment, type TodoAttachmentScope} from "./todo-api"

const maxFileSize = 10 * 1024 * 1024
const maxTextPreview = 64 * 1024
const mediaTypes = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "video/mp4", "video/webm"])
type AttachmentPreview = {file: TodoAttachment; url?: string; text?: string}

export function TodoAttachmentsDialog({scope, title, canManage, onClose}: {
    scope: TodoAttachmentScope; title: string; canManage: boolean; onClose: () => void
}) {
    const token = useAppSelector(state => state.auth.accessToken)
    const query = useListTodoAttachmentsQuery(scope, {refetchOnMountOrArgChange: true})
    const [upload, uploading] = useUploadTodoAttachmentMutation()
    const [remove, removing] = useRemoveTodoAttachmentMutation()
    const [selected, setSelected] = useState<{file: File; id: string}>()
    const [readId, setReadId] = useState<string>()
    const [confirmId, setConfirmId] = useState<string>()
    const [preview, setPreview] = useState<AttachmentPreview>()
    const [error, setError] = useState("")
    const input = useRef<HTMLInputElement>(null)
    const readRequest = useRef<AbortController | null>(null)
    const files = query.currentData ?? []
    const writing = uploading.isLoading || removing.isLoading

    useEffect(() => () => readRequest.current?.abort(), [])
    useEffect(() => {
        const url = preview?.url
        return () => {if (url) URL.revokeObjectURL(url)}
    }, [preview?.url])

    async function save() {
        if (!selected || writing) return
        const form = new FormData()
        form.set("file", selected.file)
        setError("")
        try {
            await upload({...scope, attachmentId: selected.id, form}).unwrap()
            setSelected(undefined)
        } catch (failure) {setError(bugError(failure, "The attachment could not be uploaded."))}
    }

    async function deleteFile(file: TodoAttachment) {
        if (writing) return
        setError("")
        try {
            await remove({...scope, attachmentId: file.id}).unwrap()
            if (preview?.file.id === file.id) setPreview(undefined)
            setConfirmId(undefined)
        } catch (failure) {setError(bugError(failure, "The attachment could not be removed."))}
    }

    async function readFile(file: TodoAttachment, showPreview: boolean) {
        if (readRequest.current) return
        const controller = new AbortController()
        readRequest.current = controller
        setReadId(file.id)
        setError("")
        try {
            const result = await fetch(`${apiBaseUrl.replace(/\/$/, "")}${todoAttachmentsPath(scope)}/${file.id}`, {
                credentials: "include", headers: token ? {Authorization: `Bearer ${token}`} : {}, signal: controller.signal,
            })
            if (!result.ok) throw {status: result.status, data: await result.json().catch(() => null)}
            const data = await result.blob()
            if (controller.signal.aborted) return
            if (showPreview && file.contentType === "text/plain") {
                const text = await data.slice(0, maxTextPreview).text()
                if (!controller.signal.aborted) setPreview({file, text})
            } else if (showPreview && mediaTypes.has(file.contentType)) {
                setPreview({file, url: URL.createObjectURL(new Blob([data], {type: file.contentType}))})
            } else {
                const url = URL.createObjectURL(data)
                const link = document.createElement("a")
                link.href = url
                link.download = file.fileName
                link.click()
                setTimeout(() => URL.revokeObjectURL(url), 1000)
            }
        } catch (failure) {
            if (!controller.signal.aborted) setError(bugError(failure, "The attachment could not be opened."))
        } finally {
            readRequest.current = null
            if (!controller.signal.aborted) setReadId(undefined)
        }
    }

    return <Dialog open onOpenChange={open => {if (!open && !writing) onClose()}}>
        <DialogContent className="workshop-modal todo-attachments-dialog" showCloseButton={!writing}>
            <DialogHeader><DialogTitle>Task attachments</DialogTitle><DialogDescription>{title}</DialogDescription></DialogHeader>
            <div className="todo-attachments-content" aria-busy={query.isFetching || writing}>
                {query.isLoading ? <p role="status">Loading attachments…</p> : query.isError ?
                    <Button variant="outline" onClick={() => void query.refetch()}>Retry loading attachments</Button> :
                    !files.length ? <p className="text-muted-foreground">No attachments yet.</p> :
                    <ul className="todo-attachments-list">{files.map(file => <li key={file.id}>
                        <Paperclip aria-hidden="true"/>
                        <div><span>{file.fileName}</span><small>{bugFileSize(file.size)}</small></div>
                        {(mediaTypes.has(file.contentType) || file.contentType === "text/plain") &&
                            <Button variant="ghost" size="icon-sm" disabled={Boolean(readId) || writing} aria-label={`Preview ${file.fileName}`} onClick={() => void readFile(file, true)}><Eye/></Button>}
                        <Button variant="ghost" size="icon-sm" disabled={Boolean(readId) || writing} aria-label={`Download ${file.fileName}`} onClick={() => void readFile(file, false)}><Download/></Button>
                        {canManage && (confirmId === file.id ? <Button variant="destructive" size="sm" disabled={writing || Boolean(readId)} onClick={() => void deleteFile(file)}>Confirm remove</Button> :
                            <Button variant="ghost" size="icon-sm" disabled={writing || Boolean(readId)} aria-label={`Remove ${file.fileName}`} onClick={() => setConfirmId(file.id)}><Trash2/></Button>)}
                    </li>)}</ul>}
                {preview && <section className="todo-attachment-preview" aria-label="Attachment preview">
                    <header><strong>{preview.file.fileName}</strong><Button variant="ghost" size="icon-sm" aria-label="Close attachment preview" onClick={() => setPreview(undefined)}><X/></Button></header>
                    {preview.text !== undefined ? <><pre>{preview.text}</pre>{preview.file.size > maxTextPreview && <small>Showing the first 64 KB.</small>}</> :
                        preview.file.contentType.startsWith("video/") ? <video controls src={preview.url} preload="metadata"/> : <img src={preview.url} alt={preview.file.fileName}/>}
                </section>}
                {canManage && !query.isError && <div className="todo-attachments-upload">
                    <input ref={input} type="file" hidden accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,.zip,.mp4,.webm,.txt,.log,.csv,.json" onChange={event => {
                        const file = event.currentTarget.files?.[0]
                        event.currentTarget.value = ""
                        if (!file) return
                        setError(file.size === 0 || file.size > maxFileSize ? "Choose a nonempty file up to 10 MB." : "")
                        setSelected(file.size > 0 && file.size <= maxFileSize ? {file, id: crypto.randomUUID()} : undefined)
                    }}/>
                    <Button variant="outline" disabled={writing || query.isLoading || files.length >= 5} onClick={() => input.current?.click()}><Paperclip/>Choose file</Button>
                    {selected && <><span>{selected.file.name}</span><Button size="sm" disabled={writing || files.length >= 5} onClick={() => void save()}><Upload/>{uploading.isLoading ? "Uploading…" : "Upload"}</Button></>}
                    <small>Up to 5 files per task · 10 MB each · 25 MB total</small>
                </div>}
                {error && <WorkshopToast variant="error" onDismiss={() => setError("")}>{error}</WorkshopToast>}
            </div>
        </DialogContent>
    </Dialog>
}
