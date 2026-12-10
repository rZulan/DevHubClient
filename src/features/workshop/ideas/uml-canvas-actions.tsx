import {WorkshopToast} from "@/features/workshop/workshop-toast"
import {useRef, useState} from "react"
import {AlignLeft, ChevronDown, Download, LayoutTemplate} from "lucide-react"
import {Button} from "@/components/ui/button"
import {DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger} from "@/components/ui/dropdown-menu"
import {validUmlLibrary, type UmlDiagram} from "../uml-library"
import type {CanvasItem} from "../shape-clipboard"
import type {UmlColorMode} from "../uml-colors"
import {arrangeUmlItems, autoLayoutUml, type UmlArrangement} from "../uml-layout"
import {downloadUmlFile} from "./uml-download"
import {exportManager} from "@/features/exports/export-manager"
import {useExporting} from "@/features/exports/use-export-jobs"

const arrangements: [UmlArrangement,string][] = [
    ["left","Left"], ["center","Center"], ["right","Right"],
    ["top","Top"], ["middle","Middle"], ["bottom","Bottom"],
    ["distribute-x","Distribute horizontally"], ["distribute-y","Distribute vertically"],
]

export function UmlCanvasActions({diagram, theme, selectedIds, canEdit, onItems}: {
    diagram: UmlDiagram
    theme: UmlColorMode
    selectedIds: string[]
    canEdit: boolean
    onItems: (items: CanvasItem[]) => void
}) {
    const [error,setError] = useState("")
    const file = useRef<HTMLInputElement>(null)
    const base = diagram.name.replaceAll(/[^a-zA-Z0-9_-]/g,"-") || "uml"
    const exportKey = `uml-png:${diagram.id}`
    const exporting = useExporting(exportKey)

    async function exportImage(format: "svg" | "png") {
        if (format === "png") {
            void exportManager.run({key: exportKey, label: "UML · PNG", detail: diagram.name}, async context => {
                const {umlSvg, exportUmlPng} = await import("./uml-export")
                context.signal.throwIfAborted()
                await exportUmlPng(umlSvg(diagram, theme), `${base}.png`, context)
            }).catch(() => {})
        } else {
            const {umlSvg} = await import("./uml-export")
            downloadUmlFile(`${base}.svg`,new Blob([umlSvg(diagram, theme)],{type:"image/svg+xml"}))
        }
    }

    async function runAction(action: () => void | Promise<void>) {
        try {
            setError("")
            await action()
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : "Action failed")
        }
    }

    return <>
        <DropdownMenu>
            <DropdownMenuTrigger asChild><Button type="button" size="sm" variant="ghost"><Download/>Export<ChevronDown/></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-max min-w-44">
                <DropdownMenuItem onSelect={() => void runAction(() => exportImage("svg"))}>Export SVG</DropdownMenuItem>
                <DropdownMenuItem disabled={exporting} onSelect={() => void runAction(() => exportImage("png"))}>Export PNG</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void runAction(() => downloadUmlFile(`${base}.json`, new Blob([JSON.stringify({version:1, diagram}, null, 2)], {type:"application/json"})))}>Export canvas JSON</DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
        {canEdit && <>
            <DropdownMenu>
                <DropdownMenuTrigger asChild><Button type="button" size="sm" variant="ghost"><LayoutTemplate/>Canvas<ChevronDown/></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-max min-w-44">
                    <DropdownMenuItem onSelect={() => file.current?.click()}>Import canvas JSON…</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => void runAction(() => onItems(autoLayoutUml(diagram.items, diagram.type === "sequence" || diagram.type === "timing")))}>Auto arrange</DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
                <DropdownMenuTrigger asChild><Button type="button" size="sm" variant="ghost"><AlignLeft/>Align<ChevronDown/></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-max min-w-44">
                    {arrangements.map(([mode, label]) => <DropdownMenuItem key={mode} disabled={selectedIds.length < (mode.startsWith("distribute") ? 3 : 2)}
                        onSelect={() => void runAction(() => onItems(arrangeUmlItems(diagram.items, selectedIds, mode)))}>{label}</DropdownMenuItem>)}
                </DropdownMenuContent>
            </DropdownMenu>
        </>}
        {error && <WorkshopToast variant="error" onDismiss={() => setError("")}>{error}</WorkshopToast>}
        <input hidden type="file" ref={file} accept=".json,application/json" onChange={async event=>{
            const selected=event.target.files?.[0]
            event.target.value=""
            if (!canEdit || !selected) return
            try {
                if (selected.size > 4_000_000) throw new Error("File is too large")
                const parsed=JSON.parse(await selected.text())
                if (parsed.version!==1 || !validUmlLibrary({version:1,diagrams:[parsed.diagram]})) throw new Error("Choose a valid UML canvas JSON export")
                if (diagram.items.length && !window.confirm("Replace this diagram’s canvas with the imported canvas? You can undo this change.")) return
                onItems(parsed.diagram.items)
                setError("")
            } catch (e) {
                setError(e instanceof Error ? e.message : "Could not import canvas")
            }
        }}/>
    </>
}
