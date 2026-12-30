import {WorkshopSkeleton} from "@/features/workshop/workshop-skeleton"
import {useState} from "react"
import {useOutletContext} from "react-router-dom"
import {Pencil, Plus, Search, Shapes, Trash2} from "lucide-react"
import {useAppSelector} from "@/app/hooks"
import {Button} from "@/components/ui/button"
import {Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle} from "@/components/ui/dialog"
import type {WorkshopOutletContext} from "@/layouts/workshop-layout"
import {hasWorkshopPermission} from "@/features/workshop/workshop-access"
import {useToolDocument} from "@/features/workshop/use-tool-document"
import {downloadFile} from "@/features/workshop/tool-documents"
import {WorkshopCanvasNotice} from "@/features/workshop/workshop-limit-notices"
import {WorkshopToast} from "@/features/workshop/workshop-toast"
import {ConnectionLightning} from "@/features/workshop/connections/connection-lightning"
import {useConnectionNodeLink} from "@/features/workshop/connections/use-connection-node-link"
import {WorkshopEmptyState, WorkshopNoProject} from "@/features/workshop/workshop-empty-state"
import {WorkshopSelect} from "@/features/workshop/workshop-select"
import {newUmlDiagram, updateUmlDiagram, type UmlDiagram} from "@/features/workshop/uml-library"
import {umlTypes, type UmlType} from "@/features/workshop/uml-catalog"
import {PlaygroundCanvas} from "./workshop-ideation-page"
import {canvasViewKey} from "@/features/workshop/canvas-view-storage"
import "@/features/workshop/uml-library.css"

