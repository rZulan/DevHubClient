import {useEffect, useId, useRef, useState, type CSSProperties, type FormEvent} from "react"
import {Check, ChevronDown, ChevronLeft, ChevronRight, ListChecks, ListTodo, LoaderCircle, Plus, Stars, Trash2} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Dialog, DialogContent, DialogHeader, DialogTitle} from "@/components/ui/dialog"
import {Input} from "@/components/ui/input"
import {createClientId} from "@/lib/create-client-id"
import {SdlcConstellationIllustration} from "./sdlc-constellation-illustration"
import {maxSdlcDeliverableLength, maxSdlcDeliverables, sdlcDeliverables} from "./sdlc-document"
import {sdlcModelIds, sdlcModels, type SdlcModel} from "./sdlc-models"
import {createTornadoScene, defaultTornadoCamera, tornadoProjection} from "./tornado-geometry"
import type {SdlcSetup} from "./tool-documents-api"
import {saveFailureDetail} from "./workshop-limits"
import "./project-create.css"
import "./sdlc-setup.css"

type DraftDeliverable = {id: string; title: string}
type DeliverableDraft = Record<string, DraftDeliverable[]>
type PhasePlan = {id: string; title: string; deliverables: string[]}

const steps = [
    {label: "Choose model", title: "Choose an SDLC model"},
    {label: "Deliverables", title: "Set up phase deliverables"},
    {label: "To-do", title: "Connect to To-do"},
    {label: "Review", title: "Review roadmap setup"},
]

const modelDescriptions: Record<SdlcModel, string> = {
    waterfall: "Complete and approve each phase in order.",
    "v-model": "Pair each development phase with its corresponding test.",
    agile: "Plan, build, and review working increments in Sprints.",
    iterative: "Build working versions and refine them with feedback.",
}

const tornado = createTornadoScene(1)
const projectTornadoPoint = tornadoProjection(tornado, defaultTornadoCamera, {width: 150, height: 120})
const tornadoPoints = tornado.layers[0].points.map(point => {
    const {x, y} = projectTornadoPoint(point)
    return `${x.toFixed(1)},${y.toFixed(1)}`
}).join(" ")

function ModelIllustration({model}: {model: SdlcModel}) {
    return <span className="sdlc-setup-model-art" aria-hidden="true">
        {model === "iterative" ? <svg className="sdlc-setup-tornado" viewBox="35 12 80 96" fill="none">
            <polyline points={tornadoPoints}/>
        </svg> : <SdlcConstellationIllustration model={model}/>}
    </span>
}

function deliverableError(titles: string[]) {
    if (titles.some(title => !title)) return "Name each deliverable or remove the empty row."
    if (new Set(titles).size !== titles.length) return "Use a unique title for each deliverable in this phase."
    return ""
}

function DeliverableEditor({phase, items, initialOpen, onChange}: {
    phase: PhasePlan; items: DraftDeliverable[]; initialOpen: boolean; onChange: (items: DraftDeliverable[]) => void
}) {
    const pendingFocus = useRef<string | null>(null)
    const addButton = useRef<HTMLButtonElement>(null)
    const errorId = useId()
    const error = deliverableError(phase.deliverables)

    function addDeliverable() {
        const id = createClientId()
        pendingFocus.current = id
        onChange([...items, {id, title: ""}])
    }

    return <details className="sdlc-setup-phase" open={initialOpen}>
        <summary><ChevronDown aria-hidden="true"/><strong>{phase.title}</strong>
            <span>{error || `${items.length} ${items.length === 1 ? "deliverable" : "deliverables"}`}</span>
        </summary>
        <div className="sdlc-setup-phase-editor">
            {items.length > 0 && <ul className="sdlc-setup-deliverables">
                {items.map((item, index) => <li key={item.id}>
                    <Input aria-label={`${phase.title} deliverable ${index + 1}`} placeholder="Deliverable name" value={item.title}
                        maxLength={maxSdlcDeliverableLength} aria-describedby={error ? errorId : undefined}
                        ref={input => {
                            if (input && pendingFocus.current === item.id) {pendingFocus.current = null; input.focus()}
                        }}
                        onChange={event => onChange(items.map(row => row.id === item.id ? {...row, title: event.target.value} : row))}/>
                    <Button type="button" size="icon" variant="ghost" aria-label={`Remove ${item.title.trim() || `deliverable ${index + 1}`} from ${phase.title}`}
                        onClick={() => {onChange(items.filter(row => row.id !== item.id)); addButton.current?.focus()}}><Trash2/></Button>
                </li>)}
            </ul>}
            {error && <p className="workshop-form-error" id={errorId}>{error}</p>}
            <Button ref={addButton} type="button" size="sm" variant="outline" disabled={items.length >= maxSdlcDeliverables}
                aria-label={`Add deliverable to ${phase.title}`} onClick={addDeliverable}><Plus/>Add deliverable</Button>
        </div>
    </details>
}

