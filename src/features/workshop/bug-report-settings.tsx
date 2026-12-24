import {WorkshopToast} from "@/features/workshop/workshop-toast"
import {useRef, useState, type FormEvent, type Ref, type RefObject} from "react"
import {ArrowDown, ArrowUp, ListChecks, LockKeyhole, Tags, Trash2} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Input} from "@/components/ui/input"
import {Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle} from "@/components/ui/dialog"
import {createClientId} from "@/lib/create-client-id"
import {bugError, type BugCategory, type BugStatusInput, type BugWorkflow} from "./bug-reports"
import {useSaveBugCategoryMutation, useSaveBugWorkflowMutation, type BugScope} from "./bug-reports-api"
import {ConnectionLightning} from "./connections/connection-lightning"

type StatusDraft = BugStatusInput & {key: string; builtIn: boolean}

export function BugStatusManager({scope, workflow, onClose, onReload, returnFocus}: {
    scope: BugScope; workflow: BugWorkflow; onClose: () => void; onReload: () => void
    returnFocus: RefObject<HTMLButtonElement | null>
}) {
    const [save, mutation] = useSaveBugWorkflowMutation()
    const [draft, setDraft] = useState<StatusDraft[]>(() => workflow.statuses.map(status => ({...status, key: status.id})))
    const [name, setName] = useState("")
    const [error, setError] = useState("")
    const [stale, setStale] = useState(false)
    const changed = draft.length !== workflow.statuses.length || draft.some((status, index) =>
        status.id !== workflow.statuses[index]?.id || status.name.trim() !== workflow.statuses[index]?.name)

    function add(event: FormEvent) {
        event.preventDefault()
        const nextName = name.trim()
        if (!nextName || draft.length >= 30) return
        setDraft([...draft.slice(0, -1), {id: null, key: createClientId(), name: nextName, builtIn: false}, draft[draft.length - 1]])
        setName("")
    }

    function move(index: number, step: -1 | 1) {
        const next = [...draft], target = index + step
        if (target <= 0 || target >= draft.length - 1) return
        const [moved] = next.splice(index, 1)
        next.splice(target, 0, moved)
        setDraft(next)
    }

    async function submit() {
        setError("")
        try {await save({...scope, revision: workflow.revision, statuses: draft.map(({id, name}) => ({id, name: name.trim()}))}).unwrap(); onClose()}
        catch (failure) {
            setError(bugError(failure))
            setStale((failure as {status?: number}).status === 409)
        }
    }

    return <Dialog open onOpenChange={open => {if (!open && !mutation.isLoading) onClose()}}>
        <DialogContent className="bug-issue-dialog ring-0 sm:max-w-lg" showCloseButton={!mutation.isLoading}
            onCloseAutoFocus={event => {event.preventDefault(); returnFocus.current?.focus({preventScroll: true})}}
            footer={<DialogFooter className="py-3">
                <Button variant="outline" disabled={mutation.isLoading} onClick={onClose}>Cancel</Button>
                {stale ? <Button onClick={onReload}>Reload statuses</Button> : <Button disabled={!changed || draft.some(status => !status.name.trim()) || mutation.isLoading} onClick={() => void submit()}>Save statuses</Button>}
            </DialogFooter>}>
            <DialogHeader>
                <DialogTitle><ListChecks className="inline-block size-4 mr-2"/>Issue statuses</DialogTitle>
                <DialogDescription>Pending, Open, and Closed are built in. Add and arrange custom statuses between them.</DialogDescription>
            </DialogHeader>
            <ol className="bug-status-list">
                {draft.map((status, index) => <li key={status.key}>
                    {status.builtIn ? <><strong>{status.name}</strong><span><LockKeyhole/>Built in</span></> : <>
                        <Input aria-label={`Status ${index + 1} name`} value={status.name} maxLength={50} disabled={mutation.isLoading || stale}
                            onChange={event => setDraft(current => current.map(item => item.key === status.key ? {...item, name: event.target.value} : item))}/>
                        <Button variant="ghost" size="icon-sm" aria-label={`Move ${status.name} up`} disabled={index <= 1 || mutation.isLoading || stale} onClick={() => move(index, -1)}><ArrowUp/></Button>
                        <Button variant="ghost" size="icon-sm" aria-label={`Move ${status.name} down`} disabled={index >= draft.length - 2 || mutation.isLoading || stale} onClick={() => move(index, 1)}><ArrowDown/></Button>
                        <Button variant="ghost" size="icon-sm" aria-label={`Remove ${status.name}`} disabled={mutation.isLoading || stale} onClick={() => setDraft(current => current.filter(item => item.key !== status.key))}><Trash2/></Button>
                    </>}
                </li>)}
            </ol>
            <form className="bug-category-add" onSubmit={add}>
                <Input aria-label="New status name" placeholder="Status name" maxLength={50} value={name} disabled={mutation.isLoading || stale} onChange={event => setName(event.target.value)}/>
                <Button type="submit" variant="outline" disabled={!name.trim() || draft.length >= 30 || mutation.isLoading || stale}>Add status</Button>
            </form>
            {error && <WorkshopToast variant="error" onDismiss={() => setError("")}>{error}</WorkshopToast>}
        </DialogContent>
    </Dialog>
}

