import {useId, useState, type CSSProperties, type FormEvent} from "react"
import {Check, LoaderCircle, X} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle} from "@/components/ui/dialog"
import {getApiErrorMessage} from "@/features/auth/api-error"
import {prepareAvatarImage} from "@/lib/avatar-image"
import {ProjectCardArtwork, type ProjectCardImageField} from "./project-card-artwork"
import {projectCardIcons, projectCardTones} from "./project-card-options"
import {useSetProjectCardAppearanceMutation, type ProjectCardAppearance} from "./project-cards-api"
import type {WorkshopProject} from "./workshop-types"
import {WorkshopToast} from "./workshop-toast"

export function ProjectCardAppearanceDialog({organizationId, project, appearance, previewAspectRatio, onClose}: {
    organizationId: string
    project: WorkshopProject
    appearance: ProjectCardAppearance
    previewAspectRatio: number
    onClose: () => void
}) {
    const fieldId = useId()
    const [draft, setDraft] = useState(appearance)
    const [reading, setReading] = useState<ProjectCardImageField | null>(null)
    const [error, setError] = useState("")
    const [save, {isLoading: saving}] = useSetProjectCardAppearanceMutation()
    const [opener] = useState(() => document.activeElement)
    const busy = reading !== null || saving
    const dirty = draft.icon !== appearance.icon || draft.tone !== appearance.tone ||
        draft.coverImage !== appearance.coverImage || draft.iconImage !== appearance.iconImage ||
        (draft.coverFit ?? "fill") !== (appearance.coverFit ?? "fill")

    async function readImage(field: ProjectCardImageField, file: File) {
        setReading(field)
        setError("")
        try {
            const image = await prepareAvatarImage(file, field === "coverImage" ? {width: 720, height: 720, preserveAspectRatio: true} : undefined)
            setDraft(current => ({...current, [field]: image}))
        } catch (error) {
            setError(error instanceof Error ? error.message : "Could not read the image.")
        } finally {
            setReading(null)
        }
    }

    function clearImage(field: ProjectCardImageField) {
        setError("")
        setDraft(current => field === "coverImage"
            ? {...current, coverImage: null, coverFit: null}
            : {...current, iconImage: null})
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (!dirty || busy) return
        setError("")
        try {
            await save({organizationId, projectId: project.id, appearance: draft}).unwrap()
            onClose()
        } catch (error) {
            setError(getApiErrorMessage(error))
        }
    }

    return <Dialog open onOpenChange={open => {if (!open && !busy) onClose()}}>
        <DialogContent className="workshop-modal project-card-appearance-dialog" showCloseButton={false} onCloseAutoFocus={event => {
            if (opener instanceof HTMLElement && opener.isConnected) {
                event.preventDefault()
                opener.focus({preventScroll: true})
            }
        }}>
            <DialogHeader>
                <DialogTitle>{project.name}</DialogTitle>
                <DialogClose asChild>
                    <Button type="button" variant="ghost" size="icon-sm" aria-label="Close" disabled={busy}>
                        <X aria-hidden="true"/>
                    </Button>
                </DialogClose>
            </DialogHeader>
            <form onSubmit={submit}>
                <div className="project-card-appearance-preview" style={{"--project-card-preview-ratio": previewAspectRatio} as CSSProperties}>
                    <ProjectCardArtwork projectId={project.id} appearance={draft}
                        imageEditor={{busy, reading, onPick: readImage, onRemove: clearImage,
                            onFitChange: coverFit => setDraft(current => ({...current, coverFit}))}}/>
                    <DialogDescription>Select the cover or icon to edit its image.</DialogDescription>
                </div>
                <fieldset disabled={busy} className="project-card-appearance-options">
                    <legend>Built-in icon</legend>
                    {projectCardIcons.map(({id, label, Icon}) => <label key={id} data-tooltip={label}>
                        <input type="radio" className="sr-only" name={`${fieldId}-icon`} checked={!draft.iconImage && (draft.icon ?? "folder") === id}
                            onChange={() => setDraft(current => ({...current, icon: id === "folder" ? null : id, iconImage: null}))}/>
                        <Icon aria-hidden="true"/><span className="sr-only">{label}</span>
                    </label>)}
                </fieldset>
                <fieldset disabled={busy} className="project-card-appearance-options project-card-tone-options">
                    <legend>Background color</legend>
                    <label>
                        <input type="radio" className="sr-only" name={`${fieldId}-tone`} checked={draft.tone === null}
                            onChange={() => setDraft(current => ({...current, tone: null}))}/>
                        <span>Auto</span>
                    </label>
                    {projectCardTones.map(({id, label}) => <label key={id} data-tone={id} data-tooltip={label}>
                        <input type="radio" className="sr-only" name={`${fieldId}-tone`} checked={draft.tone === id}
                            onChange={() => setDraft(current => ({...current, tone: id}))}/>
                        <Check aria-hidden="true"/><span className="sr-only">{label}</span>
                    </label>)}
                </fieldset>
                {error && <WorkshopToast variant="error">{error}</WorkshopToast>}
                <div className="project-card-appearance-actions">
                    <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button>
                    <Button type="submit" disabled={!dirty || busy}>
                        {saving && <LoaderCircle className="animate-spin" aria-hidden="true"/>}{saving ? "Saving…" : "Save appearance"}
                    </Button>
                </div>
            </form>
        </DialogContent>
    </Dialog>
}