function PlannedPhases({phases, boards = false}: {phases: PhasePlan[]; boards?: boolean}) {
    const Icon = boards ? ListTodo : ListChecks
    return <ul className="sdlc-setup-phase-list" aria-label={boards ? "To-do boards and tasks" : "Phase deliverables"}>
        {phases.map(phase => <li className="sdlc-setup-phase-preview" key={phase.id}>
            <div><Icon aria-hidden="true"/><h4>{phase.title}</h4>
                {boards && <span>{phase.deliverables.length} {phase.deliverables.length === 1 ? "task" : "tasks"}</span>}
            </div>
            {phase.deliverables.length ? <ul>{phase.deliverables.map(title => <li key={title}>{title}</li>)}</ul>
                : <p>{boards ? "No tasks" : "No deliverables"}</p>}
        </li>)}
    </ul>
}

export function SdlcSetupDialog({projectName, replacing, opener, defaultConnectToTodo, connectionUnavailable, onClose, onInitialize}: {
    projectName: string; replacing: boolean; opener: HTMLElement | null; defaultConnectToTodo: boolean
    connectionUnavailable?: string
    onClose: () => void; onInitialize: (values: SdlcSetup) => Promise<void>
}) {
    const [step, setStep] = useState(0)
    const [model, setModel] = useState<SdlcModel | null>(null)
    const [drafts, setDrafts] = useState<Partial<Record<SdlcModel, DeliverableDraft>>>({})
    const [connectToTodo, setConnectToTodo] = useState(defaultConnectToTodo)
    const connectionEnabled = !connectionUnavailable && connectToTodo
    const [confirmed, setConfirmed] = useState(false)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState("")
    const heading = useRef<HTMLHeadingElement>(null)
    const modelPicker = useRef<HTMLFieldSetElement>(null)
    const body = useRef<HTMLDivElement>(null)
    const lastStep = step === steps.length - 1
    const action = replacing ? "Reinitialize roadmap" : "Initialize roadmap"
    const draft = model ? drafts[model] : undefined
    const phases: PhasePlan[] = model && draft ? sdlcModels[model].phases.map(phase => ({
        id: phase.id, title: phase.title, deliverables: draft[phase.id].map(item => item.title.trim()),
    })) : []
    const deliverableCount = phases.reduce((count, phase) => count + phase.deliverables.length, 0)
    const invalid = phases.some(phase => deliverableError(phase.deliverables))

    useEffect(() => {
        body.current?.scrollTo(0, 0)
        const stepTarget = step === 0 ? modelPicker.current : heading.current
        stepTarget?.focus({preventScroll: true})
    }, [step])

    function chooseModel(id: SdlcModel) {
        setModel(id)
        setConfirmed(false)
        setDrafts(current => current[id] ? current : {...current, [id]: Object.fromEntries(sdlcModels[id].phases.map(phase => [
            phase.id, sdlcDeliverables(phase).map((title, index) => ({id: `default-${index}`, title})),
        ]))})
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (!model || saving || step > 0 && invalid) return
        if (!lastStep) {
            setStep(step + 1)
            return
        }
        if (replacing && !confirmed) return
        setSaving(true)
        setError("")
        try {
            await onInitialize({model, connectToTodo: connectionEnabled,
                deliverables: Object.fromEntries(phases.map(phase => [phase.id, phase.deliverables]))})
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : saveFailureDetail(failure, "The roadmap could not be initialized. Try again."))
        } finally {
            setSaving(false)
        }
    }

    return <Dialog open onOpenChange={open => {if (!open && !saving) onClose()}}>
        <DialogContent className="workshop-modal project-create-dialog sdlc-setup-dialog" aria-describedby={undefined} showCloseButton={!saving}
            onCloseAutoFocus={event => {if (opener?.isConnected) {event.preventDefault(); opener.focus({preventScroll: true})}}}>
            <DialogHeader className="project-create-header">
                <span className="workshop-modal-icon" aria-hidden="true"><Stars/></span>
                <DialogTitle>{action}</DialogTitle>
            </DialogHeader>
            <nav className="project-create-progress" aria-label="Roadmap setup progress">
                <ol>{steps.map(({label}, index) =>
                    <li key={label} aria-current={step === index ? "step" : undefined} data-complete={step > index}>
                        <span aria-hidden="true">{step > index ? <Check/> : index + 1}</span><span>{label}</span>
                    </li>)}</ol>
            </nav>
            <form className="project-create-form" onSubmit={submit} aria-busy={saving}>
                <div className={step === 0 ? "project-create-body sdlc-setup-model-body" : "project-create-body"} ref={body}>
                    {step > 0 && <h3 ref={heading} tabIndex={-1}>{steps[step].title}</h3>}
                    {step === 0 && <fieldset className="sdlc-setup-models" ref={modelPicker} tabIndex={-1} aria-label={steps[step].title}>
                        {sdlcModelIds.map(id => <label className="sdlc-setup-model" key={id} style={{"--model-color": sdlcModels[id].color} as CSSProperties}>
                            <input className="sr-only" type="radio" name="model" value={id} checked={model === id}
                                aria-label={sdlcModels[id].title} onChange={() => chooseModel(id)}/>
                            <strong>{sdlcModels[id].title}</strong>
                            <span className="sdlc-setup-selection" aria-hidden="true"><Check/></span>
                            <ModelIllustration model={id}/>
                            <small>{modelDescriptions[id]}</small>
                        </label>)}
                    </fieldset>}
                    {step === 1 && model && draft && <>
                        <p className="sdlc-setup-hint">Edit, remove, or add deliverables for each {sdlcModels[model].title} phase.</p>
                        <div className="sdlc-setup-phase-list">
                            {phases.map((phase, index) => <DeliverableEditor key={phase.id} phase={phase} items={draft[phase.id]} initialOpen={index === 0}
                                onChange={items => {setConfirmed(false); setDrafts(current => ({...current, [model]: {...current[model], [phase.id]: items}}))}}/>)}
                        </div>
                    </>}
                    {step === 2 && <div className="sdlc-setup-review">
                        <label className="sdlc-setup-choice">
                            <input type="checkbox" checked={connectionEnabled} disabled={!!connectionUnavailable}
                                onChange={event => {setConnectToTodo(event.target.checked); setConfirmed(false)}}/>
                            <span><strong>Create linked To-Do boards</strong>
                                <small>{connectionUnavailable ?? "Add one board per phase to the end of the queue, with one task per deliverable."}</small>
                            </span>
                        </label>
                        {connectionEnabled && <>
                            <h4 className="sdlc-setup-preview-title">To-do preview <span>{phases.length} boards · {deliverableCount} {deliverableCount === 1 ? "task" : "tasks"}</span></h4>
                            <PlannedPhases phases={phases} boards/>
                        </>}
                    </div>}
                    {lastStep && model && <div className="sdlc-setup-review">
                        <dl>
                            <div><dt>Project</dt><dd>{projectName}</dd></div>
                            <div><dt>SDLC model</dt><dd>{sdlcModels[model].title}</dd></div>
                            <div><dt>Deliverables</dt><dd>{deliverableCount} across {phases.length} phases</dd></div>
                            <div><dt>To-do connection</dt><dd>{connectionEnabled ? `${phases.length} boards and ${deliverableCount} ${deliverableCount === 1 ? "task" : "tasks"}` : "Off"}</dd></div>
                        </dl>
                        {replacing && <label className="sdlc-setup-choice sdlc-setup-confirm">
                            <input type="checkbox" checked={confirmed} disabled={saving} onChange={event => setConfirmed(event.target.checked)}/>
                            <span><strong>Replace the current roadmap</strong><small>Roadmap progress, dates, and deliverables will reset. Previously linked To-do boards become standalone boards.</small></span>
                        </label>}
                        <PlannedPhases phases={phases}/>
                    </div>}
                    {error && <p className="workshop-form-error project-create-error" role="alert">{error}</p>}
                </div>
                <div className="project-create-footer">
                    <Button disabled={saving} onClick={onClose} type="button" variant="ghost">Cancel</Button>
                    <div>
                        {step > 0 && <Button disabled={saving} onClick={() => {setError(""); setStep(step - 1)}} type="button" variant="outline"><ChevronLeft/>Back</Button>}
                        <Button type="submit" disabled={!model || saving || step > 0 && invalid || lastStep && replacing && !confirmed} variant={lastStep && replacing ? "destructive" : "default"}>
                            {lastStep ? <>{saving ? <LoaderCircle className="animate-spin"/> : <Check/>}{saving ? "Initializing…" : action}</> : <>Next<ChevronRight/></>}
                        </Button>
                    </div>
                </div>
            </form>
        </DialogContent>
    </Dialog>
}