export function BugCategoryManager({scope, categories, open, onOpenChange, focusedCategory, returnFocus}: {
    scope: BugScope; categories: BugCategory[]; open: boolean; onOpenChange: (open: boolean) => void
    focusedCategory?: string; returnFocus: RefObject<HTMLButtonElement | null>
}) {
    const [save, mutation] = useSaveBugCategoryMutation(), [name, setName] = useState(""), [error, setError] = useState("")
    const focusedInput = useRef<HTMLInputElement>(null)
    async function add(event: FormEvent) {
        event.preventDefault(); setError("")
        try {await save({...scope, name: name.trim(), archived: false}).unwrap(); setName("")}
        catch (failure) {setError(bugError(failure))}
    }
    return <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="bug-issue-dialog ring-0 sm:max-w-lg" onOpenAutoFocus={event => {
            const input = focusedInput.current
            if (!input) return
            event.preventDefault()
            input.scrollIntoView({block: "nearest"})
            input.focus({preventScroll: true})
        }} onCloseAutoFocus={event => {
            const trigger = returnFocus.current
            if (!trigger?.isConnected || trigger.disabled) return
            event.preventDefault()
            trigger.focus({preventScroll: true})
        }} footer={<DialogFooter className="py-3"><Button variant="outline" onClick={() => onOpenChange(false)}>Done</Button></DialogFooter>}>
            <DialogHeader>
                <DialogTitle><Tags className="inline-block size-4 mr-2"/>Issue categories</DialogTitle>
                <DialogDescription>Archived categories are hidden from new reports.</DialogDescription>
            </DialogHeader>
            <form className="bug-category-add" onSubmit={add}>
                <Input ref={focusedCategory ? undefined : focusedInput} aria-label="New category name" placeholder="Category name" maxLength={50} value={name} onChange={event => setName(event.target.value)}/>
                <Button type="submit" disabled={mutation.isLoading || !name.trim() || categories.length >= 100}>Add category</Button>
            </form>
            {error && <WorkshopToast variant="error" onDismiss={() => setError("")}>{error}</WorkshopToast>}
            <div className="bug-category-list">{categories.length ? categories.map(category => <CategoryRow key={`${category.id}:${category.name}:${category.archived}`} scope={scope} category={category} nameRef={category.id === focusedCategory ? focusedInput : undefined}/>) : <p className="bug-field-help">No categories yet.</p>}</div>
        </DialogContent>
    </Dialog>
}
function CategoryRow({scope, category, nameRef}: {scope: BugScope; category: BugCategory; nameRef?: Ref<HTMLInputElement>}) {
    const [name, setName] = useState(category.name), [error, setError] = useState(""), [save, mutation] = useSaveBugCategoryMutation()
    async function update(archived: boolean) {
        setError("")
        try {await save({...scope, id: category.id, name: name.trim(), archived}).unwrap()}
        catch (failure) {setError(bugError(failure))}
    }
    return <div className={`bug-category-row connection-node-anchor${category.archived ? " archived" : ""}`}>
        <div>
            <Input ref={nameRef} aria-label={`Category name: ${category.name}`} maxLength={50} value={name} disabled={mutation.isLoading} onChange={event => setName(event.target.value)}/>
            {category.archived && <small>Archived</small>}
            <Button variant="outline" size="sm" disabled={mutation.isLoading || !name.trim() || name.trim() === category.name} onClick={() => void update(category.archived)}>Rename</Button>
            <Button variant="ghost" size="sm" disabled={mutation.isLoading || !name.trim()} onClick={() => void update(!category.archived)}>{category.archived ? "Restore" : "Archive"}</Button>
            <ConnectionLightning className="ms-auto" node={{kind: "bug-category", id: category.id, label: category.name}}/>
        </div>
        {error && <WorkshopToast variant="error" onDismiss={() => setError("")}>{error}</WorkshopToast>}
    </div>
}
