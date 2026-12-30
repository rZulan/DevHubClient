import {useRef, type ReactNode, type Ref} from "react"
import {FolderKanban, ImagePlus, LoaderCircle, Trash2} from "lucide-react"
import {
    DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem,
    DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type {ProjectCardAppearance, ProjectCardCoverFit} from "./project-cards-api"
import {projectCardIcons, projectCardTones} from "./project-card-options"

export type ProjectCardImageField = "iconImage" | "coverImage"

type ProjectCardImageEditor = {
    busy: boolean
    reading: ProjectCardImageField | null
    onPick: (field: ProjectCardImageField, file: File) => void
    onRemove: (field: ProjectCardImageField) => void
    onFitChange: (fit: ProjectCardCoverFit) => void
}

const coverFitOptions = [
    {value: "fit", label: "Fit to screen"},
    {value: "stretch", label: "Stretch"},
    {value: "fill", label: "Fill"},
] as const

export function ProjectCardArtwork({projectId, appearance, imageEditor, children, ref}: {
    projectId: string
    appearance?: ProjectCardAppearance
    imageEditor?: ProjectCardImageEditor
    children?: ReactNode
    ref?: Ref<HTMLDivElement>
}) {
    const index = Array.from(projectId).reduce((value, char) => (31 * value + char.charCodeAt(0)) % projectCardTones.length, 0)
    const tone = projectCardTones.find(item => item.id === appearance?.tone) ?? projectCardTones[index]
    const Icon = projectCardIcons.find(item => item.id === appearance?.icon)?.Icon ?? FolderKanban
    const emblem = appearance?.iconImage
        ? <img src={appearance.iconImage} alt="" loading="lazy" decoding="async"/>
        : <Icon aria-hidden="true" strokeWidth={1.55}/>

    const coverFit = appearance?.coverFit ?? "fill"

    return <div ref={ref} className="project-card-artwork" data-tone={tone.id} data-cover={!!appearance?.coverImage || undefined}
        data-cover-fit={coverFit}>
        {appearance?.coverImage && <img src={appearance.coverImage} alt="" loading="lazy" decoding="async"/>}
        {imageEditor ? <>
            <ProjectCardImageControl field="coverImage" hasImage={!!appearance?.coverImage} editor={imageEditor} coverFit={coverFit}/>
            <ProjectCardImageControl field="iconImage" hasImage={!!appearance?.iconImage} editor={imageEditor}>{emblem}</ProjectCardImageControl>
        </> : <span className="project-card-emblem" aria-hidden="true">{emblem}</span>}
        {children}
    </div>
}

function ProjectCardImageControl({field, hasImage, editor, coverFit, children}: {
    field: ProjectCardImageField
    hasImage: boolean
    editor: ProjectCardImageEditor
    coverFit?: ProjectCardCoverFit
    children?: ReactNode
}) {
    const input = useRef<HTMLInputElement>(null)
    const isCover = field === "coverImage"
    const label = isCover ? "cover image" : "icon image"
    const reading = editor.reading === field

    return <DropdownMenu>
        <input ref={input} type="file" hidden accept="image/png,image/jpeg,image/webp" disabled={editor.busy} onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ""
            if (file) editor.onPick(field, file)
        }}/>
        <DropdownMenuTrigger asChild>
            <button type="button" className={isCover ? "project-card-cover-control" : "project-card-emblem project-card-emblem-control"}
                disabled={editor.busy} aria-label={reading ? `Loading ${label}` : `Edit ${label}`} aria-busy={reading}>
                {children}
                {reading && <span className="project-card-image-progress"><LoaderCircle className="animate-spin" aria-hidden="true"/></span>}
            </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-auto" align="center" sideOffset={6}>
            {hasImage && coverFit && <>
                <DropdownMenuLabel>Cover fit</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={coverFit} aria-label="Cover fit">
                    {coverFitOptions.map(({value, label}) => <DropdownMenuRadioItem key={value} value={value}
                        onSelect={() => editor.onFitChange(value)}>{label}</DropdownMenuRadioItem>)}
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator/>
            </>}
            <DropdownMenuItem onSelect={() => input.current?.click()}>
                <ImagePlus aria-hidden="true"/>{hasImage ? "Replace" : "Upload"} {label}
            </DropdownMenuItem>
            {hasImage && <DropdownMenuItem variant="destructive" onSelect={() => editor.onRemove(field)}>
                <Trash2 aria-hidden="true"/>Remove {label}
            </DropdownMenuItem>}
        </DropdownMenuContent>
    </DropdownMenu>
}