export function WorkshopUmlLibraryPage() {
    const {organization,project} = useOutletContext<WorkshopOutletContext>(), userId = useAppSelector(s => s.auth.user?.id) ?? "current"
    if (!project) return <WorkshopNoProject icon={Shapes}/>
    return <UmlLibraryPage key={`${userId}:${organization.id}:${project.id}`}/>
}
function UmlLibraryPage() {
    const {organization,project,isPersistedOrganization} = useOutletContext<WorkshopOutletContext>(), userId = useAppSelector(s => s.auth.user?.id) ?? "current"
    const canWrite = hasWorkshopPermission(organization,userId,"Edit UML diagrams"), editor = useToolDocument({organizationId:organization.id,projectId:project!.id,tool:"uml"},userId,canWrite,isPersistedOrganization)
    const {document:library,canEdit} = editor
    const diagramStorageKey = `devhub.uml-open-diagram:${JSON.stringify([userId, organization.id, project!.id])}`
    const [activeId, setActiveId] = useState(() => {
        try {return sessionStorage.getItem(diagramStorageKey)}
        catch {return null}
    })
    const [query,setQuery] = useState("")
    const [linkedItemId, setLinkedItemId] = useState<string | undefined>()
    const [form,setForm] = useState<{id: string | null; name: string; type: UmlType | null} | null>(null), [deleting,setDeleting] = useState<UmlDiagram | null>(null)
    const active = library.diagrams.find(d => d.id === activeId), filtered = library.diagrams.filter(d => `${d.name} ${umlTypes.find(t => t.id === d.type)?.label ?? "Universal"}`.toLowerCase().includes(query.toLowerCase()))

    function selectDiagram(id: string | null, itemId?: string) {
        setActiveId(id)
        setLinkedItemId(itemId)
        try {
            if (id === null) sessionStorage.removeItem(diagramStorageKey)
            else sessionStorage.setItem(diagramStorageKey, id)
        } catch { /* Keep the current selection in memory when storage is unavailable. */ }
    }

    useConnectionNodeLink(project!.id, ({kind, id, parentId}) => {
        if (!["uml-diagram", "uml-element", "uml-relationship"].includes(kind)) return false
        const linked = library.diagrams.find(diagram => diagram.id === (kind === "uml-diagram" ? id : parentId))
        if (!linked || kind !== "uml-diagram" && !linked.items.some(item => item.id === id && Boolean(item.connection) === (kind === "uml-relationship"))) return false
        selectDiagram(linked.id, kind === "uml-diagram" ? undefined : id)
        return true
    })
    function submit() {
        if (!canEdit || !form?.name.trim() || !form.id && library.diagrams.length >= 100) return
        if (form.id) editor.setDocument(current => updateUmlDiagram(current,form.id!,{name:form.name.trim(),type:form.type}))
        else {
            const diagram = newUmlDiagram(form.name, form.type)
            editor.setDocument(current => ({...current, diagrams: [...current.diagrams, diagram]}))
            selectDiagram(diagram.id)
        }
        setForm(null)
    }
    function updateActiveDiagram(changes: Partial<Pick<UmlDiagram, "name" | "items">>) {
        if (!active || !canEdit) return
        editor.setDocument(current => updateUmlDiagram(current, active.id, changes))
    }

    function downloadDraft() {
        downloadFile(JSON.stringify(library, null, 2), "uml-draft.json", "application/json")
    }
    if (activeId && !active && editor.initialLoading) return <section className="project-tool-workspace uml-library-workspace">
        <div className="uml-playground-host"><WorkshopSkeleton layout="canvas" label="Opening UML diagram…"/></div>
    </section>

    return <section className="project-tool-workspace uml-library-workspace">
        {active ? <div className="uml-playground-host">
            <PlaygroundCanvas key={`${active.id}:${linkedItemId ?? ""}`} viewStorageKey={canvasViewKey(userId, organization.id, project!.id, "uml", active.id)}
                              diagram={active} initialItemId={linkedItemId} onBack={() => selectDiagram(null)}
                              adapter={{
                                  canEdit, status: editor.status, error: editor.error, save: editor.save, retry: editor.retry, reload: editor.reload,
                                  setItems: items => updateActiveDiagram({items}), setName: name => updateActiveDiagram({name})
                              }}/>
        </div> : <div className="workshop-standard-page uml-directory">
            <div className="uml-directory-heading">
                <h1>UML diagrams</h1>
                <div className="uml-directory-heading-actions">
                    {!!library.diagrams.length && <label className="uml-directory-search">
                        <Search aria-hidden="true"/>
                        <input aria-label="Search UML diagrams" placeholder="Find a diagram…" value={query} onChange={e => setQuery(e.target.value)}/>
                    </label>}
                    <Button type="button" className="workshop-page-action" disabled={!canEdit || library.diagrams.length >= 100}
                        onClick={() => setForm({id: null, name: "", type: null})}><Plus/>Create UML</Button>
                </div>
            </div>
            {editor.error && <WorkshopToast variant="error"><span>{editor.error}</span>
                <Button size="sm" variant="outline" onClick={downloadDraft}>Download draft</Button>
                {editor.status === "conflict"
                    ? <Button size="sm" variant="outline" onClick={editor.reload}>Discard draft & reload</Button>
                    : <Button size="sm" variant="outline" onClick={editor.retry}>Retry</Button>}
            </WorkshopToast>}
            <WorkshopCanvasNotice tool="uml" document={library}/>
            {editor.initialLoading ? <WorkshopSkeleton layout="cards" label="Loading UML diagrams…"/> : editor.status === "load-error" ? null : !library.diagrams.length ? <WorkshopEmptyState icon={Shapes} title="Your diagrams start here" description={null}/> : !filtered.length ? <p>No diagrams match your search.</p> : <div className="uml-directory-grid">{filtered.map(diagram => <article className="uml-directory-card connection-node-anchor" key={diagram.id}>
                <button type="button" className="uml-directory-open" aria-label={`Open ${diagram.name}`} onClick={() => selectDiagram(diagram.id)}>
                    <strong>{diagram.name}</strong>
                    <span>{umlTypes.find(t => t.id === diagram.type)?.label ?? "Universal UML"}</span>
                </button>
                <div className="uml-directory-actions">
                    <ConnectionLightning node={{kind: "uml-diagram", id: diagram.id, label: diagram.name}}/>
                    <Button type="button" size="icon-sm" variant="ghost" aria-label={`Edit ${diagram.name}`} data-tooltip="Diagram settings"
                        disabled={!canEdit} onClick={() => setForm({id: diagram.id, name: diagram.name, type: diagram.type})}><Pencil/></Button>
                    <Button type="button" size="icon-sm" variant="ghost" aria-label={`Delete ${diagram.name}`} data-tooltip="Delete diagram"
                        disabled={!canEdit} onClick={() => setDeleting(diagram)}><Trash2/></Button>
                </div>
            </article>)}</div>}
        </div>}
        <Dialog open={!!form} onOpenChange={open => {if (!open) setForm(null)}}><DialogContent aria-describedby={undefined}><DialogHeader><DialogTitle>{form?.id ? "Diagram settings" : "Create UML diagram"}</DialogTitle></DialogHeader>{form && <form className="uml-create-form" onSubmit={e => {e.preventDefault();submit()}}><label>Name<input autoFocus required maxLength={150} value={form.name} placeholder="e.g. Checkout flow" onChange={e => setForm({...form,name:e.target.value})}/></label><label>Type <span>(optional)</span><WorkshopSelect value={form.type ?? ""} onValueChange={type => setForm({...form,type:type as UmlType || null})}><option value="">Universal — no preferred type</option>{umlTypes.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</WorkshopSelect></label><DialogFooter><Button type="button" variant="outline" onClick={() => setForm(null)}>Cancel</Button><Button type="submit" disabled={!canEdit || !form.name.trim() || !form.id && library.diagrams.length >= 100}>{form.id ? "Save settings" : "Create & open"}</Button></DialogFooter></form>}</DialogContent></Dialog>
        <Dialog open={!!deleting} onOpenChange={open => {if (!open) setDeleting(null)}}><DialogContent><DialogHeader><DialogTitle>Delete {deleting?.name}?</DialogTitle><DialogDescription>This removes the diagram and its elements.</DialogDescription></DialogHeader><DialogFooter><Button variant="outline" onClick={() => setDeleting(null)}>Cancel</Button><Button variant="destructive" disabled={!canEdit} onClick={() => {if (canEdit && deleting) editor.setDocument(current => ({...current,diagrams:current.diagrams.filter(d => d.id !== deleting.id)}));setDeleting(null)}}>Delete diagram</Button></DialogFooter></DialogContent></Dialog>
    </section>
}
